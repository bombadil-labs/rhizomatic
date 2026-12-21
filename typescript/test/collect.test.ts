// Slice 3.15 (docs/alg2/3-15-collect.md): collect reducers beside count, sum and mean in one
// summary. A collect field is the Set of distinct term values of a requested group, empty on an
// empty group. For each element the run keeps every group row whose term produced it, and a reader
// looks one element up by result position, reducer position and element position.
//
// Expected rows, orders, positions, producers, acts, octet counts and digests come from
// vectors/alg2/relations.md §§1, 5, 6, 8 and 21, spec/alg2/07-relations.md §§4 and 6,
// spec/alg2/10-observations.md §2, spec/alg2/01-values.md §1 and spec/alg2/05-typed-bytes.md §2.
// Positions are derived beside each assertion from whole-row order, never read back from the
// witness. Octet counts are rederived from the encoding rules of chapter 05 beside each digest.
// Node counts follow docs/alg2/3-1-typed-keys.md and the formulas of the brief. Arithmetic charges
// use the table of docs/alg2/3-13-sensors.md over widths measured here.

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
  MAX_NODES,
  MAX_OPERATION_COMPONENTS,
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
const ref: Ty = { kind: "ref" };
const entity: Ty = { kind: "entity" };
const keyTy: Ty = { kind: "key" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const tuple = (n: number): Ty => ({ kind: "tuple", items: new Array<Ty>(n).fill(bool) });

const B = (value: boolean): Target => ({ kind: "bool", value });
const N = (numerator: bigint | number, denominator: bigint | number = 1n): Target => ({
  kind: "number",
  numerator: BigInt(numerator),
  denominator: BigInt(denominator),
});
const T = (value: string): Target => ({ kind: "text", value });
const Tm = (microseconds: number | bigint): Target => ({ kind: "time", microseconds: BigInt(microseconds) });
/** Synthetic Ref and Key values repeat one octet 32 times; an Entity is one octet. */
const R = (octet: number): Target => ({ kind: "ref", address: new Uint8Array(32).fill(octet) });
const En = (octet: number): Target => ({ kind: "entity", name: Uint8Array.of(octet) });
const Ky = (octet: number): Target => ({ kind: "key", key: new Uint8Array(32).fill(octet) });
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
const param = (name: string): X => ["param", name];
const field = (e: unknown, selector: string | number): X => ["field", e, selector];
const rec = (...fields: [string, unknown][]): X => ["record", fields];
const bin = (tag: string, e: unknown, f: unknown): X => [tag, e, f];
const add = (e: unknown, f: unknown): X => ["add", e, f];
const mul = (e: unknown, f: unknown): X => ["mul", e, f];
const and = (e: unknown, f: unknown): X => ["and", e, f];
const ifThen = (c: unknown, a: unknown, b: unknown): X => ["if", c, a, b];
const someOf = (e: unknown): X => ["some", e];
const caseOf = (o: unknown, absent: unknown, name: string, present: unknown): X => ["case", o, absent, name, present];
const local = (name: string): X => ["local", name];
const COUNT = ["count"];
const collectOf = (v: unknown): X => ["collect", v];
const sumOf = (v: unknown): X => ["sum", v];
const meanOf = (v: unknown): X => ["mean", v];
const summarize = (k: string, a: string, e: unknown, reducers: unknown): X => ["summarize", [k], [a], e, reducers];

const TRUE = make(bool, B(true));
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
    : ` domain ${r.domainSize} inputs ${r.inputSize} rows ${r.resultSize} result nodes ${r.resultNodes}` +
      ` storage ${json(r.storage())} elements ${json(r.elementStorage())}`;
  t.diagnostic(`${name}:${sizes} ${json(m.toJSON())}`);
}
/** A field of a record Value by inspection, rebuilt as its own Value. */
function fieldOf(v: Value, name: string): Value {
  const { type, value } = inspectValue(v);
  assert.ok(type.kind === "record");
  const i = type.fields.findIndex(([n]) => n === name);
  assert.ok(i >= 0, name);
  return make(type.fields[i]![1], (value as [string, unknown][])[i]![1]);
}
function contributors(r: OperationRun): number[][] {
  const l = r.links();
  assert.ok(l.kind === "project");
  return l.contributors;
}
/** The producers of every element of one collect field, in Set order, by individual lookups. The
 * element count comes from the field itself, inspected. */
function producersOf(r: SummaryRun, position: number, reducer: number, name: string): number[][] {
  const { value } = inspectValue(fieldOf(r.resultRow(position), name));
  return (value as unknown[]).map((_, e) => r.producers(position, reducer, e));
}

/** X(w) = 256^(w−1): the smallest magnitude of width w. */
const X = (w: number): bigint => 256n ** BigInt(w - 1);

// ---------------------------------------------------------------------------------------------
// relations.md §21: which acts support each collected finding?

// Entities m, n, o, p are 6d through 70 hex. e1 to e7 repeat 01 to 07; f1 and f2 repeat 11 and 22.
const [EM, EN, EO, EP] = [0x6d, 0x6e, 0x6f, 0x70];
const [F1, F2] = [0x11, 0x22];
const ACT = record(["act", ref], ["finding", ref], ["method", entity]);
const KEY_E = record(["key", entity]);
const actRow = (e: number, f: number, m: number) => [["act", R(e)], ["finding", R(f)], ["method", En(m)]];
const START_ROWS = [actRow(1, F1, EM), actRow(2, F2, EM), actRow(5, F2, EN), actRow(6, F1, EN), actRow(7, F1, EP)];
const REPLACE_ROWS = [actRow(1, F1, EM), actRow(3, F2, EM), actRow(5, F2, EN), actRow(6, F1, EN), actRow(7, F1, EP)];
// Add delivers the new row twice and reverses delivery. The input set is still Add.
const ADD_ROWS = [...REPLACE_ROWS, actRow(4, F2, EM), actRow(4, F2, EM)].reverse();
const STATES = {
  start: make(set(ACT), START_ROWS),
  replace: make(set(ACT), REPLACE_ROWS),
  add: make(set(ACT), ADD_ROWS),
} as const;
type State = keyof typeof STATES;
const ALL_STATES: State[] = ["start", "replace", "add"];
const keysE = (...ks: number[]) => make(set(KEY_E), ks.map((k) => [["key", En(k)]]));
const KMNO = keysE(EM, EN, EO);
const DECLS: ParameterDeclaration[] = [["A", "relation", set(ACT)], ["K", "relation", set(KEY_E)]];
const BY_METHOD = field(row, "method");
const FINDING = field(row, "finding");
const FINDINGS = checked(summarize("K", "A", BY_METHOD, [["findings", collectOf(FINDING)]]), DECLS);
const OUT = record(["findings", set(ref)], ["key", entity]);
const outRow = (findings: number[], key: number) => [["findings", findings.map(R)], ["key", En(key)]];
const OUT_ROWS = [outRow([], EO), outRow([F1, F2], EM), outRow([F1, F2], EN)];
const SOURCES = field(row, "act");
const OUT2 = record(["findings", set(ref)], ["key", entity], ["sources", set(ref)]);

/** The act of A's row at a position, as e1 to e7. */
function actAt(r: SummaryRun, p: number): string {
  const { value } = inspectValue(fieldOf(r.inputRow(p), "act"));
  return `e${(value as { address: Uint8Array }).address[0]}`;
}

// A in whole-row order compares act first, so each position is the rank of its act.
// Start: e1 0, e2 1, e5 2, e6 3, e7 4. Replace: e3 at 1. Add: e1 0, e3 1, e4 2, e5 3, e6 4, e7 5.
// m groups the rows with method m and n those with n. f1 and f2 split each group.
const TABLE: Record<State, Record<"m" | "n", { group: number[]; f1: number[]; f2: number[] }>> = {
  start: { m: { group: [0, 1], f1: [0], f2: [1] }, n: { group: [2, 3], f1: [3], f2: [2] } },
  replace: { m: { group: [0, 1], f1: [0], f2: [1] }, n: { group: [2, 3], f1: [3], f2: [2] } },
  add: { m: { group: [0, 1, 2], f1: [0], f2: [1, 2] }, n: { group: [3, 4], f1: [4], f2: [3] } },
};
const ACTS: Record<State, Record<"m" | "n", { f1: string[]; f2: string[] }>> = {
  start: { m: { f1: ["e1"], f2: ["e2"] }, n: { f1: ["e6"], f2: ["e5"] } },
  replace: { m: { f1: ["e1"], f2: ["e3"] }, n: { f1: ["e6"], f2: ["e5"] } },
  add: { m: { f1: ["e1"], f2: ["e3", "e4"] }, n: { f1: ["e6"], f2: ["e5"] } },
};

const DIGEST21 = {
  findings: "880aabecc4582e4453a5780444e94d300b957a25dd7753145c4f2b5e15e59333",
  expansion: "89addc49a9e1b42c4bc09654b232547a77d84d9fec2a0657a2d5c9b618034e6c",
  projected: "76ee2a4c5ec4293359cd76d3e969bb32776906d3a86520575e611303d473df07",
  afterProjection: "bffdaa0c09edde74869fad457a8db9fa937d2ea7493681e0d5b10b74eb741e95",
  both: "da4931f78f50dccf97077ed835ca65904d2ce9ecb280c30c500f14b6bd059180",
  emptyA: "1c035b78430574c5c8badd1bf9b138838fa242fc873b0d7e4883036f0fd67235",
  emptyK: "3fb1a8107da0391558b155dd2f68ed387a4e3839d66819e7b92744874f1f00e4",
};

// Octets (chapter 05). Every standalone value has the 29-octet prefix of the §17 and §20 counts.
// Type codes: Entity 5, Ref 6, Set 13 (0d), record 14 (0e). A Ref payload is 58 20 and 32 octets
// (34); an Entity of one octet is 41 xx (2). A record payload is an array of its field payloads.
//   Findings type [13,[14,[["findings",[13,6]],["key",5]]]]: 82 0d 82 0e 82 (5), 82 68 "findings"
//   82 0d 06 (13), 82 63 "key" 05 (6): 24. Payload: 83, ({},o) 82 80 41 6f (4), ({f1,f2},m) and
//   ({f1,f2},n) 82 (82 + 2 × 34) 41 xx (72 each): 149. Total 29 + 24 + 149 = 202.
//   Direct expansion type: 82 0d 82 0e 82 (5), 82 64 "left" (6) with the row record 82 0e 82, 13 and
//   6 (22), 82 65 "value" 06 (8): 41. Payload 84 then four rows of 82, a 72-octet left and a Ref:
//   1 + 4 × 107 = 429. Total 29 + 41 + 429 = 499.
//   Projection type 82 0d 82 0e 81 (5) and 13: 18. Payload 82, 81 80 (2) and 81 with 69: 73. Total 120.
//   Expansion after projection type: 5, 82 64 "left" (6) with 82 0e 81 and 13 (16), 8: 35. Payload
//   82 then two rows of 82, a 70-octet left and a Ref (105): 211. Total 29 + 35 + 211 = 275.
//   Both collections type: 82 0d 82 0e 83 (5), 13, 6, 82 67 "sources" 82 0d 06 (12): 36. Payload 83,
//   ({},o,{}) 83 80 41 6f 80 (5), m 83, 69, 2 and {e1,e3,e4} 83 + 3 × 34 (103): 175, n 83, 69, 2 and
//   {e5,e6} 69: 141. Total 29 + 36 + 1 + 5 + 175 + 141 = 387.
//   A empty: 83 and three rows of 4: 13. Total 29 + 24 + 13 = 66. K empty: 29 + 24 + 1 = 54.

// Sizes (docs/alg2/3-1-typed-keys.md). The findings type is Set, record, Set, Ref and Entity: 5.
// Payload: the Set node, ({},o) 1 + 1 + 1 and two rows of 1 + (1 + 2) + 1: 1 + 3 + 5 + 5 = 14.
// Together 19. By the brief: K's type 3 plus r = 1 and the Ref inside Set(Ref) gives 5; K's
// payload 1 + 3 × 2 = 7; m × r = 3; each distinct element one node: 4. 5 + 7 + 3 + 4 = 19.

describe("relations.md §21: same rows, different support", () => {
  test("the plan checks four occurrences and infers Set({findings Set(Ref), key Entity})", () => {
    const cm = new ExpressionWork();
    const s = checked(summarize("K", "A", BY_METHOD, [["findings", collectOf(FINDING)]]), DECLS, cm);
    // E is field and row; V is field and row.
    assert.equal(cm.checked, 4);
    assert.equal(cm.executed, 0);
    assert.deepEqual(summaryType(s), set(OUT));
    assert.equal(nodesOf(summaryType(s)), 5);
    assert.deepEqual(s.reducers(), ["findings"]);
    assert.deepEqual(s.reducerTags(), ["collect"]);
  });

  for (const state of ALL_STATES) {
    test(`${state}: ({},o), ({f1,f2},m), ({f1,f2},n) with every group, producer and act`, (t) => {
      const m = new ExpressionWork();
      const r = ran(FINDINGS, [["K", KMNO], ["A", STATES[state]]], m);
      const rows = state === "add" ? 6 : 5;
      // E on every row; V on the rows of the m and n groups only (e7 is under p).
      const grouped = TABLE[state].m.group.length + TABLE[state].n.group.length;
      assert.equal(m.executed, 2 * rows + 2 * grouped);
      assert.equal(m.executed, state === "add" ? 22 : 18);
      assert.equal(m.arithmeticUnits, 0);
      assert.equal(r.inputSize, rows);
      same(r.result, make(set(OUT), OUT_ROWS));
      OUT_ROWS.forEach((e, j) => same(r.resultRow(j), make(OUT, e), `row ${j}`));
      // Positions in K: m 0, n 1, o 2. Result rows o, m, n.
      const l = r.links();
      assert.deepEqual(l, {
        kind: "summarize",
        reducers: ["findings"],
        requests: [2, 0, 1],
        groups: [[], TABLE[state].m.group, TABLE[state].n.group],
      });
      assert.deepEqual([0, 1, 2].map((j) => r.request(j)), [2, 0, 1]);
      assert.deepEqual(r.group(1), TABLE[state].m.group);
      assert.deepEqual(r.group(2), TABLE[state].n.group);
      assert.equal(r.resultNodes, 19);
      expectDigest(r.result, 202, DIGEST21.findings, state);
      // Element 0 is f1 and element 1 is f2 in Set order (11 < 22).
      for (const [j, key] of [[1, "m"], [2, "n"]] as const) {
        assert.deepEqual(producersOf(r, j, 0, "findings"), [TABLE[state][key].f1, TABLE[state][key].f2], `${key}`);
        assert.deepEqual(r.producers(j, 0, 0).map((p) => actAt(r, p)), ACTS[state][key].f1);
        assert.deepEqual(r.producers(j, 0, 1).map((p) => actAt(r, p)), ACTS[state][key].f2);
      }
      assert.deepEqual(producersOf(r, 0, 0, "findings"), []);
      // One producer position per grouped row; boundaries 3 per nonempty field; 3 × 1 index entries.
      assert.deepEqual(r.elementStorage(), { producers: grouped, boundaries: 6, fields: 3 });
      assert.deepEqual(r.storage(), { requests: 3, references: 2, groups: 3, positions: rows });
      report(t, state, m, r);
    });
  }

  test("bad lookups: the result position first, then the reducer and its tag, then the element", () => {
    const r = ran(FINDINGS, [["K", KMNO], ["A", STATES.add]]);
    const counted = ran(
      checked(summarize("K", "A", BY_METHOD, [["n", COUNT], ["findings", collectOf(FINDING)]]), DECLS),
      [["K", KMNO], ["A", STATES.add]],
    );
    const result = /no result row/;
    const reducer = /no reducer/;
    const element = /no element/;
    for (const bad of [3, -1, 1.5, Number.NaN, -0, "1", 2 ** 53]) {
      assert.throws(() => r.producers(bad as number, 9, 9), (e) => e instanceof RangeError && result.test(e.message), String(bad));
    }
    for (const bad of [1, -1, 0.5, "0"]) {
      assert.throws(() => r.producers(1, bad as number, 9), (e) => e instanceof RangeError && reducer.test(e.message), String(bad));
    }
    // A count reducer: TypeError, before the element position is read.
    assert.throws(() => counted.producers(1, 0, 99), TypeError);
    assert.throws(() => counted.producers(3, 0, 0), RangeError);
    // m has two elements; o's empty Set has none.
    assert.throws(() => r.producers(1, 0, 2), (e) => e instanceof RangeError && element.test(e.message));
    assert.throws(() => r.producers(0, 0, 0), (e) => e instanceof RangeError && element.test(e.message));
    assert.throws(() => counted.producers(1, 1, -1), RangeError);
  });

  test("direct expansion: (m,f1), (m,f2), (n,f1), (n,f2), each element traced to its acts", () => {
    const EXPAND = checkedOp(["expand", ["S"], field(row, "findings")], [["S", "relation", set(OUT)]]);
    const EXPANDED = record(["left", OUT], ["value", ref]);
    for (const state of ALL_STATES) {
      const r = ran(FINDINGS, [["K", KMNO], ["A", STATES[state]]]);
      const x = opRan(EXPAND, [["S", r.result]]);
      const expected = [
        [["left", OUT_ROWS[1]], ["value", R(F1)]],
        [["left", OUT_ROWS[1]], ["value", R(F2)]],
        [["left", OUT_ROWS[2]], ["value", R(F1)]],
        [["left", OUT_ROWS[2]], ["value", R(F2)]],
      ];
      same(x.result, make(set(EXPANDED), expected));
      expected.forEach((e, j) => same(x.resultRow(j), make(EXPANDED, e), `${state} row ${j}`));
      const l = x.links();
      assert.ok(l.kind === "expand");
      assert.deepEqual(l.ranges, [[0, 0], [0, 2], [2, 4]]);
      expectDigest(x.result, 499, DIGEST21.expansion, state);
      // Each expanded row: its input position is the summary's result position, an exact copy by
      // argument passing; its offset in that input's range is the element position.
      const traced = [0, 1, 2, 3].map((j) => {
        const [input, position] = x.expansionSource(j);
        assert.equal(position, null);
        const e = j - x.expansionRange(input)[0];
        return r.producers(input, 0, e);
      });
      const t = TABLE[state];
      assert.deepEqual(traced, [t.m.f1, t.m.f2, t.n.f1, t.n.f2], state);
      const a = ACTS[state];
      assert.deepEqual(traced.map((ps) => ps.map((p) => actAt(r, p))), [a.m.f1, a.m.f2, a.n.f1, a.n.f2], state);
    }
    // (m,f2): position 1 is e2 in Start and e3 in Replace; Add has e3 and e4. (n,f1) moves from 3 to 4
    // while its act stays e6.
    assert.deepEqual(ACTS.start.m.f2, ["e2"]);
    assert.deepEqual(ACTS.replace.m.f2, ["e3"]);
    assert.deepEqual(TABLE.start.n.f1, [3]);
    assert.deepEqual(TABLE.add.n.f1, [4]);
  });

  test("both collections on Add: sources {}, {e1,e3,e4}, {e5,e6}; 32 runs, 29 nodes, ten producers", (t) => {
    const s = checked(summarize("K", "A", BY_METHOD, [["sources", collectOf(SOURCES)], ["findings", collectOf(FINDING)]]), DECLS);
    assert.deepEqual(summaryType(s), set(OUT2));
    const m = new ExpressionWork();
    const r = ran(s, [["K", KMNO], ["A", STATES.add]], m);
    const expected = [
      [["findings", []], ["key", En(EO)], ["sources", []]],
      [["findings", [R(F1), R(F2)]], ["key", En(EM)], ["sources", [R(1), R(3), R(4)]]],
      [["findings", [R(F1), R(F2)]], ["key", En(EN)], ["sources", [R(5), R(6)]]],
    ];
    same(r.result, make(set(OUT2), expected));
    expected.forEach((e, j) => same(r.resultRow(j), make(OUT2, e), `row ${j}`));
    // Sorted by findings first, then key: o, m, n.
    assert.deepEqual(r.links().requests, [2, 0, 1]);
    // E on six rows (12) and each V (2) on five grouped rows, twice.
    assert.equal(m.executed, 12 + 2 * 2 * 5);
    assert.equal(m.executed, 32);
    // Type: 5 + sources Set(Ref) 2 = 7. Payload: 1, o 1 + 1 + 1 + 1, m 1 + 3 + 1 + 4, n 1 + 3 + 1 + 3.
    assert.equal(r.resultNodes, 7 + 1 + 4 + 9 + 8);
    assert.equal(r.resultNodes, 29);
    expectDigest(r.result, 387, DIGEST21.both, "both collections");
    // Each source has one producer at its own position in A: the act it names.
    for (const j of [1, 2]) {
      const sources = producersOf(r, j, 0, "sources");
      const { value } = inspectValue(fieldOf(r.resultRow(j), "sources"));
      sources.forEach((ps, e) => {
        assert.equal(ps.length, 1);
        const address = (value as unknown as { address: Uint8Array }[])[e]!.address;
        assert.equal(actAt(r, ps[0]!), `e${address[0]}`);
      });
    }
    assert.deepEqual(producersOf(r, 1, 0, "sources"), [[0], [1], [2]]);
    assert.deepEqual(producersOf(r, 2, 0, "sources"), [[3], [4]]);
    assert.deepEqual(producersOf(r, 1, 1, "findings"), [[0], [1, 2]]);
    assert.deepEqual(producersOf(r, 2, 1, "findings"), [[4], [3]]);
    // In m's row, element 1 of sources comes from [1] and element 1 of findings from [1,2].
    assert.deepEqual(r.producers(1, 0, 1), [1]);
    assert.deepEqual(r.producers(1, 1, 1), [1, 2]);
    // c = 2 collect reducers and s = 5 grouped rows: ten positions. Boundaries: m 3 + 4, n 3 + 3.
    assert.deepEqual(r.elementStorage(), { producers: 10, boundaries: 13, fields: 6 });
    report(t, "both collections", m, r);
  });

  test("with a count n declared first: reducer 1 is sources, reducer 2 findings; reducer 0 throws TypeError", (t) => {
    const s = checked(summarize("K", "A", BY_METHOD, [
      ["n", COUNT], ["sources", collectOf(SOURCES)], ["findings", collectOf(FINDING)],
    ]), DECLS);
    const OUT3 = record(["findings", set(ref)], ["key", entity], ["n", num], ["sources", set(ref)]);
    assert.deepEqual(summaryType(s), set(OUT3));
    assert.deepEqual(s.reducerTags(), ["count", "collect", "collect"]);
    const m = new ExpressionWork();
    const r = ran(s, [["K", KMNO], ["A", STATES.add]], m);
    same(r.result, make(set(OUT3), [
      [["findings", []], ["key", En(EO)], ["n", N(0)], ["sources", []]],
      [["findings", [R(F1), R(F2)]], ["key", En(EM)], ["n", N(3)], ["sources", [R(1), R(3), R(4)]]],
      [["findings", [R(F1), R(F2)]], ["key", En(EN)], ["n", N(2)], ["sources", [R(5), R(6)]]],
    ]));
    // In m's row element 1 comes from [1] and [1,2] respectively.
    assert.deepEqual(r.producers(1, 1, 1), [1]);
    assert.deepEqual(r.producers(1, 2, 1), [1, 2]);
    assert.throws(() => r.producers(1, 0, 1), TypeError);
    // A count adds one type node and one payload node per row: 29 + 1 + 3.
    assert.equal(r.resultNodes, 33);
    assert.equal(m.executed, 32);
    report(t, "count first", m, r);
  });
});

describe("relations.md §21: follow both copies", () => {
  const PROJECT = checkedOp(["project", ["S"], rec(["findings", field(row, "findings")])], [["S", "relation", set(OUT)]]);
  const PROJECTED = record(["findings", set(ref)]);
  const EXPAND = checkedOp(["expand", ["P"], field(row, "findings")], [["P", "relation", set(PROJECTED)]]);
  const EXPANDED = record(["left", PROJECTED], ["value", ref]);
  // Every A position behind f1 and f2, through both copies of the nonempty set.
  const FOLLOWED: Record<State, { positions: number[][]; acts: string[][] }> = {
    start: { positions: [[0, 3], [1, 2]], acts: [["e1", "e6"], ["e2", "e5"]] },
    replace: { positions: [[0, 3], [1, 2]], acts: [["e1", "e6"], ["e3", "e5"]] },
    add: { positions: [[0, 4], [1, 2, 3]], acts: [["e1", "e6"], ["e3", "e4", "e5"]] },
  };

  for (const state of ALL_STATES) {
    test(`${state}: project to findings, expand, and follow every contributing copy`, () => {
      const r = ran(FINDINGS, [["K", KMNO], ["A", STATES[state]]]);
      const p = opRan(PROJECT, [["S", r.result]]);
      same(p.result, make(set(PROJECTED), [[["findings", []]], [["findings", [R(F1), R(F2)]]]]));
      // {} from summary row 0 and {f1,f2} from rows 1 and 2.
      assert.deepEqual(contributors(p), [[0], [1, 2]]);
      expectDigest(p.result, 120, DIGEST21.projected, state);
      const x = opRan(EXPAND, [["P", p.result]]);
      const nonempty = [["findings", [R(F1), R(F2)]]];
      same(x.result, make(set(EXPANDED), [[["left", nonempty], ["value", R(F1)]], [["left", nonempty], ["value", R(F2)]]]));
      expectDigest(x.result, 275, DIGEST21.afterProjection, state);
      const followed = [0, 1].map((j) => {
        const [input] = x.expansionSource(j);
        const e = j - x.expansionRange(input)[0];
        // The projected field is a copy of the summary's findings field, so the element position
        // holds in each contributing summary row.
        return contributors(p)[input]!.flatMap((sp) => r.producers(sp, 0, e)).sort((a, b) => a - b);
      });
      assert.deepEqual(followed, FOLLOWED[state].positions);
      assert.deepEqual(followed.map((ps) => ps.map((q) => actAt(r, q))), FOLLOWED[state].acts);
    });
  }

  test("an unrelated supplied copy expands to the same bytes, with its explanation ending at the supplied rows", () => {
    const r = ran(FINDINGS, [["K", KMNO], ["A", STATES.add]]);
    const p = opRan(PROJECT, [["S", r.result]]);
    const produced = opRan(EXPAND, [["P", p.result]]);
    const supplied = make(set(PROJECTED), [[["findings", [R(F2), R(F1)]]], [["findings", []]]]);
    const x = opRan(EXPAND, [["P", supplied]]);
    expectDigest(x.result, 275, DIGEST21.afterProjection, "supplied copy");
    assert.deepEqual(encodeValue(x.result).bytes, encodeValue(produced.result).bytes);
    // Equal values, different handles: the supplied relation is the run's input, not a run result.
    same(supplied, p.result);
    assert.equal(x.input, supplied);
    assert.notEqual(x.input, p.result);
    // Its links reach the supplied rows only: both elements come from supplied row 1.
    assert.deepEqual(x.expansionSource(0), [1, null]);
    assert.deepEqual(x.expansionSource(1), [1, null]);
  });

  test("A empty: ({},m), ({},n), ({},o); K empty: no rows; omitting either argument fails binding", () => {
    const m = new ExpressionWork();
    const empty = ran(FINDINGS, [["K", KMNO], ["A", make(set(ACT), [])]], m);
    assert.equal(m.executed, 0);
    same(empty.result, make(set(OUT), [outRow([], EM), outRow([], EN), outRow([], EO)]));
    assert.deepEqual(empty.links().requests, [0, 1, 2]);
    assert.deepEqual(empty.links().groups, [[], [], []]);
    // 5 + 1 + 3 × 3.
    assert.equal(empty.resultNodes, 15);
    expectDigest(empty.result, 66, DIGEST21.emptyA, "A empty");
    assert.throws(() => empty.producers(0, 0, 0), RangeError);
    assert.deepEqual(empty.elementStorage(), { producers: 0, boundaries: 0, fields: 3 });
    const km = new ExpressionWork();
    const noK = ran(FINDINGS, [["K", keysE()], ["A", STATES.add]], km);
    // E still runs on every row; no V runs.
    assert.equal(km.executed, 12);
    assert.equal(noK.resultSize, 0);
    assert.equal(noK.resultNodes, 6);
    expectDigest(noK.result, 54, DIGEST21.emptyK, "K empty");
    assert.throws(() => noK.producers(0, 0, 0), RangeError);
    assert.deepEqual(noK.elementStorage(), { producers: 0, boundaries: 0, fields: 0 });
    const bm = new ExpressionWork();
    invalidBinding(FINDINGS, [["A", STATES.add]], "no K", bm);
    invalidBinding(FINDINGS, [["K", KMNO]], "no A", bm);
    invalidBinding(FINDINGS, [], "neither", bm);
    assert.equal(bm.executed, 0);
    assert.equal(bm.summaries, 0);
  });

  test("reuse: changed inspected arrays and bindings leave old runs and their links alone", () => {
    const start = ran(FINDINGS, [["K", KMNO], ["A", STATES.start]]);
    const before = start.links();
    const p = start.producers(1, 0, 1);
    p.push(99);
    p.length = 0;
    start.producers(2, 0, 0).reverse();
    start.links().groups[1]!.pop();
    start.group(1).pop();
    start.reducerTags().pop();
    const shown = inspectValue(start.resultRow(1));
    (shown.value as [string, unknown][])[0]![1] = [];
    // The same plan with other bindings in between.
    const add = ran(FINDINGS, [["A", STATES.add], ["K", keysE(EM)]]);
    assert.deepEqual(add.producers(0, 0, 1), [1, 2]);
    assert.deepEqual(start.producers(1, 0, 1), [1]);
    assert.notEqual(start.producers(1, 0, 1), start.producers(1, 0, 1));
    assert.deepEqual(start.links(), before);
    assert.deepEqual(start.reducerTags(), ["collect"]);
    same(start.resultRow(1), make(OUT, OUT_ROWS[1]));
    expectDigest(start.result, 202, DIGEST21.findings);
    same(start.input, STATES.start);
    same(start.domain, KMNO);
  });

  test("a collected Set, a result row and the result cost what equal rebuilt values cost when wrapped", () => {
    const s = checked(summarize("K", "A", BY_METHOD, [["sources", collectOf(SOURCES)], ["findings", collectOf(FINDING)]]), DECLS);
    const r = ran(s, [["K", KMNO], ["A", STATES.add]]);
    const m = r.resultRow(1);
    const take = checkExpression(field(param("x"), "sources"), undefined, [["x", "value", OUT2]]);
    assert.ok(take.ok);
    const taken = runExpression(take.expression, undefined, [["x", m]]);
    assert.ok(taken.ok);
    const rebuiltSet = make(set(ref), [R(4), R(1), R(3)]);
    const rebuiltRow = make(OUT2, [["findings", [R(F2), R(F1)]], ["key", En(EM)], ["sources", [R(3), R(1), R(4)]]]);
    const rebuiltResult = make(set(OUT2), [
      [["findings", [R(F1), R(F2)]], ["key", En(EN)], ["sources", [R(5), R(6)]]],
      [["findings", []], ["key", En(EO)], ["sources", []]],
      [["findings", [R(F1), R(F2)]], ["key", En(EM)], ["sources", [R(1), R(3), R(4)]]],
    ]);
    for (const [ty, reused, rebuilt, payload] of [
      [set(ref), taken.value, rebuiltSet, 4],
      [OUT2, m, rebuiltRow, 9],
      [set(OUT2), r.result, rebuiltResult, 1 + 4 + 9 + 8],
    ] as const) {
      same(reused, rebuilt);
      const wrap = checkExpression(someOf(param("x")), undefined, [["x", "value", ty]]);
      assert.ok(wrap.ok);
      const a = new ExpressionWork();
      const b = new ExpressionWork();
      assert.ok(runExpression(wrap.expression, undefined, [["x", reused]], a).ok);
      assert.ok(runExpression(wrap.expression, undefined, [["x", rebuilt]], b).ok);
      assert.equal(a.constructedNodes, b.constructedNodes);
      assert.equal(a.constructedNodes, 1 + nodesOf(ty) + 1 + payload);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 2: relations.md §§1, 5 and 8 in scope, values at their own types and refusals

describe("relations.md §1 step 4: collect authors over a published result", () => {
  // R(findings Set(Ref), method Entity) = {(m,{a,b}), (n,{b}), (o,{})}. a and b repeat 0a and 0b.
  // The headers (author Key, ref Ref) are {(K,a), (J,b)}, with J and K repeating 4a and 4b.
  const [A_, B_, J, K] = [0x0a, 0x0b, 0x4a, 0x4b];
  const R_TY = record(["findings", set(ref)], ["method", entity]);
  const H_TY = record(["author", keyTy], ["ref", ref]);
  const RR = make(set(R_TY), [
    [["findings", [R(A_), R(B_)]], ["method", En(EM)]],
    [["findings", [R(B_)]], ["method", En(EN)]],
    [["findings", []], ["method", En(EO)]],
  ]);
  const H = make(set(H_TY), [[["author", Ky(K)], ["ref", R(A_)]], [["author", Ky(J)], ["ref", R(B_)]]]);
  const X_TY = record(["left", R_TY], ["value", ref]);
  const AM_TY = record(["author", keyTy], ["method", entity]);
  const EXPAND = checkedOp(["expand", ["R"], field(row, "findings")], [["R", "relation", set(R_TY)]]);
  const JOIN = checkedOp(["join", ["X"], ["H"], field(row, "value"), field(row, "ref")],
    [["H", "relation", set(H_TY)], ["X", "relation", set(X_TY)]]);
  const JR_TY = record(["left", X_TY], ["right", H_TY]);
  const PICK = checkedOp(["project", ["J"], rec(
    ["author", field(field(row, "right"), "author")],
    ["method", field(field(field(row, "left"), "left"), "method")],
  )], [["J", "relation", set(JR_TY)]]);
  const KEYS = checkedOp(["project", ["R"], rec(["key", field(row, "method")])], [["R", "relation", set(R_TY)]]);
  const AUTHORS = checked(summarize("K", "S", field(row, "method"), [["authors", collectOf(field(row, "author"))]]),
    [["K", "relation", set(KEY_E)], ["S", "relation", set(AM_TY)]]);
  const A_OUT = record(["authors", set(keyTy)], ["key", entity]);

  test("{(m,{J,K}), (n,{J}), (o,{})}, each author traced to its header and finding", () => {
    const x = opRan(EXPAND, [["R", RR]]);
    // ((m,{a,b}),a), ((m,{a,b}),b), ((n,{b}),b); o expands to nothing.
    assert.equal(x.resultSize, 3);
    const j = opRan(JOIN, [["X", x.result], ["H", H]]);
    const step3 = opRan(PICK, [["J", j.result]]);
    // (author, method) in whole-row order: (J,m), (J,n), (K,m).
    same(step3.result, make(set(AM_TY), [
      [["author", Ky(J)], ["method", En(EM)]],
      [["author", Ky(J)], ["method", En(EN)]],
      [["author", Ky(K)], ["method", En(EM)]],
    ]));
    const k = opRan(KEYS, [["R", RR]]);
    same(k.result, KMNO);
    const r = ran(AUTHORS, [["K", k.result], ["S", step3.result]]);
    // Sets compare element by element, then by length: {} < {J} < {J,K}. Rows o, n, m.
    same(r.result, make(set(A_OUT), [
      [["authors", []], ["key", En(EO)]],
      [["authors", [Ky(J)]], ["key", En(EN)]],
      [["authors", [Ky(J), Ky(K)]], ["key", En(EM)]],
    ]));
    assert.deepEqual(r.links().requests, [2, 1, 0]);
    assert.deepEqual(r.links().groups, [[], [1], [0, 2]]);
    assert.deepEqual(producersOf(r, 2, 0, "authors"), [[0], [2]]);
    assert.deepEqual(producersOf(r, 1, 0, "authors"), [[1]]);
    // K in m's row: step-3 row 2, from the one joined pair whose header is (K,a) and whose expanded
    // row came from the finding a of (m,{a,b}).
    const [pair] = contributors(step3)[r.producers(2, 0, 1)[0]!]!;
    const [left, right] = j.pairSources(pair!);
    same(j.rightRow(right), make(H_TY, [["author", Ky(K)], ["ref", R(A_)]]));
    // R in whole-row order compares findings first: {} (o) 0, {a,b} (m) 1, {b} (n) 2.
    assert.deepEqual(x.expansionSource(left), [1, null]);
    same(x.resultRow(left), make(X_TY, [["left", [["findings", [R(A_), R(B_)]], ["method", En(EM)]]], ["value", R(A_)]]));
    // Requesting only the methods of step 3 would lose o.
    const fromStep3 = opRan(checkedOp(["project", ["S"], rec(["key", field(row, "method")])], [["S", "relation", set(AM_TY)]]), [["S", step3.result]]);
    assert.equal(ran(AUTHORS, [["K", fromStep3.result], ["S", step3.result]]).resultSize, 2);
  });
});

describe("relations.md §5 with count, collect, sum and mean together", () => {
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
  // Whole-row order compares amount, then item, rank and tag: b (−1) 0, d (0) 1, c (1/2, x, 1) 2,
  // a (1/2, x, 3) 3, e (5) 4. x is [0,2,3], y [1], w [4].
  const ITEM_DECLS: ParameterDeclaration[] = [["A", "relation", set(ITEM_TY)], ["K", "relation", set(record(["key", text]))]];
  const keysT = (...ks: string[]) => make(set(record(["key", text])), ks.map((k) => [["key", T(k)]]));
  const AMOUNT = field(row, "amount");
  const ALL4 = [["n", COUNT], ["amounts", collectOf(AMOUNT)], ["total", sumOf(AMOUNT)], ["avg", meanOf(AMOUNT)]];
  const OUT5 = record(["amounts", set(num)], ["avg", option(num)], ["key", text], ["n", num], ["total", option(num)]);
  const out5 = (amounts: Target[], avg: Target | null, key: string, n: number, total: Target | null) => [
    ["amounts", amounts], ["avg", avg === null ? none : some(avg)], ["key", T(key)], ["n", N(n)], ["total", total === null ? none : some(total)],
  ];

  test("x: 3, {−1,1/2}, Some(0), Some(0); y: 1, {0}, Some(0), Some(0); z: 0, {}, None, None", () => {
    const s = checked(summarize("K", "A", field(row, "item"), ALL4), ITEM_DECLS);
    assert.deepEqual(summaryType(s), set(OUT5));
    for (const [rows, keys] of [[ITEM_ROWS, keysT("x", "y", "z")], [[...ITEM_ROWS].reverse(), keysT("z", "y", "x")]] as const) {
      const r = ran(s, [["K", keys], ["A", make(set(ITEM_TY), rows)]]);
      // The amounts sort first: {} < {−1,1/2} < {0}, so z, x, y.
      same(r.result, make(set(OUT5), [
        out5([], null, "z", 0, null),
        out5([N(-1), N(1, 2)], N(0), "x", 3, N(0)),
        out5([N(0)], N(0), "y", 1, N(0)),
      ]));
      assert.deepEqual(r.links().requests, [2, 0, 1]);
      assert.deepEqual(r.links().groups, [[], [0, 2, 3], [1]]);
      // −1 from b; 1/2 from c and a; y's 0 from d. The count is reducer 0 and the collect reducer 1.
      assert.deepEqual(producersOf(r, 1, 1, "amounts"), [[0], [2, 3]]);
      assert.deepEqual(producersOf(r, 2, 1, "amounts"), [[1]]);
      for (const d of [0, 2, 3]) assert.throws(() => r.producers(1, d, 0), TypeError);
      // Type 3 + 4 + 1 (the collect's Number) + 2 = 10. Payload: 1, z 1 + 1 + 1 + 1 + 1 + 1, x
      // 1 + 3 + 2 + 1 + 1 + 2, y 1 + 2 + 2 + 1 + 1 + 2.
      assert.equal(r.resultNodes, 10 + 1 + 6 + 10 + 9);
    }
  });

  test("after projecting to (amount, item): x has 2, {−1,1/2}, Some(−1/4), Some(−1/2); 1/2 has one producer", () => {
    const P_TY = record(["amount", num], ["item", text]);
    const proj = opRan(checkedOp(["project", ["A"], rec(["amount", AMOUNT], ["item", field(row, "item")])], [["A", "relation", set(ITEM_TY)]]), [["A", make(set(ITEM_TY), ITEM_ROWS)]]);
    assert.deepEqual(contributors(proj), [[0], [1], [2, 3], [4]]);
    const s = checked(summarize("K", "P", field(row, "item"), ALL4), [["K", "relation", set(record(["key", text]))], ["P", "relation", set(P_TY)]]);
    const r = ran(s, [["K", keysT("x", "y", "z")], ["P", proj.result]]);
    same(r.result, make(set(OUT5), [
      out5([], null, "z", 0, null),
      out5([N(-1), N(1, 2)], N(-1, 4), "x", 2, N(-1, 2)),
      out5([N(0)], N(0), "y", 1, N(0)),
    ]));
    // The one projected 1/2 row has contributors c and a.
    assert.deepEqual(producersOf(r, 1, 1, "amounts"), [[0], [2]]);
    assert.deepEqual(r.producers(1, 1, 1).flatMap((p) => contributors(proj)[p]!), [2, 3]);
  });
});

describe("collected values at their own types (brief, evidence 2)", () => {
  test("relations.md §8: whole roster rows on one requested constant key give exactly the supplied set", () => {
    const ROSTER = record(["signer", keyTy]);
    const KB = record(["key", bool]);
    const decls: ParameterDeclaration[] = [["K", "relation", set(KB)], ["roster", "relation", set(ROSTER)]];
    const s = checked(summarize("K", "roster", lit(TRUE), [["rows", collectOf(row)]]), decls);
    assert.deepEqual(summaryType(s), set(record(["key", bool], ["rows", set(ROSTER)])));
    const TRUE_K = make(set(KB), [[["key", B(true)]]]);
    for (const signers of [[0x4b, 0x4a], [0x4b], []]) {
      const roster = make(set(ROSTER), signers.map((k) => [["signer", Ky(k)]]));
      const r = ran(s, [["K", TRUE_K], ["roster", roster]]);
      same(fieldOf(r.resultRow(0), "rows"), make(set(ROSTER), signers.map((k) => [["signer", Ky(k)]])));
      same(fieldOf(r.resultRow(0), "rows"), roster);
      // Each row produces itself: element e from roster position e.
      assert.deepEqual(producersOf(r, 0, 0, "rows"), signers.map((_, e) => [e]));
    }
  });

  test("Some(false), None and a nested Set are collected at their types", () => {
    const OPT = record(["flag", option(bool)], ["id", num], ["nums", set(num)]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(OPT)], ["K", "relation", set(record(["key", bool]))]];
    const s = checked(summarize("K", "A", lit(TRUE), [["flags", collectOf(field(row, "flag"))], ["sets", collectOf(field(row, "nums"))]]), decls);
    assert.deepEqual(summaryType(s), set(record(["flags", set(option(bool))], ["key", bool], ["sets", set(set(num))])));
    const A = make(set(OPT), [
      [["flag", some(B(false))], ["id", N(0)], ["nums", [N(1), N(2)]]],
      [["flag", none], ["id", N(1)], ["nums", []]],
      [["flag", some(B(false))], ["id", N(2)], ["nums", [N(2), N(1)]]],
      [["flag", some(B(true))], ["id", N(3)], ["nums", []]],
    ]);
    const r = ran(s, [["K", make(set(record(["key", bool])), [[["key", B(true)]]])], ["A", A]]);
    // In A: (None,1,{}) 0, (Some(false),0,{1,2}) 1, (Some(false),2,{1,2}) 2, (Some(true),3,{}) 3.
    same(fieldOf(r.resultRow(0), "flags"), make(set(option(bool)), [none, some(B(false)), some(B(true))]));
    same(fieldOf(r.resultRow(0), "sets"), make(set(set(num)), [[], [N(1), N(2)]]));
    assert.deepEqual(producersOf(r, 0, 0, "flags"), [[0], [1, 2], [3]]);
    assert.deepEqual(producersOf(r, 0, 1, "sets"), [[0, 3], [1, 2]]);
  });

  test("a computed 1/4 + 1/4 equals a supplied 1/2 + 0: one element with both producers", () => {
    const FR = record(["a", num], ["b", num]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(FR)], ["K", "relation", set(record(["key", bool]))]];
    const s = checked(summarize("K", "A", lit(TRUE), [["sums", collectOf(add(field(row, "a"), field(row, "b")))]]), decls);
    // a orders the rows: (1/4,1/4) 0, (1/2,0) 1.
    const A = make(set(FR), [[["a", N(1, 2)], ["b", N(0)]], [["a", N(1, 4)], ["b", N(1, 4)]]]);
    const r = ran(s, [["K", make(set(record(["key", bool])), [[["key", B(true)]]])], ["A", A]]);
    same(fieldOf(r.resultRow(0), "sums"), make(set(num), [N(1, 2)]));
    assert.deepEqual(producersOf(r, 0, 0, "sums"), [[0, 1]]);
  });
});

describe("static refusals (brief, evidence 2; relations.md §8)", () => {
  const AM = [["A", "relation", set(ACT)], ["K", "relation", set(KEY_E)]] as ParameterDeclaration[];
  const item = (reducers: unknown, e: unknown = BY_METHOD) => summarize("K", "A", e, reducers);

  test("bad arity, a leaked binder, a duplicate name across tags and an invalid dead arm", () => {
    invalidProgram(item([["c", ["collect"]]]), AM, "collect without V");
    invalidProgram(item([["c", ["collect", FINDING, FINDING]]]), AM, "collect of two");
    invalidProgram(item([["c", ["Collect", FINDING]]]), AM, "case matters");
    const boundE = caseOf(someOf(BY_METHOD), BY_METHOD, "q", local("q"));
    assert.ok(checkSummary(item([["c", collectOf(FINDING)]], boundE), AM).ok);
    invalidProgram(item([["c", collectOf(local("q"))]], boundE), AM, "E's binder in V");
    const boundV = caseOf(someOf(FINDING), FINDING, "q", local("q"));
    invalidProgram(item([["c", collectOf(boundV)], ["d", collectOf(local("q"))]]), AM, "an earlier V's binder");
    invalidProgram(item([["x", collectOf(FINDING)], ["x", COUNT]]), AM, "collect and count named alike");
    invalidProgram(item([["x", sumOf(lit(ONE))], ["x", collectOf(FINDING)]]), AM, "sum and collect named alike");
    invalidProgram(item([["key", collectOf(FINDING)]]), AM, "a collect called key");
    invalidProgram(item([["c", collectOf(ifThen(lit(TRUE), FINDING, field(row, "missing")))]]), AM, "a dead arm reads no field");
    invalidProgram(item([["c", collectOf(ifThen(lit(TRUE), FINDING, BY_METHOD))]]), AM, "unlike arm types");
    invalidProgram(item([["c", collectOf(field(row, "key"))]]), AM, "a field only in K");
    invalidProgram(item([["n", COUNT], ["c", collectOf(field(row, "n"))]]), AM, "a sibling field");
    // list and first check from slice 3.50 (docs/alg2/3-50-ordered-choices.md).
    assert.ok(checkSummary(item([["l", ["list", FINDING, []]]]), AM).ok);
    assert.ok(checkSummary(item([["f", ["first", []]]]), AM).ok);
    // Slice 3.52 (docs/alg2/3-52-collection-items.md) checks the List and Set constructors: this two-item
    // set is now an arity fault, a well-formed one checks, and prefix stays deferred.
    invalidProgram(item([["c", collectOf(["set", [FINDING]])]]), AM, "a set constructor with two items");
    assert.ok(checkSummary(item([["c", collectOf(["set", ref, [FINDING]])]]), AM).ok);
    invalidProgram(item([["c", collectOf(["set", entity, [FINDING]])]]), AM, "a Ref item in a Set of Entity");
    // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of two Refs is a
    // type fault now. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): occurrence of two Refs is a type fault.
    invalidProgram(item([["c", collectOf(["prefix", FINDING, FINDING])]]), AM, "prefix of Refs");
    invalidProgram(item([["c", collectOf(["occurrence", FINDING, FINDING])]]), AM, "occurrence of Refs");
    const MEDIA = ["field", ["literal", make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array() })], "media"];
    // Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): collecting a Bytes selection
    // checks, Text from media and List(Number) from octets.
    assert.ok(checkSummary(item([["c", collectOf(MEDIA)]]), AM).ok);
    assert.ok(checkSummary(item([["c", collectOf([MEDIA[0], MEDIA[1], "octets"])]]), AM).ok);
    // The first failure in declaration order wins, whichever valid item precedes it.
    invalidProgram(item([["z", collectOf(field(row, "missing"))], ["a", ["list", FINDING, []]]]), AM);
    invalidProgram(item([["z", ["list", FINDING, []]], ["a", collectOf(field(row, "missing"))]]), AM);
    // The order entry with the Bytes selection checks now, so the later fault at a decides.
    invalidProgram(item([["z", ["list", FINDING, [[MEDIA, "asc"]]]], ["a", collectOf(field(row, "missing"))]]), AM, "a later fault after a selection");
    assert.ok(checkSummary(item([["z", ["list", FINDING, [[MEDIA, "asc"]]]]]), AM).ok);
    // The superseded deferral (3.52): the malformed set constructor in an order is now the first fault.
    invalidProgram(item([["z", ["list", FINDING, [[["set", [FINDING]], "asc"]]]], ["a", collectOf(field(row, "missing"))]]), AM);
  });

  test("a stopping term only on an unrequested row never runs", () => {
    // p's row squares a 1,023-octet Number: 1023 · 1023 + 1 + 2046 · 2 units, above the allowance.
    const BIG = record(["k", entity], ["v", num]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(BIG)], ["K", "relation", set(KEY_E)]];
    const v = field(row, "v");
    const s = checked(summarize("K", "A", field(row, "k"), [["sq", collectOf(mul(v, v))]]), decls);
    assert.ok(1023 * 1023 + 1 + 2046 * 2 > MAX_ARITHMETIC_UNITS);
    const A = make(set(BIG), [[["k", En(EM)], ["v", N(2)]], [["k", En(EP)], ["v", N(X(1023))]]]);
    const m = new ExpressionWork();
    const r = ran(s, [["K", keysE(EM, EO)], ["A", A]], m);
    // E (field, row) on both rows; V (mul, two fields, two rows) on m's row only.
    assert.equal(m.executed, 4 + 5);
    same(fieldOf(r.resultRow(links0(r, 0)), "sq"), make(set(num), [N(4)]));
    assert.throws(() => runSummary(s, [["K", keysE(EM, EP)], ["A", A]]), ExecutionLimit);
  });
});

/** The result position of the request at K position k. */
function links0(r: SummaryRun, k: number): number {
  return r.links().requests.indexOf(k);
}

// ---------------------------------------------------------------------------------------------
// Brief, evidence 3: sizes at the limit, each distinct element charged per field and request

const KB = record(["key", bool]);
const ID_K = record(["id", num], ["k", bool]);
const FLAG_DECLS: ParameterDeclaration[] = [["A", "relation", set(ID_K)], ["K", "relation", set(KB)], ["flags", "value", list(bool)]];
const flagsOf = (f: number) => make(list(bool), new Array<Target>(f).fill(B(true)));
const kb = (...ks: boolean[]) => make(set(KB), ks.map((k) => [["key", B(k)]]));
const idRows = (...ks: boolean[]) => make(set(ID_K), ks.map((k, i) => [["id", N(i)], ["k", B(k)]]));
const BY_K = field(row, "k");
const FLAGS = param("flags");
const flagPlan = (reducers: unknown) => checked(summarize("K", "A", BY_K, reducers), FLAG_DECLS);
// One Bool key and one collect of List(Bool): the type is Set, record, Bool, Set, List, Bool (6).
// A request holding the f-flag list: Set 1, row 1, key 1, field Set 1, list 1 + f. 11 + f.
const ONE_FIELD = [["c", collectOf(FLAGS)]];

describe("sizes at the limit (brief, evidence 3)", () => {
  test("one Bool key, two rows giving one List of f flags: 11 + f nodes; 65,525 fits, 65,526 stops", (t) => {
    const s = flagPlan(ONE_FIELD);
    assert.equal(nodesOf(summaryType(s)), 6);
    const m = new ExpressionWork();
    const r = ran(s, [["K", kb(true)], ["A", idRows(true, true)], ["flags", flagsOf(65_525)]], m);
    assert.equal(r.resultNodes, 11 + 65_525);
    assert.equal(r.resultNodes, MAX_NODES);
    assert.deepEqual(producersOf(r, 0, 0, "c"), [[0, 1]]);
    // E (field, row) on two rows; V (param) on both.
    assert.equal(m.executed, 4 + 2);
    report(t, "f = 65,525", m, r);
    const stop = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", kb(true)], ["A", idRows(true, true)], ["flags", flagsOf(65_526)]], stop), ExecutionLimit);
    assert.equal(stop.executed, 6, "both terms ran before the element was admitted");
    assert.equal(stop.summaries, 0);
  });

  test("two Bool requests each hit once: 15 + 2f; 32,760 fits and 32,761 stops", () => {
    // Type 6; K payload 1 + 2 × 2; m × r = 2; two elements of 1 + f.
    const s = flagPlan(ONE_FIELD);
    const r = ran(s, [["K", kb(false, true)], ["A", idRows(false, true)], ["flags", flagsOf(32_760)]]);
    assert.equal(r.resultNodes, 15 + 2 * 32_760);
    assert.deepEqual(producersOf(r, 0, 0, "c"), [[0]]);
    assert.deepEqual(producersOf(r, 1, 0, "c"), [[1]]);
    assert.throws(() => runSummary(s, [["K", kb(false, true)], ["A", idRows(false, true)], ["flags", flagsOf(32_761)]]), ExecutionLimit);
  });

  test("one hit and two such fields: 32,760 flags cost 65,536 nodes; one more flag stops", () => {
    // Type 3 + 3 + 3 = 9; K payload 3; m × r = 2; two elements of 1 + f: 16 + 2f.
    const s = flagPlan([["c", collectOf(FLAGS)], ["d", collectOf(FLAGS)]]);
    const r = ran(s, [["K", kb(true)], ["A", idRows(true)], ["flags", flagsOf(32_760)]]);
    assert.equal(r.resultNodes, 16 + 2 * 32_760);
    assert.equal(r.resultNodes, MAX_NODES);
    assert.throws(() => runSummary(s, [["K", kb(true)], ["A", idRows(true)], ["flags", flagsOf(32_761)]]), ExecutionLimit);
  });

  test("a later arithmetic term after a collection that exceeds the limit never runs", () => {
    const s = flagPlan([["c", collectOf(FLAGS)], ["s", sumOf(mul(lit(ONE), lit(ONE)))]]);
    // With a small list the sum runs: 1 × 1 costs 1 + 1 + 2 · 2 = 6 units.
    const fits = new ExpressionWork();
    ran(s, [["K", kb(true)], ["A", idRows(true)], ["flags", flagsOf(3)]], fits);
    assert.equal(fits.arithmeticUnits, 6);
    // Type 8, K payload 3, m × r 2, h × q 1 and the element 1 + f: above the limit at f = 65,525.
    const m = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", kb(true)], ["A", idRows(true)], ["flags", flagsOf(65_525)]], m), ExecutionLimit);
    assert.equal(m.arithmeticUnits, 0);
    // E (2) and the collect's V (1); the sum's term (3) never ran.
    assert.equal(m.executed, 3);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 4: levels and type nodes at check time

describe("levels and type nodes at check time (brief, evidence 4)", () => {
  const nested = (d: number): Ty => {
    let t: Ty = bool;
    for (let i = 1; i < d; i += 1) t = option(t);
    return t;
  };
  const nestedValue = (d: number): unknown => {
    let v: unknown = B(true);
    for (let i = 1; i < d; i += 1) v = some(v);
    return v;
  };
  const deepDecls = (d: number): ParameterDeclaration[] => [
    ["A", "relation", set(record(["id", num]))], ["K", "relation", set(KB)], ["deep", "value", nested(d)],
  ];
  const deepPlan = summarize("K", "A", lit(TRUE), [["c", collectOf(param("deep"))]]);

  test("a term type of depth 125 fits: the outer Set, record and field Set make 128 levels", () => {
    const s = checked(deepPlan, deepDecls(125));
    const r = ran(s, [["K", kb(true)], ["A", make(set(record(["id", num])), [[["id", N(0)]]])], ["deep", make(nested(125), nestedValue(125))]]);
    same(fieldOf(r.resultRow(0), "c"), make(set(nested(125)), [nestedValue(125)]));
  });

  test("depth 126 stops during checking, after V is checked", () => {
    const cm = new ExpressionWork();
    assert.throws(() => checkSummary(deepPlan, deepDecls(126), cm), ExecutionLimit);
    assert.equal(cm.checked, 2);
  });

  const TUPLE_KEY = (b: number) => record(["key", tuple(b)]);
  const selfPlan = (reducers: unknown) => summarize("K", "K", field(row, "key"), reducers);
  const selfDecls = (b: number): ParameterDeclaration[] => [["K", "relation", set(TUPLE_KEY(b))]];
  const COLLECT_KEY = ["c", collectOf(field(row, "key"))];

  test("an excessive collect depth stops before reading the next reducer", () => {
    let reads = 0;
    const entries = [["c", collectOf(param("deep"))], ["n", COUNT]];
    Object.defineProperty(entries, 1, { get() { reads++; return ["n", COUNT]; } });
    const plan = summarize("K", "A", lit(TRUE), entries);
    assert.throws(() => checkSummary(plan, deepDecls(126)), ExecutionLimit);
    assert.equal(reads, 0);
    assert.ok(checkSummary(plan, deepDecls(125)).ok);
    assert.equal(reads, 1);
  });

  test("an excessive collect type size stops before reading the next reducer", () => {
    // With room reserved for count, the result type needs 2b + 6 nodes.
    let reads = 0;
    const entries = [COLLECT_KEY, ["n", COUNT]];
    Object.defineProperty(entries, 1, { get() { reads++; return ["n", COUNT]; } });
    const plan = selfPlan(entries);
    assert.throws(() => checkSummary(plan, selfDecls(32_766)), ExecutionLimit);
    assert.equal(reads, 0);
    assert.ok(checkSummary(plan, selfDecls(32_765)).ok);
    assert.equal(reads, 1);
  });

  test("K in both roles, collecting row.key: 2b + 5 type nodes; at b = 32,765 the empty result fits exactly", () => {
    const b = 32_765;
    const s = checked(selfPlan([COLLECT_KEY]), selfDecls(b));
    assert.equal(nodesOf(summaryType(s)), 2 * b + 5);
    const m = new ExpressionWork();
    const r = ran(s, [["K", make(set(TUPLE_KEY(b)), [])]], m);
    assert.equal(r.resultNodes, MAX_NODES);
    assert.equal(r.resultSize, 0);
    assert.equal(m.executed, 0);
  });

  test("adding count checks with 65,536 type nodes and stops at run time before E", () => {
    const b = 32_765;
    const s = checked(selfPlan([COLLECT_KEY, ["n", COUNT]]), selfDecls(b));
    assert.equal(nodesOf(summaryType(s)), MAX_NODES);
    const m = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", make(set(TUPLE_KEY(b)), [])]], m), ExecutionLimit);
    assert.equal(m.executed, 0);
  });

  test("at b = 32,766 collect alone stops during checking, once its V is checked", () => {
    const cm = new ExpressionWork();
    assert.throws(() => checkSummary(selfPlan([COLLECT_KEY]), selfDecls(32_766), cm), ExecutionLimit);
    // E and V are each field and row.
    assert.equal(cm.checked, 4);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 5: comparisons and the shared component allowance

describe("comparisons and component visits (brief, evidence 5)", () => {
  test("4,096 IDs under true collecting Time(37i mod 64): 64 elements, every position, 73 nodes", (t) => {
    const n = 4_096;
    const TT = record(["id", time], ["t", time]);
    // IDs ascend, so position i holds ID i.
    const A = make(set(TT), Array.from({ length: n }, (_, i) => [["id", Tm(i)], ["t", Tm((37 * i) % 64)]]));
    const s = checked(summarize("K", "A", lit(TRUE), [["times", collectOf(field(row, "t"))]]),
      [["A", "relation", set(TT)], ["K", "relation", set(KB)]]);
    const m = new ExpressionWork();
    const r = ran(s, [["K", kb(true)], ["A", A]], m);
    same(fieldOf(r.resultRow(0), "times"), make(set(time), Array.from({ length: 64 }, (_, v) => Tm(v))));
    // Element v is Time(v). Its producers are the IDs i with 37i ≡ v (mod 64), ascending.
    const expected = Array.from({ length: 64 }, (_, v) => Array.from({ length: n }, (_, i) => i).filter((i) => (37 * i) % 64 === v));
    const producers = producersOf(r, 0, 0, "times");
    assert.deepEqual(producers, expected);
    assert.deepEqual(producers.flat().sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i));
    // Type 3 + 2 = 5; payload: Set 1, row 1 + 1 + 1 + 64.
    assert.equal(r.resultNodes, 73);
    assert.ok(m.values.comparisons <= 131_072, `${m.values.comparisons} comparisons`);
    // E (literal) on every row; V (field, row) on every row.
    assert.equal(m.executed, n + 2 * n);
    assert.deepEqual(r.elementStorage(), { producers: n, boundaries: 65, fields: 1 });
    report(t, "4,096 IDs", m, r);
  });

  // V is if(c, r, r): c joins 512 equalities of two equal 1,022-flag lists with balanced and.
  const balanced = (k: number): unknown => (k === 1 ? bin("eq", param("p"), param("q")) : and(balanced(k / 2), balanced(k / 2)));
  const condition = balanced(512);
  const visitDecls = (arm: Ty): ParameterDeclaration[] => [
    ["A", "relation", set(record(["id", num]))], ["K", "relation", set(KB)],
    ["p", "value", list(bool)], ["q", "value", list(bool)], ["r", "value", arm],
  ];
  const visitBindings = (r: Value): Binding[] => [
    ["K", kb(true)], ["A", make(set(record(["id", num])), [[["id", N(0)]], [["id", N(1)]]])],
    ["p", flagsOf(1_022)], ["q", flagsOf(1_022)], ["r", r],
  ];
  const visitPlan = (arm: Ty) => checked(summarize("K", "A", lit(TRUE), [["c", collectOf(ifThen(condition, param("r"), param("r")))]]), visitDecls(arm));
  // Each equality visits the List and its 1,022 flags: 1,023. Two rows: 2 · 512 · 1,023.
  const CONDITIONS = 2 * 512 * 1_023;

  test("the conditions spend 1,047,552 and grouping three; Bool arms then compare in single visits", () => {
    assert.equal(CONDITIONS, 1_047_552);
    const m = new ExpressionWork();
    const r = ran(visitPlan(bool), visitBindings(TRUE), m);
    same(fieldOf(r.resultRow(0), "c"), make(set(bool), [B(true)]));
    assert.deepEqual(producersOf(r, 0, 0, "c"), [[0, 1]]);
    // Grouping sorts and walks two Bool keys and looks one up (3); the two equal Bool elements
    // are ordered and merged (2).
    assert.equal(m.values.components, CONDITIONS + 3 + 2);
  });

  test("guard: component visits are not reset before element ordering: 1,021-flag arms stop at 1,048,576", () => {
    const m = new ExpressionWork();
    assert.throws(() => runSummary(visitPlan(list(bool)), visitBindings(flagsOf(1_021)), m), ExecutionLimit);
    // 1,047,555 before ordering; the first element comparison needs 1,022 and 1,021 remain.
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(m.summaries, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 6: the 3.14 review case and one arithmetic allowance

describe("one run's arithmetic and occurrences in declaration order (brief, evidence 6)", () => {
  const KV = record(["k", bool], ["v", num]);
  const decls: ParameterDeclaration[] = [["A", "relation", set(KV)], ["K", "relation", set(KB)]];
  // false holds v = 1 (position 0), true v = 256^1022, a 1,023-octet Number (position 1).
  const A = make(set(KV), [[["k", B(false)], ["v", N(1)]], [["k", B(true)], ["v", N(X(1023))]]]);
  const V = field(row, "v");
  const square = mul(V, V);
  const unit = mul(lit(ONE), lit(ONE));
  // 1 × 1: 1 + 1 + 2 · 2 = 6. The big square: 1023 · 1023 + 1 + 2046 · 2 = 1,050,622, which never fits.
  const SMALL = 6;

  for (const [name, wrap] of [["sum", sumOf], ["collect", collectOf]] as const) {
    test(`${name}: s of the square then t of 1 × 1 stops on true with 12 units and 17 occurrences`, () => {
      const s = checked(summarize("K", "A", field(row, "k"), [["s", wrap(square)], ["t", wrap(unit)]]), decls);
      const m = new ExpressionWork();
      assert.throws(() => runSummary(s, [["K", kb(false, true)], ["A", A]], m), ExecutionLimit);
      // false: s (6) and t (6); true: s stops with nothing charged.
      assert.equal(m.arithmeticUnits, 2 * SMALL);
      // E (2) on two rows, false's s (5) and t (3), true's s (5). s for both keys first would stop
      // after 4 + 5 + 5 = 14 with 6 units.
      assert.equal(m.executed, 4 + 5 + 3 + 5);
      assert.equal(m.summaries, 0);
    });
  }

  test("grouping and collect share one allowance even when every term is equal", () => {
    // One literal grouping key and 2^10 − 1 occurrences in the term per row.
    let term = lit(TRUE);
    for (let i = 0; i < 9; i += 1) term = and(term, term);
    const plan = checked(summarize("K", "A", lit(TRUE), [["c", collectOf(term)]]),
      [["A", "relation", set(ID_K)], ["K", "relation", set(KB)]]);
    const bindings = (n: number): Binding[] => [["K", kb(true)], ["A", idRows(...new Array<boolean>(n).fill(true))]];
    const meter = new ExpressionWork();
    const run = ran(plan, bindings(1_024), meter);
    assert.equal(meter.executed, MAX_OPERATION_STEPS);
    assert.deepEqual(run.producers(0, 0, 0), Array.from({ length: 1_024 }, (_, i) => i));
    assert.throws(() => runSummary(plan, bindings(1_025), meter), ExecutionLimit);
    assert.equal(meter.executed, 2 * MAX_OPERATION_STEPS);
  });

  test("collect the fitting 3.12 product before mean(0): the division stops with everything spent", () => {
    // L(32) = X(256)/(X(256)+1) and R(32) = X(704)/(X(512)+1): widths 256, 256, 704, 512 and
    // 256 · 704 + 256 · 512 + 960 · 768 = 1,048,576 units.
    assert.equal(256 * 704 + 256 * 512 + 960 * 768, MAX_ARITHMETIC_UNITS);
    const L = Num(X(256), X(256) + 1n);
    const Rt = Num(X(704), X(512) + 1n);
    const s = checked(summarize("K", "A", lit(TRUE), [["p", collectOf(mul(lit(L), lit(Rt)))], ["z", meanOf(lit(ZERO))]]),
      [["A", "relation", set(record(["id", num]))], ["K", "relation", set(KB)]]);
    const m = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", kb(true)], ["A", make(set(record(["id", num])), [[["id", N(0)]]])]], m), ExecutionLimit);
    assert.equal(m.arithmeticUnits, MAX_ARITHMETIC_UNITS);
    // E (1), the product (3) and the mean's literal (1); the division of 0 by 1 needed six more.
    assert.equal(m.executed, 1 + 3 + 1);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 7: named failures. Each guard is small and runs alone.

describe("named failures (brief, evidence 7)", () => {
  const onAdd = () => ran(FINDINGS, [["K", KMNO], ["A", STATES.add]]);

  test("guard: a duplicate producer is kept", () => {
    assert.deepEqual(onAdd().producers(1, 0, 1), [1, 2]);
  });

  test("guard: each element has its own producers, not the whole group", () => {
    const r = onAdd();
    assert.deepEqual(r.group(1), [0, 1, 2]);
    assert.deepEqual(r.producers(1, 0, 0), [0]);
  });

  test("guard: a reducer position is its declaration position, not its field position", () => {
    // sources is declared first and is the last field; findings is declared second and first.
    const s = checked(summarize("K", "A", BY_METHOD, [["sources", collectOf(SOURCES)], ["findings", collectOf(FINDING)]]), DECLS);
    const r = ran(s, [["K", KMNO], ["A", STATES.add]]);
    assert.deepEqual(r.producers(1, 0, 2), [2]);
    assert.deepEqual(r.producers(1, 1, 1), [1, 2]);
  });

  test("guard: a lookup numbers every reducer, not only the collects", () => {
    const s = checked(summarize("K", "A", BY_METHOD, [["n", COUNT], ["findings", collectOf(FINDING)]]), DECLS);
    const r = ran(s, [["K", KMNO], ["A", STATES.add]]);
    assert.deepEqual(r.producers(1, 1, 1), [1, 2]);
    assert.throws(() => r.producers(1, 0, 1), TypeError);
  });

  test("guard: a lookup takes a result position, not a request position", () => {
    // Result 1 is m (request 0) and result 2 is n (request 1).
    const r = onAdd();
    assert.deepEqual(r.producers(1, 0, 0), [0]);
    assert.deepEqual(r.producers(2, 0, 0), [4]);
  });

  test("guard: equal elements are charged once in a field", () => {
    const r = ran(flagPlan(ONE_FIELD), [["K", kb(true)], ["A", idRows(true, true)], ["flags", flagsOf(65_525)]]);
    assert.equal(r.resultNodes, MAX_NODES);
  });

  test("guard: a repeated Set is charged again in each request", () => {
    assert.throws(() => runSummary(flagPlan(ONE_FIELD), [["K", kb(false, true)], ["A", idRows(false, true)], ["flags", flagsOf(32_761)]]), ExecutionLimit);
  });
});
