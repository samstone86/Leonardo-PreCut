//! Sidecar binary resolution (`ffmpeg` / `ffprobe` / `whisper-cli`) and LGPL license notice.

use std::env;
use std::path::{Path, PathBuf};

use cutcore::models::WhisperModelSize;
use cutcore::{whisper_setup, ToolPaths};
use tauri::{AppHandle, Manager};

const WHISPER_BINARY_NAMES: [&str; 2] = ["whisper-cli", "whisper-main"];

/// User-facing German LGPL notice for the bundled or system FFmpeg binaries.
pub const FFMPEG_LGPL_NOTICE: &str = "\
Leonardo PreCut verwendet FFmpeg und FFprobe (https://ffmpeg.org), lizenziert unter der \
GNU Lesser General Public License (LGPL) Version 2.1 oder neuer (ohne GPL-Komponenten). \
FFmpeg und FFprobe werden als eigenständige externe Programme aufgerufen und nicht statisch \
mit der Anwendung verknüpft. Der zugehörige FFmpeg-Quellcode sowie Lizenzinformationen \
sind unter https://ffmpeg.org/download.html verfügbar.";

/// Returns the platform-specific executable filename for a binary base name.
fn executable_name(base: &str) -> String {
    if cfg!(target_os = "windows") {
        format!("{base}.exe")
    } else {
        base.to_string()
    }
}

/// Checks whether a candidate path exists and points to a regular file.
fn existing_file(path: PathBuf) -> Option<PathBuf> {
    if path.is_file() {
        Some(path)
    } else {
        None
    }
}

/// Searches the system `PATH` environment variable for `binary_name`.
fn find_in_system_path(binary_name: &str) -> Option<PathBuf> {
    let exe_name = executable_name(binary_name);
    let path_var = env::var_os("PATH")?;

    for dir in env::split_paths(&path_var) {
        if let Some(found) = existing_file(dir.join(&exe_name)) {
            return Some(found);
        }
    }

    None
}

/// Checks bundled Tauri sidecar locations first (executable directory and resource directory).
fn find_bundled_sidecar(app: &AppHandle, binary_name: &str) -> Option<PathBuf> {
    let exe_name = executable_name(binary_name);

    // 1. Tauri places bundled externalBin executables next to the main executable.
    if let Ok(current_exe) = env::current_exe() {
        if let Some(exe_dir) = current_exe.parent() {
            if let Some(found) = existing_file(exe_dir.join(&exe_name)) {
                return Some(found);
            }
            if let Some(found) = find_prefixed_in_dir(&exe_dir.join("binaries"), binary_name) {
                return Some(found);
            }
        }
    }

    // 2. Check Tauri resource directory (packaged installers / dev layouts).
    if let Ok(resource_dir) = app.path().resource_dir() {
        if let Some(found) = existing_file(resource_dir.join(&exe_name)) {
            return Some(found);
        }
        if let Some(found) = existing_file(resource_dir.join("binaries").join(&exe_name)) {
            return Some(found);
        }
        if let Some(found) = find_prefixed_in_dir(&resource_dir.join("binaries"), binary_name) {
            return Some(found);
        }
    }

    None
}

/// Looks for a target-triple-suffixed binary (e.g. `ffmpeg-x86_64-pc-windows-msvc.exe`) in `dir`.
fn find_prefixed_in_dir(dir: &Path, binary_name: &str) -> Option<PathBuf> {
    let entries = std::fs::read_dir(dir).ok()?;
    let prefix = format!("{binary_name}-");

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let matches_ext = if cfg!(target_os = "windows") {
            file_name.ends_with(".exe")
        } else {
            true
        };
        if file_name.starts_with(&prefix) && matches_ext {
            return Some(path);
        }
    }

    None
}

/// Resolves a binary by checking bundled sidecars first, then falling back to system `PATH`.
pub fn resolve_binary(app: &AppHandle, binary_name: &str) -> Option<PathBuf> {
    find_bundled_sidecar(app, binary_name).or_else(|| find_in_system_path(binary_name))
}

/// Resolves the `ffmpeg` executable (bundled sidecar first, system `PATH` fallback).
pub fn resolve_ffmpeg(app: &AppHandle) -> Option<PathBuf> {
    resolve_binary(app, "ffmpeg")
}

/// Resolves the `ffprobe` executable (bundled sidecar first, system `PATH` fallback).
pub fn resolve_ffprobe(app: &AppHandle) -> Option<PathBuf> {
    resolve_binary(app, "ffprobe")
}

/// Resolves both `ffmpeg` and `ffprobe` executables (bundled sidecar first, system `PATH` fallback).
/// Returns `(ffmpeg_path, ffprobe_path)` or a clear German error message if either binary is missing.
pub fn resolve_ffmpeg_binaries(app: &AppHandle) -> Result<(PathBuf, PathBuf), String> {
    let ffmpeg = resolve_ffmpeg(app);
    let ffprobe = resolve_ffprobe(app);

    match (ffmpeg, ffprobe) {
        (Some(ffmpeg_path), Some(ffprobe_path)) => Ok((ffmpeg_path, ffprobe_path)),
        (None, None) => Err(
            "FFmpeg und FFprobe wurden nicht gefunden. Bitte stellen Sie sicher, dass beide Programme im Sidecar-Ordner oder im System-PATH installiert sind."
                .to_string(),
        ),
        (None, Some(_)) => Err(
            "FFmpeg wurde nicht gefunden. Bitte stellen Sie sicher, dass FFmpeg im Sidecar-Ordner oder im System-PATH installiert ist."
                .to_string(),
        ),
        (Some(_), None) => Err(
            "FFprobe wurde nicht gefunden. Bitte stellen Sie sicher, dass FFprobe im Sidecar-Ordner oder im System-PATH installiert ist."
                .to_string(),
        ),
    }
}

/// Returns `true` when both `ffmpeg` and `ffprobe` are available (bundled or on `PATH`).
pub fn check_sidecars_available(app: &AppHandle) -> bool {
    resolve_ffmpeg(app).is_some() && resolve_ffprobe(app).is_some()
}

/// Pure, testable implementation of [`resolve_whisper`] enforcing the exact 4-tier order:
/// 1. `LEONARDO_WHISPER_CLI` environment override (`is_file()`)
/// 2. Bundled Tauri sidecar (`whisper-cli` / `whisper-main`)
/// 3. `<app_data_dir>/bin` + shared Leonardo binary directories
/// 4. System `PATH` (when `search_system_path` is `true`)
fn resolve_whisper_with<F>(
    env_override: Option<&str>,
    mut find_bundled: F,
    app_bin_dir: Option<PathBuf>,
    default_bin_dirs: Vec<PathBuf>,
    search_system_path: bool,
) -> Option<PathBuf>
where
    F: FnMut(&str) -> Option<PathBuf>,
{
    if let Some(found) = env_override
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .and_then(existing_file)
    {
        return Some(found);
    }

    for name in WHISPER_BINARY_NAMES {
        if let Some(found) = find_bundled(name) {
            return Some(found);
        }
    }

    let mut search_dirs = Vec::new();
    if let Some(bin_dir) = app_bin_dir {
        search_dirs.push(bin_dir);
    }
    for dir in default_bin_dirs {
        if !search_dirs.contains(&dir) {
            search_dirs.push(dir);
        }
    }

    whisper_setup::resolve_whisper_cli_with_env(&[], &search_dirs, &[], search_system_path)
}

/// Resolves the `whisper.cpp` CLI executable (`whisper-cli` or `whisper-main`), checking:
/// 1. `LEONARDO_WHISPER_CLI` environment variable override (`is_file()`)
/// 2. Bundled Tauri sidecars (`whisper-cli` / `whisper-main`)
/// 3. `<app_data_dir>/bin` and [`cutcore::whisper_setup::default_whisper_bin_dirs()`]
/// 4. System `PATH`
pub fn resolve_whisper(app: &AppHandle) -> Option<PathBuf> {
    let env_override = env::var(whisper_setup::LEONARDO_WHISPER_CLI_ENV).ok();
    let app_bin_dir = app.path().app_data_dir().ok().map(|dir| dir.join("bin"));
    let default_dirs = whisper_setup::default_whisper_bin_dirs();

    resolve_whisper_with(
        env_override.as_deref(),
        |name| find_bundled_sidecar(app, name),
        app_bin_dir,
        default_dirs,
        true,
    )
}

/// Resolves all external media CLI tools (`ffmpeg`, `ffprobe`, `whisper-cli`) into a
/// [`ToolPaths`] struct for `cutcore` / `leonardo-core`.
pub fn resolve_tool_paths(app: &AppHandle) -> ToolPaths {
    ToolPaths {
        ffmpeg: resolve_ffmpeg(app),
        ffprobe: resolve_ffprobe(app),
        whisper_cli: resolve_whisper(app),
    }
}

/// Returns the app-local Whisper models directory list (`<app_data_dir>/whisper-models` when
/// available) to prepend ahead of [`cutcore::whisper_setup::default_whisper_model_dirs()`].
fn app_whisper_model_dirs(app: &AppHandle) -> Vec<PathBuf> {
    app.path()
        .app_data_dir()
        .map(|data_dir| vec![data_dir.join("whisper-models")])
        .unwrap_or_default()
}

/// Returns `<app_data_dir>/whisper-models`, creating the directory if it does not yet exist.
pub fn whisper_models_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let data_dir = match app.path().app_data_dir() {
        Ok(dir) => dir,
        Err(err) => {
            return Err(format!(
                "Anwendungsdaten-Ordner konnte nicht ermittelt werden: {err}"
            ));
        }
    };

    let models_dir = data_dir.join("whisper-models");
    if let Err(err) = std::fs::create_dir_all(&models_dir) {
        return Err(format!(
            "Whisper-Modellordner '{}' konnte nicht erstellt werden: {err}",
            models_dir.display()
        ));
    }

    Ok(models_dir)
}

/// Resolves the local file path for a Whisper GGML model, checking `<app_data_dir>/whisper-models`
/// and shared Leonardo model directories first so models downloaded by PreCut or StoryForge are
/// reused seamlessly. Falls back to `<app_data_dir>/whisper-models/<file_name>` if not installed.
pub fn whisper_model_path(app: &AppHandle, model: WhisperModelSize) -> Result<PathBuf, String> {
    let extra_dirs = app_whisper_model_dirs(app);
    if let Ok((found, _)) =
        whisper_setup::resolve_whisper_model(Some(model.file_name()), &[], &extra_dirs)
    {
        return Ok(found);
    }

    Ok(whisper_models_dir(app)?.join(model.file_name()))
}

/// Lists all Whisper GGML models currently installed as non-empty files across
/// `<app_data_dir>/whisper-models` and [`cutcore::whisper_setup::default_whisper_model_dirs()`].
pub fn list_installed_whisper_models(app: &AppHandle) -> Vec<WhisperModelSize> {
    let extra_dirs = app_whisper_model_dirs(app);
    whisper_setup::list_installed_whisper_models(&extra_dirs)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_DIR_SEQ: AtomicU64 = AtomicU64::new(0);

    struct TempDirGuard {
        path: PathBuf,
    }

    impl TempDirGuard {
        fn new(label: &str) -> Self {
            let seq = TEST_DIR_SEQ.fetch_add(1, Ordering::Relaxed);
            let path = env::temp_dir().join(format!(
                "precut_sidecar_test_{label}_{}_{seq}",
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
    fn resolve_whisper_prefers_env_then_bundled_then_app_bin_then_shared_dirs() {
        let tmp = TempDirGuard::new("priority");
        let exe_name = executable_name("whisper-cli");

        let env_bin = tmp.path().join("env").join(&exe_name);
        let bundled_bin = tmp.path().join("bundled").join(&exe_name);
        let app_bin_dir = tmp.path().join("app_bin");
        let shared_bin_dir = tmp.path().join("shared_bin");

        for dir in [
            tmp.path().join("env"),
            tmp.path().join("bundled"),
            app_bin_dir.clone(),
            shared_bin_dir.clone(),
        ] {
            fs::create_dir_all(&dir).expect("create test bin dir");
        }
        let app_bin = app_bin_dir.join(&exe_name);
        let shared_bin = shared_bin_dir.join(&exe_name);

        for file in [&env_bin, &bundled_bin, &app_bin, &shared_bin] {
            fs::write(file, b"bin").expect("write stub bin");
        }

        // 1. Env override wins over bundled, app_bin, and shared dirs
        let resolved_env = resolve_whisper_with(
            Some(env_bin.to_str().expect("utf8 path")),
            |_| Some(bundled_bin.clone()),
            Some(app_bin_dir.clone()),
            vec![shared_bin_dir.clone()],
            false,
        );
        assert_eq!(resolved_env, Some(env_bin));

        // 2. Bundled sidecar wins over app_bin and shared dirs when env is unset
        let resolved_bundled = resolve_whisper_with(
            None,
            |name| (name == "whisper-cli").then(|| bundled_bin.clone()),
            Some(app_bin_dir.clone()),
            vec![shared_bin_dir.clone()],
            false,
        );
        assert_eq!(resolved_bundled, Some(bundled_bin));

        // 3. App bin wins over shared dirs when env and bundled are absent
        let resolved_app = resolve_whisper_with(
            None,
            |_| None,
            Some(app_bin_dir),
            vec![shared_bin_dir.clone()],
            false,
        );
        assert_eq!(resolved_app, Some(app_bin));

        // 4. Shared dir wins when env, bundled, and app_bin are absent
        let resolved_shared =
            resolve_whisper_with(None, |_| None, None, vec![shared_bin_dir], false);
        assert_eq!(resolved_shared, Some(shared_bin));
    }
}
