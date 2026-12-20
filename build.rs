//! Downloads the MediaInfoLib, ZenLib and zlib source archives pinned in
//! `third-party/versions.toml`, checks their SHA-256, and compiles the files listed in
//! `third-party/sources.txt` plus zlib into static libraries linked into this crate.

use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const THIRD_PARTY_INCLUDES: [&str; 7] = [
    "md5",
    "base64",
    "aes-gladman",
    "sha1-gladman",
    "sha2-gladman",
    "hmac-gladman",
    "tinyxml2",
];

const ZLIB_SOURCES: [&str; 11] = [
    "adler32.c",
    "compress.c",
    "crc32.c",
    "deflate.c",
    "infback.c",
    "inffast.c",
    "inflate.c",
    "inftrees.c",
    "trees.c",
    "uncompr.c",
    "zutil.c",
];

fn sha256_hex(path: &Path) -> String {
    let digest = Sha256::digest(fs::read(path).unwrap());
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Returns the extracted top-level folder of the archive described by `entry`, downloading and
/// unpacking it into `dir` unless an earlier build already did.
fn fetch(name: &str, entry: &toml::Value, dir: &Path) -> PathBuf {
    let field = |key: &str| {
        let value = entry
            .get(key)
            .and_then(toml::Value::as_str)
            .unwrap_or_else(|| panic!("third-party/versions.toml: [{name}] needs {key}"));
        value.to_string()
    };
    let version = field("version");
    let url = field("url").replace("{version}", &version);
    let sha256 = field("sha256").to_lowercase();
    let root = field("root").replace("{version}", &version);

    let unpacked = dir.join(format!("{name}-{version}"));
    let done = unpacked.with_extension("done");
    if fs::read_to_string(&done).is_ok_and(|hash| hash == sha256) {
        return unpacked.join(root);
    }

    let archive = dir.join(format!("{name}-{version}.tar.gz"));
    if !archive.exists() || sha256_hex(&archive) != sha256 {
        let status = Command::new("curl")
            .args(["--fail", "--location", "--silent", "--show-error"])
            .args(["--retry", "3", "--output"])
            .arg(&archive)
            .arg(&url)
            .status()
            .unwrap_or_else(|err| panic!("cannot run curl to download {url}: {err}"));
        assert!(status.success(), "downloading {url} failed: {status}");
        let actual = sha256_hex(&archive);
        if actual != sha256 {
            fs::remove_file(&archive).unwrap();
            panic!("{url} has SHA-256 {actual}, third-party/versions.toml expects {sha256}");
        }
    }

    if unpacked.exists() {
        fs::remove_dir_all(&unpacked).unwrap();
    }
    let gz = flate2::read::GzDecoder::new(fs::File::open(&archive).unwrap());
    tar::Archive::new(gz)
        .unpack(&unpacked)
        .unwrap_or_else(|err| panic!("cannot unpack {}: {err}", archive.display()));
    fs::write(&done, &sha256).unwrap();
    unpacked.join(root)
}

fn configure(build: &mut cc::Build, mediainfolib: &Path, zenlib: &Path, zlib: &Path) {
    let source = mediainfolib.join("Source");
    let third_party = source.join("ThirdParty");
    build
        .include(&source)
        .include(zenlib.join("Source"))
        .include(&third_party)
        .include(zlib)
        .warnings(false);
    for dir in THIRD_PARTY_INCLUDES {
        build.include(third_party.join(dir));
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
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let config_dir = manifest_dir.join("third-party");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=third-party");

    let versions: toml::Table = fs::read_to_string(config_dir.join("versions.toml"))
        .unwrap()
        .parse()
        .unwrap();
    let download_dir = PathBuf::from(env::var("OUT_DIR").unwrap()).join("third-party");
    fs::create_dir_all(&download_dir).unwrap();
    let roots: HashMap<&str, PathBuf> = versions
        .iter()
        .map(|(name, entry)| (name.as_str(), fetch(name, entry, &download_dir)))
        .collect();
    let root = |name: &str| {
        roots
            .get(name)
            .unwrap_or_else(|| panic!("third-party/versions.toml has no [{name}]"))
    };
    let (mediainfolib, zenlib, zlib) = (root("MediaInfoLib"), root("ZenLib"), root("zlib"));

    // Each line of sources.txt starts with the versions.toml name of the library it belongs to.
    let list = fs::read_to_string(config_dir.join("sources.txt")).unwrap();
    let (c_files, cpp_files): (Vec<PathBuf>, Vec<PathBuf>) = list
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(|line| {
            let (name, path) = line.split_once('/').unwrap();
            root(name).join(path)
        })
        .partition(|path| path.extension().is_some_and(|ext| ext == "c"));

    let mut cpp = cc::Build::new();
    configure(&mut cpp, mediainfolib, zenlib, zlib);
    cpp.cpp(true).files(&cpp_files);
    // MediaInfoLib's CMake build uses C++11; newer standards reject some of its sources.
    // MSVC has no C++11 mode and its default (C++14) builds them.
    if env::var("CARGO_CFG_TARGET_ENV").unwrap() != "msvc" {
        cpp.std("c++11");
    }
    cpp.compile("mediainfo");

    let mut c = cc::Build::new();
    configure(&mut c, mediainfolib, zenlib, zlib);
    c.files(&c_files).compile("mediainfo_c");

    // Compiled last so it follows the libraries that call it on the link line.
    let mut z = cc::Build::new();
    z.include(zlib).warnings(false);
    if env::var("CARGO_CFG_TARGET_ENV").unwrap() == "msvc" {
        z.define("_CRT_SECURE_NO_DEPRECATE", None)
            .define("_CRT_NONSTDC_NO_DEPRECATE", None);
    }
    z.files(ZLIB_SOURCES.iter().map(|file| zlib.join(file)))
        .compile("mediainfo_zlib");
}
