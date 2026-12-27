# io-plugin-mediainfo-native

[![version](https://raw.githubusercontent.com/flowscripter/io-plugin-mediainfo-native/badges/version.svg)](https://github.com/flowscripter/io-plugin-mediainfo-native/releases)
[![build](https://github.com/flowscripter/io-plugin-mediainfo-native/actions/workflows/release-bun-rust-library.yml/badge.svg?branch=main)](https://github.com/flowscripter/io-plugin-mediainfo-native/actions/workflows/release-bun-rust-library.yml?query=branch%3Amain+is%3Asuccess)
[![coverage](https://raw.githubusercontent.com/flowscripter/io-plugin-mediainfo-native/badges/coverage.svg)](https://github.com/flowscripter/io-plugin-mediainfo-native/blob/badges/coverage.md)
[![docs](https://raw.githubusercontent.com/flowscripter/io-plugin-mediainfo-native/badges/docs.svg)](https://flowscripter.github.io/io-plugin-mediainfo-native/index.html)
[![rust doc](https://img.shields.io/docsrs/flowscripter_io_plugin_mediainfo_native)](https://docs.rs/flowscripter_io_plugin_mediainfo_native)
[![license](https://raw.githubusercontent.com/flowscripter/io-plugin-mediainfo-native/badges/license.svg)](https://github.com/flowscripter/io-plugin-mediainfo-native/blob/main/LICENSE)

> MediaInfo command for [dynamic-cli-framework](https://github.com/flowscripter/dynamic-cli-framework) CLIs, backed by a built-in libmediainfo over Bun FFI

## Key Features

- `mediainfo --location <location>` prints the same JSON as `mediainfo --Output=JSON <file>` from the MediaInfo CLI of the same libmediainfo version, pretty-printed through the printer service. No `mediainfo` binary is needed.
- libmediainfo (MediaInfoLib 26.01 and ZenLib 0.4.41) and zlib 1.4 are compiled from pinned upstream source archives into this package's Rust library, and shipped like any other flowscripter native library.
- libmediainfo is driven through its buffer API (`Open_Buffer_Init`, `Open_Buffer_Continue`, `Open_Buffer_Continue_GoTo_Get`), so only the ranges it asks for are read. A file with its index at the end, such as most MP4s, costs a few reads rather than the whole file.
- At debug level the command prints each read, each seek libmediainfo asks for and each change in its status bits.

## Bun Module Usage

Add the plugin to a CLI that loads dynamic-cli-framework plugins, for example:

`flowscripter-io-cli plugin:add @flowscripter/io-plugin-mediainfo-native`

Then:

`flowscripter-io-cli mediainfo --location ./video.mp4`

`--location` is a local path or a `file:` URL. Other locations, such as `s3:`, are rejected for now. A missing or unreadable location exits non-zero with an error naming it.

The report matches the CLI's, including `@ref` (the path as given, or the path of a `file:` URL) and `File_Modified_Date` / `File_Modified_Date_Local`, which the plugin adds from the file's modification time because the buffer API can't see the file system. `File_Created_Date`, which the MediaInfo CLI reports only on some platforms, is not reported.

The analysis is also available as a library:

```typescript
import { analyse, toFileSource } from "@flowscripter/io-plugin-mediainfo-native";

const report = await analyse(await toFileSource("./video.mp4"));
```

[`analyse`](https://flowscripter.github.io/io-plugin-mediainfo-native/functions/analyse.html) takes any [`RangeSource`](https://flowscripter.github.io/io-plugin-mediainfo-native/interfaces/RangeSource.html) (a size and a `readRange(start, end)`), so it can read from any random-access source.

## Development

Install dependencies:

`bun install`

Build (the first native build compiles libmediainfo and takes a few minutes):

`cargo build --release`

`bun run build`

Test:

`cargo test --release`

`bun test`

Format:

`bunx oxfmt`

`cargo fmt`

Lint:

`bunx oxlint index.ts src/ tests/`

`cargo clippy --release --all-targets`

Generate HTML API Documentation:

`bunx typedoc index.ts`

The media samples in `tests/fixtures/media` were made with ffmpeg, and each `<sample>.json` next to them is `mediainfo --Output=JSON <sample>` from the MediaInfo 26.01 CLI. When the pinned libmediainfo is updated, regenerate them with the matching CLI version. If a `mediainfo` CLI of the pinned version is on `PATH`, the tests also compare against it directly.

## Documentation

### Native Library Loading

<!-- api-doc-links: ignore version -->

`src/lib.ts` opens the Rust library with [`loadLibrary`](https://flowscripter.github.io/bun-ffi-loader/variables/loadLibrary.html) from [@flowscripter/bun-ffi-loader](https://github.com/flowscripter/bun-ffi-loader), passing the `ffiLibBaseUri` and `version` from `package.json` and this package's own `target/release` as `releaseDir`, with `verifyProvenance` set to this repository and the shared `release-bun-rust-library.yml` workflow. The loader uses the first of a local release build in `target/release`, the installed copy in `~/.flowscripter/lib/<libName>/<version>/`, or a download from `ffiLibBaseUri`. A download is accepted only if its `<asset>.sigstore.json` provenance bundle, published by the release workflow, verifies against Sigstore's public-good root, was signed by that workflow for this repository, and attests the downloaded file's sha256. A missing or non-matching bundle is refused. The installed copy is then checked offline against the stored digest. The local release build is not verified. The release workflow keeps `ffiLibBaseUri` pointing at each release's assets. This package has not released yet, so its first release is the first one with bundles.

### Third-Party Sources

`third-party/versions.toml` pins the version, URL and SHA-256 of the MediaInfoLib, ZenLib and zlib source archives. `build.rs` downloads them with `curl`, fails if a checksum differs, and compiles the files listed in `third-party/sources.txt` (taken from MediaInfoLib's and ZenLib's CMake builds without libcurl, libmms, Graphviz or JNI) and zlib. Building therefore needs network access. To update a library, change its `version` and `sha256`. See [ADR 0001](design/adr/0001-fetch-pinned-libmediainfo-sources.md).

### API

[API Documentation](https://flowscripter.github.io/io-plugin-mediainfo-native/index.html)

## Design Records

- [Architecture decision records](design/adr/) for decisions specific to this repo
- [Change specs and plans](design/changes/) from the agentic development workflow

## License

MIT © Flowscripter. The MediaInfoLib compiled into the native library is BSD-2-Clause, and ZenLib and zlib are Zlib-licensed.
