//! Compiles the vendored MediaInfoLib and ZenLib sources listed in `vendor/sources.txt`
//! into static libraries linked into this crate, with zlib from `libz-sys`.

use std::env;
use std::fs;
use std::path::{Path, PathBuf};

const THIRD_PARTY_INCLUDES: [&str; 7] = [
    "md5",
    "base64",
    "aes-gladman",
    "sha1-gladman",
    "sha2-gladman",
    "hmac-gladman",
    "tinyxml2",
];

fn configure(build: &mut cc::Build, vendor: &Path) {
    let source = vendor.join("MediaInfoLib/Source");
    let third_party = source.join("ThirdParty");
    build
        .include(&source)
        .include(vendor.join("ZenLib/Source"))
        .include(&third_party)
        .warnings(false);
    for dir in THIRD_PARTY_INCLUDES {
        build.include(third_party.join(dir));
    }
    if let Some(zlib) = env::var_os("DEP_Z_INCLUDE") {
        build.include(zlib);
    }
    for define in [
        "UNICODE",
        "_UNICODE",
        "MEDIAINFO_LIBMMS_NO",
        "MEDIAINFO_LIBCURL_NO",
        "MEDIAINFO_GRAPHVIZ_NO",
        "MEDIAINFO_DLL_EXPORT",
        "MEDIAINFODLL_EXPORTS_NODLLEXPORT",
        "_LARGE_FILES",
        "_FILE_OFFSET_BITS=64",
    ] {
        match define.split_once('=') {
            Some((name, value)) => build.define(name, value),
            None => build.define(define, None),
        };
    }
    build.define("FMT_UNICODE", "0");

    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap();
    if target_os == "windows" {
        build.define("_CRT_SECURE_NO_WARNINGS", None);
    } else {
        build.define("HAVE_GMTIME_R", None);
        build.define("HAVE_LOCALTIME_R", None);
        // LP64: long and size_t are both 64-bit, as ZenLib's CMake check detects.
        if env::var("CARGO_CFG_TARGET_POINTER_WIDTH").unwrap() == "64" {
            build.define("SIZE_T_IS_LONG", None);
        }
    }
    if env::var("CARGO_CFG_TARGET_ENV").unwrap() == "msvc" {
        build.flag("/utf-8").flag("/bigobj");
    }
}

fn main() {
    let vendor = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap()).join("vendor");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=vendor");

    let list = fs::read_to_string(vendor.join("sources.txt")).unwrap();
    let (c_files, cpp_files): (Vec<PathBuf>, Vec<PathBuf>) = list
        .lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| vendor.join(line.trim()))
        .partition(|path| path.extension().is_some_and(|ext| ext == "c"));

    let mut cpp = cc::Build::new();
    configure(&mut cpp, &vendor);
    cpp.cpp(true).files(&cpp_files);
    // MediaInfoLib's CMake build uses C++11; newer standards reject some of its sources.
    // MSVC has no C++11 mode and its default (C++14) builds them.
    if env::var("CARGO_CFG_TARGET_ENV").unwrap() != "msvc" {
        cpp.std("c++11");
    }
    cpp.compile("mediainfo");

    let mut c = cc::Build::new();
    configure(&mut c, &vendor);
    c.files(&c_files).compile("mediainfo_c");
}
