// Slice 3.11 (docs/alg2/3-11-count.md): count the supplied rows of A for each requested key of K.
// Every request gives exactly one row, a zero count and an empty group included. Each result row
// keeps the position of its request in K and its complete group of A positions, after the result
// is ordered by the whole output row.
//
// Expected rows, orders, positions, groups, octet counts and digests come from
// vectors/alg2/relations.md §§5, 8, 15 and 17, vectors/alg2/handoff.md §§1–2,
// spec/alg2/07-relations.md §§1, 4 and 6, spec/alg2/11-program-bytes.md §3, spec/alg2/21 §3 and
// spec/alg2/05-typed-bytes.md. Instructions 26–29 of One are translated by hand from the
// program text of handoff.md §2, with relation parameters in place of earlier results. Row
// orders follow the value order of spec/alg2/01-values.md §1 and are derived by hand next to each
// assertion. Octet counts are rederived from the encoding rules of chapter 05 beside each digest.
// Node counts follow the counting rules of docs/alg2/3-1-typed-keys.md and the formula of the
// brief, never read back from the witness.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test, type TestContext } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import { Unimplemented } from "../src/restricted.ts";
import {
  CheckedSummary,
  checkExpression,
  checkOperation,
  checkSummary,
  checkValues,
  compareValues,
  encodeValue,
  ExpressionWork,
  inspectValue,
  makeValue,
  MAX_CHECK_VISITS,
  MAX_NODES,
  MAX_OPERATION_COMPONENTS,
  MAX_OPERATION_STEPS,
  runExpression,
  runOperation,
  runSummary,
  runValues,
  SummaryRun,
  summaryType,
  Value,
  ValueWork,
  type Binding,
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
const key: Ty = { kind: "key" };
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const tuple = (...items: Ty[]): Ty => ({ kind: "tuple", items });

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
const not = (e: unknown): X => ["not", e];
const ifThen = (c: unknown, a: unknown, b: unknown): X => ["if", c, a, b];
const someOf = (e: unknown): X => ["some", e];
const COUNT = ["count"];
const counts = (...names: string[]) => names.map((n) => [n, COUNT]);
const summarize = (k: string, a: string, e: unknown, reducers: unknown): X => ["summarize", [k], [a], e, reducers];
/** and(E,E) n times with shared inputs, starting from e. */
function doubled(e: unknown, n: number): unknown {
  let out = e;
  for (let i = 0; i < n; i += 1) out = bin("and", out, out);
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
function opRun(item: unknown, params: readonly ParameterDeclaration[], bindings: readonly Binding[]): OperationRun {
  const c = checkOperation(item, params);
  assert.ok(c.ok, "expected the operation to check");
  const r = runOperation(c.operation, bindings);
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
/** The links, checked against every individual lookup and the result rows. */
function links(r: SummaryRun): Links {
  const l = r.links();
  assert.equal(l.kind, "summarize");
  assert.deepEqual(l.reducers, r.reducers());
  assert.deepEqual(l.reducers, r.operation.reducers());
  assert.equal(l.requests.length, r.resultSize);
  assert.equal(l.groups.length, r.resultSize);
  assert.equal(r.resultSize, r.domainSize, "one row per request");
  l.requests.forEach((k, j) => {
    assert.equal(r.request(j), k);
    assert.deepEqual(r.group(j), l.groups[j]);
    // The result row carries its request's key, and every group member has that key.
    same(r.key(j), keyOf(r.domainRow(k)));
    for (const i of l.groups[j]!) same(r.inputKey(i), r.key(j));
  });
  // Every request appears once: the requests are a permutation of the K positions.
  assert.deepEqual([...l.requests].sort((a, b) => a - b), Array.from({ length: r.domainSize }, (_, i) => i));
  // Groups ascend and are disjoint.
  const seen = new Set<number>();
  for (const g of l.groups) {
    for (let s = 1; s < g.length; s += 1) assert.ok(g[s - 1]! < g[s]!);
    for (const i of g) {
      assert.ok(!seen.has(i));
      seen.add(i);
    }
  }
  return { requests: l.requests, groups: l.groups };
}
/** The key field of a K row, by inspection and reconstruction. */
function keyOf(v: Value): Value {
  const { type, value } = inspectValue(v);
  assert.ok(type.kind === "record" && type.fields.length === 1 && type.fields[0]![0] === "key");
  return make(type.fields[0]![1], (value as [string, unknown][])[0]![1]);
}

// ---------------------------------------------------------------------------------------------
// relations.md §17: count the acts in the handoff

// relations.md §15 and handoff.md §1: O is the Ref of O1, B the SHA-256 of E. spec/alg2/21 §3 and
// lab-authority.md §1 fix U and the roster. handoff.md §1: the mapping bodies a (d3…) and b (b6…).
const O_HEX = "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827";
const B_HEX = "e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49";
const K_HEX = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
const ROSTER_01 = "63b230fe3afca759d655f9119245e0001ced22a1a809be9317b02b24bdb9269a";
const A_HEX = "d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86";
const BB_HEX = "b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576";

const U_TY = record(["account", text], ["lab", entity], ["purpose", text], ["scope", entity]);
const R_TY = record(["edition", entity], ["members", set(key)], ["use", U_TY]);
const G_TY = record(["revision", ref], ["roster", R_TY]);
const U_IN = [["account", T("did:web:lab.example.com")], ["lab", En("4c")], ["purpose", T("report")], ["scope", En("75")]];
const ROSTER_IN = [["edition", En("01")], ["members", [Ky(K_HEX)]], ["use", U_IN]];
const O = make(ref, Rf(O_HEX));
const BUDGET = make(ref, Rf(B_HEX));
const G = make(G_TY, [["revision", Rf(ROSTER_01)], ["roster", ROSTER_IN]]);

const X_TY = record(["budget", ref], ["report", ref], ["use", U_TY]);
const X_IN = [["budget", Rf(B_HEX)], ["report", Rf(O_HEX)], ["use", U_IN]];
const DOMAIN_TY = record(["key", X_TY]);
const ACT_TY = record(["ref", ref]);
const COUNTS_TY = record(["key", X_TY], ["total", num]);
const NO_DOMAIN = make(set(DOMAIN_TY), []);
const acts = (...hs: string[]) => make(set(ACT_TY), hs.map((h) => [["ref", Rf(h)]]));

// One, instructions 26–29 (handoff.md §2), by hand. The grouping expression and the left key of
// instruction 29: record (1), two params (2), field of field of param g (3): six occurrences.
const QUESTION = rec(["budget", param("budget")], ["report", param("report")], ["use", field(field(param("g"), "roster"), "use")]);
const COUNTS = summarize("domain", "acts", QUESTION, counts("total"));
const VALUE_DECLS: ParameterDeclaration[] = [["budget", "value", ref], ["g", "value", G_TY], ["report", "value", ref]];
const DECLS: ParameterDeclaration[] = [["acts", "relation", set(ACT_TY)], ["domain", "relation", set(DOMAIN_TY)], ...VALUE_DECLS];
const VALUE_ARGS: Binding[] = [["report", O], ["budget", BUDGET], ["g", G]];
// Use the output of instruction 26 directly as the domain of 27.
const domainPlan = checkValues(["values", DOMAIN_TY, [rec(["key", QUESTION])]], VALUE_DECLS);
assert.ok(domainPlan.ok);
const domainRun = runValues(domainPlan.values, VALUE_ARGS);
assert.ok(domainRun.ok);
const DOMAIN = domainRun.run.result;
const args = (domain: Value, a: Value): Binding[] => [["domain", domain], ["acts", a], ...VALUE_ARGS];
// Instruction 28 keeps a summary whose total is at least the threshold: 1 in One, 2 in Two.
const enough = (threshold: number) => ["where", ["counts"], bin("ge", field(row, "total"), lit(make(num, N(threshold))))];
// Instruction 29 keeps each act whose question is a key of the kept summaries.
const KEPT = ["match", ["acts"], ["enough"], QUESTION, field(row, "key"), "present"];

const DIGEST = {
  handoff2: "893fa06d5ad5b47544af7bfa26a96ce3d55d22185b6957d3dc898c4d56f3be5d",
  handoff1: "8e5d693912cd39e51f7c9a3d233fc4a53dcda5b15b4e7a54828eac16f5489ac4",
  handoff0: "bea8cf441c2e5bb00e332a6fd9198aa66dbb7223ca5835c2119d61e941646d5d",
  noRequest: "36ed627afec12e2969aaa7e351a0c30ee274b70d255cd2b584b37ef706a9ff48",
  count: "a0c23b3d49531baf2516c6c54f6613bb8be8324792f0f0057b34ab3cf562f80f",
  countW: "46d5e71c69380a7497f678146bba366a8da3e3fb8fbe79a11348f9580f91ad3e",
  total: "aaf4bab514850e166b1f2ab56b74e4f63bc88e0a49cfe6e125233aff93e59011",
  totalEmpty: "f13d090bf62af4046eeaf4a90e872f7b257ba2c0144f4d9391149558179b836a",
  noReducers: "212971b0064585b124fa17a096264c58bb77da8a9105960efc3c59e552646aa0",
  projected: "64bb52700d17625e81ce73a363657f811f15615a3a4b0caab9c3af3a53ec620f",
};

// The domain type takes 73 octets (5 for Set and record headers, 5 for the key field prefix,
// 63 for X). The total field adds 8 octets, keeping the field array header at one octet.
// Payload 81, row 82, X 83 [Ref 34] [Ref 34] [U 36] = 105, count 82 0n 01 = 3:
// 1 + 1 + 105 + 3 = 110. 29 + 81 + 110 = 220 for any count up to 23. No request: 29 + 81 + 1 = 111.
// Nodes: X is 8 type nodes (record, two Refs, U of 5), so K's type is 10 and the result's 11. K's
// payload is 1 + (1 + 8) = 10. One request and r = 1: 11 + 10 + 1 = 22, the K value's combined
// size 20 plus (1 + 1) × 1.

describe("relations.md §17: count the acts in the handoff", () => {
  const rows = [
    { name: "a, b, a", delivered: [A_HEX, BB_HEX, A_HEX], order: [BB_HEX, A_HEX], total: 2, digest: DIGEST.handoff2, at1: [BB_HEX, A_HEX], at2: [BB_HEX, A_HEX] },
    { name: "a", delivered: [A_HEX], order: [A_HEX], total: 1, digest: DIGEST.handoff1, at1: [A_HEX], at2: [] },
    { name: "b", delivered: [BB_HEX], order: [BB_HEX], total: 1, digest: DIGEST.handoff1, at1: [BB_HEX], at2: [] },
    { name: "none", delivered: [], order: [], total: 0, digest: DIGEST.handoff0, at1: [], at2: [] },
  ];

  test("the plan: six occurrences, key and total in that order, one reducer named total", (t) => {
    expectDigest(DOMAIN, 209, "71937530375af65f0c9136bf6fe77b124da06f992182cc8ff84d32261bde090f");
    const cm = new ExpressionWork();
    const s = checked(COUNTS, DECLS, cm);
    assert.equal(cm.checked, 6);
    assert.equal(cm.executed, 0);
    assert.equal(s.kind, "summarize");
    assert.equal(s.domain, "domain");
    assert.equal(s.operand, "acts");
    assert.deepEqual(s.reducers(), ["total"]);
    assert.deepEqual(summaryType(s), set(COUNTS_TY));
    assert.equal(nodesOf(summaryType(s)), 11);
    report(t, "check counts", cm);
  });

  for (const v of rows) {
    test(`delivered ${v.name}: (x,${v.total}), group of ${v.order.length}, kept at 1 and 2`, (t) => {
      const s = checked(COUNTS, DECLS);
      const a = acts(...v.delivered);
      const m = new ExpressionWork();
      const r = ran(s, args(DOMAIN, a), m);
      assert.equal(m.executed, 6 * v.order.length, "six occurrences per distinct act");
      assert.equal(m.checked, 0);
      assert.equal(m.summaries, 1);
      assert.equal(r.domainSize, 1);
      assert.equal(r.inputSize, v.order.length);
      // Ref b (b6…) sorts before a (d3…).
      v.order.forEach((h, i) => same(r.inputRow(i), make(ACT_TY, [["ref", Rf(h)]])));
      same(r.resultRow(0), make(COUNTS_TY, [["key", X_IN], ["total", N(v.total)]]));
      same(r.result, make(set(COUNTS_TY), [[["key", X_IN], ["total", N(v.total)]]]));
      assert.deepEqual(links(r), { requests: [0], groups: [v.order.map((_, i) => i)] });
      assert.equal(r.resultNodes, 22);
      expectDigest(r.result, 220, v.digest, v.name);
      assert.equal(r.domain, DOMAIN);
      assert.equal(r.input, a);
      // Instructions 28 and 29 under each threshold.
      for (const [threshold, kept] of [[1, v.at1], [2, v.at2]] as const) {
        const where = opRun(enough(threshold), [["counts", "relation", set(COUNTS_TY)]], [["counts", r.result]]);
        assert.equal(where.resultSize, v.total >= threshold ? 1 : 0);
        const match = opRun(KEPT, [["acts", "relation", set(ACT_TY)], ["enough", "relation", set(COUNTS_TY)], ...VALUE_DECLS], [
          ["acts", a],
          ["enough", where.result],
          ...VALUE_ARGS,
        ]);
        same(match.result, acts(...kept), `kept at ${threshold}`);
        // Each kept act traces to a position of the same A, and through it to the counted group.
        const l = match.links();
        assert.ok(l.kind === "match");
        // Every act asks the same question, so a passing threshold keeps the whole group.
        assert.deepEqual(l.kept, kept.length === 0 ? [] : r.group(0));
      }
      report(t, `counts ${v.name}`, m, r);
    });
  }

  test("a-only and b-only: one summary and one position list; the links name the act", () => {
    const s = checked(COUNTS, DECLS);
    const ra = ran(s, args(DOMAIN, acts(A_HEX)));
    const rb = ran(s, args(DOMAIN, acts(BB_HEX)));
    same(ra.result, rb.result);
    assert.deepEqual(ra.links(), rb.links());
    same(ra.inputRow(ra.group(0)[0]!), make(ACT_TY, [["ref", Rf(A_HEX)]]));
    same(rb.inputRow(rb.group(0)[0]!), make(ACT_TY, [["ref", Rf(BB_HEX)]]));
  });

  test("a zero count is a request with an empty group; no request is no row", (t) => {
    const s = checked(COUNTS, DECLS);
    const m = new ExpressionWork();
    const zero = ran(s, args(DOMAIN, acts()), m);
    assert.deepEqual(links(zero), { requests: [0], groups: [[]] });
    assert.deepEqual(zero.group(0), []);
    assert.deepEqual(zero.storage(), { requests: 1, references: 0, groups: 0, positions: 0 });
    // No request: E still runs on each act, and the groups exist, but no row is emitted.
    const unasked = ran(s, args(NO_DOMAIN, acts(A_HEX, BB_HEX)), m);
    assert.equal(m.executed, 12);
    assert.equal(unasked.resultSize, 0);
    assert.deepEqual(links(unasked), { requests: [], groups: [] });
    assert.deepEqual(unasked.storage(), { requests: 0, references: 0, groups: 1, positions: 2 });
    same(unasked.inputKey(0), make(X_TY, X_IN));
    assert.throws(() => unasked.group(0), RangeError);
    // 29 + 81 + 1: the result type survives with no row.
    expectDigest(unasked.result, 111, DIGEST.noRequest, "no request");
    for (const threshold of [1, 2]) {
      const where = opRun(enough(threshold), [["counts", "relation", set(COUNTS_TY)]], [["counts", unasked.result]]);
      const match = opRun(KEPT, [["acts", "relation", set(ACT_TY)], ["enough", "relation", set(COUNTS_TY)], ...VALUE_DECLS], [
        ["acts", unasked.input], ["enough", where.result], ...VALUE_ARGS,
      ]);
      assert.equal(where.resultSize, 0);
      same(match.result, acts());
      const l = match.links();
      assert.ok(l.kind === "match");
      assert.deepEqual(l.groups, [null, null]);
    }
    // Neither relation can be omitted.
    invalidBinding(s, [["acts", acts()], ...VALUE_ARGS], "no domain");
    invalidBinding(s, [["domain", DOMAIN], ...VALUE_ARGS], "no acts");
    invalidBinding(s, [["domain", DOMAIN], ["acts", acts()], ["report", O], ["budget", BUDGET]], "no g");
    report(t, "zero and no request", m);
  });

  test("reversed and repeated delivery give the same summary and the same links", () => {
    const s = checked(COUNTS, DECLS);
    const base = ran(s, args(DOMAIN, acts(A_HEX, BB_HEX)));
    for (const delivered of [[BB_HEX, A_HEX], [A_HEX, A_HEX, BB_HEX, BB_HEX], [BB_HEX, A_HEX, BB_HEX]]) {
      const r = ran(s, args(DOMAIN, acts(...delivered)));
      same(r.result, base.result);
      assert.deepEqual(r.links(), base.links());
    }
  });

  test("one plan reused with changed arguments; old runs and inspected copies stay put", () => {
    const s = checked(COUNTS, DECLS);
    const first = ran(s, args(DOMAIN, acts(A_HEX, BB_HEX)));
    const second = ran(s, args(DOMAIN, acts(A_HEX)));
    // A changed budget changes every act's question, so the request matches nothing.
    const third = ran(s, [["domain", DOMAIN], ["acts", acts(A_HEX, BB_HEX)], ["report", O], ["budget", O], ["g", G]]);
    assert.deepEqual(third.links().groups, [[]]);
    same(third.resultRow(0), make(COUNTS_TY, [["key", X_IN], ["total", N(0)]]));
    same(third.inputKey(0), make(X_TY, [["budget", Rf(O_HEX)], ["report", Rf(O_HEX)], ["use", U_IN]]));
    // The first run still holds its own inputs, result and links.
    expectDigest(first.result, 220, DIGEST.handoff2);
    expectDigest(second.result, 220, DIGEST.handoff1);
    assert.deepEqual(first.links().groups, [[0, 1]]);
    // Inspected copies are fresh.
    const l = first.links();
    l.requests[0] = 9;
    l.groups[0]!.push(7);
    l.reducers[0] = "changed";
    const g = first.group(0);
    g.push(5);
    const names = s.reducers();
    names.push("extra");
    first.reducers().push("extra");
    assert.deepEqual(first.links(), { kind: "summarize", reducers: ["total"], requests: [0], groups: [[0, 1]] });
    assert.deepEqual(s.reducers(), ["total"]);
    assert.deepEqual(first.bindings().map(([n]) => n), ["acts", "budget", "domain", "g", "report"]);
    assert.equal(first.bindings()[3]![1], G);
    // The result feeds a later run unchanged, and the old run checks again.
    const where = opRun(enough(2), [["counts", "relation", set(COUNTS_TY)]], [["counts", first.result]]);
    assert.equal(where.resultSize, 1);
    expectDigest(first.result, 220, DIGEST.handoff2);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §17: when a field name changes result order (the rows of §5)

const ITEM_TY = record(["amount", num], ["item", text], ["rank", num], ["tag", text]);
const itemRow = (item: string, tag: string, rank: number, amount: Target) => [["item", T(item)], ["tag", T(tag)], ["rank", N(rank)], ["amount", amount]];
// The row tagged b is delivered twice.
const ITEMS = make(set(ITEM_TY), [
  itemRow("x", "a", 3, N(1, 2)),
  itemRow("x", "b", 3, N(-1)),
  itemRow("x", "c", 1, N(1, 2)),
  itemRow("y", "d", 0, N(0)),
  itemRow("w", "e", 9, N(5)),
  itemRow("x", "b", 3, N(-1)),
]);
// Whole-row order compares amount, then item, rank and tag: b (−1), d (0), c (1/2, x, 1),
// a (1/2, x, 3), e (5). Positions 0–4. Group x is [0,2,3], y is [1], w is [4].
const TAGS = ["b", "d", "c", "a", "e"];
const KEY_TEXT = record(["key", text]);
const keysOf = (...ks: string[]) => make(set(KEY_TEXT), ks.map((k) => [["key", T(k)]]));
const XYZ = keysOf("x", "y", "z");
const ITEM_DECLS: ParameterDeclaration[] = [["A", "relation", set(ITEM_TY)], ["K", "relation", set(KEY_TEXT)]];
const BY_ITEM = field(row, "item");

// Octets: type 82 0d 82 0e 8n, then each pair. 82 65 "count" 01 and 82 65 "total" 01 are 8,
// 82 63 "key" 02 is 6 and 82 60 01 is 3. Rows 8n [82 0n 01] [61 xx]: 1 + 3 + 2 per count field.
// "count": type 5 + 8 + 6 = 19, payload 1 + 3 × 6 = 19: 29 + 19 + 19 = 67. "total" alike: 67.
// "total", "": type 22, payload 1 + 3 × 9 = 28: 79. No reducers: type 11, payload 1 + 3 × 3 = 10: 50.
// w also requested: payload 1 + 4 × 6 = 25: 29 + 19 + 25 = 73.
describe("relations.md §17: when a field name changes result order", () => {
  const variants = [
    {
      names: ["count"],
      fields: ["count", "key"],
      rows: [[0, "z"], [1, "y"], [3, "x"]],
      requests: [2, 1, 0],
      groups: [[], [1], [0, 2, 3]],
      octets: 67,
      digest: DIGEST.count,
    },
    {
      names: ["total"],
      fields: ["key", "total"],
      rows: [[3, "x"], [1, "y"], [0, "z"]],
      requests: [0, 1, 2],
      groups: [[0, 2, 3], [1], []],
      octets: 67,
      digest: DIGEST.total,
    },
    {
      names: ["total", ""],
      fields: ["", "key", "total"],
      rows: [[0, "z"], [1, "y"], [3, "x"]],
      requests: [2, 1, 0],
      groups: [[], [1], [0, 2, 3]],
      octets: 79,
      digest: DIGEST.totalEmpty,
    },
    {
      names: [],
      fields: ["key"],
      rows: [[null, "x"], [null, "y"], [null, "z"]],
      requests: [0, 1, 2],
      groups: [[0, 2, 3], [1], []],
      octets: 50,
      digest: DIGEST.noReducers,
    },
  ] as const;

  for (const v of variants) {
    test(`names ${json(v.names)}: fields ${json(v.fields)}, requests ${json(v.requests)}`, (t) => {
      const cm = new ExpressionWork();
      const s = checked(summarize("K", "A", BY_ITEM, counts(...v.names)), ITEM_DECLS, cm);
      assert.equal(cm.checked, 2);
      assert.deepEqual(s.reducers(), [...v.names]);
      const rowTy = record(...v.fields.map((f): [string, Ty] => [f, f === "key" ? text : num]));
      assert.deepEqual(summaryType(s), set(rowTy));
      const m = new ExpressionWork();
      const r = ran(s, [["K", XYZ], ["A", ITEMS]], m);
      assert.equal(m.executed, 2 * 5, "E runs once per distinct row, even with no reducers");
      TAGS.forEach((tag, i) => same(field0(r.inputRow(i), "tag"), make(text, T(tag))));
      const expected = v.rows.map(([n, k]) => v.fields.map((f) => [f, f === "key" ? T(k) : N(n!)]));
      expected.forEach((e, j) => same(r.resultRow(j), make(rowTy, e), `row ${j}`));
      same(r.result, make(set(rowTy), expected));
      assert.deepEqual(links(r), { requests: [...v.requests], groups: v.groups.map((g) => [...g]) });
      // 3 + r type nodes, the Set node and three rows of 2 + r.
      const r0 = v.names.length;
      assert.equal(r.resultNodes, 3 + r0 + 1 + 3 * (2 + r0));
      expectDigest(r.result, v.octets, v.digest, json(v.names));
      report(t, `names ${json(v.names)}`, m, r);
    });
  }

  test("w requested too: (0,z), (1,w), (1,y), (3,x); the tie at one falls to the key", (t) => {
    const s = checked(summarize("K", "A", BY_ITEM, counts("count")), ITEM_DECLS);
    const m = new ExpressionWork();
    const r = ran(s, [["K", keysOf("w", "x", "y", "z")], ["A", ITEMS]], m);
    const rowTy = record(["count", num], ["key", text]);
    const expected = [[0, "z"], [1, "w"], [1, "y"], [3, "x"]].map(([n, k]) => [["count", N(n as number)], ["key", T(k as string)]]);
    expected.forEach((e, j) => same(r.resultRow(j), make(rowTy, e)));
    assert.deepEqual(links(r), { requests: [3, 0, 2, 1], groups: [[], [4], [1], [0, 2, 3]] });
    // Reading the positions from K to the result instead gives 1, 3, 2, 0: the wrong acts.
    const inverse = [0, 1, 2, 3].map((k) => r.links().requests.indexOf(k));
    assert.deepEqual(inverse, [1, 3, 2, 0]);
    assert.notDeepEqual(inverse, r.links().requests);
    expectDigest(r.result, 73, DIGEST.countW);
    report(t, "w requested", m, r);
  });

  test("projected to (item, amount) first: x counts 2, and both links recover [0,2,3]", () => {
    const P_TY = record(["amount", num], ["item", text]);
    const proj = opRun(["project", ["A"], rec(["amount", field(row, "amount")], ["item", field(row, "item")])], [["A", "relation", set(ITEM_TY)]], [["A", ITEMS]]);
    const pl = proj.links();
    assert.ok(pl.kind === "project");
    // (−1,x), (0,y), (1/2,x), (5,w).
    assert.deepEqual(pl.contributors, [[0], [1], [2, 3], [4]]);
    const s = checked(summarize("K", "P", BY_ITEM, counts("count")), [["K", "relation", set(KEY_TEXT)], ["P", "relation", set(P_TY)]]);
    const r = ran(s, [["K", XYZ], ["P", proj.result]]);
    assert.deepEqual(links(r), { requests: [2, 1, 0], groups: [[], [1], [0, 2]] });
    same(r.resultRow(2), make(record(["count", num], ["key", text]), [["count", N(2)], ["key", T("x")]]));
    assert.deepEqual(r.group(2).flatMap((p) => pl.contributors[p]!), [0, 2, 3]);
    assert.deepEqual(r.group(1).flatMap((p) => pl.contributors[p]!), [1]);
    expectDigest(r.result, 67, DIGEST.projected);
  });
});

/** A field of a record Value by inspection. */
function field0(v: Value, name: string): Value {
  const { type, value } = inspectValue(v);
  assert.ok(type.kind === "record");
  const i = type.fields.findIndex(([n]) => n === name);
  return make(type.fields[i]![1], (value as [string, unknown][])[i]![1]);
}

// ---------------------------------------------------------------------------------------------
// Brief, evidence 2: §5 and §8 in scope

describe("ties, tuples, self summaries, empty input and nested keys (brief, evidence 2)", () => {
  test("tied counts are ordered by key; a tuple A groups by position", () => {
    const TUP = tuple(text, num);
    const s = checked(summarize("K", "A", field(row, 0), counts("n")), [["A", "relation", set(TUP)], ["K", "relation", set(KEY_TEXT)]]);
    // Rows ("p",1), ("p",2), ("q",1), ("r",1) in tuple order. "key" precedes "n": K order.
    const A = make(set(TUP), [[T("q"), N(1)], [T("p"), N(2)], [T("r"), N(1)], [T("p"), N(1)]]);
    const r = ran(s, [["K", keysOf("q", "r", "p")], ["A", A]]);
    // K sorts to p, q, r. Counts 2, 1, 1.
    assert.deepEqual(links(r), { requests: [0, 1, 2], groups: [[0, 1], [2], [3]] });
    const named = checked(summarize("K", "A", field(row, 0), counts("c")), [["A", "relation", set(TUP)], ["K", "relation", set(KEY_TEXT)]]);
    const t = ran(named, [["K", keysOf("q", "r", "p")], ["A", A]]);
    // "c" precedes "key": (1,q), (1,r), (2,p). The tie at one falls to the key.
    assert.deepEqual(links(t), { requests: [1, 2, 0], groups: [[2], [3], [0, 1]] });
  });

  test("a self summary: K also serves as A and each key counts itself", (t) => {
    const s = checked(summarize("K", "K", field(row, "key"), counts("n")), [["K", "relation", set(KEY_TEXT)]]);
    const m = new ExpressionWork();
    const r = ran(s, [["K", XYZ]], m);
    assert.equal(r.domain, r.input);
    assert.deepEqual(links(r), { requests: [0, 1, 2], groups: [[0], [1], [2]] });
    same(r.resultRow(1), make(record(["key", text], ["n", num]), [["key", T("y")], ["n", N(1)]]));
    report(t, "self", m, r);
  });

  test("empty A with several requests: every count is zero and every group empty", () => {
    const s = checked(summarize("K", "A", BY_ITEM, counts("n")), ITEM_DECLS);
    const m = new ExpressionWork();
    const r = ran(s, [["K", XYZ], ["A", make(set(ITEM_TY), [])]], m);
    assert.equal(m.executed, 0);
    assert.deepEqual(links(r), { requests: [0, 1, 2], groups: [[], [], []] });
    for (let j = 0; j < 3; j += 1) same(field0(r.resultRow(j), "n"), make(num, N(0)));
  });

  test("a nested key differing only in its last component forms two groups", () => {
    const NK = record(["p", text], ["q", record(["c", num], ["d", num])]);
    const ROW = record(["id", time], ["k", NK]);
    const nk = (d: number) => [["p", T("s")], ["q", [["c", N(1)], ["d", N(d)]]]];
    const s = checked(summarize("K", "A", field(row, "k"), counts("n")), [["A", "relation", set(ROW)], ["K", "relation", set(record(["key", NK]))]]);
    const A = make(set(ROW), [[["id", Tm(0)], ["k", nk(2)]], [["id", Tm(1)], ["k", nk(1)]], [["id", Tm(2)], ["k", nk(2)]]]);
    const K = make(set(record(["key", NK])), [[["key", nk(1)]], [["key", nk(2)]], [["key", nk(3)]]]);
    const r = ran(s, [["K", K], ["A", A]]);
    assert.deepEqual(links(r), { requests: [0, 1, 2], groups: [[1], [0, 2], []] });
  });

  test("names ordered differently by UTF-16 and UTF-8 follow UTF-8 in the fields, declaration order elsewhere", () => {
    const high = "\u{1F600}"; // UTF-8 f0 9f 98 80; UTF-16 d83d de00
    const bmp = "￿"; // UTF-8 ef bf bf; UTF-16 ffff
    assert.deepEqual([bmp, high].sort(), [high, bmp], "UTF-16 code units put the astral name first");
    const cm = new ExpressionWork();
    const s = checked(summarize("K", "A", BY_ITEM, counts(high, "a", bmp)), ITEM_DECLS, cm);
    assert.deepEqual(s.reducers(), [high, "a", bmp]);
    // Unsigned UTF-8: "a" < "key" < U+FFFF < U+1F600.
    assert.deepEqual(summaryType(s), set(record(["a", num], ["key", text], [bmp, num], [high, num])));
    assert.ok(cm.lookups > 0 && cm.values.octets > 0, "names are compared with charged Text comparisons");
    const r = ran(s, [["K", XYZ], ["A", ITEMS]]);
    // "a" leads: (0,z), (1,y), (3,x).
    assert.deepEqual(links(r).requests, [2, 1, 0]);
    assert.deepEqual(r.reducers(), [high, "a", bmp]);
    const shown = inspectValue(r.resultRow(2));
    assert.deepEqual((shown.value as [string, unknown][]).map(([n]) => n), ["a", "key", bmp, high]);
  });
});

describe("static refusals (brief, evidence 2; relations.md §8)", () => {
  const item = (e: unknown = BY_ITEM, reducers: unknown = counts("n")) => summarize("K", "A", e, reducers);

  test("the domain must be named records of exactly the field key", () => {
    for (const [name, k] of [
      ["positional", tuple(text)],
      ["missing key", record(["k", text])],
      ["extra field", record(["key", text], ["more", text])],
      ["empty record", record()],
    ] as const) {
      invalidProgram(item(), [["A", "relation", set(ITEM_TY)], ["K", "relation", set(k as Ty)]], name);
    }
  });

  test("a value operand, an E using a field only in K, mismatched key types, a bad dead arm", () => {
    invalidProgram(item(), [["A", "relation", set(ITEM_TY)], ["K", "value", set(KEY_TEXT)]], "K as a value");
    invalidProgram(item(), [["A", "value", set(ITEM_TY)], ["K", "relation", set(KEY_TEXT)]], "A as a value");
    invalidProgram(item(field(row, "key")), ITEM_DECLS, "key exists only in K");
    // Both sets can be empty: the types alone decide.
    invalidProgram(item(field(row, "rank")), ITEM_DECLS, "Number key for a Text domain");
    invalidProgram(item(lit(make(set(num), []))), [
      ["A", "relation", set(ITEM_TY)], ["K", "relation", set(record(["key", set(text)]))],
    ], "an empty Set(Number) cannot group under Set(Text)");
    invalidProgram(item(ifThen(lit(TRUE), BY_ITEM, field(row, "missing"))), ITEM_DECLS, "a dead arm reads no field");
    invalidProgram(item(ifThen(lit(TRUE), BY_ITEM, field(row, "rank"))), ITEM_DECLS, "unlike arm types");
    invalidProgram(item(param("p")), ITEM_DECLS, "an undeclared parameter");
    invalidProgram(["summarize", ["K"], ["A"], BY_ITEM], ITEM_DECLS, "four items");
    invalidProgram(["summarize", ["K"], ["A"], BY_ITEM, [], []], ITEM_DECLS, "six items");
    invalidProgram(["summarize", ["missing"], ["A"], BY_ITEM, []], ITEM_DECLS, "an undeclared relation");
    invalidProgram("summarize", ITEM_DECLS, "not an item");
  });

  test("each supplied reducer slot is read once and retained independently", () => {
    function once(a: unknown[]) {
      const seen = new Set<PropertyKey>();
      return new Proxy(a, { get(t, k) {
        assert.ok(!seen.has(k), String(k));
        seen.add(k);
        return Reflect.get(t, k);
      } });
    }
    const nameAndReducer = ["count", once(["count"])];
    const s = checked(once(item(BY_ITEM, once([once(nameAndReducer)]))), ITEM_DECLS);
    nameAndReducer[0] = "total";
    assert.deepEqual(s.reducers(), ["count"]);
    assert.deepEqual(ran(s, [["K", XYZ], ["A", ITEMS]]).links().requests, [2, 1, 0]);
  });

  test("malformed reducer entries, repeated names and \"key\"", () => {
    for (const [name, reducers] of [
      ["not a sequence", "count"],
      ["entry not a pair", ["total"]],
      ["entry of one", [["total"]]],
      ["entry of three", [["total", COUNT, 1]]],
      ["name not Text", [[1, COUNT]]],
      ["name with a lone surrogate", [["\uD800", COUNT]]],
      ["reducer not a sequence", [["total", "count"]]],
      ["empty reducer", [["total", []]]],
      ["count with an operand", [["total", ["count", BY_ITEM]]]],
      ["unknown tag", [["total", ["max", BY_ITEM]]]],
      ["case matters", [["total", ["Count"]]]],
      ["repeated name", counts("n", "m", "n")],
      ["repeated empty name", counts("", "")],
      ["two fields called key", counts("key")],
      ["key after others", counts("a", "z", "key")],
    ] as const) {
      invalidProgram(item(BY_ITEM, reducers), ITEM_DECLS, name);
    }
  });

  test("earlier-instruction operands and other tags are Unimplemented; the former deferred forms check", () => {
    // Slice 3.50 implements list and first (docs/alg2/3-50-ordered-choices.md): both check.
    for (const [tag, reducer] of [["list", ["list", BY_ITEM, []]], ["first", ["first", []]]] as const) {
      assert.ok(checkSummary(item(BY_ITEM, [["n", reducer]]), ITEM_DECLS).ok, tag);
    }
    // Slice 3.14 implements sum and mean (docs/alg2/3-14-means.md): a Text operand is a type fault.
    for (const tag of ["sum", "mean"]) invalidProgram(item(BY_ITEM, [["n", [tag, BY_ITEM]]]), ITEM_DECLS, tag);
    // Slice 3.15 implements collect (docs/alg2/3-15-collect.md): a Text operand checks.
    assert.ok(checkSummary(item(BY_ITEM, [["n", ["collect", BY_ITEM]]]), ITEM_DECLS).ok);
    // A repeated name after a list is a fault, found after every entry is read.
    invalidProgram(item(BY_ITEM, [["n", ["list", BY_ITEM, []]], ["m", COUNT], ["m", COUNT]]), ITEM_DECLS);
    assert.throws(() => checkSummary(["summarize", ["domain", "rows"], ["A"], BY_ITEM, []], ITEM_DECLS), Unimplemented);
    assert.throws(() => checkSummary(["summarize", ["K"], ["acts", "rows"], BY_ITEM, []], ITEM_DECLS), Unimplemented);
    // Slice 3.13 implements add (docs/alg2/3-13-sensors.md): a Number key for a Text domain is now
    // a type fault. Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix
    // checks now, and its Bool is no key for a Text domain. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): occurrence of two
    // Texts is a type fault. Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes
    // selection that kept the stop checks: its Text media is a key for the Text domain, and its
    // List(Number) octets is not.
    invalidProgram(item(["add", field(row, "rank"), field(row, "rank")]), ITEM_DECLS, "Number sum key for a Text domain");
    invalidProgram(item(["prefix", BY_ITEM, BY_ITEM]), ITEM_DECLS, "Bool prefix key for a Text domain");
    invalidProgram(item(["occurrence", BY_ITEM, BY_ITEM]), ITEM_DECLS, "occurrence of Texts");
    const MEDIA = ["field", ["literal", make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array() })], "media"];
    assert.ok(checkSummary(item(MEDIA), ITEM_DECLS).ok);
    invalidProgram(item([MEDIA[0], MEDIA[1], "octets"]), ITEM_DECLS, "List(Number) key for a Text domain");
    for (const tag of ["where", "project", "expand", "values", "union", "walk", "read", "call"]) {
      assert.throws(() => checkSummary([tag, ["A"], BY_ITEM], ITEM_DECLS), Unimplemented, tag);
    }
    assert.throws(() => checkOperation(item(), ITEM_DECLS), Unimplemented);
    assert.throws(() => checkValues(item(), ITEM_DECLS), Unimplemented);
  });

  test("misuse: forged handles and meters are TypeErrors, not refusals", () => {
    const s = checked(item(), ITEM_DECLS);
    const forged = Object.create(CheckedSummary.prototype) as CheckedSummary;
    assert.throws(() => runSummary(forged, []), TypeError);
    assert.throws(() => summaryType(forged), TypeError);
    assert.throws(() => checkSummary(item(), ITEM_DECLS, {} as ExpressionWork), TypeError);
    assert.throws(() => runSummary(s, [["K", XYZ], ["A", ITEMS]], {} as ExpressionWork), TypeError);
    assert.throws(() => runSummary(s, [["K", Object.create(Value.prototype) as Value], ["A", ITEMS]]), TypeError);
    const r = ran(s, [["K", XYZ], ["A", ITEMS]]);
    assert.throws(() => r.group(3), RangeError);
    assert.throws(() => r.request(-1), RangeError);
    assert.throws(() => r.inputRow(5), RangeError);
    assert.throws(() => r.domainRow(1.5), RangeError);
  });

  test("unused and missing bindings refuse, even with zero reducers", () => {
    const decls: ParameterDeclaration[] = [...ITEM_DECLS, ["unused", "value", num]];
    for (const names of [["n"], []]) {
      const s = checked(item(BY_ITEM, counts(...names)), decls);
      const m = new ExpressionWork();
      invalidBinding(s, [["K", XYZ], ["A", ITEMS]], "missing unused value", m);
      invalidBinding(s, [["K", XYZ], ["A", ITEMS], ["unused", make(text, T("1"))]], "mistyped unused value", m);
      invalidBinding(s, [["K", XYZ], ["unused", make(num, N(1))]], "missing A", m);
      invalidBinding(s, [["K", make(set(record(["key", num])), [])], ["A", ITEMS], ["unused", make(num, N(1))]], "mistyped K", m);
      invalidBinding(s, [["K", XYZ], ["A", ITEMS], ["unused", make(num, N(1))], ["extra", make(num, N(1))]], "extra", m);
      assert.equal(m.executed, 0);
      assert.ok(ran(s, [["K", XYZ], ["A", ITEMS], ["unused", make(num, N(1))]]).resultSize === 3);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 3: sizes at the limit, widths and reuse

const KEY_BOOL = record(["key", bool]);
const SELF_DECLS: ParameterDeclaration[] = [["K", "relation", set(KEY_BOOL)]];
const named = (r: number) => Array.from({ length: r }, (_, i) => [`n${i}`, COUNT]);

describe("sizes at the limit (brief, evidence 3)", () => {
  test("r = 32,765 on one Boolean key: 6 + 2r = 65,536 nodes fit exactly", (t) => {
    const r = 32_765;
    const s = checked(summarize("K", "K", field(row, "key"), named(r)), SELF_DECLS);
    // Type: Set, record, Bool and r Numbers.
    assert.equal(nodesOf(summaryType(s)), 3 + r);
    const m = new ExpressionWork();
    const run = ran(s, [["K", make(set(KEY_BOOL), [[["key", B(true)]]])]], m);
    assert.equal(run.resultNodes, 6 + 2 * r);
    assert.equal(run.resultNodes, MAX_NODES);
    assert.deepEqual(run.group(0), [0]);
    const shown = inspectValue(run.resultRow(0)).value as [string, Target][];
    assert.equal(shown.length, r + 1);
    assert.deepEqual(shown[0], ["key", B(true)]);
    for (const [, n] of shown.slice(1)) assert.deepEqual(n, N(1));
    report(t, "r = 32,765", m);
  });

  test("r = 32,766 checks, then stops before E runs; a missing binding still wins", () => {
    const s = checked(summarize("K", "K", field(row, "key"), named(32_766)), SELF_DECLS);
    const m = new ExpressionWork();
    invalidBinding(s, [], "missing K", m);
    assert.throws(() => runSummary(s, [["K", make(set(KEY_BOOL), [[["key", B(true)]]])]], m), ExecutionLimit);
    assert.equal(m.executed, 0);
    assert.equal(m.summaries, 0);
    assert.equal(m.values.comparisons, 0);
  });

  test("a reducer length of 65,534 exceeds the type limit before any entry is read", () => {
    let read = 0;
    const reducers: unknown[] = new Array(65_534);
    Object.defineProperty(reducers, 0, { get() { read += 1; return ["n", COUNT]; }, enumerable: true });
    assert.throws(() => checkSummary(summarize("K", "K", field(row, "key"), reducers), SELF_DECLS), ExecutionLimit);
    assert.equal(read, 0);
    // 65,533 fits the type exactly, so the entries are read: the first is a pair, the second a hole.
    const fits: unknown[] = new Array(65_533);
    Object.defineProperty(fits, 0, { get() { read += 1; return ["n", COUNT]; }, enumerable: true });
    assert.deepEqual(checkSummary(summarize("K", "K", field(row, "key"), fits), SELF_DECLS), { ok: false, reason: "invalid-program" });
    assert.equal(read, 1);
  });

  test("counts of 255 and 256 have the widths of independently made Numbers", () => {
    const V = record(["v", num]);
    const s = checked(summarize("K", "A", bin("lt", field(row, "v"), lit(make(num, N(256)))), counts("count")), [
      ["A", "relation", set(V)],
      ["K", "relation", set(KEY_BOOL)],
    ]);
    const A = make(set(V), Array.from({ length: 511 }, (_, i) => [["v", N(i)]]));
    const r = ran(s, [["K", make(set(KEY_BOOL), [[["key", B(false)]], [["key", B(true)]]])], ["A", A]]);
    const OUT = record(["count", num], ["key", bool]);
    const expected = [[255, false], [256, true]] as const;
    expected.forEach(([n, k], j) => {
      const made = make(OUT, [["count", N(n)], ["key", B(k)]]);
      const remade = make(OUT, [["count", N(n)], ["key", B(k)]]);
      assert.deepEqual(encodeValue(r.resultRow(j)).bytes, encodeValue(made).bytes);
      const viaRun = new ValueWork();
      const viaMade = new ValueWork();
      same(r.resultRow(j), made, `${n}`);
      assert.deepEqual(compareValues(r.resultRow(j), made, viaRun), { ok: true, order: "equal" });
      assert.deepEqual(compareValues(remade, made, viaMade), { ok: true, order: "equal" });
      assert.equal(viaRun.widths, viaMade.widths, `width charges at ${n}`);
      // One octet of magnitude for 255, two for 256, times the denominator's one.
      assert.equal(viaRun.widths, 2 * (n === 255 ? 1 : 2));
    });
    assert.deepEqual(r.links().groups.map((g) => g.length), [255, 256]);
  });

  test("a reused result and a reused row cost what equal rebuilt values cost", () => {
    const s = checked(summarize("K", "A", BY_ITEM, counts("total", "")), ITEM_DECLS);
    const r = ran(s, [["K", XYZ], ["A", ITEMS]]);
    const OUT = record(["", num], ["key", text], ["total", num]);
    const rebuiltRow = make(OUT, [["", N(0)], ["key", T("z")], ["total", N(0)]]);
    const rebuiltSet = make(set(OUT), [[0, "z"], [1, "y"], [3, "x"]].map(([n, k]) => [["", N(n as number)], ["key", T(k as string)], ["total", N(n as number)]]));
    same(r.resultRow(0), rebuiltRow);
    same(r.result, rebuiltSet);
    // Both count fields count, though the run shares one Number between them.
    for (const [ty, reused, rebuilt, payload] of [
      [OUT, r.resultRow(0), rebuiltRow, 4],
      [set(OUT), r.result, rebuiltSet, 1 + 3 * 4],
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
    assert.equal(r.resultNodes, 5 + 1 + 3 * 4);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 4: 4,096 requests and rows

describe("4,096 requests and 4,096 rows (brief, evidence 4)", () => {
  const n = 4_096;
  const KEY_TIME = record(["key", time]);
  // a ascends with position and b descends, so the grouping keys arrive in reverse key order.
  const AB = record(["a", time], ["b", time]);
  const K = make(set(KEY_TIME), Array.from({ length: n }, (_, i) => [["key", Tm(i)]]));
  const A = make(set(AB), Array.from({ length: n }, (_, i) => [["a", Tm(i)], ["b", Tm(n - 1 - i)]]));
  const decls: ParameterDeclaration[] = [["A", "relation", set(AB)], ["K", "relation", set(KEY_TIME)]];
  // Result: Set, record, Time and one Number: 4, the Set node and n rows of 3. 4 + 1 + 3n = 12,293.

  test("distinct keys: 12,293 nodes, every original position, at most 262,144 comparisons", (t) => {
    const s = checked(summarize("K", "A", field(row, "b"), counts("count")), decls);
    const m = new ExpressionWork();
    const r = ran(s, [["K", K], ["A", A]], m);
    assert.equal(r.resultNodes, 12_293);
    assert.equal(m.executed, 2 * n);
    assert.ok(m.values.comparisons <= 262_144, `${m.values.comparisons} comparisons`);
    const l = r.links();
    // Every count is one, so the order is the key order, which is the K order.
    assert.deepEqual(l.requests, Array.from({ length: n }, (_, j) => j));
    l.groups.forEach((g, j) => assert.deepEqual(g, [n - 1 - j]));
    assert.deepEqual(r.storage(), { requests: n, references: n, groups: n, positions: n });
    report(t, "4,096 distinct", m, r);
  });

  test("one constant key: one request gets all positions, the other 4,095 none", (t) => {
    const s = checked(summarize("K", "A", lit(make(time, Tm(0))), counts("count")), decls);
    const m = new ExpressionWork();
    const r = ran(s, [["K", K], ["A", A]], m);
    assert.equal(r.resultNodes, 12_293);
    assert.ok(m.values.comparisons <= 262_144, `${m.values.comparisons} comparisons`);
    const l = r.links();
    // Zero counts first, by key 1 to 4,095, then (4096, 0).
    assert.deepEqual(l.requests, [...Array.from({ length: n - 1 }, (_, j) => j + 1), 0]);
    l.groups.slice(0, n - 1).forEach((g) => assert.deepEqual(g, []));
    assert.deepEqual(l.groups[n - 1], Array.from({ length: n }, (_, i) => i));
    same(field0(r.resultRow(n - 1), "count"), make(num, N(n)));
    assert.deepEqual(r.storage(), { requests: n, references: 1, groups: 1, positions: n });
    report(t, "4,096 constant", m, r);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 5: the two run allowances

describe("the run allowances span evaluation, grouping and ordering (brief, evidence 5)", () => {
  const ID = record(["t", time]);
  const ids = (n: number) => make(set(ID), Array.from({ length: n }, (_, i) => [["t", Tm(i)]]));
  const FALSE_KEY = make(set(KEY_BOOL), [[["key", B(false)]]]);
  const decls: ParameterDeclaration[] = [["A", "relation", set(ID)], ["K", "relation", set(KEY_BOOL)]];
  // 2^10 − 1 = 1,023 occurrences, all executed on true, and the negation: 1,024 per row.
  const E = not(doubled(lit(TRUE), 9));

  test("the final key type comparison spends the same allowance as E", () => {
    const wide = tuple(...Array<Ty>(1_023).fill(bool));
    const params: ParameterDeclaration[] = [...decls, ["p", "value", wide], ["q", "value", wide]];
    // Each equality visits the tuple and its 1,023 fields. Only the final Bool check exceeds it.
    const expr = doubled(bin("eq", param("p"), param("q")), 10);
    const m = new ExpressionWork();
    assert.throws(() => checkSummary(summarize("K", "A", expr, []), params, m), ExecutionLimit);
    assert.equal(m.values.typeChecks, MAX_CHECK_VISITS);
    assert.equal(m.checked, 4_095);
  });

  test("output ordering shares the last comparison visits with grouping and lookup", () => {
    const flags = (n: number) => lit(make(list(bool), Array.from({ length: n }, () => B(true))));
    const eq = (n: number) => bin("eq", flags(n), flags(n));
    const plan = (n: number) => checked(summarize("K", "A", bin("and", doubled(eq(1_022), 10), eq(n)), counts("count")), decls);
    const keys = make(set(KEY_BOOL), [[["key", B(false)]], [["key", B(true)]]]);
    const args: Binding[] = [["K", keys], ["A", ids(1)]];
    // 1,024 × 1,023 + 1,020 in E, two lookups, then a record and a count to order the outputs.
    const fit = new ExpressionWork();
    assert.deepEqual(ran(plan(1_019), args, fit).links().groups, [[], [0]]);
    assert.equal(fit.values.components, MAX_OPERATION_COMPONENTS);
    const over = new ExpressionWork();
    assert.throws(() => runSummary(plan(1_020), args, over), ExecutionLimit);
    assert.equal(over.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(over.summaries, 0);
  });

  test("1,024 rows of 1,024 occurrences spend exactly 1,048,576; again on a shared meter; one more row stops", (t) => {
    const s = checked(summarize("K", "A", E, counts("n")), decls);
    const m = new ExpressionWork();
    const r = ran(s, [["K", FALSE_KEY], ["A", ids(1_024)]], m);
    assert.equal(m.executed, MAX_OPERATION_STEPS);
    assert.equal(m.executed, 1_024 * 1_024);
    assert.equal(r.group(0).length, 1_024);
    ran(s, [["K", FALSE_KEY], ["A", ids(1_024)]], m);
    assert.equal(m.executed, 2 * MAX_OPERATION_STEPS);
    const over = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", FALSE_KEY], ["A", ids(1_025)]], over), ExecutionLimit);
    assert.equal(over.executed, MAX_OPERATION_STEPS);
    assert.equal(over.summaries, 0);
    report(t, "steps", m, r);
  });

  test("two rows of 512 equalities of 1,023 flags spend 1,048,576 visits; the grouping comparison stops", (t) => {
    const flags = list(bool);
    const pdecls: ParameterDeclaration[] = [...decls, ["p", "value", flags], ["q", "value", flags]];
    const s = checked(summarize("K", "A", doubled(bin("eq", param("p"), param("q")), 9), counts("n")), pdecls);
    const f = Array.from({ length: 1_023 }, () => B(true));
    const P = make(flags, f);
    const Q = make(flags, f);
    const TRUE_KEY = make(set(KEY_BOOL), [[["key", B(true)]]]);
    // One row fits: 512 × 1,024 visits, then one Bool visit in the lookup.
    const one = new ExpressionWork();
    const r = ran(s, [["K", TRUE_KEY], ["A", ids(1)], ["p", P], ["q", Q]], one);
    assert.equal(one.values.components, 512 * 1_024 + 1);
    assert.deepEqual(r.group(0), [0]);
    // Two rows spend the whole allowance in E. The sort of their two keys needs one more visit.
    const m = new ExpressionWork();
    assert.throws(() => runSummary(s, [["K", TRUE_KEY], ["A", ids(2)], ["p", P], ["q", Q]], m), ExecutionLimit);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(m.values.comparisons, 2 * 512 + 1);
    assert.equal(m.summaries, 0);
    report(t, "components", m);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief, evidence 6: named failures. Each test below fails under the mutation it names.

describe("named failures (brief, evidence 6)", () => {
  const COUNT_PLAN = () => checked(summarize("K", "A", BY_ITEM, counts("count")), ITEM_DECLS);

  test("guard: an empty group is kept", () => {
    const r = ran(COUNT_PLAN(), [["K", XYZ], ["A", ITEMS]]);
    assert.equal(r.resultSize, 3);
    same(r.resultRow(0), make(record(["count", num], ["key", text]), [["count", N(0)], ["key", T("z")]]));
    assert.deepEqual(r.group(0), []);
    const zero = ran(checked(COUNTS, DECLS), args(DOMAIN, acts()));
    expectDigest(zero.result, 220, DIGEST.handoff0);
  });

  test("guard: an unrequested key is not admitted", () => {
    const s = COUNT_PLAN();
    // v sorts before the unrequested group w; z after every group.
    const r = ran(s, [["K", keysOf("v", "z")], ["A", ITEMS]]);
    assert.deepEqual(links(r), { requests: [0, 1], groups: [[], []] });
    assert.equal((inspectValue(r.result).value as unknown[]).length, 2);
    const unasked = ran(s, [["K", keysOf()], ["A", ITEMS]]);
    assert.equal(unasked.resultSize, 0);
  });

  test("guard: rows follow the field names, not K order", () => {
    const r = ran(COUNT_PLAN(), [["K", XYZ], ["A", ITEMS]]);
    expectDigest(r.result, 67, DIGEST.count);
    same(r.resultRow(0), make(record(["count", num], ["key", text]), [["count", N(0)], ["key", T("z")]]));
  });

  test("guard: links follow the sorted rows", () => {
    const r = ran(COUNT_PLAN(), [["K", XYZ], ["A", ITEMS]]);
    assert.deepEqual(r.links().requests, [2, 1, 0]);
    assert.deepEqual(r.links().groups, [[], [1], [0, 2, 3]]);
    assert.equal(r.request(0), 2);
  });

  test("guard: links go from result to request, not the inverse", () => {
    const r = ran(COUNT_PLAN(), [["K", keysOf("w", "x", "y", "z")], ["A", ITEMS]]);
    assert.deepEqual(r.links().requests, [3, 0, 2, 1]);
    assert.equal(r.request(1), 0);
  });

  test("guard: grouping runs with no reducers", () => {
    const m = new ExpressionWork();
    const r = ran(checked(summarize("K", "A", BY_ITEM, []), ITEM_DECLS), [["K", XYZ], ["A", ITEMS]], m);
    assert.equal(m.executed, 10);
    assert.deepEqual(r.links().groups, [[0, 2, 3], [1], []]);
    same(r.result, XYZ);
  });

  test("guard: a shared count is charged in every field", () => {
    const r = ran(checked(summarize("K", "A", BY_ITEM, counts("total", "")), ITEM_DECLS), [["K", XYZ], ["A", ITEMS]]);
    assert.equal(r.resultNodes, 18);
    const s = checked(summarize("K", "K", field(row, "key"), named(32_766)), SELF_DECLS);
    assert.throws(() => runSummary(s, [["K", make(set(KEY_BOOL), [[["key", B(true)]]])]]), ExecutionLimit);
  });

  test("guard: the allowance is not reset after E", () => {
    const ID = record(["t", time]);
    const flags = list(bool);
    const decls: ParameterDeclaration[] = [["A", "relation", set(ID)], ["K", "relation", set(KEY_BOOL)], ["p", "value", flags], ["q", "value", flags]];
    const s = checked(summarize("K", "A", doubled(bin("eq", param("p"), param("q")), 9), counts("n")), decls);
    const f = make(flags, Array.from({ length: 1_023 }, () => B(true)));
    const A = make(set(ID), [[["t", Tm(0)]], [["t", Tm(1)]]]);
    assert.throws(() => runSummary(s, [["K", make(set(KEY_BOOL), [[["key", B(true)]]])], ["A", A], ["p", f], ["q", f]]), ExecutionLimit);
  });
});
