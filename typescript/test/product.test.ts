// Slice 3.12 (docs/alg2/3-12-product.md): exact Number multiplication and its local allowance.
// `mul` checks both operands as Number, evaluates each once, left then right, and returns the exact
// reduced product. Before any integer product, cancellation or reduction it reserves
// a·c + b·d + (a + c)·(b + d) units of one allowance of 1,048,576 per public run.
//
// Expected products, decisions, rows, links, octet counts and digests come from
// vectors/alg2/relations.md §§15–18, vectors/alg2/handoff.md §2, spec/alg2/01-values.md §1,
// spec/alg2/07-relations.md §§1–4 and 6 and spec/alg2/05-typed-bytes.md. Instructions 10–11 and
// 25–29 of One and Two are translated by hand from handoff.md §2 and relations.md §18, with
// relation parameters in place of earlier results. Every product is reduced by hand beside its
// assertion, and every charge is computed by hand from the brief's formula and the stored widths:
// the shortest unsigned magnitude in octets, zero taking one. Nothing is read back from the witness.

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
  makeValue,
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
const ref: Ty = { kind: "ref" };
const entity: Ty = { kind: "entity" };
const key: Ty = { kind: "key" };
const target: Ty = { kind: "target" };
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
const fromHex = (h: string): Uint8Array => Uint8Array.from(Buffer.from(h, "hex"));
const Rf = (h: string): Target => ({ kind: "ref", address: fromHex(h) });
const En = (h: string): Target => ({ kind: "entity", name: fromHex(h) });
const Ky = (h: string): Target => ({ kind: "key", key: fromHex(h) });
const none = { kind: "none" } as const;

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
const mul = (e: unknown, f: unknown): X => ["mul", e, f];
const ifThen = (c: unknown, a: unknown, b: unknown): X => ["if", c, a, b];
const someOf = (e: unknown): X => ["some", e];
const extract = (tag: number, e: unknown): X => ["extract", tag, e];
const COUNT = ["count"];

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
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));
function report(t: TestContext, name: string, m: ExpressionWork, extra = "") {
  t.diagnostic(`${name}:${extra} ${json(m.toJSON())}`);
}
const range = (n: number, from = 0) => Array.from({ length: n }, (_, i) => from + i);

/** X(w) = 256^(w−1): the smallest magnitude of width w. */
const X = (w: number): bigint => 256n ** BigInt(w - 1);

// ---------------------------------------------------------------------------------------------
// relations.md §18: the strict threshold in the handoff

// relations.md §15: O is the Ref of O1, B the SHA-256 of E.
const O_HEX = "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827";
const B_HEX = "e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49";

// spec/alg2/04-coverage.md §2: Pointer and the pointers result row. relations.md §16: an expanded
// reading keeps the whole input row in left and the selected Number in value.
const POINTER = record(["context", option(text)], ["position", num], ["ref", ref], ["role", text], ["target", target]);
const READING = record(["key", record(["ref", ref])], ["value", POINTER]);
const READINGS = set(READING);
const MS_ROW = record(["left", READING], ["value", num]);
const MS = set(MS_ROW);
// Instruction 10 pairs trusted on the left with cap on the right.
const PAIR = record(["left", MS_ROW], ["right", MS_ROW]);
const OVER = set(PAIR);

function readingRow(h: string, position: number, role: string, t: Target) {
  return [["key", [["ref", Rf(h)]]], ["value", [["context", none], ["position", N(position)], ["ref", Rf(h)], ["role", T(role)], ["target", t]]]];
}
const elapsedRow = (t: Target) => readingRow(O_HEX, 1, "elapsedMs", t);
const secondsRow = (t: Target) => readingRow(B_HEX, 0, "limitSeconds", t);

// Instructions 4 and 9 (relations.md §16): expand extract(1, row.value.target).
const READ = checkedOp(["expand", ["pointers"], extract(1, field(field(row, "value"), "target"))], [["pointers", "relation", READINGS]]);
// Instruction 10: the constant-key join, Bool true on both sides.
const JOIN_ITEM = ["join", ["trusted"], ["cap"], lit(TRUE), lit(TRUE)];
const JOIN_DECLS: ParameterDeclaration[] = [["cap", "relation", MS], ["trusted", "relation", MS]];
// Instruction 11: gt(row.left.value, mul(1000, row.right.value)). gt, two fields and row on the
// left (4), mul, the literal and two fields and row on the right (5): nine occurrences.
const THOUSAND = Num(1000);
const PREDICATE = bin("gt", field(field(row, "left"), "value"), mul(lit(THOUSAND), field(field(row, "right"), "value")));
const WHERE_ITEM = ["where", ["pairs"], PREDICATE];
const WHERE_DECLS: ParameterDeclaration[] = [["pairs", "relation", OVER]];

// Bind the same checked plans to all six cases, including the two empty inputs to the filter.
const JOIN = checkedOp(JOIN_ITEM, JOIN_DECLS);
const WHERE = checkedOp(WHERE_ITEM, WHERE_DECLS);

const D = 2n ** 54n;
const A53 = 2n ** 53n;

const DIGEST = {
  n800: "e518cd6b97f9cfd08122cb10433b3c43deec6d6679ee5cc55cb592ce08beb8b6",
  n1000: "058211da148258f273148e6401954460c5b1c5ea70cf4307de386cfc6bdf0c2d",
  lower: "b3a7b71ac30d7bc41d744819dfa4fc2875aac918155a58027885a076f24556ce",
  upper: "ff123b8e2d93355bafbd186b838768500e4c5444babd7849e5a2dcc31bd97f50",
  over: "6bcc83470092c54efcc2cd6e091c16a65ef5060adbfa28b99ef59f9966347d45",
  lowerOver: "9e95cafbe77f089ff3c4c0c1132cf97fbda9dd6ad94ccad7ba40824e8d8a83c5",
  emptyOver: "cddafabe70d14e19a7a309b4d9953b985d194c6d8ecf386599d004422900b6ed",
  zero: "e974494b034f83ca5d951796d37ba0f2a759a41926b7345455b74e7fe300b348",
  minusTwoFifteenths: "f53613cefc02a6795f7b339eff5d70e79498cb6fa3743773ee669a7806a9c405",
  aRatio: "b59c0e339a37091df33d83d4d920b4fdf6a6b379608ec0c4d0b54353fa4438b2",
};

// Octets. A standalone Number is the 29-octet prefix, one type octet (01) and its pair payload
// 82 n d. 800 is 19 0320 (3) and 1 is 01: 82 19 0320 01 is 5, so 35. 1000 is 19 03e8: also 35.
// 125(D−1)/2^51: 125(2^54 − 1) < 2^61 needs a 1b and eight octets (9), 2^51 likewise (9): 1 + 18
// is 19, so 49. 125(D+1) < 2^61 too: 49. 0 is 82 00 01 (3): 33. −2/15 is 82 21 0f (3): 33.
// (A+1)/(A−1): both below 2^64, nine each: 49. Empty over has a 29-octet prefix, a 196-octet type and one payload octet (hex 80).

/** The expansions, the join and the filter of one row of the threshold table. */
interface Threshold {
  ms: OperationRun;
  cap: OperationRun;
  pairs: OperationRun;
  over: OperationRun;
  joinWork: ExpressionWork;
  whereWork: ExpressionWork;
}
/** Instructions 4, 9, 10 and 11, each run on its own fresh meter. `elapsed` undefined supplies no
 * elapsed row. Instruction 5 is stipulated to keep all of ms as trusted. */
function threshold(elapsed: Target | undefined, seconds: Target): Threshold {
  const ms = ran(READ, [["pointers", make(READINGS, elapsed === undefined ? [] : [elapsedRow(elapsed)])]]);
  const cap = ran(READ, [["pointers", make(READINGS, [secondsRow(seconds)])]]);
  const joinWork = new ExpressionWork();
  const pairs = ran(JOIN, [["trusted", ms.result], ["cap", cap.result]], joinWork);
  const whereWork = new ExpressionWork();
  const over = ran(WHERE, [["pairs", pairs.result]], whereWork);
  assert.equal(joinWork.checked, 0);
  assert.equal(whereWork.checked, 0);
  return { ms, cap, pairs, over, joinWork, whereWork };
}

describe("relations.md §18: did the measurement exceed the budget?", () => {
  test("the predicate: nine occurrences checked, Bool, no arithmetic at check time", (t) => {
    const cm = new ExpressionWork();
    const op = checkedOp(WHERE_ITEM, WHERE_DECLS, cm);
    assert.equal(op.kind, "where");
    assert.equal(cm.checked, 9);
    assert.equal(cm.executed, 0);
    assert.equal(cm.productUnits, 0, "no product at check time");
    const em = new ExpressionWork();
    const e = checked(mul(lit(THOUSAND), field(field(row, "right"), "value")), PAIR, [], em);
    assert.deepEqual(expressionType(e), num);
    assert.equal(em.checked, 5);
    assert.equal(em.productUnits, 0);
    report(t, "check predicate", cm);
  });

  // Charges: 1000 is 03e8, width 2, over 1 (width 1). 4/5 is 1,1; 1 is 1,1:
  // 2·1 + 1·1 + 3·2 = 9. D ± 1 and D are 55 or 54 bits, seven octets: 2·7 + 1·7 + 9·8 = 93.
  const rows = [
    { name: "original", order: "greater", elapsed: N(1000), seconds: N(4, 5), product: Num(800), decisions: [true], units: 9, octets: 420, digest: DIGEST.over },
    { name: "equality", order: "equal", elapsed: N(1000), seconds: N(1), product: Num(1000), decisions: [false], units: 9, octets: 226, digest: DIGEST.emptyOver },
    { name: "lower neighbor", order: "greater", elapsed: N(1000), seconds: N(D - 1n, D), product: Num(125n * (D - 1n), 2n ** 51n), decisions: [true], units: 93, octets: 452, digest: DIGEST.lowerOver },
    { name: "upper neighbor", order: "less", elapsed: N(1000), seconds: N(D + 1n, D), product: Num(125n * (D + 1n), 2n ** 51n), decisions: [false], units: 93, octets: 226, digest: DIGEST.emptyOver },
  ];
  for (const v of rows) {
    test(`${v.name}: one pair, decisions ${json(v.decisions)}, ${v.units} units`, (t) => {
      const r = threshold(v.elapsed, v.seconds);
      assert.equal(r.ms.resultSize, 1);
      assert.equal(r.cap.resultSize, 1);
      assert.equal(r.pairs.resultSize, 1, "each side supplies one row");
      // Two constant keys, one per side, and nothing multiplied by the join.
      assert.equal(r.joinWork.executed, 2);
      assert.equal(r.joinWork.productUnits, 0);
      assert.equal(r.joinWork.pairs, 1);
      // The predicate runs unchanged: nine occurrences on the one pair.
      assert.equal(r.whereWork.executed, 9);
      assert.equal(r.whereWork.productUnits, v.units);
      const l = r.over.links();
      assert.ok(l.kind === "where");
      assert.deepEqual(l.decisions, v.decisions);
      assert.equal(r.over.resultSize, v.decisions[0] ? 1 : 0);
      expectDigest(r.over.result, v.octets, v.digest, v.name);
      // The same product, standalone, from the value the pair carries on the right.
      const pm = new ExpressionWork();
      const product = run(checked(mul(lit(THOUSAND), field(field(row, "right"), "value")), PAIR, []), r.pairs.resultRow(0), [], pm);
      same(product, v.product, "the exact product");
      assert.equal(pm.productUnits, v.units);
      // The decision is the exact order of 1000 and the product, not a rounded one.
      assert.deepEqual(compareValues(THOUSAND, product), { ok: true, order: v.order });
      // Trace the pair to the two original pointer rows.
      assert.deepEqual(r.pairs.pairSources(0), [0, 0]);
      assert.deepEqual(r.ms.expansionSource(0), [0, null]);
      assert.deepEqual(r.cap.expansionSource(0), [0, null]);
      same(r.ms.inputRow(0), make(READING, elapsedRow(v.elapsed)));
      same(r.cap.inputRow(0), make(READING, secondsRow(v.seconds)));
      same(r.pairs.resultRow(0), make(PAIR, [
        ["left", [["left", elapsedRow(v.elapsed)], ["value", v.elapsed]]],
        ["right", [["left", secondsRow(v.seconds)], ["value", v.seconds]]],
      ]));
      if (v.decisions[0]) {
        assert.deepEqual(l.kept, [0]);
        same(r.over.resultRow(0), r.pairs.resultRow(0), "the whole pair, both pointers and both Numbers");
      } else {
        assert.deepEqual(l.kept, [], "a rejected pair: a false decision");
      }
      report(t, v.name, r.whereWork, ` pairs ${r.pairs.resultSize} over ${r.over.resultSize}`);
    });
  }

  test("both neighbors round to 1000 in binary64; only the lower is strictly below it", () => {
    const lower = 125n * (D - 1n);
    const upper = 125n * (D + 1n);
    const scale = 2 ** 51;
    assert.equal(Number(lower) / scale, 1000);
    assert.equal(Number(upper) / scale, 1000);
    assert.ok(lower < 1000n * 2n ** 51n && upper > 1000n * 2n ** 51n);
  });

  test("Text elapsed Target: a selected None, no pair, no evaluation", () => {
    const r = threshold(T("1000"), N(4, 5));
    assert.equal(r.ms.inputSize, 1);
    same(r.ms.selection(0), make(option(num), none), "the elapsed input selected None");
    assert.equal(r.ms.resultSize, 0);
    assert.equal(r.pairs.resultSize, 0);
    assert.equal(r.joinWork.pairs, 0);
    assert.equal(r.whereWork.executed, 0, "no evaluation");
    assert.equal(r.whereWork.productUnits, 0);
    const l = r.over.links();
    assert.ok(l.kind === "where");
    assert.deepEqual(l.decisions, []);
    expectDigest(r.over.result, 226, DIGEST.emptyOver, "Text");
  });

  test("no elapsed row: no selection, no pair, no evaluation; omitting the relation fails binding", () => {
    const r = threshold(undefined, N(4, 5));
    assert.equal(r.ms.inputSize, 0, "no selection at all");
    assert.throws(() => r.ms.selection(0), RangeError);
    assert.equal(r.pairs.resultSize, 0);
    assert.equal(r.whereWork.executed, 0);
    const l = r.over.links();
    assert.ok(l.kind === "where");
    assert.deepEqual(l.decisions, []);
    expectDigest(r.over.result, 226, DIGEST.emptyOver, "no elapsed row");
    // An omitted relation: binding fails before the run.
    const join = checkedOp(JOIN_ITEM, JOIN_DECLS);
    const m = new ExpressionWork();
    assert.deepEqual(runOperation(join, [["cap", r.cap.result]], m), { ok: false, reason: "invalid-binding" });
    assert.equal(m.executed, 0);
    const where = checkedOp(WHERE_ITEM, WHERE_DECLS);
    assert.deepEqual(runOperation(where, [], m), { ok: false, reason: "invalid-binding" });
    assert.equal(m.executed, 0);
  });

  test("the substitutions leave the first run unchanged", () => {
    const first = threshold(N(1000), N(4, 5));
    for (const s of [N(1), N(D - 1n, D), N(D + 1n, D)]) threshold(N(1000), s);
    threshold(T("1000"), N(4, 5));
    const again = threshold(N(1000), N(4, 5));
    expectDigest(first.over.result, 420, DIGEST.over, "first");
    expectDigest(again.over.result, 420, DIGEST.over, "rechecked");
    assert.equal(again.whereWork.productUnits, 9);
  });

  // Which acts reach the count? Instruction 25 matches survivors in present mode against over,
  // both keys Bool true. Instructions 26–29 as in summarize.test.ts, by hand from handoff.md §2.
  const K_HEX = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
  const ROSTER_01 = "63b230fe3afca759d655f9119245e0001ced22a1a809be9317b02b24bdb9269a";
  const A_HEX = "d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86";
  const BB_HEX = "b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576";
  const U_TY = record(["account", text], ["lab", entity], ["purpose", text], ["scope", entity]);
  const R_TY = record(["edition", entity], ["members", set(key)], ["use", U_TY]);
  const G_TY = record(["revision", ref], ["roster", R_TY]);
  const U_IN = [["account", T("did:web:lab.example.com")], ["lab", En("4c")], ["purpose", T("report")], ["scope", En("75")]];
  const ROSTER_IN = [["edition", En("01")], ["members", [Ky(K_HEX)]], ["use", U_IN]];
  const X_TY = record(["budget", ref], ["report", ref], ["use", U_TY]);
  const X_IN = [["budget", Rf(B_HEX)], ["report", Rf(O_HEX)], ["use", U_IN]];
  const DOMAIN_TY = record(["key", X_TY]);
  const ACT_TY = record(["ref", ref]);
  const COUNTS_TY = record(["key", X_TY], ["total", num]);
  const acts = (...hs: string[]) => make(set(ACT_TY), hs.map((h) => [["ref", Rf(h)]]));
  const QUESTION = rec(["budget", param("budget")], ["report", param("report")], ["use", field(field(param("g"), "roster"), "use")]);
  const VALUE_DECLS: ParameterDeclaration[] = [["budget", "value", ref], ["g", "value", G_TY], ["report", "value", ref]];
  const VALUE_ARGS: Binding[] = [
    ["report", make(ref, Rf(O_HEX))],
    ["budget", make(ref, Rf(B_HEX))],
    ["g", make(G_TY, [["revision", Rf(ROSTER_01)], ["roster", ROSTER_IN]])],
  ];
  const SURVIVORS = checkedOp(["match", ["survivors"], ["over"], lit(TRUE), lit(TRUE), "present"], [
    ["over", "relation", OVER],
    ["survivors", "relation", set(ACT_TY)],
  ]);

  const countRows = [
    { name: "a, b over budget", over: 1, survivors: [A_HEX, BB_HEX], total: 2, one: [BB_HEX, A_HEX], two: [BB_HEX, A_HEX] },
    { name: "a over budget", over: 1, survivors: [A_HEX], total: 1, one: [A_HEX], two: [] },
    { name: "no survivor over budget", over: 1, survivors: [], total: 0, one: [], two: [] },
    { name: "a, b at equality", over: 0, survivors: [A_HEX, BB_HEX], total: 0, one: [], two: [] },
  ];
  for (const v of countRows) {
    test(`which acts reach the count: ${v.name}, count ${v.total}`, () => {
      const r = threshold(N(1000), v.over === 1 ? N(4, 5) : N(1));
      assert.equal(r.over.resultSize, v.over);
      const supplied = acts(...v.survivors);
      const matched = ran(SURVIVORS, [["survivors", supplied], ["over", r.over.result]]);
      const ml = matched.links();
      assert.ok(ml.kind === "match");
      // Every survivor requests the one group of over: [0] on a hit, nothing on a miss.
      assert.deepEqual(ml.decisions, v.survivors.map(() => v.over === 1));
      assert.deepEqual(ml.groups, v.survivors.map(() => (v.over === 1 ? 0 : null)));
      if (v.over === 1 && v.survivors.length > 0) assert.deepEqual(matched.group(0), [0]);
      // Instruction 26 builds the domain, 27 counts the matched acts, 28 tests the threshold and
      // 29 keeps the acts whose question is a kept summary key.
      const domainPlan = checkValues(["values", DOMAIN_TY, [rec(["key", QUESTION])]], VALUE_DECLS);
      assert.ok(domainPlan.ok);
      const domain = runValues(domainPlan.values, VALUE_ARGS);
      assert.ok(domain.ok);
      const s = checkSummary(["summarize", ["domain"], ["acts"], QUESTION, [["total", COUNT]]], [
        ["acts", "relation", set(ACT_TY)],
        ["domain", "relation", set(DOMAIN_TY)],
        ...VALUE_DECLS,
      ]);
      assert.ok(s.ok);
      const counted = runSummary(s.summary, [["domain", domain.run.result], ["acts", matched.result], ...VALUE_ARGS]);
      assert.ok(counted.ok);
      same(counted.run.resultRow(0), make(COUNTS_TY, [["key", X_IN], ["total", N(v.total)]]));
      assert.deepEqual(counted.run.group(0), range(v.total));
      for (const [at, kept] of [[1, v.one], [2, v.two]] as const) {
        const where = ran(checkedOp(["where", ["counts"], bin("ge", field(row, "total"), lit(Num(at)))], [["counts", "relation", set(COUNTS_TY)]]), [["counts", counted.run.result]]);
        const decision = where.links();
        assert.ok(decision.kind === "where");
        assert.deepEqual(decision.decisions, [v.total >= at]);
        const final = ran(checkedOp(["match", ["acts"], ["enough"], QUESTION, field(row, "key"), "present"], [
          ["acts", "relation", set(ACT_TY)],
          ["enough", "relation", set(COUNTS_TY)],
          ...VALUE_DECLS,
        ]), [["acts", matched.result], ["enough", where.result], ...VALUE_ARGS]);
        same(final.result, acts(...kept), `kept at ${at}`);
        // Trace each kept act back through the counted group and the over match to the supplied
        // survivors: the same positions at every step, since every act asks one question.
        const fl = final.links();
        assert.ok(fl.kind === "match");
        assert.deepEqual(fl.groups, range(v.total).map(() => v.total >= at ? 0 : null));
        if (kept.length > 0) {
          assert.deepEqual(fl.kept, counted.run.group(0));
          // Kept position j of the final match is row fl.kept[j] of the over match, which came from
          // survivor position ml.kept[fl.kept[j]].
          fl.kept.forEach((i, j) => same(final.resultRow(j), matched.inputRow(ml.kept[i]!)));
        } else {
          assert.deepEqual(fl.kept, []);
        }
      }
    });
  }
});

// ---------------------------------------------------------------------------------------------
// relations.md §18 standalone results and the arithmetic of the brief, evidence 2

describe("standalone products", () => {
  const A = A53;
  const cases = [
    // 1000 × 4/5 = 800. 1000 × 1 = 1000.
    { name: "Number 800", e: mul(lit(THOUSAND), lit(Num(4, 5))), n: 800n, d: 1n, octets: 35, digest: DIGEST.n800, units: 9 },
    { name: "Number 1000", e: mul(lit(THOUSAND), lit(Num(1))), n: 1000n, d: 1n, octets: 35, digest: DIGEST.n1000, units: 9 },
    // 1000(D−1)/D: 1000 = 2^3 · 125 and D = 2^54, so 125(D−1)/2^51.
    { name: "lower neighboring product", e: mul(lit(THOUSAND), lit(Num(D - 1n, D))), n: 125n * (D - 1n), d: 2n ** 51n, octets: 49, digest: DIGEST.lower, units: 93 },
    { name: "upper neighboring product", e: mul(lit(THOUSAND), lit(Num(D + 1n, D))), n: 125n * (D + 1n), d: 2n ** 51n, octets: 49, digest: DIGEST.upper, units: 93 },
    // 0 × (−7/9): widths 1,1,1,1: 1 + 1 + 2·2 = 6. The result is 0/1.
    { name: "Number 0", e: mul(lit(Num(0)), lit(Num(-7, 9))), n: 0n, d: 1n, octets: 33, digest: DIGEST.zero, units: 6 },
    // (−7/9)(6/35) = −42/315 = −2/15. Widths 1,1,1,1: 6.
    { name: "Number −2/15", e: mul(lit(Num(-7, 9)), lit(Num(6, 35))), n: -2n, d: 15n, octets: 33, digest: DIGEST.minusTwoFifteenths, units: 6 },
    // ((A+1)/A)(A/(A−1)) = (A+1)/(A−1) with A = 2^53: all four widths 7 octets, 49 + 49 + 14·14.
    { name: "Number (A+1)/(A−1)", e: mul(lit(Num(A + 1n, A)), lit(Num(A, A - 1n))), n: A + 1n, d: A - 1n, octets: 49, digest: DIGEST.aRatio, units: 294 },
  ];
  for (const v of cases) {
    test(`${v.name}: exact, reduced, ${v.octets} octets, ${v.units} units; decodes to an independent Number`, () => {
      const m = new ExpressionWork();
      const p = evaluate(v.e, m);
      assert.equal(m.executed, 3);
      assert.equal(m.productUnits, v.units);
      const expected = Num(v.n, v.d);
      same(p, expected);
      expectDigest(p, v.octets, v.digest, v.name);
      const encoded = encodeValue(p);
      assert.deepEqual(encoded.bytes, encodeValue(expected).bytes, "identical canonical bytes");
      const decoded = decodeValue(encoded.bytes);
      assert.ok(decoded.ok);
      same(decoded.value, expected);
    });
  }

  test("(A+1)/(A−1): odd numerator and denominator that differ by two", () => {
    assert.equal((A53 + 1n) % 2n, 1n);
    assert.equal((A53 - 1n) % 2n, 1n);
    assert.equal(A53 + 1n - (A53 - 1n), 2n);
  });

  test("both signs, zero on either side, cancellation and nesting", () => {
    const cases: [unknown, Value][] = [
      [mul(lit(Num(-3)), lit(Num(5))), Num(-15)],
      [mul(lit(Num(3)), lit(Num(-5))), Num(-15)],
      [mul(lit(Num(-3, 4)), lit(Num(-8, 9))), Num(2, 3)],
      [mul(lit(Num(-7, 9)), lit(Num(-9, 7))), Num(1)],
      [mul(lit(Num(3)), lit(Num(-1, 3))), Num(-1)],
      [mul(lit(Num(0)), lit(Num(-5, 3))), Num(0)],
      [mul(lit(Num(-5, 3)), lit(Num(0))), Num(0)],
      [mul(lit(Num(0)), lit(Num(0))), Num(0)],
      // (2/3)(3/4) = 1/2 and (4/5)(5/6) = 2/3, so 1/3.
      [mul(mul(lit(Num(2, 3)), lit(Num(3, 4))), mul(lit(Num(4, 5)), lit(Num(5, 6)))), Num(1, 3)],
    ];
    for (const [e, expected] of cases) {
      const p = evaluate(e);
      same(p, expected);
      assert.deepEqual(encodeValue(p).bytes, encodeValue(expected).bytes, "reduced, positive denominator");
    }
    // A zero result from a negative factor is 0/1, never −0 or 0/n.
    expectDigest(evaluate(mul(lit(Num(-5, 3)), lit(Num(0)))), 33, DIGEST.zero);
    // Nesting executes 7 occurrences and spends three charges of 6 units each.
    const m = new ExpressionWork();
    evaluate(mul(mul(lit(Num(2, 3)), lit(Num(3, 4))), mul(lit(Num(4, 5)), lit(Num(5, 6)))), m);
    assert.equal(m.executed, 7);
    assert.equal(m.productUnits, 18);
  });

  test("widths through the charges: −256 × 1 twice, then 256 × 1/256, × 7/3 and a comparison", () => {
    // −256 is 0100, width 2, sign ignored: 2·1 + 1·1 + 3·2 = 9 twice, so 18.
    const m = new ExpressionWork();
    same(evaluate(mul(mul(lit(Num(-256)), lit(Num(1))), lit(Num(1))), m), Num(-256));
    assert.equal(m.productUnits, 18);
    // 256 × (1/256): 2·1 + 1·2 + 3·3 = 13. The product cancels to 1/1, widths 1 and 1, so × 7/3
    // costs 1 + 1 + 2·2 = 6. Raw widths 2 and 2 would cost 2 + 2 + 3·3 = 13.
    const w = new ExpressionWork();
    const e = bin("eq", mul(mul(lit(Num(256)), lit(Num(1, 256))), lit(Num(7, 3))), lit(Num(7, 3)));
    same(evaluate(e, w), TRUE);
    assert.equal(w.productUnits, 19);
    assert.equal(w.executed, 7);
    // Widths per side: 255 is one octet and 256 two, in numerator or denominator, either sign.
    const units = (a: Value, b: Value) => {
      const u = new ExpressionWork();
      evaluate(mul(lit(a), lit(b)), u);
      return u.productUnits;
    };
    assert.equal(units(Num(255), Num(1)), 6);
    assert.equal(units(Num(-255), Num(1)), 6);
    assert.equal(units(Num(256), Num(1)), 9);
    assert.equal(units(Num(1, 255), Num(1)), 6);
    // 1/256: a = 1, b = 2: 1·1 + 2·1 + 2·3 = 9.
    assert.equal(units(Num(1, 256), Num(1)), 9);
    assert.equal(units(Num(1), Num(-1, 256)), 9);
  });

  test("zero times 256 spends nine units though the result is one octet each", () => {
    // 0 is width 1 over 1; 256 is 2 over 1: 1·2 + 1·1 + 3·2 = 9.
    const m = new ExpressionWork();
    const p = evaluate(mul(lit(Num(0)), lit(Num(256))), m);
    same(p, Num(0));
    assert.equal(m.productUnits, 9);
    const r = new ExpressionWork();
    same(evaluate(mul(lit(Num(256)), lit(Num(0))), r), Num(0));
    assert.equal(r.productUnits, 9);
  });

  test("products reused in a Target, a key and typed bytes", () => {
    const tm = new ExpressionWork();
    const injected = evaluate(rec(["t", ["inject", 1, mul(lit(THOUSAND), lit(Num(4, 5)))]]), tm);
    const expected = make(record(["t", target]), [["t", N(800)]]);
    same(injected, expected);
    assert.deepEqual(encodeValue(injected).bytes, encodeValue(expected).bytes);
    assert.equal(tm.productUnits, 9);
    // A product as both keys of a join: 2 × 1/4 on the left and 1/3 × 3/2 on the right meet at 1/2.
    const rows = make(set(record(["i", num])), [[["i", N(0)]]]);
    const join = checkedOp(["join", ["a"], ["b"], mul(lit(Num(2)), lit(Num(1, 4))), mul(lit(Num(1, 3)), lit(Num(3, 2)))], [
      ["a", "relation", set(record(["i", num]))],
      ["b", "relation", set(record(["i", num]))],
    ]);
    const jm = new ExpressionWork();
    const j = ran(join, [["a", rows], ["b", rows]], jm);
    assert.equal(j.resultSize, 1);
    same(j.leftKey(0), Num(1, 2));
    same(j.groupKey(0), Num(1, 2));
    assert.equal(jm.productUnits, 12);
  });

  test("two expressions give the same reduced row in values; both positions are kept", (t) => {
    const m = new ExpressionWork();
    const c = checkValues(["values", record(["p", num]), [rec(["p", mul(lit(Num(2)), lit(Num(1, 4)))]), rec(["p", mul(lit(Num(1, 3)), lit(Num(3, 2)))])]], [], m);
    assert.ok(c.ok);
    assert.equal(m.checked, 8);
    const rm = new ExpressionWork();
    const r = runValues(c.values, [], rm);
    assert.ok(r.ok);
    assert.equal(r.run.resultSize, 1);
    same(r.run.resultRow(0), make(record(["p", num]), [["p", N(1, 2)]]));
    assert.deepEqual(r.run.contributors(0), [0, 1]);
    // 1 + 1 + 2·2 = 6 for each product.
    assert.equal(rm.productUnits, 12);
    report(t, "values", rm);
  });

  test("checking reads each operand slot once per appearance", () => {
    let reads = 0;
    const e: unknown[] = ["mul"];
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
    assert.equal(reads, 4, "two slots, two appearances");
    same(run(shared, undefined, []), TRUE);
    assert.equal(reads, 4, "running reads no syntax");
  });
});

describe("refusals", () => {
  const ONE = lit(Num(1));
  const flagRow = record(["flag", bool]);

  test("bad arity and non-Number operands are invalid-program on either side", () => {
    invalidProgram(["mul"], undefined, [], "no operand");
    invalidProgram(["mul", ONE], undefined, [], "a missing operand");
    invalidProgram(["mul", ONE, ONE, ONE], undefined, [], "an extra operand");
    const others: [string, unknown][] = [
      ["Bool", lit(TRUE)],
      ["Time", lit(make(time, Tm(5)))],
      ["Text", lit(make(text, T("2")))],
      ["Target", ["inject", 1, ONE]],
      ["Option", someOf(ONE)],
      ["Option None", ["none", num]],
    ];
    for (const [name, e] of others) {
      invalidProgram(mul(e, ONE), undefined, [], `${name} on the left`);
      invalidProgram(mul(ONE, e), undefined, [], `${name} on the right`);
    }
    // mul of Bool replaces the old deferred test: a type fault, not Unimplemented.
    invalidProgram(mul(lit(TRUE), lit(TRUE)), undefined, []);
    // The first fault decides, left to right.
    // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of Numbers is a
    // type fault now. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): occurrence of two Numbers is a type fault too.
    // Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes selections check, so a
    // Text or a List(Number) operand is an ordinary type fault on either side.
    const BYTES = ["literal", make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array([1]) })];
    const MEDIA = ["field", BYTES, "media"];
    invalidProgram(mul(["nope"], MEDIA), undefined, []);
    invalidProgram(mul(MEDIA, lit(TRUE)), undefined, []);
    invalidProgram(mul(MEDIA, ONE), undefined, [], "a Text on the left");
    invalidProgram(mul(ONE, ["field", BYTES, "octets"]), undefined, [], "a List(Number) on the right");
    invalidProgram(mul(["occurrence", ONE, ONE], lit(TRUE)), undefined, []);
    invalidProgram(mul(["prefix", ONE, ONE], lit(TRUE)), undefined, []);
    // Slice 3.13 implements the other arithmetic (docs/alg2/3-13-sensors.md). add and sub of two
    // Numbers are Number and may be multiplied. A quotient is Option(Number) and may not.
    for (const tag of ["add", "sub"]) {
      assert.ok(checkExpression([tag, ONE, ONE], undefined, []).ok, tag);
      assert.ok(checkExpression(mul(ONE, [tag, ONE, ONE]), undefined, []).ok, `${tag} under mul`);
    }
    invalidProgram(mul(ONE, ["div", ONE, ONE]), undefined, [], "a quotient under mul");
    invalidProgram(mul(ONE, ["occurrence", ONE, ONE]), undefined, [], "occurrence of Numbers under mul");
    invalidProgram(mul(ONE, MEDIA), undefined, [], "a Bytes selection under mul");
  });

  test("a bad dead arm and a bad empty projection refuse before any binding", () => {
    invalidProgram(ifThen(lit(FALSE), mul(lit(TRUE), ONE), ONE), undefined, [], "an unchosen arm");
    invalidProgram(ifThen(param("p"), ONE, mul(param("p"), ONE)), undefined, [["p", "value", bool]], "a Bool parameter");
    invalidProgram(mul(field(row, "flag"), ONE), flagRow, [], "a Bool field");
    const project = ["project", ["r"], rec(["p", mul(field(row, "flag"), ONE)])];
    assert.deepEqual(checkOperation(project, [["r", "relation", set(flagRow)]]), { ok: false, reason: "invalid-program" });
    const where = ["where", ["r"], bin("gt", mul(field(row, "flag"), ONE), ONE)];
    assert.deepEqual(checkOperation(where, [["r", "relation", set(flagRow)]]), { ok: false, reason: "invalid-program" });
  });
});

// ---------------------------------------------------------------------------------------------
// The local allowance, evidence 3 and 4

// L(s) = X(8s)/(X(8s)+1) and R(s) = X(22s)/(X(16s)+1). A power of 256 over an odd number is
// reduced. Widths 8s, 8s, 22s and 16s: 176s² + 128s² + 30s·24s = 1,024s².
const L = (s: number) => Num(X(8 * s), X(8 * s) + 1n);
const R = (s: number) => Num(X(22 * s), X(16 * s) + 1n);
// R′ = X(705)/(X(512)+1). R′ × 1/R′ would be one, but requests 2·705·512 + 1,217² = 2,203,009.
const R_PRIME = Num(X(705), X(512) + 1n);
const R_PRIME_INV = Num(X(512) + 1n, X(705));
const OVERSIZED = mul(lit(R_PRIME), lit(R_PRIME_INV));

function stops(e: unknown, m: ExpressionWork, bindings: readonly Binding[] = [], params: readonly ParameterDeclaration[] = []) {
  const c = checked(e, undefined, params);
  assert.throws(() => runExpression(c, undefined, bindings, m), ExecutionLimit);
}

describe("one product against the allowance", () => {
  test("the allowance is 1,048,576 units", () => {
    assert.equal(MAX_PRODUCT_UNITS, 1_048_576);
    assert.equal(1024 * 32 * 32, MAX_PRODUCT_UNITS);
    assert.equal(2 * 705 * 512 + 1217 * 1217, 2_203_009);
  });

  test("L(1) × R(1) costs 1,024; L(32) × R(32) fits exactly", (t) => {
    const m1 = new ExpressionWork();
    const p1 = evaluate(mul(lit(L(1)), lit(R(1))), m1);
    assert.equal(m1.productUnits, 1024);
    same(p1, Num(X(8) * X(22), (X(8) + 1n) * (X(16) + 1n)));
    const m = new ExpressionWork();
    const start = performance.now();
    const p = evaluate(mul(lit(L(32)), lit(R(32))), m);
    const ms = performance.now() - start;
    assert.equal(m.productUnits, 1_048_576);
    // X(256)X(704) = X(959) over (X(256)+1)(X(512)+1): already reduced.
    same(p, Num(X(256) * X(704), (X(256) + 1n) * (X(512) + 1n)));
    report(t, "L(32) × R(32)", m, ` ${ms.toFixed(2)} ms unmetered`);
  });

  test("a shared meter: each call gets a fresh allowance and the count accumulates", () => {
    const shared = new ExpressionWork();
    const e = checked(mul(lit(L(32)), lit(R(32))), undefined, []);
    run(e, undefined, [], shared);
    run(e, undefined, [], shared);
    assert.equal(shared.productUnits, 2 * 1_048_576);
    assert.equal(shared.executed, 6);
  });

  test("one more octet of R's numerator costs 1,024 more and stops with nothing charged", () => {
    // 256·705 + 256·512 + 961·768 = 1,049,600.
    const wider = Num(X(705), X(512) + 1n);
    assert.equal(256 * 705 + 256 * 512 + 961 * 768, 1_048_576 + 1024);
    const m = new ExpressionWork();
    stops(mul(lit(L(32)), lit(wider)), m);
    assert.equal(m.productUnits, 0);
    assert.equal(m.executed, 3);
  });

  test("an additional × 1 stops with the full first charge retained", () => {
    const m = new ExpressionWork();
    stops(mul(mul(lit(L(32)), lit(R(32))), lit(Num(1))), m);
    assert.equal(m.productUnits, 1_048_576);
    assert.equal(m.executed, 5);
  });

  test("R′ × 1/R′ stops before cancellation with zero spent", () => {
    const m = new ExpressionWork();
    stops(OVERSIZED, m);
    assert.equal(m.productUnits, 0);
    assert.equal(m.executed, 3);
  });

  test("grouping determines whether a product with a zero factor fits", () => {
    const left = lit(L(32));
    const right = lit(R(32));
    const zero = lit(Num(0));
    const m = new ExpressionWork();
    stops(mul(mul(left, right), zero), m);
    assert.equal(m.productUnits, 1_048_576);
    // R × 0 costs 704 + 512 + 705·513. Then L × 0 costs 256 + 256 + 257·257.
    const w = new ExpressionWork();
    same(evaluate(mul(left, mul(right, zero)), w), Num(0));
    assert.equal(w.productUnits, 704 + 512 + 705 * 513 + 256 + 256 + 257 * 257);
  });

  test("a full input validation meter leaves the multiplication allowance intact", () => {
    const m = new ExpressionWork();
    const x = X(1024);
    assert.ok(makeValue(num, N(x, x + 1n), m.values).ok);
    assert.equal(m.values.work.fractions, 1_048_576);
    same(evaluate(mul(lit(Num(256)), lit(Num(1, 256))), m), Num(1));
    assert.equal(m.productUnits, 13);
    assert.equal(m.values.work.fractions, 1_048_576);
  });

  test("a left stop never runs the right operand", () => {
    const m = new ExpressionWork();
    // The outer mul, the oversized mul and its two literals: four. The right literal never runs.
    stops(mul(OVERSIZED, lit(Num(1))), m);
    assert.equal(m.executed, 4);
    assert.equal(m.productUnits, 0);
  });

  test("a right operand stops after the left ran", () => {
    const m = new ExpressionWork();
    stops(mul(lit(Num(1)), OVERSIZED), m);
    assert.equal(m.executed, 5);
    assert.equal(m.productUnits, 0);
  });

  test("zero on the left still reaches a stopping right operand", () => {
    const m = new ExpressionWork();
    stops(mul(lit(Num(0)), OVERSIZED), m);
    assert.equal(m.executed, 5);
    assert.equal(m.productUnits, 0);
  });

  test("an unchosen arm skips the product; a missing unused binding is invalid-binding first", () => {
    const m = new ExpressionWork();
    same(evaluate(ifThen(lit(FALSE), OVERSIZED, lit(Num(1))), m), Num(1));
    assert.equal(m.executed, 3);
    assert.equal(m.productUnits, 0);
    const c = checked(OVERSIZED, undefined, [["unused", "value", num]]);
    const b = new ExpressionWork();
    assert.deepEqual(runExpression(c, undefined, [], b), { ok: false, reason: "invalid-binding" });
    assert.equal(b.executed, 0);
    assert.equal(b.productUnits, 0);
  });

  test("L(32) squared costs 393,216; squaring that through an option case binding stops", () => {
    // 256·256 · 2 + 512·512 = 393,216. L² has widths 511 and 511, so its square requests
    // 2·511² + 1,022² = 1,566,726 against 655,360 left.
    assert.equal(256 * 256 * 2 + 512 * 512, 393_216);
    const m = new ExpressionWork();
    const e = ["case", someOf(mul(lit(L(32)), lit(L(32)))), lit(Num(0)), "x", mul(["local", "x"], ["local", "x"])];
    stops(e, m);
    assert.equal(m.productUnits, 393_216);
    // case, some, mul and two literals, then mul and two locals.
    assert.equal(m.executed, 8);
    const once = new ExpressionWork();
    same(evaluate(mul(lit(L(32)), lit(L(32))), once), Num(X(256) ** 2n, (X(256) + 1n) ** 2n));
    assert.equal(once.productUnits, 393_216);
  });
});

// ---------------------------------------------------------------------------------------------
// Many small products share one allowance, evidence 5

// Each L(1) × R(1) costs 1,024, so 1,024 products fit exactly and the 1,025th stops.
const SMALL = mul(lit(L(1)), lit(R(1)));
const SMALL_PRODUCT = Num(X(8) * X(22), (X(8) + 1n) * (X(16) + 1n));
const I_ROW = record(["i", num]);
const I_ROWS = set(I_ROW);
const rowsOf = (n: number, from = 0) => make(I_ROWS, range(n, from).map((i) => [["i", N(i)]]));
const timed = <T>(f: () => T): [T, number] => {
  const start = performance.now();
  const out = f();
  return [out, performance.now() - start];
};

describe("many products: projection, match keys, values roots and summary keys", () => {
  test("projection: 1,024 rows fit and coalesce; 1,025 stop with 1,048,576 spent", (t) => {
    const op = checkedOp(["project", ["r"], rec(["p", SMALL])], [["r", "relation", I_ROWS]]);
    const m = new ExpressionWork();
    const [r, ms] = timed(() => ran(op, [["r", rowsOf(1024)]], m));
    assert.equal(m.productUnits, 1_048_576);
    assert.equal(r.resultSize, 1, "equal products coalesce");
    same(r.resultRow(0), make(record(["p", num]), [["p", N(X(8) * X(22), (X(8) + 1n) * (X(16) + 1n))]]));
    const l = r.links();
    assert.ok(l.kind === "project");
    assert.deepEqual(l.contributors, [range(1024)]);
    report(t, "project 1024", m, ` ${ms.toFixed(1)} ms unmetered`);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(op, [["r", rowsOf(1025)]], stop), ExecutionLimit);
    assert.equal(stop.productUnits, 1_048_576);
    // Four occurrences per row, and the 1,025th row reaches its product.
    assert.equal(stop.executed, 4 * 1025);
    report(t, "project 1025", stop);
  });

  test("match keys: 512 left and 512 right fit; one more right row stops with 1,048,576 spent", (t) => {
    const op = checkedOp(["match", ["a"], ["b"], SMALL, SMALL, "present"], [["a", "relation", I_ROWS], ["b", "relation", I_ROWS]]);
    const m = new ExpressionWork();
    const [r, ms] = timed(() => ran(op, [["a", rowsOf(512)], ["b", rowsOf(512, 1000)]], m));
    assert.equal(m.productUnits, 1_048_576);
    assert.equal(r.resultSize, 512);
    same(r.groupKey(0), SMALL_PRODUCT);
    assert.deepEqual(r.group(0), range(512));
    report(t, "match 512/512", m, ` ${ms.toFixed(1)} ms unmetered storage ${json(r.storage())}`);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(op, [["a", rowsOf(512)], ["b", rowsOf(513, 1000)]], stop), ExecutionLimit);
    assert.equal(stop.productUnits, 1_048_576);
    assert.equal(stop.executed, 3 * 1025);
    report(t, "match 512/513", stop);
  });

  test("attach compares reduced keys and shares the allowance across sides", () => {
    const decls: ParameterDeclaration[] = [["a", "relation", I_ROWS], ["b", "relation", I_ROWS]];
    const i = field(row, "i");
    const op = checkedOp(["attach", ["a"], ["b"], mul(i, lit(Num(1, 2))), mul(i, lit(Num(1, 3)))], decls);
    const m = new ExpressionWork();
    const r = ran(op, [["a", rowsOf(3)], ["b", rowsOf(4)]], m);
    // 0/2 = 0/3, no multiple of 1/3 equals 1/2, and 2/2 = 3/3.
    assert.deepEqual(range(3).map((j) => r.attachmentSources(j)), [[0, 0], [1, null], [2, 3]]);
    assert.equal(m.productUnits, 7 * 6);

    const full = mul(lit(L(32)), lit(R(32)));
    const both = checkedOp(["attach", ["a"], ["b"], full, SMALL], decls);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(both, [["a", rowsOf(1)], ["b", rowsOf(1)]], stop), ExecutionLimit);
    assert.equal(stop.productUnits, 1_048_576);
    assert.equal(stop.attachments, 0);
  });

  test("values roots: 1,024 fit and coalesce; 1,025 stop with 1,048,576 spent", (t) => {
    const root = rec(["p", SMALL]);
    const fit = checkValues(["values", record(["p", num]), range(1024).map(() => root)], []);
    assert.ok(fit.ok);
    const m = new ExpressionWork();
    const [r, ms] = timed(() => runValues(fit.values, [], m));
    assert.ok(r.ok);
    assert.equal(m.productUnits, 1_048_576);
    assert.equal(r.run.resultSize, 1);
    assert.deepEqual(r.run.contributors(0), range(1024));
    report(t, "values 1024", m, ` ${ms.toFixed(1)} ms unmetered`);
    const over = checkValues(["values", record(["p", num]), range(1025).map(() => root)], []);
    assert.ok(over.ok);
    const stop = new ExpressionWork();
    assert.throws(() => runValues(over.values, [], stop), ExecutionLimit);
    assert.equal(stop.productUnits, 1_048_576);
    assert.equal(stop.executed, 4 * 1025);
  });

  test("summary grouping expression: 1,024 fit in one group; 1,025 stop with 1,048,576 spent", (t) => {
    const DOMAIN_ROW = record(["key", num]);
    const s = checkSummary(["summarize", ["k"], ["a"], SMALL, [["total", COUNT]]], [["a", "relation", I_ROWS], ["k", "relation", set(DOMAIN_ROW)]]);
    assert.ok(s.ok);
    const k = make(set(DOMAIN_ROW), [[["key", N(X(8) * X(22), (X(8) + 1n) * (X(16) + 1n))]]]);
    const m = new ExpressionWork();
    const [r, ms] = timed(() => runSummary(s.summary, [["k", k], ["a", rowsOf(1024)]], m));
    assert.ok(r.ok);
    assert.equal(m.productUnits, 1_048_576);
    same(r.run.resultRow(0), make(record(["key", num], ["total", num]), [["key", N(X(8) * X(22), (X(8) + 1n) * (X(16) + 1n))], ["total", N(1024)]]));
    assert.deepEqual(r.run.group(0), range(1024));
    report(t, "summary 1024", m, ` ${ms.toFixed(1)} ms unmetered storage ${json(r.run.storage())}`);
    const stop = new ExpressionWork();
    assert.throws(() => runSummary(s.summary, [["k", k], ["a", rowsOf(1025)]], stop), ExecutionLimit);
    assert.equal(stop.productUnits, 1_048_576);
    assert.equal(stop.executed, 3 * 1025);
  });

  test("separate operation calls on one meter each get a fresh allowance", () => {
    const op = checkedOp(["project", ["r"], rec(["p", SMALL])], [["r", "relation", I_ROWS]]);
    const m = new ExpressionWork();
    ran(op, [["r", rowsOf(1024)]], m);
    ran(op, [["r", rowsOf(1024)]], m);
    assert.equal(m.productUnits, 2 * 1_048_576);
  });
});
