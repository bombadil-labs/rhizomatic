// Slice 3.14 (docs/alg2/3-14-means.md): sum and mean reducers beside count in one summary. Each
// sum or mean of a requested group is Some of an exact Number, None on an empty group. The group
// behind each result row explains every numeric field of that row.
//
// Expected rows, orders, positions, groups, octet counts and digests come from
// vectors/alg2/relations.md §§5, 8, 17, 19 and 20, spec/alg2/07-relations.md §4, spec/alg2/01-values.md
// §1 and spec/alg2/05-typed-bytes.md §2. Every sum and mean below is reduced by hand beside its
// assertion. Every arithmetic charge is computed by this file from the table of
// docs/alg2/3-13-sensors.md and widths it measures itself (`charges` below), never read back from
// the witness. Octet counts are rederived from the encoding rules of chapter 05 beside each digest.
// Node counts follow docs/alg2/3-1-typed-keys.md and the formulas of the brief.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test, type TestContext } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import {
  CheckedSummary,
  checkExpression,
  checkOperation,
  checkSummary,
  compareValues,
  encodeValue,
  ExpressionWork,
  inspectValue,
  makeValue,
  MAX_ARITHMETIC_UNITS,
  MAX_CHECK_VISITS,
  MAX_EXPRESSION_OCCURRENCES,
  MAX_NODES,
  MAX_OPERATION_STEPS,
  runExpression,
  runOperation,
  runSummary,
  SummaryRun,
  summaryType,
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
const list = (of: Ty): Ty => ({ kind: "list", of });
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
const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");
const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

type X = unknown[];
const lit = (v: Value): X => ["literal", v];
const row: X = ["row"];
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
const COUNT = ["count"];
const sumOf = (v: unknown): X => ["sum", v];
const meanOf = (v: unknown): X => ["mean", v];
const summarize = (k: string, a: string, e: unknown, reducers: unknown): X => ["summarize", [k], [a], e, reducers];

const TRUE = make(bool, B(true));
const FALSE = make(bool, B(false));
const ZERO = Num(0);
const ONE = Num(1);

/** Expanded type nodes of a ValueType, counted independently of the witness. */
function nodesOf(t: Ty): number {
  switch (t.kind) {
    case "option":
    case "list":
    case "set":
      return 1 + nodesOf(t.of);
    case "record":
      return 1 + t.fields.reduce((n, [, f]) => n + nodesOf(f), 0);
    case "tuple":
      return 1 + t.items.reduce((n, f) => n + nodesOf(f), 0);
    default:
      return 1;
  }
}

function checked(item: unknown, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedSummary {
  const r = checkSummary(item, params, m);
  assert.ok(r.ok, "expected the summary to check");
  return r.summary;
}
function invalidProgram(item: unknown, params: readonly ParameterDeclaration[], message?: string) {
  assert.deepEqual(checkSummary(item, params), { ok: false, reason: "invalid-program" }, message);
}
function ran(s: CheckedSummary, bindings: readonly Binding[], m?: ExpressionWork): SummaryRun {
  const r = runSummary(s, bindings, m);
  assert.ok(r.ok, "expected the run to succeed");
  return r.run;
}
function invalidBinding(s: CheckedSummary, bindings: readonly Binding[], message?: string, m?: ExpressionWork) {
  assert.deepEqual(runSummary(s, bindings, m), { ok: false, reason: "invalid-binding" }, message);
}
function checkedOp(item: unknown, params: readonly ParameterDeclaration[]): CheckedOperation {
  const r = checkOperation(item, params);
  assert.ok(r.ok, "expected the operation to check");
  return r.operation;
}
function opRan(op: CheckedOperation, bindings: readonly Binding[]): OperationRun {
  const r = runOperation(op, bindings);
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
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));
function report(t: TestContext, name: string, m: ExpressionWork, r?: SummaryRun) {
  const sizes = r === undefined
    ? ""
    : ` domain ${r.domainSize} inputs ${r.inputSize} rows ${r.resultSize} result nodes ${r.resultNodes} storage ${json(r.storage())}`;
  t.diagnostic(`${name}:${sizes} ${json(m.toJSON())}`);
}
type Links = { requests: number[]; groups: number[][] };
/** The links, checked against every individual lookup. */
function links(r: SummaryRun): Links {
  const l = r.links();
  assert.equal(l.kind, "summarize");
  assert.deepEqual(l.reducers, r.reducers());
  assert.equal(l.requests.length, r.resultSize);
  l.requests.forEach((k, j) => {
    assert.equal(r.request(j), k);
    assert.deepEqual(r.group(j), l.groups[j]);
  });
  return { requests: l.requests, groups: l.groups };
}
/** A field of a record Value by inspection, rebuilt as its own Value. */
function fieldOf(v: Value, name: string): Value {
  const { type, value } = inspectValue(v);
  assert.ok(type.kind === "record");
  const i = type.fields.findIndex(([n]) => n === name);
  assert.ok(i >= 0, name);
  return make(type.fields[i]![1], (value as [string, unknown][])[i]![1]);
}

/** X(w) = 256^(w−1): the smallest magnitude of width w. */
const X = (w: number): bigint => 256n ** BigInt(w - 1);

// ---------------------------------------------------------------------------------------------
// Independent charges: the table of docs/alg2/3-13-sensors.md over widths measured here.

type Q = [bigint, bigint];
/** Octets of the unsigned magnitude, zero taking one. */
function octets(z: bigint): number {
  let a = z < 0n ? -z : z;
  let n = 1;
  while (a >= 256n) {
    a >>= 8n;
    n += 1;
  }
  return n;
}
function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}
function reduce(n: bigint, d: bigint): Q {
  if (d < 0n) [n, d] = [-n, -d];
  const g = gcd(n, d);
  return [n / g, d / g];
}
const addCharge = ([n, m]: Q, [p, q]: Q): number => {
  const [a, b, c, d] = [octets(n), octets(m), octets(p), octets(q)];
  const w = Math.max(a + d, b + c) + 1;
  return a * d + b * c + b * d + w + w * (b + d);
};
const divCharge = ([n, m]: Q, [p, q]: Q): number => {
  const [a, b, c, d] = [octets(n), octets(m), octets(p), octets(q)];
  return a * d + b * c + (a + d) * (b + c);
};
/** The running sum of terms in order, each addition charged, and the mean by the term count. */
function charges(terms: readonly Q[]): { sum: Q; mean: Q; sumUnits: number; meanUnits: number } {
  let s = terms[0]!;
  let units = 0;
  for (const t of terms.slice(1)) {
    units += addCharge(s, t);
    s = reduce(s[0] * t[1] + t[0] * s[1], s[1] * t[1]);
  }
  const count: Q = [BigInt(terms.length), 1n];
  return { sum: s, mean: reduce(s[0], s[1] * count[0]), sumUnits: units, meanUnits: units + divCharge(s, count) };
}

// ---------------------------------------------------------------------------------------------
// relations.md §19, the readings, by public operations (the same plans as test/sensors.test.ts)

const P60 = 2n ** 60n;
const P59 = 2n ** 59n;
const DEN = 25n * P60;
// d: 51/50 + ε and e: 49/50 − ε over 25·2^60, both reduced (odd, and not divisible by 5).
const D_SECONDS: Q = [51n * P59 + 25n, DEN];
const E_SECONDS: Q = [49n * P59 - 25n, DEN];
// u + ε = (2^59 + 25)/(25·2^60).
const U_EPS: Q = [P59 + 25n, DEN];
const U: Q = [1n, 50n];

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

const baseline = (): X => mul(field(row, "ms"), lit(Num(1, 1000)));
const delta = (): X => sub(field(row, "seconds"), baseline());
const DIFF = record(["delta", num], ["id", text], ["margin", num], ["relative", option(num)]);
const EXPANDED = record(["left", DIFF], ["value", num]);
const RATIO = record(["ratio", num]);
const PROJECT = checkedOp(["project", ["r"], rec(
  ["delta", delta()],
  ["id", field(row, "id")],
  ["margin", mul(baseline(), lit(Num(1, 50)))],
  ["relative", div(delta(), baseline())],
)], [["r", "relation", READINGS]]);
const EXPAND = checkedOp(["expand", ["d"], field(row, "relative")], [["d", "relation", set(DIFF)]]);
const RATIOS = checkedOp(["project", ["x"], rec(["ratio", field(row, "value")])], [["x", "relation", set(EXPANDED)]]);

/** Both §19 paths from the readings: projection, expansion, and the projection to distinct ratios. */
function sensors(readings: Value) {
  const diffs = opRan(PROJECT, [["r", readings]]);
  const expanded = opRan(EXPAND, [["d", diffs.result]]);
  const ratios = opRan(RATIOS, [["x", expanded.result]]);
  return { diffs, expanded, ratios };
}

// ---------------------------------------------------------------------------------------------
// relations.md §20: which readings did the mean count?

const KEY_TEXT = record(["key", text]);
const keysOf = (...ks: string[]) => make(set(KEY_TEXT), ks.map((k) => [["key", T(k)]]));
const ALL_EMPTY = keysOf("all", "empty");
const ALL = lit(make(text, T("all")));
/** total = sum(V), n = count, avg = mean(V), in that order. */
const MEANS = (v: unknown) => [["total", sumOf(v)], ["n", COUNT], ["avg", meanOf(v)]];
const OUT_TY = record(["avg", option(num)], ["key", text], ["n", num], ["total", option(num)]);
const optN = (q: Q | null) => (q === null ? none : some(N(...q)));
/** One expected row (avg, key, n, total). */
const out = (avg: Q | null, key: string, n: number, total: Q | null) => [["avg", optN(avg)], ["key", T(key)], ["n", N(n)], ["total", optN(total)]];

const READINGS_DECLS: ParameterDeclaration[] = [["A", "relation", set(EXPANDED)], ["K", "relation", set(KEY_TEXT)]];
const RATIOS_DECLS: ParameterDeclaration[] = [["A", "relation", set(RATIO)], ["K", "relation", set(KEY_TEXT)]];
const BY_READING = checked(summarize("K", "A", ALL, MEANS(field(row, "value"))), READINGS_DECLS);
const BY_RATIO = checked(summarize("K", "A", ALL, MEANS(field(row, "ratio"))), RATIOS_DECLS);

// The six terms in A order e, a, b, c, d, h and the five distinct ratios.
const neg = ([n, d]: Q): Q => [-n, d];
const SIX: Q[] = [neg(U_EPS), neg(U), [0n, 1n], U, U_EPS, U];
const FIVE: Q[] = SIX.slice(0, 5);

const DIGEST20 = {
  six: "b81b9f1839449c5a3980f3ce8514102e6b36af6a3756cf335e8f785083d77357",
  five: "c485713b0b66820ae0c3d2e9b58a25d42f7ef569581e4097d30ce51f6052bd6c",
  noReadings: "270c208e8f7002f677f354f5b838256e3606709412571fcfab4ad9b9612398e3",
  noRequests: "6ad4c93ccaaa4c095edba73f38899461960ba85f140d2709abc19e46e8fa5337",
  whole: "349f9c3d165fd637c42a760cd225736d26bab862ef5203610118fc24a1079ae8",
  projected: "32034c4469de941c73a2a17f2eb6b23f70d3253d97667364ba5c7727d39bc628",
  mixed: "79457ee4d64e511a971bc367970706f55cc772e011365863d1d9c125a48228cd",
};

// Octets (chapter 05). The prefix of every standalone value is 29 octets, as in the §17 counts.
// The type [13,[14,[["avg",[11,1]],["key",2],["n",1],["total",[11,1]]]]] is 82 0d 82 0e 84 (5),
// 82 63 "avg" 82 0b 01 (8), 82 63 "key" 02 (6), 82 61 "n" 01 (4), 82 65 "total" 82 0b 01 (10): 33.
// A row is 84 then its four payloads. None is 80 (1). Some(x) is 81 x. A Number [n,d] with one-octet
// CBOR integers is 3 octets: 82 00 01 for 0, 82 06 01 for 6. 1/300 is 82 01 19 01 2c (5) and 1/50
// is 82 01 18 32 (4). −1/4 is 82 20 04 and −5 is 82 24 01 (3).
//   (None,empty,0,None): 1 + 1 + 6 + 3 + 1 = 12. (None,all,0,None): 1 + 1 + 4 + 3 + 1 = 10.
//   (Some(1/300),all,6,Some(1/50)): 1 + 6 + 4 + 3 + 5 = 19. (Some(0),all,5,Some(0)): 1 + 4 + 4 + 3 + 4 = 16.
//   Six readings: 29 + 33 + 1 + 12 + 19 = 94. Five ratios: 29 + 33 + 1 + 12 + 16 = 91.
//   No readings: 29 + 33 + 1 + 10 + 12 = 85. No requests: 29 + 33 + 1 = 63.
//   §5 rows: (None,z,0,None) 1 + 1 + 2 + 3 + 1 = 8; a row of two one-octet Somes, a one-letter key and
//   a count is 1 + 4 + 2 + 3 + 4 = 14. Whole rows and after projection: 29 + 33 + 1 + 8 + 14 + 14 = 99.
//   Two different expressions: 29 + 33 + 1 + 8 + 3 × 14 = 113.

// Sizes (docs/alg2/3-1-typed-keys.md). The result type: Set, record, avg Option and Number, key Text,
// n Number, total Option and Number: 8, which is K's 3 plus r + q = 3 + 2. Payload: the Set node, a
// nonempty row 1 + 1 + 1 + 2 + 2 = 7 and an empty row 1 + 1 + 1 + 1 + 1 = 5. With both requests and
// one nonempty: 8 + 1 + 7 + 5 = 21. By the brief: K's combined size 3 + 5, r + q = 5, m × r = 6 and
// h × q = 2: 21.

describe("relations.md §20: six readings or five distinct ratios", () => {
  test("the plan: five occurrences, the field order, names and tags in declaration order", () => {
    const cm = new ExpressionWork();
    // E is one literal. Each V is field and row: 1 + 2 + 2.
    const s = checked(summarize("K", "A", ALL, MEANS(field(row, "value"))), READINGS_DECLS, cm);
    assert.equal(cm.checked, 5);
    assert.equal(cm.executed, 0);
    assert.equal(cm.arithmeticUnits, 0);
    assert.deepEqual(summaryType(s), set(OUT_TY));
    assert.equal(nodesOf(summaryType(s)), 8);
    assert.deepEqual(s.reducers(), ["total", "n", "avg"]);
    assert.deepEqual(s.reducerTags(), ["sum", "count", "mean"]);
    // Fresh arrays: a change to one leaves the handle alone.
    const tags = s.reducerTags();
    tags[0] = "count";
    assert.deepEqual(s.reducerTags(), ["sum", "count", "mean"]);
    assert.notEqual(s.reducerTags(), s.reducerTags());
  });

  test("the six-reading and five-ratio sums and means, derived independently", () => {
    // e and d cancel, as do a and c. b adds zero. h leaves 1/50: mean 1/300.
    const six = charges(SIX);
    assert.deepEqual(six.sum, [1n, 50n]);
    assert.deepEqual(six.mean, [1n, 300n]);
    // Without the second 1/50 the terms cancel exactly.
    const five = charges(FIVE);
    assert.deepEqual(five.sum, [0n, 1n]);
    assert.deepEqual(five.mean, [0n, 1n]);
    // Each reducer pays its own additions, so sum and mean both pay them.
    assert.equal(six.sumUnits + six.meanUnits, 2_046);
    assert.equal(five.sumUnits + five.meanUnits, 2_022);
  });

  test("six readings: (None,empty,0,None), (Some(1/300),all,6,Some(1/50)); 30 runs and 2,046 units", (t) => {
    const { expanded } = sensors(INPUT());
    const m = new ExpressionWork();
    const r = ran(BY_READING, [["K", ALL_EMPTY], ["A", expanded.result]], m);
    // E once per row (6) and each V, two occurrences, once per group row per reducer: 6 + 2 · 2 · 6.
    assert.equal(m.executed, 30);
    assert.equal(m.checked, 0);
    assert.equal(m.arithmeticUnits, 2_046);
    assert.equal(m.productUnits, 0);
    const expected = [out(null, "empty", 0, null), out([1n, 300n], "all", 6, [1n, 50n])];
    expected.forEach((e, j) => same(r.resultRow(j), make(OUT_TY, e), `row ${j}`));
    same(r.result, make(set(OUT_TY), expected));
    assert.deepEqual(links(r), { requests: [1, 0], groups: [[], [0, 1, 2, 3, 4, 5]] });
    assert.equal(r.resultNodes, 21);
    assert.deepEqual(r.reducerTags(), ["sum", "count", "mean"]);
    assert.deepEqual(r.reducers(), ["total", "n", "avg"]);
    expectDigest(r.result, 94, DIGEST20.six, "six readings");
    // The group's rows are e, a, b, c, d, h through the expansion.
    const ids = r.group(1).map((p) => {
      const left = fieldOf(r.inputRow(p), "left");
      return (inspectValue(fieldOf(left, "id")).value as { value: string }).value;
    });
    assert.deepEqual(ids, ["e", "a", "b", "c", "d", "h"]);
    report(t, "six readings", m, r);
  });

  test("five distinct ratios: (None,empty,0,None), (Some(0),all,5,Some(0)); 25 runs and 2,022 units", (t) => {
    const { ratios } = sensors(INPUT());
    const m = new ExpressionWork();
    const r = ran(BY_RATIO, [["K", ALL_EMPTY], ["A", ratios.result]], m);
    assert.equal(m.executed, 5 + 2 * 2 * 5);
    assert.equal(m.arithmeticUnits, 2_022);
    const expected = [out(null, "empty", 0, null), out([0n, 1n], "all", 5, [0n, 1n])];
    same(r.result, make(set(OUT_TY), expected));
    assert.deepEqual(links(r), { requests: [1, 0], groups: [[], [0, 1, 2, 3, 4]] });
    assert.equal(r.resultNodes, 21);
    expectDigest(r.result, 91, DIGEST20.five, "five ratios");
    report(t, "five ratios", m, r);
  });

  test("no readings: (None,all,0,None), (None,empty,0,None); no term and no arithmetic", () => {
    const m = new ExpressionWork();
    const r = ran(BY_READING, [["K", ALL_EMPTY], ["A", make(set(EXPANDED), [])]], m);
    assert.equal(m.executed, 0);
    assert.equal(m.arithmeticUnits, 0);
    same(r.result, make(set(OUT_TY), [out(null, "all", 0, null), out(null, "empty", 0, null)]));
    assert.deepEqual(links(r), { requests: [0, 1], groups: [[], []] });
    // 8 + 1 + 5 + 5.
    assert.equal(r.resultNodes, 19);
    expectDigest(r.result, 85, DIGEST20.noReadings, "no readings");
    // The same for the ratio plan: the schema survives an empty input.
    expectDigest(ran(BY_RATIO, [["K", ALL_EMPTY], ["A", make(set(RATIO), [])]]).result, 85, DIGEST20.noReadings);
  });

  test("no requests, six readings: E still runs per row, no V runs and the result is empty", () => {
    const { expanded } = sensors(INPUT());
    const m = new ExpressionWork();
    const r = ran(BY_READING, [["K", keysOf()], ["A", expanded.result]], m);
    assert.equal(m.executed, 6);
    assert.equal(m.arithmeticUnits, 0);
    assert.equal(r.resultSize, 0);
    assert.deepEqual(links(r), { requests: [], groups: [] });
    assert.equal(r.resultNodes, 8 + 1);
    expectDigest(r.result, 63, DIGEST20.noRequests, "no requests");
  });

  test("trace position 3 of the five ratios to expanded 3 and 5, then to c and h", () => {
    const { diffs, expanded, ratios } = sensors(INPUT());
    const r = ran(BY_RATIO, [["K", ALL_EMPTY], ["A", ratios.result]]);
    // The all row is result position 1; its group holds every ratio, the term 1/50 at position 3.
    assert.ok(r.group(1).includes(3));
    same(fieldOf(r.inputRow(3), "ratio"), Num(1, 50));
    const rl = ratios.links();
    assert.ok(rl.kind === "project");
    assert.deepEqual(rl.contributors[3], [3, 5]);
    const projected = rl.contributors[3]!.map((p) => expanded.expansionSource(p)[0]);
    assert.deepEqual(projected, [4, 6]);
    const pl = diffs.links();
    assert.ok(pl.kind === "project");
    assert.deepEqual(projected.map((p) => IDS[pl.contributors[p]![0]!]), ["c", "h"]);
    // Both observations explain the one term. In the six-reading summary they are two terms.
    const six = ran(BY_READING, [["K", ALL_EMPTY], ["A", expanded.result]]);
    assert.deepEqual(six.group(1).filter((p) => p === 3 || p === 5), [3, 5]);
  });

  test("reversed and repeated delivery of the readings changes neither mean nor any link", () => {
    const first = sensors(INPUT());
    const again = sensors(DELIVERED());
    for (const [plan, pick, digest] of [
      [BY_READING, (s: typeof first) => s.expanded.result, DIGEST20.six],
      [BY_RATIO, (s: typeof first) => s.ratios.result, DIGEST20.five],
    ] as const) {
      const a = ran(plan, [["K", ALL_EMPTY], ["A", pick(first)]]);
      const b = ran(plan, [["A", pick(again)], ["K", keysOf("empty", "all", "empty")]]);
      assert.deepEqual(b.links(), a.links());
      same(b.result, a.result);
      expectDigest(b.result, digest === DIGEST20.six ? 94 : 91, digest);
    }
  });

  test("omitting K or A fails binding before any execution", () => {
    const { expanded } = sensors(INPUT());
    const m = new ExpressionWork();
    invalidBinding(BY_READING, [["A", expanded.result]], "no K", m);
    invalidBinding(BY_READING, [["K", ALL_EMPTY]], "no A", m);
    invalidBinding(BY_READING, [], "neither", m);
    assert.equal(m.executed, 0);
    assert.equal(m.arithmeticUnits, 0);
    assert.equal(m.summaries, 0);
  });

  test("one plan with changed bindings; old runs, inspected copies and link arrays stay put", () => {
    const { expanded, ratios } = sensors(INPUT());
    const six = ran(BY_READING, [["K", ALL_EMPTY], ["A", expanded.result]]);
    const before = six.links();
    // The same plan over other readings: only a and h. Terms −1/50 and 1/50: sum 0 over 2.
    const ah = sensors(make(READINGS, [TABLE.h, TABLE.a]));
    const other = ran(BY_READING, [["K", keysOf("all")], ["A", ah.expanded.result]]);
    same(other.result, make(set(OUT_TY), [out([0n, 1n], "all", 2, [0n, 1n])]));
    // Inspected copies and link arrays are fresh: changing them changes nothing retained.
    const shown = inspectValue(six.resultRow(1));
    (shown.value as [string, unknown][])[0]![1] = none;
    const l = six.links();
    l.requests.reverse();
    l.groups[1]!.length = 0;
    six.group(1).pop();
    six.reducerTags().pop();
    six.reducers().pop();
    assert.deepEqual(six.links(), before);
    assert.deepEqual(six.reducerTags(), ["sum", "count", "mean"]);
    same(six.resultRow(1), make(OUT_TY, out([1n, 300n], "all", 6, [1n, 50n])));
    expectDigest(six.result, 94, DIGEST20.six);
    // The bound inputs are retained unchanged.
    same(six.input, expanded.result);
    same(six.domain, ALL_EMPTY);
    // A run of the other plan in between leaves both alone.
    ran(BY_RATIO, [["K", ALL_EMPTY], ["A", ratios.result]]);
    same(other.result, make(set(OUT_TY), [out([0n, 1n], "all", 2, [0n, 1n])]));
    assert.deepEqual(other.links(), { kind: "summarize", reducers: ["total", "n", "avg"], requests: [0], groups: [[0, 1]] });
    assert.deepEqual(six.links(), before);
  });

  test("a nonempty row, a Some field and the result Set cost what equal rebuilt values cost when wrapped", () => {
    const { expanded } = sensors(INPUT());
    const r = ran(BY_READING, [["K", ALL_EMPTY], ["A", expanded.result]]);
    const nonempty = r.resultRow(1);
    // A Some field taken from the run's own row by an expression: the retained payload, not a copy.
    const take = checkExpression(field(["param", "x"], "total"), undefined, [["x", "value", OUT_TY]]);
    assert.ok(take.ok);
    const taken = runExpression(take.expression, undefined, [["x", nonempty]]);
    assert.ok(taken.ok);
    const rebuiltRow = make(OUT_TY, out([1n, 300n], "all", 6, [1n, 50n]));
    const rebuiltSome = make(option(num), some(N(1, 50)));
    const rebuiltSet = make(set(OUT_TY), [out(null, "empty", 0, null), out([1n, 300n], "all", 6, [1n, 50n])]);
    for (const [ty, reused, rebuilt, payload] of [
      [OUT_TY, nonempty, rebuiltRow, 7],
      [option(num), taken.value, rebuiltSome, 2],
      [set(OUT_TY), r.result, rebuiltSet, 1 + 5 + 7],
    ] as const) {
      same(reused, rebuilt);
      const wrap = checkExpression(someOf(["param", "x"]), undefined, [["x", "value", ty]]);
      assert.ok(wrap.ok);
      const a = new ExpressionWork();
      const b = new ExpressionWork();
      assert.ok(runExpression(wrap.expression, undefined, [["x", reused]], a).ok);
      assert.ok(runExpression(wrap.expression, undefined, [["x", rebuilt]], b).ok);
      assert.equal(a.constructedNodes, b.constructedNodes);
      // Option(ty) type nodes, then the Some node and the payload.
      assert.equal(a.constructedNodes, 1 + nodesOf(ty) + 1 + payload);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §20: a sum of zero and an empty group (the rows of §5)

const ITEM_TY = record(["amount", num], ["item", text], ["rank", num], ["tag", text]);
const itemRow = (item: string, tag: string, rank: number, amount: Target) => [["item", T(item)], ["tag", T(tag)], ["rank", N(rank)], ["amount", amount]];
const ITEM_ROWS = [
  itemRow("x", "a", 3, N(1, 2)),
  itemRow("x", "b", 3, N(-1)),
  itemRow("x", "c", 1, N(1, 2)),
  itemRow("y", "d", 0, N(0)),
  itemRow("w", "e", 9, N(5)),
  itemRow("x", "b", 3, N(-1)),
];
// The row tagged b is delivered twice. Whole-row order compares amount, then item, rank and tag:
// b (−1), d (0), c (1/2, x, 1), a (1/2, x, 3), e (5). Positions 0–4. x is [0,2,3], y [1], w [4].
const ITEMS = make(set(ITEM_TY), ITEM_ROWS);
const ITEM_DECLS: ParameterDeclaration[] = [["A", "relation", set(ITEM_TY)], ["K", "relation", set(KEY_TEXT)]];
const BY_ITEM = field(row, "item");
const XYZ = keysOf("x", "y", "z");

describe("relations.md §20: a sum of zero and an empty group", () => {
  test("whole rows: x sums −1 + 1/2 + 1/2 = 0 over 3, y 0 over 1, z is None", (t) => {
    const s = checked(summarize("K", "A", BY_ITEM, MEANS(field(row, "amount"))), ITEM_DECLS);
    const m = new ExpressionWork();
    const r = ran(s, [["K", XYZ], ["A", ITEMS]], m);
    const expected = [out(null, "z", 0, null), out([0n, 1n], "x", 3, [0n, 1n]), out([0n, 1n], "y", 1, [0n, 1n])];
    same(r.result, make(set(OUT_TY), expected));
    expected.forEach((e, j) => same(r.resultRow(j), make(OUT_TY, e), `row ${j}`));
    // None sorts first, then the tie at Some(0) falls to the key: z, x, y.
    assert.deepEqual(links(r), { requests: [2, 0, 1], groups: [[], [0, 2, 3], [1]] });
    // E on five rows, each V on the four rows of x and y, twice: 10 + 2 · 2 · 4.
    assert.equal(m.executed, 10 + 16);
    // x: (−1) + 1/2, then (−1/2) + 1/2, divided by 3; y: 0 divided by 1. Both reducers add.
    const x = charges([[-1n, 1n], [1n, 2n], [1n, 2n]]);
    const y = charges([[0n, 1n]]);
    assert.equal(m.arithmeticUnits, x.sumUnits + x.meanUnits + y.sumUnits + y.meanUnits);
    // Sizes: Set, two rows of 7 and one of 5, and the type of 8.
    assert.equal(r.resultNodes, 8 + 1 + 7 + 7 + 5);
    expectDigest(r.result, 99, DIGEST20.whole, "whole rows");
    // The repeated delivery of b adds nothing; no result mentions w.
    assert.equal(r.inputSize, 5);
    report(t, "whole rows", m, r);
  });

  test("after projection to item and amount: x sums −1 + 1/2 = −1/2 over 2, its 1/2 from c and a", () => {
    const P_TY = record(["amount", num], ["item", text]);
    const proj = opRan(checkedOp(["project", ["A"], rec(["amount", field(row, "amount")], ["item", BY_ITEM])], [["A", "relation", set(ITEM_TY)]]), [["A", ITEMS]]);
    const pl = proj.links();
    assert.ok(pl.kind === "project");
    // (−1,x), (0,y), (1/2,x), (5,w).
    assert.deepEqual(pl.contributors, [[0], [1], [2, 3], [4]]);
    const s = checked(summarize("K", "P", BY_ITEM, MEANS(field(row, "amount"))), [["K", "relation", set(KEY_TEXT)], ["P", "relation", set(P_TY)]]);
    const r = ran(s, [["K", XYZ], ["P", proj.result]]);
    same(r.result, make(set(OUT_TY), [out(null, "z", 0, null), out([-1n, 4n], "x", 2, [-1n, 2n]), out([0n, 1n], "y", 1, [0n, 1n])]));
    assert.deepEqual(links(r), { requests: [2, 0, 1], groups: [[], [0, 2], [1]] });
    assert.equal(r.resultNodes, 8 + 1 + 7 + 7 + 5);
    expectDigest(r.result, 99, DIGEST20.projected, "after projection");
    // The one 1/2 term at projected 2 has contributors c and a in A.
    const TAGS = ["b", "d", "c", "a", "e"];
    assert.deepEqual(pl.contributors[2]!.map((p) => TAGS[p]), ["c", "a"]);
    assert.deepEqual(r.group(1).flatMap((p) => pl.contributors[p]!), [0, 2, 3]);
  });

  test("w, x, y, z with sum(row.rank) and mean(sub(0, row.amount)): different expressions on one group", () => {
    const s = checked(summarize("K", "A", BY_ITEM, [
      ["total", sumOf(field(row, "rank"))], ["n", COUNT], ["avg", meanOf(sub(lit(ZERO), field(row, "amount")))],
    ]), ITEM_DECLS);
    const m = new ExpressionWork();
    const r = ran(s, [["K", keysOf("w", "x", "y", "z")], ["A", ITEMS]], m);
    // w: rank 9, −5 over 1. x: ranks 3 + 3 + 1 in A order b, c, a is 3 + 1 + 3 = 7; −(−1 + 1/2 + 1/2) = 0.
    // y: rank 0 and −0 = 0.
    const expected = [
      out(null, "z", 0, null),
      out([-5n, 1n], "w", 1, [9n, 1n]),
      out([0n, 1n], "x", 3, [7n, 1n]),
      out([0n, 1n], "y", 1, [0n, 1n]),
    ];
    same(r.result, make(set(OUT_TY), expected));
    expected.forEach((e, j) => same(r.resultRow(j), make(OUT_TY, e), `row ${j}`));
    assert.deepEqual(links(r), { requests: [3, 0, 1, 2], groups: [[], [4], [0, 2, 3], [1]] });
    expectDigest(r.result, 113, DIGEST20.mixed, "two different expressions");
    // E on 5 rows (10); sum V is 2 per row, mean V 4 (sub, literal, field, row), over the 5 grouped
    // rows: 10 + 5 · 2 + 5 · 4.
    assert.equal(m.executed, 10 + 10 + 20);
  });

  test("reversed delivery changes nothing", () => {
    const s = checked(summarize("K", "A", BY_ITEM, MEANS(field(row, "amount"))), ITEM_DECLS);
    const r = ran(s, [["K", XYZ], ["A", ITEMS]]);
    const back = ran(s, [["A", make(set(ITEM_TY), [...ITEM_ROWS].reverse())], ["K", keysOf("z", "y", "x")]]);
    assert.deepEqual(back.links(), r.links());
    expectDigest(back.result, 99, DIGEST20.whole);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 2: §5 and §8 in scope, failure order and the shared check allowance

describe("static refusals and failure order (brief, evidence 2; relations.md §8)", () => {
  const item = (reducers: unknown, e: unknown = BY_ITEM) => summarize("K", "A", e, reducers);
  const AMOUNT = field(row, "amount");

  test("sum of Text, mean of Time, an unopened quotient, wrong arity, a bad dead arm", () => {
    const TIMED = record(["at", time], ["item", text]);
    invalidProgram(item([["s", sumOf(BY_ITEM)]]), ITEM_DECLS, "sum of Text");
    invalidProgram(item([["m", meanOf(field(row, "at"))]]), [["A", "relation", set(TIMED)], ["K", "relation", set(KEY_TEXT)]], "mean of Time");
    invalidProgram(item([["m", meanOf(div(AMOUNT, AMOUNT))]]), ITEM_DECLS, "an unopened quotient");
    invalidProgram(item([["s", sumOf(someOf(AMOUNT))]]), ITEM_DECLS, "an Option operand");
    // Opened, the quotient is a Number.
    assert.ok(checkSummary(item([["m", meanOf(caseOf(div(AMOUNT, AMOUNT), lit(ZERO), "q", local("q")))]]), ITEM_DECLS).ok);
    for (const [name, reducer] of [
      ["sum without V", ["sum"]],
      ["mean without V", ["mean"]],
      ["sum of two", ["sum", AMOUNT, AMOUNT]],
      ["mean of two", ["mean", AMOUNT, AMOUNT]],
      ["case matters", ["Sum", AMOUNT]],
    ] as const) {
      invalidProgram(item([["s", reducer]]), ITEM_DECLS, name);
    }
    invalidProgram(item([["s", sumOf(ifThen(lit(TRUE), AMOUNT, field(row, "missing")))]]), ITEM_DECLS, "a dead arm reads no field");
    invalidProgram(item([["s", sumOf(ifThen(lit(TRUE), AMOUNT, BY_ITEM))]]), ITEM_DECLS, "unlike arm types");
    // Each V is checked even when A is empty and nothing will run.
    invalidProgram(item([["n", COUNT], ["s", sumOf(BY_ITEM)]]), ITEM_DECLS, "after a count");
  });

  test("a leaked binder, duplicate names across tags and a sibling field refuse", () => {
    // A binder of E is not active in V, nor one of an earlier V in a later V.
    const boundE = caseOf(someOf(BY_ITEM), BY_ITEM, "q", local("q"));
    assert.ok(checkSummary(item([["s", sumOf(AMOUNT)]], boundE), ITEM_DECLS).ok);
    invalidProgram(item([["s", sumOf(local("q"))]], boundE), ITEM_DECLS, "E's binder in V");
    const boundV = caseOf(someOf(AMOUNT), AMOUNT, "q", local("q"));
    assert.ok(checkSummary(item([["s", sumOf(boundV)], ["m", meanOf(boundV)]]), ITEM_DECLS).ok, "the same binder name again");
    invalidProgram(item([["s", sumOf(boundV)], ["m", meanOf(local("q"))]]), ITEM_DECLS, "an earlier V's binder");
    invalidProgram(item([["n", COUNT], ["n", sumOf(AMOUNT)]]), ITEM_DECLS, "count and sum named alike");
    invalidProgram(item([["v", sumOf(AMOUNT)], ["v", meanOf(AMOUNT)]]), ITEM_DECLS, "sum and mean named alike");
    invalidProgram(item([["key", meanOf(AMOUNT)]]), ITEM_DECLS, "a mean called key");
    // No reducer reads another's output: the row is A's row, which has no field n or total.
    invalidProgram(item([["n", COUNT], ["s", sumOf(field(row, "n"))]]), ITEM_DECLS, "a sibling count");
    invalidProgram(item([["total", sumOf(AMOUNT)], ["avg", meanOf(field(row, "total"))]]), ITEM_DECLS, "a sibling sum");
    // K supplies no current row either.
    invalidProgram(item([["s", sumOf(field(row, "key"))]]), ITEM_DECLS, "a field only in K");
  });

  test("at check time the first failure in declaration order wins, even when its name sorts last", () => {
    const bad = sumOf(BY_ITEM);
    // list checks from slice 3.50 (docs/alg2/3-50-ordered-choices.md).
    // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of two Numbers
    // is a type fault now. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): so is
    // occurrence of two Numbers.
    invalidProgram(item([["z", ["list", AMOUNT, [[["prefix", AMOUNT, AMOUNT], "asc"]]]], ["a", bad]]), ITEM_DECLS, "prefix of Numbers");
    invalidProgram(item([["z", ["list", AMOUNT, [[["occurrence", AMOUNT, AMOUNT], "asc"]]]], ["a", bad]]), ITEM_DECLS, "occurrence of Numbers");
    // Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes selection that kept these
    // stops checks. An order entry on its Text is valid, so the later fault is reached and decides;
    // a sum of its Text is an ordinary type fault in either position.
    const MEDIA = ["field", ["literal", make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array() })], "media"];
    const ordered = ["list", AMOUNT, [[MEDIA, "asc"]]];
    assert.ok(checkSummary(item([["z", ordered]]), ITEM_DECLS).ok);
    invalidProgram(item([["z", bad], ["a", ordered]]), ITEM_DECLS, "invalid before a valid order");
    invalidProgram(item([["z", ordered], ["a", bad]]), ITEM_DECLS, "a valid order, then the fault");
    invalidProgram(item([["z", sumOf(MEDIA)]]), ITEM_DECLS, "a sum of Text");
    invalidProgram(item([["z", sumOf(MEDIA)], ["a", bad]]), ITEM_DECLS);
    invalidProgram(item([["z", bad], ["a", sumOf(MEDIA)]]), ITEM_DECLS);
  });

  test("E, then each V in declaration order, share 65,536 checked occurrences", () => {
    // One literal key and a sum of a Number literal doubled 15 times with add: 1 + (2^16 − 1).
    let v: unknown = lit(ONE);
    for (let i = 0; i < 15; i += 1) v = add(v, v);
    const cm = new ExpressionWork();
    assert.ok(checkSummary(item([["s", sumOf(v)]], ALL), ITEM_DECLS, cm).ok);
    assert.equal(cm.checked, MAX_EXPRESSION_OCCURRENCES);
    assert.equal(cm.executed, 0);
    assert.equal(cm.arithmeticUnits, 0);
    // A further mean of a literal needs one more occurrence. The doubled expression never runs.
    const sm = new ExpressionWork();
    assert.throws(() => checkSummary(item([["s", sumOf(v)], ["m", meanOf(lit(ONE))]], ALL), ITEM_DECLS, sm), ExecutionLimit);
    assert.equal(sm.checked, MAX_EXPRESSION_OCCURRENCES);
    assert.equal(sm.executed, 0);
  });

  const flags = (n: number): Ty => ({ kind: "tuple", items: new Array<Ty>(n).fill(bool) });
  const relations: ParameterDeclaration[] = [
    ["K", "relation", set(record(["key", bool]))],
    ["A", "relation", set(record())],
  ];

  test("declarations and both numeric terms share the supplied type allowance", () => {
    // The relations use 3 + 2 nodes. Each appearance of the same none type uses 32,765.
    const v = caseOf(["none", flags(32_764)], lit(ZERO), "x", lit(ONE));
    const plan = item([["s", sumOf(v)], ["m", meanOf(v)]], lit(TRUE));
    const decls: ParameterDeclaration[] = [...relations, ["last", "value", bool]];
    const m = new ExpressionWork();
    assert.ok(checkSummary(plan, decls, m).ok);
    assert.equal(m.declarationNodes, MAX_NODES);
    assert.throws(() => checkSummary(plan, [...decls, ["extra", "value", bool]]), ExecutionLimit);
  });

  test("the grouping key and both numeric terms share the structural visit allowance", () => {
    // E uses 1,021 visits plus one to check the key type. Each V uses 512 × 1,023
    // visits for equalities and one to compare its arms. Together they use 1,048,576.
    const decls = (n: number): ParameterDeclaration[] => [
      ...relations, ["a", "value", flags(n)], ["b", "value", flags(n)],
      ["p", "value", flags(1_022)], ["q", "value", flags(1_022)],
    ];
    const e = bin("eq", ["param", "a"], ["param", "b"]);
    let condition = bin("eq", ["param", "p"], ["param", "q"]);
    for (let i = 0; i < 9; i += 1) condition = and(condition, condition);
    const v = ifThen(condition, lit(ZERO), lit(ONE));
    const plan = item([["s", sumOf(v)], ["m", meanOf(v)]], e);
    const m = new ExpressionWork();
    assert.ok(checkSummary(plan, decls(1_020), m).ok);
    assert.equal(m.values.typeChecks, MAX_CHECK_VISITS);
    assert.throws(() => checkSummary(plan, decls(1_021), m), ExecutionLimit);
    assert.equal(m.values.typeChecks, 2 * MAX_CHECK_VISITS);
  });

  test("an over-budget term only on an unrequested row never runs", () => {
    // w's amount has a 1,023-octet numerator: its square costs 1023 · 1023 + 1 + 2046 · 2 =
    // 1,050,622 units, above the allowance.
    const big = [...ITEM_ROWS.slice(0, 4), itemRow("w", "e", 9, N(X(1023)))];
    const A = make(set(ITEM_TY), big);
    assert.ok(1023 * 1023 + 1 + 2046 * 2 > MAX_ARITHMETIC_UNITS);
    const s = checked(item([["s", sumOf(mul(AMOUNT, AMOUNT))]]), ITEM_DECLS);
    const m = new ExpressionWork();
    const r = ran(s, [["K", XYZ], ["A", A]], m);
    // E on five rows, V (mul, two fields, two rows) on the four of x and y.
    assert.equal(m.executed, 10 + 4 * 5);
    // x: squares 1, 1/4, 1/4 add to 3/2; y: 0.
    same(fieldOf(r.resultRow(links(r).requests.indexOf(0)), "s"), make(option(num), some(N(3, 2))));
    // Requesting w runs it, and the run stops.
    assert.throws(() => runSummary(s, [["K", keysOf("w", "x", "y", "z")], ["A", A]]), ExecutionLimit);
  });

  test("at run time the first stop in declaration order wins, even when its name sorts last", () => {
    // One row. P squares a 1,023-octet Number and stops with nothing charged. Q first multiplies
    // 1 by 1 for 1 + 1 + 2 · 2 = 6 units, then stops on the same square.
    const BIG = record(["big", num]);
    const A = make(set(BIG), [[["big", N(X(1023))]]]);
    const big = field(row, "big");
    const P = sumOf(mul(big, big));
    const Q = meanOf(mul(mul(lit(ONE), lit(ONE)), mul(big, big)));
    const decls: ParameterDeclaration[] = [["A", "relation", set(BIG)], ["K", "relation", set(KEY_TEXT)]];
    const first = (reducers: unknown) => {
      const s = checked(summarize("K", "A", ALL, reducers), decls);
      const m = new ExpressionWork();
      assert.throws(() => runSummary(s, [["K", keysOf("all")], ["A", A]], m), ExecutionLimit);
      return m;
    };
    // "z" is declared first and sorts last among the fields.
    const pFirst = first([["z", P], ["a", Q]]);
    assert.equal(pFirst.arithmeticUnits, 0);
    assert.equal(pFirst.executed, 1 + 5);
    const qFirst = first([["z", Q], ["a", P]]);
    assert.equal(qFirst.arithmeticUnits, 6);
    // E, then Q: the outer mul, 1 × 1 (3) and the square's operands (mul, two fields, two rows).
    assert.equal(qFirst.executed, 1 + 1 + 3 + 5);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 3: sizes at the limit

describe("sizes at the limit (brief, evidence 3)", () => {
  const KEY_FLAGS = record(["key", list(bool)]);
  const FLAG_DECLS: ParameterDeclaration[] = [["A", "relation", set(KEY_FLAGS)], ["K", "relation", set(KEY_FLAGS)]];
  const flags = (f: number, last = true) => {
    const out = new Array<Target>(f).fill(B(true));
    out[f - 1] = B(last);
    return out;
  };
  const oneRow = (f: number, last = true) => make(set(KEY_FLAGS), [[["key", flags(f, last)]]]);
  // K has Set, record, List and Bool type nodes and a payload of Set, record, List and f flags: f + 7.
  // The result type adds an Option and a Number: 6. The minimum is f + 7 + 2 + 1 (m × r), and a hit
  // adds the Number inside Some: f + 11.
  const plan = () => checked(summarize("K", "A", field(row, "key"), [["total", sumOf(lit(ONE))]]), FLAG_DECLS);

  test("one List(Bool) key: a hit fits at f = 65,525", (t) => {
    const f = 65_525;
    const s = plan();
    assert.equal(nodesOf(summaryType(s)), 6);
    const m = new ExpressionWork();
    const r = ran(s, [["K", oneRow(f)], ["A", oneRow(f)]], m);
    assert.equal(r.resultNodes, f + 11);
    assert.equal(r.resultNodes, MAX_NODES);
    assert.deepEqual(r.group(0), [0]);
    same(fieldOf(r.resultRow(0), "total"), make(option(num), some(N(1))));
    // E is field and row; V one literal.
    assert.equal(m.executed, 3);
    report(t, "f = 65,525", m, r);
  });

  test("at f = 65,526 a miss fits and a hit stops after grouping with no V executed", () => {
    const f = 65_526;
    const s = plan();
    const miss = ran(s, [["K", oneRow(f)], ["A", oneRow(f, false)]]);
    assert.equal(miss.resultNodes, MAX_NODES);
    assert.deepEqual(miss.group(0), []);
    same(fieldOf(miss.resultRow(0), "total"), make(option(num), none));
    const m = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", oneRow(f)], ["A", oneRow(f)]], m), ExecutionLimit);
    assert.equal(m.executed, 2, "E ran; V did not");
    assert.equal(m.summaries, 0);
  });

  test("at f = 65,527 the run stops before E", () => {
    const f = 65_527;
    const m = new ExpressionWork();
    assert.throws(() => runSummary(plan(), [["K", oneRow(f)], ["A", oneRow(f)]], m), ExecutionLimit);
    assert.equal(m.executed, 0);
    assert.equal(m.values.comparisons, 0);
  });

  const KEY_TUPLE = (n: number): Ty => record(["key", { kind: "tuple", items: new Array<Ty>(n).fill(bool) }]);
  const constants = [["total", sumOf(lit(ONE))], ["n", COUNT], ["avg", meanOf(lit(ONE))]];
  const selfPlan = (n: number, m?: ExpressionWork) =>
    checkSummary(summarize("K", "K", field(row, "key"), constants), [["K", "relation", set(KEY_TUPLE(n))]], m);

  test("an empty K in both roles: a 65,528-Bool tuple key checks with a 65,536-node type and stops on the Set payload", () => {
    // K's type: Set, record, tuple and n Bools: n + 3. The result type adds r + q = 5.
    const c = selfPlan(65_528);
    assert.ok(c.ok);
    assert.equal(nodesOf(summaryType(c.summary)), MAX_NODES);
    const m = new ExpressionWork();
    assert.throws(() => runSummary(c.summary, [["K", make(set(KEY_TUPLE(65_528)), [])]], m), ExecutionLimit);
    assert.equal(m.executed, 0);
  });

  test("one Bool fewer runs; one more stops at check time before the mean's V", () => {
    const fewer = selfPlan(65_527);
    assert.ok(fewer.ok);
    const r = ran(fewer.summary, [["K", make(set(KEY_TUPLE(65_527)), [])]]);
    assert.equal(r.resultNodes, MAX_NODES);
    assert.equal(r.resultSize, 0);
    // 65,529 Bools: K's type is 65,532; with r = 3 it is 65,535; the sum's Option makes 65,536 and
    // the mean's 65,537, before its V is checked: E (2) and the sum's V (1) were checked.
    const cm = new ExpressionWork();
    assert.throws(() => selfPlan(65_529, cm), ExecutionLimit);
    assert.equal(cm.checked, 3);
  });

  test("65,531 Bools and two entries: [\"sum\"] first is invalid; a two-item sum stops on its Option unread", () => {
    // K's type is 65,534 and r = 2 fits exactly.
    const decls: ParameterDeclaration[] = [["K", "relation", set(KEY_TUPLE(65_531))]];
    const two = (first: unknown, second: unknown) => summarize("K", "K", field(row, "key"), [first, second]);
    assert.deepEqual(checkSummary(two(["total", ["sum"]], ["n", COUNT]), decls), { ok: false, reason: "invalid-program" });
    let reads = 0;
    const reducer: unknown[] = ["sum", null];
    Object.defineProperty(reducer, 1, { get() { reads += 1; return lit(ONE); }, enumerable: true });
    const entries: unknown[] = [["total", reducer], null];
    Object.defineProperty(entries, 1, { get() { reads += 1; return ["n", COUNT]; }, enumerable: true });
    const cm = new ExpressionWork();
    assert.throws(() => checkSummary(summarize("K", "K", field(row, "key"), entries), decls, cm), ExecutionLimit);
    assert.equal(reads, 0);
    assert.equal(cm.checked, 2, "only E");
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 4: one arithmetic allowance across E, every V, the additions and divisions

// F and G are the two fitting add operands of docs/alg2/3-13-sensors.md, evidence 3:
// F = X(1023)/(X(256) + 1) and G = X(252)/(X(256) + 1). Both are reduced: the denominator is odd.
const DENOM = X(256) + 1n;
const F: Q = [X(1023), DENOM];
const G: Q = [X(252), DENOM];
const G_WIDE: Q = [X(253), DENOM];
// F + G: a, b, c, d = 1023, 256, 252, 256; W = max(1279, 508) + 1 = 1280;
// 1023·256 + 256·252 + 256·256 + 1280 + 1280·512 = 261,888 + 64,512 + 65,536 + 1,280 + 655,360 = 1,048,576.
// G + (−G): W = 509; 64,512 + 64,512 + 65,536 + 509 + 509·512 = 455,677, giving 0/1.
// 0 + F: a, b, c, d = 1, 1, 1023, 256; W = max(257, 1024) + 1 = 1025; 256 + 1023 + 256 + 1025 +
// 1025·257 = 265,985. G, −G, F: 455,677 + 265,985 = 721,662.
// F + G′: c = 253 adds 256 to F + G: 1,048,832.
const VROW = record(["id", num], ["v", num]);
const V_DECLS: ParameterDeclaration[] = [["A", "relation", set(VROW)], ["K", "relation", set(record(["key", bool]))]];
const V = field(row, "v");
const TRUE_KEY = make(set(record(["key", bool])), [[["key", B(true)]]]);
/** Rows with ascending IDs ahead of the Number field, so A's order is the order given. */
const vRows = (terms: readonly Q[], reversed = false) => {
  const rows = terms.map((q, i) => [["id", N(i)], ["v", N(...q)]]);
  return make(set(VROW), reversed ? rows.reverse() : rows);
};
const vPlan = (reducers: unknown, e: unknown = lit(TRUE)) => checked(summarize("K", "A", e, reducers), V_DECLS);
// case(div(1, 0), true, q, false): a zero divisor charges one unit and gives None, so true.
const ONE_UNIT_KEY = caseOf(div(lit(ONE), lit(ZERO)), lit(TRUE), "q", lit(FALSE));

describe("one arithmetic allowance per run (brief, evidence 4)", () => {
  test("the independent charges", () => {
    assert.equal(addCharge(F, G), MAX_ARITHMETIC_UNITS);
    const gg = addCharge(G, neg(G));
    assert.equal(gg, 455_677);
    assert.equal(addCharge([0n, 1n], F), 265_985);
    assert.equal(charges([G, neg(G), F]).sumUnits, 721_662);
    assert.deepEqual(charges([G, neg(G), F]).sum, F);
    assert.equal(addCharge(F, G_WIDE), MAX_ARITHMETIC_UNITS + 256);
    assert.equal(divCharge([0n, 1n], [1n, 1n]), 6);
  });

  test("[F,G]: the sum fits with exactly 1,048,576 spent, in both delivery orders and again on one meter", () => {
    const s = vPlan([["total", sumOf(V)]]);
    const m = new ExpressionWork();
    for (const reversed of [false, true]) {
      const before = m.arithmeticUnits;
      const r = ran(s, [["K", TRUE_KEY], ["A", vRows([F, G], reversed)]], m);
      assert.equal(m.arithmeticUnits - before, MAX_ARITHMETIC_UNITS);
      const [n, d] = reduce(F[0] + G[0], DENOM);
      same(fieldOf(r.resultRow(0), "total"), make(option(num), some(N(n, d))));
    }
    assert.equal(m.arithmeticUnits, 2 * MAX_ARITHMETIC_UNITS);
  });

  test("[F,G]: a grouping expression that spends units makes the formerly fitting sum stop", () => {
    const s = vPlan([["total", sumOf(V)]], ONE_UNIT_KEY);
    const m = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", TRUE_KEY], ["A", vRows([F, G])]], m), ExecutionLimit);
    assert.equal(m.arithmeticUnits, 2, "one unit per row of E, retained; the addition charged nothing");
  });

  test("guard: the allowance is not reset before the final division", () => {
    // [F,G] mean: the addition spends everything and the division by 2 cannot fit.
    const m = new ExpressionWork();
    assert.throws(() => runSummary(vPlan([["avg", meanOf(V)]]), [["K", TRUE_KEY], ["A", vRows([F, G])]], m), ExecutionLimit);
    assert.equal(m.arithmeticUnits, MAX_ARITHMETIC_UNITS);
  });

  test("[F,G,−G] stops on the second addition; [G,−G,F] sums to F for 721,662", () => {
    const s = vPlan([["total", sumOf(V)]]);
    for (const reversed of [false, true]) {
      const m = new ExpressionWork();
      assert.throws(() => runSummary(s, [["K", TRUE_KEY], ["A", vRows([F, G, neg(G)], reversed)]], m), ExecutionLimit);
      assert.equal(m.arithmeticUnits, MAX_ARITHMETIC_UNITS);
      const fm = new ExpressionWork();
      const r = ran(s, [["K", TRUE_KEY], ["A", vRows([G, neg(G), F], reversed)]], fm);
      assert.equal(fm.arithmeticUnits, 721_662);
      same(fieldOf(r.resultRow(0), "total"), make(option(num), some(N(...F))));
    }
  });

  test("guard: a one-row mean still divides: mean(0) spends six units", () => {
    const m = new ExpressionWork();
    const r = ran(vPlan([["avg", meanOf(V)]]), [["K", TRUE_KEY], ["A", vRows([[0n, 1n]])]], m);
    assert.equal(m.arithmeticUnits, 6);
    same(fieldOf(r.resultRow(0), "avg"), make(option(num), some(N(0))));
  });

  test("a one-row mean stops on division when E leaves too few units", () => {
    // E adds F and G for 1,048,576 units, then compares the sum with itself.
    const spent = add(lit(make(num, N(...F))), lit(make(num, N(...G))));
    const once = bin("eq", spent, lit(make(num, N(...reduce(F[0] + G[0], DENOM)))));
    const om = new ExpressionWork();
    assert.throws(() => runSummary(vPlan([["avg", meanOf(V)]], once), [["K", TRUE_KEY], ["A", vRows([[0n, 1n]])]], om), ExecutionLimit);
    assert.equal(om.arithmeticUnits, MAX_ARITHMETIC_UNITS);
    // E (eq, add, two literals, literal) and V (field, row) ran; only the division failed.
    assert.equal(om.executed, 5 + 2);
  });

  test("guard: the allowance is not reset between reducers", () => {
    const m = new ExpressionWork();
    assert.throws(() => runSummary(vPlan([["s", sumOf(V)], ["t", sumOf(V)]]), [["K", TRUE_KEY], ["A", vRows([G, neg(G), F])]], m), ExecutionLimit);
    assert.equal(m.arithmeticUnits, 721_662);
  });

  test("guard: the allowance is not reset between requests", () => {
    // Two requested groups of [G,−G,F], by a Bool k after the ID.
    const KROW = record(["id", num], ["k", bool], ["v", num]);
    const terms = [G, neg(G), F];
    const A = make(set(KROW), [false, true].flatMap((k, g) => terms.map((q, i) => [["id", N(3 * g + i)], ["k", B(k)], ["v", N(...q)]])));
    const s = checked(summarize("K", "A", field(row, "k"), [["s", sumOf(V)]]), [["A", "relation", set(KROW)], ["K", "relation", set(record(["key", bool]))]]);
    const m = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", make(set(record(["key", bool])), [[["key", B(false)]], [["key", B(true)]]])], ["A", A]], m), ExecutionLimit);
    assert.equal(m.arithmeticUnits, 721_662);
  });

  test("requests run in K order even when the first input belongs to the last request", () => {
    // A starts with true's [F,G], which alone spends the full allowance. K asks for
    // false first, so [G,−G,F] completes before the addition for true stops.
    const input = set(record(["id", num], ["k", bool], ["v", num]));
    const keys = set(record(["key", bool]));
    const a = make(input, [F, G, G, neg(G), F].map((q, i) => [["id", N(i)], ["k", B(i < 2)], ["v", N(...q)]]));
    const k = make(keys, [[["key", B(true)]], [["key", B(false)]]]);
    const s = checked(summarize("K", "A", field(row, "k"), [["s", sumOf(V)]]),
      [["A", "relation", input], ["K", "relation", keys]]);
    const m = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", k], ["A", a]], m), ExecutionLimit);
    assert.equal(m.arithmeticUnits, 721_662);
    assert.equal(m.executed, 5 * 2 + 5 * 2);
  });

  test("[F,G′,−G] stops on the first addition before V runs on the last row", () => {
    const m = new ExpressionWork();
    assert.throws(() => runSummary(vPlan([["total", sumOf(V)]]), [["K", TRUE_KEY], ["A", vRows([F, G_WIDE, neg(G)])]], m), ExecutionLimit);
    assert.equal(m.arithmeticUnits, 0);
    // E once per row (3), then V (field, row) on the first two rows only.
    assert.equal(m.executed, 3 + 2 * 2);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 5: shared step and comparison allowances, and 4,096 requests and rows

describe("steps and comparisons across the run (brief, evidence 5)", () => {
  test("1,024 rows: E of 1,023 occurrences and one literal term each spend exactly 1,048,576; one more row stops", (t) => {
    // and(E,E) nine times from a true literal: 2^10 − 1 = 1,023 occurrences, all executed.
    let e: unknown = lit(TRUE);
    for (let i = 0; i < 9; i += 1) e = and(e, e);
    const IDROW = record(["id", num]);
    const s = checked(summarize("K", "A", e, [["s", sumOf(lit(ZERO))]]), [["A", "relation", set(IDROW)], ["K", "relation", set(record(["key", bool]))]]);
    const rows = (n: number) => make(set(IDROW), Array.from({ length: n }, (_, i) => [["id", N(i)]]));
    const m = new ExpressionWork();
    const r = ran(s, [["K", TRUE_KEY], ["A", rows(1_024)]], m);
    assert.equal(m.executed, 1_024 * 1_023 + 1_024);
    assert.equal(m.executed, MAX_OPERATION_STEPS);
    same(fieldOf(r.resultRow(0), "s"), make(option(num), some(N(0))));
    // 1,023 additions of 0/1 to 0/1: W = 3, 1 + 1 + 1 + 3 + 3 · 2 = 12 each.
    assert.equal(m.arithmeticUnits, 1_023 * 12);
    const stop = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", TRUE_KEY], ["A", rows(1_025)]], stop), ExecutionLimit);
    // E fits on 1,025 rows (1,048,575 steps); the second term has no step left.
    assert.equal(stop.executed, MAX_OPERATION_STEPS);
    report(t, "1,024 rows", m, r);
  });

  const n = 4_096;
  const KEY_TIME = record(["key", time]);
  const UNITS = record(["id", time], ["unit", num]);
  const K = make(set(KEY_TIME), Array.from({ length: n }, (_, i) => [["key", Tm(i)]]));
  const A = make(set(UNITS), Array.from({ length: n }, (_, i) => [["id", Tm(i)], ["unit", N(1)]]));
  const decls: ParameterDeclaration[] = [["A", "relation", set(UNITS)], ["K", "relation", set(KEY_TIME)]];
  const reducers = MEANS(field(row, "unit"));
  const TIME_OUT = record(["avg", option(num)], ["key", time], ["n", num], ["total", option(num)]);

  test("4,096 requests grouped by their own Time: 28,681 nodes, each row its own group", (t) => {
    const s = checked(summarize("K", "A", field(row, "id"), reducers), decls);
    const m = new ExpressionWork();
    const r = ran(s, [["K", K], ["A", A]], m);
    // Type 8, the Set node and n rows of 7.
    assert.equal(r.resultNodes, 8 + 1 + 7 * n);
    assert.equal(r.resultNodes, 28_681);
    assert.ok(m.values.comparisons <= 262_144, `${m.values.comparisons} comparisons`);
    // Every avg is Some(1): ties fall to the key, which is K order.
    const l = r.links();
    assert.deepEqual(l.requests, Array.from({ length: n }, (_, j) => j));
    l.groups.forEach((g, j) => assert.deepEqual(g, [j]));
    // E (2) per row, each V (2) once per row per reducer; one division of 1 by 1 per row: 6 units.
    assert.equal(m.executed, 2 * n + 2 * 2 * n);
    assert.equal(m.arithmeticUnits, 6 * n);
    same(r.resultRow(n - 1), make(TIME_OUT, [["avg", some(N(1))], ["key", Tm(n - 1)], ["n", N(1)], ["total", some(N(1))]]));
    report(t, "4,096 by Time", m, r);
  });

  test("4,096 requests under one constant: 20,491 nodes, one group of all rows", (t) => {
    const s = checked(summarize("K", "A", lit(make(time, Tm(0))), reducers), decls);
    const m = new ExpressionWork();
    const r = ran(s, [["K", K], ["A", A]], m);
    // Type 8, the Set node, one row of 7 and 4,095 of 5.
    assert.equal(r.resultNodes, 8 + 1 + 7 + 5 * (n - 1));
    assert.equal(r.resultNodes, 20_491);
    assert.ok(m.values.comparisons <= 262_144, `${m.values.comparisons} comparisons`);
    const l = r.links();
    // None sorts first: keys 1 to 4,095, then key 0 with Some(1).
    assert.deepEqual(l.requests, [...Array.from({ length: n - 1 }, (_, j) => j + 1), 0]);
    l.groups.slice(0, n - 1).forEach((g) => assert.deepEqual(g, []));
    assert.deepEqual(l.groups[n - 1], Array.from({ length: n }, (_, i) => i));
    same(r.resultRow(n - 1), make(TIME_OUT, [["avg", some(N(1))], ["key", Tm(0)], ["n", N(n)], ["total", some(N(n))]]));
    // Adding 1 to k of width a costs 4a + 8: 255 sums below 256 of one octet, 3,840 of two:
    // 255 · 12 + 3,840 · 16 = 64,500 per reducer. The mean divides 4,096 by 4,096: 2 + 2 + 3 · 3.
    assert.equal(m.arithmeticUnits, 2 * 64_500 + 13);
    assert.equal(m.executed, n + 2 * 2 * n);
    report(t, "4,096 constant", m, r);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 6: named failures. Each guard is small and runs alone.

describe("named failures (brief, evidence 6)", () => {
  const twoRows = (a: Q, b: Q) => vRows([a, b]);

  test("guard: equal terms are not deduplicated", () => {
    const r = ran(vPlan(MEANS(V)), [["K", TRUE_KEY], ["A", twoRows([1n, 2n], [1n, 2n])]]);
    same(r.resultRow(0), make(record(["avg", option(num)], ["key", bool], ["n", num], ["total", option(num)]), [
      ["avg", some(N(1, 2))], ["key", B(true)], ["n", N(2)], ["total", some(N(1))],
    ]));
  });

  test("guard: an empty group gives None, not Some(0)", () => {
    const r = ran(vPlan(MEANS(V)), [["K", TRUE_KEY], ["A", vRows([])]]);
    same(fieldOf(r.resultRow(0), "total"), make(option(num), none));
    same(fieldOf(r.resultRow(0), "avg"), make(option(num), none));
  });

  test("guard: a mean divides by its group's size, not the input size", () => {
    // Groups by id < 2: [1, 2] and [3]. The true group's mean is 3/2, not 3/3.
    const s = vPlan([["avg", meanOf(V)]], bin("lt", field(row, "id"), lit(Num(2))));
    const r = ran(s, [["K", TRUE_KEY], ["A", vRows([[1n, 1n], [2n, 1n], [3n, 1n]])]]);
    same(fieldOf(r.resultRow(0), "avg"), make(option(num), some(N(3, 2))));
  });

  test("guard: each reducer reads its own expression", () => {
    const s = vPlan([["s", sumOf(V)], ["t", sumOf(field(row, "id"))]]);
    const r = ran(s, [["K", TRUE_KEY], ["A", twoRows([5n, 1n], [7n, 1n])]]);
    same(fieldOf(r.resultRow(0), "s"), make(option(num), some(N(12))));
    same(fieldOf(r.resultRow(0), "t"), make(option(num), some(N(1))));
  });

  test("guard: reducers run in declaration order, not field order", () => {
    // "z" squares the 1,023-octet v and stops with nothing charged; "a" first spends 6 on 1 × 1.
    const big = vRows([[X(1023), 1n]]);
    const s = vPlan([["z", sumOf(mul(V, V))], ["a", sumOf(mul(mul(lit(ONE), lit(ONE)), mul(V, V)))]]);
    const m = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", TRUE_KEY], ["A", big]], m), ExecutionLimit);
    assert.equal(m.arithmeticUnits, 0);
  });

  test("guard: the Number inside each Some is sized", () => {
    // One Bool key and r sums of a literal. K's type is 3 and its payload 3. The result type adds
    // r + q = 2r, and one request adds r payload nodes: the minimum is 6 + 3r. With r = 21,843 that
    // is 65,535, so a miss fits. A hit adds h × q = 21,843 for the Numbers inside the Somes.
    const r0 = 21_843;
    const reducers = Array.from({ length: r0 }, (_, i) => [`s${i}`, sumOf(lit(ONE))]);
    const s = vPlan(reducers);
    const miss = ran(s, [["K", TRUE_KEY], ["A", vRows([])]]);
    assert.equal(miss.resultNodes, 6 + 3 * r0);
    const m = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", TRUE_KEY], ["A", vRows([[0n, 1n]])]], m), ExecutionLimit);
    assert.equal(m.executed, 1, "E ran; no V did");
  });

  test("guard: no term runs on an unrequested row", () => {
    // Rows 0 and 1 group under false, which is not requested; row 2 under true.
    const s = vPlan([["s", sumOf(V)]], bin("ge", field(row, "id"), lit(Num(2))));
    const m = new ExpressionWork();
    ran(s, [["K", TRUE_KEY], ["A", vRows([[1n, 1n], [1n, 1n], [1n, 1n]])]], m);
    // E (ge, field, row, literal) on three rows, V (field, row) on one.
    assert.equal(m.executed, 3 * 4 + 2);
  });
});
