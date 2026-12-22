// Slice 4.30 (docs/alg2/4-30-inventory.md), evidence 4: what a complete read costs after a successful
// probe, for the changed Census of vectors/alg2/replay.md §58 on L,R. Every figure is added up here from
// fixture lengths before a run.
//
// Derivation, for the Rust export. Joint octets and candidates cover what the caller delivers in one
// sequence (04 §4). A q is charged once, at its first use. Each store adds an observation of 237, a
// receipt of 198 and two proofs of 167. Those four items are candidates too.
//   probe step          2 × (48 + 237 + 198 + 334) = 1,634 octets and 2 × 4 = 8 candidates.
//   + L's response 385                               2,019
//   + L's three bodies  136, 90, 114                 2,155  2,245  2,359   candidates 11
//   + R's response 298                               2,657
//   + R's two bodies    115, 115                     2,772  2,887          candidates 13
// A response's octets are charged before its copy, then its whole candidate count before the first entry
// is read, then each body's octets before that body is copied. So:
//   octets 2,656        stops on R's response: 2,359 and 11, three bodies.
//   candidates 12       stops on R's count of 2 after its response: 2,657 and 11, three bodies.
//   octets 2,886        stops on R's last body: 2,772 and 13, four bodies. The entry was read, not copied.
// Decoding starts after every response of the step was copied, so a stopped step decodes none. Logical q
// octets count every use: 2 for the probe and 2 for the read, 4 × 48 = 192. The listed check has its own
// totals: the same 1,634 and 8, never added to the repetition's.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DEMAND_LIMITS as LIMITS, DemandsWork } from "../src/demands.ts";
import { runSequence } from "../src/internal/decisions.ts";
import type { SequenceLimits, SequenceStep } from "../src/internal/sequence.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { VerifyWork } from "../src/reproduce.ts";
import { allBodies, allResp, askHex, censusInputs, censusRun, evaluationOf, basisOf, invocationHex, sha, storesAt, unavailableAt, unhex } from "./census-fixture.ts";
import { changed, COST, HOLD, newCensus, NEW_ALL, offline, OLD_ALL, PROBE_COST, Q_ALL, type Call } from "./inventory-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { answersOf } from "./reproduce-fixture.ts";
import { refusal } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { column, stipulated, type Store } from "./rows-fixture.ts";

const COMPS = ["L", "R"] as const;
const vary = changed("all");
const UNLIMITED = 16_777_216;
type Lower = { readonly octets?: number; readonly candidates?: number };
const lowered = (o: Lower): SequenceLimits => ({ joint: { ...LIMITS, ...o }, useOctets: UNLIMITED });

/** An answer whose candidate entries record each read. The array stays the caller's until the entry is read. */
type Reads = string[];
function guarded(name: string, bodies: readonly Uint8Array[], reads: Reads): Uint8Array[] {
  const out: Uint8Array[] = [];
  bodies.forEach((b, i) => Object.defineProperty(out, i, { enumerable: true, configurable: true, get: () => (reads.push(`${name}${i}`), b) }));
  assert.equal(out.length, bodies.length);
  return out;
}
// Joint totals omit a charge that did not fit. Check the independent copy meter from
// R's answer callback until the stop, before any decoding. Only R can copy here.
// At the three stops that permits 0, 298, or 298 + 115 octets respectively.
function watchCopies(meter: DemandsWork) {
  let beforeR: number | undefined;
  return {
    begin() { beforeR = meter.work.copied; },
    check(charged: number) {
      assert.ok(beforeR !== undefined, "R supplied its answer");
      assert.equal(meter.work.copied - beforeR, charged - AFTER_L, "only the fitting bytes of R were copied");
    },
  };
}
const guardAnswers = (stores: Record<string, Store>, reads: Reads, beginR?: () => void) => {
  for (const c of COMPS) {
    stores[c]!.answers.set(Q_ALL[c], () => {
      if (c === "R") beginR?.();
      return { response: unhex(allResp(HOLD[c])), candidates: guarded(c, allBodies(HOLD[c]), reads) };
    });
  }
};
interface Row { readonly lower: Lower; readonly octets: number; readonly candidates: number; readonly bodies: number; readonly decoded: number; readonly reads: Reads }
const [L, R] = [COST.L, COST.R];
const PROBED = PROBE_COST[0];
const AFTER_L = PROBED + L.response + L.bodies[0]! + L.bodies[1]! + L.bodies[2]!;
const WITH_R = AFTER_L + R.response;
const TOTAL = WITH_R + R.bodies[0]! + R.bodies[1]!;
const L_READS = ["L0", "L1", "L2"];
const STOPS: Record<string, Row> = {
  "octet limit 2656, before R's response is copied": { lower: { octets: 2656 }, octets: AFTER_L, candidates: 11, bodies: 3, decoded: 0, reads: L_READS },
  "candidate limit 12, before R's first candidate is read": { lower: { candidates: 12 }, octets: WITH_R, candidates: 11, bodies: 3, decoded: 0, reads: L_READS },
  "octet limit 2886, before R's last body is copied": {
    lower: { octets: 2886 }, octets: TOTAL - R.bodies[1]!, candidates: 13, bodies: 4, decoded: 0, reads: [...L_READS, "R0", "R1"],
  },
};
const FIT: Row = { lower: { octets: 2887, candidates: 13 }, octets: TOTAL, candidates: 13, bodies: 5, decoded: 2, reads: [...L_READS, "R0", "R1"] };
const workOf = (m: DemandsWork) => [m.octets, m.candidates, m.response.candidates, m.response.responseDecodes];
const rowOf = (r: Row) => [r.octets, r.candidates, r.bodies, r.decoded];

describe("§58: the costs on paper", () => {
  test("the published table from fixture lengths; the change costs nothing", () => {
    assert.deepEqual([L.q, L.observation, L.receipt, L.proofs, L.response, L.letters, L.bodies], [48, 237, 198, [167, 167], 385, ["a", "f", "h"], [136, 90, 114]]);
    assert.deepEqual([R.q, R.observation, R.receipt, R.proofs, R.response, R.letters, R.bodies], [48, 237, 198, [167, 167], 298, ["g", "j"], [115, 115]]);
    assert.deepEqual(PROBE_COST, [1634, 8]);
    assert.deepEqual([...Object.values(STOPS), FIT].map(rowOf), [[2359, 11, 3, 0], [2657, 11, 3, 0], [2772, 13, 4, 0], [2887, 13, 5, 2]]);
    assert.deepEqual([OLD_ALL.o.length, OLD_ALL.z.length], [NEW_ALL.o.length, NEW_ALL.z.length]);
  });
});

/** The program's probe then strict steps on the lowered sequence runner, with fresh stores, totals and limits. */
function sequence(steps: readonly ("probe" | "strict")[], lower: Lower) {
  const reads: Reads = [];
  const log: Call[] = [];
  const meter = new DemandsWork();
  const copies = watchCopies(meter);
  const stores = storesAt("04", unavailableAt("04"), (s) => (vary(s), guardAnswers(s, reads, copies.begin)));
  const columns = COMPS.map((c) => column(c, HOLD[c], stores[c], log, { on: false }));
  const keys = valueOf(askHex(true));
  const plan: SequenceStep[] = steps.map((mode) => ({ mode, access: "batch", index: "all", keys, slot: [0, 1] }));
  let stopped = false;
  let outcome: string | null = null;
  try {
    outcome = runSequence(null, columns, plan, meter, null, lowered(lower)).outcome as string;
  } catch (error) {
    assert.ok(error instanceof ExecutionLimit, String(error));
    stopped = true;
  }
  return { meter, reads, log, stopped, outcome, copies };
}
const PINS_AND_LOOKUPS = [
  ...COMPS.map((c) => ({ route: c, kind: "pins", arg: Q_ALL[c] })),
  ...COMPS.flatMap((c) => (c === "R" ? [NEW_ALL.o, NEW_ALL.z] : lookupsAtL()).map((b) => ({ route: c, kind: "lookup", arg: sha(b) }))),
];
const ANSWERS = COMPS.map((c) => ({ route: c, kind: "answer", arg: Q_ALL[c] }));

describe("§58: Census's two steps on the lowered sequence runner", () => {
  test("the probe alone fits exactly at 1634 octets and 8 candidates, without an answer; one less of either stops", () => {
    const p = sequence(["probe"], { octets: 1634, candidates: 8 });
    assert.deepEqual([p.stopped, p.outcome, ...workOf(p.meter)], [false, "passed", 1634, 8, 0, 0]);
    assert.deepEqual([p.log, p.reads, p.meter.sequence.useOctets], [PINS_AND_LOOKUPS, [], 96]);
    assert.deepEqual([p.meter.sequence.pins, p.meter.lookups, p.meter.sequence.answers], [2, 4, 0]);
    for (const lower of [{ octets: 1633 }, { candidates: 7 }]) assert.equal(sequence(["probe"], lower).stopped, true, JSON.stringify(lower));
  });
  for (const [what, row] of Object.entries(STOPS)) {
    test(`${what}: ExecutionLimit with exactly the published partial work`, () => {
      const p = sequence(["probe", "strict"], row.lower);
      assert.equal(p.stopped, true);
      assert.deepEqual(workOf(p.meter), rowOf(row));
      p.copies.check(row.octets);
      assert.deepEqual([p.log, p.reads], [[...PINS_AND_LOOKUPS, ...ANSWERS], row.reads]);
      assert.deepEqual([p.meter.sequence.pins, p.meter.lookups, p.meter.sequence.answers], [2, 4, 2]);
    });
  }
  test("both steps fit exactly at 2887 and 13: five bodies, two responses decoded, each entry read once", () => {
    const p = sequence(["probe", "strict"], FIT.lower);
    assert.deepEqual([p.stopped, p.outcome, ...workOf(p.meter)], [false, "passed", ...rowOf(FIT)]);
    assert.deepEqual([p.log, p.reads, p.meter.sequence.useOctets], [[...PINS_AND_LOOKUPS, ...ANSWERS], FIT.reads, 192]);
  });
});
function lookupsAtL() {
  const ev = stipulated(Q_ALL.L, allResp(HOLD.L));
  return [ev.o, ev.z];
}

describe("§58: the same costs for the program", () => {
  test("ordinary execution at the public limits: 2887 octets, 13 candidates, 192 logical q octets, the same callbacks", () => {
    const reads: Reads = [];
    const p = censusRun({ vary: (s) => (vary(s), guardAnswers(s, reads)) });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const d = p.meter.produce.root.program.demands;
    assert.deepEqual(workOf(d), rowOf(FIT));
    assert.deepEqual([d.sequence.useOctets, d.sequence.uses, d.sequence.pins, d.lookups, d.sequence.answers, d.inventories], [192, 4, 2, 4, 2, 2]);
    assert.deepEqual([p.log, reads], [[...PINS_AND_LOOKUPS, ...ANSWERS], FIT.reads]);
  });

  const m = newCensus();
  const invocation = invocationHex();
  const claim = claimOf(evaluationOf(invocation, "04", m.S, m.table), basisOf(m), invocation);
  /** Offline repetition alone runs under these limits. The listed check keeps its own. */
  function repeat(lower: Lower) {
    const reads: Reads = [];
    const answered: number[] = [];
    const meter = new VerifyWork();
    const copies = watchCopies(meter.retain.produce.root.program.demands);
    const held = (p: number) => {
      answered.push(p);
      const c = COMPS[p]!;
      if (c === "R") copies.begin();
      return { response: unhex(allResp(HOLD[c])), candidates: guarded(c, allBodies(HOLD[c]), reads) };
    };
    const go = () => offline(claim, { ...censusInputs(), level: "replay" }, { vary, meter, held, limits: { sequence: lowered(lower) } });
    return { meter, reads, answered, go, copies };
  }
  const separate = (meter: VerifyWork) => {
    const listed = meter.listed.demands;
    assert.deepEqual([listed.octets, listed.candidates, listed.response.candidates, listed.inventories], [1634, 8, 0, 2], "the listed check's own totals");
    const d = meter.retain.produce.root.program.demands;
    assert.deepEqual([meter.pins, d.lookups, meter.answers, meter.listings, meter.executions], [2, 4, 2, 1, 1]);
    return d;
  };
  for (const [what, row] of Object.entries(STOPS)) {
    test(`offline repetition, ${what}: ExecutionLimit with the same partial work, apart from the listed check`, () => {
      const p = repeat(row.lower);
      assert.throws(p.go, ExecutionLimit);
      assert.deepEqual(workOf(separate(p.meter)), rowOf(row));
      p.copies.check(row.octets);
      assert.deepEqual([p.answered, p.reads, p.meter.verified], [[0, 1], row.reads, 0]);
    });
  }
  test("offline repetition fits exactly at 2887 and 13 and verifies", () => {
    const p = repeat(FIT.lower);
    const v = p.go();
    assert.deepEqual([v.r.ok, answersOf(v.log)], [true, [0, 1]]);
    const d = separate(p.meter);
    assert.deepEqual([...workOf(d), d.sequence.useOctets], [...rowOf(FIT), 192]);
    assert.deepEqual(p.reads, FIT.reads);
  });
});
