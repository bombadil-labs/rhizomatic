// The child of ./fork-loose-files.test.ts (docs/alg2/4-27-loose.md, evidence 1). It runs with
// ./reuse-guard.ts preloaded and REUSE_BLOCKED naming the four files of files §8, so none of them can
// be read at module load or later. It runs Connect, closes its routes and exports it; builds the two
// additional files from the stipulated holdings and test proofs; hands copies to the recipient; and
// exports Loose from the recipient's own new success. The parent compares.

import { choices, connectRun, deliver, extraFile } from "./fork-loose-fixture.ts";
import { forkOffline } from "./fork-loose-recipient.ts";
import { hex } from "./hand.ts";
import { exportWith } from "./reuse-fixture.ts";

const told = (x: ReturnType<typeof exportWith>) => {
  if (!x.r.ok) throw new Error("unavailable");
  return { file: hex(x.r.bytes), digest: hex(x.r.digest), positions: x.r.positions, asked: x.asked, meter: x.meter.toJSON() };
};
const sender = exportWith(connectRun().record);
if (!sender.r.ok) throw new Error("unavailable");
const [e, s] = [extraFile("E"), extraFile("S")];
const fork = forkOffline(deliver(sender.r.bytes, [["from-E", e], ["from-S", s]]), choices());
if (fork.record === null) throw new Error(`Loose: ${fork.stage} ${fork.reason}`);
process.stdout.write(`${JSON.stringify({
  connect: told(sender), loose: told(exportWith(fork.record)), E: hex(e), S: hex(s), blocked: (globalThis as { blockedReads?: string[] }).blockedReads,
})}\n`);
