// Slice 3.7 (docs/alg2/3-7-join.md): join two supplied relations, keep every pair with both of
// its input positions, and bound the size of the result before any pair is formed.
//
// Expected pairs, positions, keys, groups, projections, sizes and digests come from
// vectors/alg2/relations.md §§3, 4 and 13 and the brief. Row orders follow the value order of
// spec/alg2/01-values.md §1 and are derived by hand next to each assertion. Every size is
// derived from the node counting rules of docs/alg2/3-1-typed-keys.md and the formula of the
// brief, not read back from the witness.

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
/** The result type of a join of rows R and S, as the brief names it. */
const pairOf = (r: Ty, s: Ty): Ty => set(record(["left", r], ["right", s]));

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
const joinOf = (a: string, b: string, e: unknown, f: unknown): X => ["join", [a], [b], e, f];
const matchOf = (a: string, b: string, e: unknown, f: unknown, mode: unknown): X => ["match", [a], [b], e, f, mode];
const project = (name: string, e: unknown): X => ["project", [name], e];
/** and(E,E) n times with shared inputs, starting from e. */
function doubled(e: unknown, n: number): unknown {
  let out = e;
  for (let i = 0; i < n; i += 1) out = bin("and", out, out);
  return out;
}

const TRUE = make(bool, B(true));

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
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));
function report(t: TestContext, name: string, m: ExpressionWork, r?: OperationRun) {
  const sizes = r === undefined
    ? ""
    : ` left ${r.inputSize} right ${r.rightSize} pairs ${r.resultSize} result nodes ${r.resultNodes} storage ${json(r.storage())}`;
  t.diagnostic(`${name}:${sizes} ${json(m.toJSON())}`);
}
type JoinLinks = { groups: (number | null)[]; pairs: [number, number][] };
function links(r: OperationRun): JoinLinks {
  const l = r.links();
  assert.ok(l.kind === "join");
  return l;
}
function contributors(r: OperationRun): number[][] {
  const l = r.links();
  assert.ok(l.kind === "project");
  return l.contributors;
}
/** The right positions behind each left position: [] for a miss. */
function groupsOf(r: OperationRun): number[][] {
  return links(r).groups.map((g) => (g === null ? [] : r.group(g)));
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
// relations.md §§12–13: the seven tools and four mappings

const mappingKey = record(["context", option(text)], ["filing", text], ["role", text]);
// Fields in name order: result precedes ticket.
const ticketRow = record(["result", tuple(text, target)], ["ticket", record(["area", option(text)], ["kind", text])]);
const tools = set(ticketRow);
// id precedes mapping.
const mappingRow = record(["id", text], ["mapping", mappingKey]);
const mappings = set(mappingRow);
const DECLS: ParameterDeclaration[] = [["tools", "relation", tools], ["mappings", "relation", mappings]];
const JOINED = pairOf(ticketRow, mappingRow);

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
const mapInput = (label: string, id = label) => {
  const [context, filing, role] = MAPS[label]!;
  return [["mapping", [["role", T(role)], ["filing", T(filing)], ["context", context]]], ["id", T(id)]];
};
const mapRow = (label: string, id = label) => make(mappingRow, mapInput(label, id));
const mapSet = (labels: readonly string[]) => make(mappings, labels.map((l) => mapInput(l)));
const keyValue = (context: unknown, filing: string, role: string) =>
  make(mappingKey, [["context", context], ["filing", T(filing)], ["role", T(role)]]);
const pairInput = (tool: string, map: string, id = map) => [["left", toolInput(tool)], ["right", mapInput(map, id)]];
const pairSet = (pairs: readonly [string, string, (string | undefined)?][]) => make(JOINED, pairs.map(([t, m, id]) => pairInput(t, m, id)));

// Left: the §9 record, ten occurrences. Right: row.mapping, two occurrences.
const E = rec(
  ["context", field(field(row, "ticket"), "area")],
  ["filing", field(field(row, "ticket"), "kind")],
  ["role", field(field(row, "result"), 0)],
);
const F = field(row, "mapping");
const JOIN = checkedOp(joinOf("tools", "mappings", E, F), DECLS);

const DIGEST = {
  mappings: "ed593eaad3faa5ee377e8cb3cbc45d8b51c13dc79a6400a8aeec40c1d8dd665d",
  hits: "3c780b0b685430ba5d200d0b7828213f284af5b80ace67e49a8e2bceb9f786ea",
  st: "65d176946a8dc8e09ae4f755b329ad91114b9ad4cd4fc56a2f2c7ca941f950e8",
  mnpq: "cc4f9e6fcb2113e9a8cf4f98af386801ad91bd9723096d1cbba448110b84e813",
  npq: "2cd3978543aa3aaa70191aa428a908cfb7b558ea9a9ddf1c31c16f4650683e21",
  np: "f555e29410f9a28ace00e6e7b5a06993cc9ed2d6bb9b9d9665d33d26d8e94018",
  m2npq: "a0d340464762ec2ec09d41088462c0e2520fd6345af12c6f15e7cf14f9c84ea9",
  none: "5d980b9faf868c23e04eaa3133f39d15d4fb3912ffdfe847fa421e6ba4371913",
};
const SEVEN = toolSet(["e", "s", "b", "t", "r", "u", "e2"]);
const NO_TOOLS = toolSet([]);
const MNPQ = mapSet(["m", "n", "p", "q"]);
const NO_MAPS = mapSet([]);
const MAP_ORDER = ["m", "n", "p", "q"];

/** The relations.md §13 table: tool, mapping id and (left, right) positions per output position. */
const INITIAL_PAIRS: [string, string, number, number][] = [
  ["e", "m", 1, 0],
  ["e", "q", 1, 3],
  ["e2", "m", 2, 0],
  ["e2", "q", 2, 3],
  ["s", "n", 3, 1],
  ["t", "p", 4, 2],
];

/**
 * Check every pair, its positions, its row and its two source rows; every request with its
 * key and group; and the result against an independently built set.
 */
function expectJoin(
  r: OperationRun,
  mapOrder: readonly string[],
  pairs: readonly [string, string, number, number][],
  ids: Readonly<Record<string, string>> = {},
) {
  const l = links(r);
  assert.equal(r.kind, "join");
  assert.equal(r.mode, undefined);
  assert.equal(r.inputSize, 7);
  assert.equal(r.rightSize, mapOrder.length);
  assert.equal(r.resultSize, pairs.length);
  assert.deepEqual(l.pairs, pairs.map(([, , i, j]) => [i, j]));
  pairs.forEach(([tool, map, i, j], k) => {
    assert.deepEqual(r.pairSources(k), [i, j], `pair ${k}`);
    same(r.inputRow(i), toolRow(tool), `pair ${k} left`);
    same(r.rightRow(j), mapRow(map, ids[map] ?? map), `pair ${k} right`);
    same(r.resultRow(k), make(record(["left", ticketRow], ["right", mappingRow]), pairInput(tool, map, ids[map])), `pair ${k} row`);
  });
  // Every left row requests its group, hit or miss, and keeps its key.
  const groups = groupsOf(r);
  TOOL_ORDER.forEach((label, i) => {
    const [area, kind, role] = ROWS[label]!;
    same(r.leftKey(i), keyValue(area, kind, role), `the key of ${label}`);
    const expected = pairs.filter(([, , li]) => li === i).map(([, , , j]) => j);
    assert.deepEqual(groups[i], expected, `the group of ${label}`);
    if (expected.length > 0) same(r.groupKey(l.groups[i]!), r.leftKey(i));
  });
  same(r.result, pairSet(pairs.map(([t, m]) => [t, m, ids[m]])));
  assert.deepEqual(inspectValue(r.result).type, JOINED, "the schema survives");
}

describe("relations.md §13: which pairs produced the same answer", () => {
  test("the join checks 12 occurrences and infers Set({left tools row, right mappings row})", (t) => {
    const m = new ExpressionWork();
    const op = checkedOp(joinOf("tools", "mappings", E, F), DECLS, m);
    assert.equal(m.checked, 12);
    // tools 9 and mappings 8, each declaration once.
    assert.equal(m.declarationNodes, 17);
    // The final key comparison: record, Option, Text, Text, Text.
    assert.equal(m.values.typeChecks, 5);
    assert.equal(m.executed, 0);
    assert.deepEqual(operationType(op), JOINED);
    // Set and record, then the tools row (8) and the mappings row (7).
    assert.equal(typeNodeCount(operationType(op)), 17);
    assert.equal(op.kind, "join");
    assert.equal(op.mode, undefined);
    assert.equal(op.operand, "tools");
    assert.equal(op.rightOperand, "mappings");
    report(t, "check join", m);
  });

  test("initially: six pairs, 78 occurrences, 17 type and 95 payload nodes, three misses", (t) => {
    const m = new ExpressionWork();
    const r = ran(JOIN, [["tools", SEVEN], ["mappings", MNPQ]], m);
    expectJoin(r, MAP_ORDER, INITIAL_PAIRS);
    // 7 × 10 + 4 × 2 = 78.
    assert.equal(m.executed, 78);
    assert.equal(m.checked, 0);
    assert.equal(m.pairs, 6);
    // The comparisons of the §12 match: sort 5, group 3, look up 12.
    assert.equal(m.values.comparisons, 20);
    // Payload: the Set node, then 1 + left + right per pair. A tool row with a Some area has
    // record, tuple, Text, Target, record, Some, Text, Text = 8; t has None: 7. A mapping row
    // with a Some context has record, Text, record, Some, Text, Text, Text = 7; p: 6.
    // Five pairs of 16 and (t,p) of 14: 1 + 80 + 14 = 95.
    assert.equal(r.resultNodes, 17 + 95);
    // The misses r, u and b keep their distinct keys and contribute no pair.
    assert.deepEqual(links(r).groups, [null, 1, 1, 2, 0, null, null]);
    assert.deepEqual(r.storage(), { requests: 7, references: 4, groups: 3, positions: 4 });
    expectDigest(r.result, 483, DIGEST.mnpq);
    same(r.input, SEVEN);
    assert.equal(r.input, SEVEN);
    assert.equal(r.rightInput, MNPQ);
    report(t, "join, initial", m, r);
  });

  test("reuse an individual pair with its own expanded size", () => {
    const r = ran(JOIN, [["tools", SEVEN], ["mappings", MNPQ]]);
    const wrap = checkExpression(someOf(param("pair")), undefined, [["pair", "value",
      record(["left", ticketRow], ["right", mappingRow])]]);
    assert.ok(wrap.ok);
    // Pair type 16, pair payload 16 for (e,m) or 14 for (t,p), plus two Option nodes.
    for (const [position, nodes] of [[0, 34], [5, 32]] as const) {
      const m = new ExpressionWork();
      assert.ok(runExpression(wrap.expression, undefined, [["pair", r.resultRow(position)]], m).ok);
      assert.equal(m.constructedNodes, nodes);
    }
  });

  test("project the join to left and to right: contributors trace both mappings", () => {
    const r = ran(JOIN, [["tools", SEVEN], ["mappings", MNPQ]]);
    const J: ParameterDeclaration[] = [["J", "relation", JOINED]];
    const toLeft = ran(checkedOp(project("J", field(row, "left")), J), [["J", r.result]]);
    // e, e2, s and t.
    assert.deepEqual(contributors(toLeft), [[0, 1], [2, 3], [4], [5]]);
    expectDigest(toLeft.result, 194, DIGEST.hits, "the initial present match of §12");
    same(toLeft.result, toolSet(["e", "e2", "s", "t"]));
    const toRight = ran(checkedOp(project("J", field(row, "right")), J), [["J", r.result]]);
    // m, n, p and q.
    assert.deepEqual(contributors(toRight), [[0, 2], [4], [5], [1, 3]]);
    same(toRight.result, MNPQ);
    expectDigest(toRight.result, 179, DIGEST.mappings);
    // Follow e2: projected position 1, pairs 2 and 3, tool 2 and mappings 0 and 3.
    same(toLeft.resultRow(1), toolRow("e2"));
    const traced = contributors(toLeft)[1]!.map((k) => r.pairSources(k));
    assert.deepEqual(traced, [[2, 0], [2, 3]]);
    same(r.rightRow(0), mapRow("m"));
    same(r.rightRow(3), mapRow("q"));
  });

  test("remove m: four pairs; e2 traces to q alone", () => {
    const maps = mapSet(["n", "p", "q"]);
    const m = new ExpressionWork();
    const r = ran(JOIN, [["tools", SEVEN], ["mappings", maps]], m);
    expectJoin(r, ["n", "p", "q"], [["e", "q", 1, 2], ["e2", "q", 2, 2], ["s", "n", 3, 0], ["t", "p", 4, 1]]);
    // 7 × 10 + 3 × 2 = 76.
    assert.equal(m.executed, 76);
    assert.equal(m.pairs, 4);
    expectDigest(r.result, 361, DIGEST.npq);
    const left = ran(checkedOp(project("J", field(row, "left")), [["J", "relation", JOINED]]), [["J", r.result]]);
    expectDigest(left.result, 194, DIGEST.hits, "projecting left still gives the same four rows");
    assert.deepEqual(contributors(left), [[0], [1], [2], [3]]);
    const [k] = contributors(left)[1]!;
    assert.deepEqual(r.pairSources(k!), [2, 2]);
    same(r.inputRow(2), toolRow("e2"));
    same(r.rightRow(2), mapRow("q"));
  });

  test("remove m and q: (s,n) and (t,p); projecting left gives the 126 octets of §12", () => {
    const r = ran(JOIN, [["tools", SEVEN], ["mappings", mapSet(["n", "p"])]]);
    expectJoin(r, ["n", "p"], [["s", "n", 3, 0], ["t", "p", 4, 1]]);
    expectDigest(r.result, 239, DIGEST.np);
    const left = ran(checkedOp(project("J", field(row, "left")), [["J", "relation", JOINED]]), [["J", r.result]]);
    expectDigest(left.result, 126, DIGEST.st);
    // e2 now requests nothing, and its key survives.
    assert.equal(links(r).groups[2], null);
    same(r.leftKey(2), keyValue(some(T("build")), "subject", "status"));
  });

  test("replace m by m2: every position stays; pairs 0 and 2 contain m2", () => {
    const maps = make(mappings, [mapInput("m", "m2"), mapInput("n"), mapInput("p"), mapInput("q")]);
    const before = ran(JOIN, [["tools", SEVEN], ["mappings", MNPQ]]);
    const after = ran(JOIN, [["tools", SEVEN], ["mappings", maps]]);
    expectJoin(after, MAP_ORDER, INITIAL_PAIRS, { m: "m2" });
    assert.deepEqual(after.links(), before.links());
    expectDigest(after.result, 485, DIGEST.m2npq);
    for (const k of [0, 2]) same(after.rightRow(after.pairSources(k)[1]), mapRow("m", "m2"));
  });

  test("an empty input on either side gives the same typed empty join", (t) => {
    const m = new ExpressionWork();
    const noMaps = ran(JOIN, [["tools", SEVEN], ["mappings", NO_MAPS]], m);
    // E still runs on every tool: 70.
    assert.equal(m.executed, 70);
    assert.equal(m.pairs, 0);
    expectDigest(noMaps.result, 139, DIGEST.none);
    assert.deepEqual(noMaps.links(), { kind: "join", groups: [null, null, null, null, null, null, null], pairs: [] });
    same(noMaps.rightInput!, NO_MAPS);
    const tm = new ExpressionWork();
    const noTools = ran(JOIN, [["tools", NO_TOOLS], ["mappings", MNPQ]], tm);
    // F still runs on every mapping and groups them: 8.
    assert.equal(tm.executed, 8);
    expectDigest(noTools.result, 139, DIGEST.none);
    assert.deepEqual(noTools.storage(), { requests: 0, references: 0, groups: 3, positions: 4 });
    assert.deepEqual(noTools.group(1), [0, 3]);
    same(noTools.input, NO_TOOLS);
    // The empty result is the Set node over 17 type nodes.
    assert.equal(noTools.resultNodes, 18);
    report(t, "join with no tools", tm, noTools);
    for (const op of [JOIN]) {
      invalidBinding(op, [["tools", NO_TOOLS]], "omitted mappings, empty tools");
      invalidBinding(op, [["mappings", NO_MAPS]], "omitted tools, empty mappings");
      invalidBinding(op, [["tools", NO_TOOLS], ["mappings", make(set(record(["id", text])), [])]], "wrong schema, empty");
    }
  });

  test("reversed deliveries with e, m and q repeated return the same six pairs and links", () => {
    const tl = toolSet(["e2", "u", "e", "t", "b", "s", "e", "r", "e"]);
    const maps = mapSet(["q", "p", "m", "n", "m", "q"]);
    const x = ran(JOIN, [["mappings", maps], ["tools", tl]]);
    const y = ran(JOIN, [["tools", SEVEN], ["mappings", MNPQ]]);
    expectJoin(x, MAP_ORDER, INITIAL_PAIRS);
    assert.deepEqual(x.links(), y.links());
    assert.equal(hex(encodeValue(x.result).digest), DIGEST.mnpq);
  });

  test("one pair and its two source rows are inspectable alone; copies do not reach the run", () => {
    const item = joinOf("tools", "mappings", E, F);
    const decls: ParameterDeclaration[] = [["tools", "relation", tools], ["mappings", "relation", mappings]];
    const op = checkedOp(item, decls);
    const bindings: Binding[] = [["tools", SEVEN], ["mappings", MNPQ]];
    const r = ran(op, bindings);
    const before = r.links();
    // Mutate everything the caller holds or was handed.
    item[0] = "match";
    item.push("present");
    (item[2] as unknown[])[0] = "tools";
    (decls[1] as unknown as unknown[])[2] = { kind: "bool" };
    decls.pop();
    (bindings[1] as unknown as unknown[])[1] = NO_MAPS;
    bindings.pop();
    const l = links(r);
    l.pairs[0]![0] = 6;
    l.pairs[1] = [0, 0];
    l.pairs.pop();
    l.groups[1] = null;
    const sources = r.pairSources(3);
    sources[0] = 0;
    sources.pop();
    r.group(1).push(7);
    const listed = r.bindings();
    listed[0]![1] = NO_MAPS;
    (inspectValue(r.resultRow(0)).value as unknown[]).pop();
    (inspectValue(r.result).value as unknown[]).pop();
    assert.deepEqual(r.links(), before);
    assert.deepEqual(r.pairSources(3), [2, 3]);
    assert.deepEqual(r.group(1), [0, 3]);
    expectJoin(r, MAP_ORDER, INITIAL_PAIRS);
    assert.equal(op.kind, "join");
    assert.deepEqual(operationType(op), JOINED);
    const again = ran(op, [["tools", SEVEN], ["mappings", MNPQ]]);
    assert.deepEqual(again.links(), before);
    // Range checks: six pairs only.
    assert.throws(() => r.pairSources(6), RangeError);
    assert.throws(() => r.pairSources(-1), RangeError);
    assert.throws(() => r.pairSources(1.5), RangeError);
    const match = ran(checkedOp(matchOf("tools", "mappings", E, F, "present"), DECLS), [["tools", SEVEN], ["mappings", MNPQ]]);
    assert.throws(() => match.pairSources(0), TypeError);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §13, "Two tools on supplied rows"

describe("relations.md §13: two tools on supplied rows", () => {
  // Fields in name order: result, source, ticket.
  const twoRow = record(["result", tuple(text, text)], ["source", text], ["ticket", record(["area", option(text)], ["kind", text])]);
  const TWO: Record<string, [unknown, string, string, string]> = {
    e: [some(T("build")), "subject", "status", "ship"],
    s: [some(T("desk")), "subject", "verdict", "block"],
    b: [some(T("build")), "subject", "verdict", "ship"],
  };
  const twoInput = (label: string) => {
    const [area, kind, role, answer] = TWO[label]!;
    return [["source", T(label)], ["result", [T(role), T(answer)]], ["ticket", [["kind", T(kind)], ["area", area]]]];
  };
  const decls: ParameterDeclaration[] = [["tools", "relation", set(twoRow)], ["mappings", "relation", mappings]];
  const op = checkedOp(joinOf("tools", "mappings", E, F), decls);
  const absentOp = checkedOp(matchOf("tools", "mappings", E, F, "absent"), decls);
  const triple = record(["mapping", text], ["source", text], ["value", text]);
  const toTriple = rec(
    ["mapping", field(field(row, "right"), "id")],
    ["source", field(field(row, "left"), "source")],
    ["value", field(field(field(row, "left"), "result"), 1)],
  );
  const tripleOp = checkedOp(project("J", toTriple), [["J", "relation", pairOf(twoRow, mappingRow)]]);
  const valueOp = checkedOp(project("T", rec(["value", field(row, "value")])), [["T", "relation", set(triple)]]);
  const triples = (rows: [string, string, string][]) =>
    make(set(triple), rows.map(([mp, src, v]) => [["mapping", T(mp)], ["source", T(src)], ["value", T(v)]]));
  // In whole-row order the tools are e (status), s (verdict, block), b (verdict, ship).
  const ORDER = ["e", "s", "b"];

  for (const [labels, pairs, expected, unmatched, octets, digest, display] of [
    [["m", "n"], [[0, 0], [1, 1]], [["m", "e", "ship"], ["n", "s", "block"]], ["b"], 83,
      "b48616359558b11b542b302c94387b4de3e2dea7ed1ebd5f476642da808ceb54", [["block", [1]], ["ship", [0]]]],
    [["m"], [[0, 0]], [["m", "e", "ship"]], ["s", "b"], 72,
      "3f793ae8bfb36222ffc7a1e66d2d159fa1a0f5ba6e558d32df7817cbd64b692e", [["ship", [0]]]],
  ] as [string[], [number, number][], [string, string, string][], string[], number, string, [string, number[]][]][]) {
    test(`mappings ${labels.join(", ")}: exact triples, unmatched ${unmatched.join(", ")}`, () => {
      const r = ran(op, [["tools", make(set(twoRow), ["b", "s", "e"].map(twoInput))], ["mappings", mapSet(labels)]]);
      assert.deepEqual(links(r).pairs, pairs);
      const missed = ORDER.filter((_, i) => links(r).groups[i] === null);
      assert.deepEqual(missed, unmatched);
      // The absent match on the same keys returns exactly the unmatched sources.
      const absent = ran(absentOp, [["tools", r.input], ["mappings", r.rightInput!]]);
      same(absent.result, make(set(twoRow), unmatched.map(twoInput)));
      const t = ran(tripleOp, [["J", r.result]]);
      same(t.result, triples(expected));
      expectDigest(t.result, octets, digest);
      assert.deepEqual(contributors(t), expected.map((_, k) => [k]));
      const v = ran(valueOp, [["T", t.result]]);
      same(v.result, make(set(record(["value", text])), display.map(([x]) => [["value", T(x)]])));
      assert.deepEqual(contributors(v), display.map(([, c]) => c));
      // Only e supplies "ship": trace the ship display row through the triple to tool e.
      const ship = display.findIndex(([x]) => x === "ship");
      const [k] = contributors(v)[ship]!;
      const [li] = r.pairSources(contributors(t)[k!]![0]!);
      assert.equal(ORDER[li], "e");
    });
  }
});

// ---------------------------------------------------------------------------------------------
// relations.md §§3 and 4

describe("relations.md §§3 and 4: pairs, projections and constant keys", () => {
  test("§3: join on (filing, context, role) gives (e,m), (s,n), (t,p); b keeps an empty group", () => {
    const candidate = record(["id", ref], ["filing", text], ["context", option(text)], ["role", text]);
    const mapping = record(["id", ref], ["filing", text], ["context", option(text)], ["role", text], ["field", entity]);
    const cand = (id: number, context: unknown, role: string) =>
      [["id", R(id)], ["filing", T("subject")], ["context", context], ["role", T(role)]];
    const candidates = make(set(candidate), [
      cand(1, some(T("build")), "status"), cand(2, some(T("desk")), "verdict"),
      cand(3, some(T("build")), "verdict"), cand(4, none, "verdict"),
    ]);
    const maps = make(set(mapping), [
      [["id", R(11)], ["filing", T("subject")], ["context", some(T("build"))], ["role", T("status")], ["field", En(1)]],
      [["id", R(12)], ["filing", T("subject")], ["context", some(T("desk"))], ["role", T("verdict")], ["field", En(1)]],
      [["id", R(13)], ["filing", T("subject")], ["context", none], ["role", T("verdict")], ["field", En(2)]],
    ]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(candidate)], ["B", "relation", set(mapping)]];
    const k = rec(["context", field(row, "context")], ["filing", field(row, "filing")], ["role", field(row, "role")]);
    const j = ran(checkedOp(joinOf("A", "B", k, k), decls), [["A", candidates], ["B", maps]]);
    // Rows by id: e, s, b, t on the left, m, n, p on the right.
    assert.deepEqual(links(j).pairs, [[0, 0], [1, 1], [3, 2]]);
    assert.deepEqual(groupsOf(j), [[0], [1], [], [2]]);
    same(j.leftKey(2), keyValue(some(T("build")), "subject", "verdict"));
    const idsOp = checkedOp(project("J", rec(["c", field(field(row, "left"), "id")], ["m", field(field(row, "right"), "id")])),
      [["J", "relation", pairOf(candidate, mapping)]]);
    const ids = ran(idsOp, [["J", j.result]]);
    same(ids.result, make(set(record(["c", ref], ["m", ref])), [[["c", R(1)], ["m", R(11)]], [["c", R(2)], ["m", R(12)]], [["c", R(4)], ["m", R(13)]]]));
  });

  const aRow = record(["review", ref], ["run", entity]);
  const bRow = record(["run", entity], ["use", ref]);
  const [U, V, W] = [En(0x75), En(0x76), En(0x77)];
  const A = make(set(aRow), [[["review", R(0xa)], ["run", U]], [["review", R(0xb)], ["run", U]], [["review", R(0xc)], ["run", V]]]);
  const bInputs = [
    [["use", R(0xd)], ["run", U]], [["use", R(0xe)], ["run", U]], [["use", R(0xf)], ["run", U]],
    [["use", R(0x10)], ["run", W]], [["use", R(0x11)], ["run", W]],
  ];
  const Bset = make(set(bRow), bInputs);
  const decls: ParameterDeclaration[] = [["A", "relation", set(aRow)], ["B", "relation", set(bRow)]];
  const run = field(row, "run");

  test("§4: six pairs on run, 8 type and 43 payload nodes; three projection groups on use", (t) => {
    const m = new ExpressionWork();
    const j = ran(checkedOp(joinOf("A", "B", run, run), decls), [["A", A], ["B", Bset]], m);
    // A by review: a, b, c. B by run, then use: d, e, f, g, h.
    assert.deepEqual(links(j).pairs, [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]]);
    assert.deepEqual(groupsOf(j), [[0, 1, 2], [0, 1, 2], []]);
    // Set, record and two rows of three type nodes: 8. Payload: 1 + 6 × (1 + 3 + 3) = 43.
    assert.equal(typeNodeCount(operationType(checkedOp(joinOf("A", "B", run, run), decls))), 8);
    assert.equal(j.resultNodes, 8 + 43);
    assert.equal(m.pairs, 6);
    // The group on w adds no output nodes: the same join without g and h has the same size.
    const without = ran(checkedOp(joinOf("A", "B", run, run), decls), [["A", A], ["B", make(set(bRow), bInputs.slice(0, 3))]]);
    assert.equal(without.resultNodes, 51);
    same(without.result, j.result);
    const use = ran(checkedOp(project("J", rec(["use", field(field(row, "right"), "use")])), [["J", "relation", pairOf(aRow, bRow)]]),
      [["J", j.result]]);
    // d, e and f, two contributors each.
    assert.deepEqual(contributors(use), [[0, 3], [1, 4], [2, 5]]);
    report(t, "§4 join", m, j);
  });

  test("§4: the empty record as both keys pairs every row with every row: 15 pairs", () => {
    const m = new ExpressionWork();
    const j = ran(checkedOp(joinOf("A", "B", rec(), rec()), decls), [["A", A], ["B", Bset]], m);
    const all: [number, number][] = [];
    for (let i = 0; i < 3; i += 1) for (let k = 0; k < 5; k += 1) all.push([i, k]);
    assert.deepEqual(links(j).pairs, all);
    assert.equal(m.pairs, 15);
    // 8 + 1 + 15 × 7.
    assert.equal(j.resultNodes, 114);
  });
});

// ---------------------------------------------------------------------------------------------
// Static refusals, bindings and key shapes

describe("static refusals, bindings and key shapes", () => {
  const numRow = record(["v", num]);
  const AB: ParameterDeclaration[] = [["A", "relation", set(numRow)], ["B", "relation", set(numRow)]];
  const v = field(row, "v");

  test("malformed arity, a value operand, incompatible keys and crossed row scopes are invalid-program", () => {
    invalidProgram(["join", ["A"], ["B"], v], AB, "four items");
    invalidProgram(["join", ["A"], ["B"], v, v, "present"], AB, "a match mode");
    invalidProgram(["join", ["A"], ["B"]], AB, "no keys");
    invalidProgram(["join", "A", ["B"], v, v], AB, "a bare operand");
    invalidProgram(joinOf("A", "C", v, v), AB, "an unknown operand");
    invalidProgram(joinOf("A", "B", v, v), [["A", "relation", set(numRow)], ["B", "value", set(numRow)]], "a value operand");
    invalidProgram(joinOf("A", "B", v, v), [["A", "value", set(numRow)], ["B", "relation", set(numRow)]], "a value left operand");
    const refs: ParameterDeclaration[] = [["A", "relation", set(record(["r", ref]))], ["B", "relation", set(record(["r", option(ref)]))]];
    invalidProgram(joinOf("A", "B", field(row, "r"), field(row, "r")), refs, "Ref against Option(Ref)");
    invalidProgram(joinOf("A", "B", v, bin("eq", v, v)), AB, "Number against Bool");
    // The left key cannot see a field that only the right row has, and the reverse.
    const crossed: ParameterDeclaration[] = [["A", "relation", set(record(["a", num]))], ["B", "relation", set(record(["b", num]))]];
    assert.ok(checkOperation(joinOf("A", "B", field(row, "a"), field(row, "b")), crossed).ok);
    invalidProgram(joinOf("A", "B", field(row, "b"), field(row, "b")), crossed, "the right field on the left");
    invalidProgram(joinOf("A", "B", field(row, "a"), field(row, "a")), crossed, "the left field on the right");
  });

  test("each operation field is read once per appearance", () => {
    let reads = 0;
    const item: unknown[] = [];
    for (const [i, x] of ["join", ["tools"], ["mappings"], E, F].entries()) {
      Object.defineProperty(item, i, { get: () => { reads += 1; return x; }, enumerable: true });
    }
    checkedOp(item, DECLS);
    assert.equal(reads, 5);
  });

  test("a wrong or missing argument with the other input empty is invalid-binding before execution", () => {
    const op = checkedOp(joinOf("A", "B", v, v), [...AB, ["unused", "value", bool]]);
    const empty = make(set(numRow), []);
    const one = make(set(numRow), [[["v", N(1)]]]);
    for (const [bindings, label] of [
      [[["A", empty], ["unused", TRUE]], "missing right, empty left"],
      [[["B", empty], ["unused", TRUE]], "missing left, empty right"],
      [[["A", one], ["B", make(set(record(["w", num])), [])], ["unused", TRUE]], "wrong right schema, empty"],
      [[["A", make(set(record(["w", num])), [])], ["B", one], ["unused", TRUE]], "wrong left schema, empty"],
      [[["A", empty], ["B", empty], ["unused", make(text, T("x"))]], "a wrong unused binding"],
      [[["A", empty], ["B", empty]], "a missing unused binding"],
    ] as [Binding[], string][]) {
      const m = new ExpressionWork();
      invalidBinding(op, bindings, label, m);
      assert.equal(m.executed, 0, label);
    }
  });

  test("a self join on different fields keeps its two roles apart", () => {
    const edge = record(["from", text], ["to", text]);
    const decls: ParameterDeclaration[] = [["G", "relation", set(edge)]];
    const G = make(set(edge), [["a", "b"], ["b", "c"], ["b", "d"], ["c", "a"]].map(([f, t]) => [["from", T(f!)], ["to", T(t!)]]));
    const m = new ExpressionWork();
    const op = checkedOp(joinOf("G", "G", field(row, "to"), field(row, "from")), decls, m);
    // One declaration of 4 nodes; the result holds the row type twice: 1 + 1 + 3 + 3.
    assert.equal(m.declarationNodes, 4);
    assert.equal(typeNodeCount(operationType(op)), 8);
    const r = ran(op, [["G", G]]);
    // Left keys by edge (a,b), (b,c), (b,d), (c,a): b, c, d, a. Right keys: a, b, b, c.
    assert.deepEqual(links(r).pairs, [[0, 1], [0, 2], [1, 3], [3, 0]]);
    assert.deepEqual(groupsOf(r), [[1, 2], [3], [], [0]]);
    assert.equal(r.input, G);
    assert.equal(r.rightInput, G);
    assert.equal(op.operand, "G");
    assert.equal(op.rightOperand, "G");
    same(r.leftKey(2), make(text, T("d")));
  });

  test("whole tuple rows as keys, and exact rational keys that collide as floating point", () => {
    const pair = tuple(text, num);
    const tdecls: ParameterDeclaration[] = [["A", "relation", set(pair)], ["B", "relation", set(pair)]];
    const A = make(set(pair), [[T("x"), N(1)], [T("y"), N(2)]]);
    const Bs = make(set(pair), [[T("z"), N(3)], [T("x"), N(1)]]);
    const r = ran(checkedOp(joinOf("A", "B", row, row), tdecls), [["A", A], ["B", Bs]]);
    // A: (x,1), (y,2). B: (x,1), (z,3).
    assert.deepEqual(links(r).pairs, [[0, 0]]);
    same(r.result, make(pairOf(pair, pair), [[["left", [T("x"), N(1)]], ["right", [T("x"), N(1)]]]]));
    const two53 = 2n ** 53n;
    const near = N(6004799503160661n, 18014398509481984n);
    assert.equal(1 / 3, 6004799503160661 / 18014398509481984);
    const nA = make(set(numRow), [[["v", N(1, 3)]], [["v", N(two53)]], [["v", N(1, 2)]]]);
    const nB = make(set(numRow), [[["v", near]], [["v", N(two53 + 1n)]], [["v", N(1, 2)]]]);
    const j = ran(checkedOp(joinOf("A", "B", v, v), AB), [["A", nA], ["B", nB]]);
    // A: 1/3, 1/2, 2^53. B: the double below 1/3, 1/2, 2^53 + 1. Only 1/2 pairs.
    assert.deepEqual(links(j).pairs, [[1, 1]]);
    assert.deepEqual(groupsOf(j), [[], [1], []]);
  });
});

// ---------------------------------------------------------------------------------------------
// The size bound: docs/alg2/3-7-join.md, "Bound the output before forming any pair"

const idRow = record(["id", time]);
const flagRow = record(["flags", list(bool)]);
const ids = (n: number) => make(set(idRow), Array.from({ length: n }, (_, i) => [["id", Tm(i)]]));
const flagList = (n: number) => Array.from({ length: n }, () => B(true));
const flagRows = (...counts: number[]) => make(set(flagRow), counts.map((n) => [["flags", flagList(n)]]));

describe("the size bound", () => {
  // Constant keys. The result type: Set, record, {flags List(Bool)} = 3, {id Time} = 2: 7.
  // A flags row with f flags has f + 2 payload nodes; an id row has 2.
  const FI: ParameterDeclaration[] = [["A", "relation", set(flagRow)], ["B", "relation", set(idRow)]];
  const IF: ParameterDeclaration[] = [["A", "relation", set(idRow)], ["B", "relation", set(flagRow)]];
  const flagsLeft = checkedOp(joinOf("A", "B", lit(TRUE), lit(TRUE)), FI);
  const flagsRight = checkedOp(joinOf("A", "B", lit(TRUE), lit(TRUE)), IF);

  test("one flags row and one id row: 65,523 flags fit at 65,536 nodes; one more stops with no pair", (t) => {
    for (const [op, args] of [
      [flagsLeft, (f: number, n: number): Binding[] => [["A", flagRows(f)], ["B", ids(n)]]],
      [flagsRight, (f: number, n: number): Binding[] => [["A", ids(n)], ["B", flagRows(f)]]],
    ] as [CheckedOperation, (f: number, n: number) => Binding[]][]) {
      assert.equal(typeNodeCount(operationType(op)), 7);
      // 7 + 1 + (1 + (f + 2) + 2) = f + 13.
      const m = new ExpressionWork();
      const r = ran(op, args(65_523, 1), m);
      assert.equal(r.resultNodes, 65_536);
      assert.equal(m.pairs, 1);
      report(t, "65,523 flags", m, r);
      const stop = new ExpressionWork();
      assert.throws(() => runOperation(op, args(65_524, 1), stop), ExecutionLimit);
      assert.equal(stop.pairs, 0);
      // Two distinct id rows: 8 + 2 × (1 + (f + 2)) + 2 × 2 = 2f + 18. 32,759 fit.
      const two = new ExpressionWork();
      const r2 = ran(op, args(32_759, 2), two);
      assert.equal(r2.resultNodes, 65_536);
      assert.equal(two.pairs, 2);
      const stop2 = new ExpressionWork();
      assert.throws(() => runOperation(op, args(32_760, 2), stop2), ExecutionLimit);
      assert.equal(stop2.pairs, 0, "charging a repeated row once would let this through");
    }
  });

  test("a group of unequal rows: one id row, flags rows of 0 and 65,518 fit; 65,519 stops with no pair", () => {
    // 8 + 2 × (1 + 2) + (2 + (65,518 + 2)) = 65,536. Sized from the first, empty-list row
    // alone, the group would cost 2 × 2 and the total 18 in both cases.
    const m = new ExpressionWork();
    const r = ran(flagsRight, [["A", ids(1)], ["B", flagRows(0, 65_518)]], m);
    assert.equal(r.resultNodes, 65_536);
    assert.equal(m.pairs, 2);
    assert.deepEqual(links(r).pairs, [[0, 0], [0, 1]]);
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(flagsRight, [["A", ids(1)], ["B", flagRows(0, 65_519)]], stop), ExecutionLimit);
    assert.equal(stop.pairs, 0);
  });

  test("a reused join result wrapped in some: the full result stops, a smaller one costs a rebuilt set", () => {
    const resultTy = pairOf(flagRow, idRow);
    const wrap = checkExpression(someOf(param("s")), undefined, [["s", "value", resultTy]]);
    assert.ok(wrap.ok);
    // At 65,536 nodes the Option type node and its payload node cannot fit.
    const full = ran(flagsLeft, [["A", flagRows(65_523)], ["B", ids(1)]]);
    assert.throws(() => runExpression(wrap.expression, undefined, [["s", full.result]]), ExecutionLimit);
    // 65,521 flags: 65,534 nodes, wrapped 65,536.
    const small = ran(flagsLeft, [["A", flagRows(65_521)], ["B", ids(1)]]);
    const rebuilt = make(resultTy, [[["left", [["flags", flagList(65_521)]]], ["right", [["id", Tm(0)]]]]]);
    same(small.result, rebuilt);
    const reused = new ExpressionWork();
    const fresh = new ExpressionWork();
    assert.ok(runExpression(wrap.expression, undefined, [["s", small.result]], reused).ok);
    assert.ok(runExpression(wrap.expression, undefined, [["s", rebuilt]], fresh).ok);
    assert.equal(reused.constructedNodes, fresh.constructedNodes);
    assert.equal(reused.constructedNodes, 65_536);
    // A reused row inside a projection is counted per appearance too.
    const asLeft = ran(checkedOp(project("J", field(row, "left")), [["J", "relation", resultTy]]), [["J", small.result]]);
    same(asLeft.result, flagRows(65_521));
  });

  test("4,096 distinct ids per side: 4,096 links, 20,487 nodes; a constant key stops with no pair", (t) => {
    const II: ParameterDeclaration[] = [["A", "relation", set(idRow)], ["B", "relation", set(idRow)]];
    const m = new ExpressionWork();
    const r = ran(checkedOp(joinOf("A", "B", field(row, "id"), field(row, "id")), II), [["A", ids(4096)], ["B", ids(4096)]], m);
    const l = links(r);
    assert.equal(l.pairs.length, 4096);
    for (let i = 0; i < 4096; i += 1) assert.deepEqual(l.pairs[i], [i, i], `pair ${i}`);
    // Type: Set, record, two rows of 2 = 6. Payload: 1 + 4,096 × (1 + 2 + 2).
    assert.equal(r.resultNodes, 6 + 1 + 4096 * 5);
    assert.equal(r.resultNodes, 20_487);
    assert.ok(m.values.comparisons <= 262_144, `${m.values.comparisons} comparisons`);
    assert.equal(m.pairs, 4096);
    report(t, "4,096 ids joined on id", m, r);
    // 16,777,216 pairs implied. Each left row adds 4,096 × 3 + 4,096 × 2 = 20,480: the
    // fourth exceeds the bound.
    const stop = new ExpressionWork();
    assert.throws(() => runOperation(checkedOp(joinOf("A", "B", lit(TRUE), lit(TRUE)), II), [["A", ids(4096)], ["B", ids(4096)]], stop),
      ExecutionLimit);
    assert.equal(stop.pairs, 0);
    report(t, "4,096 × 4,096 constant key, stopped", stop);
  });

  test("row types of depth 126 fit and 127 stop at check time", () => {
    // A record chain around Bool: depth d has d levels.
    const nested = (d: number): Ty => (d === 2 ? record(["v", bool]) : record(["v", nested(d - 1)]));
    const decls = (d: number): ParameterDeclaration[] => [["A", "relation", set(nested(d))], ["B", "relation", set(nested(d))]];
    const op = checkedOp(joinOf("A", "B", lit(TRUE), lit(TRUE)), decls(126));
    assert.equal(typeLevelCount(operationType(op)), 128);
    const empty = make(set(nested(126)), []);
    assert.equal(ran(op, [["A", empty], ["B", empty]]).resultSize, 0);
    assert.throws(() => checkOperation(joinOf("A", "B", lit(TRUE), lit(TRUE)), decls(127)), ExecutionLimit);
  });

  test("a self join of tuples of 32,766 Bools: the type fits at 65,536; the Set node stops the run", () => {
    const bools = (n: number): Ty => tuple(...Array.from({ length: n }, () => bool));
    const decls: ParameterDeclaration[] = [["A", "relation", set(bools(32_766))]];
    const m = new ExpressionWork();
    const op = checkedOp(joinOf("A", "A", lit(TRUE), lit(TRUE)), decls, m);
    // One declaration: Set, tuple and 32,766 Bools.
    assert.equal(m.declarationNodes, 32_768);
    // Set, record, two tuples of 32,767.
    assert.equal(typeNodeCount(operationType(op)), 65_536);
    invalidBinding(op, [], "omitted binding");
    assert.throws(() => runOperation(op, [["A", make(set(bools(32_766)), [])]]), ExecutionLimit);
    // One more Bool: the declaration of 32,769 fits but the result type does not.
    assert.throws(() => checkOperation(joinOf("A", "A", lit(TRUE), lit(TRUE)), [["A", "relation", set(bools(32_767))]]), ExecutionLimit);
  });
});

// ---------------------------------------------------------------------------------------------
// Evaluation order and the shared run allowances

describe("evaluation order and shared allowances", () => {
  const AB: ParameterDeclaration[] = [["A", "relation", set(idRow)], ["B", "relation", set(idRow)]];
  // y/1 against 1/y for y = 2^8192: 1,025 × 1,025 width units exceed the Number guard.
  const y = 1n << 8192n;
  const E2 = bin("eq", lit(make(num, N(y))), lit(make(num, N(1n, y))));
  const F2 = ["not", E2];
  const ops = [
    ["join", checkedOp(joinOf("A", "B", E2, F2), AB)],
    ["match present", checkedOp(matchOf("A", "B", E2, F2, "present"), AB)],
    ["match absent", checkedOp(matchOf("A", "B", E2, F2, "absent"), AB)],
  ] as const;

  for (const [name, op] of ops) {
    test(`${name}: every left key runs before any right key`, () => {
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
      assert.equal(bad.pairs, 0);
    });
  }

  test("512 rows per side spend exactly the executed allowance; one more row stops", () => {
    // Tuple + row + two full trees of 511 occurrences = 1,024. The unique id in the row
    // keeps the join one-to-one, so an exact fit can return all 512 pairs.
    const tree = doubled(lit(TRUE), 8);
    const k = ["tuple", [row, tree, tree]];
    const op = checkedOp(joinOf("A", "B", k, k), AB);
    const m = new ExpressionWork();
    const args: Binding[] = [["A", ids(512)], ["B", ids(512)]];
    assert.equal(ran(op, args, m).resultSize, 512);
    assert.equal(m.executed, MAX_OPERATION_STEPS);
    assert.equal(m.pairs, 512);
    for (const [left, right] of [[512, 513], [513, 512]] as const) {
      const stop = new ExpressionWork();
      assert.throws(() => runOperation(op, [["A", ids(left)], ["B", ids(right)]], stop), ExecutionLimit);
      assert.equal(stop.pairs, 0);
      assert.equal(stop.executed, MAX_OPERATION_STEPS, `${left} + ${right} stops with the allowance spent`);
    }
    // A shared meter keeps counting; each run has fresh allowances.
    assert.equal(ran(op, args, m).resultSize, 512);
    assert.equal(m.executed, 2 * MAX_OPERATION_STEPS);
  });

  test("key evaluation, sorting and grouping share the component allowance with no left rows", () => {
    const flags = (n: number) => make(list(bool), flagList(n));
    const decls: ParameterDeclaration[] = [...AB, ["k", "value", list(bool)]];
    const op = checkedOp(joinOf("A", "B", param("k"), param("k")), decls);
    const m = new ExpressionWork();
    // Sixteen equal keys take eight comparisons per merge level over four levels.
    // Each visits 1 + 32,767 components. Grouping needs one more comparison.
    assert.throws(() => runOperation(op, [["A", ids(0)], ["B", ids(16)], ["k", flags(32_767)]], m), ExecutionLimit);
    assert.equal(m.executed, 16);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(m.values.comparisons, 33);
    // Equalities in both keys draw on the same allowance: 512 per key of 1,024 components.
    const eqDecls: ParameterDeclaration[] = [...AB, ["p", "value", list(bool)], ["q", "value", list(bool)]];
    const eqKey = doubled(bin("eq", param("p"), param("q")), 9);
    const eqOp = checkedOp(joinOf("A", "B", eqKey, eqKey), eqDecls);
    const eq = new ExpressionWork();
    assert.throws(() => runOperation(eqOp, [["A", ids(1)], ["B", ids(1)], ["p", flags(1023)], ["q", flags(1023)]], eq), ExecutionLimit);
    assert.equal(eq.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(eq.pairs, 0);
  });
});
