// The PDS process of one run: @atproto/pds 0.7.1, unmodified, started from its own config
// functions. Run only by inner.ts, inside the isolated namespace, with an empty environment.
//
// argv: <settings.json> <run directory>. The settings file is private to the run (mode 0600) and
// holds the fresh secrets. It is read once and never printed. The run directory appears in argv
// only so that the outer process can find any process left behind.

import { checkIsolation } from "./isolation.ts";
import { readFileSync } from "node:fs";
import { envToCfg, envToSecrets, PDS, type ServerEnvironment } from "@atproto/pds";

// Also refuse direct invocation before reading any account settings.
if (!(await checkIsolation()).ok) process.exit(3);

const [settingsPath] = process.argv.slice(2);
if (settingsPath === undefined) throw new Error("usage: service.ts <settings.json> <run directory>");
const settings = JSON.parse(readFileSync(settingsPath, "utf8")) as ServerEnvironment;

const pds = await PDS.create(envToCfg(settings), envToSecrets(settings));
await pds.start();
process.stdout.write("listening\n");

let stopping = false;
const stop = (): void => {
  if (stopping) return;
  stopping = true;
  pds
    .destroy()
    .catch(() => undefined)
    .finally(() => process.exit(0));
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
