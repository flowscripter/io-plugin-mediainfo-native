import path from "node:path";
import { CString, FFIType, type Pointer } from "bun:ffi";
import { loadLibrary } from "@flowscripter/bun-ffi-loader";
import packageJson from "../package.json";

const {
  symbols: {
    mediainfo_new,
    mediainfo_delete,
    mediainfo_option,
    mediainfo_open_buffer_init,
    mediainfo_open_buffer_continue,
    mediainfo_open_buffer_continue_goto_get,
    mediainfo_open_buffer_finalize,
    mediainfo_inform,
  },
} = await loadLibrary(
  "flowscripter_io_plugin_mediainfo_native",
  {
    mediainfo_new: { args: [], returns: FFIType.ptr },
    mediainfo_delete: { args: [FFIType.ptr], returns: FFIType.void },
    mediainfo_option: {
      args: [FFIType.ptr, FFIType.cstring, FFIType.cstring],
      returns: FFIType.ptr,
    },
    mediainfo_open_buffer_init: {
      args: [FFIType.ptr, FFIType.u64, FFIType.u64],
      returns: FFIType.u64_fast,
    },
    mediainfo_open_buffer_continue: {
      args: [FFIType.ptr, FFIType.ptr, FFIType.u64],
      returns: FFIType.u64_fast,
    },
    mediainfo_open_buffer_continue_goto_get: { args: [FFIType.ptr], returns: FFIType.u64 },
    mediainfo_open_buffer_finalize: { args: [FFIType.ptr], returns: FFIType.u64_fast },
    mediainfo_inform: { args: [FFIType.ptr], returns: FFIType.ptr },
  },
  {
    baseUri: packageJson.ffiLibBaseUri,
    releaseDir: path.join(import.meta.dir, "..", "target", "release"),
    verifyProvenance: {
      repository: "flowscripter/io-plugin-mediainfo-native",
      workflow: "flowscripter/.github/.github/workflows/release-bun-rust-library.yml",
    },
    version: packageJson.version,
  },
);

/** Returned by `Open_Buffer_Continue_GoTo_Get` when MediaInfo wants the next bytes in order. */
const NO_SEEK = 0xffff_ffff_ffff_ffffn;

/** `Open_Buffer_Continue` status bit set once MediaInfo has all it needs. */
const STATUS_FINISHED = 0x08;

/** Default number of bytes requested per read. */
export const DEFAULT_CHUNK_SIZE = 64 * 1024;

/** Random access to the bytes of one file, as `RangeReadable.readRange()` provides. */
export interface RangeSource {
  /** Size of the file in bytes. */
  readonly size: number;
  /** Name reported as the file name (`@ref`, `FileExtension`), e.g. the location's path. */
  readonly name?: string;
  /** Last modification time, reported as `File_Modified_Date`. */
  readonly lastModified?: Date;
  /** Reads bytes `start` (inclusive) to `end` (exclusive). */
  readRange(start: number, end: number): Promise<Uint8Array>;
}

export interface AnalyseOptions {
  /** Bytes requested per read, {@link DEFAULT_CHUNK_SIZE} by default. */
  chunkSize?: number;
  /** Receives one line per read, seek and status change. */
  onDebug?: (message: string) => void;
}

function pad(value: number): string {
  return value.toString().padStart(2, "0");
}

/** Formats a date as MediaInfo does: `YYYY-MM-DD HH:MM:SS`, in UTC or local time. */
export function formatMediaInfoDate(date: Date, utc: boolean): string {
  const parts = utc
    ? [
        date.getUTCFullYear(),
        date.getUTCMonth() + 1,
        date.getUTCDate(),
        date.getUTCHours(),
        date.getUTCMinutes(),
        date.getUTCSeconds(),
      ]
    : [
        date.getFullYear(),
        date.getMonth() + 1,
        date.getDate(),
        date.getHours(),
        date.getMinutes(),
        date.getSeconds(),
      ];
  const [year, month, day, hours, minutes, seconds] = parts.map(pad);
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}${utc ? " UTC" : ""}`;
}

/**
 * Runs libmediainfo over `source` through its buffer API and returns its JSON report as
 * parsed JSON. Reads are made where libmediainfo asks for them, so only the parts of the
 * file it needs are read.
 */
export async function analyse(source: RangeSource, options: AnalyseOptions = {}): Promise<unknown> {
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const debug = options.onDebug ?? (() => {});
  const handle = mediainfo_new();
  if (handle === null) {
    throw new Error("libmediainfo could not create a handle");
  }
  try {
    if (source.name !== undefined) {
      mediainfo_option(handle, Buffer.from(`File_FileName\0`), Buffer.from(`${source.name}\0`));
    }
    mediainfo_open_buffer_init(handle, source.size, 0);
    let offset = 0;
    let lastStatus = -1;
    while (offset < source.size) {
      const end = Math.min(offset + chunkSize, source.size);
      const chunk = await source.readRange(offset, end);
      if (chunk.byteLength === 0) {
        debug(`read at ${offset} returned no bytes, stopping`);
        break;
      }
      debug(`read ${chunk.byteLength} bytes at ${offset}`);
      const status = Number(mediainfo_open_buffer_continue(handle, chunk, chunk.byteLength));
      if (status !== lastStatus) {
        debug(`status 0x${status.toString(16)}`);
        lastStatus = status;
      }
      if (status & STATUS_FINISHED) {
        break;
      }
      const goTo = mediainfo_open_buffer_continue_goto_get(handle) as bigint;
      if (goTo === NO_SEEK) {
        offset += chunk.byteLength;
      } else {
        offset = Number(goTo);
        debug(`seek to ${offset}`);
        mediainfo_open_buffer_init(handle, source.size, offset);
      }
    }
    mediainfo_open_buffer_finalize(handle);
    const report = mediainfo_inform(handle);
    if (report === null) {
      throw new Error("libmediainfo returned no report");
    }
    const json = JSON.parse(new CString(report as Pointer).toString());
    addModifiedDate(json, source.lastModified);
    return json;
  } finally {
    mediainfo_delete(handle);
  }
}

/** Adds the file-system dates the MediaInfo CLI reports, which the buffer API can't see. */
function addModifiedDate(
  json: { media?: { track?: Record<string, unknown>[] } },
  lastModified?: Date,
): void {
  const general = json.media?.track?.find((track) => track["@type"] === "General");
  if (general === undefined || lastModified === undefined) {
    return;
  }
  general.File_Modified_Date = formatMediaInfoDate(lastModified, true);
  general.File_Modified_Date_Local = formatMediaInfoDate(lastModified, false);
}
