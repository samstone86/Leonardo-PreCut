# AGENTS.md — Leonardo PreCut

Project-specific rules for all agents and swarm workers in this repository.

## Strictly Forbidden
- **NEVER** inspect, read, list, or reference `cold_place_resolve_15s/`.
- **NEVER** use GPL/nonfree FFmpeg encoders (`libx264`, `libx265`, etc.) — strictly LGPL only (`h264_mf`, `h264_videotoolbox`, `libopenh264`, `mpeg4`).
- **NEVER** use `unwrap()` or `expect()` in Rust production code (only allowed inside `#[cfg(test)]`).

## Rust Formatting Rules (`cargo fmt --all -- --check`)
`rustup` / `cargo` / `rustfmt` is installed locally on this Windows host (`C:\Users\pwolf\.cargo\bin\cargo.exe`, or `cargo` in PATH).
- **MANDATORY:** Always run `cargo fmt --all` (or `C:\Users\pwolf\.cargo\bin\cargo.exe fmt --all`) and verify `cargo fmt --all -- --check` exits 0 before every commit that touches any `.rs` file!
- Additional Rust rules for CI (`cargo clippy --workspace --all-targets -- -D warnings`):
  - **Avoid `clippy::useless_vec`:** In tests, pass array literals `[...]` instead of `vec![...]` whenever only a slice `&[T]` or `IntoIterator` is needed.
  - **Single-expression `match` arms:** Write `Pat => expr,` directly without `{ ... }` braces.

## Release & Version Bumping
- Before **every** commit/push to GitHub, run `npm run version:bump` (updates `package.json`, `Cargo.toml`, and `src-tauri/tauri.conf.json`) and add an entry to `CHANGELOG.md`.
