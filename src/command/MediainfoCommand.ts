import {
  PRINTER_SERVICE_ID,
  ValueTypeName,
  type Context,
  type PrinterService,
  type SubCommand,
  type Values,
} from "@flowscripter/dynamic-cli-framework-api";
import { analyse } from "../lib.ts";
import { toFileSource } from "../location/toFileSource.ts";

/**
 * `mediainfo --location <location>`: prints libmediainfo's JSON report for the file at the
 * location. At debug level it also prints each read, seek and status change.
 */
const mediainfoCommand: SubCommand = {
  name: "mediainfo",
  description: "Print MediaInfo's JSON report for a file, using a built-in libmediainfo",
  options: [
    {
      name: "location",
      description: "Location of the file: a path or a file: URL",
      type: ValueTypeName.STRING,
    },
  ],
  positionals: [],
  async execute(context: Context, argumentValues: Values): Promise<void> {
    const printerService = context.getServiceById(PRINTER_SERVICE_ID) as PrinterService;
    const source = await toFileSource(argumentValues.location as string);
    const debugLines: Promise<void>[] = [];
    const report = await analyse(source, {
      onDebug: (message) => {
        debugLines.push(printerService.debug(`libmediainfo: ${message}\n`));
      },
    });
    await Promise.all(debugLines);
    await printerService.print(`${JSON.stringify(report, null, 2)}\n`);
  },
};

export default mediainfoCommand;
