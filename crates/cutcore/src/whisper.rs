//! Pure-Rust `whisper.cpp` transcription adapter, filler/pause detector, and SRT exporter.
//!
//! Thin project-aware adapter delegating to [`leonardo_core::whisper`].

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;

use leonardo_core::ToolPaths;

use crate::error::{CutError, Result};
use crate::models::{Clip, ClipTranscript, CutPlan, TimeRange, WhisperModelSize, WhisperRules};
use crate::project_store::cache_dir;

pub use leonardo_core::whisper::{
    format_srt_timestamp, is_filler_word, parse_whisper_json, SrtClipPlacement,
    WHISPER_CACHE_VERSION, WHISPER_DIR_NAME,
};

/// Returns `<project_dir>/.cutcache/whisper`.
pub fn whisper_cache_dir(project_dir: &Path) -> PathBuf {
    cache_dir(project_dir).join(WHISPER_DIR_NAME)
}

/// Returns `<project_dir>/.cutcache/whisper/<safe_clip_id>.json`.
pub fn whisper_cache_path(project_dir: &Path, clip_id: &str) -> PathBuf {
    let dir = whisper_cache_dir(project_dir);
    leonardo_core::whisper::whisper_cache_path(&dir, clip_id)
}

/// Detects time ranges to exclude from a clip based on its [`ClipTranscript`] and
/// [`WhisperRules`].
pub fn detect_excluded_transcript_ranges(
    transcript: &ClipTranscript,
    rules: &WhisperRules,
) -> Vec<TimeRange> {
    leonardo_core::whisper::detect_excluded_ranges(
        transcript,
        rules.remove_fillers,
        rules.remove_long_pauses,
        rules.max_pause_secs,
        &[],
    )
}

/// Transcribes `clip` using `tools` (`whisper-cli` + `ffmpeg`), caching parsed transcripts in
/// `<project_dir>/.cutcache/whisper/` keyed by `(clip.cache_key(), model, language)`.
#[allow(clippy::too_many_arguments)]
pub fn transcribe_clip_with_whisper(
    tools: &ToolPaths,
    model_path: &Path,
    project_dir: &Path,
    clip: &Clip,
    language: &str,
    model: WhisperModelSize,
    cancel: &AtomicBool,
) -> Result<ClipTranscript> {
    let dir = whisper_cache_dir(project_dir);
    let cache_key = clip.cache_key();
    leonardo_core::whisper::transcribe_media_with_whisper(
        tools,
        &clip.source_path,
        &clip.id,
        &cache_key,
        model_path,
        model,
        language,
        Some(&dir),
        cancel,
    )
    .map_err(CutError::from)
}

fn build_srt_placements(plan: &CutPlan, clips: &[Clip]) -> Vec<SrtClipPlacement> {
    let mut clip_map: HashMap<&str, &Clip> = HashMap::with_capacity(clips.len());
    for clip in clips {
        clip_map.insert(clip.id.as_str(), clip);
    }

    let mut placements = Vec::new();
    for entry in &plan.entries {
        let Some(clip) = clip_map.get(entry.clip_id.as_str()) else {
            continue;
        };
        let Some(transcript) = clip.transcript.as_ref() else {
            continue;
        };

        let entry_in = entry.in_point.to_seconds();
        let entry_out = entry_in + entry.duration.to_seconds();
        let entry_offset = entry.timeline_offset.to_seconds();

        placements.push(SrtClipPlacement {
            timeline_start_secs: entry_offset,
            source_in_secs: entry_in,
            source_out_secs: entry_out,
            transcript: transcript.clone(),
        });
    }

    placements
}

/// Generates standard 1-indexed SRT subtitle text mapped to timeline coordinates from `plan`.
pub fn generate_timeline_srt(plan: &CutPlan, clips: &[Clip]) -> String {
    let placements = build_srt_placements(plan, clips);
    leonardo_core::whisper::generate_srt_from_placements(&placements)
}

/// Writes `<stem>.srt` next to `fcpxml_path` atomically and returns the written SRT path.
pub fn export_srt_to_file(fcpxml_path: &Path, plan: &CutPlan, clips: &[Clip]) -> Result<PathBuf> {
    let srt_path = fcpxml_path.with_extension("srt");
    let placements = build_srt_placements(plan, clips);
    leonardo_core::whisper::export_srt_to_file(&srt_path, &placements).map_err(CutError::from)?;
    Ok(srt_path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::AtomicU64;

    use chrono::Utc;

    use crate::models::{
        ClipDecision, CutEntry, RationalTime, TimelineSettings, TranscriptSegment, TranscriptWord,
    };

    static TEST_DIR_COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDirGuard {
        path: PathBuf,
    }

    impl TempDirGuard {
        fn new(label: &str) -> Self {
            let seq = TEST_DIR_COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "cutcore_whisper_test_{label}_{}_{seq}",
                std::process::id()
            ));
            fs::create_dir_all(&path).expect("create temp test dir");
            Self { path }
        }

        fn path(&self) -> &Path {
            &self.path
        }
    }

    impl Drop for TempDirGuard {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn detect_excluded_transcript_ranges_applies_rules() {
        let transcript = ClipTranscript {
            language: "de".to_string(),
            model: WhisperModelSize::Base,
            segments: vec![
                TranscriptSegment {
                    id: 0,
                    start_secs: 0.5,
                    end_secs: 2.0,
                    text: "Hallo ähm Welt".to_string(),
                    words: vec![
                        TranscriptWord {
                            text: "Hallo".to_string(),
                            start_secs: 0.5,
                            end_secs: 1.0,
                            is_filler: false,
                        },
                        TranscriptWord {
                            text: "ähm".to_string(),
                            start_secs: 1.0,
                            end_secs: 1.4,
                            is_filler: true,
                        },
                        TranscriptWord {
                            text: "Welt".to_string(),
                            start_secs: 1.4,
                            end_secs: 2.0,
                            is_filler: false,
                        },
                    ],
                    excluded: false,
                },
                TranscriptSegment {
                    id: 1,
                    start_secs: 5.0,
                    end_secs: 7.0,
                    text: "Weiter gehts".to_string(),
                    words: Vec::new(),
                    excluded: false,
                },
            ],
        };

        let rules = WhisperRules {
            enabled: true,
            remove_fillers: true,
            remove_long_pauses: true,
            max_pause_secs: 1.2,
            ..WhisperRules::default()
        };

        let ranges = detect_excluded_transcript_ranges(&transcript, &rules);
        assert_eq!(ranges.len(), 2);
        assert!((ranges[0].start_secs - 1.0).abs() < 1e-6);
        assert!((ranges[0].end_secs - 1.4).abs() < 1e-6);
        assert!((ranges[1].start_secs - 2.15).abs() < 1e-6);
        assert!((ranges[1].end_secs - 4.85).abs() < 1e-6);
    }

    #[test]
    fn timeline_srt_maps_trimmed_clip_segments_to_timeline_time() {
        let tmp = TempDirGuard::new("srt_export");
        let clip = Clip {
            id: "c1".to_string(),
            source_path: PathBuf::from("/media/c1.mp4"),
            file_size: 100,
            modified_unix_secs: 1_700_000_000,
            metadata: None,
            thumbnails: Vec::new(),
            analysis: None,
            decision: ClipDecision::Keep,
            user_overridden: false,
            rejection_reasons: Vec::new(),
            timeline_index: None,
            source_bounds: None,
            probe_error: None,
            transcript: Some(ClipTranscript {
                language: "de".to_string(),
                model: WhisperModelSize::Base,
                segments: vec![
                    TranscriptSegment {
                        id: 0,
                        start_secs: 2.0,
                        end_secs: 5.0,
                        text: "Erster Satz".to_string(),
                        words: Vec::new(),
                        excluded: false,
                    },
                    TranscriptSegment {
                        id: 1,
                        start_secs: 5.5,
                        end_secs: 7.0,
                        text: "Ausgeschlossen".to_string(),
                        words: Vec::new(),
                        excluded: true,
                    },
                ],
            }),
        };

        let plan = CutPlan {
            created_at: Utc::now(),
            seed: 42,
            timeline: TimelineSettings::default(),
            total_duration: RationalTime { num: 150, den: 25 },
            entries: vec![CutEntry {
                clip_id: "c1".to_string(),
                source_path: clip.source_path.clone(),
                in_point: RationalTime { num: 75, den: 25 }, // 3.0s
                duration: RationalTime { num: 125, den: 25 }, // 5.0s -> [3.0, 8.0]
                timeline_offset: RationalTime { num: 25, den: 25 }, // 1.0s
                gain_db: None,
                speech_protected: false,
                end_click_trimmed: false,
                locked: false,
                j_cut_frames: None,
                l_cut_frames: None,
                audio_fade_in_frames: 0,
                audio_fade_out_frames: 0,
                skip_or_move_reason: None,
            }],
            excluded_clip_ids: Vec::new(),
            skipped_clip_reasons: std::collections::BTreeMap::new(),
        };

        let fcpxml_path = tmp.path().join("timeline.fcpxml");
        let srt_path = export_srt_to_file(&fcpxml_path, &plan, &[clip]).expect("export srt");
        assert_eq!(srt_path, tmp.path().join("timeline.srt"));

        let srt = fs::read_to_string(&srt_path).expect("read srt");
        assert!(srt.contains("00:00:01,000 --> 00:00:03,000\nErster Satz\n"));
        assert!(!srt.contains("Ausgeschlossen"));
    }
}
