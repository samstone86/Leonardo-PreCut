//! Pure Rust domain core for Leonardo PreCut.
//!
//! This crate has zero Tauri or UI dependencies so its models, persistence,
//! analysis, trimming, and FCPXML engines can be tested and reused independently.

pub mod analysis;
pub mod camera_sync;
pub mod error;
pub mod fcpxml;
pub mod import;
pub mod models;
pub mod peaks;
pub mod pipeline;
pub mod planner;
pub mod probe;
pub mod project_store;
pub mod proxies;
pub mod thumbnails;
pub mod time;
pub mod url_codec;
pub mod whisper;

pub use camera_sync::CameraGroupSummary;
pub use error::{CutError, Result};
pub use fcpxml::{export_fcpxml_v2, export_fcpxml_v2_to_file};
pub use leonardo_core::whisper_setup;
pub use leonardo_core::ToolPaths;
pub use models::{
    AnalysisCacheKey, AudioNormalizationRules, AudioTrimRules, CameraOffset, Clip, ClipAnalysis,
    ClipDecision, ClipTranscript, CutEntry, CutPlan, CutRules, GpsCoords, ImportSource,
    MediaMetadata, Orientation, ProjectFile, RationalTime, RejectionReason, SortOrder, TimeRange,
    TimeWindowMetrics, TimelineSettings, TranscriptSegment, TranscriptWord, TrimMode,
    VisualSignature, WhisperModelSize, WhisperRules, CURRENT_SCHEMA_VERSION,
};
pub use peaks::{detect_beats_from_peaks, AudioPeaks};
pub use pipeline::{AnalysisProgress, ProbeProgress};
pub use planner::{
    apply_jl_cuts_and_fades, compute_audio_mix_plan, plan_music_sequence, AudioMixPlan, DuckMarker,
    MusicDuckSegment, MusicPlacement, VolumeKeyframe,
};
pub use proxies::{ProxyEntry, ProxyFailure, ProxyGenerationResult, ProxyProgress};
pub use whisper::{
    detect_excluded_transcript_ranges, export_srt_to_file, format_srt_timestamp,
    generate_timeline_srt, is_filler_word, parse_whisper_json, transcribe_clip_with_whisper,
};
