// The child of ./at-handoff.test.ts (docs/alg2/4-26-at-handoff.md, exchange steps 1–4 and evidence
// 1, 2 and 4). Run with ./export-guard.ts preloaded, so withdrawal.cbor cannot be read at module load
// or later. It generates One at Withdraw from the 4.24 fixture with every disclosure granted, closes
// that run, publishes from a copy of the file alone, delivers the 56 records of at-records §8 and has
// the reader recover each prefix from its own choices. checkOne and forkCheck then get fresh copies of
// the recovered bytes and T's own inputs. One JSON line goes to stdout; the parent compares it with
// the expectations and, only then, with the committed file.

import { exportAll, succeed } from "./export-fixture.ts";
import { concat, digestOf, EXPECTED, hexOf, KEYS, PLAN, unhexOf, X, Y } from "./at-handoff-fixture.ts";
import { checkRecovered, checkSummary, forkRecovered, forkSummary, publish, receive, streamOf, withFresh, type Received } from "./at-handoff-trial.ts";

const sized = (b: Uint8Array): [number, string] => [b.length, digestOf(b)];

// Step 1: One from a genuine success whose routes are closed, every member disclosed.
const exported = exportAll(succeed("withdraw").record);
if (!exported.r.ok) throw new Error("the export was unavailable");
const one = new Uint8Array(exported.r.bytes);
const published = publish(new Uint8Array(one));
if (!published.x.ok || !published.y.ok) throw new Error("a publication was refused");

// Step 2: only the record deliveries travel.
const stream = streamOf(published, PLAN, one);

const recoveryOf = (r: Received) => {
  const x = r.recovery!;
  return {
    ok: r.ok, reason: r.reason, closed: r.closed, complete: x.complete,
    missing: x.missing, unresolved: x.unresolved,
    selected: x.selected.map((s) => ({ key: s.key, arrivals: s.arrivals, dids: s.dids, kind: s.kind, octets: s.bytes.length })),
    file: x.file === null ? null : { hex: hexOf(x.file.bytes), digest: hexOf(x.file.digest), exact: x.file.exact, order: x.file.order },
    subset: x.subset === null ? null : { hex: hexOf(x.subset.bytes), digest: hexOf(x.subset.digest), order: x.subset.order },
    work: { ...r.work, meters: r.work.meters.length, file: r.work.file?.toJSON() ?? null },
    attempts: r.attempts,
  };
};

const out: Record<string, unknown> = {
  sender: {
    x: published.x.records.map((r) => ({ position: r.position, key: r.key, cid: r.cid, record: hexOf(r.record), json: hexOf(r.json), carriage: r.carriage })),
    y: published.y.records.map((r) => ({ position: r.position, key: r.key, cid: r.cid, carriage: r.carriage })),
    yFile: sized(published.yFile),
    work: { x: { ...published.work.x, meters: published.work.x.meters.length }, y: { ...published.work.y, meters: published.work.y.meters.length } },
  },
  delivered: sized(concat(stream.map((d) => d.record))),
  representations: stream.map((d) => d.representation),
  prefixes: {} as Record<number, unknown>,
};
const expected = unhexOf(EXPECTED.digest);
const choice = { keys: KEYS, permitted: [X, Y], expected };
for (const n of [53, 54, 55, 56]) {
  const r = receive(stream.slice(0, n), { ...choice, subset: n <= 54 });
  const entry: Record<string, unknown> = { recovery: recoveryOf(r) };
  // Step 4 on a fresh copy of the recovered bytes, the deliveries already closed.
  const bytes = r.recovery!.file !== null && r.recovery!.file.exact ? r.recovery!.file.bytes : r.recovery!.subset?.bytes ?? null;
  if (bytes !== null) {
    entry.check = checkSummary(checkRecovered(bytes, withFresh()));
    entry.fork = forkSummary(forkRecovered(bytes));
  }
  (out.prefixes as Record<number, unknown>)[n] = entry;
}
// X alone as the permitted location.
for (const n of [55, 56]) {
  const r = receive(stream.slice(0, n), { ...choice, permitted: [X] });
  const entry: Record<string, unknown> = { recovery: recoveryOf(r) };
  if (r.recovery!.file?.exact === true) entry.check = checkSummary(checkRecovered(r.recovery!.file.bytes));
  out[`xOnly${n}`] = entry;
}
out.blocked = (globalThis as { blockedReads?: string[] }).blockedReads;
process.stdout.write(`${JSON.stringify(out)}\n`);
