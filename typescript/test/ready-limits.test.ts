// Slice 3.64 (docs/alg2/3-64-ready.md), evidence 5: exact work of Ready and Split on execution and on a
// calculation of the received Basis, each limit fitted at the total and crossed one short with the
// last completed work and the first untouched callback or union shown; the preflight and step
// reservations; and the real 1,024-use ceiling with bounded inputs. Internal lowered limits only.
//
// Derivations on paper (see also ./ready-fixture.ts, "Work"):
// - Ready, §52's original selection: operand rows check 2 + bad 4 + ok 2 + 1 + fetch 1 = 10. Occurrences:
//   where's predicate (eq, field, row, literal) 4 × 4 report rows = 16; match's E (row) on two wanted
//   rows = 2 and F (field, row) on one bad row = 2: 20. Slot positions 2 + 2 = 4. Uses: the probe's 2 × 2
//   reserved in preflight (wanted is a root argument), the read's 1 × 2 at its step: 6. Every q has 93
//   octets: 6 × 93 = 558. Each key pair {ref Ref} has 45 octets: 6 × 45 = 270 on calculation. The
//   report Set has 8 type and payload nodes plus 6 per report: 8 + 4 × 6 = 32.
// - Split: both 4 + 2 and left 2 + 2 = 10 uses; 930 q octets; 450 key octets. Preflight reserves both
//   probes (6 uses, wanted forwarded through both calls); each fetch reserves at its step.
// - 1,024 uses: 512 keys × 2 components fit the preflight; 513 × 2 = 1,026 cross it before any callback.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork } from "../src/calculation.ts";
import { calculateWith, CALCULATION_LIMITS, loweredCalculation, type CalculationLimits } from "../src/internal/calculation.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { ProgramWork, runProbe, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { reportsValue } from "../src/probe.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { encodeValuePair, readEmbeddedPair, ValueWork, type Value } from "../src/value.ts";
import { inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { itemsOf } from "./accord-fixture.ts";
import type { Call } from "./rows-fixture.ts";
import { ar, bs, BAD, CHECK, clean, D_T, I_T, OK, READY, READY_PARAMS, readyRun, sha, SPLIT, splitRun, storesAt, tableOf, tx, wantedHex, LEFT_ONLY } from "./ready-fixture.ts";
import { decl, opd, program } from "./policy-fixture.ts";

const GRAPH = graphOf(READY, []);
const SPLIT_GRAPH = graphOf(SPLIT, [READY]);
interface Limited { readonly program?: Partial<ProgramLimits>; readonly sequence?: Partial<Omit<SequenceLimits, "joint">> }
interface Go { readonly graph?: ProgramGraph; readonly wanted?: string; readonly selection?: readonly string[]; readonly restrictions?: readonly unknown[]; readonly table?: (log: Call[]) => unknown[] }
function go(o: Go = {}, l: Limited = {}, log: Call[] = [], meter = new ProgramWork()): RunProgramResult {
  return runContextWith(o.graph ?? GRAPH, [["wanted", valueOf(o.wanted ?? wantedHex(["a", "f"]))]], o.selection ?? ["found", "reports", "eligible"], null,
    (o.table ?? ((x) => tableOf(storesAt("04", [["R", "f"]]), x)))(log), [["u", [0, 1]]], o.restrictions ?? [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...l.program }), { ...DEFAULT_SEQUENCE_LIMITS, ...l.sequence } as SequenceLimits) as RunProgramResult;
}
const split = (l: Limited = {}, log: Call[] = [], meter = new ProgramWork()) =>
  go({ graph: SPLIT_GRAPH, selection: ["wide", "local", "wideReports", "localReports", "wideKeys", "localKeys"], restrictions: [LEFT_ONLY] }, l, log, meter);
const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r)}`);
const kinds = (log: Call[], kind: string) => log.filter((c) => c.kind === kind).length;
const nodesOf = (v: Value) => readEmbeddedPair(encodeValuePair(v).bytes, 0, new ValueWork())!.nodes;
const BASIS = itemsOf(readyRun()).basis;
const SPLIT_BASIS = itemsOf(splitRun()).basis;
const calc = (basis: string, graph: ProgramGraph, lower: Partial<CalculationLimits> = {}, meter = new CalculationWork()) =>
  calculateWith(inputsOf(basis, graph), meter, loweredCalculation({ ...CALCULATION_LIMITS, ...lower }));

describe("exact work of Ready (§52's original selection)", () => {
  test("execution: 10 operand rows, 20 occurrences, 4 slot positions, 6 uses, 558 q octets, a 32-node report Set", () => {
    const m = new ProgramWork();
    const log: Call[] = [];
    const r = go({}, {}, log, m);
    fits(r);
    assert.deepEqual([m.operandRows, m.expressions.executed, m.widths, m.steps], [10, 20, 4, 2]);
    const sw = m.demands.sequence;
    assert.deepEqual([sw.uses, sw.probeUses, sw.useOctets, sw.entries, sw.hits, sw.pins, sw.answers], [6, 4, 558, 4, 2, 4, 2]);
    assert.ok(r.ok);
    assert.equal(nodesOf(reportsValue(runProbe(r.run, 0).reports)), 32);
    assert.deepEqual([m.demands.probe.rows, m.demands.probe.nodes], [4, 32]);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [4, 2]);
  });
  test("calculation: 6 uses and 270 key octets; four probe lookups, two read lookups, one union", () => {
    const m = new CalculationWork();
    assert.ok(calc(BASIS, GRAPH, {}, m).ok);
    assert.deepEqual([m.keys, m.keyOctets, m.lookups, m.hits, m.reuses, m.reserved, m.widths, m.operandRows, m.unions], [3, 270, 6, 4, 2, 6, 4, 10, 1]);
    assert.deepEqual([m.probeSteps, m.probeUses, m.reads], [1, 4, 2]);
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
  test("on calculation: keys and uses fit at the totals; one short stops after five lookups or before the read, with no union", () => {
    assert.ok(calc(BASIS, GRAPH, { keyOctets: 270, uses: 6, operandRows: 10, occurrences: 20 }).ok);
    const k = new CalculationWork();
    assert.throws(() => calc(BASIS, GRAPH, { keyOctets: 269 }, k), ExecutionLimit);
    assert.deepEqual([k.lookups, k.unions], [5, 0]);
    const u = new CalculationWork();
    assert.throws(() => calc(BASIS, GRAPH, { uses: 5 }, u), ExecutionLimit);
    assert.deepEqual([u.lookups, u.unions, u.probeReports], [4, 0, 4], "the probe completed; the read reserved nothing it could not hold");
    for (const l of [{ operandRows: 9 }, { occurrences: 19 }, { reads: 1 }, { widths: 3 }] as Partial<CalculationLimits>[]) {
      assert.throws(() => calc(BASIS, GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });
});

describe("exact work of Split (§53): one shared allowance across both calls", () => {
  test("execution: 10 uses, 930 q octets; one short stops at left's fetch after deliveries 0 and 2", () => {
    const m = new ProgramWork();
    fits(split({}, [], m));
    assert.deepEqual([m.demands.sequence.uses, m.demands.sequence.useOctets, m.demands.sequence.answers], [10, 930, 3]);
    fits(split({ sequence: { uses: 10, useOctets: 930 } }));
    for (const l of [{ sequence: { uses: 9 } }, { sequence: { useOctets: 929 } }] as Limited[]) {
      const log: Call[] = [];
      assert.throws(() => split(l, log), ExecutionLimit);
      assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [4, 2], `${JSON.stringify(l)}: left's probe hit only; L·f never delivered`);
    }
  });
  test("calculation: 10 uses and 450 key octets; one short stops before left's fetch, its union untouched", () => {
    const m = new CalculationWork();
    assert.ok(calc(SPLIT_BASIS, SPLIT_GRAPH, {}, m).ok);
    assert.deepEqual([m.keyOctets, m.lookups, m.unions], [450, 10, 2]);
    assert.ok(calc(SPLIT_BASIS, SPLIT_GRAPH, { uses: 10, keyOctets: 450 }).ok);
    const u = new CalculationWork();
    assert.throws(() => calc(SPLIT_BASIS, SPLIT_GRAPH, { uses: 9 }, u), ExecutionLimit);
    assert.deepEqual([u.lookups, u.unions], [8, 1]);
    const k = new CalculationWork();
    assert.throws(() => calc(SPLIT_BASIS, SPLIT_GRAPH, { keyOctets: 449 }, k), ExecutionLimit);
    assert.deepEqual([k.lookups, k.unions], [9, 1]);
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
