//! Hybrid target-duration cutdown and optional beat-sync snapping for deterministic cut plans.
//!
//! - [`apply_target_duration_cutdown`] reduces a plan that exceeds `rules.target_duration_secs`
//!   in two stages:
//!   1. Proportional day/cluster thinning of unlocked, non-Favorite entries (preferring clusters
//!      with more than one clip so every day/location keeps representation).
//!   2. Gentle proportional trimming of remaining unlocked entries toward
//!      `rules.min_clip_duration_secs` on the frame grid without ever cutting into detected
//!      `speech_activity` windows.
//! - [`apply_beat_sync_to_entries`] optionally snaps unlocked cut boundaries to the nearest
//!   background-music beat within `±max_shift_secs` while respecting minimum clip duration,
//!   source bounds, and speech protection.

use std::cmp::Ordering;
use std::collections::{BTreeMap, HashMap};

use crate::camera_sync::effective_clip_timestamp_millis;
use crate::models::{
    CameraOffset, Clip, ClipDecision, CutEntry, CutRules, MusicRules, MusicTrack, RationalTime,
    TimelineSettings,
};
use crate::planner::audio_mix::plan_music_sequence;
use crate::planner::trim::effective_source_bounds;

/// German explanation recorded when a clip is removed during target-duration cutdown.
pub const REASON_CUTDOWN_REMOVED: &str = "Cutdown: für Ziel-Gesamtlänge gekürzt";

/// Milliseconds in one UTC calendar day, used for day-bucket clustering.
const MILLIS_PER_DAY: i64 = 86_400_000;

/// Default quality score assumed for clips without finite cached analysis.
const DEFAULT_QUALITY_SCORE: f32 = 0.5;

/// Small floating-point tolerance in seconds for boundary comparisons.
const TIME_EPSILON: f64 = 1e-6;

/// Small floating-point tolerance in frames to avoid rounding noise on exact boundaries.
const FRAME_EPSILON: f64 = 1e-9;

/// Minimum allowed clip duration in seconds after beat-sync snapping.
const MIN_BEAT_SYNC_DURATION_SECS: f64 = 1.0;

/// Minimum allowed beat-sync search window half-width in seconds.
const MIN_BEAT_SHIFT_SECS: f64 = 0.05;

/// Maximum allowed beat-sync search window half-width in seconds.
const MAX_BEAT_SHIFT_SECS: f64 = 1.5;

/// Fallback beat-sync search window half-width when input is non-finite.
const DEFAULT_BEAT_SHIFT_SECS: f64 = 0.5;

/// Minimum separation in seconds between deduplicated timeline beat timestamps.
const BEAT_DEDUP_EPSILON_SECS: f64 = 1e-3;

/// Per-cluster summary used during Stage 1 proportional cutdown thinning.
struct ClusterStats {
    total_count: usize,
    removable_duration_secs: f64,
    lowest_quality_entry: Option<(usize, f32, String)>,
}

/// Applies two-stage hybrid target-duration cutdown to `entries`, updating `excluded_clip_ids`,
/// `skipped_clip_reasons`, and exact rational `timeline_offset` values.
///
/// Returns the updated exact rational total duration of the timeline.
pub fn apply_target_duration_cutdown(
    entries: &mut Vec<CutEntry>,
    excluded_clip_ids: &mut Vec<String>,
    skipped_clip_reasons: &mut BTreeMap<String, String>,
    clips: &[Clip],
    rules: &CutRules,
    timeline: &TimelineSettings,
    camera_offsets: &[CameraOffset],
) -> RationalTime {
    let current_total = recompute_offsets_and_total(entries);
    let Some(target_secs) = rules.target_duration_secs else {
        return current_total;
    };
    if !target_secs.is_finite() || target_secs <= 0.0 {
        return current_total;
    }
    if current_total.to_seconds() <= target_secs + TIME_EPSILON {
        return current_total;
    }

    let clip_map: HashMap<&str, &Clip> = clips.iter().map(|c| (c.id.as_str(), c)).collect();

    // Stage 1: Hybrid proportional thinning per day/cluster.
    let mut running_secs = current_total.to_seconds();
    while running_secs > target_secs + TIME_EPSILON {
        let Some(drop_idx) = select_stage1_drop_index(entries, &clip_map, camera_offsets) else {
            break;
        };

        let removed = entries.remove(drop_idx);
        running_secs = (running_secs - removed.duration.to_seconds()).max(0.0);
        let reason = REASON_CUTDOWN_REMOVED.to_string();
        skipped_clip_reasons.insert(removed.clip_id.clone(), reason);
        if !excluded_clip_ids.iter().any(|id| id == &removed.clip_id) {
            excluded_clip_ids.push(removed.clip_id);
        }
    }

    // Stage 2: Gentle proportional duration trimming on unlocked entries.
    if running_secs > target_secs + TIME_EPSILON {
        if let Some(fps) = valid_fps(timeline) {
            apply_stage2_gentle_trim(entries, &clip_map, rules, timeline, fps, target_secs);
        }
    }

    recompute_offsets_and_total(entries)
}

/// Snaps unlocked cut boundaries to the nearest background-music beat within
/// `±max_shift_secs.clamp(0.05, 1.5)` while respecting minimum clip duration (`>= 1.0s` and
/// `>= 1` frame), source bounds, and `speech_activity` protection.
///
/// Recomputes exact rational `timeline_offset` values for all entries and returns the updated
/// total duration.
pub fn apply_beat_sync_to_entries(
    entries: &mut [CutEntry],
    clips: &[Clip],
    music_tracks: &[MusicTrack],
    music_rules: &MusicRules,
    max_shift_secs: f64,
    timeline: &TimelineSettings,
) -> RationalTime {
    let initial_total = recompute_offsets_and_total(entries);
    if entries.len() < 2 || !music_rules.enabled || music_tracks.is_empty() {
        return initial_total;
    }

    let Some(fps) = valid_fps(timeline) else {
        return initial_total;
    };

    let shift_limit = if max_shift_secs.is_finite() {
        max_shift_secs.clamp(MIN_BEAT_SHIFT_SECS, MAX_BEAT_SHIFT_SECS)
    } else {
        DEFAULT_BEAT_SHIFT_SECS
    };

    let total_secs = initial_total.to_seconds();
    let beats = collect_timeline_beats(music_tracks, music_rules, total_secs, shift_limit);
    if beats.is_empty() {
        return initial_total;
    }

    let clip_map: HashMap<&str, &Clip> = clips.iter().map(|c| (c.id.as_str(), c)).collect();
    let count = entries.len();
    let mut running = RationalTime::zero();

    for (idx, entry) in entries.iter_mut().enumerate() {
        entry.timeline_offset = running;

        if idx + 1 < count && !entry.locked {
            let offset_secs = running.to_seconds();
            let cur_dur_secs = entry.duration.to_seconds();
            let end_secs = offset_secs + cur_dur_secs;

            if let Some(beat_secs) = find_nearest_beat(&beats, end_secs, shift_limit) {
                let desired_dur_secs = beat_secs - offset_secs;
                let new_frames = (desired_dur_secs * fps).round() as i64;
                if new_frames >= 1 {
                    if let Ok(new_dur) =
                        RationalTime::from_frames(new_frames, timeline.fps_num, timeline.fps_den)
                    {
                        let clip = clip_map.get(entry.clip_id.as_str()).copied();
                        if can_apply_beat_duration(entry, clip, new_dur, cur_dur_secs) {
                            entry.duration = new_dur;
                        }
                    }
                }
            }
        }

        if let Ok(next) = running.add(entry.duration) {
            running = next;
        }
    }

    running
}

/// Recomputes sequential exact rational `timeline_offset` values and returns total duration.
fn recompute_offsets_and_total(entries: &mut [CutEntry]) -> RationalTime {
    let mut running = RationalTime::zero();
    for entry in entries.iter_mut() {
        entry.timeline_offset = running;
        if let Ok(next) = running.add(entry.duration) {
            running = next;
        }
    }
    running
}

/// Returns the positive finite frame rate for `timeline`, or `None` if invalid.
fn valid_fps(timeline: &TimelineSettings) -> Option<f64> {
    if timeline.fps_num == 0 || timeline.fps_den == 0 {
        return None;
    }
    let fps = f64::from(timeline.fps_num) / f64::from(timeline.fps_den);
    if fps.is_finite() && fps > 0.0 {
        Some(fps)
    } else {
        None
    }
}

/// Computes a deterministic UTC day bucket cluster key using `camera_offsets`,
/// falling back to `None` (a single shared fallback cluster) when no creation timestamp exists.
fn entry_cluster_key(clip: Option<&Clip>, camera_offsets: &[CameraOffset]) -> Option<i64> {
    let ts_millis = effective_clip_timestamp_millis(clip?, camera_offsets)?;
    Some(ts_millis.div_euclid(MILLIS_PER_DAY))
}

/// Returns the finite overall quality score for a clip, defaulting to `0.5` when unanalyzed.
fn clip_quality_score(clip: Option<&Clip>) -> f32 {
    clip.and_then(|c| c.analysis.as_ref())
        .map(|a| a.overall_score)
        .filter(|s| s.is_finite())
        .unwrap_or(DEFAULT_QUALITY_SCORE)
}

/// Selects the next entry index to drop in Stage 1 cutdown thinning.
///
/// Prefers clusters with more than one remaining clip so every day/location keeps representation,
/// picks the cluster with the highest removable duration share, and selects its lowest-quality
/// removable (unlocked, non-Favorite) entry.
fn select_stage1_drop_index(
    entries: &[CutEntry],
    clip_map: &HashMap<&str, &Clip>,
    camera_offsets: &[CameraOffset],
) -> Option<usize> {
    let mut clusters: BTreeMap<Option<i64>, ClusterStats> = BTreeMap::new();

    for (idx, entry) in entries.iter().enumerate() {
        let clip = clip_map.get(entry.clip_id.as_str()).copied();
        let key = entry_cluster_key(clip, camera_offsets);
        let stats = clusters.entry(key).or_insert(ClusterStats {
            total_count: 0,
            removable_duration_secs: 0.0,
            lowest_quality_entry: None,
        });
        stats.total_count += 1;

        let is_favorite = clip.is_some_and(|c| c.decision == ClipDecision::Favorite);
        if entry.locked || is_favorite {
            continue;
        }

        let dur_secs = entry.duration.to_seconds().max(0.0);
        stats.removable_duration_secs += dur_secs;

        let score = clip_quality_score(clip);
        let should_replace = match &stats.lowest_quality_entry {
            None => true,
            Some((_, best_score, best_id)) => match score.total_cmp(best_score) {
                Ordering::Less => true,
                Ordering::Equal => entry.clip_id < *best_id,
                Ordering::Greater => false,
            },
        };
        if should_replace {
            stats.lowest_quality_entry = Some((idx, score, entry.clip_id.clone()));
        }
    }

    let has_multi_clip_removable = clusters
        .values()
        .any(|s| s.total_count > 1 && s.lowest_quality_entry.is_some());

    let mut chosen: Option<(Option<i64>, f64, f32, usize)> = None;
    for (key, stats) in &clusters {
        let Some((entry_idx, entry_score, _)) = stats.lowest_quality_entry else {
            continue;
        };
        if has_multi_clip_removable && stats.total_count <= 1 {
            continue;
        }

        let better = match chosen {
            None => true,
            Some((best_key, best_dur, best_score, _)) => {
                match stats.removable_duration_secs.total_cmp(&best_dur) {
                    Ordering::Greater => true,
                    Ordering::Equal => match entry_score.total_cmp(&best_score) {
                        Ordering::Less => true,
                        Ordering::Equal => *key < best_key,
                        Ordering::Greater => false,
                    },
                    Ordering::Less => false,
                }
            }
        };
        if better {
            chosen = Some((*key, stats.removable_duration_secs, entry_score, entry_idx));
        }
    }

    chosen.map(|(_, _, _, idx)| idx)
}

/// Returns the minimum safe `out_secs` inside `[in_secs, current_out_secs]` so that shortening
/// never cuts into any detected `speech_activity` analysis window.
fn speech_protected_min_out_secs(clip: &Clip, in_secs: f64, current_out_secs: f64) -> f64 {
    let Some(analysis) = clip.analysis.as_ref() else {
        return in_secs;
    };

    let mut min_out = in_secs;
    for win in &analysis.windows {
        if !win.speech_activity || !win.start_secs.is_finite() || !win.end_secs.is_finite() {
            continue;
        }
        if win.end_secs > in_secs + TIME_EPSILON && win.start_secs < current_out_secs - TIME_EPSILON
        {
            let needed = win.end_secs.min(current_out_secs);
            if needed > min_out {
                min_out = needed;
            }
        }
    }
    min_out
}

/// Applies Stage 2 gentle proportional trimming to unlocked entries toward
/// `rules.min_clip_duration_secs` (snapped to the frame grid) without cutting into speech.
fn apply_stage2_gentle_trim(
    entries: &mut [CutEntry],
    clip_map: &HashMap<&str, &Clip>,
    rules: &CutRules,
    timeline: &TimelineSettings,
    fps: f64,
    target_secs: f64,
) {
    let total_secs: f64 = entries.iter().map(|e| e.duration.to_seconds()).sum();
    let excess_secs = total_secs - target_secs;
    if excess_secs <= TIME_EPSILON {
        return;
    }

    let min_rule_secs = if rules.min_clip_duration_secs.is_finite() {
        rules.min_clip_duration_secs.max(0.0)
    } else {
        0.0
    };
    let one_frame_secs = 1.0 / fps;

    // Collect (index, cur_frames, min_frames, trimmable_secs) for unlocked trimmable entries.
    let mut plan_items: Vec<(usize, i64, i64, f64)> = Vec::new();
    let mut total_trimmable_secs = 0.0_f64;

    for (idx, entry) in entries.iter().enumerate() {
        if entry.locked {
            continue;
        }

        let in_secs = entry.in_point.to_seconds();
        let cur_dur_secs = entry.duration.to_seconds();
        let cur_out_secs = in_secs + cur_dur_secs;
        let clip = clip_map.get(entry.clip_id.as_str()).copied();

        let speech_min_out = match clip {
            Some(c) => speech_protected_min_out_secs(c, in_secs, cur_out_secs),
            None => in_secs,
        };
        let min_dur_secs = min_rule_secs
            .max(one_frame_secs)
            .max(speech_min_out - in_secs)
            .min(cur_dur_secs);

        let cur_frames = (cur_dur_secs * fps).round().max(1.0) as i64;
        let raw_min = (min_dur_secs * fps - FRAME_EPSILON).ceil().max(1.0) as i64;
        let min_frames = raw_min.min(cur_frames);

        if min_frames < cur_frames {
            let trimmable = (cur_frames - min_frames) as f64 / fps;
            total_trimmable_secs += trimmable;
            plan_items.push((idx, cur_frames, min_frames, trimmable));
        }
    }

    if total_trimmable_secs <= TIME_EPSILON {
        return;
    }

    let trim_ratio = (excess_secs / total_trimmable_secs).clamp(0.0, 1.0);
    for (idx, cur_frames, min_frames, trimmable_secs) in plan_items {
        let cur_dur_secs = cur_frames as f64 / fps;
        let desired_secs = cur_dur_secs - trimmable_secs * trim_ratio;
        let snapped_frames = (desired_secs * fps).round() as i64;
        let new_frames = snapped_frames.clamp(min_frames, cur_frames);
        if new_frames < cur_frames {
            if let Ok(new_dur) =
                RationalTime::from_frames(new_frames, timeline.fps_num, timeline.fps_den)
            {
                entries[idx].duration = new_dur;
            }
        }
    }
}

/// Maps all `MusicTrack.beats_secs` onto timeline seconds via [`plan_music_sequence`].
fn collect_timeline_beats(
    music_tracks: &[MusicTrack],
    music_rules: &MusicRules,
    total_secs: f64,
    shift_limit: f64,
) -> Vec<f64> {
    let placements = plan_music_sequence(music_tracks, music_rules, total_secs);
    if placements.is_empty() {
        return Vec::new();
    }

    let track_map: HashMap<&str, &MusicTrack> =
        music_tracks.iter().map(|t| (t.id.as_str(), t)).collect();
    let max_time = total_secs + shift_limit;
    let mut beats: Vec<f64> = Vec::new();

    for placement in &placements {
        let Some(track) = track_map.get(placement.track_id.as_str()) else {
            continue;
        };
        let src_start = placement.source_start_secs;
        let src_end = src_start + placement.duration_secs;

        for &beat_secs in &track.beats_secs {
            if !beat_secs.is_finite() {
                continue;
            }
            if beat_secs + TIME_EPSILON < src_start || beat_secs > src_end + TIME_EPSILON {
                continue;
            }
            let timeline_beat = placement.timeline_start_secs + (beat_secs - src_start);
            if timeline_beat.is_finite()
                && timeline_beat >= 0.0
                && timeline_beat <= max_time + TIME_EPSILON
            {
                beats.push(timeline_beat);
            }
        }
    }

    beats.sort_by(f64::total_cmp);
    let mut deduped: Vec<f64> = Vec::with_capacity(beats.len());
    for beat in beats {
        let is_dup = deduped
            .last()
            .is_some_and(|prev| (beat - *prev).abs() < BEAT_DEDUP_EPSILON_SECS);
        if !is_dup {
            deduped.push(beat);
        }
    }
    deduped
}

/// Finds the nearest timeline beat timestamp within `±shift_limit` of `target_secs`.
fn find_nearest_beat(beats: &[f64], target_secs: f64, shift_limit: f64) -> Option<f64> {
    let mut best: Option<(f64, f64)> = None;
    for &beat in beats {
        let dist = (beat - target_secs).abs();
        if dist > shift_limit + TIME_EPSILON {
            continue;
        }
        let is_better = match best {
            None => true,
            Some((best_dist, best_beat)) => match dist.total_cmp(&best_dist) {
                Ordering::Less => true,
                Ordering::Equal => beat < best_beat,
                Ordering::Greater => false,
            },
        };
        if is_better {
            best = Some((dist, beat));
        }
    }
    best.map(|(_, beat)| beat)
}

/// Validates whether snapping `entry` to `new_dur` satisfies minimum duration, source bounds,
/// and speech protection rules.
fn can_apply_beat_duration(
    entry: &CutEntry,
    clip: Option<&Clip>,
    new_dur: RationalTime,
    cur_dur_secs: f64,
) -> bool {
    let new_dur_secs = new_dur.to_seconds();
    if !new_dur_secs.is_finite() || new_dur_secs + TIME_EPSILON < MIN_BEAT_SYNC_DURATION_SECS {
        return false;
    }

    let in_secs = entry.in_point.to_seconds();
    let new_out_secs = in_secs + new_dur_secs;

    if let Some(c) = clip {
        if let Some(bounds) = effective_source_bounds(c) {
            if new_out_secs > bounds.end_secs + TIME_EPSILON {
                return false;
            }
        }

        if new_dur_secs + TIME_EPSILON < cur_dur_secs {
            let cur_out_secs = in_secs + cur_dur_secs;
            let min_out = speech_protected_min_out_secs(c, in_secs, cur_out_secs);
            if new_out_secs + TIME_EPSILON < min_out {
                return false;
            }
        }
    }

    true
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use chrono::{DateTime, TimeZone, Utc};

    use super::*;
    use crate::models::{
        AnalysisCacheKey, ClipAnalysis, MediaMetadata, Orientation, TimeWindowMetrics,
    };

    fn utc_day(day: u32, hour: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2025, 7, day, hour, 0, 0)
            .single()
            .expect("valid UTC datetime")
    }

    fn make_windows(
        duration_secs: f64,
        speech_range: Option<(f64, f64)>,
    ) -> Vec<TimeWindowMetrics> {
        let count = (duration_secs * 2.0).ceil() as usize;
        (0..count)
            .map(|idx| {
                let start = idx as f64 * 0.5;
                let end = ((idx + 1) as f64 * 0.5).min(duration_secs);
                let speech = speech_range.is_some_and(|(s, e)| end > s && start < e);
                TimeWindowMetrics {
                    start_secs: start,
                    end_secs: end,
                    sharpness: 0.8,
                    mean_luma: 0.5,
                    clipped_black_ratio: 0.0,
                    clipped_white_ratio: 0.0,
                    shake_score: 0.1,
                    motion_amount: 0.3,
                    is_black: false,
                    is_freeze: false,
                    scene_change: false,
                    audio_rms_db: Some(-20.0),
                    speech_activity: speech,
                    end_click_detected: false,
                    quality_score: 0.8,
                }
            })
            .collect()
    }

    fn make_clip(
        id: &str,
        duration_secs: f64,
        score: f32,
        decision: ClipDecision,
        creation_time: Option<DateTime<Utc>>,
        speech_range: Option<(f64, f64)>,
    ) -> Clip {
        let source_path = PathBuf::from(format!("C:/footage/{id}.mp4"));
        let cache_key = AnalysisCacheKey {
            source_path: source_path.clone(),
            file_size: 2048,
            modified_unix_secs: 1_700_000_000,
        };
        Clip {
            id: id.to_string(),
            source_path,
            file_size: 2048,
            modified_unix_secs: 1_700_000_000,
            metadata: Some(MediaMetadata {
                duration_secs,
                fps_num: 25,
                fps_den: 1,
                width: 3840,
                height: 2160,
                rotation: 0,
                orientation: Orientation::Landscape,
                codec: "h264".to_string(),
                bit_depth: Some(8),
                is_hdr: false,
                has_audio: true,
                audio_sample_rate: Some(48_000),
                audio_channels: Some(2),
                creation_time,
                camera_model: Some("Sony A7".to_string()),
                gps: None,
                timecode: None,
                timecode_fps_num: None,
                timecode_fps_den: None,
                probe_version: 3,
            }),
            thumbnails: Vec::new(),
            analysis: Some(ClipAnalysis {
                cache_key,
                window_secs: 0.5,
                windows: make_windows(duration_secs, speech_range),
                overall_score: score,
                mean_audio_rms_db: Some(-20.0),
                visual_signature: None,
            }),
            decision,
            user_overridden: false,
            rejection_reasons: Vec::new(),
            timeline_index: None,
            source_bounds: None,
            probe_error: None,
            transcript: None,
        }
    }

    fn make_entry(id: &str, dur_secs: i64, locked: bool) -> CutEntry {
        CutEntry {
            clip_id: id.to_string(),
            source_path: PathBuf::from(format!("C:/footage/{id}.mp4")),
            in_point: RationalTime::zero(),
            duration: RationalTime::from_frames(dur_secs * 25, 25, 1).expect("valid frames"),
            timeline_offset: RationalTime::zero(),
            gain_db: None,
            speech_protected: false,
            end_click_trimmed: false,
            locked,
            j_cut_frames: None,
            l_cut_frames: None,
            audio_fade_in_frames: 0,
            audio_fade_out_frames: 0,
            skip_or_move_reason: None,
        }
    }

    #[test]
    fn cutdown_disabled_is_noop() {
        let timeline = TimelineSettings::default();
        let rules = CutRules {
            target_duration_secs: None,
            ..CutRules::default()
        };
        let d1_10 = Some(utc_day(1, 10));
        let d1_11 = Some(utc_day(1, 11));
        let clips = [
            make_clip("c1", 10.0, 0.8, ClipDecision::Keep, d1_10, None),
            make_clip("c2", 10.0, 0.7, ClipDecision::Keep, d1_11, None),
        ];
        let mut entries = vec![make_entry("c1", 5, false), make_entry("c2", 6, false)];
        let mut excluded = Vec::new();
        let mut reasons = BTreeMap::new();

        let total = apply_target_duration_cutdown(
            &mut entries,
            &mut excluded,
            &mut reasons,
            &clips,
            &rules,
            &timeline,
            &[],
        );

        assert_eq!(entries.len(), 2);
        assert!(excluded.is_empty());
        assert!(reasons.is_empty());
        let off1 = entries[1].timeline_offset.to_seconds();
        assert!((total.to_seconds() - 11.0).abs() < 1e-9);
        assert!((off1 - 5.0).abs() < 1e-9);
    }

    #[test]
    fn proportional_thinning_preserves_favorites_and_locked_entries() {
        let timeline = TimelineSettings::default();
        let rules = CutRules {
            target_duration_secs: Some(15.0),
            min_clip_duration_secs: 2.0,
            ..CutRules::default()
        };
        let d1_9 = Some(utc_day(1, 9));
        let d1_10 = Some(utc_day(1, 10));
        let d1_11 = Some(utc_day(1, 11));
        let d2_9 = Some(utc_day(2, 9));
        let d2_10 = Some(utc_day(2, 10));
        let clips = [
            make_clip("d1_fav", 10.0, 0.4, ClipDecision::Favorite, d1_9, None),
            make_clip("d1_low", 10.0, 0.3, ClipDecision::Keep, d1_10, None),
            make_clip("d1_hi", 10.0, 0.9, ClipDecision::Keep, d1_11, None),
            make_clip("d2_lock", 10.0, 0.2, ClipDecision::Keep, d2_9, None),
            make_clip("d2_low", 10.0, 0.35, ClipDecision::Keep, d2_10, None),
        ];
        let mut entries = vec![
            make_entry("d1_fav", 5, false),
            make_entry("d1_low", 5, false),
            make_entry("d1_hi", 5, false),
            make_entry("d2_lock", 5, true),
            make_entry("d2_low", 5, false),
        ];
        let mut excluded = Vec::new();
        let mut reasons = BTreeMap::new();

        let total = apply_target_duration_cutdown(
            &mut entries,
            &mut excluded,
            &mut reasons,
            &clips,
            &rules,
            &timeline,
            &[],
        );

        let kept_ids: Vec<&str> = entries.iter().map(|e| e.clip_id.as_str()).collect();
        assert!(kept_ids.contains(&"d1_fav"));
        assert!(kept_ids.contains(&"d2_lock"));
        assert!(kept_ids.contains(&"d1_hi"));
        assert!(excluded.contains(&"d1_low".to_string()));
        assert!(excluded.contains(&"d2_low".to_string()));
        let reason_d1 = reasons.get("d1_low").map(String::as_str);
        assert_eq!(reason_d1, Some(REASON_CUTDOWN_REMOVED));
        assert!(total.to_seconds() <= 15.0 + 1e-6);
    }

    #[test]
    fn stage2_gentle_trim_respects_speech_windows() {
        let timeline = TimelineSettings::default();
        let rules = CutRules {
            target_duration_secs: Some(12.0),
            min_clip_duration_secs: 2.0,
            ..CutRules::default()
        };
        // Both clips are Favorites so Stage 1 cannot drop them; Stage 2 must gently trim.
        // clip_speech has speech up to 7.0s, so it must never be trimmed below 7.0s.
        let clips = [
            make_clip(
                "clip_speech",
                10.0,
                0.9,
                ClipDecision::Favorite,
                Some(utc_day(1, 10)),
                Some((1.0, 7.0)),
            ),
            make_clip(
                "clip_silent",
                10.0,
                0.9,
                ClipDecision::Favorite,
                Some(utc_day(1, 11)),
                None,
            ),
        ];
        let mut entries = vec![
            make_entry("clip_speech", 8, false),
            make_entry("clip_silent", 8, false),
        ];
        let mut excluded = Vec::new();
        let mut reasons = BTreeMap::new();

        let total = apply_target_duration_cutdown(
            &mut entries,
            &mut excluded,
            &mut reasons,
            &clips,
            &rules,
            &timeline,
            &[],
        );

        assert_eq!(entries.len(), 2);
        assert!(entries[0].duration.to_seconds() >= 7.0 - 1e-6);
        assert!(entries[1].duration.to_seconds() < 8.0);
        assert!(entries[1].duration.to_seconds() >= 2.0 - 1e-6);
        assert!((total.to_seconds() - 12.0).abs() <= 0.1);
    }

    #[test]
    fn beat_sync_snaps_within_half_second() {
        let timeline = TimelineSettings::default();
        let music_rules = MusicRules {
            enabled: true,
            ..MusicRules::default()
        };
        let clips = [
            make_clip("c1", 10.0, 0.8, ClipDecision::Keep, None, None),
            make_clip("c2", 10.0, 0.8, ClipDecision::Keep, None, None),
        ];
        let mut entries = [make_entry("c1", 4, false), make_entry("c2", 4, false)];
        let tracks = [MusicTrack {
            id: "m1".to_string(),
            source_path: PathBuf::from("C:/music/m1.mp3"),
            duration_secs: 20.0,
            gain_db: 0.0,
            beats_secs: vec![2.0, 4.32, 6.0, 8.0],
        }];

        let total =
            apply_beat_sync_to_entries(&mut entries, &clips, &tracks, &music_rules, 0.5, &timeline);

        let dur0 = entries[0].duration.to_seconds();
        let off1 = entries[1].timeline_offset.to_seconds();
        assert!((dur0 - 4.32).abs() < 1e-6);
        assert!((off1 - 4.32).abs() < 1e-6);
        assert!((total.to_seconds() - 8.32).abs() < 1e-6);
    }

    #[test]
    fn beat_sync_respects_locked_and_speech_clips() {
        let timeline = TimelineSettings::default();
        let music_rules = MusicRules {
            enabled: true,
            ..MusicRules::default()
        };
        // c1 is locked; c2 has speech from 0.0..4.0 so shortening to 3.72 is forbidden.
        let speech = Some((0.0, 4.0));
        let clips = [
            make_clip("c1", 10.0, 0.8, ClipDecision::Keep, None, None),
            make_clip("c2", 10.0, 0.8, ClipDecision::Keep, None, speech),
            make_clip("c3", 10.0, 0.8, ClipDecision::Keep, None, None),
        ];
        let mut entries = [
            make_entry("c1", 4, true),
            make_entry("c2", 4, false),
            make_entry("c3", 4, false),
        ];
        let tracks = [MusicTrack {
            id: "m1".to_string(),
            source_path: PathBuf::from("C:/music/m1.mp3"),
            duration_secs: 20.0,
            gain_db: 0.0,
            beats_secs: vec![3.8, 7.72],
        }];

        let total =
            apply_beat_sync_to_entries(&mut entries, &clips, &tracks, &music_rules, 0.5, &timeline);

        assert!((entries[0].duration.to_seconds() - 4.0).abs() < 1e-6);
        assert!((entries[1].duration.to_seconds() - 4.0).abs() < 1e-6);
        assert!((total.to_seconds() - 12.0).abs() < 1e-6);
    }

    #[test]
    fn beat_sync_maps_multi_track_beats_with_crossfade() {
        let timeline = TimelineSettings::default();
        let music_rules = MusicRules {
            enabled: true,
            crossfade_secs: 2.0,
            ..MusicRules::default()
        };
        let clips = [
            make_clip("c1", 12.0, 0.8, ClipDecision::Keep, None, None),
            make_clip("c2", 12.0, 0.8, ClipDecision::Keep, None, None),
            make_clip("c3", 12.0, 0.8, ClipDecision::Keep, None, None),
        ];
        // Cut boundaries initially at 6.0s and 12.0s.
        let mut entries = [
            make_entry("c1", 6, false),
            make_entry("c2", 6, false),
            make_entry("c3", 6, false),
        ];
        // Track 1: 0..10s (beat at 5.8s).
        // Track 2: starts at 8.0s due to 2.0s crossfade; beat at 4.2s maps to 12.2s.
        let tracks = [
            MusicTrack {
                id: "t1".to_string(),
                source_path: PathBuf::from("C:/music/t1.mp3"),
                duration_secs: 10.0,
                gain_db: 0.0,
                beats_secs: vec![5.8],
            },
            MusicTrack {
                id: "t2".to_string(),
                source_path: PathBuf::from("C:/music/t2.mp3"),
                duration_secs: 10.0,
                gain_db: 0.0,
                beats_secs: vec![4.2],
            },
        ];

        let total =
            apply_beat_sync_to_entries(&mut entries, &clips, &tracks, &music_rules, 0.5, &timeline);

        // First cut snaps from 6.0s -> 5.8s; second cut starts at 5.8s + 6.0s = 11.8s,
        // which snaps to track 2's mapped beat at 12.2s (duration 6.4s).
        let dur0 = entries[0].duration.to_seconds();
        let off1 = entries[1].timeline_offset.to_seconds();
        let dur1 = entries[1].duration.to_seconds();
        let off2 = entries[2].timeline_offset.to_seconds();
        assert!((dur0 - 5.8).abs() < 1e-6);
        assert!((off1 - 5.8).abs() < 1e-6);
        assert!((dur1 - 6.4).abs() < 1e-6);
        assert!((off2 - 12.2).abs() < 1e-6);
        assert!((total.to_seconds() - 18.2).abs() < 1e-6);
    }
}
