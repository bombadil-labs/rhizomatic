import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { allBodies, allResp, censusInputs, censusRun, evaluationOf, basisOf, invocationHex, sha, unhex } from "./census-fixture.ts";
import { changed, COST, HOLD, newCensus, NEW_ALL, offline, OLD_ALL, PROBE_COST, Q_ALL } from "./inventory-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { answersOf } from "./reproduce-fixture.ts";
import { refusal } from "./restrictions-helpers.ts";
import { stipulated, type Store } from "./rows-fixture.ts";

const COMPS = ["L", "R"] as const;
const vary = changed("all");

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
const [L, R] = [COST.L, COST.R];
const L_READS = ["L0", "L1", "L2"];
const ALL_READS = [...L_READS, "R0", "R1"];

describe("§58: the costs on paper", () => {
  test("the published table from fixture lengths; the change costs nothing", () => {
    assert.deepEqual([L.q, L.observation, L.receipt, L.proofs, L.response, L.letters, L.bodies], [48, 237, 198, [167, 167], 385, ["a", "f", "h"], [136, 90, 114]]);
    assert.deepEqual([R.q, R.observation, R.receipt, R.proofs, R.response, R.letters, R.bodies], [48, 237, 198, [167, 167], 298, ["g", "j"], [115, 115]]);
    assert.deepEqual(PROBE_COST, [1634, 8]);
    assert.deepEqual([OLD_ALL.o.length, OLD_ALL.z.length], [NEW_ALL.o.length, NEW_ALL.z.length]);
  });
});

const PINS_AND_LOOKUPS = [
  ...COMPS.map((c) => ({ route: c, kind: "pins", arg: Q_ALL[c] })),
  ...COMPS.flatMap((c) => (c === "R" ? [NEW_ALL.o, NEW_ALL.z] : lookupsAtL()).map((b) => ({ route: c, kind: "lookup", arg: sha(b) }))),
];
const ANSWERS = COMPS.map((c) => ({ route: c, kind: "answer", arg: Q_ALL[c] }));
function lookupsAtL() {
  const ev = stipulated(Q_ALL.L, allResp(HOLD.L));
  return [ev.o, ev.z];
}

describe("§58: the same costs for the program", () => {
  test("ordinary execution at the public limits: the same callbacks", () => {
    const reads: Reads = [];
    const p = censusRun({ vary: (s) => (vary(s), guardAnswers(s, reads)) });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    assert.deepEqual([p.log, reads], [[...PINS_AND_LOOKUPS, ...ANSWERS], ALL_READS]);
  });

  const m = newCensus();
  const invocation = invocationHex();
  const claim = claimOf(evaluationOf(invocation, "04", m.S, m.table), basisOf(m), invocation);
  function repeat(limits?: Limits) {
    const reads: Reads = [];
    const answered: number[] = [];
    const held = (p: number) => {
      answered.push(p);
      const c = COMPS[p]!;
      return { response: unhex(allResp(HOLD[c])), candidates: guarded(c, allBodies(HOLD[c]), reads) };
    };
    const go = () => offline(claim, { ...censusInputs(), level: "replay" }, { vary, held, ...(limits === undefined ? {} : { limits }) });
    return { reads, answered, go };
  }
  test("offline repetition verifies at defaults and stops under lowered candidates or suppliedOctets", () => {
    const p = repeat();
    const v = p.go();
    assert.deepEqual([v.r.ok, answersOf(v.log)], [true, [0, 1]]);
    assert.deepEqual(p.reads, ALL_READS);
    assert.throws(repeat({ candidates: 12 }).go, ExecutionLimit);
    assert.throws(repeat({ suppliedOctets: 2_000 }).go, ExecutionLimit);
  });
});
