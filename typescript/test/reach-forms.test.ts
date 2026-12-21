// Slice 3.61 (docs/alg2/3-61-reach.md), evidence 3: forms. Every static edit of replay §46 at
// instructions[0] and at an idle spare at instructions[1], standalone and resolved, through an import
// with its prefix and before any source access; the valid idle controls. Then supplied relations with
// no store and no discovery implementation: relations §7 (Key and Entity vertices, the scoped question
// and the projection error), discovery §2's three suppression rows and its cycle, discovery §8's two
// roles and two paths and its uses-only control; a self loop, two seeds reaching one vertex, typed
// order against encoded order, compound vertices sharing one field, None and Some, a walk feeding a
// second walk; one child called twice with different seeds and queried alternately, an unused value
// parameter and two ports from one call; empty inputs, copies, wrong kinds, forged handles, position
// errors, refused inspections and fresh processes loading each changed module first. Every expected
// row and link is derived by hand next to its assertion.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { calculationInstruction } from "../src/calculation.ts";
import { checkProgram, resolveProgram, runCall, runInstanceInstruction, runInstruction, type ProgramRun } from "../src/program.ts";
import {
  CheckedOperation, checkOperation, encodeValuePair, ExpressionWork, inspectItems, inspectKey, inspectPredicate, makeValue, operationType, runOperation,
  type Binding, type OperationRun, type ParameterDeclaration, type Value, type ValueType,
} from "../src/value.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { selectionOf } from "./root-fixture.ts";
import { arrayItems, retain, valueOf } from "./retain-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { call, imp, table } from "./calls-fixture.ts";
import { itemsOf } from "./pointed-fixture.ts";
import { REF } from "./rows-fixture.ts";
import {
  ar, clean, CLOSED, EDGES_T, edgesAt, edgesHex, hex, modelAt, REACH, REACH_IFACE, REACH_PARAMS, reach, reachRun, SEED_SETS, SEEDS_T, seedsHex, sha,
  tx, twice, unhex, walk,
} from "./reach-fixture.ts";
import { rec } from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Helpers for supplied rows

type Ty = ValueType;
const text: Ty = { kind: "text" };
const num: Ty = { kind: "number" };
const ref: Ty = { kind: "ref" };
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const option = (of: Ty): Ty => ({ kind: "option", of });
const T = (value: string): Target => ({ kind: "text", value });
const N = (n: number): Target => ({ kind: "number", numerator: BigInt(n), denominator: 1n });
const R = (h: string): Target => ({ kind: "ref", address: unhex(h) });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
const enc = (v: Value) => hex(encodeValuePair(v).bytes);
const kOf = (t: Ty) => set(record(["vertex", t]));
const eOf = (t: Ty) => set(record(["from", t], ["to", t]));
const W = ["walk", ["K"], ["E"]];
function op(t: Ty): CheckedOperation {
  const c = checkOperation(W, [["K", "relation", kOf(t)], ["E", "relation", eOf(t)]]);
  assert.ok(c.ok, "the walk checks");
  return c.operation;
}
/** Walk the vertices seeds over edges [from, to] of one type; inputs as makeValue inputs. */
function walked(t: Ty, seeds: readonly unknown[], edges: readonly (readonly [unknown, unknown])[], m?: ExpressionWork): OperationRun {
  const K = make(kOf(t), seeds.map((v) => [["vertex", v]]));
  const E = make(eOf(t), edges.map(([f, to]) => [["from", f], ["to", to]]));
  const r = runOperation(op(t), [["K", K], ["E", E]], m);
  assert.ok(r.ok, "the walk runs");
  return r.run;
}
/** The reached vertices of a run as encoded vertex payloads, and the vertex of one input. */
const vertexPayload = (t: Ty, v: unknown) => clean(hex(encodeValuePair(make(record(["vertex", t]), [["vertex", v]])).bytes));
const reachedOf = (r: OperationRun) => Array.from({ length: r.resultSize }, (_, j) => enc(r.resultRow(j)));

// ---------------------------------------------------------------------------------------------
// §46's static edits

const at = (...ks: number[]) => `invalid-program ${JSON.stringify(ks.map((k) => ["instructions", k]))}`;
const standalone = (h: string) => refusal(checkProgram(unhex(h)));
const closure = (h: string, items: readonly string[] = []) => refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup));
const both = (h: string, items: readonly string[] = []) => {
  const s = standalone(h);
  assert.equal(closure(h, items), s, "the closure agrees with the standalone check");
  return s;
};
const SPARE = (o: string) => decl.ins("spare", o);
/** Operand edits: [name, the edit as closed, the same edit as spare]. */
const OPERAND_EDITS: readonly (readonly [string, string, string])[] = [
  ["drop the edge operand", ar(tx("walk"), opd("seeds")), ar(tx("walk"), opd("seeds"))],
  ["append a mode", ar(tx("walk"), opd("seeds"), opd("edges"), tx("present")), ar(tx("walk"), opd("seeds"), opd("edges"), tx("present"))],
  ["spell the tag Walk", ar(tx("Walk"), opd("seeds"), opd("edges")), ar(tx("Walk"), opd("seeds"), opd("edges"))],
  ["a missing seed parameter", walk(opd("nope"), opd("edges")), walk(opd("nope"), opd("edges"))],
  ["this instruction's own rows", walk(opd("closed", "rows"), opd("edges")), walk(opd("spare", "rows"), opd("edges"))],
  ["reverse the operands", walk(opd("edges"), opd("seeds")), walk(opd("edges"), opd("seeds"))],
  ["seeds twice", walk(opd("seeds"), opd("seeds")), walk(opd("seeds"), opd("seeds"))],
  ["edges twice", walk(opd("edges"), opd("edges")), walk(opd("edges"), opd("edges"))],
];
const KIND_EDITS: readonly (readonly [string, "seeds" | "edges"])[] = [["seeds as a value", "seeds"], ["edges as a value", "edges"]];
/** Schema edits: [name, the role, the edited Set type]. */
const SCHEMA_EDITS: readonly (readonly [string, "seeds" | "edges", string])[] = [
  ["vertex renamed id", "seeds", ar("0d", rec(["id", "0a"]))],
  ["a second seed field", "seeds", ar("0d", rec(["vertex", "0a"], ["x", "00"]))],
  ["a one-element tuple seed row", "seeds", ar("0d", ar("0f", ar("0a")))],
  ["from renamed origin", "edges", ar("0d", rec(["origin", "0a"], ["to", "0a"]))],
  ["to renamed vertex", "edges", ar("0d", rec(["from", "0a"], ["vertex", "0a"]))],
  ["to omitted", "edges", ar("0d", rec(["from", "0a"]))],
  ["a label Text field", "edges", ar("0d", rec(["from", "0a"], ["label", "02"], ["to", "0a"]))],
  ["just vertex Ref", "seeds", ar("0d", rec(["vertex", "06"]))],
  ["just from Ref", "edges", ar("0d", rec(["from", "06"], ["to", "0a"]))],
  ["just to Ref", "edges", ar("0d", rec(["from", "0a"], ["to", "06"]))],
  ["both endpoints Ref", "edges", ar("0d", rec(["from", "06"], ["to", "06"]))],
];
const withParam = (role: "seeds" | "edges", kind: string, type: string) =>
  REACH_PARAMS.map((p, i) => (i === (role === "seeds" ? 0 : 1) ? decl.param(role, kind, type) : p));
const spareWith = (role: "seeds" | "edges") => (role === "seeds" ? walk(opd("alt"), opd("edges")) : walk(opd("seeds"), opd("alt")));

describe("§46: edits to Reach, standalone and resolved, at closed and at an idle spare", () => {
  test("each operand edit: invalid-program at instructions[0]; as an idle spare after closed, at instructions[1]", () => {
    for (const [name, edited, spare] of OPERAND_EDITS) {
      assert.equal(both(reach({ closed: edited })), at(0), name);
      assert.equal(both(reach({ after: [SPARE(spare)] })), at(1), `spare: ${name}`);
    }
    // A forward reference: later is valid, but closed at [0] reads later.rows.
    const later = decl.ins("later", CLOSED);
    assert.equal(both(reach({ closed: walk(opd("later", "rows"), opd("edges")), after: [later] })), at(0), "a forward reference");
    assert.equal(both(reach({ after: [SPARE(walk(opd("later", "rows"), opd("edges"))), later] })), at(1), "spare: a forward reference");
    assert.equal(both(reach({ after: [later] })), "ok", "later alone is valid");
  });

  test("each kind edit: invalid-program at instructions[0]; a new value parameter used only in spare's role fails at instructions[1]", () => {
    for (const [name, role] of KIND_EDITS) {
      const type = role === "seeds" ? SEEDS_T : EDGES_T;
      assert.equal(both(reach({ params: withParam(role, "value", type) })), at(0), name);
      const params = [...REACH_PARAMS, decl.param("alt", "value", type)];
      assert.equal(both(reach({ params, after: [SPARE(spareWith(role))] })), at(1), `spare: ${name}`);
      assert.equal(both(reach({ params })), "ok", `unused: ${name}`);
    }
  });

  test("each schema edit: invalid-program at instructions[0]; a new relation parameter used only in spare's role fails at instructions[1]", () => {
    for (const [name, role, type] of SCHEMA_EDITS) {
      assert.equal(both(reach({ params: withParam(role, "relation", type) })), at(0), name);
      const params = [...REACH_PARAMS, decl.param("alt", "relation", type)];
      assert.equal(both(reach({ params, after: [SPARE(spareWith(role))] })), at(1), `spare: ${name}`);
      assert.equal(both(reach({ params })), "ok", `unused: ${name}`);
    }
  });

  test("edited programs are refused by the static check alone, with no rows or table; Reach runs on empty rows", () => {
    for (const [name, edited] of OPERAND_EDITS) {
      const h = reach({ closed: edited });
      const t = table([h]);
      assert.equal(refusal(resolveProgram(unhex(sha(h)), t.lookup)), at(0), name);
      assert.deepEqual(t.log, [sha(h)], "the root pin alone is looked up");
    }
    const ok = reachRun({ at: [0, 0] });
    assert.ok(ok.r.outcome.ok);
    assert.deepEqual(ok.log, []);
  });

  test("Reach imported with a malformed spare: invalid-program at imports[0], instructions[1]; unedited, it resolves", () => {
    const child = reach({ after: [SPARE(walk(opd("edges"), opd("seeds")))] });
    assert.equal(standalone(child), at(1));
    const parent = (pin: string) => clean(program({
      params: REACH_PARAMS, imports: [imp("reach", pin, REACH_IFACE)], outputs: [decl.out("o", SEEDS_T, opd("seeds"))],
    }));
    assert.equal(standalone(parent(sha(child))), "ok", "the standalone parent checks its declared interface only");
    assert.equal(closure(parent(sha(child)), [child]), 'invalid-program [["imports",0],["instructions",1]]');
    assert.equal(closure(parent(sha(REACH)), [REACH]), "ok");
  });

  test("the valid idle controls: an unchanged spare, and a spare seeded by closed.rows; selecting only reached runs neither", () => {
    for (const spare of [CLOSED, walk(opd("closed", "rows"), opd("edges"))]) {
      const h = reach({ after: [SPARE(spare)] });
      assert.equal(both(h), "ok");
      const p = reachRun({ program: h, at: [1, 127], answers: ["reached"], candidates: [] });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const run = p.r.outcome.run;
      assert.deepEqual(runInstruction(run, 1), { executed: false }, "spare is idle");
      assert.ok(runInstruction(run, 0).executed);
    }
  });

  test("an idle walk checks both endpoints against vertex by a full walk, even when they share one checked tree", () => {
    const flat = new ExpressionWork();
    assert.ok(checkOperation(W, [["K", "relation", kOf(text)], ["E", "relation", eOf(text)]], flat).ok);
    // vertex Text against from Text (1) and to Text (1).
    assert.equal(flat.values.typeChecks, 2);
    const deep = record(["a", option(set(text))], ["b", num]);
    const m = new ExpressionWork();
    assert.ok(checkOperation(W, [["K", "relation", kOf(deep)], ["E", "relation", eOf(deep)]], m).ok);
    // Each endpoint: record, Option, Set, Text, Number = 5 visits; both endpoints 10.
    assert.equal(m.values.typeChecks, 10);
    // One declaration object for both endpoints still visits each endpoint in full.
    const shared = record(["from", deep], ["to", deep]);
    const s = new ExpressionWork();
    assert.ok(checkOperation(W, [["K", "relation", kOf(deep)], ["E", "relation", set(shared)]], s).ok);
    assert.equal(s.values.typeChecks, 10);
    assert.deepEqual(operationType(op(text)), kOf(text), "the result keeps K's Set type");
  });
});

// ---------------------------------------------------------------------------------------------
// Relations §7 and discovery §§2 and 8 on supplied edges

describe("relations §7: walk only the given edges", () => {
  const VT = record(["principal", { kind: "key" }], ["run", { kind: "entity" }]);
  const key = (name: string) => ({ kind: "key", key: unhex(sha(clean(tx(name)))) });
  const ent = (name: string) => ({ kind: "entity", name: new TextEncoder().encode(name) });
  const v = (p: string, r: string) => [["principal", key(p)], ["run", ent(r)]];
  const e = (p: string, q: string, r: string) => [v(p, r), v(q, r)] as const;
  const seeds = [v("Root", "u"), v("Lone", "u")];
  const named = (run: OperationRun) => reachedOf(run);
  const want = (xs: [string, string][]) => xs.map(([p, r]) => vertexPayload(VT, v(p, r))).sort();
  test("the two seeds and (A,u); adding A → C and Root → D on u reaches (C,u) and (D,u) over five edges, none on v", () => {
    const base = [e("Root", "A", "u"), e("A", "B", "v"), e("C", "D", "u"), e("D", "C", "u")];
    const r1 = walked(VT, seeds, base);
    assert.deepEqual([...named(r1)].sort(), want([["Root", "u"], ["Lone", "u"], ["A", "u"]]));
    const r2 = walked(VT, seeds, [...base, e("A", "C", "u"), e("Root", "D", "u")]);
    assert.deepEqual([...named(r2)].sort(), want([["Root", "u"], ["Lone", "u"], ["A", "u"], ["C", "u"], ["D", "u"]]));
    const l = r2.links();
    assert.ok(l.kind === "walk");
    const contributing = l.edges.flatMap((x, k) => (x === null ? [] : [k]));
    assert.equal(contributing.length, 5, "Root → A, A → C, Root → D and both directions of the cycle");
    // No edge on v contributes: A → B on v has source (A,v), which is not reached.
    const ab = make(record(["from", VT], ["to", VT]), [["from", v("A", "v")], ["to", v("B", "v")]]);
    const k = Array.from({ length: r2.rightSize }, (_, i) => i).filter((i) => enc(r2.rightRow(i)) === enc(ab));
    assert.equal(k.length, 1);
    assert.equal(r2.walkEdge(k[0]!), null);
    // Remove both edges from Root: only the seeds remain.
    const r3 = walked(VT, seeds, [e("A", "B", "v"), e("C", "D", "u"), e("D", "C", "u"), e("A", "C", "u")]);
    assert.deepEqual([...named(r3)].sort(), want([["Root", "u"], ["Lone", "u"]]));
  });
  test("projecting away run before walking reaches B for the scoped question", () => {
    const P = { kind: "key" } as Ty;
    const r = walked(P, [key("Root"), key("Lone")], [[key("Root"), key("A")], [key("A"), key("B")], [key("C"), key("D")], [key("D"), key("C")]]);
    assert.ok(reachedOf(r).includes(vertexPayload(P, key("B"))), "the projection error: B is reached");
  });
});

describe("discovery §2 and §8: supplied citation graphs, with no discovery implementation", () => {
  const { f, a, b, c, d } = REF as Record<string, string>;
  const name = (h: string) => Object.entries(REF).find(([, x]) => clean(vertexPayload(ref, R(x))) === h)?.[0] ?? "?";
  const reached = (r: OperationRun) => reachedOf(r).map(name);
  // (from = target Ref, to = citing Ref): a and b use f, c uses a and b, d uses c.
  const ALL: [string, string][] = [[f!, a!], [f!, b!], [a!, c!], [b!, c!], [c!, d!]];
  const edges = (suppressed: string[]) => ALL.filter(([, to]) => !suppressed.includes(to)).map(([x, y]) => [R(x), R(y)] as const);
  test("§2's three rows: the dependents after setting f aside and the incoming paths into c", () => {
    const rows: [string[], string[], string[]][] = [[[], ["a", "b", "c", "d"], ["a", "b"]], [[a!], ["b", "c", "d"], ["b"]], [[a!, b!], [], []]];
    for (const [suppressed, dependents, into] of rows) {
      const r = walked(ref, [R(f!)], edges(suppressed));
      const got = reached(r);
      assert.ok(got.includes("f"), "the walk includes f");
      assert.deepEqual(got.filter((x) => x !== "f").sort(), [...dependents].sort(), `suppressed ${suppressed.map((s) => name(clean(vertexPayload(ref, R(s)))))}`);
      const j = got.indexOf("c");
      const paths: string[] = j < 0 ? [] : r.walkSources(j).edges.map((k) => name(clean(vertexPayload(ref, R(hexOf(r.rightRow(k), 0))))));
      assert.deepEqual(paths.sort(), into);
    }
    // In the last row a → c, b → c and c → d are retained but have no route from f.
    const last = walked(ref, [R(f!)], edges([a!, b!]));
    const l = last.links();
    assert.ok(l.kind === "walk");
    assert.deepEqual(l.edges, [null, null, null]);
  });
  test("§2's cycle: an additional use of d by f closes a cycle; the walk closes with no refusal", () => {
    const r = walked(ref, [R(f!)], [...edges([]), [R(d!), R(f!)]]);
    assert.deepEqual(reached(r).sort(), ["a", "b", "c", "d", "f"]);
    const j = reached(r).indexOf("f");
    assert.deepEqual(r.walkSources(j).seed, 0);
    assert.equal(r.walkSources(j).edges.length, 1, "the back edge into the seed contributes");
  });
  test("§8's two roles and two paths: reached in value order f, b, d, a, c; with uses alone b is not reached", () => {
    // Edges by role: a uses f (twice) and quotes f; b quotes f; c uses a and b; d uses c.
    const both = [[f!, a!], [f!, b!], [a!, c!], [b!, c!], [c!, d!]].map(([x, y]) => [R(x!), R(y!)] as const);
    assert.deepEqual(reached(walked(ref, [R(f!)], both)), ["f", "b", "d", "a", "c"]);
    const uses = [[f!, a!], [a!, c!], [b!, c!], [c!, d!]].map(([x, y]) => [R(x!), R(y!)] as const);
    const r = walked(ref, [R(f!)], uses);
    assert.deepEqual(reached(r), ["f", "d", "a", "c"]);
    // c's incoming edge from b is kept as input but has no reached source.
    const l = r.links();
    assert.ok(l.kind === "walk");
    assert.equal(l.edges.filter((x) => x === null).length, 1);
  });
});
/** The Ref octets of one endpoint of an edge row, field 0 (from) or 1 (to): a Ref scalar is 58 20 and 32 octets. */
function hexOf(row: Value, field: number): string {
  const refs = [...arrayItems(arrayItems(enc(row))[1]!)].map((x) => x.slice(4));
  assert.equal(refs.length, 2);
  return refs[field]!;
}

// ---------------------------------------------------------------------------------------------
// Shapes of supplied walks

describe("supplied walks: loops, convergence, order, compound and optional vertices, chains", () => {
  test("a self loop closes normally and contributes its edge", () => {
    const r = walked(text, [T("x")], [[T("x"), T("x")]]);
    assert.deepEqual(r.links(), { kind: "walk", seeds: [0], sources: [{ seed: 0, edges: [0] }], edges: [[0, 0]] });
  });
  test("two seeds reaching one vertex: the vertex once, both incoming edges, each seed its own position", () => {
    const r = walked(text, [T("p"), T("q")], [[T("p"), T("z")], [T("q"), T("z")]]);
    assert.deepEqual(r.links(), {
      kind: "walk", seeds: [0, 1], sources: [{ seed: 0, edges: [] }, { seed: 1, edges: [] }, { seed: null, edges: [0, 1] }], edges: [[0, 2], [1, 2]],
    });
  });
  test("typed order, not encoded order: Text ab precedes b although b's encoding is shorter", () => {
    // tx("b") = 61 62, tx("ab") = 62 61 62: by encoded octets b first; by UTF-8 ab first (01 §1).
    assert.ok(Buffer.compare(Buffer.from(clean(tx("b")), "hex"), Buffer.from(clean(tx("ab")), "hex")) < 0);
    const r = walked(text, [T("b")], [[T("b"), T("ab")]]);
    assert.deepEqual(reachedOf(r), [vertexPayload(text, T("ab")), vertexPayload(text, T("b"))].map(clean));
    assert.deepEqual(r.walkSources(0), { seed: null, edges: [0] });
    assert.equal(r.walkSeed(0), 1);
    // Numbers: 2 < 10 although the scalars differ in width; −1 < 0.
    const n = walked(num, [N(10)], [[N(10), N(2)], [N(2), N(-1)]]);
    assert.deepEqual(reachedOf(n), [N(-1), N(2), N(10)].map((x) => vertexPayload(num, x)));
  });
  test("distinct compound vertices sharing one field stay apart; the whole vertex is compared", () => {
    const VT = record(["k", text], ["run", num]);
    const v = (k: string, n: number) => [["k", T(k)], ["run", N(n)]];
    const r = walked(VT, [v("a", 1)], [[v("a", 1), v("b", 1)], [v("a", 2), v("c", 2)]]);
    assert.deepEqual(reachedOf(r), [vertexPayload(VT, v("a", 1)), vertexPayload(VT, v("b", 1))]);
    const l = r.links();
    assert.ok(l.kind === "walk");
    assert.deepEqual(l.edges, [[0, 1], null], "(a,2) is not (a,1): its edge contributes nothing");
  });
  test("None and Some vertices: None first; Some(x) is not None", () => {
    const OT = option(text);
    const r = walked(OT, [{ kind: "none" }], [[{ kind: "none" }, { kind: "some", value: T("x") }], [{ kind: "some", value: T("y") }, { kind: "none" }]]);
    assert.deepEqual(reachedOf(r), [vertexPayload(OT, { kind: "none" }), vertexPayload(OT, { kind: "some", value: T("x") })]);
    assert.deepEqual(r.walkEdge(1), null, "Some(y) is not reached");
  });
  test("a walk feeding a second walk: the first result is an ordinary checked Set of seeds", () => {
    const first = walked(text, [T("a")], [[T("a"), T("b")]]);
    const E = make(eOf(text), [[["from", T("b")], ["to", T("c")]], [["from", T("z")], ["to", T("a")]]]);
    const second = runOperation(op(text), [["K", first.result], ["E", E]]);
    assert.ok(second.ok);
    assert.deepEqual(reachedOf(second.run), ["a", "b", "c"].map((x) => vertexPayload(text, T(x))));
    assert.equal(enc(second.run.input), enc(first.result));
    assert.deepEqual(second.run.walkSources(1), { seed: 1, edges: [] }, "b is a seed of the second walk, with no reached edge into it");
  });
  test("empty inputs: no seeds, no edges, or both; the edges stay demanded and kept", () => {
    const e1 = walked(text, [], [[T("a"), T("b")]]);
    assert.deepEqual([e1.resultSize, e1.rightSize], [0, 1]);
    assert.deepEqual(e1.links(), { kind: "walk", seeds: [], sources: [], edges: [null] });
    const e2 = walked(text, [T("a")], []);
    assert.deepEqual(e2.links(), { kind: "walk", seeds: [0], sources: [{ seed: 0, edges: [] }], edges: [] });
    const e3 = walked(text, [], []);
    assert.equal(e3.resultNodes, 3 + 1, "Set, record and Text type nodes and the Set payload");
  });
});

// ---------------------------------------------------------------------------------------------
// One child called twice

describe("one child called twice with different seeds", () => {
  const run = (h: string, extra: [string, Value][] = []) => {
    const p = retain({
      selection: () => selectionOf(h, [REACH]),
      args: () => [["first", valueOf(seedsHex(SEED_SETS[1]!))], ["second", valueOf(seedsHex(SEED_SETS[3]!))], ["edges", valueOf(edgesHex(edgesAt(127)))], ...extra],
      answers: ["one", "two"], candidates: [], table: () => [], assignments: [],
    });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    return { run: p.r.outcome.run as ProgramRun, p };
  };
  const walkOf = (run: ProgramRun, k: number): OperationRun => {
    const c = runCall(run, 0, k);
    assert.ok(c.executed);
    const x = runInstanceInstruction(run, c.child, 0);
    assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
    return x.operation;
  };
  test("alternate queries: each instance keeps its own links; the second never reuses the first's", () => {
    for (const h of [twice(), twice({ note: true }), twice({ twoPorts: true })]) {
      const { run, p } = run2(h);
      const m1 = modelAt(1, 127);
      const m3 = modelAt(3, 127);
      const [w1, w2] = [walkOf(run, 0), walkOf(run, 1)];
      for (let round = 0; round < 3; round += 1) {
        for (const [w, m] of [[w2, m3], [w1, m1], [w2, m3]] as const) {
          for (let j = 0; j < m.reached.length; j += 1) {
            assert.deepEqual(w.walkSources(j), { seed: m.seed[j], edges: m.incoming[j] });
          }
          for (let e = 0; e < 7; e += 1) assert.deepEqual(w.walkEdge(e), m.ends[e]);
        }
      }
      assert.notDeepEqual(w1.links(), w2.links());
      // On the transported Basis the two instances stay apart too.
      const calc = calculated(itemsOf(p).basis, graphOf(h, [REACH]));
      for (const [k, m] of [[1, m3], [0, m1]] as const) {
        const c = calculationInstruction(calc, 0, k);
        assert.ok(c.executed && c.operation === "call");
        const x = calculationInstruction(calc, c.child, 0);
        assert.ok(x.executed && "run" in x && x.operation === "walk");
        const u = x.run as OperationRun;
        for (let j = 0; j < m.reached.length; j += 1) assert.deepEqual(u.walkSources(j).edges, m.incoming[j]);
      }
    }
  });
  test("two ports from one call stay distinct: reached and links", () => {
    const { run } = run2(twice({ twoPorts: true }));
    const c = runCall(run, 0, 1);
    assert.ok(c.executed);
    assert.deepEqual(c.ports.map((x) => x.label), ["reached", "links"]);
    assert.equal(enc(c.ports[1]!.value), clean(edgesHex(edgesAt(127))));
    assert.equal(enc(c.ports[0]!.value), enc(walkOf(run, 1).result));
  });
  function run2(h: string) {
    return h.includes(clean(tx("note"))) ? run(h, [["note", make(text, T("unused"))]]) : run(h);
  }
});

// ---------------------------------------------------------------------------------------------
// API misuse

describe("API misuse and copies", () => {
  const K = make(kOf(text), [[["vertex", T("a")]]]);
  const E = make(eOf(text), [[["from", T("a")], ["to", T("b")]], [["from", T("c")], ["to", T("a")]]]);
  const run = () => {
    const r = runOperation(op(text), [["K", K], ["E", E]]);
    assert.ok(r.ok);
    return r.run;
  };
  test("wrong kinds: value operands, a value parameter in either role, a third operand; checkOperation refuses invalid-program", () => {
    const decls: ParameterDeclaration[] = [["K", "relation", kOf(text)], ["E", "relation", eOf(text)], ["V", "value", kOf(text)], ["F", "value", eOf(text)]];
    for (const item of [["walk", ["V"], ["E"]], ["walk", ["K"], ["F"]], ["walk", ["K"], ["E"], ["E"]], ["walk", ["K"]], ["walk", ["K"], ["missing"]]]) {
      assert.deepEqual(checkOperation(item, decls), { ok: false, reason: "invalid-program" }, JSON.stringify(item));
    }
  });
  test("forged handles throw TypeError; bad positions throw RangeError; every other accessor and inspection refuses a walk", () => {
    const r = run();
    assert.throws(() => runOperation({} as CheckedOperation, []), TypeError);
    assert.throws(() => runOperation(new Proxy(op(text), {}), [["K", K], ["E", E]]), TypeError);
    for (const f of [
      () => r.leftKey(0), () => r.groupKey(0), () => r.group(0), () => r.storage(), () => r.pairSources(0), () => r.attachmentSources(0),
      () => r.selection(0), () => r.expansionRange(0), () => r.expansionSource(0), () => r.unionSources(0),
      () => inspectItems(r, 0), () => inspectPredicate(r, 0), () => inspectKey(r, "left", 0),
    ]) assert.throws(f, TypeError);
    for (const p of [-1, 1, 1.5, NaN]) assert.throws(() => r.walkSeed(p), RangeError, `seed ${p}`);
    for (const p of [-1, 2, 0.5, NaN]) {
      assert.throws(() => r.walkEdge(p), RangeError, `edge ${p}`);
      assert.throws(() => r.walkSources(p), RangeError, `result ${p}`);
    }
    const union = checkOperation(["union", ["K"], ["K"]], [["K", "relation", kOf(text)]]);
    assert.ok(union.ok);
    const u = runOperation(union.operation, [["K", K]]);
    assert.ok(u.ok);
    for (const f of [() => u.run.walkSeed(0), () => u.run.walkSources(0), () => u.run.walkEdge(0), () => u.run.walkStorage()]) assert.throws(f, TypeError);
  });
  test("bad bindings give invalid-binding", () => {
    const o = op(text);
    for (const b of [[["K", K]], [["K", K], ["K", K]], [["K", K], ["E", E], ["X", K]], [["K", E], ["E", E]], [["K", K], ["X", E]]] as Binding[][]) {
      assert.deepEqual(runOperation(o, b), { ok: false, reason: "invalid-binding" });
    }
  });
  test("fresh copies: links and sources are new on every call; mutation changes nothing; rows are values", () => {
    const r = run();
    // a is the seed; a → b contributes; c → a has the unreached source c.
    const want = { kind: "walk", seeds: [0], sources: [{ seed: 0, edges: [] }, { seed: null, edges: [0] }], edges: [[0, 1], null] };
    const l = r.links();
    assert.deepEqual(l, want);
    assert.ok(l.kind === "walk");
    l.seeds.push(9);
    l.sources[1]!.edges.push(9);
    (l.edges[0] as number[])[0] = 9;
    assert.deepEqual(r.links(), want);
    const s = r.walkSources(1);
    s.edges.pop();
    assert.deepEqual(r.walkSources(1), { seed: null, edges: [0] });
    const e = r.walkEdge(0)!;
    e[0] = 7;
    assert.deepEqual(r.walkEdge(0), [0, 1]);
    assert.notEqual(r.resultRow(0), r.resultRow(0));
    assert.equal(r.bindings().length, 2);
    assert.equal(enc(r.resultRow(0)), enc(r.inputRow(0)), "a seed's own row");
  });
});

describe("fresh processes", () => {
  test("whichever changed module loads first, a walk checks, runs and is calculated alike", () => {
    for (const first of ["value", "program", "calculation", "internal/limits", "internal/program", "internal/calculation"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { checkOperation, runOperation, makeValue, ExpressionWork } = await load("value");
        const t = { kind: "text" };
        const K = { kind: "set", of: { kind: "record", fields: [["vertex", t]] } };
        const E = { kind: "set", of: { kind: "record", fields: [["from", t], ["to", t]] } };
        const T = (x) => ({ kind: "text", value: x });
        const c = checkOperation(["walk", ["K"], ["E"]], [["K", "relation", K], ["E", "relation", E]]);
        assert.equal(c.ok, true);
        const m = new ExpressionWork();
        const r = runOperation(c.operation, [["K", makeValue(K, [[["vertex", T("a")]]]).value],
          ["E", makeValue(E, [[["from", T("a")], ["to", T("b")]], [["from", T("b")], ["to", T("a")]]]).value]], m);
        assert.equal(r.ok, true);
        assert.deepEqual(r.run.links(), { kind: "walk", seeds: [0], sources: [{ seed: 0, edges: [1] }, { seed: null, edges: [0] }], edges: [[0, 1], [1, 0]] });
        assert.deepEqual([m.executed, m.vertexVisits, m.edgeVisits], [0, 2, 2]);
        const { checkProgram } = await load("program");
        assert.equal(checkProgram(Buffer.from(${JSON.stringify(REACH)}, "hex")).ok, true);
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});
