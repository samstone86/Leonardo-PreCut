//! Strictly-LGPL preview proxy generation and caching for cut-plan playback.
//!
//! Thin project-aware adapter delegating to [`leonardo_core::proxies`].

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

use leonardo_core::ToolPaths;

use crate::models::{Clip, CutPlan};
use crate::project_store;

pub use leonardo_core::proxies::{
    build_proxy_ffmpeg_args, preferred_lgpl_encoders, sanitize_proxy_id, ProxyEntry, ProxyFailure,
    ProxyGenerationResult, ProxyProgress, ProxySource, PROXIES_DIR_NAME, PROXY_CACHE_VERSION,
    PROXY_GOP_SIZE, PROXY_TARGET_WIDTH,
};

/// Returns `<project_dir>/.cutcache/proxies`.
pub fn proxies_dir(project_dir: &Path) -> PathBuf {
    project_store::cache_dir(project_dir).join(PROXIES_DIR_NAME)
}

/// Returns `<project_dir>/.cutcache/proxies/<safe_id>.mp4`.
pub fn proxy_video_path(project_dir: &Path, clip_id: &str) -> PathBuf {
    let dir = proxies_dir(project_dir);
    leonardo_core::proxies::proxy_video_path(&dir, clip_id)
}

/// Returns `<project_dir>/.cutcache/proxies/<safe_id>.meta.json`.
pub fn proxy_meta_path(project_dir: &Path, clip_id: &str) -> PathBuf {
    let dir = proxies_dir(project_dir);
    leonardo_core::proxies::proxy_meta_path(&dir, clip_id)
}

fn clip_to_proxy_source(clip: &Clip) -> ProxySource {
    ProxySource {
        clip_id: clip.id.clone(),
        source_path: clip.source_path.clone(),
        cache_key: clip.cache_key(),
        is_hdr: clip.metadata.as_ref().is_some_and(|meta| meta.is_hdr),
    }
}

/// Checks whether a valid cached preview proxy already exists for `clip`.
pub fn is_proxy_valid(project_dir: &Path, clip: &Clip) -> Option<ProxyEntry> {
    let dir = proxies_dir(project_dir);
    let source = clip_to_proxy_source(clip);
    leonardo_core::proxies::is_proxy_valid(&dir, &source)
}

/// Generates or reuses strictly-LGPL preview proxies in parallel for all unique clips
/// referenced by `cut_plan`.
///
/// - Deduplicates `clip_id`s from `cut_plan.entries` while preserving their first-seen order.
/// - Reuses valid cached proxies in `<project_dir>/.cutcache/proxies/` without invoking `ffmpeg`.
/// - Delegates encoding to [`leonardo_core::proxies::generate_proxies_batch`].
pub fn generate_proxies_for_cut_plan<F>(
    project_dir: &Path,
    clips: &[Clip],
    cut_plan: &CutPlan,
    tools: &ToolPaths,
    cancel: &AtomicBool,
    on_progress: F,
) -> ProxyGenerationResult
where
    F: Fn(ProxyProgress) + Send + Sync,
{
    let mut seen: HashSet<&str> = HashSet::new();
    let mut ordered_clip_ids: Vec<&str> = Vec::new();
    for entry in &cut_plan.entries {
        if seen.insert(entry.clip_id.as_str()) {
            ordered_clip_ids.push(entry.clip_id.as_str());
        }
    }

    let total = ordered_clip_ids.len() as u64;
    if total == 0 {
        return ProxyGenerationResult {
            entries: Vec::new(),
            generated: 0,
            reused: 0,
            failed: Vec::new(),
            cancelled: cancel.load(Ordering::SeqCst),
        };
    }

    if cancel.load(Ordering::SeqCst) {
        on_progress(ProxyProgress {
            done: 0,
            total,
            current_file: None,
            cancelled: true,
        });
        return ProxyGenerationResult {
            entries: Vec::new(),
            generated: 0,
            reused: 0,
            failed: Vec::new(),
            cancelled: true,
        };
    }

    let clip_map: HashMap<&str, &Clip> = clips.iter().map(|c| (c.id.as_str(), c)).collect();
    let mut sources: Vec<ProxySource> = Vec::with_capacity(ordered_clip_ids.len());
    let mut missing_failures: Vec<ProxyFailure> = Vec::new();

    for clip_id in ordered_clip_ids {
        match clip_map.get(clip_id) {
            Some(&clip) => sources.push(clip_to_proxy_source(clip)),
            None => missing_failures.push(ProxyFailure {
                clip_id: clip_id.to_string(),
                reason: format!("Clip '{clip_id}' not found in project"),
            }),
        }
    }

    let done_counter = AtomicU64::new(0);
    for failure in &missing_failures {
        let done = done_counter.fetch_add(1, Ordering::SeqCst) + 1;
        on_progress(ProxyProgress {
            done,
            total,
            current_file: Some(failure.clip_id.clone()),
            cancelled: cancel.load(Ordering::SeqCst),
        });
    }

    let dir = proxies_dir(project_dir);
    let mut result =
        leonardo_core::proxies::generate_proxies_batch(&dir, &sources, tools, cancel, |progress| {
            let done = done_counter.fetch_add(1, Ordering::SeqCst) + 1;
            on_progress(ProxyProgress {
                done,
                total,
                current_file: progress.current_file,
                cancelled: progress.cancelled,
            });
        });

    if !missing_failures.is_empty() {
        missing_failures.extend(result.failed);
        result.failed = missing_failures;
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::Mutex;

    use chrono::Utc;

    use crate::models::{ClipDecision, CutEntry, RationalTime, TimelineSettings};

    static TEST_DIR_COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDirGuard {
        path: PathBuf,
    }

    impl TempDirGuard {
        fn new(label: &str) -> Self {
            let seq = TEST_DIR_COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "cutcore_proxies_test_{label}_{}_{seq}",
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

    fn sample_clip(id: &str, name: &str, file_size: u64, modified_unix_secs: i64) -> Clip {
        Clip {
            id: id.to_string(),
            source_path: PathBuf::from(format!("/media/{name}")),
            file_size,
            modified_unix_secs,
            metadata: None,
            thumbnails: Vec::new(),
            analysis: None,
            decision: ClipDecision::Keep,
            user_overridden: false,
            rejection_reasons: Vec::new(),
            timeline_index: None,
            source_bounds: None,
            probe_error: None,
            transcript: None,
        }
    }

    fn sample_cut_entry(clip: &Clip, offset_secs: i64) -> CutEntry {
        CutEntry {
            clip_id: clip.id.clone(),
            source_path: clip.source_path.clone(),
            in_point: RationalTime { num: 0, den: 25 },
            duration: RationalTime { num: 125, den: 25 },
            timeline_offset: RationalTime {
                num: offset_secs * 25,
                den: 25,
            },
            gain_db: None,
            speech_protected: false,
            end_click_trimmed: false,
            locked: false,
            j_cut_frames: None,
            l_cut_frames: None,
            audio_fade_in_frames: 0,
            audio_fade_out_frames: 0,
            skip_or_move_reason: None,
        }
    }

    fn write_valid_proxy_cache(project_dir: &Path, clip: &Clip, encoder: &str) {
        let dir = proxies_dir(project_dir);
        fs::create_dir_all(&dir).expect("create proxies dir");
        let video_path = proxy_video_path(project_dir, &clip.id);
        let meta_path = proxy_meta_path(project_dir, &clip.id);
        fs::write(&video_path, b"fake-mp4-data").expect("write fake mp4");
        let meta = serde_json::json!({
            "proxyVersion": PROXY_CACHE_VERSION,
            "cacheKey": clip.cache_key(),
            "encoderUsed": encoder,
        });
        let bytes = serde_json::to_vec_pretty(&meta).expect("serialize meta");
        fs::write(&meta_path, bytes).expect("write meta");
    }

    #[test]
    fn cache_paths_sanitization_and_invalidation() {
        assert_eq!(sanitize_proxy_id("clip-01_A"), "clip-01_A");
        assert_eq!(sanitize_proxy_id("../weird/id:1 2"), "___weird_id_1_2");
        assert_eq!(sanitize_proxy_id(""), "clip");

        let tmp = TempDirGuard::new("cache_valid");
        let mut clip = sample_clip("cam/01:clip", "C0001.MP4", 1024, 1_700_000_000);

        let video_path = proxy_video_path(tmp.path(), &clip.id);
        let meta_path = proxy_meta_path(tmp.path(), &clip.id);
        let expected_video = Path::new(".cutcache")
            .join("proxies")
            .join("cam_01_clip.mp4");
        let expected_meta = Path::new(".cutcache")
            .join("proxies")
            .join("cam_01_clip.meta.json");
        assert!(video_path.ends_with(expected_video));
        assert!(meta_path.ends_with(expected_meta));

        assert!(is_proxy_valid(tmp.path(), &clip).is_none());

        write_valid_proxy_cache(tmp.path(), &clip, "h264_mf");
        let hit = is_proxy_valid(tmp.path(), &clip).expect("expected valid cached proxy");
        assert_eq!(hit.clip_id, clip.id);
        assert_eq!(hit.proxy_path, video_path);
        assert_eq!(hit.encoder_used, "h264_mf");
        assert!(hit.cached);

        clip.file_size += 1;
        assert!(is_proxy_valid(tmp.path(), &clip).is_none());
        clip.file_size -= 1;
        assert!(is_proxy_valid(tmp.path(), &clip).is_some());

        clip.modified_unix_secs += 10;
        assert!(is_proxy_valid(tmp.path(), &clip).is_none());
        clip.modified_unix_secs -= 10;
        assert!(is_proxy_valid(tmp.path(), &clip).is_some());

        fs::write(&video_path, b"").expect("truncate video file");
        assert!(is_proxy_valid(tmp.path(), &clip).is_none());
    }

    #[test]
    fn generate_proxies_deduplicates_reuses_cache_and_honors_cancel() {
        let tmp = TempDirGuard::new("pipeline_reuse");
        let clip_a = sample_clip("clip-a", "A001.MP4", 2048, 1_700_000_001);
        let clip_b = sample_clip("clip-b", "B002.MP4", 4096, 1_700_000_002);
        let clip_unused = sample_clip("clip-unused", "C003.MP4", 8192, 1_700_000_003);

        write_valid_proxy_cache(tmp.path(), &clip_a, "libopenh264");
        write_valid_proxy_cache(tmp.path(), &clip_b, "h264_mf");

        let cut_plan = CutPlan {
            created_at: Utc::now(),
            seed: 42,
            timeline: TimelineSettings::default(),
            total_duration: RationalTime { num: 375, den: 25 },
            entries: vec![
                sample_cut_entry(&clip_a, 0),
                sample_cut_entry(&clip_b, 5),
                sample_cut_entry(&clip_a, 10),
            ],
            excluded_clip_ids: vec![clip_unused.id.clone()],
            skipped_clip_reasons: std::collections::BTreeMap::new(),
        };

        let clips = vec![clip_a.clone(), clip_b.clone(), clip_unused];
        let tools = ToolPaths::new().with_ffmpeg("nonexistent-ffmpeg-binary");
        let cancel = AtomicBool::new(false);
        let progress_events: Mutex<Vec<ProxyProgress>> = Mutex::new(Vec::new());

        let result = generate_proxies_for_cut_plan(
            tmp.path(),
            &clips,
            &cut_plan,
            &tools,
            &cancel,
            |progress| {
                progress_events
                    .lock()
                    .expect("lock progress")
                    .push(progress);
            },
        );

        assert!(!result.cancelled);
        assert_eq!(result.reused, 2);
        assert_eq!(result.generated, 0);
        assert!(result.failed.is_empty());
        assert_eq!(result.entries.len(), 2);
        assert_eq!(result.entries[0].clip_id, "clip-a");
        assert_eq!(result.entries[1].clip_id, "clip-b");
        assert!(result.entries.iter().all(|entry| entry.cached));

        let events = progress_events.lock().expect("lock progress");
        assert_eq!(events.len(), 2);
        assert!(events.iter().all(|e| e.total == 2 && !e.cancelled));
        drop(events);

        cancel.store(true, Ordering::SeqCst);
        let cancelled =
            generate_proxies_for_cut_plan(tmp.path(), &clips, &cut_plan, &tools, &cancel, |_| {});
        assert!(cancelled.cancelled);
        assert_eq!(cancelled.reused, 0);
        assert_eq!(cancelled.generated, 0);
        assert!(cancelled.entries.is_empty());
        assert!(cancelled.failed.is_empty());
    }
}
