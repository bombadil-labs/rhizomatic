import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { freshBudget } from "../src/internal/budget.ts";
import { runSequence } from "../src/internal/decisions.ts";
import type { SequenceStep } from "../src/internal/sequence.ts";
import type { Limits } from "../src/limits.ts";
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

/** The program's probe then strict steps on the sequence runner, with fresh stores and limits. */
function sequence(steps: readonly ("probe" | "strict")[], limits?: Limits) {
  const reads: Reads = [];
  const log: Call[] = [];
  const stores = storesAt("04", unavailableAt("04"), (s) => (vary(s), guardAnswers(s, reads)));
  const columns = COMPS.map((c) => column(c, HOLD[c], stores[c], log, { on: false }));
  const keys = valueOf(askHex(true));
  const plan: SequenceStep[] = steps.map((mode) => ({ mode, access: "batch", index: "all", keys, slot: [0, 1] }));
  let stopped = false;
  let outcome: string | null = null;
  try {
    outcome = runSequence(null, columns, plan, null, freshBudget(limits)).outcome as string;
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

describe("§58: Census's two steps on the sequence runner", () => {
  test("probe alone passes defaults and stops under lowered candidates or suppliedOctets", () => {
    const p = sequence(["probe"]);
    assert.deepEqual([p.stopped, p.outcome], [false, "passed"]);
    assert.deepEqual([p.log, p.reads], [PINS_AND_LOOKUPS, []]);
    for (const lower of [{ suppliedOctets: 1_000 }, { candidates: 7 }] as Limits[]) {
      assert.equal(sequence(["probe"], lower).stopped, true, JSON.stringify(lower));
    }
  });
  test("both steps pass defaults and stop under lowered candidates or suppliedOctets", () => {
    const p = sequence(["probe", "strict"]);
    assert.deepEqual([p.stopped, p.outcome], [false, "passed"]);
    assert.deepEqual([p.log, p.reads], [[...PINS_AND_LOOKUPS, ...ANSWERS], ALL_READS]);
    assert.equal(sequence(["probe", "strict"], { candidates: 12 }).stopped, true);
    assert.equal(sequence(["probe", "strict"], { suppliedOctets: 2_000 }).stopped, true);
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
