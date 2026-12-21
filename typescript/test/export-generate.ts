// The child of ./export.test.ts (docs/alg2/4-24-export-replay.md, evidence 1). Run with
// ./export-guard.ts preloaded, so neither withdrawal.cbor, filter.cbor nor read.cbor can be read at
// module load or later. It produces the three successes of files §6 from ./export-fixture.ts, closes
// their routes, exports each with a granting policy and prints the files, positions, transcripts and
// counters as one JSON line. The parent compares them with the committed files and the expectations.

import { EXAMPLES, exportAll, succeed } from "./export-fixture.ts";
import { hex } from "./hand.ts";

const out: Record<string, unknown> = {};
for (const x of EXAMPLES) {
  const { record } = succeed(x);
  const { r, asked, meter } = exportAll(record);
  if (!r.ok) throw new Error(`${x} was unavailable`);
  out[x] = { file: hex(r.bytes), digest: hex(r.digest), positions: r.positions, asked, meter: meter.toJSON() };
}
out.blocked = (globalThis as { blockedReads?: string[] }).blockedReads;
process.stdout.write(`${JSON.stringify(out)}\n`);
