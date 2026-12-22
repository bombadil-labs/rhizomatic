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
