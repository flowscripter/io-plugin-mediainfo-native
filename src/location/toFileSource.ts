import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { RangeSource } from "../lib.ts";

const URL_SCHEME = /^([a-zA-Z][a-zA-Z0-9+.-]+):/;

/**
 * Resolves a `--location` value to a local path: a `file:` URL or a plain path. Other
 * schemes, such as `s3:`, are rejected; a Windows drive letter is a path, not a scheme.
 */
export function toFilePath(location: string): string {
  const scheme = URL_SCHEME.exec(location)?.[1];
  if (scheme === undefined || /^[a-zA-Z]$/.test(scheme)) {
    return location;
  }
  if (scheme.toLowerCase() !== "file") {
    throw new Error(`Unsupported location "${location}": only file locations are supported`);
  }
  return fileURLToPath(location);
}

/** Opens a local file location as a {@link RangeSource}, failing clearly if it can't be read. */
export async function toFileSource(location: string): Promise<RangeSource> {
  const filePath = toFilePath(location);
  let stats;
  try {
    stats = await stat(filePath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const reason = code === "ENOENT" ? "no such file" : (code ?? String(error));
    throw new Error(`Cannot read location "${location}": ${reason}`, { cause: error });
  }
  if (!stats.isFile()) {
    throw new Error(`Cannot read location "${location}": not a file`);
  }
  const file = Bun.file(filePath);
  return {
    size: stats.size,
    name: filePath,
    lastModified: stats.mtime,
    readRange: async (start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer()),
  };
}
