import { launchSingleCommandCLI } from "@flowscripter/dynamic-cli-framework";
import mediainfoCommand from "../../src/command/MediainfoCommand.ts";

await launchSingleCommandCLI(mediainfoCommand, "mediainfo test CLI", "mediainfo");
