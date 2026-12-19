// Slice 3.6 (docs/alg2/3-6-match.md): present and absent match of two supplied relations, with
// every left key, its complete group of right rows and its decision kept.
//
// Expected keys, groups, decisions, positions, counts and digests come from
// vectors/alg2/relations.md §§3, 4, 8, 11 and 12, vectors/alg2/typed-bytes.md §7 and the brief.
// Row orders follow the value order of spec/alg2/01-values.md §1 and are derived by hand below.
// Each expected count is derived by hand next to its assertion. Nothing is read back from the
// witness and then asserted.

import assert from "node:assert/strict";
import { describe, test, type TestContext } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import { Unimplemented } from "../src/restricted.ts";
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
const key: Ty = { kind: "key" };
const ref: Ty = { kind: "ref" };
const entity: Ty = { kind: "entity" };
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
const noneOf = (t: unknown): X => ["none", t];
const someOf = (e: unknown): X => ["some", e];
const kase = (e: unknown, f: unknown, name: unknown, g: unknown): X => ["case", e, f, name, g];
const local = (name: unknown): X => ["local", name];
const matchOf = (a: string, b: string, e: unknown, f: unknown, mode: unknown): X => ["match", [a], [b], e, f, mode];
const project = (name: string, e: unknown): X => ["project", [name], e];
const where = (name: string, e: unknown): X => ["where", [name], e];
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
function invalidBinding(op: CheckedOperation, bindings: readonly Binding[], message?: string) {
  assert.deepEqual(runOperation(op, bindings), { ok: false, reason: "invalid-binding" }, message);
}
function equal(a: Value, b: Value): boolean {
  const c = compareValues(a, b);
  return c.ok && c.order === "equal";
}
function same(a: Value, b: Value, message?: string) {
  assert.deepEqual(compareValues(a, b), { ok: true, order: "equal" }, message);
}
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));
function report(t: TestContext, name: string, m: ExpressionWork, r?: OperationRun) {
  const sizes = r === undefined
    ? ""
    : ` left ${r.inputSize} right ${r.rightSize} output ${r.resultSize} result nodes ${r.resultNodes} storage ${json(r.storage())}`;
  t.diagnostic(`${name}:${sizes} ${json(m.toJSON())}`);
}
type MatchLinks = { mode: string; decisions: boolean[]; kept: number[]; groups: (number | null)[] };
function links(r: OperationRun): MatchLinks {
  const l = r.links();
  assert.equal(l.kind, "match");
  return l as MatchLinks;
}
/** The right positions behind each left position: [] for a miss. Reads one group per request. */
function groupsOf(r: OperationRun): number[][] {
  return links(r).groups.map((g) => (g === null ? [] : r.group(g)));
}
function expectDigest(v: Value, octets: number, digest: string, message?: string) {
  const encoded = encodeValue(v);
  assert.equal(encoded.bytes.length, octets, message);
  assert.equal(hex(encoded.digest), digest, message);
}

// ---------------------------------------------------------------------------------------------
// relations.md §12: which mappings still support a match?

const mappingKey = record(["context", option(text)], ["filing", text], ["role", text]);
// Fields in name order, as a checked type shows them: result precedes ticket.
const ticketRow = record(["result", tuple(text, target)], ["ticket", record(["area", option(text)], ["kind", text])]);
const tools = set(ticketRow);
// id precedes mapping.
const mappingRow = record(["id", text], ["mapping", mappingKey]);
const mappings = set(mappingRow);
const DECLS: ParameterDeclaration[] = [["tools", "relation", tools], ["mappings", "relation", mappings]];

// The seven §10 rows. "e again" is e2.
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

// The §12 mapping rows by id. m and q share a key.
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

// Left: the §9 record. Ten occurrences: one record and three paths of two selections and a row each.
const E = rec(
  ["context", field(field(row, "ticket"), "area")],
  ["filing", field(field(row, "ticket"), "kind")],
  ["role", field(field(row, "result"), 0)],
);
// Right: row.mapping. Two occurrences.
const F = field(row, "mapping");
const PRESENT = checkedOp(matchOf("tools", "mappings", E, F, "present"), DECLS);
const ABSENT = checkedOp(matchOf("tools", "mappings", E, F, "absent"), DECLS);

const DIGEST = {
  mappings: "ed593eaad3faa5ee377e8cb3cbc45d8b51c13dc79a6400a8aeec40c1d8dd665d",
  tools: "1a8c2ee8911d315d439962c321e67f3f6d519f313df25282c25d66a2901fd4d8",
  hits: "3c780b0b685430ba5d200d0b7828213f284af5b80ace67e49a8e2bceb9f786ea",
  misses: "def8b77acd1a107a05e37a8b2efcab94e84037a3e4321bcb6c69072d873ea770",
  st: "65d176946a8dc8e09ae4f755b329ad91114b9ad4cd4fc56a2f2c7ca941f950e8",
  rest: "bd67a4b6e16b01715b96365cb9291dbe703a2574308d4ab9369cfb2121cf11cb",
  empty: "1b2e817a81b6b99ace677a7e1fcc181d2c20afbcc4851a02d80b75b70129eb9f",
};
const SEVEN = toolSet(["e", "s", "b", "t", "r", "u", "e2"]);
const NO_TOOLS = toolSet([]);
const MNPQ = mapSet(["m", "n", "p", "q"]);
const NO_MAPS = mapSet([]);

/** The left labels at each position of an ordered subset of TOOL_ORDER. */
const ordered = (labels: readonly string[]) => TOOL_ORDER.filter((l) => labels.includes(l));
const at = (order: readonly string[], positions: readonly number[]) => positions.map((i) => order[i]!);

/**
 * Check a run of both modes over the given tools and mappings against the expected right ids
 * for each tool label. Also resolves every group position to its actual right row.
 */
function expectMatch(
  r: OperationRun,
  toolOrder: readonly string[],
  mapOrder: readonly string[],
  witnesses: Readonly<Record<string, readonly string[]>>,
) {
  const mode = r.mode;
  const l = links(r);
  assert.equal(l.mode, mode);
  assert.equal(r.inputSize, toolOrder.length);
  assert.equal(r.rightSize, mapOrder.length);
  const groups = groupsOf(r);
  toolOrder.forEach((label, i) => {
    same(r.inputRow(i), toolRow(label), `left position ${i} is ${label}`);
    const ids = witnesses[label] ?? [];
    const group = groups[i]!;
    assert.deepEqual(at(mapOrder, group), ids, `the group of ${label}`);
    // Resolve each stored position to the row this run retained.
    group.forEach((j, k) => same(r.rightRow(j), mapRow(mapOrder[j]!, ids[k]), `${label} → ${ids[k]}`));
    assert.equal(l.decisions[i], (ids.length > 0) === (mode === "present"), `the decision for ${label}`);
    const [area, kind, role] = ROWS[label]!;
    same(r.leftKey(i), keyValue(area, kind, role), `the key of ${label}`);
  });
  const kept = toolOrder.filter((label) => ((witnesses[label] ?? []).length > 0) === (mode === "present"));
  assert.deepEqual(at(toolOrder, l.kept), kept);
  kept.forEach((label, j) => same(r.resultRow(j), toolRow(label)));
  same(r.result, toolSet(kept));
  assert.deepEqual(inspectValue(r.result).type, tools, "the schema survives");
}

const INITIAL = { e: ["m", "q"], e2: ["m", "q"], s: ["n"], t: ["p"] };
const MAP_ORDER = ["m", "n", "p", "q"];

describe("relations.md §12: which mappings still support a match", () => {
  test("each mode checks twelve occurrences once and keeps the type of tools", (t) => {
    for (const mode of ["present", "absent"] as const) {
      const m = new ExpressionWork();
      const op = checkedOp(matchOf("tools", "mappings", E, F, mode), DECLS, m);
      // E has 10 occurrences and F has 2.
      assert.equal(m.checked, 12);
      // tools: Set + record, result tuple, Text, Target, ticket record, Option, Text, Text = 9.
      // mappings: Set, record, Text, mapping record, Option, Text, Text, Text = 8. Each once.
      assert.equal(m.declarationNodes, 17);
      // The only structural check is the final key comparison: record, Option, Text, Text, Text.
      assert.equal(m.values.typeChecks, 5);
      assert.equal(m.executed, 0);
      assert.deepEqual(operationType(op), tools);
      assert.equal(op.kind, "match");
      assert.equal(op.mode, mode);
      assert.equal(op.operand, "tools");
      assert.equal(op.rightOperand, "mappings");
      report(t, `check ${mode}`, m);
    }
  });

  test("the inputs: tools r, e, e2, s, t, u, b and mappings m, n, p, q with their digests", () => {
    expectDigest(MNPQ, 179, DIGEST.mappings);
    expectDigest(SEVEN, 290, DIGEST.tools);
    const r = ran(PRESENT, [["tools", SEVEN], ["mappings", MNPQ]]);
    TOOL_ORDER.forEach((label, i) => same(r.inputRow(i), toolRow(label)));
    // By id: "m" < "n" < "p" < "q".
    MAP_ORDER.forEach((label, j) => same(r.rightRow(j), mapRow(label)));
    same(r.rightInput!, MNPQ);
    assert.equal(r.rightInput, MNPQ, "the bound right input is the supplied Value itself");
    assert.equal(r.input, SEVEN);
  });

  test("initially: every group, both partitions, 78 occurrences, the shared group and the digests", (t) => {
    const bound: Binding[] = [["tools", SEVEN], ["mappings", MNPQ]];
    const pm = new ExpressionWork();
    const p = ran(PRESENT, bound, pm);
    expectMatch(p, TOOL_ORDER, MAP_ORDER, INITIAL);
    // 7 × 10 + 4 × 2 = 78.
    assert.equal(pm.executed, 78);
    assert.equal(pm.checked, 0, "no checking on a run");
    // Binding: every type node of both declared types is visited once, 9 + 8.
    assert.equal(pm.values.typeChecks, 17);
    // Comparisons, derived by hand. Right keys by position: m build/status, n desk, p None,
    // q build/status. The merge sort compares (m,n), (p,q), then merges with (m,p), (m,q), (n,q):
    // 5, giving p, m, q, n. Grouping compares p:m, m:q, m:n: 3. Groups: 0 = None [2],
    // 1 = build/status [0,3], 2 = desk [1]. Lookups start at group 1: r (reviewer < subject)
    // then group 0: 2; e and e2 hit at once: 1 each; s, t, u and b need two each. Total 20.
    assert.equal(pm.values.comparisons, 20);
    assert.deepEqual(links(p).groups, [null, 1, 1, 2, 0, null, null], "e and e2 request one shared group");
    assert.deepEqual(p.group(1), [0, 3]);
    assert.deepEqual(p.storage(), { requests: 7, references: 4, groups: 3, positions: 4 });
    expectDigest(p.result, 194, DIGEST.hits);
    report(t, "present, initial", pm, p);

    const am = new ExpressionWork();
    const a = ran(ABSENT, bound, am);
    expectMatch(a, TOOL_ORDER, MAP_ORDER, INITIAL);
    assert.equal(am.executed, 78);
    assert.deepEqual(links(a).groups, [null, 1, 1, 2, 0, null, null], "absent keeps the same groups");
    expectDigest(a.result, 171, DIGEST.misses);
    // The misses have different keys.
    for (const [i, area, kind, role] of [[0, some(T("build")), "reviewer", "status"], [5, some(T("")), "subject", "verdict"],
      [6, some(T("build")), "subject", "verdict"]] as const) {
      same(a.leftKey(i), keyValue(area, kind, role));
    }
    // The two modes partition tools.
    assert.deepEqual(links(p).decisions.map((d) => !d), links(a).decisions);
    same(p.result, toolSet(["e", "e2", "s", "t"]));
    same(a.result, toolSet(["r", "u", "b"]));
    report(t, "absent, initial", am, a);
  });

  test("remove m: e and e2 keep q alone; s and t keep n and p at moved positions", (t) => {
    const maps = mapSet(["n", "p", "q"]);
    const order = ["n", "p", "q"];
    const pm = new ExpressionWork();
    const p = ran(PRESENT, [["tools", SEVEN], ["mappings", maps]], pm);
    const witnesses = { e: ["q"], e2: ["q"], s: ["n"], t: ["p"] };
    expectMatch(p, TOOL_ORDER, order, witnesses);
    // 7 × 10 + 3 × 2 = 76.
    assert.equal(pm.executed, 76);
    // The group of e changed from [0,3] to [2]; s and t move from 1 and 2 to 0 and 1.
    assert.deepEqual(groupsOf(p)[1], [2]);
    assert.deepEqual(groupsOf(p)[2], [2]);
    assert.deepEqual(groupsOf(p)[3], [0]);
    assert.deepEqual(groupsOf(p)[4], [1]);
    same(p.rightRow(0), mapRow("n"));
    same(p.rightRow(1), mapRow("p"));
    expectDigest(p.result, 194, DIGEST.hits, "byte-identical present result");
    const a = ran(ABSENT, [["tools", SEVEN], ["mappings", maps]]);
    expectMatch(a, TOOL_ORDER, order, witnesses);
    expectDigest(a.result, 171, DIGEST.misses, "byte-identical absent result");
    assert.deepEqual(p.storage(), { requests: 7, references: 4, groups: 3, positions: 3 });
    report(t, "present without m", pm, p);
  });

  test("remove m and q: e and e2 move to the absent result", () => {
    const maps = mapSet(["n", "p"]);
    const order = ["n", "p"];
    const witnesses = { s: ["n"], t: ["p"] };
    const pm = new ExpressionWork();
    const p = ran(PRESENT, [["tools", SEVEN], ["mappings", maps]], pm);
    expectMatch(p, TOOL_ORDER, order, witnesses);
    // 7 × 10 + 2 × 2 = 74.
    assert.equal(pm.executed, 74);
    expectDigest(p.result, 126, DIGEST.st);
    const a = ran(ABSENT, [["tools", SEVEN], ["mappings", maps]]);
    expectMatch(a, TOOL_ORDER, order, witnesses);
    expectDigest(a.result, 239, DIGEST.rest);
    assert.deepEqual(a.storage(), { requests: 7, references: 2, groups: 2, positions: 2 });
  });

  test("no mappings: present is the typed empty relation and absent returns all tools", () => {
    const pm = new ExpressionWork();
    const p = ran(PRESENT, [["tools", SEVEN], ["mappings", NO_MAPS]], pm);
    expectMatch(p, TOOL_ORDER, [], {});
    // E still runs on every tool: 7 × 10 = 70.
    assert.equal(pm.executed, 70);
    assert.equal(pm.values.comparisons, 0, "no groups to search");
    expectDigest(p.result, 75, DIGEST.empty);
    const a = ran(ABSENT, [["tools", SEVEN], ["mappings", NO_MAPS]]);
    expectMatch(a, TOOL_ORDER, [], {});
    expectDigest(a.result, 290, DIGEST.tools);
    same(a.result, SEVEN);
    assert.deepEqual(a.storage(), { requests: 7, references: 0, groups: 0, positions: 0 });
  });

  test("no tools: both results are empty; F still runs on every mapping and groups them", () => {
    for (const op of [PRESENT, ABSENT]) {
      const m = new ExpressionWork();
      const r = ran(op, [["tools", NO_TOOLS], ["mappings", MNPQ]], m);
      // 4 × 2 = 8.
      assert.equal(m.executed, 8);
      assert.equal(r.resultSize, 0);
      expectDigest(r.result, 75, DIGEST.empty);
      assert.deepEqual(r.links(), { kind: "match", mode: op.mode, decisions: [], kept: [], groups: [] });
      // Every retained right position is stored even though no group is requested.
      assert.deepEqual(r.storage(), { requests: 0, references: 0, groups: 3, positions: 4 });
      assert.deepEqual(r.group(1), [0, 3]);
      same(r.groupKey(1), keyValue(some(T("build")), "subject", "status"));
    }
    for (const maps of [NO_MAPS, MNPQ]) {
      for (const op of [PRESENT, ABSENT]) expectDigest(ran(op, [["tools", NO_TOOLS], ["mappings", maps]]).result, 75, DIGEST.empty);
    }
  });

  test("an omitted argument never supplies an empty relation", () => {
    for (const op of [PRESENT, ABSENT]) {
      invalidBinding(op, [["tools", NO_TOOLS]], "omitted mappings, empty tools");
      invalidBinding(op, [["mappings", NO_MAPS]], "omitted tools, empty mappings");
      invalidBinding(op, [["tools", SEVEN]], "omitted mappings");
      invalidBinding(op, [], "both omitted");
    }
  });

  test("rename m to m2: every position stays; [0,3] now resolves to m2 and q", () => {
    const maps = make(mappings, [mapInput("m", "m2"), mapInput("n"), mapInput("p"), mapInput("q")]);
    for (const op of [PRESENT, ABSENT]) {
      const before = ran(op, [["tools", SEVEN], ["mappings", MNPQ]]);
      const after = ran(op, [["tools", SEVEN], ["mappings", maps]]);
      assert.deepEqual(after.links(), before.links());
      assert.deepEqual(groupsOf(after), groupsOf(before));
      same(after.result, before.result);
      // "m2" < "n", so m2 is still at position 0.
      for (const i of [1, 2]) {
        const [first, second] = groupsOf(after)[i]!;
        assert.deepEqual([first, second], [0, 3]);
        same(after.rightRow(first!), mapRow("m", "m2"));
        same(after.rightRow(second!), mapRow("q"));
        same(before.rightRow(first!), mapRow("m"));
      }
    }
  });

  test("reversed deliveries with e, m and q repeated keep every group and result", () => {
    const tl = toolSet(["e2", "u", "e", "t", "b", "s", "e", "r", "e"]);
    const maps = mapSet(["q", "p", "m", "n", "m", "q"]);
    same(tl, SEVEN, "seven distinct tools");
    same(maps, MNPQ, "four distinct mappings");
    for (const op of [PRESENT, ABSENT]) {
      const x = ran(op, [["mappings", maps], ["tools", tl]]);
      const y = ran(op, [["tools", SEVEN], ["mappings", MNPQ]]);
      expectMatch(x, TOOL_ORDER, MAP_ORDER, INITIAL);
      assert.deepEqual(x.links(), y.links());
      assert.deepEqual(groupsOf(x), groupsOf(y));
      assert.equal(hex(encodeValue(x.result).digest), hex(encodeValue(y.result).digest));
      // Each delivered copy of m names the same row; m and q remain two witnesses.
      assert.deepEqual(groupsOf(x)[1], [0, 3]);
      same(x.rightRow(0), mapRow("m"));
    }
  });

  test("trace e2 to both mappings, then q alone, then the empty group", () => {
    const e2 = 2;
    const traces: [Value, string[], number[]][] = [
      [MNPQ, ["m", "n", "p", "q"], [0, 3]],
      [mapSet(["n", "p", "q"]), ["n", "p", "q"], [2]],
      [mapSet(["n", "p"]), ["n", "p"], []],
    ];
    for (const [maps, order, group] of traces) {
      const r = ran(PRESENT, [["tools", SEVEN], ["mappings", maps]]);
      same(r.inputRow(e2), toolRow("e2"));
      const requested = links(r).groups[e2]!;
      if (group.length === 0) {
        assert.equal(requested, null);
        // The miss still names its key.
        same(r.leftKey(e2), keyValue(some(T("build")), "subject", "status"));
        assert.equal(links(r).decisions[e2], false);
      } else {
        assert.deepEqual(r.group(requested), group);
        same(r.groupKey(requested), r.leftKey(e2));
        assert.deepEqual(at(order, group), group.length === 2 ? ["m", "q"] : ["q"]);
      }
    }
  });

  test("a match result is a relation argument of a projection, unchanged", () => {
    const p = ran(PRESENT, [["tools", SEVEN], ["mappings", MNPQ]]);
    const display = checkedOp(project("tools", rec(["role", field(field(row, "result"), 0)])), [["tools", "relation", tools]]);
    const r = ran(display, [["tools", p.result]]);
    assert.equal(r.input, p.result);
    // e, e2, s, t in order: status, status, verdict, verdict.
    const projected = r.links();
    assert.ok(projected.kind === "project");
    assert.deepEqual(projected.contributors, [[0, 1], [2, 3]]);
    same(r.inputRow(1), toolRow("e2"));
    // Kept position 1 of the match is left position 2: e2 again.
    assert.equal(links(p).kept[1], 2);
    // A match over a where result.
    const w = ran(checkedOp(where("tools", bin("eq", field(field(row, "result"), 0), lit(make(text, T("status"))))), [["tools", "relation", tools]]), [["tools", SEVEN]]);
    const again = ran(PRESENT, [["tools", w.result], ["mappings", MNPQ]]);
    expectMatch(again, ordered(["r", "e", "e2"]), MAP_ORDER, INITIAL);
  });

  test("changes to inspected copies, bindings and syntax leave links intact", () => {
    const item = matchOf("tools", "mappings", E, F, "present");
    const decls: ParameterDeclaration[] = [["tools", "relation", tools], ["mappings", "relation", mappings]];
    const op = checkedOp(item, decls);
    const bindings: Binding[] = [["tools", SEVEN], ["mappings", MNPQ]];
    const r = ran(op, bindings);
    const before = r.links();
    const groupBefore = r.group(1);
    // Mutate everything the caller holds or was handed.
    item[5] = "absent";
    (item[2] as unknown[])[0] = "tools";
    item[4] = ["literal", TRUE];
    (decls[1] as unknown as unknown[])[2] = { kind: "bool" };
    decls.pop();
    (bindings[1] as unknown as unknown[])[1] = NO_MAPS;
    bindings.pop();
    const l = links(r);
    l.decisions[1] = false;
    l.decisions.pop();
    l.kept[0] = 99;
    l.kept.push(5);
    l.groups[1] = 2;
    l.groups.pop();
    r.group(1).push(7);
    const g = r.group(1);
    g[0] = 3;
    const listed = r.bindings();
    listed[0]![1] = NO_MAPS;
    listed.pop();
    (inspectValue(r.leftKey(1)).value as unknown[]).pop();
    (inspectValue(r.result).value as unknown[]).pop();
    assert.deepEqual(r.links(), before);
    assert.deepEqual(r.group(1), groupBefore);
    same(r.leftKey(1), keyValue(some(T("build")), "subject", "status"));
    assert.deepEqual(r.bindings().map(([name]) => name), ["mappings", "tools"]);
    same(r.rightInput!, MNPQ);
    assert.equal(op.mode, "present");
    assert.equal(op.rightOperand, "mappings");
    assert.deepEqual(operationType(op), tools);
    const again = ran(op, [["tools", SEVEN], ["mappings", MNPQ]]);
    assert.deepEqual(again.links(), before);
    expectMatch(again, TOOL_ORDER, MAP_ORDER, INITIAL);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §§3 and 4: the two partitions

describe("relations.md §§3 and 4: present and absent partitions", () => {
  test("§3: e, s and t have a mapping; b does not borrow build from m and verdict from n", () => {
    const candidate = record(["id", ref], ["filing", text], ["context", option(text)], ["role", text]);
    const mapping = record(["id", ref], ["filing", text], ["context", option(text)], ["role", text], ["field", entity]);
    const cand = (id: number, context: unknown, role: string) =>
      [["id", R(id)], ["filing", T("subject")], ["context", context], ["role", T(role)]];
    const CAND: Record<string, unknown> = {
      e: cand(1, some(T("build")), "status"),
      s: cand(2, some(T("desk")), "verdict"),
      b: cand(3, some(T("build")), "verdict"),
      t: cand(4, none, "verdict"),
    };
    const maps = make(set(mapping), [
      [["id", R(11)], ["filing", T("subject")], ["context", some(T("build"))], ["role", T("status")], ["field", En(1)]],
      [["id", R(12)], ["filing", T("subject")], ["context", some(T("desk"))], ["role", T("verdict")], ["field", En(1)]],
      [["id", R(13)], ["filing", T("subject")], ["context", none], ["role", T("verdict")], ["field", En(2)]],
    ]);
    const candidates = make(set(candidate), Object.values(CAND));
    const decls: ParameterDeclaration[] = [["A", "relation", set(candidate)], ["B", "relation", set(mapping)]];
    const k = rec(["context", field(row, "context")], ["filing", field(row, "filing")], ["role", field(row, "role")]);
    const p = ran(checkedOp(matchOf("A", "B", k, k, "present"), decls), [["A", candidates], ["B", maps]]);
    const a = ran(checkedOp(matchOf("A", "B", k, k, "absent"), decls), [["A", candidates], ["B", maps]]);
    same(p.result, make(set(candidate), [CAND.e, CAND.s, CAND.t]));
    same(a.result, make(set(candidate), [CAND.b]));
    // b's group is retained as a miss, with its key.
    const bAt = [0, 1, 2, 3].find((i) => equal(a.inputRow(i), make(candidate, CAND.b)))!;
    assert.equal(links(a).groups[bAt], null);
    same(a.leftKey(bAt), keyValue(some(T("build")), "subject", "verdict"));
    // Each hit has exactly one mapping. t and p match on None.
    for (let i = 0; i < 4; i += 1) assert.equal(groupsOf(p)[i]!.length, i === bAt ? 0 : 1);
    // Dropping None keys from both operands loses (t, p): filter both sides first, then match.
    const somes = (name: string) => where(name, kase(field(row, "context"), lit(make(bool, B(false))), "c", lit(TRUE)));
    const fa = ran(checkedOp(somes("A"), [decls[0]!]), [["A", candidates]]);
    const fb = ran(checkedOp(somes("B"), [decls[1]!]), [["B", maps]]);
    const filtered = ran(checkedOp(matchOf("A", "B", k, k, "absent"), decls), [["A", fa.result], ["B", fb.result]]);
    same(filtered.result, make(set(candidate), [CAND.b]), "t is dropped on the left, not unmapped");
    // Requiring context on the mapping side alone places t in the absent match.
    const oneSided = ran(checkedOp(matchOf("A", "B", k, k, "absent"), decls), [["A", candidates], ["B", fb.result]]);
    same(oneSided.result, make(set(candidate), [CAND.b, CAND.t]));
  });

  test("§4: a and b with the same three witnesses, c absent; nobody requests g and h", (t) => {
    const aRow = record(["review", ref], ["run", entity]);
    const bRow = record(["use", ref], ["run", entity]);
    const [U, V, W] = [En(0x75), En(0x76), En(0x77)];
    const A = make(set(aRow), [[["review", R(0xa)], ["run", U]], [["review", R(0xb)], ["run", U]], [["review", R(0xc)], ["run", V]]]);
    const Bset = make(set(bRow), [
      [["use", R(0xd)], ["run", U]], [["use", R(0xe)], ["run", U]], [["use", R(0xf)], ["run", U]],
      [["use", R(0x10)], ["run", W]], [["use", R(0x11)], ["run", W]],
    ]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(aRow)], ["B", "relation", set(bRow)]];
    const run = field(row, "run");
    // A is ordered by review: a, b, c. B by run and then use: d, e, f, g, h.
    const m = new ExpressionWork();
    const p = ran(checkedOp(matchOf("A", "B", run, run, "present"), decls), [["A", A], ["B", Bset]], m);
    const a = ran(checkedOp(matchOf("A", "B", run, run, "absent"), decls), [["A", A], ["B", Bset]]);
    for (const r of [p, a]) {
      assert.deepEqual(groupsOf(r), [[0, 1, 2], [0, 1, 2], []]);
      const l = links(r);
      assert.equal(l.groups[0], l.groups[1], "a and b share one group");
      // Groups by run: u, then w. Only u is requested.
      assert.deepEqual(r.storage(), { requests: 3, references: 2, groups: 2, positions: 5 });
      const w: number = [0, 1].find((g) => equal(r.groupKey(g), make(entity, W)))!;
      assert.deepEqual(r.group(w), [3, 4], "g and h are retained");
      assert.ok(!l.groups.includes(w), "no left row requests the group of g and h");
    }
    assert.deepEqual(links(p).kept, [0, 1]);
    assert.deepEqual(links(a).kept, [2]);
    same(a.result, make(set(aRow), [[["review", R(0xc)], ["run", V]]]));
    report(t, "§4 present", m, p);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §8 static refusals and bindings in scope

describe("static refusals and bindings", () => {
  test("roster: present match uses a relation; a value declaration is invalid-program", () => {
    const signer = record(["signer", key]);
    const authors = record(["author", key]);
    const A = make(set(authors), [[["author", K(1)]], [["author", K(2)]]]);
    const roster = make(set(signer), [[["signer", K(1)]]]);
    const item = matchOf("A", "roster", field(row, "author"), field(row, "signer"), "present");
    const asRelation: ParameterDeclaration[] = [["A", "relation", set(authors)], ["roster", "relation", set(signer)]];
    const asValue: ParameterDeclaration[] = [["A", "relation", set(authors)], ["roster", "value", set(signer)]];
    const r = ran(checkedOp(item, asRelation), [["A", A], ["roster", roster]]);
    same(r.result, make(set(authors), [[["author", K(1)]]]), "only K");
    invalidProgram(item, asValue, "a value as the right operand");
    invalidProgram(matchOf("roster", "A", field(row, "signer"), field(row, "author"), "present"), asValue, "a value as the left operand");
    // An empty roster: the group of every author is empty.
    const empty = ran(checkedOp(item, asRelation), [["A", A], ["roster", make(set(signer), [])]]);
    assert.equal(empty.resultSize, 0);
  });

  test("malformed items, modes and operands are invalid-program", () => {
    const k = field(row, "v");
    const decls: ParameterDeclaration[] = [["A", "relation", set(record(["v", num]))], ["B", "relation", set(record(["v", num]))], ["x", "value", num]];
    for (const [item, label] of [
      [["match", ["A"], ["B"], k, k], "five items"],
      [["match", ["A"], ["B"], k, k, "present", "present"], "seven items"],
      [["match", ["A"], k, k, "present"], "one operand"],
      [matchOf("A", "B", k, k, "Present"), "case-sensitive mode"],
      [matchOf("A", "B", k, k, "both"), "unknown mode"],
      [matchOf("A", "B", k, k, true), "Bool mode"],
      [matchOf("A", "B", k, k, ["present"]), "wrapped mode"],
      [matchOf("A", "B", k, k, null), "null mode"],
      [matchOf("A", "x", k, k, "present"), "a value as the right operand"],
      [matchOf("x", "B", k, k, "absent"), "a value as the left operand"],
      [matchOf("A", "C", k, k, "present"), "unknown right operand"],
      [["match", ["A"], "B", k, k, "present"], "bare right name"],
      [["match", ["A"], [], k, k, "present"], "empty right operand"],
      [matchOf("A", "B", k, param("B"), "present"), "a relation parameter in the right key"],
      [matchOf("A", "B", ["match", ["A"], ["B"], k, k, "present"], k, "present"), "an instruction as a key"],
    ] as [unknown, string][]) {
      invalidProgram(item, decls, label);
    }
    assert.throws(() => checkOperation(["match", ["A"], ["earlier", "rows"], k, k, "present"], decls), Unimplemented);
    // Superseded deferral (docs/alg2/3-52-collection-items.md): a List key checks now, so a Number key
    // against it is a type fault, and two List keys match.
    invalidProgram(matchOf("A", "B", k, ["list", num, []], "present"), decls, "a List key against a Number key");
    assert.ok(checkOperation(matchOf("A", "B", ["list", num, [k]], ["list", num, []], "present"), decls).ok);
    // Superseded deferral (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of two Numbers is a
    // type fault now. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): occurrence of two Numbers is a type fault too.
    invalidProgram(matchOf("A", "B", k, ["prefix", k, k], "present"), decls, "prefix of Numbers");
    invalidProgram(matchOf("A", "B", k, ["occurrence", k, k], "present"), decls, "occurrence of Numbers");
  });

  test("each key sees only its own row and local bindings; both see value parameters", () => {
    const left = record(["a", option(text)]);
    const rightRow = record(["b", text]);
    const decls: ParameterDeclaration[] = [["L", "relation", set(left)], ["Rt", "relation", set(rightRow)], ["dflt", "value", text]];
    invalidProgram(matchOf("L", "Rt", field(row, "b"), field(row, "b"), "present"), decls, "a field of the right row on the left");
    invalidProgram(matchOf("L", "Rt", field(row, "a"), field(row, "a"), "present"), decls, "a field of the left row on the right");
    // The left key binds x; the right key cannot see it.
    const unwrap = kase(field(row, "a"), param("dflt"), "x", local("x"));
    invalidProgram(matchOf("L", "Rt", unwrap, local("x"), "present"), decls, "a left binding on the right");
    const op = checkedOp(matchOf("L", "Rt", unwrap, kase(someOf(field(row, "b")), param("dflt"), "x", local("x")), "present"), decls);
    const L = make(set(left), [[["a", none]], [["a", some(T("x"))]], [["a", some(T("y"))]]]);
    const Rt = make(set(rightRow), [[["b", T("x")]], [["b", T("z")]]]);
    // None < Some: positions None, x, y. None takes dflt = "z".
    const r = ran(op, [["L", L], ["Rt", Rt], ["dflt", make(text, T("z"))]]);
    assert.deepEqual(groupsOf(r), [[1], [0], []]);
  });

  test("a Ref against Option(Ref) and different nested types are invalid-program, even empty", () => {
    const decls: ParameterDeclaration[] = [
      ["A", "relation", set(record(["r", ref], ["l", list(text)], ["s", set(set(text))]))],
      ["B", "relation", set(record(["r", option(ref)], ["l", list(num)], ["s", set(set(num))]))],
    ];
    invalidProgram(matchOf("A", "B", field(row, "r"), field(row, "r"), "present"), decls, "Ref against Option(Ref)");
    invalidProgram(matchOf("A", "B", field(row, "l"), field(row, "l"), "absent"), decls, "List(Text) against List(Number)");
    invalidProgram(matchOf("A", "B", field(row, "s"), field(row, "s"), "present"), decls, "Set(Set(Text)) against Set(Set(Number))");
    invalidProgram(matchOf("A", "B", noneOf(text), noneOf(num), "present"), decls, "None(Text) against None(Number)");
    invalidProgram(matchOf("A", "A", rec(["k", field(row, "r")]), rec(["key", field(row, "r")]), "present"), decls, "record names differ");
    invalidProgram(matchOf("A", "B", rec(), ["tuple", [field(row, "r")]], "present"), decls, "empty record against a tuple");
    // The same type matches, nested under an empty container.
    assert.ok(checkOperation(matchOf("A", "B", someOf(field(row, "r")), field(row, "r"), "present"), decls).ok);
  });

  test("a missing or wrong binding is invalid-binding, even when a key would stop", (t) => {
    const numRow = record(["v", num]);
    const y = 1n << 8192n;
    const big = make(num, N(1n, y));
    const decls: ParameterDeclaration[] = [["A", "relation", set(numRow)], ["B", "relation", set(numRow)], ["unused", "value", bool]];
    // The left key compares y/1 against 1/y: 1025 × 1025 width units exceed the guard.
    const op = checkedOp(matchOf("A", "B", bin("eq", field(row, "v"), lit(big)), lit(TRUE), "present"), decls);
    const A = make(set(numRow), [[["v", N(0)]], [["v", N(y)]]]);
    const empty = make(set(numRow), []);
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", A], ["B", empty], ["unused", TRUE]], m), ExecutionLimit);
    // eq, field, row and literal: 4 occurrences for each of the two left rows; the second stops.
    assert.equal(m.executed, 8);
    report(t, "a stopping left key", m);
    invalidBinding(op, [["A", A], ["B", empty], ["unused", make(text, T("x"))]], "a wrong unused binding wins");
    invalidBinding(op, [["A", A], ["B", empty]], "a missing unused binding wins");
    invalidBinding(op, [["A", A], ["unused", TRUE]], "a missing right binding wins");
    invalidBinding(op, [["A", A], ["B", make(set(record(["w", num])), [])], ["unused", TRUE]], "an empty right input of the wrong schema");
    invalidBinding(op, [["A", empty], ["B", empty], ["unused", TRUE], ["B", empty]], "a duplicate");
  });

  test("forged handles and match-only inspection", () => {
    const op = checkedOp(matchOf("tools", "mappings", E, F, "present"), DECLS);
    const fake = Object.create(Value.prototype) as Value;
    assert.throws(() => runOperation(op, [["tools", SEVEN], ["mappings", fake]]), TypeError);
    const r = ran(op, [["tools", SEVEN], ["mappings", MNPQ]]);
    assert.throws(() => r.group(3), RangeError);
    assert.throws(() => r.group(-1), RangeError);
    assert.throws(() => r.groupKey(1.5), RangeError);
    assert.throws(() => r.leftKey(7), RangeError);
    assert.throws(() => r.rightRow(4), RangeError);
    const w = ran(checkedOp(where("tools", lit(TRUE)), [["tools", "relation", tools]]), [["tools", SEVEN]]);
    assert.throws(() => w.group(0), TypeError);
    assert.throws(() => w.storage(), TypeError);
    assert.throws(() => w.leftKey(0), TypeError);
    assert.equal(w.rightInput, undefined);
    assert.equal(w.mode, undefined);
    assert.equal(w.rightSize, 0);
  });

  test("each operation field is read once per appearance", () => {
    let reads = 0;
    const item: unknown[] = [];
    for (const [i, v] of ["match", ["tools"], ["mappings"], E, F, "absent"].entries()) {
      Object.defineProperty(item, i, { get: () => { reads += 1; return v; }, enumerable: true });
    }
    checkedOp(item, DECLS);
    assert.equal(reads, 6);
  });
});

// ---------------------------------------------------------------------------------------------
// Self matches and key shapes

describe("self matches and key shapes", () => {
  test("a self match with different field selectors keeps its two roles apart", () => {
    const xy = record(["x", num], ["y", num]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(xy)]];
    const A = make(set(xy), [[["x", N(3)], ["y", N(3)]], [["x", N(1)], ["y", N(2)]], [["x", N(2)], ["y", N(3)]]]);
    const m = new ExpressionWork();
    const op = checkedOp(matchOf("A", "A", field(row, "x"), field(row, "y"), "present"), decls, m);
    // One declaration counted once: Set, record, Number, Number.
    assert.equal(m.declarationNodes, 4);
    assert.equal(op.operand, "A");
    assert.equal(op.rightOperand, "A");
    const r = ran(op, [["A", A]]);
    assert.equal(r.rightInput, r.input);
    // By x: (1,2), (2,3), (3,3). Left keys x: 1, 2, 3. Right keys y: 2, 3, 3.
    // x = 1 has no y; x = 2 has right position 0; x = 3 has right positions 1 and 2.
    assert.deepEqual(groupsOf(r), [[], [0], [1, 2]]);
    assert.deepEqual(links(r).kept, [1, 2]);
    same(r.leftKey(1), make(num, N(2)));
    same(r.groupKey(links(r).groups[1]!), make(num, N(2)));
    same(r.rightRow(0), make(xy, [["x", N(1)], ["y", N(2)]]));
    same(r.result, make(set(xy), [[["x", N(2)], ["y", N(3)]], [["x", N(3)], ["y", N(3)]]]));
    const a = ran(checkedOp(matchOf("A", "A", field(row, "x"), field(row, "y"), "absent"), decls), [["A", A]]);
    same(a.result, make(set(xy), [[["x", N(1)], ["y", N(2)]]]));
    assert.deepEqual(r.bindings().map(([name]) => name), ["A"], "bound once");
  });

  test("whole tuple rows as keys, across two relations and in a self match", () => {
    const pair = tuple(text, num);
    const decls: ParameterDeclaration[] = [["A", "relation", set(pair)], ["B", "relation", set(pair)]];
    const A = make(set(pair), [[T("a"), N(1)], [T("b"), N(2)]]);
    const Bs = make(set(pair), [[T("c"), N(3)], [T("b"), N(2)], [T("b"), N(1)]]);
    const p = ran(checkedOp(matchOf("A", "B", row, row, "present"), decls), [["A", A], ["B", Bs]]);
    // B is ordered (b,1), (b,2), (c,3).
    assert.deepEqual(groupsOf(p), [[], [1]]);
    same(p.result, make(set(pair), [[T("b"), N(2)]]));
    const self = ran(checkedOp(matchOf("B", "B", row, row, "present"), decls), [["A", A], ["B", Bs]]);
    assert.deepEqual(groupsOf(self), [[0], [1], [2]]);
    same(self.result, Bs);
  });

  test("an empty record key: every left row has the whole right input, or none", () => {
    const decls: ParameterDeclaration[] = [["A", "relation", set(record(["id", time]))], ["B", "relation", set(record(["id", time]))]];
    const op = checkedOp(matchOf("A", "B", rec(), rec(), "present"), decls);
    const absent = checkedOp(matchOf("A", "B", rec(), rec(), "absent"), decls);
    const three = make(set(record(["id", time])), [[["id", Tm(0)]], [["id", Tm(1)]], [["id", Tm(2)]]]);
    const five = make(set(record(["id", time])), Array.from({ length: 5 }, (_, i) => [["id", Tm(i)]]));
    const empty = make(set(record(["id", time])), []);
    const r = ran(op, [["A", three], ["B", five]]);
    assert.deepEqual(groupsOf(r), [[0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]]);
    assert.deepEqual(r.storage(), { requests: 3, references: 3, groups: 1, positions: 5 });
    same(r.result, three);
    assert.equal(ran(op, [["A", three], ["B", empty]]).resultSize, 0);
    same(ran(absent, [["A", three], ["B", empty]]).result, three);
    assert.equal(ran(absent, [["A", three], ["B", five]]).resultSize, 0);
  });

  test("nested set keys compare as whole sets", () => {
    const nested = record(["k", set(set(text))]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(nested)], ["B", "relation", set(nested)]];
    const A = make(set(nested), [[["k", [[T("a")], [T("b")]]]], [["k", [[T("a"), T("b")]]]]]);
    // {{b},{a}} is {{a},{b}}; {{a}} alone is a different set.
    const Bs = make(set(nested), [[["k", [[T("b")], [T("a")]]]], [["k", [[T("a")]]]]]);
    const r = ran(checkedOp(matchOf("A", "B", field(row, "k"), field(row, "k"), "present"), decls), [["A", A], ["B", Bs]]);
    // A by k: {{a},{b}} < {{a,b}} since {a} < {a,b}. B by k: {{a}} < {{a},{b}}.
    assert.deepEqual(groupsOf(r), [[1], []]);
    same(r.result, make(set(nested), [[["k", [[T("a")], [T("b")]]]]]));
  });

  test("exact rational keys that collide as floating point do not match", () => {
    const numRow = record(["v", num]);
    const decls: ParameterDeclaration[] = [["A", "relation", set(numRow)], ["B", "relation", set(numRow)]];
    const two53 = 2n ** 53n;
    const near = N(6004799503160661n, 18014398509481984n);
    // 1/3 and the double nearest it, 2^53 and 2^53 + 1: each pair is one double.
    assert.equal(1 / 3, 6004799503160661 / 18014398509481984);
    assert.equal(Number(two53), Number(two53 + 1n));
    const A = make(set(numRow), [[["v", N(1, 3)]], [["v", N(two53)]], [["v", N(1, 2)]]]);
    const Bs = make(set(numRow), [[["v", near]], [["v", N(two53 + 1n)]], [["v", N(1, 2)]]]);
    const v = field(row, "v");
    const p = ran(checkedOp(matchOf("A", "B", v, v, "present"), decls), [["A", A], ["B", Bs]]);
    // A: 1/3, 1/2, 2^53. B: the double below 1/3, 1/2, 2^53 + 1. Only 1/2 matches.
    assert.deepEqual(groupsOf(p), [[], [1], []]);
    same(p.result, make(set(numRow), [[["v", N(1, 2)]]]));
    const a = ran(checkedOp(matchOf("A", "B", v, v, "absent"), decls), [["A", A], ["B", Bs]]);
    same(a.result, make(set(numRow), [[["v", N(1, 3)]], [["v", N(two53)]]]));
  });
});

// ---------------------------------------------------------------------------------------------
// Work and local limits

const idRow = record(["id", time]);
const ids = (n: number) => make(set(idRow), Array.from({ length: n }, (_, i) => [["id", Tm(i)]]));
const flags = (n: number, value = true) => make(list(bool), Array.from({ length: n }, () => B(value)));
const bools = (n: number): Ty => tuple(...Array.from({ length: n }, () => bool));
const AB: ParameterDeclaration[] = [["A", "relation", set(idRow)], ["B", "relation", set(idRow)]];

describe("work and local limits", () => {
  test("4,096 Time ids per side with keys in opposite orders: every group, at most 262,144 comparisons", (t) => {
    const keyed = record(["id", time], ["key", time]);
    // Right position j has id j and key 4,095 − j, so the keys run in the opposite order.
    const Bs = make(set(keyed), Array.from({ length: 4096 }, (_, j) => [["key", Tm(4095 - j)], ["id", Tm(j)]]));
    const decls: ParameterDeclaration[] = [["A", "relation", set(idRow)], ["B", "relation", set(keyed)]];
    const m = new ExpressionWork();
    const r = ran(checkedOp(matchOf("A", "B", field(row, "id"), field(row, "key"), "present"), decls), [["A", ids(4096)], ["B", Bs]], m);
    const l = links(r);
    for (let i = 0; i < 4096; i += 1) assert.deepEqual(r.group(l.groups[i]!), [4095 - i], `left ${i}`);
    assert.equal(r.resultSize, 4096);
    assert.deepEqual(r.storage(), { requests: 4096, references: 4096, groups: 4096, positions: 4096 });
    // Two occurrences per key, 8,192 keys.
    assert.equal(m.executed, 16_384);
    // Sorting keys given in exactly descending order takes half of each merge: 2,048 × 12 =
    // 24,576. Grouping 4,095. Each lookup among 4,096 groups takes at most 13.
    assert.ok(m.values.comparisons <= 24_576 + 4_095 + 4_096 * 13, `${m.values.comparisons} comparisons`);
    assert.ok(m.values.comparisons <= 262_144);
    // Each Time comparison visits one component.
    assert.equal(m.values.components, m.values.comparisons);
    report(t, "4,096 opposite keys", m, r);
  });

  test("one constant key: one shared group of 4,096 right positions, no pair expanded", (t) => {
    const m = new ExpressionWork();
    const r = ran(checkedOp(matchOf("A", "B", lit(TRUE), lit(TRUE), "present"), AB), [["A", ids(4096)], ["B", ids(4096)]], m);
    assert.equal(r.resultSize, 4096);
    assert.deepEqual(r.storage(), { requests: 4096, references: 4096, groups: 1, positions: 4096 });
    // Every left reference, then the one group: 8,192 numbers in all, not 16,777,216 pairs.
    const l = links(r);
    assert.equal(l.groups.length, 4096);
    assert.ok(l.groups.every((g) => g === 0));
    assert.deepEqual(r.group(0), Array.from({ length: 4096 }, (_, j) => j));
    // Sorting equal keys takes the left half of each merge: 2,048 × 12 = 24,576. Grouping
    // 4,095. Each lookup hits the one group at once: 4,096. 32,767 in all, one component each.
    assert.equal(m.values.comparisons, 32_767);
    assert.equal(m.values.components, 32_767);
    assert.equal(m.executed, 8192);
    report(t, "4,096 × constant key", m, r);
  });

  test("512 rows per side spend exactly the executed allowance; one more row stops", (t) => {
    // not(and(E,E) nine times from true): 1,024 occurrences per key.
    const k = ["not", doubled(lit(TRUE), 9)];
    const cm = new ExpressionWork();
    const op = checkedOp(matchOf("A", "B", k, k, "present"), AB, cm);
    assert.equal(cm.checked, 2048);
    const m = new ExpressionWork();
    const r = ran(op, [["A", ids(512)], ["B", ids(512)]], m);
    // (512 + 512) × 1,024 = 1,048,576.
    assert.equal(m.executed, MAX_OPERATION_STEPS);
    assert.equal(r.resultSize, 512);
    assert.deepEqual(r.storage(), { requests: 512, references: 512, groups: 1, positions: 512 });
    report(t, "512 + 512 keys of 1,024 occurrences", m, r);
    for (const [left, right] of [[512, 513], [513, 512]] as const) {
      const stop = new ExpressionWork();
      assert.throws(() => runOperation(op, [["A", ids(left)], ["B", ids(right)]], stop), ExecutionLimit);
      assert.equal(stop.executed, MAX_OPERATION_STEPS, `${left} + ${right} stops with the allowance spent`);
    }
    const shared = new ExpressionWork();
    ran(op, [["A", ids(512)], ["B", ids(512)]], shared);
    ran(op, [["A", ids(512)], ["B", ids(512)]], shared);
    assert.equal(shared.executed, 2 * MAX_OPERATION_STEPS);
    assert.throws(() => runOperation(op, [["A", ids(512)], ["B", ids(513)]], shared), ExecutionLimit);
    assert.equal(shared.executed, 3 * MAX_OPERATION_STEPS);
  });

  test("two keys of 512 list equalities spend every component visit; comparing the keys stops", (t) => {
    const decls: ParameterDeclaration[] = [...AB, ["p", "value", list(bool)], ["q", "value", list(bool)]];
    // 2^9 = 512 equalities per key, each visiting a list and its 1,023 elements: 524,288 per key.
    const k = doubled(bin("eq", param("p"), param("q")), 9);
    const op = checkedOp(matchOf("A", "B", k, k, "present"), decls);
    const lists = (): Binding[] => [["p", flags(1023)], ["q", flags(1023)]];
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(1)], ["B", ids(1)], ...lists()], m), ExecutionLimit);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    // 1,024 equalities, then the lookup comparison counted and stopped at its first component.
    assert.equal(m.values.comparisons, 1025);
    // Per key: 512 × 3 + 511 conjunctions = 2,047.
    assert.equal(m.executed, 2 * 2047);
    report(t, "two keys, stopped at the lookup", m);
    // With no right row there is nothing to compare, and the left key alone fits.
    const half = new ExpressionWork();
    const r = ran(op, [["A", ids(1)], ["B", ids(0)], ...lists()], half);
    assert.equal(half.values.components, MAX_OPERATION_COMPONENTS / 2);
    assert.deepEqual(groupsOf(r), [[]]);
    const shared = new ExpressionWork();
    assert.throws(() => runOperation(op, [["A", ids(1)], ["B", ids(1)], ...lists()], shared), ExecutionLimit);
    assert.throws(() => runOperation(op, [["A", ids(1)], ["B", ids(1)], ...lists()], shared), ExecutionLimit);
    assert.equal(shared.values.components, 2 * MAX_OPERATION_COMPONENTS);
  });

  test("right sorting and grouping share the component allowance even with no left rows", () => {
    const decls: ParameterDeclaration[] = [...AB, ["k", "value", list(bool)]];
    const op = checkedOp(matchOf("A", "B", param("k"), param("k"), "absent"), decls);
    const m = new ExpressionWork();
    // Sixteen equal keys take eight comparisons per merge level over four levels.
    // Each visits 1 + 32,767 components. Grouping needs one more comparison.
    const args: Binding[] = [["A", ids(0)], ["B", ids(16)], ["k", flags(32_767)]];
    assert.throws(() => runOperation(op, args, m), ExecutionLimit);
    assert.equal(m.executed, 16);
    assert.equal(m.values.components, MAX_OPERATION_COMPONENTS);
    assert.equal(m.values.comparisons, 33);
  });

  test("both none types and the two relation declarations share one allowance", () => {
    // Two Set({id Time}) declarations and two tuples of 32,764 Bools cost
    // 2 × 3 + 2 × 32,765 nodes. The shared syntax is counted on each side.
    const k = noneOf(bools(32_764));
    const item = matchOf("A", "B", k, k, "present");
    const m = new ExpressionWork();
    checkedOp(item, AB, m);
    assert.equal(m.declarationNodes, 65_536);
    assert.throws(() => checkOperation(item, [...AB, ["extra", "value", bool]]), ExecutionLimit);
  });

  test("the two key checks share 1,048,576 structural visits; the Bool key comparison stops", (t) => {
    // Separately declared tuples of 1,023 Bools: each equality visits 1 + 1,023 type nodes.
    const decls: ParameterDeclaration[] = [...AB, ["p", "value", bools(1023)], ["q", "value", bools(1023)]];
    const k = doubled(bin("eq", param("p"), param("q")), 9);
    const m = new ExpressionWork();
    assert.throws(() => checkOperation(matchOf("A", "B", k, k, "present"), decls, m), ExecutionLimit);
    // 512 equalities per side × 1,024 = 524,288; two sides use all 1,048,576.
    assert.equal(m.values.typeChecks, 1_048_576);
    report(t, "check stopped at the key type comparison", m);
    // Each side alone, then the one-visit Bool comparison, fits.
    const fits = new ExpressionWork();
    assert.ok(checkOperation(matchOf("A", "B", k, lit(TRUE), "present"), decls, fits).ok);
    assert.equal(fits.values.typeChecks, 524_288 + 1);
    const right = new ExpressionWork();
    assert.ok(checkOperation(matchOf("A", "B", lit(TRUE), k, "absent"), decls, right).ok);
    assert.equal(right.values.typeChecks, 524_288 + 1);
  });

  test("the two key checks share 65,536 expression occurrences", () => {
    // not(and(E,E) fourteen times from true): 2^15 = 32,768 occurrences.
    const k = ["not", doubled(lit(TRUE), 14)];
    const m = new ExpressionWork();
    assert.ok(checkOperation(matchOf("A", "B", k, k, "present"), AB, m).ok);
    assert.equal(m.checked, 65_536);
    assert.throws(() => checkOperation(matchOf("A", "B", k, ["not", k], "present"), AB), ExecutionLimit);
    assert.throws(() => checkOperation(matchOf("A", "B", ["not", k], k, "present"), AB), ExecutionLimit);
  });

  test("a reused match result wrapped in some costs what an equal rebuilt set costs", () => {
    const p = ran(PRESENT, [["tools", SEVEN], ["mappings", MNPQ]]);
    const wrap = checkExpression(someOf(param("s")), undefined, [["s", "value", tools]]);
    assert.ok(wrap.ok);
    const reused = new ExpressionWork();
    const rebuilt = new ExpressionWork();
    assert.ok(runExpression(wrap.expression, undefined, [["s", p.result]], reused).ok);
    assert.ok(runExpression(wrap.expression, undefined, [["s", toolSet(["e", "e2", "s", "t"])]], rebuilt).ok);
    assert.equal(reused.constructedNodes, rebuilt.constructedNodes);
    // The Option type node and its payload node around the Set.
    assert.equal(reused.constructedNodes, p.resultNodes + 2);
  });
});
