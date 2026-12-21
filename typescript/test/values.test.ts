// Slice 3.9 (docs/alg2/3-9-values.md): build a relation from row expressions with no current row.
// The caller declares the row type R, even for zero expressions. Each expression is checked once
// with type R exactly, runs once in sequence order, and every result row keeps the zero-based
// expression positions that produced it.
//
// Expected rows, groups, sizes and digests come from vectors/alg2/relations.md §§2 and 15,
// vectors/alg2/typed-bytes.md §2, vectors/alg2/program-bytes.md §4, vectors/alg2/handoff.md,
// vectors/alg2/at-references.md §1, vectors/alg2/lab-authority.md §1 and spec/alg2/21 §3. Row
// orders follow the value order of spec/alg2/01-values.md §1 and are derived by hand next to each
// assertion. Octet counts are rederived from the encoding rules of spec/alg2/05 beside each digest.
// Every node count is derived from the counting rules of docs/alg2/3-1-typed-keys.md and the brief,
// not read back from the witness.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test, type TestContext } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import { Unimplemented } from "../src/restricted.ts";
import {
  CheckedValues,
  checkOperation,
  checkValues,
  compareValues,
  encodeValue,
  ExpressionWork,
  inspectValue,
  makeValue,
  MAX_OPERATION_COMPONENTS,
  runOperation,
  runValues,
  Value,
  ValuesRun,
  valuesType,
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
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });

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
const local = (name: string): X => ["local", name];
const field = (e: unknown, selector: string | number): X => ["field", e, selector];
const rec = (...fields: [string, unknown][]): X => ["record", fields];
const tup = (...items: unknown[]): X => ["tuple", items];
const bin = (tag: string, e: unknown, f: unknown): X => [tag, e, f];
const ifThen = (c: unknown, a: unknown, b: unknown): X => ["if", c, a, b];
const noneOf = (t: Ty): X => ["none", t];
const someOf = (e: unknown): X => ["some", e];
const caseOf = (e: unknown, absent: unknown, name: string, present: unknown): X => ["case", e, absent, name, present];
const inject = (tag: number, e: unknown): X => ["inject", tag, e];
const values = (r: unknown, rows: unknown): X => ["values", r, rows];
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

const TRUE = make(bool, B(true));
const EMPTY = rec();

function checked(item: unknown, params: readonly ParameterDeclaration[] = [], m?: ExpressionWork): CheckedValues {
  const r = checkValues(item, params, m);
  assert.ok(r.ok, "expected the values item to check");
  return r.values;
}
function invalidProgram(item: unknown, params: readonly ParameterDeclaration[], message?: string) {
  assert.deepEqual(checkValues(item, params), { ok: false, reason: "invalid-program" }, message);
}
function ran(v: CheckedValues, bindings: readonly Binding[] = [], m?: ExpressionWork): ValuesRun {
  const r = runValues(v, bindings, m);
  assert.ok(r.ok, "expected the run to succeed");
  return r.run;
}
function invalidBinding(v: CheckedValues, bindings: readonly Binding[], message?: string, m?: ExpressionWork) {
  assert.deepEqual(runValues(v, bindings, m), { ok: false, reason: "invalid-binding" }, message);
}
function same(a: Value, b: Value, message?: string) {
  assert.deepEqual(compareValues(a, b), { ok: true, order: "equal" }, message);
}
function groups(r: ValuesRun): number[][] {
  const l = r.links();
  assert.equal(l.kind, "values");
  assert.equal(l.expressions, r.expressions);
  // Every position appears in exactly one group.
  assert.deepEqual(l.contributors.flat().sort((a, b) => a - b), Array.from({ length: r.expressions }, (_, i) => i));
  l.contributors.forEach((g, j) => assert.deepEqual(r.contributors(j), g));
  return l.contributors;
}
function expectDigest(v: Value, octets: number, digest: string, message?: string) {
  const encoded = encodeValue(v);
  assert.equal(encoded.bytes.length, octets, message);
  assert.equal(hex(encoded.digest), digest, message);
}
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));
function report(t: TestContext, name: string, m: ExpressionWork, r?: ValuesRun) {
  const sizes = r === undefined ? "" : ` expressions ${r.expressions} rows ${r.resultSize} result nodes ${r.resultNodes}`;
  t.diagnostic(`${name}:${sizes} ${json(m.toJSON())}`);
}

// ---------------------------------------------------------------------------------------------
// The handoff arguments: report, budget and g

// at-references.md §1: the Ref of O1. handoff.md §1: the SHA-256 of E. The observer K is the
// author key inside O1 (RFC 8032 test 1). lab-authority.md §1: edition 01 is the body Ref used as
// the revision of g, its members are {K} and U is fixed.
const O_HEX = "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827";
const B_HEX = "e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49";
const K_HEX = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
const ROSTER_01 = "63b230fe3afca759d655f9119245e0001ced22a1a809be9317b02b24bdb9269a";

// spec/alg2/21 §3, fields in the stated order, which is name order.
const U_TY = record(["account", text], ["lab", entity], ["purpose", text], ["scope", entity]);
const R_TY = record(["edition", entity], ["members", set(key)], ["use", U_TY]);
const G_TY = record(["revision", ref], ["roster", R_TY]);
const U_IN = [["account", T("did:web:lab.example.com")], ["lab", En("4c")], ["purpose", T("report")], ["scope", En("75")]];
const ROSTER_IN = [["edition", En("01")], ["members", [Ky(K_HEX)]], ["use", U_IN]];

const O = make(ref, Rf(O_HEX));
const BUDGET = make(ref, Rf(B_HEX));
const G = make(G_TY, [["revision", Rf(ROSTER_01)], ["roster", ROSTER_IN]]);
const U = make(U_TY, U_IN);
const HANDOFF_DECLS: ParameterDeclaration[] = [["budget", "value", ref], ["g", "value", G_TY], ["report", "value", ref]];
const HANDOFF_ARGS: Binding[] = [["report", O], ["budget", BUDGET], ["g", G]];

const OBS_TY = record(["ref", ref]);
const KEYS_TY = record(["context", option(text)], ["role", text], ["target", target]);
const ROLES_TY = record(["role", text]);
const DOMAIN_TY = record(["key", record(["budget", ref], ["report", ref], ["use", U_TY])]);

// The five values items of One and Two (handoff.md §2), translated by hand.
const OBS = values(OBS_TY, [rec(["ref", param("report")])]);
const LIMIT = values(OBS_TY, [rec(["ref", param("budget")])]);
const KEYS = values(KEYS_TY, [
  rec(["context", noneOf(text)], ["role", lit(make(text, T("measurement")))], ["target", inject(6, param("report"))]),
  rec(["context", noneOf(text)], ["role", lit(make(text, T("budget")))], ["target", inject(6, param("budget"))]),
]);
const ROLES = values(ROLES_TY, [rec(["role", lit(make(text, T("negates")))])]);
const DOMAIN = values(DOMAIN_TY, [
  rec(["key", rec(["budget", param("budget")], ["report", param("report")], ["use", field(field(param("g"), "roster"), "use")])]),
]);

const DIGEST = {
  obs: "c26a41e1ac98cd3d711705b13818f9710ac7e347f6b2667318c050bdb3ce5bb0",
  limit: "c61752e98865222d4e38d856928b07d8e78ccd169f6120418f9092fe3a0cbf92",
  keys: "57905d7cd27cc48b4db935e28fe6bba068eabb2a81449b4be6113576e89e3577",
  roles: "9a1448080595a7778fde99e5415b90519bf535ed6166585a8404d7a26883d370",
  domain: "71937530375af65f0c9136bf6fe77b124da06f992182cc8ff84d32261bde090f",
  both: "f9c8e291bf5db6f28d697d3213ca167a6d99bb385876c74416317d4ec24fcfd0",
  noRows: "6afb32716ab2541ad3bbfbe02368a42e7c90d31c5b7115f67de1f123e8b470cf",
  oneEmpty: "6b941ba86a4c564f31b626b57c7f37f1c1cd3ae8be38aace78bad25d23a9f4b0",
  numbers: "b7fe77533ba6e5a04171deb4eeb7ca73c1a86d3e42fa3098162e81db5d1c021f",
};

describe("the handoff arguments are the published ones", () => {
  test("g.roster is exactly the 170-octet typed value inside roster 01, whose SHA-256 is the revision", () => {
    const file = new Uint8Array(readFileSync(new URL("../../vectors/alg2/lab/roster-1.cbor", import.meta.url)));
    assert.equal(file.length, 282);
    assert.equal(sha256(file), ROSTER_01);
    const roster = encodeValue(make(R_TY, ROSTER_IN)).bytes;
    assert.equal(roster.length, 170);
    // The pointer carries the value as a byte string of 170 octets: 58 aa, then the value.
    const embedded = hex(file).indexOf(`58aa${hex(roster)}`);
    assert.ok(embedded > 0, "the roster value appears inside the assertion");
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §15

describe("relations.md §15: build the handoff rows", () => {
  // Standalone octets: the 29-octet prefix, the type and the payload. A Ref payload is 58 20 and
  // 32 octets, a Target 82 06 and that Ref, None 80 and a short Text one head octet.
  const cases: [string, unknown, Ty, number, number, string, number[][]][] = [
    // Set({ref Ref}): 82 0d 82 0e 81 82 63 "ref" 06 is 11. Payload 81 81 + 34. 29 + 11 + 36 = 76.
    ["obs", OBS, OBS_TY, 2, 76, DIGEST.obs, [[0]]],
    ["limit", LIMIT, OBS_TY, 2, 76, DIGEST.limit, [[0]]],
    // Derived in full below the table.
    ["keys", KEYS, KEYS_TY, 10, 158, DIGEST.keys, [[1], [0]]],
    // Type 2 + 3 + 1 + 5 + 1 = 12 (82 0d 82 0e 81 82 64 "role" 02). Payload 81 81 67 "negates": 10.
    ["roles", ROLES, ROLES_TY, 2, 51, DIGEST.roles, [[0]]],
    // Type 73 with U at 37. Payload 81 81 83, two Refs and U at 36: 107. 29 + 73 + 107 = 209.
    ["domain", DOMAIN, DOMAIN_TY, 7, 209, DIGEST.domain, [[0]]],
  ];
  // keys, in full: type 82 0d | 82 0e 83 | 82 67 "context" 82 0b 02 (12) | 82 64 "role" 02 (7) |
  // 82 66 "target" 0a (9) = 2 + 3 + 28 = 33. Payload 82 | 83 80 66 "budget" 82 06 58 20 … (1 + 1 + 7
  // + 36 = 45) | 83 80 6b "measurement" 82 06 58 20 … (1 + 1 + 12 + 36 = 50) = 96. 29 + 33 + 96 = 158.

  for (const [name, item, rowTy, occurrences, octets, digest, expected] of cases) {
    test(`${name}: ${occurrences} occurrences checked and executed, ${octets} octets, contributors ${json(expected)}`, (t) => {
      const cm = new ExpressionWork();
      const v = checked(item, HANDOFF_DECLS, cm);
      assert.equal(cm.checked, occurrences);
      assert.equal(cm.executed, 0);
      assert.equal(v.kind, "values");
      assert.deepEqual(valuesType(v), set(rowTy));
      const rm = new ExpressionWork();
      const r = ran(v, HANDOFF_ARGS, rm);
      assert.equal(rm.executed, occurrences);
      assert.equal(rm.checked, 0, "no checking on a run");
      assert.deepEqual(groups(r), expected);
      assert.deepEqual(inspectValue(r.result).type, set(rowTy));
      expectDigest(r.result, octets, digest, name);
      report(t, `values ${name}`, rm, r);
    });
  }

  test("each result row is the expected row, in chapter 01 order", () => {
    const obs = ran(checked(OBS, HANDOFF_DECLS), HANDOFF_ARGS);
    same(obs.result, make(set(OBS_TY), [[["ref", Rf(O_HEX)]]]));
    const keys = ran(checked(KEYS, HANDOFF_DECLS), HANDOFF_ARGS);
    // Both contexts are None. "budget" precedes "measurement", so expression 1 leads.
    const keyRow = (role: string, h: string) => [["context", none], ["role", T(role)], ["target", Rf(h)]];
    same(keys.resultRow(0), make(KEYS_TY, keyRow("budget", B_HEX)));
    same(keys.resultRow(1), make(KEYS_TY, keyRow("measurement", O_HEX)));
    // Tag 6 carries a Ref: the injected Target equals a Target built from the Ref directly.
    assert.deepEqual((inspectValue(keys.resultRow(0)).value as unknown[])[2], ["target", Rf(B_HEX)]);
    const domain = ran(checked(DOMAIN, HANDOFF_DECLS), HANDOFF_ARGS);
    same(domain.resultRow(0), make(DOMAIN_TY, [["key", [["budget", Rf(B_HEX)], ["report", Rf(O_HEX)], ["use", U_IN]]]]));
    // U below is g.roster.use: the same value as the fixed U.
    assert.deepEqual(inspectValue(domain.resultRow(0)).value, [["key", [["budget", Rf(B_HEX)], ["report", Rf(O_HEX)], ["use", inspectValue(U).value]]]]);
  });

  test("an omitted argument gives invalid-binding with nothing executed", () => {
    const m = new ExpressionWork();
    const v = checked(OBS, HANDOFF_DECLS);
    invalidBinding(v, [["report", O], ["budget", BUDGET]], "g is unused but declared", m);
    invalidBinding(v, [["report", O], ["g", G]], "budget is unused but declared", m);
    invalidBinding(v, [["report", BUDGET], ["budget", BUDGET], ["g", U]], "g mistyped", m);
    assert.equal(m.executed, 0);
  });
});

describe("relations.md §15: same rows, different contributors", () => {
  // O begins 74 and B begins e8, so O precedes B.
  const three = rec(["ref", param("report")]);
  const BOTH = values(OBS_TY, [three, rec(["ref", param("budget")]), three]);
  const DECLS: ParameterDeclaration[] = [["budget", "value", ref], ["report", "value", ref]];
  const OB = make(set(OBS_TY), [[["ref", Rf(O_HEX)]], [["ref", Rf(B_HEX)]]]);
  const PLAN = checked(BOTH, DECLS);

  test("one three-expression plan, three bindings: [0,2],[1] then [1],[0,2] then [0,1,2]", (t) => {
    const m = new ExpressionWork();
    const first = ran(PLAN, [["report", O], ["budget", BUDGET]], m);
    const second = ran(PLAN, [["report", BUDGET], ["budget", O]], m);
    const third = ran(PLAN, [["report", O], ["budget", O]], m);
    assert.equal(first.operation, PLAN);
    assert.equal(second.operation, PLAN);
    assert.deepEqual(groups(first), [[0, 2], [1]]);
    assert.deepEqual(groups(second), [[1], [0, 2]]);
    assert.deepEqual(groups(third), [[0, 1, 2]]);
    same(first.result, OB);
    same(second.result, OB);
    // 29 + 11 + 1 + 2 × 35 = 111.
    expectDigest(first.result, 111, DIGEST.both);
    expectDigest(second.result, 111, DIGEST.both);
    same(third.result, ran(checked(OBS, HANDOFF_DECLS), HANDOFF_ARGS).result);
    expectDigest(third.result, 76, DIGEST.obs);
    // Each run evaluates 3 × 2 occurrences once, and the plan is never checked again.
    assert.equal(m.executed, 18);
    assert.equal(m.checked, 0);
    invalidBinding(PLAN, [["report", O]], "omitting budget");
    report(t, "three bindings", m, first);
  });

  test("attach obs to each result on ref: right position 0 leads to [0,2] in one and [1] in the other", () => {
    const decls: ParameterDeclaration[] = [["built", "relation", set(OBS_TY)], ["obs", "relation", set(OBS_TY)]];
    const op = checkOperation(["attach", ["obs"], ["built"], field(row, "ref"), field(row, "ref")], decls);
    assert.ok(op.ok);
    const obs = ran(checked(OBS, HANDOFF_DECLS), HANDOFF_ARGS).result;
    const first = ran(PLAN, [["report", O], ["budget", BUDGET]]);
    const second = ran(PLAN, [["report", BUDGET], ["budget", O]]);
    for (const [built, expected] of [[first, [0, 2]], [second, [1]]] as const) {
      const a = runOperation(op.operation, [["obs", obs], ["built", built.result]]);
      assert.ok(a.ok);
      const links = a.run.links();
      assert.ok(links.kind === "attach");
      assert.deepEqual(links.attached, [[0, 0]], "one O at right position 0");
      same(a.run.rightRow(0), make(OBS_TY, [["ref", Rf(O_HEX)]]));
      assert.deepEqual(built.contributors(links.attached[0]![1]!), expected);
    }
  });

  test("changes to the submitted arrays and to inspected copies leave checked plans and runs fixed", () => {
    const repeated = rec(["ref", param("report")]);
    const rows = [repeated, rec(["ref", param("budget")]), repeated];
    const item = values(OBS_TY, rows);
    const decls: ParameterDeclaration[] = [["budget", "value", ref], ["report", "value", ref]];
    const v = checked(item, decls);
    const bindings: Binding[] = [["report", O], ["budget", BUDGET]];
    const before = ran(v, bindings);
    // Change the submitted item, rows, row expressions, declarations and bindings.
    rows.length = 0;
    (repeated[1] as unknown[]).length = 0;
    item[1] = text;
    decls.length = 0;
    bindings[0] = ["report", BUDGET];
    const l = before.links();
    l.contributors[0]!.push(9);
    l.contributors.length = 0;
    before.contributors(0).push(7);
    before.bindings().length = 0;
    // The earlier run and the plan are unchanged.
    assert.deepEqual(groups(before), [[0, 2], [1]]);
    assert.deepEqual(before.bindings().map(([n]) => n), ["budget", "report"]);
    same(before.result, OB);
    assert.equal(v.expressions, 3);
    const after = ran(v, [["report", O], ["budget", BUDGET]]);
    assert.deepEqual(groups(after), [[0, 2], [1]]);
    same(after.result, OB);
  });
});

describe("relations.md §15: empty and repeated rows", () => {
  test("zero empty-record expressions give no rows and no groups; two give one row from [0,1]", () => {
    const none0 = ran(checked(values(record(), [])));
    assert.equal(none0.resultSize, 0);
    assert.equal(none0.expressions, 0);
    assert.deepEqual(groups(none0), []);
    // Set(record()) is 2 type nodes and one Set payload node.
    assert.equal(none0.resultNodes, 3);
    expectDigest(none0.result, 35, DIGEST.noRows);
    const two = ran(checked(values(record(), [EMPTY, rec()])));
    assert.equal(two.resultSize, 1);
    assert.deepEqual(groups(two), [[0, 1]]);
    assert.equal(two.resultNodes, 4, "one distinct row of one node");
    expectDigest(two.result, 36, DIGEST.oneEmpty);
    assert.deepEqual(valuesType(checked(values(record(), []))), set(record()));
  });

  test("§2: Number values 1, 1, 2 give [0,1] and [2] in 47 octets; the empty projection reaches all three", () => {
    const vTy = record(["v", num]);
    const v = checked(values(vTy, [1, 1, 2].map((n) => rec(["v", lit(make(num, N(n)))]))));
    const r = ran(v);
    assert.deepEqual(groups(r), [[0, 1], [2]]);
    same(r.result, make(set(vTy), [[["v", N(1)]], [["v", N(2)]]]));
    // Type 82 0d 82 0e 81 82 61 76 01 is 9. Payload 82, then 81 82 01 01 and 81 82 02 01: 9.
    expectDigest(r.result, 47, DIGEST.numbers);
    const op = checkOperation(["project", ["A"], rec()], [["A", "relation", set(vTy)]]);
    assert.ok(op.ok);
    const p = runOperation(op.operation, [["A", r.result]]);
    assert.ok(p.ok);
    const links = p.run.links();
    assert.ok(links.kind === "project");
    assert.deepEqual(links.contributors, [[0, 1]]);
    const positions = links.contributors[0]!.flatMap((i) => r.contributors(i));
    assert.deepEqual(positions, [0, 1, 2], "every expression position");
  });
});

// ---------------------------------------------------------------------------------------------
// program-bytes.md §4 and static refusals

describe("program-bytes.md §4 fragments and static refusals", () => {
  test("the three values fragments and the empty tuple", () => {
    const empty = ran(checked(values(record(), [])));
    expectDigest(empty.result, 35, DIGEST.noRows);
    const one = ran(checked(values(record(), [rec()])));
    expectDigest(one.result, 36, DIGEST.oneEmpty);
    invalidProgram(values(set(record()), []), [], "first argument must be a record type");
    // The empty tuple type is the empty record.
    expectDigest(ran(checked(values(tuple(), [rec()]))).result, 36, DIGEST.oneEmpty);
    invalidProgram(values(record(), [["tuple", []]]), [], "the empty tuple expression");
    invalidProgram(values(tuple(bool), [tup(field(row, 0))]), [], "no current row for a field of it");
  });

  test("None of Option(Number) and Some(None of Number) are two rows of one type; 1/2 is a literal", () => {
    const rTy = record(["a", option(option(num))]);
    const r = ran(checked(values(rTy, [rec(["a", someOf(noneOf(num))]), rec(["a", noneOf(option(num))])])));
    // None precedes Some.
    assert.deepEqual(groups(r), [[1], [0]]);
    same(r.resultRow(0), make(rTy, [["a", none]]));
    same(r.resultRow(1), make(rTy, [["a", some(none)]]));
    const half = ran(checked(values(record(["v", num]), [rec(["v", lit(make(num, N(1, 2)))])])));
    same(half.resultRow(0), make(record(["v", num]), [["v", N(1, 2)]]));
  });

  test("bad arity, malformed rows and a scalar, Option, List or Set schema are invalid-program", () => {
    invalidProgram(["values", record()], [], "two items");
    invalidProgram(["values", record(), [], []], [], "four items");
    invalidProgram(["values"], [], "one item");
    invalidProgram([], [], "no tag");
    invalidProgram("values", [], "not an array");
    invalidProgram(values(record(), rec()), [], "rows is one expression, not a sequence");
    invalidProgram(values(record(), "rows"), [], "rows is Text");
    invalidProgram(values(record(), { length: 0 }), [], "rows is array-like");
    invalidProgram(values(record(), [5]), [], "a row is not an expression");
    invalidProgram(values(record(), [["record"]]), [], "a row of bad arity");
    invalidProgram(values(record(), [rec(), "record"]), [], "a later row is malformed");
    for (const schema of [bool, num, target, option(record()), list(record()), set(record()), set(bool)]) {
      invalidProgram(values(schema, []), [], `schema ${schema.kind}`);
    }
    invalidProgram(values({ kind: "record" }, []), [], "a malformed type");
    assert.throws(() => checkValues(["where", ["A"], lit(TRUE)], [["A", "relation", set(record())]]), Unimplemented);
    assert.throws(() => checkValues(["union", ["A"], ["A"]], []), Unimplemented);
    assert.throws(() => checkOperation(values(record(), []), []), Unimplemented, "checkOperation directs values to checkValues");
    invalidProgram(["value", record(), []], [], "an unknown tag");
    // Superseded deferral (docs/alg2/3-52-collection-items.md): a typed empty List row checks now.
    assert.ok(checkValues(values(record(["l", list(num)]), [rec(["l", ["list", num, []]])]), []).ok);
    // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of Bools is a type
    // fault now. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): so is occurrence of Bools.
    // Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes selection checks; its
    // Text is a type fault in a Bool field and fits Text and List(Number) fields.
    invalidProgram(values(record(["l", bool]), [rec(["l", ["prefix", lit(TRUE), lit(TRUE)]])]), [], "prefix of Bools");
    invalidProgram(values(record(["l", bool]), [rec(["l", ["occurrence", lit(TRUE), lit(TRUE)]])]), [], "occurrence of Bools");
    const MEDIA = ["field", ["literal", make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array() })], "media"];
    invalidProgram(values(record(["l", bool]), [rec(["l", MEDIA])]), [], "Text in a Bool field");
    assert.ok(checkValues(values(record(["l", text]), [rec(["l", MEDIA])]), []).ok);
    assert.ok(checkValues(values(record(["l", list(num)]), [rec(["l", [MEDIA[0], MEDIA[1], "octets"]])]), []).ok);
  });

  test("a current row is refused even in a dead arm; a relation is not a value", () => {
    invalidProgram(values(record(), [row]), [], "a whole current row");
    invalidProgram(values(record(), [ifThen(lit(TRUE), EMPTY, row)]), [], "an unchosen if arm");
    invalidProgram(values(record(), [caseOf(noneOf(bool), EMPTY, "x", field(row, "a"))]), [], "an unchosen Some arm");
    const nTy = record(["n", bool]);
    const member = rec(["n", bin("member", EMPTY, param("A"))]);
    invalidProgram(values(nTy, [member]), [["A", "relation", set(record())]], "a relation used as a value");
    const asValue = checked(values(nTy, [member]), [["A", "value", set(record())]]);
    same(ran(asValue, [["A", make(set(record()), [[]])]]).resultRow(0), make(nTy, [["n", B(true)]]));
  });

  test("binders end at their own Some arms; the same name may serve two separate expressions", () => {
    const xTy = record(["b", bool]);
    const bound = caseOf(someOf(lit(TRUE)), rec(["b", lit(make(bool, B(false)))]), "x", rec(["b", local("x")]));
    invalidProgram(values(xTy, [bound, rec(["b", local("x")])]), [], "a binder leaked into the next expression");
    invalidProgram(values(record(["a", bool], ["b", bool]), [rec(["a", caseOf(someOf(lit(TRUE)), lit(TRUE), "x", local("x"))], ["b", local("x")])]), [], "a binder leaked into a sibling field");
    const r = ran(checked(values(xTy, [bound, bound, caseOf(noneOf(bool), rec(["b", lit(make(bool, B(false)))]), "x", rec(["b", local("x")]))])));
    // {b false} precedes {b true}.
    assert.deepEqual(groups(r), [[2], [0, 1]]);
    invalidProgram(values(xTy, [caseOf(someOf(lit(TRUE)), rec(["b", lit(TRUE)]), "p", rec(["b", local("p")]))]), [["p", "value", bool]], "a binder shadows a parameter");
  });

  test("every expression must have type R exactly, including a wrong last row after equal rows", () => {
    const aTy = record(["a", bool]);
    const a = rec(["a", lit(TRUE)]);
    const textA = rec(["a", lit(make(text, T("x")))]);
    invalidProgram(values(aTy, [a, a, textA]), [], "a wrong last expression after equal rows");
    invalidProgram(values(aTy, [textA, textA]), [], "R is declared, not inferred from the first expression");
    invalidProgram(values(aTy, [rec(["b", lit(TRUE)])]), [], "a different field name");
    invalidProgram(values(aTy, [tup(lit(TRUE))]), [], "a tuple for a named record");
    invalidProgram(values(aTy, [lit(make(aTy, [["a", B(true)]])), lit(TRUE)]), [], "a Bool literal row");
    same(ran(checked(values(aTy, [lit(make(aTy, [["a", B(true)]])), a]))).result, make(set(aTy), [[["a", B(true)]]]));
    // A tuple row: positions, not names.
    const tTy = tuple(bool, text);
    const r = ran(checked(values(tTy, [tup(lit(TRUE), lit(make(text, T("y")))), tup(lit(make(bool, B(false))), lit(make(text, T("z"))))])));
    assert.deepEqual(groups(r), [[1], [0]]);
    same(r.result, make(set(tTy), [[B(true), T("y")], [B(false), T("z")]]));
    // A mismatch inside an empty Set field: the element type decides even with no elements.
    const sTy = record(["s", set(text)]);
    invalidProgram(values(sTy, [rec(["s", lit(make(set(num), []))])]), [], "an empty Set(Number) for Set(Text)");
    same(ran(checked(values(sTy, [rec(["s", lit(make(set(text), []))])]))).resultRow(0), make(sTy, [["s", []]]));
  });

  test("a bad unused binding wins over a later Number stop; a stop before or after a simple row shows sequence order", () => {
    // y/1 against 1/y needs 1,025 × 1,025 octet width units in each cross product: a stop.
    const y = 2n ** 8192n;
    const decls: ParameterDeclaration[] = [["p", "value", num], ["q", "value", num], ["unused", "relation", set(record())]];
    const stop = ifThen(bin("lt", param("p"), param("q")), EMPTY, EMPTY);
    const args: Binding[] = [["p", make(num, N(y))], ["q", make(num, N(1n, y))], ["unused", make(set(record()), [])]];
    const first = checked(values(record(), [stop, EMPTY]), decls);
    const last = checked(values(record(), [EMPTY, stop]), decls);
    const m = new ExpressionWork();
    invalidBinding(first, [args[0]!, args[1]!, ["unused", make(set(record(["a", bool])), [])]], "a mistyped unused relation", m);
    invalidBinding(first, [args[0]!, args[1]!], "a missing unused relation", m);
    assert.equal(m.executed, 0);
    const before = new ExpressionWork();
    assert.throws(() => runValues(first, args, before), ExecutionLimit);
    // if, lt, p and q; the stop comes before the last row runs or constructs anything.
    assert.equal(before.executed, 4);
    assert.equal(before.constructedNodes, 0);
    const after = new ExpressionWork();
    assert.throws(() => runValues(last, args, after), ExecutionLimit);
    // The simple row first (one record, two nodes), then if, lt, p and q.
    assert.equal(after.executed, 5);
    assert.equal(after.constructedNodes, 2);
  });

  test("zero expressions still require the unused relation with its exact schema", () => {
    const decls: ParameterDeclaration[] = [["unused", "relation", set(record())]];
    const m = new ExpressionWork();
    const v = checked(values(record(), []), decls);
    invalidBinding(v, [], "missing relation", m);
    invalidBinding(v, [["unused", make(set(tuple(bool)), [])]], "different empty schema", m);
    const empty = make(set(record()), []);
    const r = ran(v, [["unused", empty]], m);
    assert.equal(r.bindings()[0]![1], empty);
    assert.equal(r.resultSize, 0);
    assert.deepEqual(groups(r), []);
    assert.equal(m.executed, 0);
  });

  test("one read per supplied slot, with caller errors propagated unchanged", () => {
    function once<T extends readonly unknown[]>(items: T): T {
      const seen = new Set<PropertyKey>();
      return new Proxy(items, { get(target, key, receiver) {
        assert.ok(!seen.has(key), `second read of ${String(key)}`);
        seen.add(key);
        return Reflect.get(target, key, receiver);
      } });
    }
    const ty = record(["x", bool]);
    const item = once(values(ty, once([once(param("r")), once(param("r"))])));
    const v = checked(item, once([once<ParameterDeclaration>(["r", "value", ty])]));
    const arg = make(ty, [["x", B(false)]]);
    const r = ran(v, once([once<Binding>(["r", arg])]));
    assert.deepEqual(groups(r), [[0, 1]]);
    const failure = new Error("input unavailable");
    const rows = Object.defineProperty([], 0, { get() { throw failure; } });
    assert.throws(() => checkValues(values(record(), rows), []), (e) => e === failure);
    assert.throws(() => runValues(v, rows), (e) => e === failure);
  });

  test("API misuse throws TypeError", () => {
    assert.throws(() => runValues({} as CheckedValues, []), TypeError);
    assert.throws(() => runValues(checked(values(record(), [])), "x" as unknown as Binding[]), TypeError);
    assert.throws(() => checkValues(values(record(), []), [], {} as ExpressionWork), TypeError);
    assert.throws(() => valuesType({} as CheckedValues), TypeError);
    const r = ran(checked(values(record(), [])));
    assert.throws(() => r.resultRow(0), RangeError);
    assert.throws(() => r.contributors(0), RangeError);
  });
});

// ---------------------------------------------------------------------------------------------
// Bounds at check time

describe("check-time allowances shared across row expressions", () => {
  test("with zero expressions a row of depth 127 fits and 128 stops", () => {
    const fits = checked(values(nested(127), []));
    const r = ran(fits);
    assert.equal(r.resultSize, 0);
    // Set(R) reaches 128 levels.
    assert.throws(() => checkValues(values(nested(128), []), []), ExecutionLimit);
  });

  test("a tuple of 65,533 Bools fits at 65,536 nodes; 65,534 checks but stops when run; 65,535 stops checking", (t) => {
    const m = new ExpressionWork();
    const fits = checked(values(bools(65_533), []), [], m);
    // R is the tuple and 65,533 Bools.
    assert.equal(m.declarationNodes, 65_534);
    const r = ran(fits);
    assert.equal(r.resultNodes, 65_536, "Set, R and the Set payload node");
    const runs = checked(values(bools(65_534), []));
    const rm = new ExpressionWork();
    assert.throws(() => runValues(runs, [], rm), ExecutionLimit);
    assert.equal(rm.executed, 0);
    assert.throws(() => checkValues(values(bools(65_535), []), []), ExecutionLimit);
    report(t, "65,533 Bools", m, r);
  });

  test("65,536 shared empty-record expressions check; one more stops before the first entry is read", (t) => {
    const m = new ExpressionWork();
    const v = checked(values(record(), new Array(65_536).fill(EMPTY)), [], m);
    assert.equal(m.checked, 65_536);
    assert.equal(v.expressions, 65_536);
    const rm = new ExpressionWork();
    const r = ran(v, [], rm);
    assert.equal(rm.executed, 65_536);
    assert.equal(r.resultSize, 1);
    assert.equal(r.contributors(0).length, 65_536);
    report(t, "65,536 empty rows", rm, r);
    const rows = new Array(65_537).fill(EMPTY);
    let reads = 0;
    Object.defineProperty(rows, 0, { get() { reads += 1; return EMPTY; } });
    const sm = new ExpressionWork();
    assert.throws(() => checkValues(values(record(), rows), [], sm), ExecutionLimit);
    assert.equal(reads, 0);
    assert.equal(sm.checked, 0);
  });

  test("1,024 references to a tuple of 1,023 Bools use 1,048,576 visits against a separate R; one more stops", (t) => {
    const p: ParameterDeclaration[] = [["p", "value", bools(1_023)]];
    const refs = (n: number) => values(bools(1_023), new Array(n).fill(param("p")));
    const shared = new ExpressionWork();
    for (let i = 1; i <= 2; i += 1) {
      const before = shared.values.typeChecks;
      checked(refs(1_024), p, shared);
      // Each comparison with R visits the root and 1,023 Bools.
      assert.equal(shared.values.typeChecks - before, 1_048_576, `fitting check ${i}`);
    }
    assert.throws(() => checkValues(refs(1_025), p), ExecutionLimit);
    report(t, "two fitting checks", shared);
  });

  test("no expressions: R and a parameter of 32,767 Bools use 65,536 supplied nodes; one more Bool stops", () => {
    const m = new ExpressionWork();
    checked(values(bools(32_767), []), [["p", "value", bools(32_767)]], m);
    assert.equal(m.declarationNodes, 65_536);
    assert.throws(() => checkValues(values(bools(32_767), []), [["p", "value", bools(32_767)], ["q", "value", bool]]), ExecutionLimit);
  });

  test("two records of and(E,E) fourteen times use 65,536 occurrences; negating one stops", (t) => {
    const e = doubled(lit(TRUE), 14);
    const aTy = record(["a", bool]);
    const m = new ExpressionWork();
    const v = checked(values(aTy, [rec(["a", e]), rec(["a", e])]), [], m);
    // 2^15 − 1 = 32,767 per tree and one record each.
    assert.equal(m.checked, 65_536);
    const rm = new ExpressionWork();
    const r = ran(v, [], rm);
    assert.equal(rm.executed, 65_536);
    assert.deepEqual(groups(r), [[0, 1]]);
    assert.throws(() => checkValues(values(aTy, [rec(["a", e]), rec(["a", ["not", e]])]), []), ExecutionLimit);
    report(t, "and(E,E)", rm, r);
  });

  test("two rows of none(T) for T a tuple of 21,843 Bools use 65,534 supplied nodes; one more Bool stops", (t) => {
    const at = (n: number) => {
      const tTy = bools(n);
      return values(record(["a", option(tTy)]), [rec(["a", noneOf(tTy)]), rec(["a", noneOf(tTy)])]);
    };
    const m = new ExpressionWork();
    const v = checked(at(21_843), [], m);
    // R: record, Option and T of 21,844; each none: 21,844.
    assert.equal(m.declarationNodes, 21_846 + 2 * 21_844);
    assert.equal(m.declarationNodes, 65_534);
    const r = ran(v);
    assert.deepEqual(groups(r), [[0, 1]]);
    assert.throws(() => checkValues(at(21_844), []), ExecutionLimit);
    report(t, "none(T)", m, r);
  });
});

// ---------------------------------------------------------------------------------------------
// Bounds at run time

describe("run-time allowances: sizes and comparisons across expressions and ordering", () => {
  const fTy = record(["flags", list(bool)]);
  const flags = (n: number) => make(fTy, [["flags", new Array(n).fill(B(true))]]);
  const twice = checked(values(fTy, [param("r"), param("r")]), [["r", "value", fTy]]);

  test("two references to one row of 65,529 flags give one result at exactly 65,536 nodes; one more flag stops", (t) => {
    const m = new ExpressionWork();
    const r = ran(twice, [["r", flags(65_529)]], m);
    assert.deepEqual(groups(r), [[0, 1]]);
    // Type: Set, record, List and Bool. Payload: Set, record, List and 65,529 Bools, counted once.
    assert.equal(r.resultNodes, 4 + 1 + 2 + 65_529);
    assert.equal(r.resultNodes, 65_536);
    same(r.resultRow(0), flags(65_529));
    // The Set already fills the allowance. An outer record adds a type and a payload node.
    const fSet = set(fTy);
    const wrap = checked(values(record(["inner", fSet]), [rec(["inner", param("s")])]), [["s", "value", fSet]]);
    const stopped = new ExpressionWork();
    assert.throws(() => runValues(wrap, [["s", r.result]], stopped), ExecutionLimit);
    assert.equal(stopped.constructedNodes, 0, "the wrapper itself must stop before the outer Set");
    const fits = ran(twice, [["r", flags(65_525)]]);
    assert.equal(ran(wrap, [["s", fits.result]]).resultNodes, 65_536);
    assert.throws(() => runValues(twice, [["r", flags(65_530)]]), ExecutionLimit);
    report(t, "65,529 flags", m, r);
  });

  test("two conditions of 512 list equalities spend 1,048,576 components; ordering then stops; one alone fits", (t) => {
    const pq: ParameterDeclaration[] = [["p", "value", list(bool)], ["q", "value", list(bool)]];
    const lists: Binding[] = [
      ["p", make(list(bool), new Array(1_023).fill(B(true)))],
      ["q", make(list(bool), Array.from({ length: 1_023 }, () => B(true)))],
    ];
    // A balanced conjunction of 2^9 = 512 equalities, each visiting the list and 1,023 flags.
    const choose = ifThen(doubled(bin("eq", param("p"), param("q")), 9), EMPTY, rec());
    const one = new ExpressionWork();
    const r = ran(checked(values(record(), [choose]), pq), lists, one);
    assert.equal(one.values.components, 524_288);
    assert.equal(r.resultSize, 1);
    const two = new ExpressionWork();
    assert.throws(() => runValues(checked(values(record(), [choose, choose]), pq), lists, two), ExecutionLimit);
    assert.equal(two.values.components, MAX_OPERATION_COMPONENTS, "no component beyond the allowance");
    report(t, "one condition", one, r);
  });

  test("4,096 Time records at (37i mod 64) form 64 groups of 64 within 65,536 whole-row comparisons", (t) => {
    const tTy = record(["t", time]);
    const rows = Array.from({ length: 4_096 }, (_, i) => rec(["t", lit(make(time, Tm((i * 37) % 64)))]));
    const decls: ParameterDeclaration[] = [["unused", "value", bool]];
    const v = checked(values(tTy, rows), decls);
    const m = new ExpressionWork();
    const r = ran(v, [["unused", TRUE]], m);
    assert.equal(m.executed, 8_192);
    assert.equal(m.checked, 0);
    assert.ok(m.values.comparisons <= 65_536, `${m.values.comparisons} comparisons`);
    const expected = Array.from({ length: 64 }, (_, value) => {
      const positions: number[] = [];
      for (let i = 0; i < 4_096; i += 1) if ((i * 37) % 64 === value) positions.push(i);
      return positions;
    });
    assert.deepEqual(groups(r), expected);
    for (let value = 0; value < 64; value += 1) same(r.resultRow(value), make(tTy, [["t", Tm(value)]]));
    // Binding work is the same for one expression as for 4,096: nothing repeats per position.
    const small = new ExpressionWork();
    ran(checked(values(tTy, rows.slice(0, 1)), decls), [["unused", TRUE]], small);
    assert.equal(m.lookups, small.lookups);
    assert.equal(m.values.typeChecks, small.values.typeChecks);
    report(t, "4,096 Time rows", m, r);
  });

  test("a result is a checked Set that other operations take directly", () => {
    const r = ran(checked(values(fTy, [param("r"), param("r")]), [["r", "value", fTy]]), [["r", flags(3)]]);
    const op = checkOperation(["where", ["A"], lit(TRUE)], [["A", "relation", set(fTy)]]);
    assert.ok(op.ok);
    const w = runOperation(op.operation, [["A", r.result]]);
    assert.ok(w.ok);
    same(w.run.result, r.result);
    assert.equal(w.run.resultNodes, r.resultNodes);
  });
});
