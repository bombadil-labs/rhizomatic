// Slice 3.50 (docs/alg2/3-50-ordered-choices.md), evidence 5: work and stops for list and first on the
// run path and on the calculation of a Basis, with private lowerings; crossings by work done; a
// shared allowance crossed in the second child; a comparison crossing during a tie; an arithmetic
// crossing in a later term; modest growth.
//
// Hand figures. Prefer at t, mask 7, K: board's operands are requests (1 row) and offers (3), choice's
// board (1): 5 operand rows. Per offer: grouping row.key 2 occurrences, winner's O 6 (eq, field,
// row, param; field, row), verdicts V 2 + O 6, mappings 2, values 2: 20, so 60 for three offers.
// choice: record, field, row (key), case, field, row (winner), some, field, local (Some arm): 9. 69 in
// all; mask 1 gives 20 + 9 = 29. Board's minimum: type 21 (Set, record, count, key 3, mappings 2,
// values 2, verdicts 2, winner: Option 1, record 1, key 3, four scalars), requests Set 1 and its row
// 4, one node per reducer 5: 31. Winner m's row adds 8 (39), three verdict Texts 3 (42), three Refs 3
// (45), two distinct values 2 (47). Project is not charged. Crossing at 38 leaves the winner's
// payload uncharged after grouping (6) and winner's terms (18): 24 executed. At 41 the third verdict
// stops after 24 + 8 + 8 + 2 = 42. At 44 the third mapping stops after 42 + 6 + 6 = 54. At 46 the
// second distinct value stops after collect's three terms: 54 + 6 = 60.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { ProgramWork, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { CalculationWork } from "../src/calculation.ts";
import {
  checkSummary, ExpressionWork, makeValue, runSummary, ValueWork, type ParameterDeclaration, type SummaryRun, type Value, type ValueType,
} from "../src/value.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import {
  argsOf, bs, clean, decl, fld, FIRST, itemsOf, K, KEY_T, L, O_TERMS, OFFER_ROW, OFFERS, offersHex, opd, orderOf, PARAMS, PREFER, preferInputs,
  program, requestsHex, sha, summarize, tx, ar, X, type PreferRun,
} from "./prefer-fixture.ts";

let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(PREFER, []));
const run = (o: PreferRun, limits: Partial<ProgramLimits>, meter = new ProgramWork(), g = GRAPH(), args = argsOf(o), sel = ["choice"]): RunProgramResult =>
  runContextWith(g, args, sel, null, [], [], [], () => true, meter, lowered({ ...PROGRAM_LIMITS, ...limits }));
const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);
const stops = (f: () => unknown) => assert.throws(f, ExecutionLimit);
const basisOf = (o: PreferRun) => itemsOf(retain(preferInputs(o))).basis;
const FINAL: PreferRun = { requests: ["t"], mask: 7, pref: "K" };

describe("Prefer at t, mask 7, K: exact fits and one below on both paths", () => {
  test("run path: 2 instructions, 5 operand rows, 69 occurrences, 47 result nodes; one below each stops", () => {
    const m = new ProgramWork();
    fits(run(FINAL, { operandRows: 5, occurrences: 69, resultNodes: 47 }, m));
    assert.deepEqual([m.executed, m.expressions.executed], [2, 69]);
    stops(() => run(FINAL, { operandRows: 4 }));
    stops(() => run(FINAL, { occurrences: 68 }));
    stops(() => run(FINAL, { resultNodes: 46 }));
    // Mask 1: 29 occurrences; the singleton runs every term and compares nothing.
    const one = new ProgramWork();
    fits(run({ ...FINAL, mask: 1 }, { occurrences: 29 }, one));
    assert.equal(one.expressions.executed, 29);
    stops(() => run({ ...FINAL, mask: 1 }, { occurrences: 28 }));
  });
  test("calculation: the same figures from the Basis alone", () => {
    const inputs = inputsOf(basisOf(FINAL), GRAPH());
    const base = { operandRows: 5, occurrences: 69, resultNodes: 47 };
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputs, base, meter).ok);
    assert.deepEqual([meter.instructions, meter.expression.executed], [2, 69]);
    for (const k of Object.keys(base) as (keyof typeof base)[]) stops(() => calculateLowered(inputs, { ...base, [k]: base[k] - 1 }));
    const one = new CalculationWork();
    assert.ok(calculateLowered(inputsOf(basisOf({ ...FINAL, mask: 1 }), GRAPH()), { occurrences: 29 }, one).ok);
    assert.equal(one.expression.executed, 29);
    stops(() => calculateLowered(inputsOf(basisOf({ ...FINAL, mask: 1 }), GRAPH()), { occurrences: 28 }));
  });
  test("crossings by work done: 30 before grouping, 38 at the winner, 41 at the third verdict, 44 at the third mapping, 46 at a value", () => {
    const inputs = inputsOf(basisOf(FINAL), GRAPH());
    for (const [nodes, executed] of [[30, 0], [38, 24], [41, 42], [44, 54], [46, 60]] as const) {
      const m = new ProgramWork();
      stops(() => run(FINAL, { resultNodes: nodes }, m));
      assert.equal(m.expressions.executed, executed, `run at ${nodes}`);
      const c = new CalculationWork();
      stops(() => calculateLowered(inputs, { resultNodes: nodes }, c));
      assert.equal(c.expression.executed, executed, `calculation at ${nodes}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// A shared allowance crossed in the second child

const PICK_T = ar("0d", ar("0e", ar(ar(tx("key"), KEY_T), ar(tx("winner"), ar("0b", OFFER_ROW)))));
const PICK = clean(program({
  params: PARAMS, instructions: [decl.ins("board", summarize(opd("requests"), opd("offers"), fld("key"), [["winner", FIRST(orderOf(...O_TERMS))]]))],
  outputs: [decl.out("board", PICK_T, opd("board", "rows"))],
}));
const pick = (who: string) => call("pick", [arg("requests", "relation", opd("requests")), arg("offers", "relation", opd("offers")),
  arg("preferred", "value", X.literal("07", bs(who)))], [], ["board"]);
const TWICE = clean(program({
  params: PARAMS.slice(0, 2), imports: [imp("pick", sha(PICK), iface(PARAMS, [], [port("board", PICK_T)]))],
  instructions: [decl.ins("a", pick(K)), decl.ins("b", pick(L))],
  outputs: [decl.out("ka", PICK_T, opd("a", "board")), decl.out("lb", PICK_T, opd("b", "board"))],
}));
// Each call: one value argument (literal, 1) and board's 3 × (2 + 6) = 24: 25, so 50. Each board: type
// 14 (Set, record, key 3, then the winner's Option 1 and offer row 8), requests 5, one reducer 1,
// winner 8: 28, so 56.
describe("a shared allowance crossed in the second child", () => {
  const args = () => [["requests", value(requestsHex(["t"]))], ["offers", value(offersHex(OFFERS))]] as [string, Value][];
  const TG = () => graphOf(TWICE, [PICK]);
  test("occurrences 50 and result nodes 56 fit; one below stops in the second call on both paths", () => {
    const m = new ProgramWork();
    fits(run(FINAL, { occurrences: 50, resultNodes: 56 }, m, TG(), args(), ["ka", "lb"]));
    assert.equal(m.expressions.executed, 50);
    const m2 = new ProgramWork();
    stops(() => run(FINAL, { occurrences: 49 }, m2, TG(), args(), ["ka", "lb"]));
    assert.equal(m2.expressions.executed, 49);
    const m3 = new ProgramWork();
    stops(() => run(FINAL, { resultNodes: 55 }, m3, TG(), args(), ["ka", "lb"]));
    // The second board ran all its terms before its winner crossed: both calls' work is done.
    assert.equal(m3.expressions.executed, 50);
    const p = retain({ selection: () => selectionOf(TWICE, [PICK]), args, answers: ["ka", "lb"], table: () => [] });
    const inputs = inputsOf(itemsOf(p).basis, TG());
    assert.ok(calculateLowered(inputs, { occurrences: 50, resultNodes: 56 }).ok);
    const c = new CalculationWork();
    stops(() => calculateLowered(inputs, { occurrences: 49 }, c));
    assert.equal(c.expression.executed, 49);
    const c2 = new CalculationWork();
    stops(() => calculateLowered(inputs, { resultNodes: 55 }, c2));
    assert.equal(c2.expression.executed, 50);
  });
});

// ---------------------------------------------------------------------------------------------
// Supplied runs: a comparison crossing during a tie, an arithmetic crossing in a later term, growth

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const N = (n: bigint | number): Target => ({ kind: "number", numerator: BigInt(n), denominator: 1n });
const B = (v: boolean): Target => ({ kind: "bool", value: v });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok);
  return r.value;
}
const ROW = record(["g", num], ["k", num]);
const KB = record(["key", num]);
const DECLS = (extra: ParameterDeclaration[] = []): ParameterDeclaration[] => [["K", "relation", set(KB)], ["A", "relation", set(ROW)], ...extra];
const rows = (n: number, group: (i: number) => number) => make(set(ROW), Array.from({ length: n }, (_, i) => [["g", N(group(i))], ["k", N(i)]]));
const keys = (ks: readonly number[]) => make(set(KB), ks.map((k) => [["key", N(k)]]));
const G: unknown[] = ["field", ["row"], "g"];
const K_: unknown[] = ["field", ["row"], "k"];
function supplied(reducers: unknown[], extra: ParameterDeclaration[], bindings: [string, Value][], meter = new ExpressionWork()): SummaryRun {
  const c = checkSummary(["summarize", ["K"], ["A"], G, reducers], DECLS(extra));
  assert.ok(c.ok);
  const r = runSummary(c.summary, bindings, meter);
  assert.ok(r.ok);
  return r.run;
}
function suppliedStops(reducers: unknown[], extra: ParameterDeclaration[], bindings: [string, Value][], meter = new ExpressionWork()) {
  const c = checkSummary(["summarize", ["K"], ["A"], G, reducers], DECLS(extra));
  assert.ok(c.ok);
  assert.throws(() => runSummary(c.summary, bindings, meter), ExecutionLimit);
}

describe("crossings inside the order", () => {
  test("a comparison crossing during a tie: 1,024 tied List(Bool) terms of 1,022 flags fit, 1,025 cross; a singleton never compares", () => {
    // Components: grouping two keys and matching one request cost 1 + 1; each tied term compares a
    // List node and 1,022 Bools: 1,023. 2 + 1,024 × 1,023 = 1,047,554 leaves room for the whole-row
    // tie break (record and two Numbers, 3). The 1,025th term needs 1,023 more than the 1,048,576 allow.
    const flags = make(list(bool), Array.from({ length: 1022 }, () => B(true)));
    const extra: ParameterDeclaration[] = [["p", "value", list(bool)]];
    const order = (t: number) => Array.from({ length: t }, () => [["param", "p"], "asc"]);
    const b = (a: Value): [string, Value][] => [["K", keys([0])], ["A", a], ["p", flags]];
    const two = rows(2, () => 0);
    const r = supplied([["f", ["first", order(1024)]]], extra, b(two));
    assert.deepEqual([r.ordering(0, 0), r.orderStorage().comparisons], [[0, 1], 1]);
    const m = new ExpressionWork();
    suppliedStops([["f", ["first", order(1025)]]], extra, b(two), m);
    // Every term ran on both rows before the comparison crossed: E (field, row) twice and 2 × 1,025 terms.
    assert.equal(m.executed, 2 * 2 + 2 * 1025);
    // One row: the same 1,025 terms run, nothing is compared.
    assert.equal(supplied([["f", ["first", order(1025)]]], extra, b(rows(1, () => 0))).orderStorage().comparisons, 0);
  });

  test("comparison work is shared across fields: two firsts of 513 tied terms cross where 512 fit, and one alone fits", () => {
    // Per field one comparison of two rows: t × 1,023 for the tied terms and 3 for the whole row.
    // 2 + 2 × (512 × 1,023 + 3) = 1,047,560 fits; 2 + 2 × (513 × 1,023 + 3) = 1,049,606 crosses.
    const flags = make(list(bool), Array.from({ length: 1022 }, () => B(true)));
    const extra: ParameterDeclaration[] = [["p", "value", list(bool)]];
    const order = (t: number) => Array.from({ length: t }, () => [["param", "p"], "asc"]);
    const b: [string, Value][] = [["K", keys([0])], ["A", rows(2, () => 0)], ["p", flags]];
    supplied([["a", ["first", order(512)]], ["b", ["first", order(512)]]], extra, b);
    suppliedStops([["a", ["first", order(513)]], ["b", ["first", order(513)]]], extra, b);
    supplied([["a", ["first", order(513)]]], extra, b);
  });

  test("an arithmetic crossing in a later term: X(254) + 1 costs 1,024 units; 1,024 rows fit, the 1,025th crosses after its first term", () => {
    const X254 = make(num, N(256n ** 253n));
    const extra: ParameterDeclaration[] = [["x", "value", num]];
    const order = [[K_, "asc"], [["add", ["param", "x"], ["literal", make(num, N(1))]], "asc"]];
    const b = (n: number): [string, Value][] => [["K", keys([0])], ["A", rows(n, () => 0)], ["x", X254]];
    const r = supplied([["l", ["list", K_, order]]], extra, b(1024));
    assert.equal(r.ordering(0, 0).length, 1024);
    const m = new ExpressionWork();
    suppliedStops([["l", ["list", K_, order]]], extra, b(1025), m);
    // E (field, row) on 1,025 rows; 1,024 rows of V 2, k 2, add 3; then V, k and add with its operands on the last.
    assert.equal(m.executed, 1025 * 2 + 1024 * 7 + 7);
    assert.equal(m.arithmeticUnits, 1024 * 1024);
  });
});

describe("modest growth", () => {
  test("one large group: 4,096 rows, at most g⌈log₂ g⌉ comparisons, one position per row per written order", () => {
    const g = 4096;
    const r = supplied([["l", ["list", K_, [[K_, "desc"]]]], ["f", ["first", [[K_, "desc"]]]]], [], [["K", keys([0])], ["A", rows(g, () => 0)]]);
    const s = r.orderStorage();
    assert.ok(s.comparisons <= 2 * g * 12, String(s.comparisons));
    assert.deepEqual([s.descriptors, s.positions, r.winner(0, 1), r.listProducer(0, 0, 0)], [2, 2 * g, g - 1, g - 1]);
  });
  test("many singleton groups: 2,048 requests each of one row; every term runs once, nothing is compared", () => {
    const n = 2048;
    const m = new ExpressionWork();
    const r = supplied([["f", ["first", [[K_, "desc"]]]]], [], [["K", keys(Array.from({ length: n }, (_, i) => i))], ["A", rows(n, (i) => i)]], m);
    assert.deepEqual([r.orderStorage().comparisons, r.orderStorage().positions], [0, n]);
    // E and the one term, each with field and row: 4 per row.
    assert.equal(m.executed, 4 * n);
  });
  test("many empty orders: 64 first([]) fields over one group of 2,048 rows copy and scan nothing; misses retain nothing", () => {
    const g = 2048;
    const m = new ExpressionWork();
    const reducers = Array.from({ length: 64 }, (_, i) => [`f${String(i).padStart(2, "0")}`, ["first", []]]);
    const r = supplied(reducers, [], [["K", keys([0, 1])], ["A", rows(g, () => 0)]], m);
    // Only E ran, once per row; each field's winner is the group's first position.
    assert.equal(m.executed, 2 * g);
    assert.deepEqual(r.orderStorage(), { descriptors: 128, positions: 0, rowVisits: 0, comparisons: 0 });
    const hit = [0, 1].find((j) => r.request(j) === 0)!;
    assert.deepEqual([r.winner(hit, 0), r.winner(hit, 63), r.winner(1 - hit, 0)], [0, 0, null]);
    assert.deepEqual(r.ordering(1 - hit, 5), []);
    // With the same empty order the list still needs each row once, even beside all 64 winners.
    const mixed = supplied([...reducers, ["items", ["list", K_, []]]], [], [["K", keys([0])], ["A", rows(g, () => 0)]]);
    assert.deepEqual(mixed.orderStorage(), { descriptors: 65, positions: 0, rowVisits: g, comparisons: 0 });
    assert.equal(mixed.listProducer(0, 64, g - 1), g - 1);
  });
});
