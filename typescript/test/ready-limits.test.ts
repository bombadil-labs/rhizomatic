import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { CalculationLimits } from "../src/internal/calculation.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { runProbe, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { reportsValue } from "../src/probe.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { itemsOf } from "./accord-fixture.ts";
import type { Call } from "./rows-fixture.ts";
import { ar, bs, BAD, CHECK, clean, D_T, I_T, OK, READY, READY_PARAMS, readyRun, sha, SPLIT, splitRun, storesAt, tableOf, tx, wantedHex, LEFT_ONLY } from "./ready-fixture.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { valueNodeCount } from "./helpers/values.ts";
import { calc } from "./calculation-fixture.ts";
import { fits, type Limited } from "./helpers/programs.ts";

const GRAPH = graphOf(READY, []);
const SPLIT_GRAPH = graphOf(SPLIT, [READY]);
interface Go { readonly graph?: ProgramGraph; readonly wanted?: string; readonly selection?: readonly string[]; readonly restrictions?: readonly unknown[]; readonly table?: (log: Call[]) => unknown[] }
function go(o: Go = {}, l: Limited = {}, log: Call[] = []): RunProgramResult {
  return runContextWith(o.graph ?? GRAPH, [["wanted", valueOf(o.wanted ?? wantedHex(["a", "f"]))]], o.selection ?? ["found", "reports", "eligible"], null,
    (o.table ?? ((x) => tableOf(storesAt("04", [["R", "f"]]), x)))(log), [["u", [0, 1]]], o.restrictions ?? [], () => true,
    lowered({ ...PROGRAM_LIMITS, ...l.program }), { ...DEFAULT_SEQUENCE_LIMITS, ...l.sequence } as SequenceLimits) as RunProgramResult;
}
const split = (l: Limited = {}, log: Call[] = []) =>
  go({ graph: SPLIT_GRAPH, selection: ["wide", "local", "wideReports", "localReports", "wideKeys", "localKeys"], restrictions: [LEFT_ONLY] }, l, log);
const kinds = (log: Call[], kind: string) => log.filter((c) => c.kind === kind).length;
const BASIS = itemsOf(readyRun()).basis;
const SPLIT_BASIS = itemsOf(splitRun()).basis;

describe("limits of Ready (§52's original selection)", () => {
  test("execution: 32-node report Set and callbacks", () => {
    const log: Call[] = [];
    const r = go({}, {}, log);
    fits(r);
    assert.ok(r.ok);
    assert.equal(valueNodeCount(reportsValue(runProbe(r.run, 0).reports)), 32);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [4, 2]);
  });
  test("each limit at the total fits and one short stops; the probe's callbacks are the last work and no answer is asked", () => {
    fits(go({}, { program: { operandRows: 10, occurrences: 20 }, sequence: { uses: 6, useOctets: 558 } }));
    for (const l of [{ program: { operandRows: 9 } }, { program: { occurrences: 19 } }, { sequence: { uses: 5 } }, { sequence: { useOctets: 557 } }] as Limited[]) {
      const log: Call[] = [];
      assert.throws(() => go({}, l, log), ExecutionLimit, JSON.stringify(l));
      assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [4, 0], `${JSON.stringify(l)}: the probe completed, the read never called out`);
    }
    // The preflight reservation: three uses cannot hold the probe's four; nothing is called.
    const log: Call[] = [];
    assert.throws(() => go({}, { sequence: { uses: 3 } }, log), ExecutionLimit);
    assert.equal(log.length, 0);
    // Two steps: the probe and the read; one short refuses before any callback.
    const l2: Call[] = [];
    assert.throws(() => go({}, { sequence: { steps: 1 } }, l2), ExecutionLimit);
    assert.equal(l2.length, 0);
  });
  test("on calculation: keys and uses fit at the totals; one short stops", () => {
    assert.ok(calc(BASIS, GRAPH, { keyOctets: 270, uses: 6, operandRows: 10, occurrences: 20 }).ok);
    for (const l of [{ keyOctets: 269 }, { uses: 5 }, { operandRows: 9 }, { occurrences: 19 }, { reads: 1 }, { widths: 3 }] as Partial<CalculationLimits>[]) {
      assert.throws(() => calc(BASIS, GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });
});

describe("limits of Split (§53): one shared allowance across both calls", () => {
  test("execution: 10 uses, 930 q octets; one short stops at left's fetch after deliveries 0 and 2", () => {
    fits(split({ sequence: { uses: 10, useOctets: 930 } }));
    for (const l of [{ sequence: { uses: 9 } }, { sequence: { useOctets: 929 } }] as Limited[]) {
      const log: Call[] = [];
      assert.throws(() => split(l, log), ExecutionLimit);
      assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [4, 2], `${JSON.stringify(l)}: left's probe hit only; L·f never delivered`);
    }
  });
  test("calculation: 10 uses and 450 key octets fit; one short stops", () => {
    assert.ok(calc(SPLIT_BASIS, SPLIT_GRAPH, { uses: 10, keyOctets: 450 }).ok);
    assert.throws(() => calc(SPLIT_BASIS, SPLIT_GRAPH, { uses: 9 }), ExecutionLimit);
    assert.throws(() => calc(SPLIT_BASIS, SPLIT_GRAPH, { keyOctets: 449 }), ExecutionLimit);
  });
});

describe("a probe on computed keys reserves at its step", () => {
  // Twice: Ready with fetch replaced by a second probe of ok.rows. The first probe's 4 uses are
  // reserved in preflight; the second probe's 1 × 2 uses only when it is reached, before its callbacks.
  const twice = clean(program({
    params: READY_PARAMS, slots: [decl.slot("u")],
    instructions: [CHECK, BAD, OK, decl.ins("again", ar(tx("probe"), tx("u"), tx("pointers"), opd("ok", "rows")))],
    outputs: [decl.out("again", D_T, opd("again", "rows"))],
  }));
  test("six uses fit; five stop at the second probe after the first probe's callbacks, with no new pin", () => {
    const g = graphOf(twice, []);
    fits(go({ graph: g, selection: ["again"] }, { sequence: { uses: 6 } }));
    const log: Call[] = [];
    assert.throws(() => go({ graph: g, selection: ["again"] }, { sequence: { uses: 5 } }, log), ExecutionLimit);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [4, 0]);
  });
});

describe("the real 1,024-use ceiling", () => {
  const refs = (n: number) => Array.from({ length: n }, (_, i) => sha(i.toString(16).padStart(8, "0"))).sort();
  const wanted = (n: number) => ar(I_T, ar(...refs(n).map((r) => ar(bs(r)))));
  const sentinel = new Error("the first callback");
  const poisoned = (log: Call[]) => tableOf(storesAt("04", []), log).map((c) => ({ ...c, pins: () => { throw sentinel; } }));
  test("512 keys over L,R fit the preflight and reach the first pin; 513 cross before any callback", () => {
    const reports = ["reports"];
    assert.throws(() => go({ wanted: wanted(512), selection: reports, table: poisoned }), (e: unknown) => e === sentinel);
    const log: Call[] = [];
    assert.throws(() => go({ wanted: wanted(513), selection: reports, table: (x) => { const t = poisoned(x); return t; } }, {}, log), ExecutionLimit);
    assert.equal(log.length, 0);
  });
});
