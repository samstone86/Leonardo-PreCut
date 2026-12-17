//! FCPXML 1.9 / 1.10 / 1.11 exporter and passthrough cut-plan builder.
//!
//! Thin project-aware adapter delegating XML generation to [`leonardo_core::fcpxml::export`].

use std::collections::HashMap;
use std::path::Path;

use chrono::{DateTime, Utc};
use leonardo_core::fcpxml::export::{
    export_fcpxml_timeline, FcpxmlAudioClip, FcpxmlMarker, FcpxmlTimelineSpec, FcpxmlVideoItem,
};

use crate::error::{CutError, Result};
use crate::models::{
    Clip, ClipDecision, CutEntry, CutPlan, DuckingFallbackMode, ExportOptions, GpsCoords,
    MusicRules, MusicTrack, Orientation, TimelineSettings,
};
use crate::planner::audio_mix::compute_audio_mix_plan;
use crate::project_store::atomic_write;
use crate::time::{frame_duration, RationalTime};

/// Fallback clip duration in seconds when neither `source_bounds` nor `metadata` is available.
const FALLBACK_CLIP_DURATION_SECS: f64 = 5.0;

/// Time gap threshold in seconds (3 hours) that starts a new FCPXML chapter marker.
const CHAPTER_TIME_GAP_SECS: i64 = 10_800;

/// Geographic distance threshold in kilometers that starts a new FCPXML chapter marker.
const CHAPTER_GPS_DISTANCE_KM: f64 = 2.0;

/// Builds a sequential, frame-snapped passthrough [`CutPlan`] from all non-rejected clips.
///
/// Uses each clip's `source_bounds` if valid and non-empty, otherwise `metadata.duration_secs`,
/// falling back to 5.0 seconds if neither is available. Rejected clips are recorded in
/// [`CutPlan::excluded_clip_ids`].
pub fn build_passthrough_cut_plan(
    clips: &[Clip],
    timeline: &TimelineSettings,
    seed: u64,
) -> CutPlan {
    let fps_num = if timeline.fps_num == 0 {
        25
    } else {
        timeline.fps_num
    };
    let fps_den = if timeline.fps_den == 0 {
        1
    } else {
        timeline.fps_den
    };

    let mut entries = Vec::new();
    let mut excluded_clip_ids = Vec::new();
    let mut running_offset = RationalTime::zero();
    let one_frame = frame_duration(fps_num, fps_den);

    for clip in clips {
        if clip.decision == ClipDecision::Rejected {
            excluded_clip_ids.push(clip.id.clone());
            continue;
        }

        let (start_secs, dur_secs) = match clip.source_bounds {
            Some(bounds) if bounds.is_valid() && bounds.duration_secs() > 0.0 => {
                (bounds.start_secs, bounds.duration_secs())
            }
            _ => match clip.metadata.as_ref() {
                Some(meta) if meta.duration_secs.is_finite() && meta.duration_secs > 0.0 => {
                    (0.0, meta.duration_secs)
                }
                _ => (0.0, FALLBACK_CLIP_DURATION_SECS),
            },
        };

        let in_point = RationalTime::from_seconds_snapped(start_secs, fps_num, fps_den)
            .unwrap_or_else(|_| RationalTime::zero());
        let mut duration =
            RationalTime::from_seconds_snapped(dur_secs, fps_num, fps_den).unwrap_or(one_frame);
        if duration.num <= 0 {
            duration = one_frame;
        }

        let entry_offset = running_offset;
        if let Ok(next_offset) = running_offset.add(duration) {
            running_offset = next_offset;
        }

        entries.push(CutEntry {
            clip_id: clip.id.clone(),
            source_path: clip.source_path.clone(),
            in_point,
            duration,
            timeline_offset: entry_offset,
            gain_db: None,
            speech_protected: false,
            end_click_trimmed: false,
            locked: false,
            j_cut_frames: None,
            l_cut_frames: None,
            audio_fade_in_frames: 0,
            audio_fade_out_frames: 0,
            skip_or_move_reason: None,
        });
    }

    CutPlan {
        created_at: Utc::now(),
        seed,
        timeline: timeline.clone(),
        total_duration: running_offset,
        entries,
        excluded_clip_ids,
        skipped_clip_reasons: std::collections::BTreeMap::new(),
    }
}

/// Generates a DaVinci Resolve compatible FCPXML document (`1.9`, `1.10`, or `1.11`) as a UTF-8 string.
pub fn export_fcpxml(
    project_name: &str,
    timeline: &TimelineSettings,
    plan: &CutPlan,
    clips: &[Clip],
) -> Result<String> {
    let music_rules = MusicRules::default();
    let export_options = ExportOptions {
        include_jl_cuts: false,
        include_music: false,
        include_ducking: false,
        ducking_fallback_mode: DuckingFallbackMode::Keyframes,
        include_chapter_markers: false,
        include_clip_status_markers: false,
        export_srt_subtitles: false,
    };
    export_fcpxml_v2(
        project_name,
        timeline,
        plan,
        clips,
        &[],
        &music_rules,
        &export_options,
    )
}

/// Generates a DaVinci Resolve compatible V2 FCPXML document (`1.9`, `1.10`, or `1.11`) with
/// optional detached J/L-cut dialogue audio (`lane="-1"`), anti-click fades, background music
/// (`lane="-2"`), speech-aware ducking (`Keyframes`, `Segmented`, or `MarkersOnly`), chapter
/// markers, and per-clip status markers.
pub fn export_fcpxml_v2(
    project_name: &str,
    timeline: &TimelineSettings,
    plan: &CutPlan,
    clips: &[Clip],
    music_tracks: &[MusicTrack],
    music_rules: &MusicRules,
    export_options: &ExportOptions,
) -> Result<String> {
    let safe_project_name = if project_name.trim().is_empty() {
        "Leonardo PreCut"
    } else {
        project_name.trim()
    };

    let mut clips_by_id: HashMap<&str, &Clip> = HashMap::with_capacity(clips.len());
    let mut clips_by_path: HashMap<&Path, &Clip> = HashMap::with_capacity(clips.len());
    for clip in clips {
        clips_by_id.insert(clip.id.as_str(), clip);
        clips_by_path.insert(clip.source_path.as_path(), clip);
    }

    let mut entry_offsets: Vec<RationalTime> = Vec::with_capacity(plan.entries.len());
    let mut running_offset = RationalTime::zero();
    for entry in &plan.entries {
        if entry.duration.den == 0 || entry.in_point.den == 0 {
            return Err(CutError::FcpxmlExport(format!(
                "Cut entry '{}' has an invalid zero timebase denominator",
                entry.clip_id
            )));
        }
        entry_offsets.push(running_offset);
        running_offset = running_offset.add(entry.duration)?;
    }

    let timeline_markers: Vec<FcpxmlMarker> = if export_options.include_chapter_markers {
        detect_chapter_markers(&plan.entries, &entry_offsets, &clips_by_id, &clips_by_path)
            .into_iter()
            .map(|(offset, label)| FcpxmlMarker::new(offset, label))
            .collect()
    } else {
        Vec::new()
    };

    let mut items: Vec<FcpxmlVideoItem> = Vec::with_capacity(plan.entries.len());
    for entry in &plan.entries {
        let clip_opt = clips_by_id
            .get(entry.clip_id.as_str())
            .copied()
            .or_else(|| clips_by_path.get(entry.source_path.as_path()).copied());

        let mut item = match clip_opt.and_then(|c| c.metadata.as_ref()) {
            Some(meta) => FcpxmlVideoItem::from_metadata(
                &entry.source_path,
                entry.in_point,
                entry.duration,
                meta,
                timeline,
            ),
            None => FcpxmlVideoItem::video(&entry.source_path, entry.in_point, entry.duration),
        };

        item.gain_db = entry.gain_db;

        let j_cut_frames = entry.j_cut_frames.unwrap_or(0).max(0) as u32;
        let l_cut_frames = entry.l_cut_frames.unwrap_or(0).max(0) as u32;
        if export_options.include_jl_cuts
            && (j_cut_frames > 0
                || l_cut_frames > 0
                || entry.audio_fade_in_frames > 0
                || entry.audio_fade_out_frames > 0)
        {
            item.detached_audio = Some(FcpxmlAudioClip {
                j_cut_frames,
                l_cut_frames,
                fade_in_frames: entry.audio_fade_in_frames,
                fade_out_frames: entry.audio_fade_out_frames,
                audio_role: "dialogue".to_string(),
            });
        }

        if export_options.include_clip_status_markers {
            if let Some(label) = build_clip_status_marker_label(entry, clip_opt) {
                item.markers
                    .push(FcpxmlMarker::new(RationalTime::zero(), label));
            }
        }

        items.push(item);
    }

    let music_active =
        export_options.include_music && music_rules.enabled && !music_tracks.is_empty();
    let audio_mix = if music_active {
        Some(compute_audio_mix_plan(
            plan,
            clips,
            music_tracks,
            music_rules,
        ))
    } else {
        None
    };

    let mut music_track_durations: HashMap<String, f64> = HashMap::new();
    if music_active {
        for track in music_tracks {
            music_track_durations.insert(track.id.clone(), track.duration_secs);
        }
    }

    let spec = FcpxmlTimelineSpec {
        project_name: safe_project_name.to_string(),
        timeline: timeline.clone(),
        items,
        audio_mix,
        music_track_durations,
        ducking_active: music_active
            && export_options.include_ducking
            && music_rules.ducking_enabled,
        ducking_mode: export_options.ducking_fallback_mode,
        timeline_markers,
    };

    export_fcpxml_timeline(&spec).map_err(CutError::from)
}

/// Atomically exports a V1-compatible FCPXML document to `output_path`.
pub fn export_fcpxml_to_file(
    output_path: &Path,
    project_name: &str,
    timeline: &TimelineSettings,
    plan: &CutPlan,
    clips: &[Clip],
) -> Result<()> {
    let xml = export_fcpxml(project_name, timeline, plan, clips)?;
    atomic_write(output_path, xml.as_bytes())?;
    tracing::info!(
        path = %output_path.display(),
        entries = plan.entries.len(),
        version = %timeline.fcpxml_version,
        "Exported FCPXML file"
    );
    Ok(())
}

/// Atomically exports a V2 FCPXML document (with J/L-cuts, fades, music, and ducking) to
/// `output_path`.
#[allow(clippy::too_many_arguments)]
pub fn export_fcpxml_v2_to_file(
    output_path: &Path,
    project_name: &str,
    timeline: &TimelineSettings,
    plan: &CutPlan,
    clips: &[Clip],
    music_tracks: &[MusicTrack],
    music_rules: &MusicRules,
    export_options: &ExportOptions,
) -> Result<()> {
    let xml = export_fcpxml_v2(
        project_name,
        timeline,
        plan,
        clips,
        music_tracks,
        music_rules,
        export_options,
    )?;
    atomic_write(output_path, xml.as_bytes())?;
    tracing::info!(
        path = %output_path.display(),
        entries = plan.entries.len(),
        music_tracks = music_tracks.len(),
        version = %timeline.fcpxml_version,
        "Exported V2 FCPXML file"
    );
    Ok(())
}

fn detect_chapter_markers(
    entries: &[CutEntry],
    entry_offsets: &[RationalTime],
    clips_by_id: &HashMap<&str, &Clip>,
    clips_by_path: &HashMap<&Path, &Clip>,
) -> Vec<(RationalTime, String)> {
    let mut markers: Vec<(RationalTime, String)> = Vec::new();
    let mut chapter_num: usize = 0;
    let mut last_creation_time: Option<DateTime<Utc>> = None;
    let mut last_gps: Option<GpsCoords> = None;

    for (idx, (entry, offset)) in entries.iter().zip(entry_offsets.iter()).enumerate() {
        let clip_opt = clips_by_id
            .get(entry.clip_id.as_str())
            .copied()
            .or_else(|| clips_by_path.get(entry.source_path.as_path()).copied());
        let meta = clip_opt.and_then(|c| c.metadata.as_ref());
        let creation_time = meta.and_then(|m| m.creation_time);
        let gps = meta.and_then(|m| m.gps);

        let starts_chapter = if idx == 0 {
            true
        } else {
            let date_changed = match (last_creation_time, creation_time) {
                (Some(prev), Some(curr)) => prev.date_naive() != curr.date_naive(),
                _ => false,
            };
            let time_gap_exceeded = match (last_creation_time, creation_time) {
                (Some(prev), Some(curr)) => {
                    (curr - prev).num_seconds().abs() > CHAPTER_TIME_GAP_SECS
                }
                _ => false,
            };
            let gps_jumped = match (last_gps, gps) {
                (Some(prev), Some(curr)) => haversine_km(prev, curr) > CHAPTER_GPS_DISTANCE_KM,
                _ => false,
            };
            date_changed || time_gap_exceeded || gps_jumped
        };

        if starts_chapter {
            chapter_num += 1;
            let label = format_chapter_label(chapter_num, creation_time);
            markers.push((*offset, label));
        }

        if creation_time.is_some() {
            last_creation_time = creation_time;
        }
        if gps.is_some() {
            last_gps = gps;
        }
    }

    markers
}

fn format_chapter_label(chapter_num: usize, creation_time: Option<DateTime<Utc>>) -> String {
    match creation_time {
        Some(dt) => format!("Kapitel {chapter_num} ({})", dt.format("%Y-%m-%d")),
        None => format!("Kapitel {chapter_num}"),
    }
}

fn haversine_km(a: GpsCoords, b: GpsCoords) -> f64 {
    if !a.latitude.is_finite()
        || !a.longitude.is_finite()
        || !b.latitude.is_finite()
        || !b.longitude.is_finite()
    {
        return 0.0;
    }
    const EARTH_RADIUS_KM: f64 = 6_371.0;
    let lat1 = a.latitude.to_radians();
    let lat2 = b.latitude.to_radians();
    let dlat = (b.latitude - a.latitude).to_radians();
    let dlon = (b.longitude - a.longitude).to_radians();
    let sin_dlat = (dlat / 2.0).sin();
    let sin_dlon = (dlon / 2.0).sin();
    let h = sin_dlat * sin_dlat + lat1.cos() * lat2.cos() * sin_dlon * sin_dlon;
    2.0 * EARTH_RADIUS_KM * h.clamp(0.0, 1.0).sqrt().asin()
}

fn build_clip_status_marker_label(entry: &CutEntry, clip: Option<&Clip>) -> Option<String> {
    let mut tags: Vec<&'static str> = Vec::new();
    if clip.is_some_and(|c| c.decision == ClipDecision::Favorite) {
        tags.push("Favorit");
    }
    if entry.speech_protected {
        tags.push("Sprache");
    }
    if clip
        .and_then(|c| c.metadata.as_ref())
        .is_some_and(|m| m.orientation == Orientation::Portrait)
    {
        tags.push("Hochformat 9:16");
    }
    if tags.is_empty() {
        None
    } else {
        Some(format!("Clip: {}", tags.join(" · ")))
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::path::PathBuf;
    use std::time::Instant;

    use chrono::{TimeZone, Utc};
    use quick_xml::events::Event;
    use quick_xml::Reader;

    use crate::models::{
        AnalysisCacheKey, Clip, ClipAnalysis, ClipDecision, CutEntry, CutPlan, CutRules,
        DuckingFallbackMode, ExportOptions, GpsCoords, JlCutRules, MediaMetadata, MusicRules,
        MusicTrack, Orientation, RationalTime, TimeWindowMetrics, TimelineSettings,
    };
    use crate::planner::generate_cut_plan_from_parts;

    use super::{export_fcpxml, export_fcpxml_v2};

    fn assert_well_formed_xml(xml: &str) {
        let mut reader = Reader::from_str(xml);
        reader.config_mut().trim_text(true);
        let mut buf = Vec::new();
        loop {
            match reader.read_event_into(&mut buf) {
                Ok(Event::Eof) => break,
                Ok(_) => {}
                Err(err) => panic!("Generated XML is not well-formed: {err}"),
            }
            buf.clear();
        }
    }

    fn test_timeline() -> TimelineSettings {
        TimelineSettings {
            fps_num: 25,
            fps_den: 1,
            width: 1920,
            height: 1080,
            fcpxml_version: "1.9".to_string(),
        }
    }

    fn make_clip(id: &str, name: &str, duration_secs: f64, has_speech: bool) -> Clip {
        let source_path = PathBuf::from(format!("C:/test/{name}.mp4"));
        let windows = if has_speech {
            vec![TimeWindowMetrics {
                start_secs: 0.0,
                end_secs: duration_secs,
                sharpness: 0.8,
                mean_luma: 0.5,
                clipped_black_ratio: 0.0,
                clipped_white_ratio: 0.0,
                shake_score: 0.1,
                motion_amount: 0.3,
                is_black: false,
                is_freeze: false,
                scene_change: false,
                audio_rms_db: Some(-18.0),
                speech_activity: true,
                end_click_detected: false,
                quality_score: 0.85,
            }]
        } else {
            vec![TimeWindowMetrics {
                start_secs: 0.0,
                end_secs: duration_secs,
                sharpness: 0.8,
                mean_luma: 0.5,
                clipped_black_ratio: 0.0,
                clipped_white_ratio: 0.0,
                shake_score: 0.1,
                motion_amount: 0.3,
                is_black: false,
                is_freeze: false,
                scene_change: false,
                audio_rms_db: Some(-30.0),
                speech_activity: false,
                end_click_detected: false,
                quality_score: 0.85,
            }]
        };

        Clip {
            id: id.to_string(),
            source_path: source_path.clone(),
            file_size: 1_000_000,
            modified_unix_secs: 1_700_000_000,
            metadata: Some(MediaMetadata {
                duration_secs,
                fps_num: 25,
                fps_den: 1,
                width: 1920,
                height: 1080,
                rotation: 0,
                orientation: Orientation::Landscape,
                codec: "h264".to_string(),
                bit_depth: Some(8),
                is_hdr: false,
                has_audio: true,
                audio_sample_rate: Some(48_000),
                audio_channels: Some(2),
                creation_time: None,
                camera_model: Some("TestCam".to_string()),
                gps: None,
                timecode: None,
                timecode_fps_num: None,
                timecode_fps_den: None,
                probe_version: 3,
            }),
            thumbnails: Vec::new(),
            analysis: Some(ClipAnalysis {
                cache_key: AnalysisCacheKey {
                    source_path,
                    file_size: 1_000_000,
                    modified_unix_secs: 1_700_000_000,
                },
                window_secs: duration_secs,
                windows,
                overall_score: 0.85,
                mean_audio_rms_db: Some(if has_speech { -18.0 } else { -30.0 }),
                visual_signature: None,
            }),
            decision: ClipDecision::Keep,
            user_overridden: false,
            rejection_reasons: Vec::new(),
            timeline_index: None,
            source_bounds: None,
            probe_error: None,
            transcript: None,
        }
    }

    fn make_three_clip_plan(timeline: &TimelineSettings) -> (Vec<Clip>, CutPlan) {
        let clips = vec![
            make_clip("c1", "clip_01", 6.0, false),
            make_clip("c2", "clip_02_speech", 6.0, true),
            make_clip("c3", "clip_03", 6.0, false),
        ];

        let entries = vec![
            CutEntry {
                clip_id: "c1".to_string(),
                source_path: clips[0].source_path.clone(),
                in_point: RationalTime::new(0, 1).expect("valid"),
                duration: RationalTime::new(4, 1).expect("valid"),
                timeline_offset: RationalTime::new(0, 1).expect("valid"),
                gain_db: Some(-3.0),
                speech_protected: false,
                end_click_trimmed: false,
                locked: false,
                j_cut_frames: Some(10),
                l_cut_frames: None,
                audio_fade_in_frames: 3,
                audio_fade_out_frames: 3,
                skip_or_move_reason: None,
            },
            CutEntry {
                clip_id: "c2".to_string(),
                source_path: clips[1].source_path.clone(),
                in_point: RationalTime::new(1, 1).expect("valid"),
                duration: RationalTime::new(4, 1).expect("valid"),
                timeline_offset: RationalTime::new(4, 1).expect("valid"),
                gain_db: Some(2.5),
                speech_protected: true,
                end_click_trimmed: false,
                locked: false,
                j_cut_frames: Some(10),
                l_cut_frames: Some(10),
                audio_fade_in_frames: 3,
                audio_fade_out_frames: 3,
                skip_or_move_reason: None,
            },
            CutEntry {
                clip_id: "c3".to_string(),
                source_path: clips[2].source_path.clone(),
                in_point: RationalTime::new(1, 1).expect("valid"),
                duration: RationalTime::new(4, 1).expect("valid"),
                timeline_offset: RationalTime::new(8, 1).expect("valid"),
                gain_db: None,
                speech_protected: false,
                end_click_trimmed: false,
                locked: false,
                j_cut_frames: None,
                l_cut_frames: None,
                audio_fade_in_frames: 0,
                audio_fade_out_frames: 0,
                skip_or_move_reason: None,
            },
        ];

        let plan = CutPlan {
            created_at: Utc::now(),
            seed: 42,
            timeline: timeline.clone(),
            total_duration: RationalTime::new(12, 1).expect("valid"),
            entries,
            excluded_clip_ids: Vec::new(),
            skipped_clip_reasons: BTreeMap::new(),
        };

        (clips, plan)
    }

    fn make_music_setup() -> ([MusicTrack; 1], MusicRules) {
        let track = MusicTrack {
            id: "m1".to_string(),
            source_path: PathBuf::from("C:/test/music_bed.wav"),
            duration_secs: 20.0,
            gain_db: -6.0,
            beats_secs: Vec::new(),
        };
        let rules = MusicRules {
            enabled: true,
            fade_in_secs: 1.0,
            fade_out_secs: 1.0,
            crossfade_secs: 2.0,
            ducking_enabled: true,
            duck_db: -12.0,
            duck_lead_in_secs: 0.4,
            duck_hold_out_secs: 0.4,
            duck_ramp_secs: 0.4,
            gap_bridge_secs: 1.0,
            non_speech_clip_gain_db: -6.0,
        };
        ([track], rules)
    }

    #[test]
    fn v1_export_remains_compatible_and_well_formed() {
        let timeline = test_timeline();
        let (clips, plan) = make_three_clip_plan(&timeline);

        let xml =
            export_fcpxml("V1 Compat", &timeline, &plan, &clips).expect("v1 export should succeed");

        assert_well_formed_xml(&xml);
        assert!(xml.contains("<fcpxml version=\"1.9\">"));
        assert!(!xml.contains("srcEnable=\"video\""));
        assert!(!xml.contains("lane=\"-1\""));
        assert!(!xml.contains("lane=\"-2\""));
        assert!(xml.contains("<adjust-volume amount=\"-3.0dB\"/>"));
        assert!(xml.contains("<adjust-volume amount=\"+2.5dB\"/>"));
    }

    #[test]
    fn v2_jl_cuts_emit_detached_audio_with_exact_rational_times_and_fades() {
        let timeline = test_timeline();
        let (clips, plan) = make_three_clip_plan(&timeline);
        let options = ExportOptions {
            include_jl_cuts: true,
            include_music: false,
            include_ducking: false,
            ducking_fallback_mode: DuckingFallbackMode::Keyframes,
            include_chapter_markers: false,
            include_clip_status_markers: false,
            export_srt_subtitles: false,
        };

        let xml = export_fcpxml_v2(
            "JL Test",
            &timeline,
            &plan,
            &clips,
            &[],
            &MusicRules::default(),
            &options,
        )
        .expect("v2 jl export should succeed");

        assert_well_formed_xml(&xml);
        assert!(xml.contains("srcEnable=\"video\""));
        assert!(xml.contains("lane=\"-1\""));
        assert!(xml.contains("srcEnable=\"audio\""));
        assert!(xml.contains("audioRole=\"dialogue\""));

        // Clip 2: parent start=1s, j=10/25s=2/5s, l=10/25s=2/5s
        // -> local offset = 1 - 2/5 = 3/5s, start = 3/5s, duration = 4 + 2/5 + 2/5 = 24/5s
        let expected_jl = "offset=\"3/5s\" start=\"3/5s\" duration=\"24/5s\"";
        let expected_fade_in = "<fadeIn type=\"easeInOut\" duration=\"3/25s\"/>";
        let expected_fade_out = "<fadeOut type=\"easeInOut\" duration=\"3/25s\"/>";
        assert!(xml.contains(expected_jl));
        assert!(xml.contains("<adjust-volume amount=\"+2.5dB\"/>"));
        assert!(xml.contains(expected_fade_in));
        assert!(xml.contains(expected_fade_out));

        // Clip 1 has offset=0s, so j_cut_frames=10 clamps to 0s -> offset=0s start=0s duration=4s
        let expected_clamped = "lane=\"-1\" offset=\"0s\" start=\"0s\" duration=\"4/1s\"";
        assert!(xml.contains(expected_clamped));

        // Clip 3 has no J/L or fades, so only 2 detached lane="-1" clips exist.
        let detached_count = xml.matches("lane=\"-1\"").count();
        assert_eq!(detached_count, 2);
    }

    #[test]
    fn v2_include_jl_cuts_false_emits_standard_combined_clips() {
        let timeline = test_timeline();
        let (clips, plan) = make_three_clip_plan(&timeline);
        let options = ExportOptions {
            include_jl_cuts: false,
            include_music: false,
            include_ducking: false,
            ducking_fallback_mode: DuckingFallbackMode::Keyframes,
            include_chapter_markers: false,
            include_clip_status_markers: false,
            export_srt_subtitles: false,
        };

        let xml = export_fcpxml_v2(
            "No JL",
            &timeline,
            &plan,
            &clips,
            &[],
            &MusicRules::default(),
            &options,
        )
        .expect("v2 export with jl disabled should succeed");

        assert_well_formed_xml(&xml);
        assert!(!xml.contains("srcEnable=\"video\""));
        assert!(!xml.contains("lane=\"-1\""));
        assert!(!xml.contains("<fadeIn"));
        assert!(xml.contains("<adjust-volume amount=\"-3.0dB\"/>"));
        assert!(xml.contains("<adjust-volume amount=\"+2.5dB\"/>"));
    }

    #[test]
    fn v2_music_keyframes_mode_emits_keyframe_animation_on_lane_minus_2() {
        let timeline = test_timeline();
        let (clips, plan) = make_three_clip_plan(&timeline);
        let (music_tracks, music_rules) = make_music_setup();
        let options = ExportOptions {
            include_jl_cuts: false,
            include_music: true,
            include_ducking: true,
            ducking_fallback_mode: DuckingFallbackMode::Keyframes,
            include_chapter_markers: false,
            include_clip_status_markers: false,
            export_srt_subtitles: false,
        };

        let xml = export_fcpxml_v2(
            "Music Keyframes",
            &timeline,
            &plan,
            &clips,
            &music_tracks,
            &music_rules,
            &options,
        )
        .expect("keyframed music export should succeed");

        assert_well_formed_xml(&xml);
        assert!(xml.contains("music_bed.wav"));
        assert!(xml.contains("lane=\"-2\""));
        assert!(xml.contains("audioRole=\"music\""));
        assert!(xml.contains("<param name=\"amount\">"));
        assert!(xml.contains("<keyframeAnimation>"));
        // Base -6.0dB + unducked 0.0dB = -6.0dB; base -6.0dB + duck -12.0dB = -18.0dB
        let fade_in_1s = "<fadeIn type=\"easeInOut\" duration=\"1/1s\"/>";
        let fade_out_1s = "<fadeOut type=\"easeInOut\" duration=\"1/1s\"/>";
        assert!(xml.contains("value=\"-6.0dB\""));
        assert!(xml.contains("value=\"-18.0dB\""));
        assert!(xml.contains(fade_in_1s));
        assert!(xml.contains(fade_out_1s));
        assert!(!xml.contains("<marker "));
    }

    #[test]
    fn v2_music_segmented_mode_splits_segments_with_boundary_fades_and_markers() {
        let timeline = test_timeline();
        let (clips, plan) = make_three_clip_plan(&timeline);
        let (music_tracks, music_rules) = make_music_setup();
        let options = ExportOptions {
            include_jl_cuts: false,
            include_music: true,
            include_ducking: true,
            ducking_fallback_mode: DuckingFallbackMode::Segmented,
            include_chapter_markers: false,
            include_clip_status_markers: false,
            export_srt_subtitles: false,
        };

        let xml = export_fcpxml_v2(
            "Music Segmented",
            &timeline,
            &plan,
            &clips,
            &music_tracks,
            &music_rules,
            &options,
        )
        .expect("segmented music export should succeed");

        assert_well_formed_xml(&xml);
        assert!(!xml.contains("<keyframeAnimation>"));
        let music_clip_count = xml.matches("lane=\"-2\"").count();
        assert_eq!(music_clip_count, 3);
        let fade_in_1s = "<fadeIn type=\"easeInOut\" duration=\"1/1s\"/>";
        let fade_in_3f = "<fadeIn type=\"easeInOut\" duration=\"3/25s\"/>";
        let fade_out_3f = "<fadeOut type=\"easeInOut\" duration=\"3/25s\"/>";
        let fade_out_1s = "<fadeOut type=\"easeInOut\" duration=\"1/1s\"/>";
        assert!(xml.contains("<adjust-volume amount=\"-6.0dB\"/>"));
        assert!(xml.contains("<adjust-volume amount=\"-18.0dB\"/>"));
        assert!(xml.contains(fade_in_1s));
        assert!(xml.contains(fade_in_3f));
        assert!(xml.contains(fade_out_3f));
        assert!(xml.contains(fade_out_1s));
        assert!(xml.contains("<marker "));
        assert!(xml.contains("Ducking Start"));
        assert!(xml.contains("Ducking Ende"));
    }

    #[test]
    fn v2_music_markers_only_mode_emits_base_music_and_markers() {
        let timeline = test_timeline();
        let (clips, plan) = make_three_clip_plan(&timeline);
        let (music_tracks, music_rules) = make_music_setup();
        let options = ExportOptions {
            include_jl_cuts: false,
            include_music: true,
            include_ducking: true,
            ducking_fallback_mode: DuckingFallbackMode::MarkersOnly,
            include_chapter_markers: false,
            include_clip_status_markers: false,
            export_srt_subtitles: false,
        };

        let xml = export_fcpxml_v2(
            "Music MarkersOnly",
            &timeline,
            &plan,
            &clips,
            &music_tracks,
            &music_rules,
            &options,
        )
        .expect("markers-only music export should succeed");

        assert_well_formed_xml(&xml);
        assert!(!xml.contains("<keyframeAnimation>"));
        let music_clip_count = xml.matches("lane=\"-2\"").count();
        assert_eq!(music_clip_count, 1);
        assert!(xml.contains("<adjust-volume amount=\"-6.0dB\"/>"));
        assert!(!xml.contains("<adjust-volume amount=\"-18.0dB\"/>"));
        assert!(xml.contains("<marker "));
        assert!(xml.contains("Ducking Start"));
        assert!(xml.contains("Ducking Ende"));
    }

    #[test]
    fn benchmark_300_clips_plan_and_v2_export() {
        let timeline = test_timeline();
        let clips: Vec<Clip> = (0..300)
            .map(|i| {
                let id = format!("clip_{i:03}");
                let name = format!("holiday_{i:03}");
                let mut clip = make_clip(&id, &name, 6.0, i % 5 == 0);
                clip.modified_unix_secs = 1_700_000_000 + (i as i64) * 30;
                clip
            })
            .collect();

        let (music_tracks, music_rules) = make_music_setup();
        let rules = CutRules {
            jl_cuts: JlCutRules {
                enabled: true,
                ..JlCutRules::default()
            },
            music: music_rules.clone(),
            ..CutRules::default()
        };

        let options = ExportOptions {
            include_jl_cuts: true,
            include_music: true,
            include_ducking: true,
            ducking_fallback_mode: DuckingFallbackMode::Keyframes,
            include_chapter_markers: true,
            include_clip_status_markers: false,
            export_srt_subtitles: false,
        };

        let started = Instant::now();
        let plan = generate_cut_plan_from_parts(&clips, &rules, &timeline)
            .expect("300-clip cut plan should succeed");
        let xml = export_fcpxml_v2(
            "Benchmark 300",
            &timeline,
            &plan,
            &clips,
            &music_tracks,
            &music_rules,
            &options,
        )
        .expect("300-clip v2 export should succeed");
        let elapsed = started.elapsed();

        assert_well_formed_xml(&xml);
        assert_eq!(plan.entries.len(), 300);
        assert!(xml.contains("lane=\"-2\""));
        assert!(
            elapsed.as_secs_f64() < 5.0,
            "300-clip plan + export took too long: {elapsed:?}"
        );
    }

    #[test]
    fn export_v2_chapter_markers_on_day_and_gps_change() {
        let timeline = test_timeline();
        let (mut clips, plan) = make_three_clip_plan(&timeline);

        let berlin = GpsCoords {
            latitude: 52.5200,
            longitude: 13.4050,
            altitude: None,
        };
        let munich = GpsCoords {
            latitude: 48.1351,
            longitude: 11.5820,
            altitude: None,
        };

        if let Some(meta) = clips[0].metadata.as_mut() {
            meta.creation_time = Utc.with_ymd_and_hms(2025, 7, 10, 9, 0, 0).single();
            meta.gps = Some(berlin);
        }
        if let Some(meta) = clips[1].metadata.as_mut() {
            meta.creation_time = Utc.with_ymd_and_hms(2025, 7, 10, 10, 0, 0).single();
            meta.gps = Some(munich);
        }
        if let Some(meta) = clips[2].metadata.as_mut() {
            meta.creation_time = Utc.with_ymd_and_hms(2025, 7, 11, 9, 30, 0).single();
            meta.gps = Some(munich);
        }

        let options_on = ExportOptions {
            include_jl_cuts: false,
            include_music: false,
            include_ducking: false,
            ducking_fallback_mode: DuckingFallbackMode::Keyframes,
            include_chapter_markers: true,
            include_clip_status_markers: false,
            export_srt_subtitles: false,
        };
        let xml_on = export_fcpxml_v2(
            "Chapter Markers On",
            &timeline,
            &plan,
            &clips,
            &[],
            &MusicRules::default(),
            &options_on,
        )
        .expect("chapter marker export should succeed");

        assert_well_formed_xml(&xml_on);
        assert!(xml_on.contains("value=\"Kapitel 1 (2025-07-10)\""));
        assert!(xml_on.contains("value=\"Kapitel 2 (2025-07-10)\""));
        assert!(xml_on.contains("value=\"Kapitel 3 (2025-07-11)\""));
        let marker_count = xml_on.matches("<marker ").count();
        assert_eq!(marker_count, 3);

        let options_off = ExportOptions {
            include_chapter_markers: false,
            ..options_on
        };
        let xml_off = export_fcpxml_v2(
            "Chapter Markers Off",
            &timeline,
            &plan,
            &clips,
            &[],
            &MusicRules::default(),
            &options_off,
        )
        .expect("chapter marker disabled export should succeed");

        assert_well_formed_xml(&xml_off);
        assert!(!xml_off.contains("<marker "));
        assert!(!xml_off.contains("Kapitel 1"));
    }

    #[test]
    fn export_v2_clip_status_markers_optional() {
        let timeline = test_timeline();
        let (mut clips, plan) = make_three_clip_plan(&timeline);

        clips[0].decision = ClipDecision::Favorite;
        clips[1].decision = ClipDecision::Favorite;
        if let Some(meta) = clips[2].metadata.as_mut() {
            meta.width = 1080;
            meta.height = 1920;
            meta.orientation = Orientation::Portrait;
        }

        let options_on = ExportOptions {
            include_jl_cuts: false,
            include_music: false,
            include_ducking: false,
            ducking_fallback_mode: DuckingFallbackMode::Keyframes,
            include_chapter_markers: false,
            include_clip_status_markers: true,
            export_srt_subtitles: false,
        };
        let xml_on = export_fcpxml_v2(
            "Clip Status On",
            &timeline,
            &plan,
            &clips,
            &[],
            &MusicRules::default(),
            &options_on,
        )
        .expect("clip status marker export should succeed");

        assert_well_formed_xml(&xml_on);
        assert!(xml_on.contains("value=\"Clip: Favorit\""));
        assert!(xml_on.contains("value=\"Clip: Favorit · Sprache\""));
        assert!(xml_on.contains("value=\"Clip: Hochformat 9:16\""));
        let marker_count = xml_on.matches("<marker ").count();
        assert_eq!(marker_count, 3);

        let options_off = ExportOptions {
            include_clip_status_markers: false,
            ..options_on
        };
        let xml_off = export_fcpxml_v2(
            "Clip Status Off",
            &timeline,
            &plan,
            &clips,
            &[],
            &MusicRules::default(),
            &options_off,
        )
        .expect("clip status marker disabled export should succeed");

        assert_well_formed_xml(&xml_off);
        assert!(!xml_off.contains("<marker "));
        assert!(!xml_off.contains("Favorit"));
        assert!(!xml_off.contains("Sprache"));
        assert!(!xml_off.contains("Hochformat 9:16"));
    }
}
