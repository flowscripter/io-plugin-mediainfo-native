import { createCLIPlugin, type CommandFactory } from "@flowscripter/dynamic-cli-framework-api";
import mediainfoCommand from "./command/MediainfoCommand.ts";

const commandFactory: CommandFactory = {
  getCommands: () => [mediainfoCommand],
};

export default createCLIPlugin({ commandFactory });
