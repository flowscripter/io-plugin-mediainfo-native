//! # io-plugin-mediainfo-native
//!
//! `flowscripter_io_plugin_mediainfo_native` links a libmediainfo built from the vendored
//! MediaInfoLib and ZenLib sources and exposes its buffer API to Bun FFI. The caller pushes
//! bytes with [`mediainfo_open_buffer_continue`], asks where to read next with
//! [`mediainfo_open_buffer_continue_goto_get`] and reads the report with [`mediainfo_inform`].
//! Strings are UTF-8.

use std::ffi::{c_char, c_void};
use std::ptr;
use std::sync::Once;

// MediaInfoLib calls zlib; referencing the crate keeps its static library on the link line.
use libz_sys as _;

extern "C" {
    fn MediaInfoA_New() -> *mut c_void;
    fn MediaInfoA_Delete(handle: *mut c_void);
    fn MediaInfoA_Option(
        handle: *mut c_void,
        option: *const c_char,
        value: *const c_char,
    ) -> *const c_char;
    fn MediaInfoA_Inform(handle: *mut c_void, reserved: usize) -> *const c_char;
    fn MediaInfo_Open_Buffer_Init(handle: *mut c_void, file_size: u64, file_offset: u64) -> usize;
    fn MediaInfo_Open_Buffer_Continue(handle: *mut c_void, buffer: *const u8, size: usize)
        -> usize;
    fn MediaInfo_Open_Buffer_Continue_GoTo_Get(handle: *mut c_void) -> u64;
    fn MediaInfo_Open_Buffer_Finalize(handle: *mut c_void) -> usize;
}

/// Returned by [`mediainfo_open_buffer_continue_goto_get`] when no seek is requested.
pub const NO_SEEK: u64 = u64::MAX;

static UTF8: Once = Once::new();

/// Creates a MediaInfo handle that reports JSON. Free it with [`mediainfo_delete`].
/// Returns null if the handle can't be created.
#[no_mangle]
pub extern "C" fn mediainfo_new() -> *mut c_void {
    UTF8.call_once(|| unsafe {
        MediaInfoA_Option(ptr::null_mut(), c"CharSet".as_ptr(), c"UTF-8".as_ptr());
    });
    let handle = unsafe { MediaInfoA_New() };
    if !handle.is_null() {
        unsafe { MediaInfoA_Option(handle, c"Output".as_ptr(), c"JSON".as_ptr()) };
    }
    handle
}

/// Frees a handle from [`mediainfo_new`]. A null handle is ignored.
///
/// # Safety
/// `handle` must be null or a live handle from [`mediainfo_new`].
#[no_mangle]
pub unsafe extern "C" fn mediainfo_delete(handle: *mut c_void) {
    if !handle.is_null() {
        MediaInfoA_Delete(handle)
    }
}

/// Sets a MediaInfo option and returns its answer, valid until the next call on this handle.
///
/// # Safety
/// `handle` must be null or a live handle from [`mediainfo_new`], and `option` and `value`
/// must be valid NUL-terminated UTF-8 strings.
#[no_mangle]
pub unsafe extern "C" fn mediainfo_option(
    handle: *mut c_void,
    option: *const c_char,
    value: *const c_char,
) -> *const c_char {
    if handle.is_null() || option.is_null() || value.is_null() {
        return ptr::null();
    }
    MediaInfoA_Option(handle, option, value)
}

/// Starts (or, after a seek, restarts) buffer parsing of a file of `file_size` bytes at
/// `file_offset`.
///
/// # Safety
/// `handle` must be null or a live handle from [`mediainfo_new`].
#[no_mangle]
pub unsafe extern "C" fn mediainfo_open_buffer_init(
    handle: *mut c_void,
    file_size: u64,
    file_offset: u64,
) -> usize {
    if handle.is_null() {
        return 0;
    }
    MediaInfo_Open_Buffer_Init(handle, file_size, file_offset)
}

/// Pushes `size` bytes and returns MediaInfo's status bits (`0x08` means finished).
///
/// # Safety
/// `handle` must be null or a live handle from [`mediainfo_new`], and `buffer` must point to
/// `size` readable bytes.
#[no_mangle]
pub unsafe extern "C" fn mediainfo_open_buffer_continue(
    handle: *mut c_void,
    buffer: *const u8,
    size: usize,
) -> usize {
    if handle.is_null() || (buffer.is_null() && size > 0) {
        return 0;
    }
    MediaInfo_Open_Buffer_Continue(handle, buffer, size)
}

/// Returns the file offset MediaInfo wants next, or [`NO_SEEK`] to keep reading in order.
///
/// # Safety
/// `handle` must be null or a live handle from [`mediainfo_new`].
#[no_mangle]
pub unsafe extern "C" fn mediainfo_open_buffer_continue_goto_get(handle: *mut c_void) -> u64 {
    if handle.is_null() {
        return NO_SEEK;
    }
    MediaInfo_Open_Buffer_Continue_GoTo_Get(handle)
}

/// Ends buffer parsing.
///
/// # Safety
/// `handle` must be null or a live handle from [`mediainfo_new`].
#[no_mangle]
pub unsafe extern "C" fn mediainfo_open_buffer_finalize(handle: *mut c_void) -> usize {
    if handle.is_null() {
        return 0;
    }
    MediaInfo_Open_Buffer_Finalize(handle)
}

/// Returns the JSON report, valid until the next call on this handle.
///
/// # Safety
/// `handle` must be null or a live handle from [`mediainfo_new`].
#[no_mangle]
pub unsafe extern "C" fn mediainfo_inform(handle: *mut c_void) -> *const c_char {
    if handle.is_null() {
        return ptr::null();
    }
    MediaInfoA_Inform(handle, 0)
}

/// Returns this library's crate version as a static NUL-terminated string.
///
/// `@flowscripter/bun-ffi-loader` calls it to check that an installed copy matches the
/// package version the TypeScript bindings expect.
#[no_mangle]
pub extern "C" fn version() -> *const c_char {
    concat!(env!("CARGO_PKG_VERSION"), "\0").as_ptr().cast()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::ffi::CStr;

    #[test]
    fn version_returns_crate_version() {
        let version = unsafe { CStr::from_ptr(version()) };
        assert_eq!(env!("CARGO_PKG_VERSION"), version.to_str().unwrap());
    }

    #[test]
    fn null_handle_is_ignored() {
        unsafe {
            mediainfo_delete(ptr::null_mut());
            assert_eq!(0, mediainfo_open_buffer_init(ptr::null_mut(), 1, 0));
            assert_eq!(
                NO_SEEK,
                mediainfo_open_buffer_continue_goto_get(ptr::null_mut())
            );
            assert_eq!(0, mediainfo_open_buffer_finalize(ptr::null_mut()));
            assert!(mediainfo_inform(ptr::null_mut()).is_null());
            assert!(mediainfo_option(ptr::null_mut(), c"a".as_ptr(), c"b".as_ptr()).is_null());
            assert_eq!(
                0,
                mediainfo_open_buffer_continue(ptr::null_mut(), ptr::null(), 0)
            );
        }
    }
}
