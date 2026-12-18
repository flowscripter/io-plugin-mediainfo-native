import { toFileSource } from "../../src/location/toFileSource.ts";
import { analyse } from "../../src/lib.ts";

console.log(JSON.stringify(await analyse(await toFileSource(process.argv[2]!))));
