//! Waveform audio peak extraction via `ffmpeg` PCM streaming and `.cutcache/peaks/` caching.
//!
//! Thin project-aware adapter delegating to [`leonardo_core::peaks`].

use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;

use crate::error::{CutError, Result};
use crate::models::AnalysisCacheKey;
use crate::project_store::cache_dir;

pub use leonardo_core::peaks::{
    compute_peaks_from_pcm_i16, detect_beats_from_peaks, extract_audio_peaks,
    extract_audio_peaks_with_tools, AudioPeaks, DEFAULT_PEAKS_PER_SEC, PEAKS_CACHE_VERSION,
    PEAKS_DIR_NAME, PEAKS_SAMPLE_RATE_HZ,
};

/// Returns `<project_dir>/.cutcache/peaks`.
pub fn peaks_dir(project_dir: &Path) -> PathBuf {
    cache_dir(project_dir).join(PEAKS_DIR_NAME)
}

/// Returns `<project_dir>/.cutcache/peaks/<safe_id>.json`.
pub fn peaks_cache_path(project_dir: &Path, target_id: &str) -> PathBuf {
    let dir = peaks_dir(project_dir);
    leonardo_core::peaks::peaks_cache_path(&dir, target_id)
}

/// Loads cached [`AudioPeaks`] for `target_id` if present, version-compatible, and matching
/// `expected_key`.
///
/// Returns `None` on cache miss, corrupt JSON, version mismatch, or invalidated file metadata.
pub fn load_cached_peaks(
    project_dir: &Path,
    target_id: &str,
    expected_key: &AnalysisCacheKey,
) -> Option<AudioPeaks> {
    let dir = peaks_dir(project_dir);
    leonardo_core::peaks::load_cached_peaks(&dir, target_id, expected_key)
}

/// Atomically writes [`AudioPeaks`] keyed by `cache_key` to
/// `<project_dir>/.cutcache/peaks/<safe_id>.json`.
pub fn save_cached_peaks(
    project_dir: &Path,
    target_id: &str,
    cache_key: AnalysisCacheKey,
    peaks: &AudioPeaks,
) -> Result<()> {
    let dir = peaks_dir(project_dir);
    leonardo_core::peaks::save_cached_peaks(&dir, target_id, cache_key, peaks)
        .map_err(CutError::from)
}

/// Returns cached [`AudioPeaks`] for `target_id` if valid, otherwise computes them via
/// [`extract_audio_peaks`] at [`DEFAULT_PEAKS_PER_SEC`] and persists the result to
/// `<project_dir>/.cutcache/peaks/`.
pub fn get_or_compute_audio_peaks(
    project_dir: &Path,
    target_id: &str,
    media_path: &Path,
    cache_key: &AnalysisCacheKey,
    ffmpeg_bin: &Path,
    cancel: &AtomicBool,
) -> Result<AudioPeaks> {
    let dir = peaks_dir(project_dir);
    leonardo_core::peaks::get_or_compute_audio_peaks(
        Some(&dir),
        target_id,
        media_path,
        cache_key,
        ffmpeg_bin,
        cancel,
    )
    .map_err(CutError::from)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::AtomicU64;

    static TEST_DIR_COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDirGuard {
        path: PathBuf,
    }

    impl TempDirGuard {
        fn new(label: &str) -> Self {
            let seq = TEST_DIR_COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "cutcore_peaks_test_{label}_{}_{seq}",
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
    fn peaks_cache_round_trip_and_invalidation() {
        let tmp = TempDirGuard::new("cache_round_trip");
        let key = AnalysisCacheKey {
            source_path: PathBuf::from("C:/media/song.mp3"),
            file_size: 4096,
            modified_unix_secs: 1_700_000_000,
        };
        let peaks = AudioPeaks {
            sample_rate_hz: PEAKS_SAMPLE_RATE_HZ,
            peaks_per_sec: DEFAULT_PEAKS_PER_SEC,
            duration_secs: 2.0,
            values: vec![0.1, 0.5, 0.9, 0.3],
        };

        assert!(load_cached_peaks(tmp.path(), "music-1", &key).is_none());
        save_cached_peaks(tmp.path(), "music-1", key.clone(), &peaks).expect("save peaks");

        let loaded = load_cached_peaks(tmp.path(), "music-1", &key).expect("cache hit");
        assert_eq!(loaded, peaks);

        let mut modified_key = key;
        modified_key.file_size += 1;
        assert!(load_cached_peaks(tmp.path(), "music-1", &modified_key).is_none());
    }
}
