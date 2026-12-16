// Slice 3.8 (docs/alg2/3-8-attach.md): attach at most one right row to every left row. A miss
// gives None, a singleton gives Some of the whole right row, and the first requested group of
// two or more distinct right rows refuses the whole operation `ambiguous`.
//
// Expected rows, positions, keys, groups, projections, sizes and digests come from
// vectors/alg2/relations.md §§4 and 14, spec/alg2/07-relations.md §§3 and 6 and the brief. Row
// orders follow the value order of spec/alg2/01-values.md §1 and are derived by hand next to each
// assertion. Every size is derived from the node counting rules of docs/alg2/3-1-typed-keys.md
// and the formula of the brief, not read back from the witness.

import assert from "node:assert/strict";
import { describe, test, type TestContext } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import {
  CheckedOperation,
  checkExpression,
  checkOperation,
  compareValues,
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
const ref: Ty = { kind: "ref" };
const entity: Ty = { kind: "entity" };
const target: Ty = { kind: "target" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const tuple = (...items: Ty[]): Ty => ({ kind: "tuple", items });
/** The row type of an attachment of rows R and S, as 07 §3 names it. */
const attachedRow = (r: Ty, s: Ty): Ty => record(["left", r], ["right", option(s)]);
const attachedOf = (r: Ty, s: Ty): Ty => set(attachedRow(r, s));

const B = (value: boolean): Target => ({ kind: "bool", value });
const N = (numerator: bigint | number, denominator: bigint | number = 1n): Target => ({
  kind: "number",
  numerator: BigInt(numerator),
  denominator: BigInt(denominator),
});
const T = (value: string): Target => ({ kind: "text", value });
const Tm = (microseconds: number | bigint): Target => ({ kind: "time", microseconds: BigInt(microseconds) });
const R = (octet: number): Target => ({ kind: "ref", address: new Uint8Array(32).fill(octet) });
const En = (octet: number): Target => ({ kind: "entity", name: Uint8Array.of(octet) });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });

function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");

type X = unknown[];
const lit = (v: Value): X => ["literal", v];
const row: X = ["row"];
const param = (name: string): X => ["param", name];
const field = (e: unknown, selector: string | number): X => ["field", e, selector];
const rec = (...fields: [string, unknown][]): X => ["record", fields];
const bin = (tag: string, e: unknown, f: unknown): X => [tag, e, f];
const someOf = (e: unknown): X => ["some", e];
const attachOf = (a: string, b: string, e: unknown, f: unknown): X => ["attach", [a], [b], e, f];
const joinOf = (a: string, b: string, e: unknown, f: unknown): X => ["join", [a], [b], e, f];
const project = (name: string, e: unknown): X => ["project", [name], e];
/** and(E,E) n times with shared inputs, starting from e. */
function doubled(e: unknown, n: number): unknown {
  let out = e;
  for (let i = 0; i < n; i += 1) out = bin("and", out, out);
  return out;
}

const TRUE = make(bool, B(true));
const AMBIGUOUS = { ok: false, reason: "ambiguous" } as const;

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
/** The whole refusal: exactly the reason, with no run, rows, key or links beside it. */
function ambiguous(op: CheckedOperation, bindings: readonly Binding[], message?: string, m?: ExpressionWork) {
  const r = runOperation(op, bindings, m);
  assert.deepEqual(r, AMBIGUOUS, message);
  assert.deepEqual(Object.keys(r).sort(), ["ok", "reason"], message);
}
function same(a: Value, b: Value, message?: string) {
  assert.deepEqual(compareValues(a, b), { ok: true, order: "equal" }, message);
}
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));
function report(t: TestContext, name: string, m: ExpressionWork, r?: OperationRun) {
  const sizes = r === undefined
    ? ""
    : ` left ${r.inputSize} right ${r.rightSize} rows ${r.resultSize} result nodes ${r.resultNodes} storage ${json(r.storage())}`;
  t.diagnostic(`${name}:${sizes} ${json(m.toJSON())}`);
}
type AttachLinks = { groups: (number | null)[]; attached: [number, number | null][] };
function links(r: OperationRun): AttachLinks {
  const l = r.links();
  assert.ok(l.kind === "attach");
  return l;
}
/** The right input position attached to each result position, or null for a miss. */
function rights(r: OperationRun): (number | null)[] {
  return links(r).attached.map(([, j]) => j);
}
function contributors(r: OperationRun): number[][] {
  const l = r.links();
  assert.ok(l.kind === "project");
  return l.contributors;
}
function expectDigest(v: Value, octets: number, digest: string, message?: string) {
  const encoded = encodeValue(v);
  assert.equal(encoded.bytes.length, octets, message);
  assert.equal(hex(encoded.digest), digest, message);
}
/** Expanded type nodes of a shown type, one per occurrence: an independent count. */
function typeNodeCount(ty: Ty): number {
  switch (ty.kind) {
    case "option":
    case "list":
    case "set":
      return 1 + typeNodeCount(ty.of);
    case "record":
      return 1 + ty.fields.reduce((n, [, t]) => n + typeNodeCount(t), 0);
    case "tuple":
      return 1 + ty.items.reduce((n, t) => n + typeNodeCount(t), 0);
    default:
      return 1;
  }
}
function typeLevelCount(ty: Ty): number {
  switch (ty.kind) {
    case "option":
    case "list":
    case "set":
      return 1 + typeLevelCount(ty.of);
    case "record":
      return 1 + ty.fields.reduce((n, [, t]) => Math.max(n, typeLevelCount(t)), 0);
    case "tuple":
      return 1 + ty.items.reduce((n, t) => Math.max(n, typeLevelCount(t)), 0);
    default:
      return 1;
  }
}

// ---------------------------------------------------------------------------------------------
// relations.md §§12 and 14: the seven tools and four mappings

const mappingKey = record(["context", option(text)], ["filing", text], ["role", text]);
// Fields in name order: result precedes ticket.
const ticketRow = record(["result", tuple(text, target)], ["ticket", record(["area", option(text)], ["kind", text])]);
const tools = set(ticketRow);
// id precedes mapping.
const mappingRow = record(["id", text], ["mapping", mappingKey]);
const mappings = set(mappingRow);
const DECLS: ParameterDeclaration[] = [["tools", "relation", tools], ["mappings", "relation", mappings]];
const ATTACHED = attachedOf(ticketRow, mappingRow);

const ROWS: Record<string, [unknown, string, string, Target]> = {
  e: [some(T("build")), "subject", "status", T("ship")],
  s: [some(T("desk")), "subject", "verdict", B(false)],
  b: [some(T("build")), "subject", "verdict", T("ship")],
  t: [none, "subject", "verdict", T("")],
  r: [some(T("build")), "reviewer", "status", T("ship")],
  u: [some(T("")), "subject", "verdict", T("review")],
  e2: [some(T("build")), "subject", "status", T("unmapped")],
};
const toolInput = (label: string) => {
  const [area, kind, role, answer] = ROWS[label]!;
  return [["result", [T(role), answer]], ["ticket", [["kind", T(kind)], ["area", area]]]];
};
const toolRow = (label: string) => make(ticketRow, toolInput(label));
const toolSet = (labels: readonly string[]) => make(tools, labels.map(toolInput));
// relations.md §11: r, e, e2, s, t, u, b.
const TOOL_ORDER = ["r", "e", "e2", "s", "t", "u", "b"] as const;

const MAPS: Record<string, [unknown, string, string]> = {
  m: [some(T("build")), "subject", "status"],
  n: [some(T("desk")), "subject", "verdict"],
  p: [none, "subject", "verdict"],
  q: [some(T("build")), "subject", "status"],
};
const mapInput = (label: string) => {
  const [context, filing, role] = MAPS[label]!;
  return [["mapping", [["role", T(role)], ["filing", T(filing)], ["context", context]]], ["id", T(label)]];
};
const mapRow = (label: string) => make(mappingRow, mapInput(label));
const mapSet = (labels: readonly string[]) => make(mappings, labels.map(mapInput));
const keyInput = (context: unknown, filing: string, role: string) =>
  [["context", context], ["filing", T(filing)], ["role", T(role)]];
const keyValue = (context: unknown, filing: string, role: string) => make(mappingKey, keyInput(context, filing, role));
const toolKey = (label: string) => {
  const [area, kind, role] = ROWS[label]!;
  return keyValue(area, kind, role);
};
/** One attached row: a tool and Some of a mapping, or None for null. */
const attachedInput = (tool: string, map: string | null) =>
  [["left", toolInput(tool)], ["right", map === null ? none : some(mapInput(map))]];
const attachedSet = (rows: readonly [string, string | null][]) => make(ATTACHED, rows.map(([t, m]) => attachedInput(t, m)));

// Left: the §9 record, ten occurrences. Right: row.mapping, two occurrences.
const E = rec(
  ["context", field(field(row, "ticket"), "area")],
  ["filing", field(field(row, "ticket"), "kind")],
  ["role", field(field(row, "result"), 0)],
);
const F = field(row, "mapping");
const ATTACH = checkedOp(attachOf("tools", "mappings", E, F), DECLS);

const DIGEST = {
  npq: "b51e6942084d8c453a598e45c75af2a02843d63dba28dd39959dc0f76e47cb39",
  mnp: "ad57ddbe76ab5350d1b23cf91a276a1fd9f8f231a090d70eb4779c02a31125f1",
  noMaps: "e6f3eec7b99a1f75200077dcda5d683fea7c5fe58d89cb4e5da15e93976fb555",
  noTools: "e09f5b79cccdec563ee5b9b33e1e577d7783a73e00c14657d4c12a4c17507121",
  rstub: "700dfcc3057e5bd4d48c41da0def983bd7ab928e8cf378e349f998771b6dadb2",
  keys: "a9a2048bb4c6694923a36569bbb4c6bdf6402b2a8422fc8588f2514b03a055bf",
  right: "fdb60c2732914b2f584d33170ecd674e666d0a9c6bf71873f8d1a1ada3ac1038",
  // relations.md §12: all seven tools.
  tools: "1a8c2ee8911d315d439962c321e67f3f6d519f313df25282c25d66a2901fd4d8",
};
const SEVEN = toolSet(["e", "s", "b", "t", "r", "u", "e2"]);
const NO_TOOLS = toolSet([]);
const MNPQ = mapSet(["m", "n", "p", "q"]);
const NO_MAPS = mapSet([]);

/**
 * Check every attached row against its tool and mapping, every right position and miss, every
 * request with its key and group, and the result against an independently built set. `answers`
 * lists the mapping label attached to each tool position in TOOL_ORDER, or null; `positions` the
 * right input position of that mapping in the retained right relation.
 */
function expectAttach(
  r: OperationRun,
  tl: readonly string[],
  maps: readonly string[],
  answers: readonly (string | null)[],
  positions: readonly (number | null)[],
) {
  assert.equal(r.kind, "attach");
  assert.equal(r.mode, undefined);
  assert.equal(r.inputSize, tl.length);
  assert.equal(r.rightSize, maps.length);
  assert.equal(r.resultSize, tl.length, "one row per left row");
  assert.deepEqual(rights(r), positions);
  const l = links(r);
  tl.forEach((tool, i) => {
    assert.deepEqual(r.attachmentSources(i), [i, positions[i]], `row ${i} sources`);
    assert.deepEqual(l.attached[i], [i, positions[i]]);
    same(r.inputRow(i), toolRow(tool), `row ${i} left`);
    same(r.leftKey(i), toolKey(tool), `the requested key of ${tool}`);
    same(r.resultRow(i), make(attachedRow(ticketRow, mappingRow), attachedInput(tool, answers[i]!)), `row ${i}`);
    const j = positions[i]!;
    if (j === null) {
      assert.equal(l.groups[i], null, `${tool} misses`);
    } else {
      same(r.rightRow(j), mapRow(answers[i]!), `row ${i} right`);
      // The requested group holds exactly this one right position.
      assert.deepEqual(r.group(l.groups[i]!), [j]);
      same(r.groupKey(l.groups[i]!), r.leftKey(i));
    }
  });
  same(r.result, attachedSet(tl.map((t, i) => [t, answers[i]!])));
  assert.deepEqual(inspectValue(r.result).type, ATTACHED, "the schema survives");
}

describe("relations.md §14: is the mapping unique?", () => {
  test("attach checks 12 occurrences and infers Set({left tools row, right Option(mappings row)})", (t) => {
    const m = new ExpressionWork();
    const op = checkedOp(attachOf("tools", "mappings", E, F), DECLS, m);
    assert.equal(m.checked, 12);
    // tools 9 and mappings 8, each declaration once.
    assert.equal(m.declarationNodes, 17);
    assert.equal(m.executed, 0);
    assert.deepEqual(operationType(op), ATTACHED);
    // Set and record, the tools row (8), Option and the mappings row (7).
    assert.equal(typeNodeCount(operationType(op)), 18);
    assert.equal(op.kind, "attach");
    assert.equal(op.mode, undefined);
    assert.equal(op.operand, "tools");
    assert.equal(op.rightOperand, "mappings");
    report(t, "check attach", m);
  });

  test("all seven tools and all four mappings refuse ambiguous; so do e alone and e2 alone", (t) => {
    const m = new ExpressionWork();
    ambiguous(ATTACH, [["tools", SEVEN], ["mappings", MNPQ]], "e and e2 request m and q", m);
    // Every key still runs first: 7 × 10 + 4 × 2.
    assert.equal(m.executed, 78);
    assert.equal(m.attachments, 0);
    assert.equal(m.pairs, 0);
    report(t, "attach, all, refused", m);
    ambiguous(ATTACH, [["tools", toolSet(["e"])], ["mappings", MNPQ]], "e alone");
    ambiguous(ATTACH, [["tools", toolSet(["e2"])], ["mappings", MNPQ]], "e2 alone");
    // The first row r misses, but even it has no result: there is no run to inspect.
  });

  test("n, p, q: – q q n p – –, right positions – 2 2 0 1 – –, 18 type and 97 payload nodes", (t) => {
    const m = new ExpressionWork();
    const r = ran(ATTACH, [["tools", SEVEN], ["mappings", mapSet(["n", "p", "q"])]], m);
    // Mappings in whole-row order, id first: n, p, q at 0, 1, 2.
    expectAttach(r, TOOL_ORDER, ["n", "p", "q"], [null, "q", "q", "n", "p", null, null], [null, 2, 2, 0, 1, null, null]);
    // 7 × 10 + 3 × 2 = 76.
    assert.equal(m.executed, 76);
    assert.equal(m.attachments, 7);
    assert.equal(m.pairs, 0);
    // Payload: the Set node, then 2 + a for a miss and 2 + a + b for a hit. A tool row with a
    // Some area has record, tuple, Text, Target, record, Some, Text, Text = 8; t has None: 7. A
    // mapping row with a Some context has record, Text, record, Some, Text, Text, Text = 7; p: 6.
    // r, u, b: 10 each. e, e2, s: 17 each. t with p: 15. 1 + 30 + 51 + 15 = 97.
    assert.equal(r.resultNodes, 18 + 97);
    // Group ids follow key order, positions follow row order. Keys: p (None context), q
    // (Some build) and n (Some desk) form groups 0, 1, 2 at right positions 1, 2, 0.
    assert.deepEqual(links(r).groups, [null, 1, 1, 2, 0, null, null]);
    assert.deepEqual(r.storage(), { requests: 7, references: 4, groups: 3, positions: 3 });
    expectDigest(r.result, 469, DIGEST.npq);
    assert.equal(r.input, SEVEN);
    // The misses r, u and b keep three different requested keys.
    for (const [i, j] of [[0, 5], [0, 6], [5, 6]] as const) {
      assert.notDeepEqual(compareValues(r.leftKey(i), r.leftKey(j)), { ok: true, order: "equal" });
    }
    report(t, "attach n, p, q", m, r);
  });

  test("m, n, p: – m m n p – –, right positions – 0 0 1 2 – –", () => {
    const r = ran(ATTACH, [["tools", SEVEN], ["mappings", mapSet(["m", "n", "p"])]]);
    expectAttach(r, TOOL_ORDER, ["m", "n", "p"], [null, "m", "m", "n", "p", null, null], [null, 0, 0, 1, 2, null, null]);
    expectDigest(r.result, 469, DIGEST.mnp);
  });

  test("no mappings: seven misses; no tools: no rows; both keep their schema", (t) => {
    const m = new ExpressionWork();
    const r = ran(ATTACH, [["tools", SEVEN], ["mappings", NO_MAPS]], m);
    expectAttach(r, TOOL_ORDER, [], Array(7).fill(null), Array(7).fill(null));
    // E still runs on every tool: 70.
    assert.equal(m.executed, 70);
    assert.equal(m.attachments, 7);
    expectDigest(r.result, 370, DIGEST.noMaps);
    // 18 type nodes and 1 + (3 × 10 + 3 × 10 + 9) payload: the misses r, e, e2, s, u, b of 10,
    // t of 9.
    assert.equal(r.resultNodes, 18 + 1 + 6 * 10 + 9);
    same(r.rightInput!, NO_MAPS);
    const tm = new ExpressionWork();
    const empty = ran(ATTACH, [["tools", NO_TOOLS], ["mappings", MNPQ]], tm);
    // F still runs on every mapping and groups them, even the two rows with m's key: 8.
    assert.equal(tm.executed, 8);
    assert.equal(tm.attachments, 0);
    expectDigest(empty.result, 141, DIGEST.noTools);
    assert.equal(empty.resultSize, 0);
    assert.equal(empty.resultNodes, 19);
    assert.deepEqual(empty.links(), { kind: "attach", groups: [], attached: [] });
    assert.deepEqual(empty.storage(), { requests: 0, references: 0, groups: 3, positions: 4 });
    assert.deepEqual(empty.group(1), [0, 3], "the unrequested group of m and q is retained");
    assert.deepEqual(inspectValue(empty.result).type, ATTACHED);
    report(t, "attach with no tools", tm, empty);
    for (const [bindings, label] of [
      [[["tools", NO_TOOLS]], "omitted mappings, empty tools"],
      [[["mappings", NO_MAPS]], "omitted tools, empty mappings"],
      [[["tools", NO_TOOLS], ["mappings", make(set(record(["id", text])), [])]], "wrong schema, empty"],
    ] as [Binding[], string][]) {
      const bad = new ExpressionWork();
      invalidBinding(ATTACH, bindings, label, bad);
      assert.equal(bad.executed, 0);
    }
  });

  test("without e and e2 the group of m and q is unrequested: – n p – –", () => {
    const tl = ["r", "s", "t", "u", "b"];
    const r = ran(ATTACH, [["tools", toolSet(tl)], ["mappings", MNPQ]]);
    expectAttach(r, tl, ["m", "n", "p", "q"], [null, "n", "p", null, null], [null, 1, 2, null, null]);
    expectDigest(r.result, 345, DIGEST.rstub);
    // t receives Some(p) though its context is None. u has Some("") and misses.
    same(r.leftKey(2), keyValue(none, "subject", "verdict"));
    same(r.leftKey(3), keyValue(some(T("")), "subject", "verdict"));
    // The ambiguous group of m and q (key Some build) stays retained, unrequested.
    assert.deepEqual(r.storage(), { requests: 5, references: 2, groups: 3, positions: 4 });
    assert.deepEqual(r.group(1), [0, 3]);
    same(r.groupKey(1), toolKey("e"));
  });

  test("q twice and both inputs reversed: the same rows and links; with m as well, ambiguous", () => {
    const tl = toolSet(["b", "u", "t", "s", "e2", "e", "r"]);
    const x = ran(ATTACH, [["mappings", mapSet(["q", "q", "p", "n"])], ["tools", tl]]);
    const y = ran(ATTACH, [["tools", SEVEN], ["mappings", mapSet(["n", "p", "q"])]]);
    expectAttach(x, TOOL_ORDER, ["n", "p", "q"], [null, "q", "q", "n", "p", null, null], [null, 2, 2, 0, 1, null, null]);
    assert.deepEqual(x.links(), y.links());
    expectDigest(x.result, 469, DIGEST.npq);
    ambiguous(ATTACH, [["mappings", mapSet(["q", "q", "m", "p", "n"])], ["tools", tl]], "m delivered as well");
  });

  test("project to {right = row.right}: None from r, u, b; Some(q) from e and e2", () => {
    const r = ran(ATTACH, [["tools", SEVEN], ["mappings", mapSet(["n", "p", "q"])]]);
    const rightOnly = record(["right", option(mappingRow)]);
    const p = ran(checkedOp(project("J", rec(["right", field(row, "right")])), [["J", "relation", ATTACHED]]), [["J", r.result]]);
    // None precedes every Some. Among the Somes, the mapping rows order by id: n, p, q.
    same(p.result, make(set(rightOnly), [none, some(mapInput("n")), some(mapInput("p")), some(mapInput("q"))].map((v) => [["right", v]])));
    assert.deepEqual(contributors(p), [[0, 5, 6], [3], [4], [1, 2]]);
    expectDigest(p.result, 173, DIGEST.right);
    // Trace None to r, u and b, each with its own requested key and no right position.
    const traced = contributors(p)[0]!.map((k) => r.attachmentSources(k));
    assert.deepEqual(traced, [[0, null], [5, null], [6, null]]);
    for (const [i] of traced) same(r.leftKey(i), toolKey(TOOL_ORDER[i]!));
    // Trace Some(q) to e and e2, both resolving to right position 2.
    const q = contributors(p)[3]!.map((k) => r.attachmentSources(k));
    assert.deepEqual(q, [[1, 2], [2, 2]]);
    same(r.inputRow(1), toolRow("e"));
    same(r.inputRow(2), toolRow("e2"));
    same(r.rightRow(2), mapRow("q"));
  });

  test("ask for a unique key instead: – 1 1 2 0 – –; e traces through position 1 to m and q", () => {
    const keysOp = checkedOp(project("mappings", field(row, "mapping")), DECLS);
    const keys = ran(keysOp, [["mappings", MNPQ], ["tools", NO_TOOLS]]);
    // p (None context), m's key (Some build), n (Some desk).
    same(keys.result, make(set(mappingKey), [keyInput(none, "subject", "verdict"),
      keyInput(some(T("build")), "subject", "status"), keyInput(some(T("desk")), "subject", "verdict")]));
    assert.deepEqual(contributors(keys), [[2], [0, 3], [1]]);
    const decls: ParameterDeclaration[] = [["tools", "relation", tools], ["keys", "relation", set(mappingKey)]];
    const m = new ExpressionWork();
    const op = checkedOp(attachOf("tools", "keys", E, row), decls, m);
    assert.deepEqual(operationType(op), attachedOf(ticketRow, mappingKey));
    // E has ten occurrences, the whole row one.
    assert.equal(m.checked, 11);
    const r = ran(op, [["tools", SEVEN], ["keys", keys.result]]);
    assert.deepEqual(rights(r), [null, 1, 1, 2, 0, null, null]);
    expectDigest(r.result, 440, DIGEST.keys);
    // Either e or e2 traces through key position 1 to both original mapping rows.
    for (const i of [1, 2]) {
      const [, j] = r.attachmentSources(i);
      assert.equal(j, 1);
      const originals = contributors(keys)[j!]!;
      assert.deepEqual(originals, [0, 3]);
      same(keys.inputRow(originals[0]!), mapRow("m"));
      same(keys.inputRow(originals[1]!), mapRow("q"));
    }
    // Back to tools: all seven, each with one contributor, the misses included.
    const back = ran(checkedOp(project("J", field(row, "left")), [["J", "relation", attachedOf(ticketRow, mappingKey)]]),
      [["J", r.result]]);
    same(back.result, SEVEN);
    expectDigest(back.result, 290, DIGEST.tools);
    assert.deepEqual(contributors(back), [[0], [1], [2], [3], [4], [5], [6]]);
  });

  test("one checked operation is reused across refusal and success in both directions", () => {
    const npq = mapSet(["n", "p", "q"]);
    const first = ran(ATTACH, [["tools", SEVEN], ["mappings", npq]]);
    const before = first.links();
    ambiguous(ATTACH, [["tools", SEVEN], ["mappings", MNPQ]]);
    const second = ran(ATTACH, [["tools", SEVEN], ["mappings", npq]]);
    assert.deepEqual(second.links(), before);
    same(second.result, first.result);
    ambiguous(ATTACH, [["tools", SEVEN], ["mappings", MNPQ]]);
    assert.deepEqual(first.links(), before, "a refusal leaves an earlier run untouched");
  });

  test("inspected copies do not reach the run", () => {
    const item = attachOf("tools", "mappings", E, F);
    const decls: ParameterDeclaration[] = [["tools", "relation", tools], ["mappings", "relation", mappings]];
    const op = checkedOp(item, decls);
    const npq = mapSet(["n", "p", "q"]);
    const bindings: Binding[] = [["tools", SEVEN], ["mappings", npq]];
    const r = ran(op, bindings);
    const before = r.links();
    // Mutate everything the caller holds or was handed.
    item[0] = "join";
    (item[2] as unknown[])[0] = "tools";
    (decls[1] as unknown as unknown[])[2] = { kind: "bool" };
    decls.pop();
    (bindings[1] as unknown as unknown[])[1] = MNPQ;
    bindings.pop();
    const l = links(r);
    l.attached[1]![1] = 0;
    l.attached[0] = [3, 3];
    l.attached.pop();
    l.groups[1] = null;
    const sources = r.attachmentSources(1);
    sources[1] = null;
    sources.pop();
    r.group(1).push(7);
    r.bindings()[1]![1] = MNPQ;
    (inspectValue(r.resultRow(1)).value as unknown[]).pop();
    (inspectValue(r.result).value as unknown[]).pop();
    assert.deepEqual(r.links(), before);
    assert.deepEqual(r.attachmentSources(1), [1, 2]);
    assert.deepEqual(r.group(1), [2]);
    expectAttach(r, TOOL_ORDER, ["n", "p", "q"], [null, "q", "q", "n", "p", null, null], [null, 2, 2, 0, 1, null, null]);
    assert.deepEqual(operationType(op), ATTACHED);
    assert.deepEqual(ran(op, [["tools", SEVEN], ["mappings", npq]]).links(), before);
    // Range checks: seven rows only.
    assert.throws(() => r.attachmentSources(7), RangeError);
    assert.throws(() => r.attachmentSources(-1), RangeError);
    assert.throws(() => r.attachmentSources(1.5), RangeError);
    assert.throws(() => r.pairSources(0), TypeError);
    const join = ran(checkedOp(joinOf("tools", "mappings", E, F), DECLS), [["tools", SEVEN], ["mappings", npq]]);
    assert.throws(() => join.attachmentSources(0), TypeError);
  });

  test("a reused attached row, its Option and the whole result keep their expanded sizes", () => {
    const r = ran(ATTACH, [["tools", SEVEN], ["mappings", mapSet(["n", "p", "q"])]]);
    const rowTy = attachedRow(ticketRow, mappingRow);
    const wrap = checkExpression(someOf(param("x")), undefined, [["x", "value", rowTy]]);
    assert.ok(wrap.ok);
    // Row type 17 plus Option, so 18 type nodes. Payload: the row and one Some node.
    for (const [position, payload] of [[0, 10], [1, 17], [4, 15]] as const) {
      const reused = new ExpressionWork();
      const fresh = new ExpressionWork();
      const label = TOOL_ORDER[position];
      const rebuilt = make(rowTy, attachedInput(label, position === 1 ? "q" : position === 4 ? "p" : null));
      same(r.resultRow(position), rebuilt);
      assert.ok(runExpression(wrap.expression, undefined, [["x", r.resultRow(position)]], reused).ok);
      assert.ok(runExpression(wrap.expression, undefined, [["x", rebuilt]], fresh).ok);
      assert.equal(reused.constructedNodes, fresh.constructedNodes);
      assert.equal(reused.constructedNodes, 18 + 1 + payload);
    }
    // The Option values reused through a projection: Some(mapping) 1 + 7, None 1.
    const opt = ran(checkedOp(project("J", rec(["right", field(row, "right")])), [["J", "relation", ATTACHED]]), [["J", r.result]]);
    // Type: Set, record, Option, mappings row 7 = 10. Payload 1 + (2) + 3 × (1 + 1 + 7) except p's 6.
    assert.equal(opt.resultNodes, 10 + 1 + 2 + 9 + 8 + 9);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §4 and the rest of the brief's §4 cases

describe("relations.md §4: unique lookup, pointer rows and empty records", () => {
  const aRow = record(["review", ref], ["run", entity]);
  const bRow = record(["run", entity], ["use", ref]);
  const [U, V, W] = [En(0x75), En(0x76), En(0x77)];
  const A = make(set(aRow), [[["review", R(0xa)], ["run", U]], [["review", R(0xb)], ["run", U]], [["review", R(0xc)], ["run", V]]]);
  const bInput = (use: number, run: Target) => [["use", R(use)], ["run", run]];
  const [d, e, f, g, h] = [bInput(0xd, U), bInput(0xe, U), bInput(0xf, U), bInput(0x10, W), bInput(0x11, W)];
  const decls: ParameterDeclaration[] = [["A", "relation", set(aRow)], ["B", "relation", set(bRow)]];
  const run = field(row, "run");
  const op = checkedOp(attachOf("A", "B", run, run), decls);

  test("attach on run is ambiguous; c has no answer either", () => {
    const m = new ExpressionWork();
    ambiguous(op, [["A", A], ["B", make(set(bRow), [d, e, f, g, h])]], undefined, m);
    assert.equal(m.attachments, 0);
  });

  test("without e and f, d twice: (a,Some(d)), (b,Some(d)), (c,None); w cannot interfere", () => {
    const Bs = make(set(bRow), [g, d, h, d]);
    const r = ran(op, [["A", A], ["B", Bs]]);
    // B by run, then use: d (u), g (w), h (w).
    same(r.rightRow(0), make(bRow, d));
    assert.deepEqual(rights(r), [0, 0, null]);
    assert.deepEqual(links(r).groups, [0, 0, null]);
    assert.deepEqual(r.group(1), [1, 2], "the unrequested group on w holds two rows");
    same(r.result, make(attachedOf(aRow, bRow), [
      [["left", [["review", R(0xa)], ["run", U]]], ["right", some(d)]],
      [["left", [["review", R(0xb)], ["run", U]]], ["right", some(d)]],
      [["left", [["review", R(0xc)], ["run", V]]], ["right", none]],
    ]));
    same(r.leftKey(2), make(entity, V));
  });

  test("attach to B with no left rows: the typed empty relation", () => {
    const r = ran(op, [["A", make(set(aRow), [])], ["B", make(set(bRow), [d, e, f, g, h])]]);
    assert.equal(r.resultSize, 0);
    assert.deepEqual(inspectValue(r.result).type, attachedOf(aRow, bRow));
  });

  test("two pointer rows that differ only by position refuse; projected away, both contributors remain", () => {
    const pointer = record(["position", num], ["target", ref]);
    const want = record(["want", ref]);
    const P = make(set(pointer), [[["position", N(0)], ["target", R(1)]], [["position", N(1)], ["target", R(1)]]]);
    const L = make(set(want), [[["want", R(1)]]]);
    const pdecls: ParameterDeclaration[] = [["L", "relation", set(want)], ["P", "relation", set(pointer)]];
    ambiguous(checkedOp(attachOf("L", "P", field(row, "want"), field(row, "target")), pdecls), [["L", L], ["P", P]]);
    const projected = ran(checkedOp(project("P", rec(["target", field(row, "target")])), pdecls), [["L", L], ["P", P]]);
    assert.deepEqual(contributors(projected), [[0, 1]]);
    const tdecls: ParameterDeclaration[] = [["L", "relation", set(want)], ["Q", "relation", set(record(["target", ref]))]];
    const r = ran(checkedOp(attachOf("L", "Q", field(row, "want"), field(row, "target")), tdecls), [["L", L], ["Q", projected.result]]);
    assert.deepEqual(rights(r), [0]);
    // Follow the one projected row to both pointer rows, at positions 0 and 1.
    const [, j] = r.attachmentSources(0);
    const originals = contributors(projected)[j!]!;
    assert.deepEqual(originals.map((k) => projected.inputRow(k)).map((v) => inspectValue(v).value),
      [[["position", N(0)], ["target", R(1)]], [["position", N(1)], ["target", R(1)]]].map((x) => inspectValue(make(pointer, x)).value));
  });

  test("Some of an empty right record differs from a miss under the same schema", () => {
    const idRow = record(["id", time]);
    const empty = record();
    const edecls: ParameterDeclaration[] = [["A", "relation", set(idRow)], ["B", "relation", set(empty)]];
    const eop = checkedOp(attachOf("A", "B", lit(TRUE), lit(TRUE)), edecls);
    const hit = ran(eop, [["A", make(set(idRow), [[["id", Tm(0)]]])], ["B", make(set(empty), [[]])]]);
    const miss = ran(eop, [["A", make(set(idRow), [[["id", Tm(0)]]])], ["B", make(set(empty), [])]]);
    assert.deepEqual(rights(hit), [0]);
    assert.deepEqual(rights(miss), [null]);
    same(hit.result, make(attachedOf(idRow, empty), [[["left", [["id", Tm(0)]]], ["right", some([])]]]));
    same(miss.result, make(attachedOf(idRow, empty), [[["left", [["id", Tm(0)]]], ["right", none]]]));
    assert.deepEqual(compareValues(miss.result, hit.result), { ok: true, order: "less" });
    assert.notEqual(hex(encodeValue(hit.result).digest), hex(encodeValue(miss.result).digest));
    // Type: Set, record, {id Time} 2, Option, {} = 6. Payload: 1 + (2 + 2 + 1) or 1 + (2 + 2).
    assert.equal(hit.resultNodes, 12);
    assert.equal(miss.resultNodes, 11);
  });

  test("a self attachment keeps its two roles apart and ignores an unrequested ambiguous group", () => {
    const edge = record(["from", text], ["to", text]);
    const gdecls: ParameterDeclaration[] = [["G", "relation", set(edge)]];
    const G = make(set(edge), [["a", "b"], ["b", "c"], ["c", "a"], ["d", "a"], ["x", "y"], ["x", "z"]]
      .map(([fr, to]) => [["from", T(fr!)], ["to", T(to!)]]));
    const m = new ExpressionWork();
    const sop = checkedOp(attachOf("G", "G", field(row, "to"), field(row, "from")), gdecls, m);
    // One declaration of 4 nodes; the result holds the row type twice: 1 + 1 + 3 + 1 + 3.
    assert.equal(m.declarationNodes, 4);
    assert.equal(typeNodeCount(operationType(sop)), 9);
    const r = ran(sop, [["G", G]]);
    // Left keys (to): b, c, a, a, y, z. Right keys (from): a, b, c, d, x, x.
    assert.deepEqual(rights(r), [1, 2, 0, 0, null, null]);
    assert.deepEqual(r.group(4), [4, 5], "x is never requested");
    assert.equal(r.input, G);
    assert.equal(r.rightInput, G);
    same(r.leftKey(4), make(text, T("y")));
    // Requesting x refuses.
    const withX = make(set(edge), [["a", "b"], ["b", "x"], ["x", "y"], ["x", "z"]].map(([fr, to]) => [["from", T(fr!)], ["to", T(to!)]]));
    ambiguous(sop, [["G", withX]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Static refusals and bindings

describe("static refusals and bindings", () => {
  const numRow = record(["v", num]);
  const AB: ParameterDeclaration[] = [["A", "relation", set(numRow)], ["B", "relation", set(numRow)]];
  const v = field(row, "v");

  test("bad arity, a value operand, crossed scopes and unlike key types are invalid-program", () => {
    invalidProgram(["attach", ["A"], ["B"], v], AB, "four items");
    invalidProgram(["attach", ["A"], ["B"], v, v, "present"], AB, "a match mode");
    invalidProgram(["attach", ["A"], ["B"]], AB, "no keys");
    invalidProgram(["attach", "A", ["B"], v, v], AB, "a bare operand");
    invalidProgram(attachOf("A", "C", v, v), AB, "an unknown operand");
    invalidProgram(attachOf("A", "B", v, v), [["A", "relation", set(numRow)], ["B", "value", set(numRow)]], "a value operand");
    invalidProgram(attachOf("A", "B", v, v), [["A", "value", set(numRow)], ["B", "relation", set(numRow)]], "a value left operand");
    const refs: ParameterDeclaration[] = [["A", "relation", set(record(["r", ref]))], ["B", "relation", set(record(["r", option(ref)]))]];
    invalidProgram(attachOf("A", "B", field(row, "r"), field(row, "r")), refs, "Ref against Option(Ref)");
    invalidProgram(attachOf("A", "B", v, bin("eq", v, v)), AB, "Number against Bool");
    const crossed: ParameterDeclaration[] = [["A", "relation", set(record(["a", num]))], ["B", "relation", set(record(["b", num]))]];
    assert.ok(checkOperation(attachOf("A", "B", field(row, "a"), field(row, "b")), crossed).ok);
    invalidProgram(attachOf("A", "B", field(row, "b"), field(row, "b")), crossed, "the right field on the left");
    invalidProgram(attachOf("A", "B", field(row, "a"), field(row, "a")), crossed, "the left field on the right");
  });

  test("each operation field is read once per appearance", () => {
    let reads = 0;
    const item: unknown[] = [];
    for (const [i, x] of ["attach", ["tools"], ["mappings"], E, F].entries()) {
      Object.defineProperty(item, i, { get: () => { reads += 1; return x; }, enumerable: true });
    }
    checkedOp(item, DECLS);
    assert.equal(reads, 5);
  });

  test("a missing or mistyped binding wins with zero executions, even against a stopping key", () => {
    // Key evaluation would stop on its first row: y/1 against 1/y for y = 2^8192.
    const y = 1n << 8192n;
    const stopping = bin("eq", lit(make(num, N(y))), lit(make(num, N(1n, y))));
    for (const op of [checkedOp(attachOf("A", "B", v, v), [...AB, ["unused", "value", bool]]),
      checkedOp(attachOf("A", "B", stopping, stopping), [...AB, ["unused", "value", bool]])]) {
      const empty = make(set(numRow), []);
      const one = make(set(numRow), [[["v", N(1)]]]);
      for (const [bindings, label] of [
        [[["A", one], ["unused", TRUE]], "missing right"],
        [[["B", one], ["unused", TRUE]], "missing left"],
        [[["A", one], ["B", make(set(record(["w", num])), [])], ["unused", TRUE]], "wrong right schema, empty"],
        [[["A", make(set(record(["w", num])), [])], ["B", one], ["unused", TRUE]], "wrong left schema, empty"],
        [[["A", one], ["B", empty], ["unused", make(text, T("x"))]], "a wrong unused binding"],
        [[["A", one], ["B", one]], "a missing unused binding"],
      ] as [Binding[], string][]) {
        const m = new ExpressionWork();
        invalidBinding(op, bindings, label, m);
        assert.equal(m.executed, 0, label);
        assert.equal(m.attachments, 0, label);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evaluation order, shared allowances and the first ambiguous lookup

const idRow = record(["id", time]);
const flagRow = record(["flags", list(bool)]);
const ids = (n: number) => make(set(idRow), Array.from({ length: n }, (_, i) => [["id", Tm(i)]]));
const flagList = (n: number) => Array.from({ length: n }, () => B(true));
const flagRows = (...counts: number[]) => make(set(flagRow), counts.map((n) => [["flags", flagList(n)]]));
const II: ParameterDeclaration[] = [["A", "relation", set(idRow)], ["B", "relation", set(idRow)]];

describe("evaluation order and shared allowances", () => {
  test("an inherited reason cannot return the internal rows in place of a successful run", () => {
    const id = field(row, "id");
    const op = checkedOp(attachOf("A", "B", id, id), II);
    const args: Binding[] = [["A", ids(2)], ["B", ids(1)]];
    const prior = Object.getOwnPropertyDescriptor(Object.prototype, "reason");
    let result;
    try {
      Object.defineProperty(Object.prototype, "reason", { configurable: true, value: "ambiguous" });
      result = runOperation(op, args);
    } finally {
      if (prior) Object.defineProperty(Object.prototype, "reason", prior);
      else Reflect.deleteProperty(Object.prototype, "reason");
    }
    assert.deepEqual(Object.keys(result).sort(), ["ok", "run"]);
    assert.ok(result.ok);
    assert.deepEqual(rights(result.run), [0, null]);
  });

  test("every left key runs before any right key; a bad binding wins with zero executions", () => {
    // y/1 against 1/y for y = 2^8192: the comparison exceeds the Number guard.
    const y = 1n << 8192n;
    const E2 = bin("eq", lit(make(num, N(y))), lit(make(num, N(1n, y))));
    const op = checkedOp(attachOf("A", "B", E2, ["not", E2]), II);
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(1)], ["B", ids(1)]], m), ExecutionLimit);
    // eq and two literals.
    assert.equal(m.executed, 3);
    const right = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(0)], ["B", ids(1)]], right), ExecutionLimit);
    // not, eq and two literals.
    assert.equal(right.executed, 4);
    const bad = new ExpressionWork();
    invalidBinding(op, [["A", ids(1)]], "missing right", bad);
    invalidBinding(op, [["A", ids(1)], ["B", make(set(record(["id", num])), [])]], "wrong right", bad);
    assert.equal(bad.executed, 0);
    assert.equal(bad.attachments, 0);
  });

  test("512 rows per side spend exactly the executed allowance; one more row stops", () => {
    // Tuple + row + two full trees of 511 occurrences = 1,024 per key.
    const tree = doubled(lit(TRUE), 8);
    const k = ["tuple", [row, tree, tree]];
    const op = checkedOp(attachOf("A", "B", k, k), II);
    const m = new ExpressionWork();
    const args: Binding[] = [["A", ids(512)], ["B", ids(512)]];
    const r = ran(op, args, m);
    assert.equal(r.resultSize, 512);
    assert.equal(m.executed, MAX_OPERATION_STEPS);
    assert.equal(m.attachments, 512);
    for (const [left, right] of [[512, 513], [513, 512]] as const) {
      const stop = new ExpressionWork();
      assert.throws(() => runOperation(op, [["A", ids(left)], ["B", ids(right)]], stop), ExecutionLimit);
      assert.equal(stop.attachments, 0);
      assert.equal(stop.executed, MAX_OPERATION_STEPS);
    }
    // A shared meter keeps counting; each run has fresh allowances.
    assert.equal(ran(op, args, m).resultSize, 512);
    assert.equal(m.executed, 2 * MAX_OPERATION_STEPS);
  });

  test("1,023 left ids and two right ids on one 1,023-flag key: the first lookup refuses", (t) => {
    const decls: ParameterDeclaration[] = [...II, ["k", "value", list(bool)]];
    const k = make(list(bool), flagList(1023));
    const args: Binding[] = [["A", ids(1023)], ["B", ids(2)], ["k", k]];
    const m = new ExpressionWork();
    ambiguous(checkedOp(attachOf("A", "B", param("k"), param("k")), decls), args, undefined, m);
    // Sort one comparison, group one, one lookup: three comparisons of 1 + 1,023 components.
    assert.equal(m.values.comparisons, 3);
    assert.equal(m.values.components, 3 * 1024);
    assert.equal(m.attachments, 0);
    report(t, "first lookup ambiguous", m);
    // Looking up every request first, as the 3.7 join does, needs 2 + 1,023 comparisons of
    // 1,024 components: 1,049,600, past the allowance of 1,048,576.
    const join = new ExpressionWork();
    assert.throws(() => runOperation(checkedOp(joinOf("A", "B", param("k"), param("k")), decls), args, join), ExecutionLimit);
    assert.equal(join.pairs, 0);
  });

  test("grouping can stop before any lookup, even when no left row requests a key", () => {
    const decls: ParameterDeclaration[] = [...II, ["k", "value", list(bool)]];
    const op = checkedOp(attachOf("A", "B", param("k"), param("k")), decls);
    const k = make(list(bool), flagList(32_767));
    const m = new ExpressionWork();
    // Sorting 16 equal keys costs 8 comparisons per level for four levels.
    // At 32,768 components each, comparison 33 stops as grouping begins.
    assert.throws(() => runOperation(op, [["A", ids(0)], ["B", ids(16)], ["k", k]], m), ExecutionLimit);
    assert.equal(m.executed, 16);
    assert.equal(m.values.comparisons, 33);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(m.attachments, 0);
  });

  test("a limit reached during the lookup that would be ambiguous still stops", (t) => {
    // The left key burns 512 equalities of two 1,919-flag lists, 1,920 components each:
    // 983,040. Each key is k of 32,767 flags, so a comparison of two keys visits 32,768. Sorting
    // the two right keys and grouping them take 65,536, reaching 1,048,576 exactly. The single
    // lookup, into the ambiguous group, crosses the allowance.
    const decls: ParameterDeclaration[] = [...II, ["k", "value", list(bool)], ["p", "value", list(bool)], ["q", "value", list(bool)]];
    const burn = doubled(bin("eq", param("p"), param("q")), 9);
    const op = checkedOp(attachOf("A", "B", ["if", burn, param("k"), param("k")], param("k")), decls);
    const args = (right: number): Binding[] => [["A", ids(1)], ["B", ids(right)], ["k", make(list(bool), flagList(32_767))],
      ["p", make(list(bool), flagList(1919))], ["q", make(list(bool), flagList(1919))]];
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, args(2), m), ExecutionLimit);
    // 512 equalities in the left key, then sort, group and the lookup.
    assert.equal(m.values.comparisons, 512 + 3);
    assert.equal(m.values.components, 1_048_576);
    assert.equal(m.attachments, 0);
    report(t, "stopped in the ambiguous lookup", m);
    // One right row needs no sort or group comparison, so its lookup fits.
    const one = new ExpressionWork();
    assert.deepEqual(rights(ran(op, args(1), one)), [0]);
    assert.equal(one.values.components, 983_040 + 32_768);
  });
});

// ---------------------------------------------------------------------------------------------
// The size bound: docs/alg2/3-8-attach.md, "Decide uniqueness, then form rows" step 3

describe("the size bound", () => {
  // Constant keys. Result type with {id Time} on the left and {flags List(Bool)} on the right:
  // Set, record, 2, Option, 3 = 8. Nine nodes precede the rows. A flags row with f flags has
  // f + 2 payload nodes; an id row has 2.
  const IF: ParameterDeclaration[] = [["A", "relation", set(idRow)], ["B", "relation", set(flagRow)]];
  const FI: ParameterDeclaration[] = [["A", "relation", set(flagRow)], ["B", "relation", set(idRow)]];
  const idsLeft = checkedOp(attachOf("A", "B", lit(TRUE), lit(TRUE)), IF);
  const flagsLeft = checkedOp(attachOf("A", "B", lit(TRUE), lit(TRUE)), FI);

  test("one id and one flags row: 65,521 flags fit exactly; one more stops with none formed", (t) => {
    assert.equal(typeNodeCount(operationType(idsLeft)), 8);
    // 9 + (2 + 2 + (f + 2)) = f + 15.
    const m = new ExpressionWork();
    const r = ran(idsLeft, [["A", ids(1)], ["B", flagRows(65_521)]], m);
    assert.equal(r.resultNodes, 65_536);
    assert.equal(m.attachments, 1);
    report(t, "65,521 flags", m, r);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(idsLeft, [["A", ids(1)], ["B", flagRows(65_522)]], stop), ExecutionLimit);
    assert.equal(stop.attachments, 0);
  });

  test("two ids sharing one flags row: 32,757 fit; 32,758 stop", () => {
    // 9 + 2 × (6 + f) = 2f + 21.
    const m = new ExpressionWork();
    const r = ran(idsLeft, [["A", ids(2)], ["B", flagRows(32_757)]], m);
    assert.equal(r.resultNodes, 65_535);
    assert.deepEqual(rights(r), [0, 0]);
    assert.equal(m.attachments, 2);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(idsLeft, [["A", ids(2)], ["B", flagRows(32_758)]], stop), ExecutionLimit);
    assert.equal(stop.attachments, 0, "charging the repeated right row once would let this through");
  });

  test("swapped, with no id rows: a missed flags row fits at 65,523 flags and stops at 65,524", () => {
    // Set, record, 3, Option, 2 = 8 type nodes, one Set node, and the miss 2 + (f + 2).
    const m = new ExpressionWork();
    const r = ran(flagsLeft, [["A", flagRows(65_523)], ["B", ids(0)]], m);
    assert.equal(r.resultNodes, 65_536);
    assert.deepEqual(rights(r), [null]);
    assert.equal(m.attachments, 1);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(flagsLeft, [["A", flagRows(65_524)], ["B", ids(0)]], stop), ExecutionLimit);
    assert.equal(stop.attachments, 0);
  });

  test("reuse keeps the sizes of the result, its rows and Option values", () => {
    const resultTy = attachedOf(idRow, flagRow);
    // 65,519 flags: 65,534 nodes, so Some of the result fits at 65,536.
    const r = ran(idsLeft, [["A", ids(1)], ["B", flagRows(65_519)]]);
    assert.equal(r.resultNodes, 65_534);
    const rebuilt = make(resultTy, [[["left", [["id", Tm(0)]]], ["right", some([["flags", flagList(65_519)]])]]]);
    same(r.result, rebuilt);
    const wrap = checkExpression(someOf(param("s")), undefined, [["s", "value", resultTy]]);
    assert.ok(wrap.ok);
    const reused = new ExpressionWork();
    const fresh = new ExpressionWork();
    assert.ok(runExpression(wrap.expression, undefined, [["s", r.result]], reused).ok);
    assert.ok(runExpression(wrap.expression, undefined, [["s", rebuilt]], fresh).ok);
    assert.equal(reused.constructedNodes, fresh.constructedNodes);
    assert.equal(reused.constructedNodes, 65_536);
    // The exact fit cannot be wrapped.
    const full = ran(idsLeft, [["A", ids(1)], ["B", flagRows(65_521)]]);
    assert.throws(() => runExpression(wrap.expression, undefined, [["s", full.result]]), ExecutionLimit);
    // The Option value alone, through a projection: Set, record, Option, 3 type nodes = 6, and
    // 1 + (1 + 1 + 65,521) payload nodes = 65,530 nodes.
    const right = ran(checkedOp(project("J", rec(["right", field(row, "right")])), [["J", "relation", resultTy]]), [["J", full.result]]);
    assert.equal(right.resultNodes, 6 + 1 + 1 + 1 + 65_523);
    same(right.result, make(set(record(["right", option(flagRow)])), [[["right", some([["flags", flagList(65_521)]])]]]));
    // The missed row reused: Some of the row from the swapped case.
    const miss = ran(flagsLeft, [["A", flagRows(65_515)], ["B", ids(0)]]);
    const missRow = attachedRow(flagRow, idRow);
    const wrapRow = checkExpression(someOf(param("x")), undefined, [["x", "value", missRow]]);
    assert.ok(wrapRow.ok);
    const rebuiltRow = make(missRow, [["left", [["flags", flagList(65_515)]]], ["right", none]]);
    const a = new ExpressionWork();
    const b = new ExpressionWork();
    assert.ok(runExpression(wrapRow.expression, undefined, [["x", miss.resultRow(0)]], a).ok);
    assert.ok(runExpression(wrapRow.expression, undefined, [["x", rebuiltRow]], b).ok);
    // Type: Option, record, 3, Option, 2 = 8. Payload: Some, record, 65,517, None = 65,520.
    assert.equal(a.constructedNodes, b.constructedNodes);
    assert.equal(a.constructedNodes, 8 + 65_520);
  });

  test("a large singleton requested twice, then an ambiguous key: ambiguous with none formed", () => {
    const left = record(["id", time], ["k", bool]);
    const right = record(["flags", list(bool)], ["k", bool]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(left)], ["B", "relation", set(right)]];
    const op = checkedOp(attachOf("A", "B", field(row, "k"), field(row, "k")), decls);
    const lefts = (n: number) => make(set(left), [[["id", Tm(0)], ["k", B(false)]], [["id", Tm(1)], ["k", B(false)]],
      [["id", Tm(2)], ["k", B(true)]]].slice(0, n));
    const flagged = make(set(right), [
      [["flags", flagList(33_000)], ["k", B(false)]],
      [["flags", flagList(0)], ["k", B(true)]],
      [["flags", flagList(1)], ["k", B(true)]],
    ]);
    const m = new ExpressionWork();
    ambiguous(op, [["A", lefts(3)], ["B", flagged]], "the last request is ambiguous", m);
    assert.equal(m.attachments, 0);
    // The first two attachments alone exceed the bound: 11 + 2 × (2 + 3 + 33,003) = 66,027.
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", lefts(2)], ["B", flagged]], stop), ExecutionLimit);
    assert.equal(stop.attachments, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// Types at their limits: brief step 4

describe("result types at their limits", () => {
  const nested = (d: number): Ty => (d === 2 ? record(["v", bool]) : record(["v", nested(d - 1)]));
  const AB = (l: number, r: number): ParameterDeclaration[] => [["A", "relation", set(nested(l))], ["B", "relation", set(nested(r))]];
  const constant = attachOf("A", "B", lit(TRUE), lit(TRUE));

  test("empty inputs with row depths 126 and 125 fit; one more level on either side stops at check", () => {
    const op = checkedOp(constant, AB(126, 125));
    // Set, record, left 126; Set, record, Option, right 125: 128 either way.
    assert.equal(typeLevelCount(operationType(op)), 128);
    const r = ran(op, [["A", make(set(nested(126)), [])], ["B", make(set(nested(125)), [])]]);
    assert.equal(r.resultSize, 0);
    assert.throws(() => checkOperation(constant, AB(127, 125)), ExecutionLimit);
    assert.throws(() => checkOperation(constant, AB(126, 126)), ExecutionLimit);
  });

  const bools = (n: number): Ty => tuple(...Array.from({ length: n }, () => bool));
  const boolRow = (n: number) => Array.from({ length: n }, () => B(true));

  test("a self attachment of tuples of 32,765 Bools: type and Set node reach 65,536; one more Bool stops", () => {
    const decls: ParameterDeclaration[] = [["A", "relation", set(bools(32_765))]];
    const m = new ExpressionWork();
    const op = checkedOp(attachOf("A", "A", lit(TRUE), lit(TRUE)), decls, m);
    // One declaration: Set, tuple and 32,765 Bools.
    assert.equal(m.declarationNodes, 32_767);
    // Set, record, tuple 32,766, Option, tuple 32,766.
    assert.equal(typeNodeCount(operationType(op)), 65_535);
    const r = ran(op, [["A", make(set(bools(32_765)), [])]]);
    assert.equal(r.resultNodes, 65_536);
    assert.throws(() => checkOperation(attachOf("A", "A", lit(TRUE), lit(TRUE)), [["A", "relation", set(bools(32_766))]]),
      ExecutionLimit);
  });

  test("widths 32,765 and 32,766: the type alone fits; the run stops before any key", () => {
    const decls: ParameterDeclaration[] = [["A", "relation", set(bools(32_765))], ["B", "relation", set(bools(32_766))]];
    const op = checkedOp(constant, decls);
    assert.equal(typeNodeCount(operationType(op)), 65_536);
    const m = new ExpressionWork();
    invalidBinding(op, [["A", make(set(bools(32_765)), [])]], "omitted B", m);
    // The singleton inputs: 32,767 + 32,767 = 65,534 and 32,768 + 32,768 = 65,536 nodes.
    const a = make(set(bools(32_765)), [boolRow(32_765)]);
    const b = make(set(bools(32_766)), [boolRow(32_766)]);
    assert.throws(() => runOperation(op, [["A", a], ["B", b]], m), ExecutionLimit);
    assert.equal(m.executed, 0);
    assert.equal(m.attachments, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// Brief step 5: 4,096 rows per side

describe("4,096 rows per side", () => {
  test("on id: every link, 24,584 nodes within 262,144 comparisons; on a constant, ambiguous", (t) => {
    const m = new ExpressionWork();
    const r = ran(checkedOp(attachOf("A", "B", field(row, "id"), field(row, "id")), II), [["A", ids(4096)], ["B", ids(4096)]], m);
    const l = links(r);
    assert.equal(l.attached.length, 4096);
    for (let i = 0; i < 4096; i += 1) assert.deepEqual(l.attached[i], [i, i], `row ${i}`);
    // Type: Set, record, 2, Option, 2 = 7. Payload: 1 + 4,096 × (2 + 2 + 2).
    assert.equal(r.resultNodes, 7 + 1 + 4096 * 6);
    assert.equal(r.resultNodes, 24_584);
    assert.ok(m.values.comparisons <= 262_144, `${m.values.comparisons} comparisons`);
    assert.equal(m.attachments, 4096);
    report(t, "4,096 ids attached on id", m, r);
    const c = new ExpressionWork();
    ambiguous(checkedOp(attachOf("A", "B", lit(TRUE), lit(TRUE)), II), [["A", ids(4096)], ["B", ids(4096)]], "a constant key", c);
    assert.equal(c.attachments, 0);
    report(t, "4,096 × 4,096 constant key, refused", c);
  });

  test("an ambiguity at the last position, after a miss and a singleton: neither survives", () => {
    const tagged = record(["id", time], ["tag", text]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(idRow)], ["B", "relation", set(tagged)]];
    const op = checkedOp(attachOf("A", "B", field(row, "id"), field(row, "id")), decls);
    const Bs = make(set(tagged), [[["id", Tm(1)], ["tag", T("x")]], [["id", Tm(2)], ["tag", T("y")]], [["id", Tm(2)], ["tag", T("z")]]]);
    const m = new ExpressionWork();
    // Left ids 0 (a miss), 1 (a singleton), 2 (two rows).
    ambiguous(op, [["A", ids(3)], ["B", Bs]], undefined, m);
    assert.equal(m.attachments, 0);
    // Without the last left row both earlier answers return.
    const r = ran(op, [["A", ids(2)], ["B", Bs]]);
    assert.deepEqual(rights(r), [null, 0]);
  });
});
