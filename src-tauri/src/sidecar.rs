//! Sidecar binary resolution (`ffmpeg` / `ffprobe`) and LGPL license notice.

use std::env;
use std::path::{Path, PathBuf};

use cutcore::models::WhisperModelSize;
use cutcore::ToolPaths;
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

/// Resolves the `whisper.cpp` CLI executable (`whisper-cli` or `whisper-main`),
/// checking bundled sidecars first, then `<app_data_dir>/bin/<exe>`, and finally system `PATH`.
pub fn resolve_whisper(app: &AppHandle) -> Option<PathBuf> {
    for name in WHISPER_BINARY_NAMES {
        if let Some(found) = find_bundled_sidecar(app, name) {
            return Some(found);
        }
    }

    if let Ok(data_dir) = app.path().app_data_dir() {
        let bin_dir = data_dir.join("bin");
        for name in WHISPER_BINARY_NAMES {
            let candidate = bin_dir.join(executable_name(name));
            if let Some(found) = existing_file(candidate) {
                return Some(found);
            }
        }
    }

    for name in WHISPER_BINARY_NAMES {
        if let Some(found) = find_in_system_path(name) {
            return Some(found);
        }
    }

    None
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

/// Returns the full local file path for a downloaded Whisper GGML model.
pub fn whisper_model_path(app: &AppHandle, model: WhisperModelSize) -> Result<PathBuf, String> {
    Ok(whisper_models_dir(app)?.join(model.file_name()))
}

/// Lists all Whisper GGML models currently installed as non-empty files in the models directory.
pub fn list_installed_whisper_models(app: &AppHandle) -> Vec<WhisperModelSize> {
    let Ok(data_dir) = app.path().app_data_dir() else {
        return Vec::new();
    };
    let models_dir = data_dir.join("whisper-models");
    let candidates = [
        WhisperModelSize::Tiny,
        WhisperModelSize::Base,
        WhisperModelSize::Small,
    ];

    candidates
        .into_iter()
        .filter(|model| {
            let path = models_dir.join(model.file_name());
            std::fs::metadata(&path)
                .map(|meta| meta.is_file() && meta.len() > 0)
                .unwrap_or(false)
        })
        .collect()
}
