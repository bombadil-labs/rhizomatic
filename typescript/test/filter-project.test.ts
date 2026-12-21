// Slice 3.5 (docs/alg2/3-5-filter-project.md): where and project over a supplied relation, with
// every decision and every contributor kept.
//
// Expected decisions, groups, types, octet counts and digests come from vectors/alg2/relations.md
// §§8 and 11, vectors/alg2/typed-bytes.md §§2 and 7, and the brief. The row order of the seven
// §11 rows is the one stated in §11 and derived by hand below. Each expected count is derived by
// hand next to its assertion. Nothing is read back from the witness and then asserted.

import assert from "node:assert/strict";
import { describe, test, type TestContext } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import { Unimplemented } from "../src/restricted.ts";
import {
  CheckedOperation,
  checkExpression,
  checkOperation,
  compareValues,
  decodeValue,
  encodeValue,
  ExpressionWork,
  inspectValue,
  makeValue,
  MAX_OPERATION_COMPONENTS,
  MAX_OPERATION_STEPS,
  OperationRun,
  operationType,
  runExpression,
  runOperation,
  Value,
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
const key: Ty = { kind: "key" };
const target: Ty = { kind: "target" };
const option = (of: Ty): Ty => ({ kind: "option", of });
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
const K = (octet: number): Target => ({ kind: "key", key: new Uint8Array(32).fill(octet) });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });

function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}

const unhex = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s.replace(/\s+/g, ""), "hex"));
const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");

type X = unknown[];
const lit = (v: Value): X => ["literal", v];
const row: X = ["row"];
const param = (name: string): X => ["param", name];
const field = (e: unknown, selector: string | number): X => ["field", e, selector];
const rec = (...fields: [string, unknown][]): X => ["record", fields];
const tup = (...items: unknown[]): X => ["tuple", items];
const bin = (tag: string, e: unknown, f: unknown): X => [tag, e, f];
const iff = (c: unknown, t: unknown, f: unknown): X => ["if", c, t, f];
const extract = (tag: unknown, e: unknown): X => ["extract", tag, e];
const noneOf = (t: unknown): X => ["none", t];
const someOf = (e: unknown): X => ["some", e];
const kase = (e: unknown, f: unknown, name: unknown, g: unknown): X => ["case", e, f, name, g];
const local = (name: unknown): X => ["local", name];
const where = (name: string, e: unknown): X => ["where", [name], e];
const project = (name: string, e: unknown): X => ["project", [name], e];
/** and(E,E) n times with shared inputs, starting from e. */
function doubled(e: unknown, n: number): unknown {
  let out = e;
  for (let i = 0; i < n; i += 1) out = bin("and", out, out);
  return out;
}

const TRUE = make(bool, B(true));
const txt = (s: string) => lit(make(text, T(s)));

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
function invalidBinding(op: CheckedOperation, bindings: readonly Binding[], message?: string) {
  assert.deepEqual(runOperation(op, bindings), { ok: false, reason: "invalid-binding" }, message);
}
function same(a: Value, b: Value, message?: string) {
  assert.deepEqual(compareValues(a, b), { ok: true, order: "equal" }, message);
}
const shown = (v: Value) => inspectValue(v).value;
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));
function report(t: TestContext, name: string, m: ExpressionWork, r?: OperationRun) {
  const sizes = r === undefined ? "" : ` input ${r.inputSize} output ${r.resultSize} result nodes ${r.resultNodes}`;
  t.diagnostic(`${name}:${sizes} ${json(m.toJSON())}`);
}
function decisions(r: OperationRun): boolean[] {
  const links = r.links();
  assert.equal(links.kind, "where");
  return links.decisions;
}
function kept(r: OperationRun): number[] {
  const links = r.links();
  assert.equal(links.kind, "where");
  return links.kept;
}
function contributors(r: OperationRun): number[][] {
  const links = r.links();
  assert.equal(links.kind, "project");
  return links.contributors;
}

// ---------------------------------------------------------------------------------------------
// relations.md §11: same display, different contributors

// typed-bytes.md §7, transcribed. The keys are p, m, n in that order.
const PREFIX = "85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31";
const SCHEMA = "82 0d 82 0e 83 82 67 636f6e74657874 82 0b 02 82 66 66696c696e67 02 82 64 726f6c65 02";
const FULL = unhex(`${PREFIX} ${SCHEMA}
  83
  83 80 67 7375626a656374 67 76657264696374
  83 81 65 6275696c64 67 7375626a656374 66 737461747573
  83 81 64 6465736b 67 7375626a656374 67 76657264696374`);
const EMPTY = unhex(`${PREFIX} ${SCHEMA} 80`);
assert.equal(FULL.length, 127);
assert.equal(EMPTY.length, 63);

const mapping = record(["context", option(text)], ["filing", text], ["role", text]);
// Fields in name order, as a checked type shows them.
const ticketRow = record(["result", tuple(text, target)], ["ticket", record(["area", option(text)], ["kind", text])]);
const tools = set(ticketRow);
const DECLS: ParameterDeclaration[] = [["tools", "relation", tools], ["keys", "value", set(mapping)]];

function decoded(bytes: Uint8Array): Value {
  const r = decodeValue(bytes, set(mapping));
  assert.ok(r.ok, "the shared keys decode");
  return r.value;
}
const ALL_KEYS = decoded(FULL);
const NO_KEYS = decoded(EMPTY);
const ONLY_M = make(set(mapping), [[["context", some(T("build"))], ["filing", T("subject")], ["role", T("status")]]]);

// The seven §10 rows. "e again" is e2 here.
const ROWS: Record<string, [unknown, string, string, Target]> = {
  e: [some(T("build")), "subject", "status", T("ship")],
  s: [some(T("desk")), "subject", "verdict", B(false)],
  b: [some(T("build")), "subject", "verdict", T("ship")],
  t: [none, "subject", "verdict", T("")],
  r: [some(T("build")), "reviewer", "status", T("ship")],
  u: [some(T("")), "subject", "verdict", T("review")],
  e2: [some(T("build")), "subject", "status", T("unmapped")],
};
const rowInput = (label: string) => {
  const [area, kind, role, answer] = ROWS[label]!;
  return [["result", [T(role), answer]], ["ticket", [["kind", T(kind)], ["area", area]]]];
};
const toolRow = (label: string) => make(ticketRow, rowInput(label));
const relation = (labels: readonly string[]) => make(tools, labels.map(rowInput));

// §11: result precedes ticket. status < verdict. In status, r and e tie on Text("ship") and
// reviewer < subject; Text("ship") < Text("unmapped"). In verdict, Bool precedes Text and
// "" < "review" < "ship".
const ORDER = ["r", "e", "e2", "s", "t", "u", "b"] as const;
const SEVEN = relation(["e", "s", "b", "t", "r", "u", "e2"]);
const NO_TOOLS = relation([]);

const M = bin("member", rec(
  ["context", field(field(row, "ticket"), "area")],
  ["filing", field(field(row, "ticket"), "kind")],
  ["role", field(field(row, "result"), 0)],
), param("keys"));
const E = iff(M, someOf(extract(2, field(field(row, "result"), 1))), noneOf(option(text)));
const D = kase(E, txt("unmapped"), "answer", kase(local("answer"), txt("non-text"), "message", local("message")));

const answerRow = record(["answer", option(option(text))]);
const displayRow = record(["display", text]);
type Answer = null | [null] | [string];
const answerInput = (a: Answer) => [["answer", a === null ? none : a[0] === null ? some(none) : some(some(T(a[0])))]];

// One checked operation of each kind, used for every §11 case.
const W = checkedOp(where("tools", M), DECLS);
const PA = checkedOp(project("tools", rec(["answer", E])), DECLS);
const PD = checkedOp(project("tools", rec(["display", D])), DECLS);

/** Each label by its position in a retained ordered set: the hand-derived order filtered to it. */
const positionsOf = (labels: readonly string[]) => ORDER.filter((l) => labels.includes(l));
const labelsAt = (order: readonly string[], positions: readonly number[]) => positions.map((i) => order[i]!);

function expectAnswers(r: OperationRun, order: readonly string[], expected: readonly [Answer, string[]][]) {
  assert.equal(r.resultSize, expected.length);
  const groups = contributors(r);
  expected.forEach(([answer, labels], j) => {
    same(r.resultRow(j), make(answerRow, answerInput(answer)), `answer row ${j}`);
    assert.deepEqual(labelsAt(order, groups[j]!), labels, `answer contributors ${j}`);
  });
}
function expectDisplays(r: OperationRun, order: readonly string[], expected: readonly [string, string[]][]) {
  assert.equal(r.resultSize, expected.length);
  const groups = contributors(r);
  expected.forEach(([display, labels], j) => {
    same(r.resultRow(j), make(displayRow, [["display", T(display)]]), `display row ${j}`);
    assert.deepEqual(labelsAt(order, groups[j]!), labels, `display contributors ${j}`);
  });
}
function expectDigest(r: OperationRun, octets: number, digest: string) {
  const encoded = encodeValue(r.result);
  assert.equal(encoded.bytes.length, octets);
  assert.equal(hex(encoded.digest), digest);
}

const DIGEST = {
  answerAll: "9e588366296673e5fa2c097d37056bf900d2469aa8af589ac705259517269d13",
  answerKept: "c9ca97cdb81449b25d6ed091f4500e72608233a0f1df4fc3cb9e12a5e3d46da5",
  displayAll: "7ece29af750bd86b778abde72339f6d5f5ae92e6b6d574b1662e31ac9ca86ac8",
  displayM: "d9fb861ae11df1b6b7f3900e8b5a13b158087d59161debeb6952ddc0be6a52b0",
  answerNoKeys: "624f23de59ab11fd0a4086bf5f7dc42d0cf9afbd98ff0b8d5f3050252dcc0a3e",
  answerNoRows: "ec04e007ca2bd5dc93024852b84a851ae24694c22d6d7e1b75d90b9b1c908d6c",
  displayNoRows: "cde3ca85563a03e342d0a082366d6bde140b810be869c10c6e47c05bb595a5c1",
};

describe("relations.md §11: same display, different contributors", () => {
  test("the operations check once with the row type borrowed from tools", (t) => {
    // Declarations: Set (1) + ticketRow (record, ticket record, area Option, Text, kind Text,
    // result tuple, Text, Target: 8) = 9 for tools, and Set, record, Option, Text, Text, Text = 6
    // for keys. R is borrowed from tools, so 15 nodes for the declarations. E supplies
    // Option(Text) to none, which draws 2 more from the same allowance (3.4).
    // Occurrences: M checks 12, {answer = E} 1 + 19 = 20, {display = D} 1 + 25 = 26.
    for (const [item, count, nodes, type] of [
      [where("tools", M), 12, 15, tools],
      [project("tools", rec(["answer", E])), 20, 17, set(answerRow)],
      [project("tools", rec(["display", D])), 26, 17, set(displayRow)],
    ] as const) {
      const m = new ExpressionWork();
      const op = checkedOp(item, DECLS, m);
      assert.equal(m.declarationNodes, nodes);
      assert.equal(m.checked, count);
      assert.deepEqual(operationType(op), type);
      if (count === 26) report(t, "check project display", m);
    }
    assert.equal(W.kind, "where");
    assert.equal(PA.kind, "project");
    assert.equal(PD.operand, "tools");
  });

  test("the input is ordered r, e, e2, s, t, u, b", () => {
    const r = ran(W, [["tools", SEVEN], ["keys", ALL_KEYS]]);
    assert.equal(r.inputSize, 7);
    ORDER.forEach((label, i) => same(r.inputRow(i), toolRow(label), `position ${i} is ${label}`));
  });

  test("all keys: decisions, both projections, both filtered projections and the trace to e2", (t) => {
    const keys: Binding = ["keys", ALL_KEYS];
    const wm = new ExpressionWork();
    const w = ran(W, [["tools", SEVEN], keys], wm);
    // §11 table: r false, e true, e2 true, s true, t true, u false, b false.
    assert.deepEqual(decisions(w), [false, true, true, true, true, false, false]);
    assert.deepEqual(labelsAt(ORDER, kept(w)), ["e", "e2", "s", "t"]);
    // M runs all 12 occurrences on every row: 7 × 12 = 84.
    assert.equal(wm.executed, 84);
    assert.equal(wm.checked, 0, "no checking on a run");
    report(t, "where M, all keys", wm, w);

    const am = new ExpressionWork();
    const a = ran(PA, [["tools", SEVEN], keys], am);
    expectAnswers(a, ORDER, [
      [null, ["r", "u", "b"]],
      [[null], ["s"]],
      [[""], ["t"]],
      [["ship"], ["e"]],
      [["unmapped"], ["e2"]],
    ]);
    // Hits e, e2, s, t run 1 + 18; misses r, u, b run 1 + 14: 76 + 45 = 121.
    assert.equal(am.executed, 121);
    expectDigest(a, 77, DIGEST.answerAll);
    report(t, "project answer, all rows", am, a);

    const dm = new ExpressionWork();
    const d = ran(PD, [["tools", SEVEN], keys], dm);
    expectDisplays(d, ORDER, [["", ["t"]], ["non-text", ["s"]], ["ship", ["e"]], ["unmapped", ["r", "e2", "u", "b"]]]);
    // Hits run 1 + 22, misses 1 + 16: 92 + 51 = 143.
    assert.equal(dm.executed, 143);
    expectDigest(d, 73, DIGEST.displayAll);

    // The where result is the relation argument of the same checked projections.
    const keptOrder = positionsOf(["e", "e2", "s", "t"]);
    same(w.result, relation(["e", "e2", "s", "t"]));
    const ka = ran(PA, [["tools", w.result], keys]);
    expectAnswers(ka, keptOrder, [[[null], ["s"]], [[""], ["t"]], [["ship"], ["e"]], [["unmapped"], ["e2"]]]);
    expectDigest(ka, 75, DIGEST.answerKept);
    const kdm = new ExpressionWork();
    const kd = ran(PD, [["tools", w.result], keys], kdm);
    expectDisplays(kd, keptOrder, [["", ["t"]], ["non-text", ["s"]], ["ship", ["e"]], ["unmapped", ["e2"]]]);
    // D in its record runs 4 × 23 = 92 over the four kept rows.
    assert.equal(kdm.executed, 92);
    // The display set and its digest do not change.
    expectDigest(kd, 73, DIGEST.displayAll);
    same(kd.result, d.result);

    // Trace "unmapped": kept position 1, then original position 2, which is e2. Position 1 is e.
    assert.deepEqual(contributors(kd)[3], [1]);
    assert.equal(kept(w)[1], 2);
    same(kd.inputRow(1), toolRow("e2"));
    same(w.inputRow(2), toolRow("e2"));
    same(w.inputRow(1), toolRow("e"));
    same(kd.input, w.result);
    assert.equal(kd.input, w.result, "the bound input is the supplied Value itself");
  });

  test("{m}: only e and e2 pass; two display rows survive filtering", () => {
    const keys: Binding = ["keys", ONLY_M];
    const w = ran(W, [["tools", SEVEN], keys]);
    assert.deepEqual(decisions(w), [false, true, true, false, false, false, false]);
    const a = ran(PA, [["tools", SEVEN], keys]);
    expectAnswers(a, ORDER, [[null, ["r", "s", "t", "u", "b"]], [["ship"], ["e"]], [["unmapped"], ["e2"]]]);
    const d = ran(PD, [["tools", SEVEN], keys]);
    expectDisplays(d, ORDER, [["ship", ["e"]], ["unmapped", ["r", "e2", "s", "t", "u", "b"]]]);
    expectDigest(d, 61, DIGEST.displayM);
    const keptOrder = positionsOf(["e", "e2"]);
    const kd = ran(PD, [["tools", w.result], keys]);
    expectDisplays(kd, keptOrder, [["ship", ["e"]], ["unmapped", ["e2"]]]);
    expectDigest(kd, 61, DIGEST.displayM);
    const ka = ran(PA, [["tools", w.result], keys]);
    expectAnswers(ka, keptOrder, [[["ship"], ["e"]], [["unmapped"], ["e2"]]]);
  });

  test("no keys: all seven fail; one row apiece with seven contributors; empty after filtering", () => {
    const keys: Binding = ["keys", NO_KEYS];
    const w = ran(W, [["tools", SEVEN], keys]);
    assert.deepEqual(decisions(w), [false, false, false, false, false, false, false]);
    assert.deepEqual(kept(w), []);
    const a = ran(PA, [["tools", SEVEN], keys]);
    expectAnswers(a, ORDER, [[null, [...ORDER]]]);
    expectDigest(a, 50, DIGEST.answerNoKeys);
    const d = ran(PD, [["tools", SEVEN], keys]);
    expectDisplays(d, ORDER, [["unmapped", [...ORDER]]]);
    const ka = ran(PA, [["tools", w.result], keys]);
    const kd = ran(PD, [["tools", w.result], keys]);
    assert.deepEqual(contributors(ka), []);
    assert.deepEqual(contributors(kd), []);
    expectDigest(ka, 48, DIGEST.answerNoRows);
    expectDigest(kd, 45, DIGEST.displayNoRows);
    same(w.result, NO_TOOLS);
  });

  test("no input rows: empty under every key set; an omitted tools binding is invalid", () => {
    for (const keys of [ALL_KEYS, ONLY_M, NO_KEYS]) {
      const w = ran(W, [["tools", NO_TOOLS], ["keys", keys]]);
      assert.deepEqual(decisions(w), []);
      assert.deepEqual(kept(w), []);
      assert.equal(w.resultSize, 0);
      const a = ran(PA, [["tools", NO_TOOLS], ["keys", keys]]);
      const d = ran(PD, [["tools", NO_TOOLS], ["keys", keys]]);
      assert.deepEqual(contributors(a), []);
      expectDigest(a, 48, DIGEST.answerNoRows);
      expectDigest(d, 45, DIGEST.displayNoRows);
      assert.deepEqual(inspectValue(a.result).type, set(answerRow), "the schema survives");
    }
    invalidBinding(PA, [["keys", NO_KEYS]], "omitted tools");
    invalidBinding(PA, [["tools", NO_TOOLS]], "omitted keys");
  });

  test("reversed delivery with e and b repeated keeps every decision and contributor", () => {
    const repeated = relation(["e2", "u", "r", "b", "t", "b", "s", "e", "e"]);
    same(repeated, SEVEN, "seven distinct rows");
    for (const keys of [ALL_KEYS, ONLY_M, NO_KEYS]) {
      const bound = (tl: Value): Binding[] => [["keys", keys], ["tools", tl]];
      assert.deepEqual(ran(W, bound(repeated)).links(), ran(W, bound(SEVEN)).links());
      for (const op of [PA, PD]) {
        const x = ran(op, bound(repeated));
        const y = ran(op, bound(SEVEN));
        assert.deepEqual(x.links(), y.links());
        assert.deepEqual(hex(encodeValue(x.result).digest), hex(encodeValue(y.result).digest));
      }
    }
  });

  test("changes to inspected copies, bindings and syntax leave links intact", () => {
    const item = project("tools", rec(["display", D]));
    const decls: ParameterDeclaration[] = [["tools", "relation", set(ticketRow)], ["keys", "value", set(mapping)]];
    const op = checkedOp(item, decls);
    const bindings: Binding[] = [["tools", SEVEN], ["keys", ALL_KEYS]];
    const r = ran(op, bindings);
    const before = r.links();
    // Mutate everything the caller holds or was handed.
    (item[1] as unknown[])[0] = "keys";
    item[2] = ["literal", TRUE];
    (decls[0] as unknown as unknown[])[2] = { kind: "bool" };
    decls.pop();
    (bindings[0] as unknown as unknown[])[1] = NO_TOOLS;
    bindings.pop();
    const links = r.links();
    assert.ok(links.kind === "project");
    links.contributors[3]!.push(99);
    links.contributors.pop();
    const listed = r.bindings();
    listed[0]![1] = NO_TOOLS;
    listed.pop();
    const shape = operationType(op) as unknown as { of: { fields: unknown[] } };
    shape.of.fields.pop();
    (inspectValue(r.result).value as unknown[]).pop();
    assert.deepEqual(r.links(), before);
    assert.deepEqual(operationType(op), set(displayRow));
    // Declarations are kept in name order: keys, then tools.
    assert.deepEqual(r.bindings().map(([name]) => name), ["keys", "tools"]);
    same(r.bindings()[1]![1], SEVEN);
    same(r.bindings()[0]![1], ALL_KEYS);
    same(r.input, SEVEN);
    assert.equal(r.resultSize, 4);
    // The checked operation still runs as checked.
    const again = ran(op, [["tools", SEVEN], ["keys", ALL_KEYS]]);
    assert.deepEqual(again.links(), before);
    assert.equal(again.operation, op);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §8 static refusals, bindings and digests in scope

describe("static refusals and bindings", () => {
  const numRow = record(["v", num]);
  const numDecls: ParameterDeclaration[] = [["A", "relation", set(numRow)]];

  test("a Text predicate and a scalar projection are invalid-program, even unused or empty", () => {
    invalidProgram(where("tools", field(field(row, "result"), 0)), DECLS, "Text predicate");
    invalidProgram(where("tools", txt("x")), DECLS, "Text literal predicate");
    invalidProgram(project("tools", field(field(row, "result"), 0)), DECLS, "scalar projection");
    invalidProgram(project("tools", lit(TRUE)), DECLS, "Bool projection");
    invalidProgram(project("tools", someOf(row)), DECLS, "Option projection");
    invalidProgram(project("A", field(row, "v")), numDecls, "Number projection");
    invalidProgram(where("A", field(row, "v")), numDecls, "Number predicate");
  });

  test("roster: a value tests membership; a relation is not a value; a value is not a relation", () => {
    const signer = record(["signer", key]);
    const A = make(set(record(["author", key])), [[["author", K(1)]], [["author", K(2)]]]);
    const roster = make(set(signer), [[["signer", K(1)]]]);
    const test = bin("member", rec(["signer", field(row, "author")]), param("roster"));
    const asValue: ParameterDeclaration[] = [["A", "relation", set(record(["author", key]))], ["roster", "value", set(signer)]];
    const asRelation: ParameterDeclaration[] = [["A", "relation", set(record(["author", key]))], ["roster", "relation", set(signer)]];
    const r = ran(checkedOp(where("A", test), asValue), [["A", A], ["roster", roster]]);
    assert.deepEqual(decisions(r), [true, false], "K precedes J; only K");
    same(r.result, make(set(record(["author", key])), [[["author", K(1)]]]));
    invalidProgram(where("A", test), asRelation, "a relation parameter in an expression");
    invalidProgram(where("roster", lit(TRUE)), asValue, "a value of type Set(R) as a relation operand");
    invalidProgram(project("roster", row), asValue, "a value as a projected relation");
  });

  test("malformed items and operands are invalid-program", () => {
    for (const [item, label] of [
      ["where", "not an array"],
      [[], "empty item"],
      [["where", ["A"]], "short"],
      [["where", ["A"], lit(TRUE), lit(TRUE)], "long"],
      [["Where", ["A"], lit(TRUE)], "case-sensitive tag"],
      [["filter", ["A"], lit(TRUE)], "unknown tag"],
      [["where", "A", lit(TRUE)], "bare name operand"],
      [["where", [], lit(TRUE)], "empty operand"],
      [["where", ["A", "rows", "x"], lit(TRUE)], "three-item operand"],
      [["where", [1], lit(TRUE)], "non-Text name"],
      [["where", ["B"], lit(TRUE)], "unknown name"],
      [["where", [""], lit(TRUE)], "empty name"],
      [["where", ["A", 0], lit(TRUE)], "malformed instruction operand"],
      [["where", ["A"], ["where", ["A"], lit(TRUE)]], "an instruction as an expression"],
      [["where", ["A"], param("A")], "a relation parameter as a value"],
    ] as [unknown, string][]) {
      invalidProgram(item, numDecls, label);
    }
    invalidProgram(where("A", lit(TRUE)), [["A", "relation", set(numRow)], ["A", "value", bool]], "duplicate names");
    invalidProgram(where("A", lit(TRUE)), [["A", "relation", set(num)]], "a scalar row type");
  });

  test("deferred operands still require two nonempty Text names", () => {
    for (const operand of [["earlier", ""], ["", "rows"], ["\ud800", "rows"], ["earlier", "\udfff"]]) {
      invalidProgram(["where", operand, lit(TRUE)], numDecls);
    }
  });

  test("other instructions, earlier-instruction operands and deferred forms are Unimplemented", () => {
    for (const tag of ["values", "summarize", "read", "probe", "discover", "correct", "call"]) {
      assert.throws(() => checkOperation([tag, ["A"], lit(TRUE)], numDecls), Unimplemented, tag);
    }
    // Slice 3.59 implements union (docs/alg2/3-59-union.md). Its second item must be a relation
    // operand, so this form is malformed; the two-operand form checks.
    invalidProgram(["union", ["A"], lit(TRUE)], numDecls, "union with an expression");
    // Slice 3.61 implements walk (docs/alg2/3-61-reach.md): the same malformed second item.
    invalidProgram(["walk", ["A"], lit(TRUE)], numDecls, "walk with an expression");
    assert.ok(checkOperation(["union", ["A"], ["A"]], numDecls).ok);
    // Slice 3.6 implements match. Its arity is six, so this three-item form is malformed.
    invalidProgram(["match", ["A"], lit(TRUE)], numDecls, "match with three items");
    // Slice 3.7 implements join. Its arity is five, so this three-item form is malformed.
    invalidProgram(["join", ["A"], lit(TRUE)], numDecls, "join with three items");
    // Slice 3.8 implements attach. Its arity is five, so this three-item form is malformed.
    invalidProgram(["attach", ["A"], lit(TRUE)], numDecls, "attach with three items");
    // Slice 3.10 implements expand. A Bool is not an Option, a Set or a List.
    invalidProgram(["expand", ["A"], lit(TRUE)], numDecls, "expand of a Bool");
    assert.throws(() => checkOperation(["where", ["earlier", "rows"], lit(TRUE)], numDecls), Unimplemented);
    // Superseded deferral (docs/alg2/3-52-collection-items.md): the typed empty List projects now.
    assert.ok(checkOperation(project("A", rec(["l", ["list", num, []]])), numDecls).ok);
    // Slice 3.13 implements add (docs/alg2/3-13-sensors.md): this filter now checks.
    assert.ok(checkOperation(where("A", bin("eq", ["add", field(row, "v"), field(row, "v")], field(row, "v"))), numDecls).ok);
    // Superseded deferral (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of two Numbers is a
    // type fault now. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): so is occurrence of two Numbers.
    invalidProgram(where("A", ["prefix", field(row, "v"), field(row, "v")]), numDecls);
    invalidProgram(where("A", ["occurrence", field(row, "v"), field(row, "v")]), numDecls);
  });

  test("an empty input with a wrong schema, missing, extra and wrong unused bindings are invalid-binding", () => {
    const op = checkedOp(where("A", lit(TRUE)), [...numDecls, ["unused", "value", bool]]);
    const empty = make(set(numRow), []);
    const good: Binding[] = [["A", empty], ["unused", TRUE]];
    ran(op, good);
    invalidBinding(op, [["A", make(set(record(["v", time])), [])], ["unused", TRUE]], "empty input, wrong schema");
    invalidBinding(op, [["A", make(set(record(["w", num])), [])], ["unused", TRUE]], "empty input, wrong field name");
    invalidBinding(op, [["A", empty]], "missing unused");
    invalidBinding(op, [["unused", TRUE]], "missing relation");
    invalidBinding(op, [...good, ["extra", TRUE]], "extra");
    invalidBinding(op, [["A", empty], ["A", empty]], "duplicate");
    invalidBinding(op, [["A", empty], ["unused", make(text, T("x"))]], "wrong unused argument");
    invalidBinding(op, [["A", empty], ["unused", TRUE], ["unused", TRUE]], "duplicate unused");
    invalidBinding(op, [["A", empty], ["unused"]] as unknown as Binding[], "malformed entry");
  });

  test("an empty result and one empty record have the two typed-bytes §2 digests", () => {
    // typed-bytes.md §2: no rows, 35 octets; one empty row, 36 octets.
    const op = checkedOp(project("A", rec()), numDecls);
    assert.deepEqual(operationType(op), set(record()));
    const empty = ran(op, [["A", make(set(numRow), [])]]);
    const encodedEmpty = encodeValue(empty.result);
    assert.equal(encodedEmpty.bytes.length, 35);
    assert.equal(hex(encodedEmpty.digest), "6afb32716ab2541ad3bbfbe02368a42e7c90d31c5b7115f67de1f123e8b470cf");
    assert.deepEqual(contributors(empty), []);
    // relations.md §2: [1,1,2] leaves two distinct rows, both projecting to the one empty record.
    const one = ran(op, [["A", make(set(numRow), [[["v", N(1)]], [["v", N(1)]], [["v", N(2)]]])]]);
    const encodedOne = encodeValue(one.result);
    assert.equal(encodedOne.bytes.length, 36);
    assert.equal(hex(encodedOne.digest), "6b941ba86a4c564f31b626b57c7f37f1c1cd3ae8be38aace78bad25d23a9f4b0");
    assert.deepEqual(contributors(one), [[0, 1]]);
  });

  test("tuple input and output; exact rational order", () => {
    // Rows (Number, Text) ordered by position 0 first: -1/2, 1/3, 1/2, 2/3.
    const pair = tuple(num, text);
    const A = make(set(pair), [[N(2, 3), T("a")], [N(1, 3), T("b")], [N(-1, 2), T("b")], [N(1, 2), T("a")]]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(pair)]];
    const swap = checkedOp(project("A", tup(field(row, 1), field(row, 0))), decls);
    assert.deepEqual(operationType(swap), set(tuple(text, num)));
    const r = ran(swap, [["A", A]]);
    // Positions 0–3 hold (-1/2,b), (1/3,b), (1/2,a), (2/3,a). Swapped and ordered:
    // (a,1/2) from 2, (a,2/3) from 3, (b,-1/2) from 0, (b,1/3) from 1.
    assert.deepEqual(shown(r.result), [[T("a"), N(1, 2)], [T("a"), N(2, 3)], [T("b"), N(-1, 2)], [T("b"), N(1, 3)]]);
    assert.deepEqual(contributors(r), [[2], [3], [0], [1]]);
    const text1 = ran(checkedOp(project("A", tup(field(row, 1))), decls), [["A", A]]);
    assert.deepEqual(contributors(text1), [[2, 3], [0, 1]], "a from 1/2 and 2/3, then b from -1/2 and 1/3");
    // Exact rationals: v ≥ 1/2 keeps 1/2 and 2/3 but not 1/3, even though 1/3 and 1/2 are close.
    const half = make(num, N(1, 2));
    const atLeast = ran(checkedOp(where("A", bin("ge", field(row, 0), lit(half))), decls), [["A", A]]);
    assert.deepEqual(decisions(atLeast), [false, false, true, true]);
  });

  test("a bad binding wins over a later stop; a stop on a later row returns nothing", (t) => {
    const y = 1n << 8192n;
    const numRow2 = record(["v", num]);
    const big = make(num, N(1n, y));
    const A = make(set(numRow2), [[["v", N(0)]], [["v", N(1)]], [["v", N(y)]]]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(numRow2)], ["unused", "value", bool]];
    const op = checkedOp(where("A", bin("eq", field(row, "v"), lit(big))), decls);
    // Rows 0 and 1 compare within the width guard. y/1 against 1/y needs 1025 × 1025 units.
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", A], ["unused", TRUE]], m), ExecutionLimit);
    // Four occurrences per row (eq, field, row and literal); the third row stops inside its comparison.
    assert.equal(m.executed, 12);
    report(t, "stop on the third row", m);
    invalidBinding(op, [["A", A], ["unused", make(text, T("x"))]], "the bad binding wins");
    invalidBinding(op, [["A", A]], "the missing binding wins");
    // Without the last row the same operation succeeds.
    const two = ran(op, [["A", make(set(numRow2), [[["v", N(0)]], [["v", N(1)]]])], ["unused", TRUE]]);
    assert.deepEqual(decisions(two), [false, false]);
  });

  test("forged handles and host errors", () => {
    const forged = Object.create(CheckedOperation.prototype) as CheckedOperation;
    assert.throws(() => runOperation(forged, []), TypeError);
    assert.throws(() => operationType(forged), TypeError);
    const runForged = Object.create(OperationRun.prototype) as OperationRun;
    assert.throws(() => runForged.links(), TypeError);
    const op = checkedOp(where("A", lit(TRUE)), numDecls);
    const fake = Object.create(Value.prototype) as Value;
    assert.throws(() => runOperation(op, [["A", fake]]), TypeError);
    assert.throws(() => runOperation(op, [["A", make(set(numRow), [])]], {} as ExpressionWork), TypeError);
    assert.throws(() => checkOperation(where("A", lit(TRUE)), numDecls, {} as ExpressionWork), TypeError);
    const boom = new Error("host");
    const item: unknown[] = ["where", ["A"]];
    Object.defineProperty(item, 2, { get: () => { throw boom; }, enumerable: true });
    assert.throws(() => checkOperation(item, numDecls), (e) => e === boom);
    const bindings: unknown[] = [];
    Object.defineProperty(bindings, 0, { get: () => { throw boom; }, enumerable: true });
    assert.throws(() => runOperation(op, bindings as Binding[]), (e) => e === boom);
    const r = ran(op, [["A", make(set(numRow), [[["v", N(1)]]])]]);
    assert.throws(() => r.inputRow(1), RangeError);
    assert.throws(() => r.resultRow(-1), RangeError);
  });

  test("each operation field is read once per appearance", () => {
    let reads = 0;
    const item: unknown[] = [];
    for (const [i, v] of [["where"], ["A"], lit(TRUE)].entries()) {
      Object.defineProperty(item, i, { get: () => { reads += 1; return i === 0 ? v[0] : v; }, enumerable: true });
    }
    checkedOp(item, numDecls);
    assert.equal(reads, 3);
  });
});

// ---------------------------------------------------------------------------------------------
// Work and local limits

const idRow = record(["id", time]);
const ids = (n: number) => make(set(idRow), Array.from({ length: n }, (_, i) => [["id", Tm(i)]]));
const idDecls = (extra: ParameterDeclaration[] = []): ParameterDeclaration[] => [["A", "relation", set(idRow)], ...extra];
const flags = (n: number, value = true) => make(list(bool), Array.from({ length: n }, () => B(value)));
const bools = (n: number): Ty => tuple(...Array.from({ length: n }, () => bool));

describe("work and local limits", () => {
  test("4,096 rows: every group, at most 65,536 whole-row comparisons; filtering by a constant", (t) => {
    const pairRow = record(["id", time], ["value", time]);
    // value = 37 i mod 64: 64 repeated values, scrambled across the ids.
    const valueOf = (i: number) => (37 * i) % 64;
    const A = make(set(pairRow), Array.from({ length: 4096 }, (_, i) => [["value", Tm(valueOf(i))], ["id", Tm(i)]]));
    const decls: ParameterDeclaration[] = [["A", "relation", set(pairRow)]];
    const m = new ExpressionWork();
    const r = ran(checkedOp(project("A", rec(["value", field(row, "value")])), decls), [["A", A]], m);
    // The input is ordered by id, so position i is id i. Group v lists the ids with value v, ascending.
    const expected: number[][] = Array.from({ length: 64 }, () => []);
    for (let i = 0; i < 4096; i += 1) expected[valueOf(i)]!.push(i);
    assert.deepEqual(contributors(r), expected);
    assert.deepEqual(shown(r.result), Array.from({ length: 64 }, (_, v) => [["value", Tm(v)]]));
    // A merge sort of 4,096 needs at most 4,096 × 12 − 4,096 + 1 = 45,057; coalescing 4,095 more.
    assert.ok(m.values.comparisons <= 45_057 + 4_095, `${m.values.comparisons} comparisons`);
    assert.ok(m.values.comparisons <= 65_536);
    // Three occurrences per row: record, field, row.
    assert.equal(m.executed, 3 * 4096);
    report(t, "project 4,096 rows", m, r);

    const fm = new ExpressionWork();
    const f = ran(checkedOp(where("A", lit(TRUE)), decls), [["A", A]], fm);
    assert.equal(f.resultSize, 4096);
    assert.ok(decisions(f).every((d) => d));
    assert.equal(fm.values.comparisons, 0, "a filter does not compare rows");
    assert.equal(fm.executed, 4096);
    same(f.result, A);
    report(t, "where true over 4,096 rows", fm, f);

    // Binding checks the declared type, never the rows: equal work on empty and full input.
    const op = checkedOp(where("A", lit(TRUE)), decls);
    const em = new ExpressionWork();
    const full = new ExpressionWork();
    ran(op, [["A", make(set(pairRow), [])]], em);
    ran(op, [["A", A]], full);
    assert.equal(em.values.typeChecks, full.values.typeChecks);
    assert.equal(em.lookups, full.lookups);
    assert.equal(em.values.octets, full.values.octets);
    // Set, record, two Times: 4 type-node visits; one name lookup.
    assert.equal(full.values.typeChecks, 4);
    assert.equal(full.lookups, 1);
  });

  test("an oversized binding count is refused with zero entry reads", () => {
    const op = checkedOp(where("A", lit(TRUE)), idDecls());
    let reads = 0;
    const entry = () => { reads += 1; return ["A", ids(0)]; };
    const bindings: unknown[] = [];
    Object.defineProperty(bindings, 0, { get: entry, enumerable: true });
    Object.defineProperty(bindings, 1, { get: entry, enumerable: true });
    invalidBinding(op, bindings as Binding[]);
    assert.equal(reads, 0);
  });

  test("an empty relation of tuples of 65,533 Bools filters by true at exactly 65,536 nodes", (t) => {
    const type = set(bools(65_533));
    const decls: ParameterDeclaration[] = [["A", "relation", type]];
    const m = new ExpressionWork();
    const op = checkedOp(where("A", lit(TRUE)), decls, m);
    // Set + tuple + 65,533 Bools: 65,535 declaration nodes, and nothing for the borrowed row type.
    assert.equal(m.declarationNodes, 65_535);
    const rm = new ExpressionWork();
    const r = ran(op, [["A", make(type, [])]], rm);
    // The empty Set: 65,535 type nodes and one payload node.
    assert.equal(r.resultNodes, 65_536);
    assert.equal(r.resultSize, 0);
    report(t, "where true over the empty Set of 65,533-Bool tuples", rm, r);
  });

  test("even an empty projected Set needs a payload node beyond its schema", () => {
    // R has 32,767 nodes. Set((R,R)) has 65,536 type nodes before its payload.
    const relation = set(tuple(...Array<Ty>(32_766).fill(bool)));
    const decls: ParameterDeclaration[] = [["A", "relation", relation]];
    const empty: Binding[] = [["A", make(relation, [])]];
    const tooLarge = checkedOp(project("A", tup(row, row)), decls);
    invalidBinding(tooLarge, []);
    assert.throws(() => runOperation(tooLarge, empty), ExecutionLimit);
    // One more type node exceeds the schema limit at check time.
    assert.throws(() => checkOperation(project("A", tup(row, row, lit(TRUE))), decls), ExecutionLimit);
    const smaller = set(tuple(...Array<Ty>(32_765).fill(bool)));
    const fits = checkedOp(project("A", tup(row, row, lit(TRUE))), [["A", "relation", smaller]]);
    const result = ran(fits, [["A", make(smaller, [])]]);
    assert.equal(result.resultNodes, 65_536);
    assert.deepEqual(contributors(result), []);
  });

  test("a one-field projection of a 65,529-flag parameter from two rows fits; 65,530 stops", (t) => {
    const op = checkedOp(project("A", rec(["f", param("p")])), idDecls([["p", "value", list(bool)]]));
    assert.deepEqual(operationType(op), set(record(["f", list(bool)])));
    const m = new ExpressionWork();
    const r = ran(op, [["A", ids(2)], ["p", flags(65_529)]], m);
    // Set, record, List, Bool: 4 type nodes. Set, record, List and 65,529 flags: 65,532 payload.
    assert.equal(r.resultNodes, 4 + 65_532);
    assert.deepEqual(contributors(r), [[0, 1]]);
    // Each row: record, List, Bool types (3) and record, List, flags (65,531) payload.
    assert.equal(m.constructedNodes, 2 * (3 + 65_531));
    report(t, "project 65,529 flags", m, r);
    // One more flag: each row is 65,536 and fits, the coalesced Set would be 65,537.
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(2)], ["p", flags(65_530)]], stop), ExecutionLimit);
    assert.equal(stop.constructedNodes, 2 * (3 + 65_532));
  });

  test("a one-field projection of a depth-126 parameter reaches 128 levels; depth 127 stops while checking", () => {
    const nested = (depth: number): Ty => (depth === 1 ? bool : option(nested(depth - 1)));
    const nestedValue = (depth: number): unknown => (depth === 1 ? B(true) : some(nestedValue(depth - 1)));
    const op = checkedOp(project("A", rec(["v", param("p")])), idDecls([["p", "value", nested(126)]]));
    let levels = 0;
    for (let ty: Ty | undefined = operationType(op); ty !== undefined;) {
      levels += 1;
      ty = ty.kind === "set" || ty.kind === "option" ? ty.of : ty.kind === "record" ? ty.fields[0]?.[1] : undefined;
    }
    assert.equal(levels, 128);
    const r = ran(op, [["A", ids(1)], ["p", make(nested(126), nestedValue(126))]]);
    assert.deepEqual(contributors(r), [[0]]);
    assert.throws(() => checkOperation(project("A", rec(["v", param("p")])), idDecls([["p", "value", nested(127)]])), ExecutionLimit);
    // The expression alone, a record of depth 128, still checks.
    assert.ok(checkExpression(rec(["v", param("p")]), idRow, [["p", "value", nested(127)]]).ok);
  });

  test("1,024 rows spend exactly the executed allowance; one more row stops", (t) => {
    // and(E,E) nine times from true: 2^10 − 1 = 1,023 occurrences; negated, 1,024.
    const item = where("A", ["not", doubled(lit(TRUE), 9)]);
    const cm = new ExpressionWork();
    const op = checkedOp(item, idDecls(), cm);
    assert.equal(cm.checked, 1024);
    const m = new ExpressionWork();
    const r = ran(op, [["A", ids(1024)]], m);
    assert.equal(m.executed, MAX_OPERATION_STEPS);
    assert.equal(MAX_OPERATION_STEPS, 1024 * 1024);
    assert.ok(decisions(r).every((d) => !d));
    assert.equal(r.resultSize, 0);
    report(t, "1,024 × 1,024 occurrences", m, r);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(1025)]], stop), ExecutionLimit);
    assert.equal(stop.executed, MAX_OPERATION_STEPS, "stopped with the allowance spent");
    // A shared meter gives each run a fresh allowance and keeps counting.
    const shared = new ExpressionWork();
    ran(op, [["A", ids(1024)]], shared);
    ran(op, [["A", ids(1024)]], shared);
    assert.equal(shared.executed, 2 * MAX_OPERATION_STEPS);
    assert.throws(() => runOperation(op, [["A", ids(1025)]], shared), ExecutionLimit);
    assert.equal(shared.executed, 3 * MAX_OPERATION_STEPS);
  });

  test("1,024 rows spend exactly the component allowance on list equality; one more row stops", (t) => {
    // Two independently built lists of 1,023 flags. Each equality visits the list and its 1,023
    // elements: 1,024 components per row.
    const decls = idDecls([["p", "value", list(bool)], ["q", "value", list(bool)]]);
    const op = checkedOp(where("A", bin("eq", param("p"), param("q"))), decls);
    const lists = (): Binding[] => [["p", flags(1023)], ["q", flags(1023)]];
    const m = new ExpressionWork();
    const r = ran(op, [["A", ids(1024)], ...lists()], m);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(MAX_OPERATION_COMPONENTS, 1024 * 1024);
    assert.equal(m.values.comparisons, 1024);
    assert.equal(r.resultSize, 1024);
    report(t, "1,024 list equalities", m, r);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(1025)], ...lists()], stop), ExecutionLimit);
    assert.equal(stop.values.components, MAX_OPERATION_COMPONENTS, "stopped with the allowance spent");
    const shared = new ExpressionWork();
    ran(op, [["A", ids(1024)], ...lists()], shared);
    ran(op, [["A", ids(1024)], ...lists()], shared);
    assert.equal(shared.values.components, 2 * MAX_OPERATION_COMPONENTS);
    assert.throws(() => runOperation(op, [["A", ids(1025)], ...lists()], shared), ExecutionLimit);
    assert.equal(shared.values.components, 3 * MAX_OPERATION_COMPONENTS);
  });

  test("project two rows: the evaluations spend every component visit and sorting stops", (t) => {
    const decls = idDecls([["p", "value", list(bool)], ["q", "value", list(bool)]]);
    // 2^9 = 512 equalities per row, each 1,024 components: 524,288 per row, 1,048,576 for two.
    const op = checkedOp(project("A", rec(["b", doubled(bin("eq", param("p"), param("q")), 9)])), decls);
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(2)], ["p", flags(1023)], ["q", flags(1023)]], m), ExecutionLimit);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    // Each row: record + 512 × 3 + 511 conjunctions = 2,048 occurrences.
    assert.equal(m.executed, 2 * 2048);
    // 1,024 equalities ran; the first row comparison counted and stopped at its first component.
    assert.equal(m.values.comparisons, 1025);
    report(t, "project two rows, stopped", m);
    // One row needs no row comparison and fits.
    const one = ran(op, [["A", ids(1)], ["p", flags(1023)], ["q", flags(1023)]]);
    assert.deepEqual(contributors(one), [[0]]);
  });

  test("coalescing cannot spend the component visits already used by sorting", () => {
    // Per row, 512 × 1,023 + 511 visits leave two visits for the entire sort.
    const big = lit(flags(1022));
    const small = lit(flags(510));
    const predicate = bin("and", doubled(bin("eq", big, lit(flags(1022))), 9), bin("eq", small, lit(flags(510))));
    const op = checkedOp(project("A", rec(["b", predicate])), idDecls());
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(2)]], m), ExecutionLimit);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    // Two sets of 513 equalities, one comparison to sort, one attempted to coalesce.
    assert.equal(m.values.comparisons, 2 * 513 + 2);
  });

  test("membership uses the run allowance and a stopped run leaves the meter reusable", () => {
    const member = bin("member", lit(flags(1023)),
      lit(make(set(list(bool)), [Array.from({ length: 1023 }, () => B(true))])));
    const op = checkedOp(where("A", member), idDecls());
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(1025)]], m), ExecutionLimit);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(compareValues(TRUE, TRUE, m.values).ok, true);
    assert.equal(ran(op, [["A", ids(1)]], m).resultSize, 1);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS + 1 + 1024);
  });

  test("standalone runExpression keeps no component allowance", () => {
    // 1,025 list equalities of 1,024 components exceed the operation allowance and still run.
    const decls: ParameterDeclaration[] = [["p", "value", list(bool)], ["q", "value", list(bool)]];
    const eq = bin("eq", param("p"), param("q"));
    const e = checkExpression(bin("and", doubled(eq, 10), eq), undefined, decls);
    assert.ok(e.ok);
    const m = new ExpressionWork();
    const r = runExpression(e.expression, undefined, [["p", flags(1023)], ["q", flags(1023)]], m);
    assert.ok(r.ok);
    assert.equal(m.values.components, 1025 * 1024);
  });
});

// ---------------------------------------------------------------------------------------------
// Gaps found in the 3.5 review (docs/alg2/3-6-match.md, "Evidence for merge" 5)

describe("3.5 review gaps", () => {
  test("where over 1,024 rows comparing two Some(List(Bool)) of 1,022 flags fits exactly; 1,025 stops", (t) => {
    const some1022 = () => make(option(list(bool)), some(Array.from({ length: 1022 }, () => B(true))));
    const decls = idDecls([["p", "value", option(list(bool))], ["q", "value", option(list(bool))]]);
    const op = checkedOp(where("A", bin("eq", param("p"), param("q"))), decls);
    const args = (): Binding[] => [["p", some1022()], ["q", some1022()]];
    // Each comparison visits the Option, the List and 1,022 flags: 1,024 components.
    const m = new ExpressionWork();
    const r = ran(op, [["A", ids(1024)], ...args()], m);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(r.resultSize, 1024);
    report(t, "1,024 Some(List) equalities", m, r);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(1025)], ...args()], stop), ExecutionLimit);
    assert.equal(stop.values.components, MAX_OPERATION_COMPONENTS);
  });

  test("reused where and project results wrapped in some cost what equal rebuilt sets cost", () => {
    const keys: Binding = ["keys", ALL_KEYS];
    const w = ran(W, [["tools", SEVEN], keys]);
    const a = ran(PA, [["tools", SEVEN], keys]);
    const rebuiltW = relation(["e", "e2", "s", "t"]);
    const rebuiltA = make(set(answerRow), [answerInput(null), answerInput([null]), answerInput([""]), answerInput(["ship"]), answerInput(["unmapped"])]);
    same(w.result, rebuiltW);
    same(a.result, rebuiltA);
    for (const [reused, rebuilt, type, nodes] of [[w.result, rebuiltW, tools, w.resultNodes], [a.result, rebuiltA, set(answerRow), a.resultNodes]] as const) {
      const wrap = checkExpression(someOf(param("s")), undefined, [["s", "value", type]]);
      assert.ok(wrap.ok);
      const x = new ExpressionWork();
      const y = new ExpressionWork();
      assert.ok(runExpression(wrap.expression, undefined, [["s", reused]], x).ok);
      assert.ok(runExpression(wrap.expression, undefined, [["s", rebuilt]], y).ok);
      assert.equal(x.constructedNodes, y.constructedNodes);
      // The Option type node and its payload node around the Set.
      assert.equal(x.constructedNodes, nodes + 2);
    }
  });

  test("mutating copies of decisions and kept leaves fresh inspection intact", () => {
    const w = ran(W, [["tools", SEVEN], ["keys", ALL_KEYS]]);
    const before = w.links();
    const d = decisions(w);
    const k = kept(w);
    d[0] = true;
    d.pop();
    k[0] = 0;
    k.push(6);
    assert.deepEqual(decisions(w), [false, true, true, true, true, false, false]);
    assert.deepEqual(kept(w), [1, 2, 3, 4]);
    assert.deepEqual(w.links(), before);
  });
});
