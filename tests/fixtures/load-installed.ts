import { FFIType } from "bun:ffi";
import { loadLibrary } from "@flowscripter/bun-ffi-loader";

const [installDir, version] = process.argv.slice(2);

const {
  symbols: { mediainfo_new, mediainfo_delete },
} = await loadLibrary(
  "flowscripter_io_plugin_mediainfo_native",
  {
    mediainfo_new: { args: [], returns: FFIType.ptr },
    mediainfo_delete: { args: [FFIType.ptr], returns: FFIType.void },
  },
  { installDir, version },
);

const handle = mediainfo_new();
mediainfo_delete(handle);
console.log(handle === null ? "no handle" : "handle");
