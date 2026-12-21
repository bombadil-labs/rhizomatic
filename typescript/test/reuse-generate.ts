// The child of ./reuse-export.test.ts (docs/alg2/4-25-reuse-evidence.md, evidence 1). Run with
// ./reuse-guard.ts preloaded, so none of the six files of files §7 can be read at module load or
// later. It produces the six successes from ./reuse-fixture.ts, closes their routes, exports each
// with a granting policy and prints the files, positions, transcripts and counters as one JSON line.
// The parent compares them with the committed files and the expectations.

import { CASES, exportWith, succeed } from "./reuse-fixture.ts";
import { hex } from "./hand.ts";

const out: Record<string, unknown> = {};
for (const x of CASES) {
  const { record } = succeed(x);
  const { r, asked, meter } = exportWith(record);
  if (!r.ok) throw new Error(`${x} was unavailable`);
  out[x] = { file: hex(r.bytes), digest: hex(r.digest), positions: r.positions, asked, meter: meter.toJSON() };
}
out.blocked = (globalThis as { blockedReads?: string[] }).blockedReads;
process.stdout.write(`${JSON.stringify(out)}\n`);
