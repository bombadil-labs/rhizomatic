import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DEMAND_LIMITS as LIMITS } from "../src/demands.ts";
import { runSequence } from "../src/internal/decisions.ts";
import type { SequenceLimits, SequenceStep } from "../src/internal/sequence.ts";
import { ExecutionLimit } from "../src/restricted.ts";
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
const guardAnswers = (stores: Record<string, Store>, reads: Reads) => {
  for (const c of COMPS) {
    stores[c]!.answers.set(Q_ALL[c], () => ({ response: unhex(allResp(HOLD[c])), candidates: guarded(c, allBodies(HOLD[c]), reads) }));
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
  const stores = storesAt("04", unavailableAt("04"), (s) => (vary(s), guardAnswers(s, reads)));
  const columns = COMPS.map((c) => column(c, HOLD[c], stores[c], log, { on: false }));
  const keys = valueOf(askHex(true));
  const plan: SequenceStep[] = steps.map((mode) => ({ mode, access: "batch", index: "all", keys, slot: [0, 1] }));
  let stopped = false;
  let outcome: string | null = null;
  try {
    outcome = runSequence(null, columns, plan, null, lowered(lower)).outcome as string;
  } catch (error) {
    assert.ok(error instanceof ExecutionLimit, String(error));
    stopped = true;
  }
  return { reads, log, stopped, outcome };
}
const PINS_AND_LOOKUPS = [
  ...COMPS.map((c) => ({ route: c, kind: "pins", arg: Q_ALL[c] })),
  ...COMPS.flatMap((c) => (c === "R" ? [NEW_ALL.o, NEW_ALL.z] : lookupsAtL()).map((b) => ({ route: c, kind: "lookup", arg: sha(b) }))),
];
const ANSWERS = COMPS.map((c) => ({ route: c, kind: "answer", arg: Q_ALL[c] }));

describe("§58: Census's two steps on the lowered sequence runner", () => {
  test("the probe alone fits exactly at 1634 octets and 8 candidates, without an answer; one less of either stops", () => {
    const p = sequence(["probe"], { octets: 1634, candidates: 8 });
    assert.deepEqual([p.stopped, p.outcome], [false, "passed"]);
    assert.deepEqual([p.log, p.reads], [PINS_AND_LOOKUPS, []]);
    for (const lower of [{ octets: 1633 }, { candidates: 7 }]) assert.equal(sequence(["probe"], lower).stopped, true, JSON.stringify(lower));
  });
  for (const [what, row] of Object.entries(STOPS)) {
    test(`${what}: ExecutionLimit`, () => {
      const p = sequence(["probe", "strict"], row.lower);
      assert.equal(p.stopped, true);
      assert.deepEqual([p.log, p.reads], [[...PINS_AND_LOOKUPS, ...ANSWERS], row.reads]);
    });
  }
  test("both steps fit exactly at 2887 and 13: five bodies, two responses decoded, each entry read once", () => {
    const p = sequence(["probe", "strict"], FIT.lower);
    assert.deepEqual([p.stopped, p.outcome], [false, "passed"]);
    assert.deepEqual([p.log, p.reads], [[...PINS_AND_LOOKUPS, ...ANSWERS], FIT.reads]);
  });
});
function lookupsAtL() {
  const ev = stipulated(Q_ALL.L, allResp(HOLD.L));
  return [ev.o, ev.z];
}

describe("§58: the same costs for the program", () => {
  test("ordinary execution at the public limits: the same callbacks", () => {
    const reads: Reads = [];
    const p = censusRun({ vary: (s) => (vary(s), guardAnswers(s, reads)) });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    assert.deepEqual([p.log, reads], [[...PINS_AND_LOOKUPS, ...ANSWERS], FIT.reads]);
  });

  const m = newCensus();
  const invocation = invocationHex();
  const claim = claimOf(evaluationOf(invocation, "04", m.S, m.table), basisOf(m), invocation);
  /** Offline repetition alone runs under these limits. The listed check keeps its own. */
  function repeat(lower: Lower) {
    const reads: Reads = [];
    const answered: number[] = [];
    const held = (p: number) => {
      answered.push(p);
      const c = COMPS[p]!;
      return { response: unhex(allResp(HOLD[c])), candidates: guarded(c, allBodies(HOLD[c]), reads) };
    };
    const go = () => offline(claim, { ...censusInputs(), level: "replay" }, { vary, held, limits: { sequence: lowered(lower) } });
    return { reads, answered, go };
  }
  for (const [what, row] of Object.entries(STOPS)) {
    test(`offline repetition, ${what}: ExecutionLimit`, () => {
      const p = repeat(row.lower);
      assert.throws(p.go, ExecutionLimit);
      assert.deepEqual([p.answered, p.reads], [[0, 1], row.reads]);
    });
  }
  test("offline repetition fits exactly at 2887 and 13 and verifies", () => {
    const p = repeat(FIT.lower);
    const v = p.go();
    assert.deepEqual([v.r.ok, answersOf(v.log)], [true, [0, 1]]);
    assert.deepEqual(p.reads, FIT.reads);
  });
});
