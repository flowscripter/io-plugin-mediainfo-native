use flowscripter_io_plugin_mediainfo_native::*;
use std::ffi::CStr;

#[test]
fn version_matches_crate_version() {
    let version = unsafe { CStr::from_ptr(version()) };
    assert_eq!(env!("CARGO_PKG_VERSION"), version.to_str().unwrap());
}

#[test]
fn reports_a_buffer_as_json() {
    let bytes = std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/fixtures/media/sample.mkv"
    ))
    .unwrap();
    let handle = mediainfo_new();
    assert!(!handle.is_null());

    let report = unsafe { analyse(handle, &bytes) };
    unsafe { mediainfo_delete(handle) };

    assert!(report.contains("\"creatingLibrary\""));
    assert!(report.contains("\"Format\":\"Matroska\""));
    assert!(report.contains("\"Format\":\"FFV1\""));
}

unsafe fn analyse(handle: *mut std::ffi::c_void, bytes: &[u8]) -> String {
    mediainfo_open_buffer_init(handle, bytes.len() as u64, 0);
    let mut offset = 0;
    while offset < bytes.len() {
        let end = (offset + 4096).min(bytes.len());
        let status = mediainfo_open_buffer_continue(handle, bytes[offset..].as_ptr(), end - offset);
        if status & 0x08 != 0 {
            break;
        }
        match mediainfo_open_buffer_continue_goto_get(handle) {
            NO_SEEK => offset = end,
            goto => {
                offset = goto as usize;
                mediainfo_open_buffer_init(handle, bytes.len() as u64, goto);
            }
        }
    }
    mediainfo_open_buffer_finalize(handle);
    CStr::from_ptr(mediainfo_inform(handle))
        .to_str()
        .unwrap()
        .to_owned()
}

#[test]
fn option_returns_an_answer() {
    let handle = mediainfo_new();
    let answer = unsafe { mediainfo_option(handle, c"Info_Version".as_ptr(), c"".as_ptr()) };
    let answer = unsafe { CStr::from_ptr(answer) }
        .to_str()
        .unwrap()
        .to_owned();
    unsafe { mediainfo_delete(handle) };

    assert!(answer.starts_with("MediaInfoLib - v"), "{answer}");
}
