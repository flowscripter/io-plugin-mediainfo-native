# 0001: Vendor and Statically Link libmediainfo

- **Status:** Accepted
- **Date:** 2026-12-18

## Context

The `mediainfo` command must work from the installed npm package with no `mediainfo` binary or system libmediainfo, on every platform the shared `release-bun-rust-library` workflow builds (Linux x64 and arm64, macOS, Windows x64 and arm64). That workflow checks out the repo without submodules, runs `cargo build --release` with no extra system packages, and publishes the crate to crates.io. No crate on crates.io builds libmediainfo from source; the existing bindings link a system copy.

## Decision

- The unmodified MediaInfoLib (26.01) and ZenLib (0.4.41) sources are committed under `vendor/`, with their licences. Only the source folders the library build needs are kept.
- `build.rs` compiles the files listed in `vendor/sources.txt` with the `cc` crate, using the defines of upstream's CMake build without libcurl, libmms and Graphviz, and C++11 as upstream's CMake sets. zlib comes from `libz-sys` built statically.
- The Rust crate wraps libmediainfo's C API (`MediaInfoA_*` with `CharSet=UTF-8`, and the `MediaInfo_Open_Buffer_*` functions) in `mediainfo_*` exports for Bun FFI, so a single shared library is shipped per platform.
- Version 26.01 is the version of the MediaInfo CLI used to produce the expected test reports, so the tests compare against that CLI's output.

## Consequences

- No network access or system packages are needed to build, and the crate stays well under the crates.io size limit.
- A clean native build compiles about 300 C++ files and takes a few minutes.
- Updating libmediainfo means replacing `vendor/`, regenerating `vendor/sources.txt` from the new CMake lists and the `tests/fixtures/media/*.json` reports with the matching CLI version.
- Reading URLs through libmediainfo's own libcurl reader is ruled out; remote locations are read by this package through the buffer API instead.
