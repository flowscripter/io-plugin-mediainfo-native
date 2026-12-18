import { describe, expect, test } from "bun:test";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { toFilePath, toFileSource } from "../../src/location/toFileSource.ts";
import { MEDIA_DIR } from "../media.ts";

const sample = path.join(MEDIA_DIR, "sample.mp4");

describe("toFilePath", () => {
  test("keeps a plain path", () => {
    expect(toFilePath("media/a.mp4")).toBe("media/a.mp4");
    expect(toFilePath("/data/a.mp4")).toBe("/data/a.mp4");
  });

  test("keeps a Windows drive path", () => {
    expect(toFilePath("C:\\media\\a.mp4")).toBe("C:\\media\\a.mp4");
  });

  test("converts a file: URL", () => {
    expect(toFilePath(pathToFileURL(sample).href)).toBe(sample);
  });

  test("rejects other schemes", () => {
    expect(() => toFilePath("s3://bucket/a.mp4")).toThrow(
      'Unsupported location "s3://bucket/a.mp4": only file locations are supported',
    );
  });
});

describe("toFileSource", () => {
  test("reads ranges of the file and reports its size, path and modification time", async () => {
    const source = await toFileSource(sample);
    const bytes = new Uint8Array(await Bun.file(sample).arrayBuffer());

    expect(source.size).toBe(bytes.byteLength);
    expect(source.name).toBe(sample);
    expect(source.lastModified).toEqual((await Bun.file(sample).stat()).mtime);
    expect(await source.readRange(4, 12)).toEqual(bytes.slice(4, 12));
  });

  test("fails clearly for a missing file", async () => {
    const missing = path.join(MEDIA_DIR, "missing.mp4");

    expect(toFileSource(missing)).rejects.toThrow(
      `Cannot read location "${missing}": no such file`,
    );
  });

  test("fails clearly for a directory", async () => {
    expect(toFileSource(os.tmpdir())).rejects.toThrow(
      `Cannot read location "${os.tmpdir()}": not a file`,
    );
  });
});
