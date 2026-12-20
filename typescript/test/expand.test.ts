// Slice 3.10 (docs/alg2/3-10-expand.md): expand one Option, Set or List per input row. Each output
// row keeps the whole input row in left, a List adds its local zero-based position, and the run
// keeps what the expression returned for every input row, None and empty collections included.
//
// Expected rows, selections, ranges, links, schemas, octet counts and digests come from
// vectors/alg2/relations.md §§1, 2, 8 and 16, spec/alg2/07-relations.md §§2 and 6,
// spec/alg2/04-coverage.md §2 and spec/alg2/05-typed-bytes.md. Row orders follow the value order
// of spec/alg2/01-values.md §1 and are derived by hand next to each assertion. Octet counts are
// rederived from the encoding rules of chapter 05 beside each digest. Every node count is derived
// from the counting rules of docs/alg2/3-1-typed-keys.md and the formula of the brief, not read
// back from the witness.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test, type TestContext } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import { Unimplemented } from "../src/restricted.ts";
import {
  CheckedOperation,
  checkExpression,
  checkOperation,
  checkValues,
  compareValues,
  decodeValue,
  encodeValue,
  ExpressionWork,
  inspectValue,
  makeValue,
  MAX_NODES,
  MAX_OPERATION_COMPONENTS,
  MAX_OPERATION_STEPS,
  OperationRun,
  operationType,
  runExpression,
  runOperation,
  runValues,
  Value,
  ValueWork,
  type Binding,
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
const key: Ty = { kind: "key" };
const target: Ty = { kind: "target" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const tuple = (...items: Ty[]): Ty => ({ kind: "tuple", items });
const bools = (n: number): Ty => tuple(...Array.from({ length: n }, () => bool));

const B = (value: boolean): Target => ({ kind: "bool", value });
const N = (numerator: bigint | number, denominator: bigint | number = 1n): Target => ({
  kind: "number",
  numerator: BigInt(numerator),
  denominator: BigInt(denominator),
});
const T = (value: string): Target => ({ kind: "text", value });
const Tm = (microseconds: number | bigint): Target => ({ kind: "time", microseconds: BigInt(microseconds) });
const fromHex = (h: string): Uint8Array => Uint8Array.from(Buffer.from(h, "hex"));
const Rf = (h: string): Target => ({ kind: "ref", address: fromHex(h) });
const En = (h: string): Target => ({ kind: "entity", name: fromHex(h) });
const Ky = (h: string): Target => ({ kind: "key", key: fromHex(h) });
/** A 32-octet Ref or Key whose octets all equal b. */
const fill = (b: number): string => b.toString(16).padStart(2, "0").repeat(32);
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });
const flags = (n: number, value = false) => Array.from({ length: n }, () => B(value));

function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");
const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

type X = unknown[];
const lit = (v: Value): X => ["literal", v];
const row: X = ["row"];
const param = (name: string): X => ["param", name];
const field = (e: unknown, selector: string | number): X => ["field", e, selector];
const rec = (...fields: [string, unknown][]): X => ["record", fields];
const bin = (tag: string, e: unknown, f: unknown): X => [tag, e, f];
const ifThen = (c: unknown, a: unknown, b: unknown): X => ["if", c, a, b];
const noneOf = (t: Ty): X => ["none", t];
const someOf = (e: unknown): X => ["some", e];
const extract = (tag: number, e: unknown): X => ["extract", tag, e];
const expandOf = (name: string, e: unknown): X => ["expand", [name], e];
const projectOf = (name: string, e: unknown): X => ["project", [name], e];
/** and(E,E) n times with shared inputs, starting from e. */
function doubled(e: unknown, n: number): unknown {
  let out = e;
  for (let i = 0; i < n; i += 1) out = bin("and", out, out);
  return out;
}
/** A record type nested to depth d: the empty record has depth 1. */
function nested(d: number): Ty {
  let out = record();
  for (let i = 1; i < d; i += 1) out = record(["a", out]);
  return out;
}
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

const TRUE = make(bool, B(true));
const FALSE = make(bool, B(false));

function checkedOp(item: unknown, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedOperation {
  const r = checkOperation(item, params, m);
  assert.ok(r.ok, "expected the operation to check");
  return r.operation;
}
function invalidProgram(item: unknown, params: readonly ParameterDeclaration[], message?: string) {
  assert.deepEqual(checkOperation(item, params), { ok: false, reason: "invalid-program" }, message);
}
function ran(op: CheckedOperation, bindings: readonly Binding[], m?: ExpressionWork): OperationRun {
  const r = runOperation(op, bindings, m);
  assert.ok(r.ok, "expected the run to succeed");
  return r.run;
}
function invalidBinding(op: CheckedOperation, bindings: readonly Binding[], message?: string, m?: ExpressionWork) {
  assert.deepEqual(runOperation(op, bindings, m), { ok: false, reason: "invalid-binding" }, message);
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
function report(t: TestContext, name: string, m: ExpressionWork, r?: OperationRun) {
  const sizes = r === undefined ? "" : ` inputs ${r.inputSize} rows ${r.resultSize} result nodes ${r.resultNodes}`;
  t.diagnostic(`${name}:${sizes} ${json(m.toJSON())}`);
}
type ExpandLinks = { opens: string; ranges: [number, number][]; sources: [number, number | null][] };
/** The links, checked against every individual lookup. */
function links(r: OperationRun): ExpandLinks {
  const l = r.links();
  assert.ok(l.kind === "expand");
  assert.equal(l.opens, r.opens);
  assert.equal(l.ranges.length, r.inputSize);
  assert.equal(l.sources.length, r.resultSize);
  l.ranges.forEach((range, i) => assert.deepEqual(r.expansionRange(i), range));
  l.sources.forEach((source, j) => assert.deepEqual(r.expansionSource(j), source));
  // The ranges tile the result in input order.
  let next = 0;
  for (const [start, end] of l.ranges) {
    assert.equal(start, next);
    assert.ok(end >= start);
    next = end;
  }
  assert.equal(next, r.resultSize);
  return l;
}

// ---------------------------------------------------------------------------------------------
// relations.md §16: readings in the handoff

// relations.md §15: O is the Ref of O1, B the SHA-256 of E. O begins 74 hex and B e8 hex.
const O_HEX = "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827";
const B_HEX = "e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49";

// spec/alg2/04-coverage.md §2: Pointer and the pointers result row (key {ref Ref}, value Pointer).
const POINTER = record(["context", option(text)], ["position", num], ["ref", ref], ["role", text], ["target", target]);
const READING = record(["key", record(["ref", ref])], ["value", POINTER]);
const READINGS = set(READING);
// Fields in name order, as operationType shows them.
const READ_RESULT: Ty = set(record(["left", READING], ["value", num]));

function readingRow(h: string, position: number, role: string, t: Target) {
  return [["key", [["ref", Rf(h)]]], ["value", [["context", none], ["position", N(position)], ["ref", Rf(h)], ["role", T(role)], ["target", t]]]];
}
const ELAPSED_IN = readingRow(O_HEX, 1, "elapsedMs", N(1000));
const SECONDS_IN = readingRow(B_HEX, 0, "limitSeconds", N(4, 5));
const SYNTHETIC_IN = readingRow(O_HEX, 1, "elapsedMs", T("1000"));

// extract(1, row.value.target): extract, two fields and row, four occurrences.
const READ_E = extract(1, field(field(row, "value"), "target"));
const READ_DECLS: ParameterDeclaration[] = [["pointers", "relation", READINGS]];
const READ = expandOf("pointers", READ_E);

const DIGEST = {
  ms: "c517a89797b60b4db34108a86dfc4b9768bf3153b11bdfe82c4314650e24e87d",
  cap: "a35a8601da6590df8dc391d4d1d8102eddf937958d0dd603a12023705945a036",
  emptyReading: "0f271e836d85ee2b59614608f8afe160e562c0bfa2834d3cfc3e12db706f9247",
  set: "c9ad63050a72fbe269944ada60c9ecf5f65d89ab090f07339ce9eb6d0bab0620",
  list: "82c6518e14d1ebf3155418439295e382798cfeb92740c89a218bd14659d58b3e",
  reordered: "805ad4c52a215426850628edbe9c41a4008a61324aeac399827aa346aed63501",
  projection: "f6683cf0c202fce2746eb7a608aed21a78dfb8351a17436100a42ca4ba260763",
};

// Standalone octets. The prefix is 29 (85, 70 + 16, 02, 69 + 9). Result type:
// 82 0d 82 0e 82 is 5; "left" pair 82 64 + 4 is 6 plus the row type; "value" pair 82 65 + 5 01 is 8.
// Row type 82 0e 82 is 3; key pair 82 63 + 3 and {ref Ref} (82 0e 81 82 63 + 3 06, 9) is 14;
// value pair 82 65 + 5 is 7 plus Pointer: 82 0e 85 is 3, context 82 67 + 7 82 0b 02 is 12,
// position 82 68 + 8 01 is 11, ref 82 63 + 3 06 is 6, role 82 64 + 4 02 is 7, target 82 66 + 6 0a
// is 9, so 48. Row type 3 + 14 + 55 = 72 and the result type 5 + 6 + 72 + 8 = 91.
// Empty payload 80: 29 + 91 + 1 = 121.
// ms payload: 81, row 82, left 82 [key 81 58 20 + 32 = 35] [Pointer 85, None 80, Number 1 as
// 82 01 01, Ref 34, "elapsedMs" 69 + 9 = 10, Target Number 83 01 19 03e8 01 = 6: 55], so left is
// 91, then 1000 as 82 19 03e8 01 = 5. 1 + 1 + 91 + 5 = 98 and 29 + 91 + 98 = 218.
// cap payload: position 0 as 82 00 01, "limitSeconds" 6c + 12 = 13, Target 83 01 04 05 = 4, so
// the Pointer is 1 + 1 + 3 + 34 + 13 + 4 = 56 and left 92, then 4/5 as 82 04 05. 1 + 1 + 92 + 3 = 97
// and 29 + 91 + 97 = 217.

describe("relations.md §16: readings in the handoff", () => {
  const cases = [
    ["ms", ELAPSED_IN, N(1000), 218, DIGEST.ms],
    ["cap", SECONDS_IN, N(4, 5), 217, DIGEST.cap],
  ] as const;
  for (const [name, input, selected, octets, digest] of cases) {
    test(`${name}: four occurrences checked and run, one row of ${octets} octets`, (t) => {
      const cm = new ExpressionWork();
      const op = checkedOp(READ, READ_DECLS, cm);
      assert.equal(cm.checked, 4);
      assert.equal(op.kind, "expand");
      assert.equal(op.opens, "option");
      assert.deepEqual(operationType(op), READ_RESULT);
      const rm = new ExpressionWork();
      const pointers = make(READINGS, [input]);
      const r = ran(op, [["pointers", pointers]], rm);
      assert.equal(rm.executed, 4);
      assert.equal(rm.checked, 0, "no new checking on a run");
      assert.equal(rm.expansions, 1);
      // Result type: Set, record, the reading row 10 (record, key {ref} 2, Pointer 7) and Number:
      // 13, plus the Set node. The row: one record node, the input row's 9 payload nodes (record,
      // key 2, Pointer 6) and the Number: 11. 14 + 11 = 25.
      assert.equal(r.resultNodes, 25);
      assert.equal(r.inputSize, 1);
      assert.equal(r.resultSize, 1);
      // The value has no position of its own; the pointer position stays inside left.value.
      same(r.resultRow(0), make(record(["left", READING], ["value", num]), [["left", input], ["value", selected]]));
      same(r.result, make(READ_RESULT, [[["left", input], ["value", selected]]]));
      same(r.selection(0), make(option(num), some(selected)));
      assert.equal(r.input, pointers);
      assert.deepEqual(links(r), { kind: "expand", opens: "option", ranges: [[0, 1]], sources: [[0, null]] });
      expectDigest(r.result, octets, digest, name);
      report(t, name, rm, r);
    });
  }

  test("Text(\"1000\") selects None: an inspectable empty expansion with the empty digest", () => {
    const op = checkedOp(READ, READ_DECLS);
    const m = new ExpressionWork();
    const synthetic = ran(op, [["pointers", make(READINGS, [SYNTHETIC_IN])]], m);
    assert.equal(m.executed, 4);
    assert.equal(m.expansions, 0);
    assert.equal(synthetic.inputSize, 1);
    assert.equal(synthetic.resultSize, 0);
    same(synthetic.selection(0), make(option(num), none));
    same(synthetic.inputRow(0), make(READING, SYNTHETIC_IN));
    assert.deepEqual(synthetic.expansionRange(0), [0, 0]);
    assert.deepEqual(links(synthetic), { kind: "expand", opens: "option", ranges: [[0, 0]], sources: [] });
    expectDigest(synthetic.result, 121, DIGEST.emptyReading, "a selected None");
    // Zero input rows give the same bytes, but no input row and no selection.
    const zero = ran(op, [["pointers", make(READINGS, [])]], m);
    assert.equal(zero.inputSize, 0);
    assert.deepEqual(links(zero), { kind: "expand", opens: "option", ranges: [], sources: [] });
    assert.throws(() => zero.selection(0), RangeError);
    expectDigest(zero.result, 121, DIGEST.emptyReading, "zero input rows");
    // The result type survives with no rows: 91 type octets, as derived above.
    assert.equal(m.executed, 4);
  });

  test("both readings in one input: separate ranges, and either input traces back", () => {
    // ms's key {ref O} precedes cap's {ref B}, so ms is input position 0.
    const r = ran(checkedOp(READ, READ_DECLS), [["pointers", make(READINGS, [SECONDS_IN, ELAPSED_IN, SYNTHETIC_IN])]]);
    // Rows: {O} with Number target, {O} with Text target, {B}. Equal keys: the values decide;
    // context, position, ref and role agree, then Target Number (variant 1) precedes Text (2).
    assert.equal(r.inputSize, 3);
    assert.deepEqual(links(r).ranges, [[0, 1], [1, 1], [1, 2]]);
    assert.deepEqual(r.expansionSource(1), [2, null]);
    same(r.selection(1), make(option(num), none));
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §16: findings by method

const [M, Nm, Om] = [En("6d"), En("6e"), En("6f")];
const SET_ROW = record(["findings", set(ref)], ["method", entity]);
const LIST_ROW = record(["findings", list(ref)], ["method", entity]);
const PAIR_ROW = record(["method", entity], ["ref", ref]);
const O = Rf(O_HEX);
const Bf = Rf(B_HEX);
const FINDINGS = field(row, "findings");
const METHOD_REF = rec(["method", field(field(row, "left"), "method")], ["ref", field(row, "value")]);

const SET_IN = [[["findings", [O, Bf]], ["method", M]], [["findings", [Bf]], ["method", Nm]], [["findings", []], ["method", Om]]];
const listIn = (mList: Target[]) => [[["findings", mList]], [["findings", [Bf]]], [["findings", []]]]
  .map((f, i) => [...f, ["method", [M, Nm, Om][i]!]]);
const LIST_IN = listIn([Bf, O, Bf]);
const REORDERED_IN = listIn([Bf, Bf, O]);

// Octets. Set result type: 82 0d 82 0e 82 (5); "left" 82 64 + 4 (6) and the row type 82 0e 82 (3),
// findings 82 68 + 8 82 0d 06 (13), method 82 66 + 6 05 (9), so 25; "value" 82 65 + 5 06 (8).
// 5 + 6 + 25 + 8 = 44. Payload 83; m's row 82, left 82 [82 + 2 × 34 = 69] [41 6d = 2] = 72, Ref 34:
// 107 twice; n's left 82 [81 + 34] [2] = 38, row 1 + 38 + 34 = 73. 1 + 214 + 73 = 288.
// 29 + 44 + 288 = 361.
// List result type adds position 82 68 + 8 01 (11): 55. Payload 84; rows 83 with position 82 0x 01
// (3); m's left 82 [83 + 3 × 34 = 103] [2] = 106, row 1 + 106 + 3 + 34 = 144 three times; n's row
// 1 + 38 + 3 + 34 = 76. 1 + 432 + 76 = 509. 29 + 55 + 509 = 593 for either list.
// Projection type 82 0d 82 0e 82, method 82 66 + 6 05 (9), ref 82 63 + 3 06 (6): 20. Payload 83 and
// three rows 82 [41 xx] [58 20 + 32] = 37: 112. 29 + 20 + 112 = 161.

describe("relations.md §16: findings by method", () => {
  const variants = [
    {
      name: "Set",
      rowTy: SET_ROW,
      input: SET_IN,
      // The field findings sorts first. {} precedes every set; [O,B] precedes [B] since O < B.
      order: [Om, M, Nm],
      ranges: [[0, 0], [0, 2], [2, 3]],
      sources: [[1, null], [1, null], [2, null]],
      rows: [[M, null, O], [M, null, Bf], [Nm, null, Bf]],
      contributors: [[0], [1], [2]],
      // Type: Set, record, left 4 (record, Set(Ref) 2, Entity), Ref: 7, plus the Set node. Row m
      // has a = 5 and two elements: 2 × (1 + 5) + 2. Row n has a = 4: 1 × 5 + 1. 8 + 14 + 6 = 28.
      nodes: 28,
      octets: 361,
      digest: DIGEST.set,
    },
    {
      name: "List",
      rowTy: LIST_ROW,
      input: LIST_IN,
      // [] precedes [B], a proper prefix of [B,O,B].
      order: [Om, Nm, M],
      ranges: [[0, 0], [0, 1], [1, 4]],
      sources: [[1, 0], [2, 0], [2, 1], [2, 2]],
      rows: [[Nm, 0, Bf], [M, 0, Bf], [M, 1, O], [M, 2, Bf]],
      // Projected rows (m,O), (m,B), (n,B).
      contributors: [[2], [1, 3], [0]],
      // Type 8 including position, plus the Set node: 9. m: a = 6, 3 × (1 + 6 + 1) + 3 = 27. n: a = 4,
      // 1 × 6 + 1 = 7. 9 + 27 + 7 = 43.
      nodes: 43,
      octets: 593,
      digest: DIGEST.list,
    },
    {
      name: "Reordered list",
      rowTy: LIST_ROW,
      input: REORDERED_IN,
      order: [Om, Nm, M],
      ranges: [[0, 0], [0, 1], [1, 4]],
      sources: [[1, 0], [2, 0], [2, 1], [2, 2]],
      rows: [[Nm, 0, Bf], [M, 0, Bf], [M, 1, Bf], [M, 2, O]],
      contributors: [[3], [1, 2], [0]],
      nodes: 43,
      octets: 593,
      digest: DIGEST.reordered,
    },
  ] as const;

  for (const v of variants) {
    test(`${v.name}: rows, selections, the empty range at o, links and ${v.octets} octets`, (t) => {
      const isList = v.rowTy === LIST_ROW;
      const decls: ParameterDeclaration[] = [["R", "relation", set(v.rowTy)]];
      const cm = new ExpressionWork();
      const op = checkedOp(expandOf("R", FINDINGS), decls, cm);
      assert.equal(cm.checked, 2);
      assert.equal(op.opens, isList ? "list" : "set");
      const outRow = isList ? record(["left", v.rowTy], ["position", num], ["value", ref]) : record(["left", v.rowTy], ["value", ref]);
      assert.deepEqual(operationType(op), set(outRow));
      const input = make(set(v.rowTy), v.input);
      const m = new ExpressionWork();
      const r = ran(op, [["R", input]], m);
      assert.equal(m.executed, 2 * 3);
      assert.equal(m.expansions, v.rows.length);
      assert.equal(r.resultNodes, v.nodes);
      assert.equal(m.values.comparisons, 0, "no sort or deduplication after selection");
      // Input order.
      v.order.forEach((method, i) => same(r.inputRow(i), make(v.rowTy, v.input.find((x) => (x[1]![1] as Target) === method)!)));
      // The selections, including o's empty collection.
      for (let i = 0; i < 3; i += 1) {
        const findings = v.input.find((x) => (x[1]![1] as Target) === v.order[i])![0]![1];
        same(r.selection(i), make(isList ? list(ref) : set(ref), findings));
      }
      assert.deepEqual(links(r), { kind: "expand", opens: op.opens, ranges: v.ranges, sources: v.sources });
      // Every row in order: left is the entire input row.
      v.rows.forEach(([method, position, value], j) => {
        const leftIn = v.input.find((x) => (x[1]![1] as Target) === method)!;
        const fields: [string, unknown][] = [["left", leftIn], ["value", value]];
        if (position !== null) fields.push(["position", N(position)]);
        same(r.resultRow(j), make(outRow, fields));
        same(r.inputRow(r.expansionSource(j)[0]), make(v.rowTy, leftIn));
      });
      expectDigest(r.result, v.octets, v.digest, v.name);
      // Project to {method, ref}: the common projection.
      const pm = new ExpressionWork();
      const proj = ran(checkedOp(projectOf("X", METHOD_REF), [["X", "relation", set(outRow)]]), [["X", r.result]], pm);
      const pl = proj.links();
      assert.ok(pl.kind === "project");
      assert.deepEqual(pl.contributors, v.contributors);
      same(proj.result, make(set(PAIR_ROW), [[["method", M], ["ref", O]], [["method", M], ["ref", Bf]], [["method", Nm], ["ref", Bf]]]));
      expectDigest(proj.result, 161, DIGEST.projection, `${v.name} projection`);
      report(t, v.name, m, r);
    });
  }

  test("trace both copies of B for m through each list projection to its list positions", () => {
    const op = checkedOp(expandOf("R", FINDINGS), [["R", "relation", set(LIST_ROW)]]);
    for (const [input, positions] of [[LIST_IN, [0, 2]], [REORDERED_IN, [0, 1]]] as const) {
      const r = ran(op, [["R", make(set(LIST_ROW), input)]]);
      // (m,B) is projected position 1 in both lists.
      const proj = ran(checkedOp(projectOf("X", METHOD_REF), [["X", "relation", set(record(["left", LIST_ROW], ["position", num], ["value", ref]))]]), [["X", r.result]]);
      const pl = proj.links();
      assert.ok(pl.kind === "project");
      const traced = pl.contributors[1]!.map((j) => r.expansionSource(j));
      // Both reach m, input position 2, at its local list positions.
      assert.deepEqual(traced, positions.map((p) => [2, p]));
      for (const [i, p] of traced) {
        const sel = inspectValue(r.selection(i!)).value as Target[];
        assert.deepEqual(sel[p!], Bf);
      }
    }
  });

  test("reversed and repeated delivery give the same rows and links; a reused plan keeps earlier runs", () => {
    const decls: ParameterDeclaration[] = [["R", "relation", set(LIST_ROW)]];
    const op = checkedOp(expandOf("R", FINDINGS), decls);
    const first = ran(op, [["R", make(set(LIST_ROW), LIST_IN)]]);
    const reversed = ran(op, [["R", make(set(LIST_ROW), [...LIST_IN].reverse())]]);
    const repeated = ran(op, [["R", make(set(LIST_ROW), [...LIST_IN, ...LIST_IN, LIST_IN[2]!])]]);
    for (const r of [reversed, repeated]) {
      assert.deepEqual(r.links(), first.links());
      expectDigest(r.result, 593, DIGEST.list);
    }
    // Reuse under changed bindings: the reordered list. The first run is unchanged.
    const before = first.links();
    const second = ran(op, [["R", make(set(LIST_ROW), REORDERED_IN)]]);
    expectDigest(second.result, 593, DIGEST.reordered);
    assert.deepEqual(first.links(), before);
    expectDigest(first.result, 593, DIGEST.list);
    same(first.selection(2), make(list(ref), [Bf, O, Bf]));
    same(second.selection(2), make(list(ref), [Bf, Bf, O]));
    // Changes to inspected copies leave the run intact.
    const l = first.links();
    assert.ok(l.kind === "expand");
    l.ranges[0]![1] = 99;
    l.sources[0]![0] = 7;
    l.sources.pop();
    const range = first.expansionRange(2);
    range[0] = 5;
    const source = first.expansionSource(3);
    source[1] = 0;
    const shown = inspectValue(first.selection(2)).value as Target[];
    shown.pop();
    (shown[0] as { address: Uint8Array }).address.fill(0);
    assert.deepEqual(first.links(), before);
    same(first.selection(2), make(list(ref), [Bf, O, Bf]));
    assert.deepEqual(first.expansionRange(2), [1, 4]);
    assert.deepEqual(first.expansionSource(3), [2, 2]);
  });

  test("individual lookups check their positions and their kind", () => {
    const op = checkedOp(expandOf("R", FINDINGS), [["R", "relation", set(SET_ROW)]]);
    const r = ran(op, [["R", make(set(SET_ROW), SET_IN)]]);
    for (const bad of [-1, 3, 1.5, Number.NaN, -0]) {
      assert.throws(() => r.selection(bad), RangeError);
      assert.throws(() => r.expansionRange(bad), RangeError);
    }
    assert.throws(() => r.expansionSource(3), RangeError);
    assert.throws(() => r.storage(), TypeError);
    assert.throws(() => r.attachmentSources(0), TypeError);
    const proj = ran(checkedOp(projectOf("X", rec(["m", field(row, "method")])), [["X", "relation", set(SET_ROW)]]), [["X", make(set(SET_ROW), SET_IN)]]);
    assert.throws(() => proj.selection(0), TypeError);
    assert.throws(() => proj.expansionRange(0), TypeError);
    assert.throws(() => proj.expansionSource(0), TypeError);
    assert.equal(proj.opens, undefined);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §1: a published result as input

describe("relations.md §1: expand findings, join the headers, project", () => {
  const [a, b] = [Rf(fill(0x0a)), Rf(fill(0x0b))];
  const [J, K] = [Ky(fill(0x4a)), Ky(fill(0x4b))];
  const [m, n, o] = [En("6d"), En("6e"), En("6f")];
  const rIn = [[["findings", [a, b]], ["method", m]], [["findings", [b]], ["method", n]], [["findings", []], ["method", o]]];
  const EXPANDED = record(["left", SET_ROW], ["value", ref]);
  const HEADER = record(["author", key], ["ref", ref]);

  test("expanded rows, the empty expansion at o, both contributions to b and the authors", () => {
    const r = ran(checkedOp(expandOf("R", FINDINGS), [["R", "relation", set(SET_ROW)]]), [["R", make(set(SET_ROW), rIn)]]);
    // Input order o, m, n: {} first; [a,b] precedes [b].
    same(r.result, make(set(EXPANDED), [[["left", rIn[0]], ["value", a]], [["left", rIn[0]], ["value", b]], [["left", rIn[1]], ["value", b]]]));
    assert.deepEqual(r.expansionRange(0), [0, 0]);
    same(r.selection(0), make(set(ref), []));
    // Project to (ref = value): a and b, with both contributions to b.
    const refs = ran(checkedOp(projectOf("X", rec(["ref", field(row, "value")])), [["X", "relation", set(EXPANDED)]]), [["X", r.result]]);
    const rl = refs.links();
    assert.ok(rl.kind === "project");
    assert.deepEqual(rl.contributors, [[0], [1, 2]]);
    // Join the expanded rows on value to the headers on ref, then project.
    const headers = make(set(HEADER), [[["author", K], ["ref", a]], [["author", J], ["ref", b]]]);
    const join = ran(checkedOp(["join", ["X"], ["H"], field(row, "value"), field(row, "ref")], [["H", "relation", set(HEADER)], ["X", "relation", set(EXPANDED)]]), [["X", r.result], ["H", headers]]);
    const JOINED = record(["left", EXPANDED], ["right", HEADER]);
    const authors = ran(
      checkedOp(projectOf("P", rec(["author", field(field(row, "right"), "author")], ["method", field(field(field(row, "left"), "left"), "method")])), [["P", "relation", set(JOINED)]]),
      [["P", join.result]],
    );
    const AUTHOR = record(["author", key], ["method", entity]);
    // author sorts before method: (J,m), (J,n), (K,m).
    same(authors.result, make(set(AUTHOR), [[["author", K], ["method", m]], [["author", J], ["method", m]], [["author", J], ["method", n]]]));
    const al = authors.links();
    assert.ok(al.kind === "project");
    // Joined pairs in left order: (m,a)+K, (m,b)+J, (n,b)+J. Projected order (J,m), (J,n), (K,m).
    assert.deepEqual(al.contributors, [[1], [2], [0]]);
    // Trace (J,n) back: pair 2, expanded row 2, input n at position 2. The headers order by author
    // first, so (J,b) is header position 0.
    assert.deepEqual(join.pairSources(2), [2, 0]);
    assert.deepEqual(r.expansionSource(2), [2, null]);
  });

  test("a list [b,a,b] at m: three positions, the whole m row on each left", () => {
    const lIn = [[["findings", [b, a, b]], ["method", m]]];
    const r = ran(checkedOp(expandOf("R", FINDINGS), [["R", "relation", set(LIST_ROW)]]), [["R", make(set(LIST_ROW), lIn)]]);
    const OUT = record(["left", LIST_ROW], ["position", num], ["value", ref]);
    same(r.result, make(set(OUT), [0, 1, 2].map((p) => [["left", lIn[0]], ["position", N(p)], ["value", [b, a, b][p]]])));
    // (method, ref) leaves two rows; (method, position, ref) keeps all three.
    const two = ran(checkedOp(projectOf("X", METHOD_REF), [["X", "relation", set(OUT)]]), [["X", r.result]]);
    assert.equal(two.resultSize, 2);
    const three = ran(checkedOp(projectOf("X", rec(["method", field(field(row, "left"), "method")], ["position", field(row, "position")], ["ref", field(row, "value")])), [["X", "relation", set(OUT)]]), [["X", r.result]]);
    assert.equal(three.resultSize, 3);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §2: options, targets and empty rows

describe("relations.md §2: options, targets and nested collections", () => {
  const optRow = (of: Ty) => record(["id", time], ["o", option(of)]);
  function one(of: Ty, value: unknown) {
    const rowTy = optRow(of);
    const op = checkedOp(expandOf("A", field(row, "o")), [["A", "relation", set(rowTy)]]);
    return ran(op, [["A", make(set(rowTy), [[["id", Tm(1)], ["o", value]]])]]);
  }

  test("None of Option(Ref) gives zero rows; Some(None of Ref) one row with value None", () => {
    const zero = one(ref, none);
    assert.equal(zero.resultSize, 0);
    same(zero.selection(0), make(option(ref), none));
    assert.deepEqual(zero.expansionRange(0), [0, 0]);
    const nested1 = one(option(ref), some(none));
    assert.equal(nested1.resultSize, 1);
    same(nested1.resultRow(0), make(record(["left", optRow(option(ref))], ["value", option(ref)]), [["left", [["id", Tm(1)], ["o", some(none)]]], ["value", none]]));
  });

  test("Some(false) is one row with value false, not None", () => {
    const r = one(bool, some(B(false)));
    assert.equal(r.resultSize, 1);
    // Type: Set, record, left 4 (record, Time, Option(Bool) 2), Bool: 7, plus the Set node. The
    // row: one record node, a = 4 (record, Time, Some, false) and false: 6. 8 + 6 = 14.
    assert.equal(r.resultNodes, 14);
    assert.deepEqual(r.expansionRange(0), [0, 1]);
    same(r.selection(0), make(option(bool), some(B(false))));
    same(r.resultRow(0), make(record(["left", optRow(bool)], ["value", bool]), [["left", [["id", Tm(1)], ["o", some(B(false))]]], ["value", B(false)]]));
    const nothing = one(bool, none);
    assert.equal(nothing.resultSize, 0);
  });

  test("consecutive and trailing empty selections preserve local list positions", () => {
    const rows = set(record(["id", time], ["show", bool]));
    const input = [true, false, false, true, false].map((show, i) => [["id", Tm(i)], ["show", B(show)]]);
    const full = make(list(bool), [B(false), B(true), B(false)]);
    const empty = make(list(bool), []);
    const select = ifThen(field(row, "show"), lit(full), lit(empty));
    const op = checkedOp(expandOf("A", select), [["A", "relation", rows]]);
    const m = new ExpressionWork();
    const r = ran(op, [["A", make(rows, input)]], m);
    const ranges = [[0, 3], [3, 3], [3, 3], [3, 6], [6, 6]];
    const sources = [[0, 0], [0, 1], [0, 2], [3, 0], [3, 1], [3, 2]];
    assert.deepEqual(r.links(), { kind: "expand", opens: "list", ranges, sources });
    [full, empty, empty, full, empty].forEach((xs, i) => {
      same(r.selection(i), xs);
      assert.deepEqual(r.expansionRange(i), ranges[i]);
    });
    sources.forEach((source, j) => assert.deepEqual(r.expansionSource(j), source));
    assert.equal(r.resultNodes, 8 + 6 * 6); // Seven type nodes, one Set node and six rows.
    assert.equal(m.executed, 5 * 4);
    assert.equal(m.values.comparisons, 0);
  });

  test("a list of sets [{1,2},{}] opened twice: two rows, then two rows both from position 0", () => {
    const rowTy = record(["l", list(set(num))]);
    const first = ran(checkedOp(expandOf("A", field(row, "l")), [["A", "relation", set(rowTy)]]), [["A", make(set(rowTy), [[["l", [[N(1), N(2)], []]]]])]]);
    const OUT = record(["left", rowTy], ["position", num], ["value", set(num)]);
    assert.equal(first.resultSize, 2);
    same(first.resultRow(1), make(OUT, [["left", [["l", [[N(1), N(2)], []]]]], ["position", N(1)], ["value", []]]));
    const second = ran(checkedOp(expandOf("X", field(row, "value")), [["X", "relation", set(OUT)]]), [["X", first.result]]);
    assert.equal(second.resultSize, 2);
    assert.deepEqual(links(second).sources, [[0, null], [0, null]]);
    assert.deepEqual(second.expansionRange(1), [2, 2]);
    same(second.selection(1), make(set(num), []));
    // Follow input position 0 of the second run to list position 0 of the first.
    assert.deepEqual(first.expansionSource(0), [0, 0]);
  });

  test("extract Ref over Ref(a), Text(\"a\") and Entity(a-name): one row, from Ref(a)", () => {
    const rowTy = record(["t", target]);
    const a = Rf(fill(0x61));
    const input = make(set(rowTy), [[["t", a]], [["t", T("a")]], [["t", En("61")]]]);
    const r = ran(checkedOp(expandOf("A", extract(6, field(row, "t"))), [["A", "relation", set(rowTy)]]), [["A", input]]);
    // Variant order: Text (2), Entity (5), Ref (6).
    assert.deepEqual(links(r).ranges, [[0, 0], [0, 0], [0, 1]]);
    same(r.resultRow(0), make(record(["left", rowTy], ["value", ref]), [["left", [["t", a]]], ["value", a]]));
  });

  test("a tuple input row keeps the whole tuple in left", () => {
    const rowTy = tuple(entity, set(ref));
    const r = ran(checkedOp(expandOf("A", field(row, 1)), [["A", "relation", set(rowTy)]]), [["A", make(set(rowTy), [[M, [O, Bf]]])]]);
    same(r.result, make(set(record(["left", rowTy], ["value", ref])), [[["left", [M, [O, Bf]]], ["value", O]], [["left", [M, [O, Bf]]], ["value", Bf]]]));
  });

  test("deferred forms and an earlier-instruction operand stay Unimplemented", () => {
    const decls: ParameterDeclaration[] = [["A", "relation", set(record(["v", num]))]];
    // Superseded deferral (docs/alg2/3-52-collection-items.md): a List constructor now expands.
    assert.ok(checkOperation(expandOf("A", ["list", num, [field(row, "v")]]), decls).ok);
    // Superseded deferral (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of two Numbers is a
    // type fault now, and its Bool result is not a collection either.
    invalidProgram(expandOf("A", ["prefix", field(row, "v"), field(row, "v")]), decls);
    // Slice 3.13 implements div (docs/alg2/3-13-sensors.md): its Option(Number) now expands.
    assert.ok(checkOperation(expandOf("A", ["div", field(row, "v"), field(row, "v")]), decls).ok);
    // Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): occurrence of two Numbers is a type fault.
    invalidProgram(expandOf("A", ["occurrence", field(row, "v"), field(row, "v")]), decls);
    assert.throws(() => checkOperation(["expand", ["earlier", "rows"], someOf(row)], decls), Unimplemented);
    assert.throws(() => checkValues(["expand", ["A"], someOf(row)], decls), Unimplemented);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §8: the roster declared as a value, and static refusals

describe("relations.md §8: a roster value through values, expand, project and match", () => {
  const SIGNER = record(["signer", key]);
  const [J, K] = [Ky(fill(0x4a)), Ky(fill(0x4b))];
  const HOLDER = record(["r", set(SIGNER)]);
  const OUT = record(["left", HOLDER], ["value", SIGNER]);
  const AUTHORS = record(["author", key]);

  function chain(roster: unknown) {
    const v = checkValues(["values", HOLDER, [rec(["r", param("roster")])]], [["roster", "value", set(SIGNER)]]);
    assert.ok(v.ok);
    const vr = runValues(v.values, [["roster", make(set(SIGNER), roster)]]);
    assert.ok(vr.ok);
    const e = ran(checkedOp(expandOf("V", field(row, "r")), [["V", "relation", set(HOLDER)]]), [["V", vr.run.result]]);
    const p = ran(checkedOp(projectOf("E", field(row, "value")), [["E", "relation", set(OUT)]]), [["E", e.result]]);
    const matched = ran(
      checkedOp(["match", ["A"], ["S"], field(row, "author"), field(row, "signer"), "present"], [["A", "relation", set(AUTHORS)], ["S", "relation", set(SIGNER)]]),
      [["A", make(set(AUTHORS), [[["author", K]], [["author", J]]])], ["S", p.result]],
    );
    return { e, p, matched };
  }

  test("roster {K}: the projected relation is a right operand that matches only K", () => {
    const { e, p, matched } = chain([[["signer", K]]]);
    assert.equal(e.resultSize, 1);
    same(p.result, make(set(SIGNER), [[["signer", K]]]));
    same(matched.result, make(set(AUTHORS), [[["author", K]]]));
  });

  test("an empty roster: an empty selection, no rows and no match", () => {
    const { e, p, matched } = chain([]);
    assert.equal(e.inputSize, 1);
    same(e.selection(0), make(set(SIGNER), []));
    assert.deepEqual(e.expansionRange(0), [0, 0]);
    assert.equal(p.resultSize, 0);
    assert.equal(matched.resultSize, 0);
  });

  test("static refusals: arity, a value operand, a bare Ref, a bad field on empty, an unchosen arm", () => {
    const rowTy = record(["r", ref], ["s", set(ref)]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(rowTy)], ["roster", "value", set(SIGNER)]];
    invalidProgram(["expand", ["A"]], decls, "two items");
    invalidProgram(["expand", ["A"], field(row, "s"), field(row, "s")], decls, "four items");
    invalidProgram(["expand", "A", field(row, "s")], decls, "a bare operand name");
    invalidProgram(expandOf("roster", someOf(row)), decls, "a value parameter as the relation operand");
    invalidProgram(expandOf("B", field(row, "s")), decls, "an undeclared operand");
    invalidProgram(expandOf("A", field(row, "r")), decls, "a bare Ref");
    invalidProgram(expandOf("A", row), decls, "a whole record");
    invalidProgram(expandOf("A", field(row, "nope")), decls, "a missing field, even on an empty input");
    invalidProgram(expandOf("A", ifThen(lit(FALSE), field(row, "s"), field(row, "r"))), decls, "an unchosen arm of another type");
    invalidProgram(expandOf("A", ifThen(lit(FALSE), field(row, "s"), lit(make(set(num), [])))), decls, "an empty Set of the wrong element type");
    invalidProgram(expandOf("A", param("A")), decls, "a relation parameter in an expression");
    // The same Set as a value parameter is an ordinary expression operand.
    const r = ran(checkedOp(expandOf("A", param("roster")), decls), [["A", make(set(rowTy), [])], ["roster", make(set(SIGNER), [[["signer", K]]])]]);
    assert.equal(r.resultSize, 0);
    assert.equal(r.bindings().length, 2);
  });
});

// ---------------------------------------------------------------------------------------------
// Bindings and stops

describe("bindings and stops", () => {
  test("a bad unused binding wins over a later Number stop; a stop at a later input exposes nothing", () => {
    // y/1 against 1/y needs 1,025 × 1,025 octet width units in each cross product: a stop.
    const y = 2n ** 8192n;
    const rowTy = record(["v", num]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(rowTy)], ["q", "value", num], ["unused", "value", bool]];
    const op = checkedOp(expandOf("A", ifThen(bin("gt", field(row, "v"), param("q")), someOf(field(row, "v")), noneOf(num))), decls);
    const input = make(set(rowTy), [[["v", N(1)]], [["v", N(y)]]]);
    const q = make(num, N(1n, y));
    const m = new ExpressionWork();
    invalidBinding(op, [["A", input], ["q", q], ["unused", make(num, N(0))]], "a mistyped unused value", m);
    invalidBinding(op, [["A", input], ["q", q]], "a missing unused value", m);
    invalidBinding(op, [["A", make(set(record(["w", num])), [])], ["q", q], ["unused", TRUE]], "an empty input with another schema", m);
    assert.equal(m.executed, 0);
    // Row v = 1 first: 1 × y against 1 × 1 fits and gives Some(1). Row v = y stops in its comparison.
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", input], ["q", q], ["unused", TRUE]], stop), ExecutionLimit);
    assert.equal(stop.expansions, 0);
    // First row runs if, gt, field, row, param, some, field, row. The second stops after param.
    assert.equal(stop.executed, 8 + 5);
  });

  test("one read per supplied slot, caller errors propagated, API misuse a TypeError", () => {
    function once<T extends readonly unknown[]>(items: T): T {
      const seen = new Set<PropertyKey>();
      return new Proxy(items, { get(t, k, receiver) {
        assert.ok(!seen.has(k), `second read of ${String(k)}`);
        seen.add(k);
        return Reflect.get(t, k, receiver);
      } });
    }
    const rowTy = record(["s", set(num)]);
    const op = checkedOp(once(["expand", once(["A"]), once(field(once(row), "s"))]), once([once<ParameterDeclaration>(["A", "relation", set(rowTy)])]));
    const r = ran(op, once([once<Binding>(["A", make(set(rowTy), [[["s", [N(1)]]]])])]));
    assert.equal(r.resultSize, 1);
    const failure = new Error("input unavailable");
    const bad = Object.defineProperty([], 0, { get() { throw failure; } });
    assert.throws(() => checkOperation(["expand", bad, row], []), (e) => e === failure);
    assert.throws(() => runOperation(op, bad), (e) => e === failure);
    assert.throws(() => runOperation({} as CheckedOperation, []), TypeError);
    assert.throws(() => runOperation(op, [], {} as ExpressionWork), TypeError);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 3: type limits at check time

describe("type limits (brief, evidence 3)", () => {
  test("some(row): R of depth 126 fits at 128 levels; 127 stops while checking", () => {
    const fits = (d: number) => {
      const op = checkedOp(expandOf("A", someOf(row)), [["A", "relation", set(nested(d))]]);
      const r = ran(op, [["A", make(set(nested(d)), [])]]);
      assert.equal(r.resultSize, 0);
    };
    fits(126);
    assert.throws(() => checkOperation(expandOf("A", someOf(row)), [["A", "relation", set(nested(127))]]), ExecutionLimit);
  });

  test("a tuple R of 32,766 Bools gives a result type of exactly 65,536 nodes", (t) => {
    const R = bools(32_766);
    const decls: ParameterDeclaration[] = [["A", "relation", set(R)]];
    const m = new ExpressionWork();
    const op = checkedOp(expandOf("A", someOf(row)), decls, m);
    // Set, record, then R twice: 2 + 2 × 32,767. R and T are the same object, counted twice.
    assert.equal(nodesOf(operationType(op)), 65_536);
    invalidBinding(op, [], "an omitted input");
    const rm = new ExpressionWork();
    const one = make(set(R), [Array.from({ length: 32_766 }, () => B(true))]);
    // The result type and its Set payload node need 65,537: a stop before any execution.
    assert.throws(() => runOperation(op, [["A", one]], rm), ExecutionLimit);
    assert.equal(rm.executed, 0);
    assert.equal(rm.expansions, 0);
    assert.throws(() => checkOperation(expandOf("A", someOf(row)), [["A", "relation", set(bools(32_767))]]), ExecutionLimit);
    report(t, "32,766 Bools", m);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 4: the size formula on nested and optional selections

describe("result sizes (brief, evidence 4)", () => {
  const ID = record(["id", time]);
  const ONE = make(set(ID), [[["id", Tm(7)]]]);
  // Result types: List: Set, record, left {id Time} 2, position 1, value List(Bool) 2 = 7.
  // Set and Option: 6. Plus the Set payload node. The input row a = 2.
  // List(List(Bool)) [[], f flags]: 8 + 2 × (1 + 2 + 1) + (3 + f − 1) = 18 + f.
  // Set(List(Bool)) {[], f flags}: 7 + 2 × 3 + (2 + f) = 15 + f.
  // Option(List(Bool)) Some(f flags): 7 + 3 + (1 + f) = 11 + f.
  const cases = [
    ["List", list(list(bool)), (f: number) => [[], flags(f)], 18],
    ["Set", set(list(bool)), (f: number) => [[], flags(f)], 15],
    ["Option", option(list(bool)), (f: number) => some(flags(f)), 11],
  ] as const;
  for (const [name, selTy, value, base] of cases) {
    test(`${name}: ${base} + f nodes fit exactly at f = ${MAX_NODES - base}; one more flag stops with no row formed`, () => {
      const decls: ParameterDeclaration[] = [["A", "relation", set(ID)], ["p", "value", selTy]];
      const op = checkedOp(expandOf("A", param("p")), decls);
      const f = MAX_NODES - base;
      const m = new ExpressionWork();
      const r = ran(op, [["A", ONE], ["p", make(selTy, value(f))]], m);
      assert.equal(r.resultNodes, MAX_NODES);
      assert.equal(m.expansions, name === "Option" ? 1 : 2);
      const over = new ExpressionWork();
      assert.throws(() => runOperation(op, [["A", ONE], ["p", make(selTy, value(f + 1))]], over), ExecutionLimit);
      assert.equal(over.executed, 1);
      assert.equal(over.expansions, 0);
      // A small instance: the formula at f = 3.
      assert.equal(ran(op, [["A", ONE], ["p", make(selTy, value(3))]]).resultNodes, base + 3);
    });
  }

  test("a reused result and a reused row cost what equal rebuilt values cost", () => {
    const selTy = list(list(bool));
    const op = checkedOp(expandOf("A", param("p")), [["A", "relation", set(ID)], ["p", "value", selTy]]);
    const r = ran(op, [["A", ONE], ["p", make(selTy, [[], flags(3)])]]);
    const OUT = record(["left", ID], ["position", num], ["value", list(bool)]);
    const rebuiltRow = make(OUT, [["left", [["id", Tm(7)]]], ["position", N(1)], ["value", flags(3)]]);
    const rebuiltSet = make(set(OUT), [
      [["left", [["id", Tm(7)]]], ["position", N(0)], ["value", []]],
      [["left", [["id", Tm(7)]]], ["position", N(1)], ["value", flags(3)]],
    ]);
    same(r.resultRow(1), rebuiltRow);
    same(r.result, rebuiltSet);
    // some(x) builds a type of 1 + |x's type| nodes and payload 1 + |x|.
    for (const [ty, reused, rebuilt, payload] of [
      [OUT, r.resultRow(1), rebuiltRow, 1 + 2 + 1 + 4],
      [set(OUT), r.result, rebuiltSet, 1 + (1 + 2 + 1 + 1) + (1 + 2 + 1 + 4)],
    ] as const) {
      const wrap = checkExpression(someOf(param("x")), undefined, [["x", "value", ty]]);
      assert.ok(wrap.ok);
      const a = new ExpressionWork();
      const b = new ExpressionWork();
      assert.ok(runExpression(wrap.expression, undefined, [["x", reused]], a).ok);
      assert.ok(runExpression(wrap.expression, undefined, [["x", rebuilt]], b).ok);
      assert.equal(a.constructedNodes, b.constructedNodes);
      assert.equal(a.constructedNodes, 1 + nodesOf(ty) + 1 + payload);
    }
    assert.equal(r.resultNodes, 18 + 3);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 5: quadratic rows, repeated parameters and positions

describe("repeated rows and positions (brief, evidence 5)", () => {
  const FLAGS_ROW = record(["flags", list(bool)]);
  test("expanding a row's own flags: 8 + n(n + 5) is 65,282 at 253 flags; 254 stops before any row", (t) => {
    const op = checkedOp(expandOf("A", field(row, "flags")), [["A", "relation", set(FLAGS_ROW)]]);
    const m = new ExpressionWork();
    const r = ran(op, [["A", make(set(FLAGS_ROW), [[["flags", flags(253)]]])]], m);
    assert.equal(r.resultNodes, 8 + 253 * 258);
    assert.equal(r.resultNodes, 65_282);
    assert.equal(m.values.comparisons, 0);
    assert.equal(m.values.components, 0);
    assert.equal(m.expansions, 253);
    report(t, "253 flags", m, r);
    const over = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", make(set(FLAGS_ROW), [[["flags", flags(254)]]])]], over), ExecutionLimit);
    assert.equal(over.expansions, 0);
  });

  const ID = record(["id", time]);
  const ids = (n: number) => make(set(ID), Array.from({ length: n }, (_, i) => [["id", Tm(i)]]));
  const decls: ParameterDeclaration[] = [["A", "relation", set(ID)], ["p", "value", list(bool)]];

  test("one List(Bool) parameter on two rows: 7 + 10n fits at 6,552 flags; 6,553 stops at the second input", () => {
    const op = checkedOp(expandOf("A", param("p")), decls);
    const m = new ExpressionWork();
    assert.equal(ran(op, [["A", ids(2)], ["p", make(list(bool), flags(6_552))]], m).resultNodes, 7 + 65_520);
    const over = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(2)], ["p", make(list(bool), flags(6_553))]], over), ExecutionLimit);
    assert.equal(over.executed, 2);
    assert.equal(over.expansions, 0);
  });

  test("4,096 flags on five rows: three cost 61,447 nodes; the fourth reaches 81,927 and stops", () => {
    // Paper: 7 + k × 5 × 4,096. k = 3 gives 61,447; k = 4 gives 81,927 > 65,536. The full product
    // of 4,096 inputs would need 7 + 4,096 × 20,480 nodes and is never run.
    const op = checkedOp(expandOf("A", param("p")), decls);
    const p = make(list(bool), flags(4_096));
    const three = new ExpressionWork();
    assert.equal(ran(op, [["A", ids(3)], ["p", p]], three).resultNodes, 61_447);
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(5)], ["p", p]], m), ExecutionLimit);
    assert.equal(m.executed, 4);
    assert.equal(m.values.comparisons, 0);
    assert.equal(m.expansions, 0);
  });

  test("257 positions: Numbers 0 through 256 encode, decode and compare; widths match independent Numbers", () => {
    const op = checkedOp(expandOf("A", param("p")), decls);
    const r = ran(op, [["A", ids(1)], ["p", make(list(bool), flags(257))]]);
    const round = decodeValue(encodeValue(r.result).bytes);
    assert.ok(round.ok);
    same(round.value, r.result);
    const pos = checkExpression(field(param("x"), "position"), undefined, [["x", "value", record(["left", ID], ["position", num], ["value", bool])]]);
    assert.ok(pos.ok);
    const widths: number[] = [];
    for (let j = 0; j <= 256; j += 1) {
      const got = runExpression(pos.expression, undefined, [["x", r.resultRow(j)]]);
      assert.ok(got.ok);
      assert.deepEqual(inspectValue(got.value).value, N(j));
      const own = make(num, N(j));
      const a = new ValueWork();
      const b = new ValueWork();
      assert.deepEqual(compareValues(got.value, own, a), { ok: true, order: "equal" });
      assert.deepEqual(compareValues(make(num, N(j)), own, b), { ok: true, order: "equal" });
      assert.equal(a.widths, b.widths, `position ${j}`);
      widths.push(a.widths);
    }
    // 255 has a one-octet numerator: 1 × 1 twice. 256 needs two: 2 × 1 twice.
    assert.equal(widths[255], 2);
    assert.equal(widths[256], 4);
    assert.deepEqual(encodeValue(r.resultRow(256)).bytes, encodeValue(make(record(["left", ID], ["position", num], ["value", bool]), [["left", [["id", Tm(0)]]], ["position", N(256)], ["value", B(false)]])).bytes);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 6: the two run allowances

describe("run allowances (brief, evidence 6)", () => {
  const ID = record(["id", time]);
  const ids = (n: number) => make(set(ID), Array.from({ length: n }, (_, i) => [["id", Tm(i)]]));

  test("1,024 occurrences per input on 1,024 inputs fit, again on a shared meter; 1,025 inputs stop", () => {
    // Nine doublings of literal true: 2^10 − 1 = 1,023 occurrences, plus some.
    const op = checkedOp(expandOf("A", someOf(doubled(lit(TRUE), 9))), [["A", "relation", set(ID)]]);
    const shared = new ExpressionWork();
    for (let k = 1; k <= 2; k += 1) {
      assert.equal(ran(op, [["A", ids(1_024)]], shared).resultSize, 1_024);
      assert.equal(shared.executed, k * MAX_OPERATION_STEPS);
    }
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(1_025)]], m), ExecutionLimit);
    assert.equal(m.executed, MAX_OPERATION_STEPS);
    assert.equal(m.expansions, 0);
  });

  test("1,024 component visits per input on 1,024 inputs fit, again on a shared meter; 1,025 inputs stop", () => {
    const decls: ParameterDeclaration[] = [["A", "relation", set(ID)], ["p", "value", list(bool)], ["q", "value", list(bool)]];
    const op = checkedOp(expandOf("A", someOf(bin("eq", param("p"), param("q")))), decls);
    const args = (n: number): Binding[] => [["A", ids(n)], ["p", make(list(bool), flags(1_023))], ["q", make(list(bool), flags(1_023))]];
    const shared = new ExpressionWork();
    for (let k = 1; k <= 2; k += 1) {
      ran(op, args(1_024), shared);
      assert.equal(shared.values.components, k * MAX_OPERATION_COMPONENTS);
    }
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, args(1_025), m), ExecutionLimit);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(m.expansions, 0);
  });
});
