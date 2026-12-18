import { describe, expect, test } from "bun:test";
import path from "node:path";
import { analyse, formatMediaInfoDate } from "../src/lib.ts";
import { expectedReport, MEDIA_DIR, SAMPLES, sampleSource } from "./media.ts";

const cli = Bun.which("mediainfo");
const cliVersion = cli ? (await Bun.$`${cli} --Version`.nothrow().text()).trim() : "";
const vendoredVersion = (await Bun.file(path.join(MEDIA_DIR, "sample.mp4.json")).json())
  .creatingLibrary.version as string;

describe("analyse", () => {
  for (const sample of SAMPLES) {
    test(`reports ${sample} as the mediainfo CLI does`, async () => {
      expect(await analyse(sampleSource(sample))).toEqual(await expectedReport(sample));
    });
  }

  test("reads where libmediainfo asks, seeking back for an mp4 with its index at the end", async () => {
    const source = sampleSource("sample.mp4");
    const messages: string[] = [];

    await analyse(source, { chunkSize: 4096, onDebug: (message) => messages.push(message) });

    expect(source.reads[0]).toEqual([0, 4096]);
    expect(messages).toContain("seek to 44");
    expect(messages.some((message) => message.startsWith("status 0x"))).toBe(true);
    expect(source.reads.length).toBeLessThan(Math.ceil(source.size / 4096) * 2);
  });

  test("stops when a read returns no bytes", async () => {
    const messages: string[] = [];
    const report = await analyse(
      { size: 1000, readRange: async () => new Uint8Array(0) },
      { onDebug: (message) => messages.push(message) },
    );

    expect(messages).toEqual(["read at 0 returned no bytes, stopping"]);
    expect(report).toHaveProperty("creatingLibrary.name", "MediaInfoLib");
  });

  test("reports an unrecognised file with only its size", async () => {
    const report = (await analyse({
      size: 16,
      readRange: async (start, end) => new Uint8Array(end - start).fill(7),
    })) as { media: { track: Record<string, string>[] } };

    expect(report.media.track).toEqual([{ "@type": "General", FileSize: "16", StreamSize: "16" }]);
  });

  test.if(cliVersion.endsWith(`v${vendoredVersion}`))(
    "matches the installed mediainfo CLI of the same version",
    async () => {
      const file = path.join(MEDIA_DIR, "sample.mkv");
      const expected = JSON.parse(await Bun.$`${cli!} --Output=JSON ${file}`.text());
      const stats = await Bun.file(file).stat();
      const source = { ...sampleSource("sample.mkv"), name: file, lastModified: stats.mtime };

      expect(await analyse(source)).toEqual(expected);
    },
  );

  test("needs no mediainfo binary on PATH", async () => {
    const file = path.join(MEDIA_DIR, "sample.mp4");
    const proc = Bun.spawn(
      [process.execPath, path.join(import.meta.dir, "fixtures", "analyse.ts"), file],
      {
        env: { ...process.env, PATH: "" },
        stdout: "pipe",
        stderr: "inherit",
      },
    );
    const report = JSON.parse(await new Response(proc.stdout).text());

    expect(await proc.exited).toBe(0);
    expect(report.media["@ref"]).toBe(file);
    expect(report.media.track[0].Format).toBe("MPEG-4");
  });
});

describe("formatMediaInfoDate", () => {
  test("formats UTC with a suffix and local time without", () => {
    const date = new Date(Date.UTC(2026, 11, 3, 4, 5, 6));
    const local = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:05:06`;

    expect(formatMediaInfoDate(date, true)).toBe("2026-12-03 04:05:06 UTC");
    expect(formatMediaInfoDate(date, false)).toBe(local);
  });
});
