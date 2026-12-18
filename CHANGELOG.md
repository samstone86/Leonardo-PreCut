# Changelog

## [0.1.39] - 2026-12-18

### Added
- Bundle prebuilt static `whisper-cli` sidecar in Tauri 2 (`src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`) with SHA-256 verified fetcher script (`scripts/fetch-whisper-sidecar.mjs`, `npm run fetch:whisper`) and CI integration (`.github/workflows/ci.yml`)

### Changed
- Upgrade `leonardo-core` to `v0.2.0` (re-exporting `cutcore::whisper_setup`), unify `whisper-cli` and GGML model discovery across PreCut and StoryForge shared directories, and replace the manual `curl` downloader in `download_whisper_model` with `cutcore::whisper_setup::download_whisper_model_with_progress`

## [Unreleased]

### Added
- Scaffold Milestone 1 desktop app foundation (cutcore, Tauri 2, Vue 3)
- Implement rational time engine, RFC 3986 file:// URL codec, and FCPXML 1.9/1.10/1.11 import/export with Resolve 21 IPC/UI wiring
- Implement recursive folder import, ffprobe metadata parsing, parallel 5-thumbnail generation with caching, and Sichten clip card grid with hover scrubbing
- Implement parallel video/audio FFmpeg pipe analysis, quality scoring, auto-rejection, and analysis IPC/UI integration
- Implement deterministic cut planner, CleanEdges/BestWindow trimming, speech pre-roll & end-click protection, O-Ton normalization, and IPC/UI integration
- Polish Milestone 6 Vue + daisyUI UI across all 4 views with global status/cancel UX, sidecar warning, search, validation, and LGPL notice
- Add Milestone 7 LGPL FFmpeg sidecar scripts, GitHub Actions CI/build workflow, README, and third-party license notices
- Add automatic build version bumping (`scripts/bump-version.mjs`) in GitHub Actions before desktop bundling
- Add custom `leonardo-dark` daisyUI v5 theme, reusable `DESIGN_SYSTEM.md`, colored semantic toggles, and custom timeline resolution inputs with presets (incl. 2.7K DJI & 9:16 portrait)
- Replace navigation tabs with daisyUI `steps` and highlight ready next-step buttons with daisyUI `aura-dual`
- Add Milestone 8 V2 domain models (`schema_version = 2`), V1→V2 project migration, ADRs 007–009, and early DaVinci Resolve 21 V2 FCPXML prototype & test bundle generator
- Add Milestone 9 camera clock-offset sync (`camera_sync.rs`, full-hour suggestion, 2-clip pair alignment, Tauri IPC, `CameraSyncPanel.vue`, and offset-aware chronological sorting)
- Add Milestone 10 LGPL hardware preview proxies (`proxies.rs` with `h264_mf`/`h264_videotoolbox`/`libopenh264`/`mpeg4` and HDR→SDR tonemapping), cached audio peak arrays (`peaks.rs`), audio-only duration probing, and Tauri/Pinia IPC (`generate_proxies`, `get_clip_peaks`, `import_music_files`)
- Add Milestone 11 DPR-sharp `<canvas>` timeline (`TimelineCanvas.vue`), dual-`<video>` ping-pong & Web Audio playback engine (`playbackEngine.ts` with J/K/L shuttle and ducking curve), and Step 4 (`Timeline & Musik`, `TimelineView.vue`) in the 5-step navigation shell
- Add Milestone 12 interactive timeline editing (Trim, Slip, Reorder, J/L-cut audio drag, extensible `SnapSource` snapping with Alt-bypass), central Pinia Command-Pattern Undo/Redo (`timelineHistoryStore.ts`), lock-preserving cut plan recalculation (`recalculate_preserving_locked`, `save_cut_plan`, `recalculate_cut_plan`), alternatives sidebar, Sichten clip insertion, and Vitest unit tests in CI
- Add Milestone 13 thumbnail visual similarity (`analysis/similarity.rs`: 3×8 RGB histogram + 64-bit dHash cached in `ClipAnalysis`), weighted variety planner (`planner/variety.rs`: GPS/time location clustering, burst thinning, camera/location streak limit, motion alternation, drone/wide opener, 3 presets), Tauri auto-signature population, and variety UI controls + skip/move reason badges in `RulesView.vue`, `ReviewView.vue`, and `TimelineView.vue`
- Add Milestone 14 J/L-cuts, music track sequencing, and automatic ducking (`planner/audio_mix.rs`: speech/atmo J/L offsets with source-bound & neighbor-speech clamping, anti-click fades, non-speech clip attenuation, multi-track crossfade sequencing, smooth ducking keyframes + gap bridging + Resolve segmented/marker fallbacks), `update_music_tracks` Tauri IPC & Pinia store action, J/L & ducking controls in `RulesView.vue`, per-track music management & per-cut J/L editor in `TimelineView.vue`, crossfade-aware `playbackEngine.ts`, and Vitest ducking curve tests
- Add Milestone 15 extended FCPXML 1.9 V2 export (`export_fcpxml_v2` / `export_fcpxml_v2_to_file` with detached `lane="-1"` J/L-cut dialogue audio + `<fadeIn>`/`<fadeOut>`, `lane="-2"` music bed supporting `Keyframes`, `Segmented`, and `MarkersOnly` Resolve 21 fallback modes + `<marker>` cues, 300-clip benchmark test, `update_export_options` Tauri IPC & Pinia store action, Resolve 21 export options UI in `ExportView.vue`, and updated Version 2 `README.md` / `AGENDA.md`)
- Add automatic GitHub Release job (`create-release` using `gh release create --generate-notes` with installer uploads and `SHA256SUMS.txt`) in `.github/workflows/ci.yml` and label-grouped release note rules in `.github/release.yml`
- Add Version 2.5 (M16): optional target-duration hybrid Cutdown planner (`planner/cutdown.rs`), pure-Rust onset/beat detection (`peaks::detect_beats_from_peaks`), optional auto-beat-sync & interactive timeline beat snapping/rendering (`beatSnapSource` + `TimelineCanvas.vue`), chapter & clip-status FCPXML `<marker>` export (`includeChapterMarkers` / `includeClipStatusMarkers`), and UI controls in `RulesView.vue` & `ExportView.vue`
- Add bilingual (`DE`/`EN`) Glass & Glow Studio product website under `website/` (`index.html`, `styles.css`, `app.js`, `assets/logo.png`) featuring an interactive 5-step workflow animation, GitHub/Releases links, and automatic GitHub Pages deployment (`.github/workflows/pages.yml` + `paths-ignore` in `ci.yml`)
- Add Milestone 17 (Version 3) local Whisper (`whisper.cpp` sidecar): `WhisperModelSize`/`ClipTranscript`/`WhisperRules` models, pure-Rust `whisper.rs` runner with `.cutcache/whisper/` caching, DE/EN filler-word & long-pause detection, timeline `.srt` subtitle export, on-demand GGML model downloader & Tauri IPC (`get_whisper_status`, `download_whisper_model`, `transcribe_clips`, `toggle_transcript_segment`), Whisper tab in `RulesView.vue`, full-text transcript search & sentence culling in `ReviewView.vue`/`ClipCard.vue`, and SRT export toggle in `ExportView.vue`
- Add one-file-per-language desktop i18n system (`src/i18n/index.ts`, `src/locales/de.json`, `src/locales/en.json`) with Vite `import.meta.glob` drop-in discovery, runtime `<app_data_dir>/locales/*.json` custom locale loader (`list_custom_locales` Tauri IPC), language switcher in Welcome Studio & Sidebar, full UI/store/dialog wiring, and Vitest parity tests (`src/i18n/__tests__/i18n.test.ts`)

### Changed
- Upgrade `quick-xml` from `0.37` to `0.42` (via `leonardo-core` `v0.1.1`) and update FCPXML reader/test helpers to the UTF-8 API
- Extract reusable media core (`time`, `url_codec`, `probe`, `thumbnails`, `peaks`, `proxies`, `whisper`, `audio_mix`, `fcpxml`, `ToolPaths`, strictly-LGPL encoder discovery, and `ffmpeg-render`) into standalone `leonardo-core` crate (`v0.1.0`) and switch `cutcore` + `src-tauri` to depend on it via Git dependency with local `.cargo/config.toml` patch support
- Redesign the product website workflow preview (`website/index.html`, `website/styles.css`, `website/app.js`) into an authentic Leonardo PreCut desktop app replica with the left Studio Sidebar (project chip, 5 real app steps, FFmpeg status, mobile horizontal icon bar), stylized SVG travel scenes, and realistic layouts for all 5 views (Import, Review & Sync, Cut Rules, NLE Timeline & Music with Monitor + Inspector, and Resolve 21 Export)
- Rebrand application, identifiers, icons, CI artifacts, and documentation to **Leonardo PreCut** with a new custom app logo
- Upgrade GitHub Actions (`checkout`, `setup-node`, `cache`, `upload-artifact`, `download-artifact`) from `@v4` to Node 24-native `@v5` in `.github/workflows/ci.yml` to eliminate Node.js 20 deprecation warnings
- Redesign the entire desktop UI into a logo-derived **Glass & Glow Pro-Studio** workspace built on daisyUI v5 (`leonardo-dark`), `lucide-vue-next` studio icons, and Modern Web Guidance CSS patterns: 100vh collapsible sidebar shell & sidebar-free Welcome Studio (`App.vue`, `ImportView.vue`), container-query full-bleed clip grid & collapsible Camera Sync drawer (`ReviewView.vue`, `ClipCard.vue`, `CameraSyncPanel.vue`), 2-column tabbed Rules Studio with sticky live summary (`RulesView.vue`), 100vh NLE split Timeline Studio with Inspector (`TimelineView.vue`, `TimelineCanvas.vue`), and 2-column Glass Export Studio (`ExportView.vue`)
- Update the bilingual product website (`website/index.html`, `website/styles.css`, `website/app.js`) to showcase Version 3 local `whisper.cpp` transcription, DE/EN filler-word & pause removal, full-text search, and `.srt` subtitle export, applying Modern Web Guidance patterns (container-query V3 featured card, `[aria-selected="true"]` forced-colors-safe tab underline & single-row mobile tab scrolling, opt-in compositor motion, below-the-fold `content-visibility: auto`, and mobile header overflow fix)
- Fix `cargo fmt` formatting in `crates/cutcore/src/whisper.rs`, move `Check Rust formatting` after Clippy and Rust tests in `.github/workflows/ci.yml` so all Rust checks report in one run, and update `AGENTS.md` to require local `cargo fmt --all` before every Rust commit
- Fix release asset version mismatch in `.github/workflows/ci.yml`: stop overwriting the committed app version with `github.run_number` during `build-desktop` (only sync version from git tag on `refs/tags/v*`), so `.msi`/`.exe`/`.dmg` filenames always match the GitHub Release version tag
- Fix transparent dropdown popup and inner focus ring on the language picker (`select.select::picker(select)` opaque dark surface + `.lang-select` focus reset in `src/assets/main.css` and `src/App.vue`)
- Name project files `project-<Projektname>.json` (with backward-compatible support for legacy `project.json` and direct `.json` file picker)
- Polish UI/UX across all 5 views (`main.css`, `App.vue`, `ImportView.vue`, `ReviewView.vue`, `ClipCard.vue`, `RulesView.vue`, `TimelineView.vue`, `ExportView.vue`): fix `ImportView` open-project flex-grow gap & collapsible project switcher, improve step-circle & input border contrast, add sticky single-CTA action bar & disabled dimming in `RulesView`, enlarge `TimelineView` toolbar/music targets (`btn-sm`) with global/clip grouping, and harden responsive `App` stepper & `ExportView` stats

### Fixed
- Prevent product website from auto-scrolling down to the workflow demo on initial load, language switch, or tab advance by replacing `Element.scrollIntoView()` with container-only horizontal scrolling (`scrollTabIntoContainer`) in `website/app.js`
- Upgrade GitHub Pages workflow actions (`configure-pages@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5`) in `.github/workflows/pages.yml` to Node.js 24 to eliminate Node.js 20 deprecation warnings
- Fix Trimm-Modus select/fieldset horizontal overflow caused by non-wrapping daisyUI `.label` hint text in `RulesView.vue` and `ImportView.vue`
- Apply rustfmt formatting across Rust workspace to satisfy CI formatting checks
- Fix rustfmt formatting in Milestone 13–15 Rust modules (`similarity.rs`, `variety.rs`, `audio_mix.rs`, `export.rs`, `src-tauri/src/lib.rs`)
- Fix rustfmt formatting in Version 2.5 Rust modules (`fcpxml/export.rs`, `planner/cutdown.rs`)
- Fix Stage 1 cutdown cluster tie-breaker in `planner/cutdown.rs` to drop the lower-quality candidate first when two day/location clusters have equal removable duration
- Fix `create-release` job in `.github/workflows/ci.yml` to run automatically on `master`/`main` pushes (not only `v*` tags) and flatten nested `.msi`/`.exe`/`.dmg` artifact directories before `sha256sum` and `gh release create`
- Fix Tauri 2 macro re-export collision (`E0255`) by making `save_cut_plan` and `recalculate_cut_plan` crate-private in `src-tauri/src/lib.rs`
- Fix UI freeze when toggling options in `5. Export` (and saving cut plans) on large 200+ clip projects: return only `ExportOptions` / `()` instead of the full multi-megabyte `ProjectFile` over Tauri IPC, offload `project_store::save_project` to `tokio::task::spawn_blocking`, coalesce rapid toggle saves in `projectStore.ts`, and skip redundant post-export full-project reloads
- Fix byte iteration in FNV-1a clip hash and remove unused workspace dependency `anyhow`
- Resolve all Clippy warnings across `cutcore` library and tests
- Fix cross-platform Windows path display name extraction in FCPXML export and strengthen overexposure score penalty
- Use built-in `tar` instead of `powershell Expand-Archive` for Windows FFmpeg sidecar ZIP extraction to avoid PowerShell 5/7 `PSModulePath` conflicts
- Add generated Tauri desktop icons (`icon.ico`, `icon.icns`, PNG sizes) and update bundle identifier to `de.reiseschnitt.tool`
- Emit `<media-rep>` and `videoSources="1"` in FCPXML 1.9+, add `format`/`enabled` on `<asset-clip>`, and extract/apply embedded SMPTE start timecode from `ffprobe` for DaVinci Resolve 21 compatibility
- Auto-refresh stale legacy clip probe metadata (embedded SMPTE timecodes) before FCPXML export and check all stream tags for timecode
- Use `tmcd` stream frame rate (e.g. `30000/1001` in 59.94fps DJI clips) for exact SMPTE start timecodes and prefer video stream duration over container duration to eliminate offline boundary frames in DaVinci Resolve
- Apply `rustfmt` formatting fixes across `camera_sync.rs`, `v2_prototype.rs`, and `project_store.rs` to satisfy CI formatting checks
- Apply `rustfmt` formatting fixes in `peaks.rs` and `proxies.rs` and document exact `rustfmt` heuristics in `AGENTS.md`
