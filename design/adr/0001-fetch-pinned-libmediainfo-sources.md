# 0001: Build libmediainfo from Pinned Upstream Source Archives

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

The `mediainfo` command must work from the installed npm package with no `mediainfo` binary or system libmediainfo, on every platform the shared `release-bun-rust-library` workflow builds (Linux x64 and arm64, macOS, Windows x64 and arm64). That workflow checks out the repo without submodules, runs `cargo build --release` with no extra system packages, and publishes the crate to crates.io. No crate on crates.io builds libmediainfo from source; the existing bindings link a system copy.

Upstream sources should not be stored in this repo's git history.

## Decision

- `third-party/versions.toml` pins the version, download URL and SHA-256 of the MediaInfoLib (26.01), ZenLib (0.4.41) and zlib (1.4) source archives. Updating a library means changing its version and checksum there.
- `build.rs` downloads each archive with `curl` into Cargo's `OUT_DIR`, fails the build if its SHA-256 differs from the pinned one, and unpacks it. An archive that is already there and matches is not downloaded again.
- `build.rs` compiles the MediaInfoLib and ZenLib files listed in `third-party/sources.txt` with the `cc` crate, using the defines of upstream's CMake build without libcurl, libmms and Graphviz, and C++11 as upstream's CMake sets. It compiles zlib's library sources (without the gz file functions, which libmediainfo doesn't use) into a separate static library, linked after them.
- The Rust crate wraps libmediainfo's C API (`MediaInfoA_*` with `CharSet=UTF-8`, and the `MediaInfo_Open_Buffer_*` functions) in `mediainfo_*` exports for Bun FFI, so a single shared library is shipped per platform.
- Version 26.01 is the version of the MediaInfo CLI used to produce the expected test reports, so the tests compare against that CLI's output.

## Consequences

- The repo holds only the version config and the list of files to compile. Building needs network access to mediaarea.net and github.com and `curl` on `PATH` (present on the CI runners and on Windows 10 and later).
- The checksums make a changed or tampered upstream archive fail the build instead of being compiled.
- A clean native build downloads about 5 MB, compiles about 300 C++ files and takes a few minutes.
- Updating MediaInfoLib or ZenLib also means checking `third-party/sources.txt` against the new CMake lists and regenerating the `tests/fixtures/media/*.json` reports with the matching CLI version.
- Reading URLs through libmediainfo's own libcurl reader is ruled out; remote locations are read by this package through the buffer API instead.
