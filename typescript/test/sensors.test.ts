// Slice 3.13 (docs/alg2/3-13-sensors.md): exact Number addition, subtraction and division, Time
// minus Time, and one arithmetic allowance of 1,048,576 units per public run shared by all four tags.
//
// Expected rows, decisions, selections, groups, links, octet counts and digests come from
// vectors/alg2/relations.md §§2 and 19, vectors/alg2/values.md "Comparison", spec/alg2/01-values.md
// §1, spec/alg2/07-relations.md §§1–2 and 6 and spec/alg2/05-typed-bytes.md. Every sum, difference
// and quotient is reduced by hand beside its assertion. Every charge is computed by hand from the
// brief's table and the stored widths: the shortest unsigned magnitude in octets, zero taking one.
// Nothing is read back from the witness.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test, type TestContext } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import {
  CheckedExpression,
  checkExpression,
  checkOperation,
  checkSummary,
  checkValues,
  compareValues,
  decodeValue,
  encodeValue,
  ExpressionWork,
  expressionType,
  inspectValue,
  makeValue,
  MAX_ARITHMETIC_UNITS,
  MAX_PRODUCT_UNITS,
  runExpression,
  runOperation,
  runSummary,
  runValues,
  Value,
  ValueWork,
  type Binding,
  type CheckedOperation,
  type OperationRun,
  type ParameterDeclaration,
  type ValueType,
} from "../src/value.ts";

// ---------------------------------------------------------------------------------------------
// Helpers

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const time: Ty = { kind: "time" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });

const B = (value: boolean): Target => ({ kind: "bool", value });
const N = (numerator: bigint | number, denominator: bigint | number = 1n): Target => ({
  kind: "number",
  numerator: BigInt(numerator),
  denominator: BigInt(denominator),
});
const T = (value: string): Target => ({ kind: "text", value });
const Tm = (microseconds: number | bigint): Target => ({ kind: "time", microseconds: BigInt(microseconds) });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });

/** Each input gets a fresh validation meter, so no input draws on another's fraction budget. */
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
const Num = (n: bigint | number, d: bigint | number = 1n): Value => make(num, N(n, d));
const Time = (z: bigint | number): Value => make(time, Tm(z));
const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");
const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

type X = unknown[];
const lit = (v: Value): X => ["literal", v];
const row: X = ["row"];
const param = (name: string): X => ["param", name];
const field = (e: unknown, selector: string | number): X => ["field", e, selector];
const rec = (...fields: [string, unknown][]): X => ["record", fields];
const bin = (tag: string, e: unknown, f: unknown): X => [tag, e, f];
const add = (e: unknown, f: unknown): X => ["add", e, f];
const sub = (e: unknown, f: unknown): X => ["sub", e, f];
const mul = (e: unknown, f: unknown): X => ["mul", e, f];
const div = (e: unknown, f: unknown): X => ["div", e, f];
const and = (e: unknown, f: unknown): X => ["and", e, f];
const ifThen = (c: unknown, a: unknown, b: unknown): X => ["if", c, a, b];
const someOf = (e: unknown): X => ["some", e];
const caseOf = (o: unknown, absent: unknown, name: string, present: unknown): X => ["case", o, absent, name, present];
const local = (name: string): X => ["local", name];

const TRUE = make(bool, B(true));
const FALSE = make(bool, B(false));

function checked(e: unknown, rowTy: Ty | undefined, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedExpression {
  const r = checkExpression(e, rowTy, params, m);
  assert.ok(r.ok, "expected the expression to check");
  return r.expression;
}
function invalidProgram(e: unknown, rowTy: Ty | undefined, params: readonly ParameterDeclaration[], message?: string) {
  assert.deepEqual(checkExpression(e, rowTy, params), { ok: false, reason: "invalid-program" }, message);
}
function run(e: CheckedExpression, current: Value | undefined, bindings: readonly Binding[], m?: ExpressionWork): Value {
  const r = runExpression(e, current, bindings, m);
  assert.ok(r.ok, "expected the expression to run");
  return r.value;
}
/** Check and run a closed expression on a fresh or given run meter. */
function evaluate(e: unknown, m?: ExpressionWork): Value {
  return run(checked(e, undefined, []), undefined, [], m);
}
function stops(e: unknown, m: ExpressionWork) {
  const c = checked(e, undefined, []);
  assert.throws(() => runExpression(c, undefined, [], m), ExecutionLimit);
}
function checkedOp(item: unknown, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedOperation {
  const r = checkOperation(item, params, m);
  assert.ok(r.ok, "expected the operation to check");
  return r.operation;
}
function ran(op: CheckedOperation, bindings: readonly Binding[], m?: ExpressionWork): OperationRun {
  const r = runOperation(op, bindings, m);
  assert.ok(r.ok, "expected the operation to run");
  return r.run;
}
function same(a: Value, b: Value, message?: string) {
  assert.deepEqual(compareValues(a, b), { ok: true, order: "equal" }, message);
}
function expectDigest(v: Value, octets: number, digest: string, message?: string) {
  const encoded = encodeValue(v);
  assert.equal(encoded.bytes.length, octets, message);
  assert.equal(hex(encoded.digest), digest, message);
  assert.equal(sha256(encoded.bytes), digest, message);
}
/** The exact numerator and denominator of a Number, as the encoder spells them. */
function pair(v: Value): [bigint, bigint] {
  const shown = inspectValue(v).value as { numerator: bigint; denominator: bigint };
  return [shown.numerator, shown.denominator];
}
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));
function report(t: TestContext, name: string, m: ExpressionWork, extra = "") {
  t.diagnostic(`${name}:${extra} ${json(m.toJSON())}`);
}
const range = (n: number, from = 0) => Array.from({ length: n }, (_, i) => from + i);
const timed = <R>(f: () => R): [R, number] => {
  const start = performance.now();
  const out = f();
  return [out, performance.now() - start];
};

/** X(w) = 256^(w−1): the smallest magnitude of width w. */
const X = (w: number): bigint => 256n ** BigInt(w - 1);

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}
/** n/d for a positive d, reduced by the test itself before makeValue checks it. */
function ratio(n: bigint, d: bigint): Value {
  const g = gcd(n, d);
  return Num(n / g, d / g);
}

/** Arithmetic units of one run of a closed expression. */
function units(e: unknown): number {
  const m = new ExpressionWork();
  evaluate(e, m);
  return m.arithmeticUnits;
}
/** The widths of a Number, read through the charge of × 1: a + b + (a + 1)(b + 1). */
function widthCharge(a: number, b: number): number {
  return a + b + (a + 1) * (b + 1);
}

// ---------------------------------------------------------------------------------------------
// relations.md §19: are the sensors within tolerance?

// u = 1/50 and ε = 1/2^60. 25·2^60 is the common denominator of u, ε and every seconds value
// below that involves ε: 1/50 = 2^59/(25·2^60) and ε = 25/(25·2^60).
const P60 = 2n ** 60n;
const P59 = 2n ** 59n;
const DEN = 25n * P60;
// d: 51/50 + ε = (51·2^59 + 25)/(25·2^60). The numerator is odd and 51·2^59 + 25 ≡ 1·3 + 0 = 3
// mod 5 (2^59 ≡ 2^3 = 3 mod 5), so the pair is reduced.
const D_SECONDS: [bigint, bigint] = [51n * P59 + 25n, DEN];
// e: 49/50 − ε = (49·2^59 − 25)/(25·2^60). Odd, and 4·3 − 0 = 12 ≡ 2 mod 5: reduced.
const E_SECONDS: [bigint, bigint] = [49n * P59 - 25n, DEN];
// u + ε = (2^59 + 25)/(25·2^60). Odd, and 3 + 0 ≡ 3 mod 5: reduced.
const U_EPS: [bigint, bigint] = [P59 + 25n, DEN];

const READING = record(["id", text], ["ms", num], ["seconds", num]);
const READINGS = set(READING);
const reading = (id: string, ms: number, seconds: Target) => [["id", T(id)], ["ms", N(ms)], ["seconds", seconds]];
const TABLE: Record<string, unknown> = {
  a: reading("a", 1000, N(49, 50)),
  b: reading("b", 1000, N(1)),
  c: reading("c", 1000, N(51, 50)),
  d: reading("d", 1000, N(...D_SECONDS)),
  e: reading("e", 1000, N(...E_SECONDS)),
  f: reading("f", 0, N(0)),
  g: reading("g", 0, N(1)),
  h: reading("h", 2000, N(51, 25)),
};
const IDS = ["a", "b", "c", "d", "e", "f", "g", "h"];
const INPUT = () => make(READINGS, IDS.map((id) => TABLE[id]));
// Delivered reversed with c repeated: the same distinct inputs.
const DELIVERED = () => make(READINGS, [...[...IDS].reverse().map((id) => TABLE[id]), TABLE.c]);

// The projection. B and Δ are expanded afresh at each use, with literals for 1/1000 and u = 1/50.
const THOUSANDTH = Num(1, 1000);
const U = Num(1, 50);
const baseline = (): X => mul(field(row, "ms"), lit(THOUSANDTH));
const delta = (): X => sub(field(row, "seconds"), baseline());
const PROJECTION = rec(
  ["delta", delta()],
  ["id", field(row, "id")],
  ["margin", mul(baseline(), lit(U))],
  ["relative", div(delta(), baseline())],
);
const DIFF = record(["delta", num], ["id", text], ["margin", num], ["relative", option(num)]);
const DIFFS = set(DIFF);
const PROJECT_ITEM = ["project", ["r"], PROJECTION];
const PROJECT_DECLS: ParameterDeclaration[] = [["r", "relation", READINGS]];

// The two filters, conditions in the order the vector gives them.
const margin = () => field(row, "margin");
const deltaField = () => field(row, "delta");
const ZERO = Num(0);
const INCLUSIVE = and(and(bin("gt", margin(), lit(ZERO)), bin("ge", add(deltaField(), margin()), lit(ZERO))), bin("le", deltaField(), margin()));
const STRICT = and(and(bin("gt", margin(), lit(ZERO)), bin("gt", add(deltaField(), margin()), lit(ZERO))), bin("lt", deltaField(), margin()));
const FILTER_DECLS: ParameterDeclaration[] = [["d", "relation", DIFFS]];

// Expand relative, then project the expanded value to {ratio}.
const EXPAND_ITEM = ["expand", ["d"], field(row, "relative")];
const EXPANDED = record(["left", DIFF], ["value", num]);
const RATIO_ITEM = ["project", ["x"], rec(["ratio", field(row, "value")])];
const RATIO = record(["ratio", num]);

// The plans are checked once and reused for every run below.
const PROJECT = checkedOp(PROJECT_ITEM, PROJECT_DECLS);
const INCLUSIVE_OP = checkedOp(["where", ["d"], INCLUSIVE], FILTER_DECLS);
const STRICT_OP = checkedOp(["where", ["d"], STRICT], FILTER_DECLS);
const EXPAND = checkedOp(EXPAND_ITEM, FILTER_DECLS);
const RATIOS = checkedOp(RATIO_ITEM, [["x", "relation", set(EXPANDED)]]);

const DIGEST19 = {
  input: "5e5740013fe26a100a03cf5e82b9fd820503dd3f2ab3cdd50a523834dda6d1da",
  differences: "4a49fd02c557d746bdc543329dc9e7800deac3d498feee56926b52b7f26e1240",
  inclusive: "2c4e628b47b544f0cc60dc4578f60a021aa79a33ccbe7f3b19aff7db8df8ccb1",
  strict: "9e2e982950ed7d3d6910a3d3c7b6866cb35c810e9739b665cecadcf6a02b46fa",
  emptyDifferences: "f630468a0c30f374f675bbd45af83ae455835cc8a385c19403589ae2f1bebab4",
  expanded: "48c580961b66f18dfb9d87b430ac2cd211c911fd51dbc4f5ccb46d1ebb9094c1",
  ratios: "8909018ff1d1c588bc4272124d5511d3b9dad23dd227df102456d700582891f3",
  noneOfNumber: "a6062d06700ebb1b2d6c69a7e1f72f1ed1ab175874f5970ab0b9f55a7670d46d",
  someZero: "4617f51ca98cac6f41682c54a3a932797b0c0c4b858a8da80c93c1389be51a72",
  someMinusHalf: "d4ff9cfd902eccdca62911520775f0ec34e4b881463384926a423d86640c81c2",
  timeDifference: "2ccdf5aa36098a07ed9d78f04aefb91031c8187dd22c52347fd473aa27b4f7f4",
};

// The projected rows in whole-row order: delta first, then id. The expected values are built from
// the table above by hand. B = ms/1000: 1 for a–e, 0 for f and g, 2 for h. Δ = seconds − B:
// a −1/50, b 0, c 1/50, d u+ε, e −(u+ε), f 0, g 1, h 51/25 − 2 = 1/25 = 2u. margin = B·u.
// relative = Δ/B: None where B = 0 (f, g), Δ for a–e, and (1/25)/2 = 1/50 = u for h.
const someN = (n: bigint | number, d: bigint | number = 1n) => some(N(n, d));
const diffRow = (dl: Target, id: string, mg: Target, rel: unknown) => [["delta", dl], ["id", T(id)], ["margin", mg], ["relative", rel]];
const DIFF_ROWS = [
  diffRow(N(-U_EPS[0], U_EPS[1]), "e", N(1, 50), someN(-U_EPS[0], U_EPS[1])),
  diffRow(N(-1, 50), "a", N(1, 50), someN(-1, 50)),
  diffRow(N(0), "b", N(1, 50), someN(0)),
  diffRow(N(0), "f", N(0), none),
  diffRow(N(1, 50), "c", N(1, 50), someN(1, 50)),
  diffRow(N(...U_EPS), "d", N(1, 50), someN(...U_EPS)),
  diffRow(N(1, 25), "h", N(1, 25), someN(1, 50)),
  diffRow(N(1), "g", N(0), none),
];
// Input positions count from zero in the distinct input set, which sorts by id: a = 0 … h = 7.
const DIFF_SOURCES = [4, 0, 1, 5, 2, 3, 7, 6];

// Arithmetic per input row, from the brief's table. 1/1000 has widths 1 and 2, u has 1 and 1.
// B = ms × 1/1000: 1000 and 2000 are two octets, so 2·1 + 1·2 + 3·3 = 13; 0 is one: 1 + 2 + 2·3 = 9.
// Every B is n/1 with a one-octet n. margin = B × u: 1 + 1 + 2·2 = 6.
// Each row has four B and one margin product: 4·13 + 6 = 58 for a–e and h, 4·9 + 6 = 42 for f, g.
// mul units: 6·58 + 2·42 = 432.
// Δ = seconds − B. For one-octet seconds and B: W = max(2,2) + 1 = 3, 1 + 1 + 1 + 3 + 3·2 = 12.
// For d and e the seconds are 9 and 9 octets (51·2^59 and 49·2^59 exceed 2^64, 25·2^60 too):
// W = max(10,10) + 1 = 11, 9 + 9 + 9 + 11 + 11·10 = 148. Two Δ per row: 2·(6·12 + 2·148) = 736.
// relative = Δ / B. For one-octet Δ and B ≠ 0: 1 + 1 + 2·2 = 6 (a, b, c, h). For d and e,
// Δ = ±(2^59 + 25)/(25·2^60), widths 8 and 9 over 1/1: 8 + 9 + 9·10 = 107. B = 0: 1 (f, g).
// div units: 4·6 + 2·107 + 2 = 240. Total 432 + 736 + 240 = 1,408.
const MUL_UNITS = 432;
const TOTAL_UNITS = 1408;

describe("relations.md §19: are the sensors within tolerance?", () => {
  test("the projection: 28 occurrences, declared types, no arithmetic at check time", () => {
    // delta: sub, field, row and B (mul, field, row, literal): 7. id: field, row: 2. margin: mul,
    // B and a literal: 6. relative: div, Δ and B: 1 + 7 + 4 = 12. The record: 1. 28 in all.
    const cm = new ExpressionWork();
    const op = checkedOp(PROJECT_ITEM, PROJECT_DECLS, cm);
    assert.equal(op.kind, "project");
    assert.equal(cm.checked, 28);
    assert.equal(cm.executed, 0);
    assert.equal(cm.arithmeticUnits, 0);
    assert.equal(cm.productUnits, 0);
    const e = checked(PROJECTION, READING, []);
    assert.deepEqual(expressionType(e), DIFF);
    assert.deepEqual(expressionType(checked(div(delta(), baseline()), READING, [])), option(num));
    assert.deepEqual(expressionType(checked(delta(), READING, [])), num);
  });

  test("differences: rows, links, 28 per input, 432 mul units and 1,408 in all", (t) => {
    const input = INPUT();
    expectDigest(input, 185, DIGEST19.input, "input");
    const m = new ExpressionWork();
    const r = ran(PROJECT, [["r", input]], m);
    assert.equal(m.checked, 0);
    assert.equal(m.executed, 28 * 8, "28 per distinct input");
    assert.equal(m.productUnits, MUL_UNITS);
    assert.equal(m.arithmeticUnits, TOTAL_UNITS);
    same(r.result, make(DIFFS, DIFF_ROWS));
    expectDigest(r.result, 252, DIGEST19.differences, "differences");
    DIFF_ROWS.forEach((d, i) => same(r.resultRow(i), make(DIFF, d), `row ${i}`));
    const l = r.links();
    assert.ok(l.kind === "project");
    assert.deepEqual(l.contributors, DIFF_SOURCES.map((s) => [s]));
    DIFF_SOURCES.forEach((s, i) => same(r.inputRow(s), make(READING, TABLE[IDS[s]!]), `input ${i}`));
    report(t, "differences", m);
  });

  test("d and e differ from c and a only beyond binary64 on seconds", () => {
    assert.equal(Number(D_SECONDS[0]) / Number(D_SECONDS[1]), 51 / 50);
    assert.equal(Number(E_SECONDS[0]) / Number(E_SECONDS[1]), 49 / 50);
    // u + ε = 576460752303423513/28823037615171174400, its denominator above 2^64.
    assert.deepEqual(U_EPS, [576460752303423513n, 28823037615171174400n]);
    assert.ok(U_EPS[1] > 2n ** 64n);
    // The exact differences still separate them.
    same(evaluate(sub(lit(Num(...D_SECONDS)), lit(Num(51, 50)))), Num(1n, P60));
    same(evaluate(sub(lit(Num(49, 50)), lit(Num(...E_SECONDS)))), Num(1n, P60));
  });

  test("reversed and repeated delivery give the same rows and links", () => {
    const first = ran(PROJECT, [["r", INPUT()]]);
    const delivered = DELIVERED();
    expectDigest(delivered, 185, DIGEST19.input, "the same distinct inputs");
    const again = ran(PROJECT, [["r", delivered]]);
    assert.deepEqual(again.links(), first.links());
    expectDigest(again.result, 252, DIGEST19.differences);
    const twice = ran(PROJECT, [["r", delivered]]);
    assert.deepEqual(twice.links(), first.links());
  });

  // Inclusive: and(and(gt(margin,0), ge(add(delta,margin),0)), le(delta,margin)).
  // Executed per row: both ands and gt (with field, row, literal) are 6; ge, add, two fields with
  // rows and the literal add 7; le with two fields and rows adds 5. A false gt stops at 6, a false
  // ge at 13, else 18. add(delta, margin): for one-octet operands 12; for d and e, delta has widths
  // 8 and 9 over margin 1/50: W = max(9, 10) + 1 = 11, 8 + 9 + 9 + 11 + 11·10 = 147.
  // The add runs where margin > 0: e, a, b, c, d, h: 4·12 + 2·147 = 342 units.
  const filters = [
    {
      name: "inclusive", op: () => INCLUSIVE_OP, kept: [1, 2, 4, 6], ids: ["a", "b", "c", "h"],
      decisions: [false, true, true, false, true, false, true, false],
      // e 13 (−ε ≥ 0 fails), a, b 18, f 6, c, d, h 18, g 6.
      executed: 13 + 18 + 18 + 6 + 18 + 18 + 18 + 6, octets: 132, digest: DIGEST19.inclusive,
    },
    {
      name: "strict", op: () => STRICT_OP, kept: [2], ids: ["b"],
      decisions: [false, false, true, false, false, false, false, false],
      // e 13, a 13 (0 > 0 fails), b 18, f 6, c 18 (u < u fails), d 18, h 18, g 6.
      executed: 13 + 13 + 18 + 6 + 18 + 18 + 18 + 6, octets: 84, digest: DIGEST19.strict,
    },
  ];
  for (const v of filters) {
    test(`${v.name}: decisions, kept positions and their inputs`, (t) => {
      const diffs = ran(PROJECT, [["r", INPUT()]]);
      const m = new ExpressionWork();
      const r = ran(v.op(), [["d", diffs.result]], m);
      const l = r.links();
      assert.ok(l.kind === "where");
      assert.deepEqual(l.decisions, v.decisions);
      assert.deepEqual(l.kept, v.kept);
      expectDigest(r.result, v.octets, v.digest, v.name);
      same(r.result, make(DIFFS, v.kept.map((p) => DIFF_ROWS[p])));
      assert.equal(m.executed, v.executed);
      assert.equal(m.arithmeticUnits, 342);
      assert.equal(m.productUnits, 0);
      // Back through the projection to the supplied readings.
      const pl = diffs.links();
      assert.ok(pl.kind === "project");
      assert.deepEqual(v.kept.map((p) => IDS[pl.contributors[p]![0]!]), v.ids);
      report(t, v.name, m);
    });
  }

  test("exactly at tolerance: a, c and h pass only the inclusive test; d, e neither; f is excluded by the margin", () => {
    const diffs = ran(PROJECT, [["r", INPUT()]]);
    const inc = ran(INCLUSIVE_OP, [["d", diffs.result]]).links();
    const str = ran(STRICT_OP, [["d", diffs.result]]).links();
    assert.ok(inc.kind === "where" && str.kind === "where");
    const ids = ["e", "a", "b", "f", "c", "d", "h", "g"];
    const boundary = ids.filter((_, i) => inc.decisions[i] && !str.decisions[i]);
    assert.deepEqual(boundary, ["a", "c", "h"]);
    assert.deepEqual(ids.filter((_, i) => !inc.decisions[i] && !str.decisions[i]), ["e", "f", "d", "g"]);
    // At f, delta = 0 and margin = 0: without the margin check both inequalities hold.
    const loose = checkedOp(["where", ["d"], and(bin("ge", add(deltaField(), margin()), lit(ZERO)), bin("le", deltaField(), margin()))], FILTER_DECLS);
    const ll = ran(loose, [["d", diffs.result]]).links();
    assert.ok(ll.kind === "where");
    assert.equal(ll.decisions[3], true, "f passes without the positive margin");
  });

  test("a present zero and two absent ratios: expand relative, then project the ratios", (t) => {
    const diffs = ran(PROJECT, [["r", INPUT()]]);
    const em = new ExpressionWork();
    const x = ran(EXPAND, [["d", diffs.result]], em);
    assert.equal(em.executed, 2 * 8);
    assert.equal(em.arithmeticUnits, 0);
    expectDigest(x.result, 312, DIGEST19.expanded, "expanded");
    // e, a, b, c, d, h: each whole projected row in left and the selected Number in value.
    const kept = [0, 1, 2, 4, 5, 6];
    const values: Target[] = [N(-U_EPS[0], U_EPS[1]), N(-1, 50), N(0), N(1, 50), N(...U_EPS), N(1, 50)];
    same(x.result, make(set(EXPANDED), kept.map((p, i) => [["left", DIFF_ROWS[p]], ["value", values[i]]])));
    const l = x.links();
    assert.ok(l.kind === "expand");
    assert.deepEqual(l.ranges, [[0, 1], [1, 2], [2, 3], [3, 3], [3, 4], [4, 5], [5, 6], [6, 6]]);
    assert.deepEqual(l.sources, kept.map((p) => [p, null]));
    // The selections at f and g are None with empty ranges. At b, Some(0) gives a row.
    same(x.selection(3), make(option(num), none), "f");
    same(x.selection(7), make(option(num), none), "g");
    same(x.selection(2), make(option(num), someN(0)), "b");
    same(x.resultRow(2), make(EXPANDED, [["left", DIFF_ROWS[2]], ["value", N(0)]]));
    // The five distinct ratios.
    const rm = new ExpressionWork();
    const ratios = ran(RATIOS, [["x", x.result]], rm);
    assert.equal(rm.executed, 3 * 6);
    expectDigest(ratios.result, 101, DIGEST19.ratios, "ratios");
    same(ratios.result, make(set(RATIO), values.slice(0, 5).map((v) => [["ratio", v]])));
    const rl = ratios.links();
    assert.ok(rl.kind === "project");
    assert.deepEqual(rl.contributors, [[0], [1], [2], [3, 5], [4]]);
    // Follow [3, 5] back: expanded 3 and 5 are projected positions 4 and 6, inputs c (2) and h (7).
    const projected = rl.contributors[3]!.map((p) => x.expansionSource(p)[0]);
    assert.deepEqual(projected, [4, 6]);
    const pl = diffs.links();
    assert.ok(pl.kind === "project");
    assert.deepEqual(projected.map((p) => pl.contributors[p]), [[2], [7]]);
    // The repeated delivery of c has no extra position.
    const repeated = ran(PROJECT, [["r", DELIVERED()]]);
    const rx = ran(EXPAND, [["d", repeated.result]]);
    assert.deepEqual(ran(RATIOS, [["x", rx.result]]).links(), rl);
    report(t, "expand relative", em);
  });

  test("the checked plans on empty input and after a change of inputs", () => {
    const first = ran(PROJECT, [["r", INPUT()]]);
    const before = first.links();
    const em = new ExpressionWork();
    const empty = ran(PROJECT, [["r", make(READINGS, [])]], em);
    expectDigest(empty.result, 70, DIGEST19.emptyDifferences, "empty differences");
    assert.equal(empty.resultSize, 0);
    assert.equal(em.executed, 0);
    assert.equal(em.arithmeticUnits, 0);
    const ex = ran(EXPAND, [["d", empty.result]]);
    assert.equal(ex.inputSize, 0, "no selections");
    assert.throws(() => ex.selection(0), RangeError);
    assert.equal(ran(INCLUSIVE_OP, [["d", empty.result]]).resultSize, 0);
    // Changed inputs: only h, with its seconds now 2. Δ = 0, so relative is Some(0).
    const changed = ran(PROJECT, [["r", make(READINGS, [reading("h", 2000, N(2))])]]);
    same(changed.resultRow(0), make(DIFF, diffRow(N(0), "h", N(1, 25), someN(0))));
    // The first run is intact.
    assert.deepEqual(first.links(), before);
    expectDigest(first.result, 252, DIGEST19.differences);
    // An omitted relation fails binding before the run.
    const m = new ExpressionWork();
    assert.deepEqual(runOperation(PROJECT, [], m), { ok: false, reason: "invalid-binding" });
    assert.equal(m.executed, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// Signed and optional results: relations.md §§2 and 19, values.md "Comparison", evidence 2

// Octets. The standalone prefix is 29 (array head, "rhizomatic.value", 2, "preview.1").
// None of Number: type 82 0b 01 (3) and payload 80 (1): 33. Some(0): payload 81 82 00 01 (4): 36.
// Some(−1/2): 81 82 20 02: 36. Number(2^64+1): type 01 (1) and 82, c2 49 and nine octets, 01 (13): 43.
describe("signed and optional results", () => {
  test("division: None only for a zero divisor; Some(0) is present", () => {
    const noneN = make(option(num), none);
    const cases: [string, unknown, Value][] = [
      ["0 / 0", div(lit(Num(0)), lit(Num(0))), noneN],
      ["1 / 0", div(lit(Num(1)), lit(Num(0))), noneN],
      ["0 / −2", div(lit(Num(0)), lit(Num(-2))), make(option(num), someN(0))],
      ["1 / −2", div(lit(Num(1)), lit(Num(-2))), make(option(num), someN(-1, 2))],
      ["0 / 1", div(lit(Num(0)), lit(Num(1))), make(option(num), someN(0))],
      // (−3/4) / (−9/8) = 24/36 = 2/3.
      ["−3/4 / −9/8", div(lit(Num(-3, 4)), lit(Num(-9, 8))), make(option(num), someN(2, 3))],
      // (5/6) / (−10/9) = 45/−60 = −3/4.
      ["5/6 / −10/9", div(lit(Num(5, 6)), lit(Num(-10, 9))), make(option(num), someN(-3, 4))],
    ];
    for (const [name, e, expected] of cases) {
      const v = evaluate(e);
      same(v, expected, name);
      assert.deepEqual(encodeValue(v).bytes, encodeValue(expected).bytes, name);
    }
    expectDigest(evaluate(div(lit(Num(0)), lit(Num(0)))), 33, DIGEST19.noneOfNumber, "None of Number");
    expectDigest(evaluate(div(lit(Num(1)), lit(Num(0)))), 33, DIGEST19.noneOfNumber, "1 / 0");
    expectDigest(evaluate(div(lit(Num(0)), lit(Num(-2)))), 36, DIGEST19.someZero, "Some(0)");
    expectDigest(evaluate(div(lit(Num(1)), lit(Num(-2)))), 36, DIGEST19.someMinusHalf, "Some(−1/2)");
    // A zero divisor costs one unit; 0 / −2 costs 1·1 + 1·1 + 2·2 = 6.
    assert.equal(units(div(lit(Num(0)), lit(Num(0)))), 1);
    assert.equal(units(div(lit(Num(0)), lit(Num(-2)))), 6);
  });

  test("−1 × 1/2 has numerator −1 and denominator 2, the same rational as 1 / −2 without the Option", () => {
    const p = evaluate(mul(lit(Num(-1)), lit(Num(1, 2))));
    assert.deepEqual(pair(p), [-1n, 2n]);
    same(p, Num(-1, 2));
    const q = evaluate(div(lit(Num(1)), lit(Num(-2))));
    const opened = evaluate(caseOf(lit(q), lit(Num(7)), "x", local("x")));
    assert.deepEqual(pair(opened), [-1n, 2n]);
    assert.deepEqual(encodeValue(opened).bytes, encodeValue(p).bytes);
  });

  test("subtraction takes the right from the left; both signs on each side", () => {
    const cases: [string, unknown, [bigint, bigint]][] = [
      // values.md "rational": 2/10 is the exact value 1/5. 1/10 + 2/10 = 3/10.
      ["1/10 + 2/10", add(lit(Num(1, 10)), lit(Num(1, 5))), [3n, 10n]],
      ["3 − 5", sub(lit(Num(3)), lit(Num(5))), [-2n, 1n]],
      ["5 − 3", sub(lit(Num(5)), lit(Num(3))), [2n, 1n]],
      ["−3 + 5", add(lit(Num(-3)), lit(Num(5))), [2n, 1n]],
      ["3 + −5", add(lit(Num(3)), lit(Num(-5))), [-2n, 1n]],
      ["−3 + −5", add(lit(Num(-3)), lit(Num(-5))), [-8n, 1n]],
      ["−3 − 5", sub(lit(Num(-3)), lit(Num(5))), [-8n, 1n]],
      ["3 − −5", sub(lit(Num(3)), lit(Num(-5))), [8n, 1n]],
      ["−3 − −5", sub(lit(Num(-3)), lit(Num(-5))), [2n, 1n]],
      // 1/6 − 2/3 = 1/6 − 4/6 = −3/6 = −1/2.
      ["1/6 − 2/3", sub(lit(Num(1, 6)), lit(Num(2, 3))), [-1n, 2n]],
      // −1/6 + 2/3 = 3/6 = 1/2.
      ["−1/6 + 2/3", add(lit(Num(-1, 6)), lit(Num(2, 3))), [1n, 2n]],
      ["−1/2 + 1/2", add(lit(Num(-1, 2)), lit(Num(1, 2))), [0n, 1n]],
      ["7/9 − 7/9", sub(lit(Num(7, 9)), lit(Num(7, 9))), [0n, 1n]],
      ["255 + 1", add(lit(Num(255)), lit(Num(1))), [256n, 1n]],
    ];
    for (const [name, e, expected] of cases) {
      const v = evaluate(e);
      assert.deepEqual(pair(v), expected, name);
      assert.ok(expected[1] > 0n);
      same(v, Num(...expected), name);
    }
    // values.md: 1/10 + 2/10 equals 3/10.
    same(evaluate(bin("eq", add(lit(Num(1, 10)), lit(Num(1, 5))), lit(Num(3, 10)))), TRUE);
  });

  test("Time minus Time: signed microseconds, 2^64 + 1 and −3", () => {
    const big = evaluate(sub(lit(Time(2n ** 64n)), lit(Time(-1))));
    assert.deepEqual(pair(big), [2n ** 64n + 1n, 1n]);
    expectDigest(big, 43, DIGEST19.timeDifference, "Time difference 2^64+1");
    assert.deepEqual(expressionType(checked(sub(lit(Time(0)), lit(Time(0))), undefined, [])), num);
    // values.md: Time(−1) − Time(2) equals Number(−3). relations.md §2: Time(−3) − Time(4) is −7.
    same(evaluate(bin("eq", sub(lit(Time(-1)), lit(Time(2))), lit(Num(-3)))), TRUE);
    same(evaluate(sub(lit(Time(-3)), lit(Time(4)))), Num(-7));
    same(evaluate(sub(lit(Time(4)), lit(Time(-3)))), Num(7));
    // Widths: 2^64 is nine octets, −1 one: max + 1 = 10.
    assert.equal(units(sub(lit(Time(2n ** 64n)), lit(Time(-1)))), 10);
    // The difference 2^64 + 1 has widths 9 and 1, seen through × 1.
    const m = new ExpressionWork();
    evaluate(mul(sub(lit(Time(2n ** 64n)), lit(Time(-1))), lit(Num(1))), m);
    assert.equal(m.productUnits, widthCharge(9, 1));
  });

  test("a carry at 255 + 1 and widths after reduction, seen by subsequent use", () => {
    // 255 + 1: widths 1,1,1,1, W = 3: 12. The sum 256 is two octets: × 1 costs widthCharge(2, 1) = 9.
    const m = new ExpressionWork();
    evaluate(mul(add(lit(Num(255)), lit(Num(1))), lit(Num(1))), m);
    assert.equal(m.arithmeticUnits, 12 + widthCharge(2, 1));
    // 1/6 + 1/3 = 1/2: reduced, widths 1 and 1.
    const r = new ExpressionWork();
    evaluate(mul(add(lit(Num(1, 6)), lit(Num(1, 3))), lit(Num(1))), r);
    assert.equal(r.productUnits, widthCharge(1, 1));
    // 256/255 − 1/255 = 1. The cross products give 65,025/65,025 before reduction.
    const s = new ExpressionWork();
    evaluate(mul(sub(lit(Num(256, 255)), lit(Num(1, 255))), lit(Num(1))), s);
    assert.equal(s.productUnits, widthCharge(1, 1));
    // A quotient opened by case: (1/256) / (1/256) = 1, one octet each.
    const q = new ExpressionWork();
    evaluate(mul(caseOf(div(lit(Num(1, 256)), lit(Num(1, 256))), lit(Num(0)), "x", local("x")), lit(Num(1))), q);
    assert.equal(q.productUnits, widthCharge(1, 1));
  });

  test("large cancellation: the whole charge is reserved and the result is 0/1", () => {
    // X(100)/(X(50)+1) − X(100)/(X(50)+1): a = c = 100, b = d = 50, W = 151.
    // 100·50 + 50·100 + 50·50 + 151 + 151·100 = 27,751. The result 0 is one octet over one.
    const big = Num(X(100), X(50) + 1n);
    const m = new ExpressionWork();
    const v = evaluate(mul(sub(lit(big), lit(big)), lit(Num(1))), m);
    assert.deepEqual(pair(v), [0n, 1n]);
    assert.equal(m.arithmeticUnits, 27_751 + widthCharge(1, 1));
    assert.equal(m.productUnits, widthCharge(1, 1));
    const n = new ExpressionWork();
    evaluate(add(lit(big), lit(Num(-X(100), X(50) + 1n))), n);
    assert.equal(n.arithmeticUnits, 27_751);
  });

  test("a quotient opened by case and by expand; dividing 0 by 0 expands to zero rows", () => {
    // By case: None takes the absent arm.
    same(evaluate(caseOf(div(lit(Num(3)), lit(Num(0))), lit(Num(-1)), "x", local("x"))), Num(-1));
    same(evaluate(caseOf(div(lit(Num(3)), lit(Num(4))), lit(Num(-1)), "x", local("x"))), Num(3, 4));
    // By expand over v = 0, 2, −2: 1/v gives None, 1/2 and −1/2.
    const V = record(["v", num]);
    const op = checkedOp(["expand", ["A"], div(lit(Num(1)), field(row, "v"))], [["A", "relation", set(V)]]);
    const r = ran(op, [["A", make(set(V), [[["v", N(0)]], [["v", N(2)]], [["v", N(-2)]]])]]);
    // Input order: −2, 0, 2.
    const l = r.links();
    assert.ok(l.kind === "expand");
    assert.deepEqual(l.ranges, [[0, 1], [1, 1], [1, 2]]);
    same(r.result, make(set(record(["left", V], ["value", num])), [
      [["left", [["v", N(-2)]]], ["value", N(-1, 2)]],
      [["left", [["v", N(2)]]], ["value", N(1, 2)]],
    ]));
    same(r.selection(1), make(option(num), none));
    // relations.md §2: divide Number 0 by 0, then expand: zero rows.
    const zero = checkedOp(["expand", ["A"], div(lit(Num(0)), lit(Num(0)))], [["A", "relation", set(V)]]);
    const z = ran(zero, [["A", make(set(V), [[["v", N(1)]]])]]);
    assert.equal(z.resultSize, 0);
    same(z.selection(0), make(option(num), none));
  });

  test("results in keys, Targets and typed bytes", () => {
    // 1/2 + 1/4 on the left meets 1 − 1/4 on the right.
    const I = record(["i", num]);
    const rows = make(set(I), [[["i", N(0)]]]);
    const join = checkedOp(["join", ["a"], ["b"], add(lit(Num(1, 2)), lit(Num(1, 4))), sub(lit(Num(1)), lit(Num(1, 4)))], [
      ["a", "relation", set(I)],
      ["b", "relation", set(I)],
    ]);
    const j = ran(join, [["a", rows], ["b", rows]]);
    assert.equal(j.resultSize, 1);
    same(j.leftKey(0), Num(3, 4));
    const injected = evaluate(rec(["t", ["inject", 1, sub(lit(Num(1)), lit(Num(1, 4)))]]));
    same(injected, make(record(["t", { kind: "target" }]), [["t", N(3, 4)]]));
    const q = evaluate(div(lit(Num(3)), lit(Num(4))));
    const decoded = decodeValue(encodeValue(q).bytes);
    assert.ok(decoded.ok);
    same(decoded.value, make(option(num), someN(3, 4)));
    // values: two roots give the same reduced row and both positions are kept.
    const c = checkValues(["values", record(["p", num]), [rec(["p", add(lit(Num(1, 4)), lit(Num(1, 4)))]), rec(["p", sub(lit(Num(1)), lit(Num(1, 2)))])]], []);
    assert.ok(c.ok);
    const v = runValues(c.values, []);
    assert.ok(v.ok);
    assert.equal(v.run.resultSize, 1);
    assert.deepEqual(v.run.contributors(0), [0, 1]);
  });
});

describe("refusals before binding and execution", () => {
  const ONE = lit(Num(1));
  const T0 = lit(Time(0));

  test("bad arity, mixed, optional and other types are invalid-program for add, sub and div", () => {
    for (const tag of ["add", "sub", "div"]) {
      invalidProgram([tag], undefined, [], `${tag} with no operand`);
      invalidProgram([tag, ONE], undefined, [], `${tag} with one operand`);
      invalidProgram([tag, ONE, ONE, ONE], undefined, [], `${tag} with three operands`);
      const others: [string, unknown][] = [
        ["Bool", lit(TRUE)],
        ["Text", lit(make(text, T("2")))],
        ["Target", ["inject", 1, ONE]],
        ["Option", someOf(ONE)],
        ["quotient", div(ONE, ONE)],
        ["Option None", ["none", num]],
      ];
      for (const [name, e] of others) {
        invalidProgram([tag, e, ONE], undefined, [], `${tag}: ${name} on the left`);
        invalidProgram([tag, ONE, e], undefined, [], `${tag}: ${name} on the right`);
      }
      // A Time with a Number either way.
      invalidProgram([tag, T0, ONE], undefined, [], `${tag}: Time − Number`);
      invalidProgram([tag, ONE, T0], undefined, [], `${tag}: Number − Time`);
    }
    // Only sub takes two Times.
    assert.ok(checkExpression(sub(T0, T0), undefined, []).ok);
    invalidProgram(add(T0, T0), undefined, [], "Time + Time");
    invalidProgram(div(T0, T0), undefined, [], "Time / Time");
    invalidProgram(mul(T0, T0), undefined, [], "Time × Time");
    // A Time difference is a Number, not a Time: it neither subtracts from nor compares with a Time.
    invalidProgram(sub(sub(T0, T0), T0), undefined, [], "Number − Time");
    invalidProgram(bin("eq", sub(T0, T0), T0), undefined, [], "Number = Time");
    // values.md "clock": Time(0) and Number(0) are ill-typed for comparison.
    invalidProgram(bin("eq", T0, lit(Num(0))), undefined, []);
    // A quotient is not a Number.
    invalidProgram(bin("lt", div(ONE, ONE), ONE), undefined, [], "a quotient compared with a Number");
    invalidProgram(add(div(ONE, ONE), ONE), undefined, [], "a quotient added to a Number");
  });

  test("under a constant condition, in a dead arm and on an empty relation", () => {
    invalidProgram(ifThen(lit(FALSE), sub(T0, ONE), ONE), undefined, [], "an unchosen arm");
    invalidProgram(ifThen(lit(TRUE), ONE, add(lit(TRUE), ONE)), undefined, [], "the other unchosen arm");
    invalidProgram(and(lit(FALSE), bin("eq", div(ONE, ONE), ONE)), undefined, [], "after a false conjunct");
    const flagRow = record(["flag", bool]);
    const project = ["project", ["r"], rec(["p", add(field(row, "flag"), ONE)])];
    assert.deepEqual(checkOperation(project, [["r", "relation", set(flagRow)]]), { ok: false, reason: "invalid-program" });
    const where = ["where", ["r"], bin("gt", div(ONE, field(row, "flag")), ONE)];
    assert.deepEqual(checkOperation(where, [["r", "relation", set(flagRow)]]), { ok: false, reason: "invalid-program" });
    const summary = ["summarize", ["k"], ["r"], sub(field(row, "flag"), ONE), [["n", ["count"]]]];
    assert.deepEqual(checkSummary(summary, [["k", "relation", set(record(["key", num]))], ["r", "relation", set(flagRow)]]), { ok: false, reason: "invalid-program" });
    // The first fault decides, left to right. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md,
    // item 3): occurrence of two Numbers is a type fault. Superseded by slice 3.56
    // (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of Numbers is a type fault of its own.
    // Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes selection checks, so its
    // Text or List(Number) is an ordinary type fault for all four tags.
    const BYTES = ["literal", make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array() })];
    const MEDIA = ["field", BYTES, "media"];
    invalidProgram(add(["occurrence", ONE, ONE], ONE), undefined, []);
    invalidProgram(add(MEDIA, ONE), undefined, []);
    for (const tag of ["add", "sub", "mul", "div"]) invalidProgram([tag, ONE, ["field", BYTES, "octets"]], undefined, [], tag);
    invalidProgram(sub(["nope"], MEDIA), undefined, []);
    invalidProgram(sub(ONE, ["prefix", ONE, ONE]), undefined, []);
  });

  test("an unchosen arm skips the operation; a missing unused binding is invalid-binding first", () => {
    const m = new ExpressionWork();
    same(evaluate(ifThen(lit(FALSE), div(ONE, ONE), someOf(ONE)), m), make(option(num), someN(1)));
    assert.equal(m.arithmeticUnits, 0);
    assert.equal(m.executed, 4);
    const sc = new ExpressionWork();
    same(evaluate(and(lit(FALSE), bin("eq", add(ONE, ONE), ONE)), sc), FALSE);
    assert.equal(sc.arithmeticUnits, 0);
    const c = checked(OVERSIZED_ADD(), undefined, [["unused", "value", num]]);
    const b = new ExpressionWork();
    assert.deepEqual(runExpression(c, undefined, [], b), { ok: false, reason: "invalid-binding" });
    assert.equal(b.executed, 0);
    assert.equal(b.arithmeticUnits, 0);
  });

  test("checking reads each operand slot once per appearance", () => {
    for (const tag of ["add", "sub", "div"]) {
      let reads = 0;
      const e: unknown[] = [tag];
      const one = lit(Num(1));
      for (const i of [1, 2]) {
        Object.defineProperty(e, i, {
          get() {
            reads += 1;
            return one;
          },
          enumerable: true,
        });
      }
      const shared = checked(bin("eq", e, e), undefined, []);
      assert.equal(reads, 4, tag);
      same(run(shared, undefined, []), TRUE);
      assert.equal(reads, 4, `${tag}: running reads no syntax`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The shared allowance, evidence 3 and 4

// Evidence 3. F = X(1023)/(X(256)+1) and G(w) = X(w)/(X(256)+1). Powers of 256 over an odd
// number are reduced. For F ± G(252): a = 1023, b = 256, c = 252, d = 256, W = max(1279, 508) + 1
// = 1,280: 261,888 + 64,512 + 65,536 + 1,280 + 1,280·512 = 1,048,576. Exchanged, a·d and b·c swap
// and W = max(508, 1279) + 1 is the same. With 253 in place of 252 one cross term grows by 256.
const F = () => Num(X(1023), X(256) + 1n);
const G = (w: number) => Num(X(w), X(256) + 1n);
/** A sum that requests 1,048,576 + 256 units: it always stops with nothing spent. */
const OVERSIZED_ADD = () => add(lit(F()), lit(G(253)));
// L(s) = X(8s)/(X(8s)+1) and R(s) = X(22s)/(X(16s)+1), from 3.12. 1/R(s) = (X(16s)+1)/X(22s).
// L(32) ÷ 1/R(32): a = b = 256, c = 512, d = 704: 256·704 + 256·512 + 960·768 = 1,048,576.
// With R's numerator one octet wider, d = 705: 256 + 768 = 1,024 more.
const L = (s: number) => Num(X(8 * s), X(8 * s) + 1n);
const R = (s: number) => Num(X(22 * s), X(16 * s) + 1n);
const R_INV = (s: number, extra = 0) => Num(X(16 * s) + 1n, X(22 * s + extra));

describe("one arithmetic allowance for all four tags", () => {
  test("the allowance is 1,048,576 units and its arithmetic", () => {
    assert.equal(MAX_ARITHMETIC_UNITS, 1_048_576);
    assert.equal(MAX_PRODUCT_UNITS, MAX_ARITHMETIC_UNITS);
    assert.equal(1023 * 256 + 256 * 252 + 256 * 256 + 1280 + 1280 * 512, 1_048_576);
    assert.equal(1023 * 256 + 256 * 253 + 256 * 256 + 1280 + 1280 * 512, 1_048_576 + 256);
    assert.equal(256 * 704 + 256 * 512 + 960 * 768, 1_048_576);
    assert.equal(256 * 705 + 256 * 512 + 961 * 768, 1_048_576 + 1024);
  });

  for (const tag of ["add", "sub"]) {
    test(`${tag}: X(1023)/(X(256)+1) and X(252)/(X(256)+1) fit exactly in either order`, (t) => {
      for (const [name, e] of [["F, G", [tag, lit(F()), lit(G(252))]], ["G, F", [tag, lit(G(252)), lit(F())]]] as const) {
        const m = new ExpressionWork();
        const [v, ms] = timed(() => evaluate(e, m));
        assert.equal(m.arithmeticUnits, 1_048_576, name);
        assert.equal(m.productUnits, 0, name);
        const sign = tag === "add" ? 1n : -1n;
        // Factor X(252) out of the numerator over the common denominator 256^255 + 1.
        // The sum shares the factor 256^3 + 1 with this denominator. The difference is coprime.
        const expected = name === "F, G" ? ratio(X(1023) + sign * X(252), X(256) + 1n) : ratio(X(252) + sign * X(1023), X(256) + 1n);
        same(v, expected, name);
        report(t, `${tag} ${name}`, m, ` ${ms.toFixed(2)} ms unmetered`);
      }
    });

    test(`${tag}: 253 in place of 252 stops with zero charged in either order`, () => {
      for (const e of [[tag, lit(F()), lit(G(253))], [tag, lit(G(253)), lit(F())]]) {
        const m = new ExpressionWork();
        stops(e, m);
        assert.equal(m.arithmeticUnits, 0);
        assert.equal(m.executed, 3);
      }
    });
  }

  test("a fit repeated on one meter: a fresh allowance per call, counts accumulate", () => {
    const shared = new ExpressionWork();
    const e = checked(add(lit(F()), lit(G(252))), undefined, []);
    run(e, undefined, [], shared);
    run(e, undefined, [], shared);
    assert.equal(shared.arithmeticUnits, 2 * 1_048_576);
    assert.equal(shared.productUnits, 0);
    const d = checked(sub(lit(G(252)), lit(F())), undefined, []);
    run(d, undefined, [], shared);
    assert.equal(shared.arithmeticUnits, 3 * 1_048_576);
  });

  test("division: L(32) ÷ 1/R(32) fits exactly; a wider numerator of R stops with nothing charged", () => {
    const m = new ExpressionWork();
    const v = evaluate(div(lit(L(32)), lit(R_INV(32))), m);
    assert.equal(m.arithmeticUnits, 1_048_576);
    assert.equal(m.productUnits, 0);
    // The quotient is L(32) × R(32): X(256)X(704) over (X(256)+1)(X(512)+1), already reduced.
    same(v, make(option(num), someN(X(256) * X(704), (X(256) + 1n) * (X(512) + 1n))));
    const s = new ExpressionWork();
    stops(div(lit(L(32)), lit(R_INV(32, 1))), s);
    assert.equal(s.arithmeticUnits, 0);
  });

  test("the fitting product divided by zero: the mul charge stays and the division stops", () => {
    const m = new ExpressionWork();
    stops(div(mul(lit(L(32)), lit(R(32))), lit(Num(0))), m);
    assert.equal(m.productUnits, 1_048_576);
    assert.equal(m.arithmeticUnits, 1_048_576);
    // div, mul, two literals and the zero literal.
    assert.equal(m.executed, 5);
  });

  test("division by zero needs one remaining unit before it can construct None", () => {
    // Reducing R's numerator width from 704 to 703 saves 256 + 768 units.
    const numerator = mul(lit(L(32)), lit(Num(X(703), X(512) + 1n)));
    const quotient = (w: number) => {
      const t = lit(Time(X(w)));
      return div(numerator, sub(t, t));
    };
    const m = new ExpressionWork();
    const plan = checked(quotient(1022), undefined, [], m);
    assert.equal(m.inferredNodes, 2);
    same(run(plan, undefined, [], m), make(option(num), none));
    assert.equal(m.productUnits, 1_047_552);
    assert.equal(m.arithmeticUnits, 1_047_552 + 1023 + 1);
    assert.equal(m.constructedNodes, 3);

    const spent = new ExpressionWork();
    stops(quotient(1023), spent);
    assert.equal(spent.arithmeticUnits, 1_047_552 + 1024);
    assert.equal(spent.constructedNodes, 0);

    const present = new ExpressionWork();
    same(evaluate(div(lit(Num(0)), lit(Num(1))), present), make(option(num), someN(0)));
    assert.equal(present.constructedNodes, 4);
  });

  test("a left stop never runs the right operand; a right stop follows the left", () => {
    const left = new ExpressionWork();
    stops(sub(OVERSIZED_ADD(), lit(Num(1))), left);
    assert.equal(left.executed, 4);
    assert.equal(left.arithmeticUnits, 0);
    const right = new ExpressionWork();
    stops(div(lit(Num(0)), OVERSIZED_ADD()), right);
    assert.equal(right.executed, 5);
    assert.equal(right.arithmeticUnits, 0);
    // A fitting left operand keeps its charge when the right one stops.
    const kept = new ExpressionWork();
    stops(add(add(lit(Num(1)), lit(Num(1))), OVERSIZED_ADD()), kept);
    assert.equal(kept.arithmeticUnits, 12);
    assert.equal(kept.executed, 7);
  });

  test("Time widths: Time(0) − Time(X(1023)) and the exchange each cost 1,024", () => {
    const big = Time(X(1023));
    for (const [name, e, n] of [
      ["0 − X(1023)", sub(lit(Time(0)), lit(big)), -X(1023)],
      ["X(1023) − 0", sub(lit(big), lit(Time(0))), X(1023)],
      ["X(1023) − X(1023)", sub(lit(big), lit(big)), 0n],
    ] as const) {
      const m = new ExpressionWork();
      const v = evaluate(e, m);
      assert.equal(m.arithmeticUnits, 1024, name);
      assert.deepEqual(pair(v), [n, 1n], name);
    }
  });
});

// Evidence 4. X(254) + 1: a = 254, b = c = d = 1, W = max(255, 2) + 1 = 256:
// 254 + 1 + 1 + 256 + 256·2 = 1,024. Time(X(1023)) − Time(X(1023)): 1,023 + 1 = 1,024.
const I_ROW = record(["i", num]);
const I_ROWS = set(I_ROW);
const rowsOf = (n: number, from = 0) => make(I_ROWS, range(n, from).map((i) => [["i", N(i)]]));

describe("many operations share one allowance", () => {
  const projections: [string, () => X, Value][] = [
    ["X(254) + 1", () => add(lit(Num(X(254))), lit(Num(1))), Num(X(254) + 1n)],
    ["Time(X(1023)) − itself", () => sub(lit(Time(X(1023))), lit(Time(X(1023)))), Num(0)],
  ];
  for (const [name, e, value] of projections) {
    test(`projection of ${name}: 1,024 rows fit and coalesce; one more stops`, (t) => {
      assert.equal(units(e()), 1024);
      const op = checkedOp(["project", ["r"], rec(["s", e()])], [["r", "relation", I_ROWS]]);
      const m = new ExpressionWork();
      const [r, ms] = timed(() => ran(op, [["r", rowsOf(1024)]], m));
      assert.equal(m.arithmeticUnits, 1_048_576);
      assert.equal(m.productUnits, 0);
      assert.equal(r.resultSize, 1);
      same(r.resultRow(0), make(record(["s", num]), [["s", inspectValue(value).value]]));
      const l = r.links();
      assert.ok(l.kind === "project");
      assert.deepEqual(l.contributors, [range(1024)]);
      report(t, `project ${name} 1024`, m, ` ${ms.toFixed(1)} ms unmetered`);
      const stop = new ExpressionWork();
      assert.throws(() => runOperation(op, [["r", rowsOf(1025)]], stop), ExecutionLimit);
      assert.equal(stop.arithmeticUnits, 1_048_576);
      assert.equal(stop.executed, 4 * 1025);
    });
  }

  // Left keys L(1) × R(1): 1,024 each. Right keys case(div(L(1), 1/R(1)), 0, x, x): a = b = 8,
  // c = 16, d = 22: 176 + 128 + 30·24 = 1,024. The quotient is L(1) × R(1), so every left row
  // finds the one group of all right rows.
  const LEFT_KEY = mul(lit(L(1)), lit(R(1)));
  const RIGHT_KEY = caseOf(div(lit(L(1)), lit(R_INV(1))), lit(Num(0)), "x", local("x"));
  const MATCH = () => checkedOp(["match", ["a"], ["b"], LEFT_KEY, RIGHT_KEY, "present"], [["a", "relation", I_ROWS], ["b", "relation", I_ROWS]]);

  test("match: 512 product keys meet 512 quotient keys with 524,288 mul units and 1,048,576 in all; one more right row stops", (t) => {
    assert.equal(units(LEFT_KEY), 1024);
    assert.equal(units(RIGHT_KEY), 1024);
    const op = MATCH();
    const m = new ExpressionWork();
    const [r, ms] = timed(() => ran(op, [["a", rowsOf(512)], ["b", rowsOf(512, 1000)]], m));
    assert.equal(m.productUnits, 524_288);
    assert.equal(m.arithmeticUnits, 1_048_576);
    assert.equal(r.resultSize, 512);
    same(r.groupKey(0), Num(X(8) * X(22), (X(8) + 1n) * (X(16) + 1n)));
    assert.deepEqual(r.group(0), range(512));
    const l = r.links();
    assert.ok(l.kind === "match");
    assert.deepEqual(l.decisions, range(512).map(() => true));
    // Three occurrences per left key and five per right key.
    assert.equal(m.executed, 3 * 512 + 5 * 512);
    report(t, "match 512/512", m, ` ${ms.toFixed(1)} ms unmetered storage ${json(r.storage())}`);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(op, [["a", rowsOf(512)], ["b", rowsOf(513, 1000)]], stop), ExecutionLimit);
    assert.equal(stop.arithmeticUnits, 1_048_576);
    assert.equal(stop.productUnits, 524_288);
  });

  test("a nested public run during binding cannot pool its charges with the outer call", () => {
    const m = new ExpressionWork();
    const full = checked(add(lit(F()), lit(G(252))), undefined, []);
    let nested = 0;
    const bindings: unknown[] = [];
    Object.defineProperty(bindings, 0, {
      get() {
        // A full fit inside binding, on the same meter.
        run(full, undefined, [], m);
        nested += 1;
        return ["p", Num(0)];
      },
      enumerable: true,
    });
    const outer = checked(add(add(lit(F()), lit(G(252))), param("p")), undefined, [["p", "value", num]]);
    // The outer call still has its whole allowance after the nested fit, so its fit succeeds and
    // the extra + p stops, with the nested and outer charges counted on the shared meter.
    assert.throws(() => runExpression(outer, undefined, bindings as Binding[], m), ExecutionLimit);
    assert.equal(nested, 1);
    assert.equal(m.arithmeticUnits, 2 * 1_048_576);
    // The same through an operation: the nested run spends a full allowance, the outer one too.
    const op = checkedOp(["project", ["r"], rec(["s", add(lit(Num(X(254))), lit(Num(1)))])], [["r", "relation", I_ROWS]]);
    const o = new ExpressionWork();
    const opBindings: unknown[] = [];
    Object.defineProperty(opBindings, 0, {
      get() {
        run(full, undefined, [], o);
        return ["r", rowsOf(1024)];
      },
      enumerable: true,
    });
    const r = runOperation(op, opBindings as Binding[], o);
    assert.ok(r.ok);
    assert.equal(o.arithmeticUnits, 2 * 1_048_576);
  });

  test("values roots and summary keys draw on the same allowance as products", () => {
    // 512 sums of 1,024 and 512 products of 1,024 fit; one more root stops.
    const sumRoot = rec(["p", add(lit(Num(X(254))), lit(Num(1)))]);
    const productRoot = rec(["p", mul(lit(L(1)), lit(R(1)))]);
    const fit = checkValues(["values", record(["p", num]), [...range(512).map(() => sumRoot), ...range(512).map(() => productRoot)]], []);
    assert.ok(fit.ok);
    const m = new ExpressionWork();
    const r = runValues(fit.values, [], m);
    assert.ok(r.ok);
    assert.equal(m.arithmeticUnits, 1_048_576);
    assert.equal(m.productUnits, 524_288);
    assert.equal(r.run.resultSize, 2);
    const over = checkValues(["values", record(["p", num]), [...range(512).map(() => sumRoot), ...range(513).map(() => productRoot)]], []);
    assert.ok(over.ok);
    const stop = new ExpressionWork();
    assert.throws(() => runValues(over.values, [], stop), ExecutionLimit);
    assert.equal(stop.arithmeticUnits, 1_048_576);
    // A summary grouping key: 1,024 sums fit in one group, 1,025 stop.
    const DOMAIN_ROW = record(["key", num]);
    const s = checkSummary(["summarize", ["k"], ["a"], add(lit(Num(X(254))), lit(Num(1))), [["total", ["count"]]]], [["a", "relation", I_ROWS], ["k", "relation", set(DOMAIN_ROW)]]);
    assert.ok(s.ok);
    const k = make(set(DOMAIN_ROW), [[["key", N(X(254) + 1n)]]]);
    const sm = new ExpressionWork();
    const sr = runSummary(s.summary, [["k", k], ["a", rowsOf(1024)]], sm);
    assert.ok(sr.ok);
    assert.equal(sm.arithmeticUnits, 1_048_576);
    assert.deepEqual(sr.run.group(0), range(1024));
    const ss = new ExpressionWork();
    assert.throws(() => runSummary(s.summary, [["k", k], ["a", rowsOf(1025)]], ss), ExecutionLimit);
    assert.equal(ss.arithmeticUnits, 1_048_576);
  });
});
