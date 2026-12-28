# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

`@flowscripter/io-plugin-mediainfo-native`: a dynamic-cli-framework plugin providing a `mediainfo --location <location>` command, backed by libmediainfo compiled from pinned upstream source archives into this repo's Rust cdylib and called over Bun FFI. Repo type `bun-rust-library` (created from `template-bun-rust-library`). Work is tracked in flowscripter/pluggable-io-framework#66 (part 7 of #20).

## Commands

```bash
bun install
cargo build --release          # first build compiles libmediainfo, a few minutes
cargo test --release
bun test                       # needs the target/release build
bunx oxfmt                     # format (check: bunx oxfmt --check)
cargo fmt
bunx oxlint index.ts src/ tests/
cargo clippy --release --all-targets
bunx tsc --noEmit -p tsconfig.json && bun run build
```

## Architecture

- `third-party/versions.toml` -- version, URL template (`{version}`), SHA-256 and archive root of MediaInfoLib 26.01, ZenLib 0.4.41 and zlib 1.4. No upstream source is committed. To bump: change version + sha256 (`curl -sL <url> | sha256sum`); for MediaInfoLib/ZenLib also diff `third-party/sources.txt` against the new CMake lists and regenerate the test JSON.
- `build.rs` -- downloads each archive with `curl` into `OUT_DIR/third-party`, panics on a checksum mismatch, unpacks with `flate2`/`tar` (a `<name>-<version>.done` file holding the hash skips both on rebuilds). Compiles `third-party/sources.txt` (each line starts with its versions.toml table name) with `cc`, C++11 (newer standards reject `File_Dat.cpp`), no libcurl/libmms/Graphviz; then zlib's non-gz sources as `mediainfo_zlib`, compiled last so it follows libmediainfo on the link line. See `design/adr/0001-fetch-pinned-libmediainfo-sources.md`.
- `src/lib.rs` -- `mediainfo_*` C exports wrapping `MediaInfoA_*` (UTF-8 via the global `CharSet` option) and `MediaInfo_Open_Buffer_*`, plus `version()` which the loader checks against the package version.
- `src/lib.ts` -- loads the library with `@flowscripter/bun-ffi-loader` (`verifyProvenance` = this repo + `flowscripter/.github/.github/workflows/release-bun-rust-library.yml`, which implies the sha256 check, so no `verifySha256`; `version`; `releaseDir` = `target/release`, not verified); `analyse(source: RangeSource, { chunkSize, onDebug })` drives the buffer loop (read, `Open_Buffer_Continue`, status bit `0x08` = finished, `GoTo_Get` != u64 max = seek and re-`Open_Buffer_Init` at that offset) and returns parsed JSON. It sets `File_FileName` from `source.name` (gives `@ref` and `FileExtension`) and adds `File_Modified_Date(_Local)` from `source.lastModified`, which makes the output equal the CLI's.
- `src/location/toFileSource.ts` -- `--location` is a path or `file:` URL; other schemes are rejected (s3 through `io-plugin-s3` and the range cache decorator is the follow-up PR for #66, after pluggable-io-framework#61, io-plugin-s3#41 and flowscripter-io-cli#87 are released).
- `src/command/MediainfoCommand.ts` -- prints `JSON.stringify(report, null, 2)`; diagnostics go to `printerService.debug`.
- `src/plugin.ts` / `index.ts` -- `createCLIPlugin({ commandFactory })`; `package.json` declares the `DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY` extension point. `index.ts` also exports `analyse`, `toFileSource` and friends.

## Tests

- `tests/fixtures/media/sample.{mp4,mkv}` are ffmpeg-generated; `<sample>.json` is `mediainfo --Output=JSON <sample>` from the 26.01 CLI (run in that folder). `tests/media.ts` swaps in a fixed modification date. If a `mediainfo` CLI of the pinned version is on PATH a live comparison runs too.
- `tests/plugin.test.ts` runs the command through `launchSingleCommandCLI` (`tests/fixtures/cli.ts`) to check exit codes.
- `tests/version_test.ts` / `tests/loader_options_test.ts` are the template's loader checks, adapted.

## Coverage

CI reports Bun line coverage only (org default 80% total and patch). Rust is not included.
