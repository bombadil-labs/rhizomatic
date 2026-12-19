// Slice 3.51 (docs/alg2/3-51-program-means.md), evidence 5: work and stops for sum and mean on the run
// path and on the calculation of a Basis, with private lowerings; crossings by one; a later child
// crossing; an interrupted nonempty reducer; 3.14's arithmetic fit, division crossing, accumulation
// order and shared allowance through a program; declared type costs; modest growth with numeric row
// visits.
//
// Hand figures for Tally at {t}, mask 7, credit 1.
//   Operand rows: distinct reads offers (3); byMapping requests (1) and offers (3); bySource requests
//   (1) and distinct (2): 10.
//   Executed occurrences: distinct's record of three (field, row) pairs, 7 per offer: 21. Each summary
//   row runs E (field, row: 2) and V twice (if, eq, field, row, literal, then param or literal: 6
//   each): 14. byMapping 3 × 14 = 42, bySource 2 × 14 = 28: 91.
//   Shared result nodes, summaries only: type 10 (Set, record, avg Option and Number, key record and two
//   Entities, n, total Option and Number), K's payload 5 (Set, row, key record, two Entities), one node
//   per field 3 and one Number per Some 2: 20 each, 40.
//   Crossings: at 37 byMapping has taken 20, leaving 17; bySource's minimum 10 + 5 + 3 = 18 stops before
//   grouping, after 21 + 42 = 63 occurrences. At 39 the minimum fits, grouping runs (2 × 2 = 4), and the
//   two Some Numbers make 20 > 19 before V: 67.
//   Arithmetic (docs/alg2/3-13-sensors.md table): adding 1/1 and −1/1 (or 0/1 and 1/1) has a = b = c = d
//   = 1, W = 3: 1 + 1 + 1 + 3 + 3 × 2 = 12. Dividing 1/1 or 0/1 by n/1 is 1 + 1 + 2 × 2 = 6. byMapping:
//   total 2 × 12, avg 2 × 12 + 6: 54. bySource: 12 and 12 + 6: 30. At both crossings only 54.
//   An interrupted reducer: byMapping's grouping ends at 27; total's three V end at 45 with 24 units;
//   avg's first V ends at 51 and its second at 57, then one addition (36). Limits 51 and 57 stop on the
//   next occurrence with 24 and 36 units kept.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { ProgramWork, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { checkProgramWith, lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { CalculationWork } from "../src/calculation.ts";
import { programInstruction, runInstruction } from "../src/program.ts";
import { makeValue, ValueWork, type Value, type ValueType } from "../src/value.ts";
import { calculateLowered, calculated, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { ar, clean, COUNT, decl, FIRST, fld, itemsOf, OFFERS_T, opd, program, sha, summarize, tx, unhex, X } from "./prefer-fixture.ts";
import { argsOf, DISTINCT_T, MEAN_T, numP, PARAMS, q, TALLY, tallyRun, type TallyRun } from "./tally-fixture.ts";
import { rec } from "./hand.ts";

let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(TALLY, []));
const run = (o: TallyRun, limits: Partial<ProgramLimits>, meter = new ProgramWork(), g = GRAPH(), args = argsOf(o), sel = ["mappings", "sources"]): RunProgramResult =>
  runContextWith(g, args, sel, null, [], [], [], () => true, meter, lowered({ ...PROGRAM_LIMITS, ...limits }));
const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);
const stops = (f: () => unknown) => assert.throws(f, ExecutionLimit);
const basisOf = (o: TallyRun) => itemsOf(tallyRun(o)).basis;
const FINAL: TallyRun = { requests: ["t"], mask: 7 };

test("a zero term still costs an addition on execution and calculation", () => {
  // At credit 0, byMapping adds −1 then 0 to 0. Both numeric fields
  // pay for the last zero. bySource has just 0 and −1. Each mean divides once.
  const o = { ...FINAL, credit: q(0) };
  const m = new ProgramWork();
  fits(run(o, {}, m));
  const c = new CalculationWork();
  calculated(basisOf(o), GRAPH(), c);
  for (const work of [m.expressions, c.expression]) {
    assert.equal(work.executed, 91);
    assert.equal(work.arithmeticUnits, (2 * 2 * 12 + 6) + (2 * 12 + 6));
  }
});

describe("Tally at t, mask 7, credit 1: exact fits and one below on both paths", () => {
  test("run path: 3 instructions, 10 operand rows, 91 occurrences, 40 result nodes, 84 arithmetic units; one below each stops", () => {
    const m = new ProgramWork();
    fits(run(FINAL, { operandRows: 10, occurrences: 91, resultNodes: 40 }, m));
    assert.deepEqual([m.executed, m.expressions.executed, m.expressions.arithmeticUnits], [3, 91, 84]);
    stops(() => run(FINAL, { operandRows: 9 }));
    stops(() => run(FINAL, { occurrences: 90 }));
    stops(() => run(FINAL, { resultNodes: 39 }));
    // The static instruction limit: three fit, two cross at check.
    assert.ok(checkProgramWith(unhex(TALLY), new ProgramWork(), lowered({ ...PROGRAM_LIMITS, instructions: 3 })).ok);
    stops(() => checkProgramWith(unhex(TALLY), new ProgramWork(), lowered({ ...PROGRAM_LIMITS, instructions: 2 })));
    // Each summary visits s × q rows: 3 × 2 and 2 × 2.
    const r = run(FINAL, {});
    assert.ok(r.ok);
    assert.deepEqual([1, 2].map((k) => {
      const x = runInstruction(r.run, k);
      assert.ok(x.executed && x.summary !== null);
      return x.summary.numericVisits();
    }), [6, 4]);
  });
  test("a singleton mean still divides once: mask 1 spends 6 units per summary and no addition", () => {
    // m alone: total Some(1) with no addition; avg divides 1/1 by 1 for 6 units. Twice: 12.
    const m = new ProgramWork();
    fits(run({ ...FINAL, mask: 1 }, {}, m));
    assert.equal(m.expressions.arithmeticUnits, 12);
    const c = new CalculationWork();
    calculated(inputsOf(basisOf({ ...FINAL, mask: 1 }), GRAPH()), null, c);
    assert.equal(c.expression.arithmeticUnits, 12);
  });
  test("calculation: the same figures from the Basis alone", () => {
    const inputs = inputsOf(basisOf(FINAL), GRAPH());
    const base = { operandRows: 10, occurrences: 91, resultNodes: 40 };
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputs, base, meter).ok);
    assert.deepEqual([meter.instructions, meter.expression.executed, meter.expression.arithmeticUnits], [3, 91, 84]);
    for (const k of Object.keys(base) as (keyof typeof base)[]) stops(() => calculateLowered(inputs, { ...base, [k]: base[k] - 1 }));
  });
  test("crossings by work done: 37 stops bySource before grouping, 39 after grouping and before V; bySource spends no arithmetic", () => {
    const inputs = inputsOf(basisOf(FINAL), GRAPH());
    for (const [nodes, executed] of [[37, 63], [39, 67]] as const) {
      const m = new ProgramWork();
      stops(() => run(FINAL, { resultNodes: nodes }, m));
      assert.deepEqual([m.expressions.executed, m.expressions.arithmeticUnits], [executed, 54], `run at ${nodes}`);
      const c = new CalculationWork();
      stops(() => calculateLowered(inputs, { resultNodes: nodes }, c));
      assert.deepEqual([c.expression.executed, c.expression.arithmeticUnits], [executed, 54], `calculation at ${nodes}`);
    }
    // 40 fits on both paths, as above; 38 behaves like 37.
    const m = new ProgramWork();
    stops(() => run(FINAL, { resultNodes: 38 }, m));
    assert.equal(m.expressions.executed, 67);
  });
  test("an interrupted nonempty reducer keeps its charges: 51 and 57 occurrences with 24 and 36 units, on both paths", () => {
    const inputs = inputsOf(basisOf(FINAL), GRAPH());
    for (const [limit, units] of [[51, 24], [57, 36]] as const) {
      const m = new ProgramWork();
      stops(() => run(FINAL, { occurrences: limit }, m));
      assert.deepEqual([m.expressions.executed, m.expressions.arithmeticUnits], [limit, units], `run at ${limit}`);
      const c = new CalculationWork();
      stops(() => calculateLowered(inputs, { occurrences: limit }, c));
      assert.deepEqual([c.expression.executed, c.expression.arithmeticUnits], [limit, units], `calculation at ${limit}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// A later child crossing

const TALLY_IFACE = iface(PARAMS, [], [port("mappings", MEAN_T), port("sources", MEAN_T), port("eligible", OFFERS_T), port("evidence", DISTINCT_T)]);
const tallyCall = (credit: string) => call("tally", [arg("requests", "relation", opd("requests")), arg("offers", "relation", opd("offers")),
  arg("credit", "value", credit)], [], ["mappings", "sources"]);
const TWICE = clean(program({
  params: PARAMS.slice(0, 2), imports: [imp("tally", sha(TALLY), TALLY_IFACE)],
  instructions: [decl.ins("a", tallyCall(X.literal("01", numP(q(1))))), decl.ins("b", tallyCall(X.literal("01", numP(q(1, 2)))))],
  outputs: [decl.out("am", MEAN_T, opd("a", "mappings")), decl.out("bs", MEAN_T, opd("b", "sources"))],
}));
// Each call: its literal credit (1) and Tally's 91: 92, so 184. Result nodes 2 × 40 = 80. At 79 the second
// call's bySource fits its minimum (60 + 18 = 78), groups (4) and stops before V: 92 + 1 + 21 + 42 + 4 =
// 160. Arithmetic: credit 1/2 adds 1/2 and −1 (a, b, c, d = 1, 1, 1, 1): 12 like 1 + −1, so each call
// spends 84; at the crossing the second call's byMapping has spent 54: 138.
describe("a later child crossing", () => {
  const args = () => argsOf(FINAL).slice(0, 2);
  const TG = () => graphOf(TWICE, [TALLY]);
  test("80 result nodes and 184 occurrences fit; 79 stops in the second call's bySource before V, on both paths", () => {
    const m = new ProgramWork();
    fits(run(FINAL, { occurrences: 184, resultNodes: 80 }, m, TG(), args(), ["am", "bs"]));
    assert.deepEqual([m.expressions.executed, m.expressions.arithmeticUnits], [184, 168]);
    const m2 = new ProgramWork();
    stops(() => run(FINAL, { resultNodes: 79 }, m2, TG(), args(), ["am", "bs"]));
    assert.deepEqual([m2.expressions.executed, m2.expressions.arithmeticUnits], [160, 138]);
    stops(() => run(FINAL, { occurrences: 183 }, new ProgramWork(), TG(), args(), ["am", "bs"]));
    const p = retain({ selection: () => selectionOf(TWICE, [TALLY]), args, answers: ["am", "bs"], table: () => [] });
    const inputs = inputsOf(itemsOf(p).basis, TG());
    const c = new CalculationWork();
    assert.ok(calculateLowered(inputs, { occurrences: 184, resultNodes: 80 }, c).ok);
    assert.deepEqual([c.expression.executed, c.expression.arithmeticUnits], [184, 168]);
    const c2 = new CalculationWork();
    stops(() => calculateLowered(inputs, { resultNodes: 79 }, c2));
    assert.deepEqual([c2.expression.executed, c2.expression.arithmeticUnits], [160, 138]);
  });
});

// ---------------------------------------------------------------------------------------------
// 3.14 evidence 4 through a program: the exact fit, a division crossing, accumulation order, sharing

type Ty = ValueType;
const num: Ty = { kind: "number" };
const bool: Ty = { kind: "bool" };
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const N = (n: bigint, d: bigint = 1n): Target => ({ kind: "number", numerator: n, denominator: d });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok);
  return r.value;
}
type R = [bigint, bigint];
/** X(w) = 256^(w−1). F and G are 3.13's fitting add operands; G′ widens G's numerator by one octet. */
const W = (w: number) => 256n ** BigInt(w - 1);
const DENOM = W(256) + 1n;
const F: R = [W(1023), DENOM];
const G: R = [W(252), DENOM];
const negR = ([n, d]: R): R => [-n, d];
// F + G costs exactly 1,048,576 (docs/alg2/3-14-means.md, evidence 4; derived in test/means.test.ts):
// a, b, c, d = 1023, 256, 252, 256; W = 1280; 261,888 + 64,512 + 65,536 + 1,280 + 655,360. G + (−G) is
// 455,677 and 0 + F 265,985: [G, −G, F] costs 721,662 and sums to F.
const MAX = 1_048_576;
const VROW_T = ar("0d", rec(["id", "01"], ["v", "01"]));
const KB_T = ar("0d", rec(["key", "00"]));
const VROW = record(["id", num], ["v", num]);
const KB = make(set(record(["key", bool])), [[["key", { kind: "bool", value: true }]]]);
const vRows = (terms: readonly R[]) => make(set(VROW), terms.map((t, i) => [["id", N(BigInt(i))], ["v", N(...t)]]));
const TRUE_ = X.literal("00", "f5");
const V_ = fld("v");
const ROW_T = (fields: readonly string[]) =>
  ar("0d", rec(...[...fields, "key"].sort().map((f): [string, string] => [f, f === "key" ? "00" : ar("0b", "01")])));
/** A program of one or two summaries on K and A, each with the given reducers, every field output. */
function vProgram(summaries: readonly (readonly [string, string][])[]): string {
  return clean(program({
    params: [decl.param("K", "relation", KB_T), decl.param("A", "relation", VROW_T)],
    instructions: summaries.map((r, i) => decl.ins(`s${i}`, summarize(opd("K"), opd("A"), TRUE_, r))),
    outputs: summaries.map((r, i) => decl.out(`o${i}`, ROW_T(r.map(([n]) => n).sort()), opd(`s${i}`, "rows"))),
  }));
}
const vRun = (h: string, terms: readonly R[], meter = new ProgramWork()) => {
  const g = graphOf(h, []);
  const sel = graphOutputs(h);
  return { r: runContextWith(g, [["K", KB], ["A", vRows(terms)]], sel, null, [], [], [], () => true, meter, lowered(PROGRAM_LIMITS)), meter, g, sel };
};
const graphOutputs = (h: string) => (h.includes(clean(tx("o1"))) ? ["o0", "o1"] : ["o0"]);
const SUM_ = ar(tx("sum"), V_);
const MEAN_ = ar(tx("mean"), V_);
const calcOf = (h: string, terms: readonly R[]) => {
  const p = retain({ selection: () => selectionOf(h, []), args: () => [["K", KB], ["A", vRows(terms)]], answers: graphOutputs(h), table: () => [] });
  return inputsOf(itemsOf(p).basis, graphOf(h, []));
};

describe("3.14 evidence 4 through a program", () => {
  test("[F,G]: the sum fits with exactly 1,048,576 on both paths; the mean stops on the division with everything spent", () => {
    const s = vProgram([[["total", SUM_]]]);
    const { r, meter } = vRun(s, [F, G]);
    fits(r);
    assert.equal(meter.expressions.arithmeticUnits, MAX);
    const c = new CalculationWork();
    calculated(calcOf(s, [F, G]), null, c);
    assert.equal(c.expression.arithmeticUnits, MAX);
    const m = new ProgramWork();
    stops(() => vRun(vProgram([[["avg", MEAN_]]]), [F, G], m).r);
    assert.equal(m.expressions.arithmeticUnits, MAX);
  });
  test("accumulation order: [F,G,−G] stops on the second addition; [G,−G,F] fits for 721,662", () => {
    const s = vProgram([[["total", SUM_]]]);
    const m = new ProgramWork();
    stops(() => vRun(s, [F, G, negR(G)], m).r);
    assert.equal(m.expressions.arithmeticUnits, MAX);
    const { r, meter } = vRun(s, [G, negR(G), F]);
    fits(r);
    assert.equal(meter.expressions.arithmeticUnits, 721_662);
  });
  test("one allowance shared across the fields of one summary; two separate summaries each fit", () => {
    const m = new ProgramWork();
    stops(() => vRun(vProgram([[["s", SUM_], ["t", SUM_]]]), [G, negR(G), F], m).r);
    assert.equal(m.expressions.arithmeticUnits, 721_662);
    const two = vProgram([[["s", SUM_]], [["t", SUM_]]]);
    const { r, meter } = vRun(two, [G, negR(G), F]);
    fits(r);
    assert.equal(meter.expressions.arithmeticUnits, 2 * 721_662);
    const both = vProgram([[["s", SUM_]], [["t", SUM_]]]);
    const fg = vRun(both, [F, G]);
    fits(fg.r);
    assert.equal(fg.meter.expressions.arithmeticUnits, 2 * MAX);
    const c = new CalculationWork();
    calculated(calcOf(both, [F, G]), null, c);
    assert.equal(c.expression.arithmeticUnits, 2 * MAX);
  });
});

// ---------------------------------------------------------------------------------------------
// Declared type costs and modest growth

describe("declared type costs", () => {
  test("a compact program distinguishes the last Option from the empty Set payload at 65,536 nodes", () => {
    // A's row costs 808 nodes: the record, g, v and a tuple of 804 Bools. Each first adds
    // Option(A row). K costs 3 nodes. With a final sum or mean: 3 + 81 × 809 + 2 = 65,534.
    // One count leaves room for the Set payload. Two leave room just for the type. At three,
    // even the Option crosses, before a well-shaped reducer's expression can be checked.
    // Keep the summary idle and export K, so the expanded result type never appears on the wire.
    const k = ar("0d", rec(["key", "01"]));
    const pad = ar("0f", ar(...Array<string>(804).fill("00")));
    const a = ar("0d", rec(["g", "01"], ["pad", pad], ["v", "01"]));
    const check = (counts: number, last: string) => {
      const fields: [string, string][] = Array.from({ length: 81 }, (_, i) => ["f" + i, FIRST(ar())]);
      for (let i = 0; i < counts; i++) fields.push(["n" + i, COUNT]);
      fields.push(["last", last]);
      const h = program({
        params: [decl.param("K", "relation", k), decl.param("A", "relation", a)],
        instructions: [decl.ins("idle", summarize(opd("K"), opd("A"), fld("g"), fields))],
        outputs: [decl.out("out", k, opd("K"))],
      });
      return checkProgramWith(unhex(clean(h)), new ProgramWork(), PROGRAM_LIMITS);
    };
    for (const tag of ["sum", "mean"]) {
      const valid = ar(tx(tag), V_);
      const bad = ar(tx(tag), fld("absent"));
      assert.ok(check(1, valid).ok);
      assert.throws(() => check(2, valid), { name: "ExecutionLimit", message: /result set exceeds/ });
      assert.equal(refusal(check(2, bad)), `invalid-program [["instructions",0]]`);
      assert.equal(refusal(check(3, ar(tx(tag)))), `invalid-program [["instructions",0]]`);
      for (const term of [valid, bad]) {
        assert.throws(() => check(3, term), { name: "ExecutionLimit", message: /result type exceeds/ });
      }
    }
  });

  test("each numeric field adds one Option node beyond the reserved node: Tally's result rows cost 10 type nodes", () => {
    const nodes = (t: ValueType): number => t.kind === "option" || t.kind === "set" || t.kind === "list" ? 1 + nodes(t.of)
      : t.kind === "record" ? 1 + t.fields.reduce((n, [, f]) => n + nodes(f), 0) : t.kind === "tuple" ? 1 + t.items.reduce((n, f) => n + nodes(f), 0) : 1;
    const r = checkProgramWith(unhex(TALLY), new ProgramWork(), lowered(PROGRAM_LIMITS));
    assert.ok(r.ok);
    // The plan's result type is the whole Set.
    for (const k of [1, 2]) assert.equal(nodes(programInstruction(r.plan, k).result), 10);
    // The same summary with three counts would cost 8: Set, record, key 3 and one node per field.
    const counts = clean(program({ params: PARAMS, instructions: [decl.ins("c", summarize(opd("requests"), opd("offers"), fld("key"),
      [["total", ar(tx("count"))], ["n", ar(tx("count"))], ["avg", ar(tx("count"))]]))], outputs: [decl.out("eligible", OFFERS_T, opd("offers"))] }));
    const rc = checkProgramWith(unhex(counts), new ProgramWork(), lowered(PROGRAM_LIMITS));
    assert.ok(rc.ok);
    assert.equal(nodes(programInstruction(rc.plan, 0).result), 8);
  });
});

const G_ROWS = (n: number, group: (i: number) => number) => make(set(record(["g", num], ["v", num])), Array.from({ length: n }, (_, i) =>
  [["g", N(BigInt(group(i)))], ["v", N(BigInt(i))]]));
const GKEYS = (ks: readonly number[]) => make(set(record(["key", num])), ks.map((k) => [["key", N(BigInt(k))]]));
const GROW_P = clean(program({
  params: [decl.param("K", "relation", ar("0d", rec(["key", "01"]))), decl.param("A", "relation", ar("0d", rec(["g", "01"], ["v", "01"])))],
  instructions: [decl.ins("s", summarize(opd("K"), opd("A"), fld("g"), [["n", ar(tx("count"))], ["total", SUM_], ["avg", MEAN_]]))],
  outputs: [decl.out("o", ar("0d", rec(["avg", ar("0b", "01")], ["key", "01"], ["n", "01"], ["total", ar("0b", "01")])), opd("s", "rows"))],
}));
describe("modest growth: numeric row visits", () => {
  const go = (k: Value, a: Value) => {
    const m = new ProgramWork();
    const r = runContextWith(graphOf(GROW_P, []), [["K", k], ["A", a]], ["o"], null, [], [], [], () => true, m, lowered(PROGRAM_LIMITS));
    assert.ok(r.ok);
    const s = runInstruction(r.run, 0);
    assert.ok(s.executed && s.summary !== null);
    return { s: s.summary, m };
  };
  test("one large group of 4,096 rows: exactly s × q = 8,192 visits and (s − 1) × q additions, one division", () => {
    const { s, m } = go(GKEYS([0]), G_ROWS(4096, () => 0));
    assert.equal(s.numericVisits(), 2 * 4096);
    // E (field, row) per row, V (field, row) per row per numeric field: 2 × 4,096 + 2 × 2 × 4,096.
    assert.equal(m.expressions.executed, 6 * 4096);
    // Before adding i, the total is i(i−1)/2. Its width grows at i = 24 and 363,
    // and the addend's at 256. The final division has widths (3,1,2,1).
    const additions = 23 * 12 + 232 * 16 + 107 * 17 + 3733 * 21;
    assert.equal(m.expressions.arithmeticUnits, 2 * additions + 17);
  });
  test("2,048 singleton groups requested, 2,048 more unrequested, 512 empty requests: visits only requested rows", () => {
    const k = GKEYS([...Array.from({ length: 2048 }, (_, i) => 2 * i), ...Array.from({ length: 512 }, (_, i) => 10_000 + i)]);
    const { s, m } = go(k, G_ROWS(4096, (i) => i));
    // Requested even groups: 2,048 rows × 2 numeric fields. Odd and empty groups visit nothing.
    assert.equal(s.numericVisits(), 2 * 2048);
    assert.equal(m.expressions.executed, 2 * 4096 + 2 * 2 * 2048);
    // Only the singleton divisions cost arithmetic. The first 128 even values fit one octet.
    assert.equal(m.expressions.arithmeticUnits, 128 * 6 + 1920 * 9);
    const none = go(GKEYS(Array.from({ length: 512 }, (_, i) => 10_000 + i)), G_ROWS(4096, (i) => i));
    assert.equal(none.s.numericVisits(), 0);
    assert.equal(none.m.expressions.arithmeticUnits, 0);
  });
});
