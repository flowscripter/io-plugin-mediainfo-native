import { describe, expect, test } from "bun:test";
import path from "node:path";
import {
  DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT,
  PRINTER_SERVICE_ID,
  type CommandFactory,
  type Context,
  type SubCommand,
} from "@flowscripter/dynamic-cli-framework-api";
import plugin from "../index.ts";
import mediainfoCommand from "../src/command/MediainfoCommand.ts";
import { MEDIA_DIR } from "./media.ts";

function fakeContext() {
  const printed: string[] = [];
  const debugged: string[] = [];
  const printerService = {
    print: async (message: string) => {
      printed.push(message);
    },
    debug: async (message: string) => {
      debugged.push(message);
    },
  };
  const context = {
    getServiceById: (id: string) => (id === PRINTER_SERVICE_ID ? printerService : undefined),
  } as unknown as Context;
  return { context, printed, debugged };
}

async function runCli(...args: string[]) {
  const proc = Bun.spawn(
    [process.execPath, path.join(import.meta.dir, "fixtures", "cli.ts"), ...args],
    {
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, stderr, exitCode };
}

describe("plugin", () => {
  test("provides the mediainfo command through a command factory", async () => {
    expect(plugin.extensionDescriptors).toHaveLength(1);
    const [descriptor] = plugin.extensionDescriptors;
    expect(descriptor!.extensionPoint).toBe(DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT);

    const factory = (await descriptor!.factory.create()) as CommandFactory;
    const commands = factory.getCommands() as SubCommand[];

    expect(commands.map((command) => command.name)).toEqual(["mediainfo"]);
    expect(commands[0]!.options.map((option) => option.name)).toEqual(["location"]);
  });
});

describe("mediainfo command", () => {
  test("pretty-prints the report and sends diagnostics to debug", async () => {
    const { context, printed, debugged } = fakeContext();
    const location = path.join(MEDIA_DIR, "sample.mp4");

    await mediainfoCommand.execute(context, { location });

    expect(printed).toHaveLength(1);
    const report = JSON.parse(printed[0]!);
    expect(printed[0]).toBe(`${JSON.stringify(report, null, 2)}\n`);
    expect(report.media["@ref"]).toBe(location);
    expect(debugged[0]).toBe("libmediainfo: read 9709 bytes at 0\n");
    expect(debugged).toContain("libmediainfo: status 0xf\n");
  });

  test("rejects an unreadable location", async () => {
    const { context, printed } = fakeContext();
    const location = path.join(MEDIA_DIR, "missing.mp4");

    expect(mediainfoCommand.execute(context, { location })).rejects.toThrow(
      `Cannot read location "${location}": no such file`,
    );
    expect(printed).toEqual([]);
  });

  test("prints the report from a CLI", async () => {
    const result = await runCli("--location", path.join(MEDIA_DIR, "sample.mkv"));

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).media.track[0].Format).toBe("Matroska");
  });

  test("exits non-zero with a clear error for a missing location", async () => {
    const location = path.join(MEDIA_DIR, "missing.mkv");
    const result = await runCli("--location", location);

    expect(result.exitCode).not.toBe(0);
    expect(result.stdout + result.stderr).toContain(
      `Cannot read location "${location}": no such file`,
    );
  });
});
