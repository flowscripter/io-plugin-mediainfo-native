import path from "node:path";
import { formatMediaInfoDate, type RangeSource } from "../src/lib.ts";

export const MEDIA_DIR = path.join(import.meta.dir, "fixtures", "media");
export const SAMPLES = ["sample.mp4", "sample.mkv"];

/** A fixed date reported as the samples' modification time. */
export const MODIFIED = new Date(Date.UTC(2026, 0, 2, 3, 4, 5));

/** A sample as a RangeSource named like the CLI run that produced `<sample>.json`, counting reads. */
export function sampleSource(sample: string): RangeSource & { reads: [number, number][] } {
  const file = Bun.file(path.join(MEDIA_DIR, sample));
  const reads: [number, number][] = [];
  return {
    size: file.size,
    name: sample,
    lastModified: MODIFIED,
    reads,
    readRange: async (start, end) => {
      reads.push([start, end]);
      return new Uint8Array(await file.slice(start, end).arrayBuffer());
    },
  };
}

/** `mediainfo --Output=JSON <sample>` from the libmediainfo version this crate vendors, dated {@link MODIFIED}. */
export async function expectedReport(sample: string): Promise<unknown> {
  const report = await Bun.file(path.join(MEDIA_DIR, `${sample}.json`)).json();
  const general = report.media.track[0];
  general.File_Modified_Date = formatMediaInfoDate(MODIFIED, true);
  general.File_Modified_Date_Local = formatMediaInfoDate(MODIFIED, false);
  return report;
}
