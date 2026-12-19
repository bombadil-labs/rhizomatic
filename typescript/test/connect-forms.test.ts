// Slice 3.47 (docs/alg2/3-47-two-tools.md), evidence items 4 and 5: collect in small programs
// (relations.md §21 and the supported forms), the plan's names, tags, paths and spans, static
// faults and deferred controls, inspection misuse, and the result-node allowance around collect,
// including Connect at 01 and the two reservation gaps left by 3.46. Program bytes come from a
// small hand encoder below. Expected values are relations.md §21's rows, values built with
// makeValue from those rows, or counts derived in the comments; the witness supplies none.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { ExecutionLimit, Unimplemented } from "../src/restricted.ts";
import { encodeValue, makeValue, type Value, type ValueType } from "../src/value.ts";
import {
  checkProgram, programInstruction, ProgramWork, resolveProgram, runInstanceInstruction, runProgram, runProgramContext, runResults,
  type ProgramGraph, type ProgramPlan, type ProgramRun, type RunProgramResult,
} from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, runProgramWith } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { ar, bs, hd, hex, int, sha, tx, unhex } from "./hand.ts";
import { column, store, type Call, type Coords } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { bodyQuestion, H_EMPTY, listFresh, negQuestion, NEG_EMPTY, P_EMPTY, proofQuestion } from "./handoff-fixture.ts";
import { CASE, CONNECT, CURATOR_ARG, DEST_ARG, ENTITY_ARG, bindOf as connectBind, labOf as connectLab, tableOf as connectTable } from "./connect-fixture.ts";
import { graphOf as connectGraphOf, value } from "./restrictions-helpers.ts";

// ---------------------------------------------------------------------------------------------
// A hand encoder for program syntax (11 §§1–3) and type items (05 §2), as in threshold-forms

type S = string | number | boolean | { readonly h: string } | readonly S[];
const cb = (x: S): string =>
  typeof x === "string" ? tx(x)
    : typeof x === "number" ? hd(0, x)
      : typeof x === "boolean" ? (x ? "f5" : "f4")
        : Array.isArray(x) ? ar(...(x as readonly S[]).map(cb))
          : (x as { h: string }).h;
const CODES: Record<string, number> = { bool: 0, number: 1, text: 2, bytes: 3, time: 4, entity: 5, ref: 6, key: 7, external: 8, occurrence: 9, target: 10 };
const ty = (t: ValueType): string => {
  switch (t.kind) {
    case "option": return ar(hd(0, 11), ty(t.of));
    case "list": return ar(hd(0, 12), ty(t.of));
    case "set": return ar(hd(0, 13), ty(t.of));
    case "record":
      return ar(hd(0, 14), ar(...t.fields.slice().sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([n, f]) => ar(tx(n), ty(f)))));
    case "tuple": return ar(hd(0, 15), ar(...t.items.map(ty)));
    default: return hd(0, CODES[t.kind]!);
  }
};
const H = (t: ValueType): S => ({ h: ty(t) });
interface Spec {
  readonly params?: readonly (readonly [string, "value" | "relation", ValueType])[];
  readonly slots?: readonly string[];
  readonly imports?: readonly S[];
  readonly ins: readonly (readonly [string, S])[];
  readonly outs: readonly (readonly [string, ValueType, S])[];
}
const prog = (p: Spec): string => cb(["rhizomatic.program", 2, "preview.1",
  (p.params ?? []).map(([n, k, t]) => [n, k, H(t)]), (p.slots ?? []).map((n) => [n, "indexed"]), p.imports ?? [],
  p.ins.map(([n, o]) => [n, o]), p.outs.map(([l, t, o]) => [l, H(t), o])]);

const bool: ValueType = { kind: "bool" };
const num: ValueType = { kind: "number" };
const text: ValueType = { kind: "text" };
const ref: ValueType = { kind: "ref" };
const entity: ValueType = { kind: "entity" };
const option = (of: ValueType): ValueType => ({ kind: "option", of });
const set = (of: ValueType): ValueType => ({ kind: "set", of });
const record = (...fields: [string, ValueType][]): ValueType => ({ kind: "record", fields });
const T = (v: string): Target => ({ kind: "text", value: v });
const B = (v: boolean): Target => ({ kind: "bool", value: v });
const N = (n: number): Target => ({ kind: "number", numerator: BigInt(n), denominator: 1n });
const Rf = (h: string): Target => ({ kind: "ref", address: unhex(h) });
const En = (h: string): Target => ({ kind: "entity", name: unhex(h) });
const make = (t: ValueType, input: unknown): Value => {
  const r = makeValue(t, input);
  assert.ok(r.ok, "a test input");
  return r.value;
};
const enc = (v: Value) => hex(encodeValue(v).bytes);

const row: S = ["row"];
const field = (x: S, s: string): S => ["field", x, s];
const param = (n: string): S => ["param", n];
const rec = (...fields: [string, S][]): S => ["record", fields];
const lit = (t: ValueType, payload: string): S => ["literal", [H(t), { h: payload }]];
const TRUE = lit(bool, "f5");
const SUMMARIZE = (k: S, a: S, x: S, reducers: readonly S[]): S => ["summarize", k, a, x, reducers];
const collect = (name: string, v: S): S => [name, ["collect", v]];
const count = (name: string): S => [name, ["count"]];
const EXPAND = (a: S, x: S): S => ["expand", a, x];
const JOIN = (a: S, b: S, x: S, y: S): S => ["join", a, b, x, y];
const PROJECT = (a: S, x: S): S => ["project", a, x];
const opd = (...names: string[]): S => names;

type Outcome = { ok: true } | { ok: false; reason: string; site?: unknown };
const refusal = (r: Outcome) => (r.ok ? "ok" : `${r.reason}${"site" in r ? " " + JSON.stringify(r.site) : ""}`);
const at = (...steps: [string, number][]) => JSON.stringify(steps);
const plan = (h: string, meter?: ProgramWork): ProgramPlan => {
  const r = checkProgram(unhex(h), meter);
  assert.ok(r.ok, `checks: ${refusal(r)}`);
  return r.plan;
};
const check = (h: string) => refusal(checkProgram(unhex(h)));
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `runs: ${refusal(r)}`);
  return r.run;
};
const run = (p: ProgramPlan | ProgramGraph, args: [string, Value][], labels: string[], meter?: ProgramWork) =>
  ran(runProgram(p, args, labels, null, [], meter));
const ins = (r: ProgramRun, k: number, instance = 0) => {
  const f = runInstanceInstruction(r, instance, k);
  assert.ok(f.executed, `instruction ${k} ran`);
  return f;
};
const graphOf = (root: string, children: readonly string[]): ProgramGraph => {
  const items = new Map([root, ...children].map((h) => [sha(h), [unhex(h)]]));
  const r = resolveProgram(unhex(sha(root)), (pin) => items.get(hex(pin)) ?? []);
  assert.ok(r.ok, `resolves: ${refusal(r)}`);
  return r.graph;
};
const lowerTo = (o: Partial<Record<keyof typeof PROGRAM_LIMITS, number>>) => lowered({ ...PROGRAM_LIMITS, ...o });

// ---------------------------------------------------------------------------------------------
// relations.md §21 (07 §6): Entities m–p are 6d–70; e1–e7 and f1, f2 repeat 01–07, 11 and 22.

const rep = (o: string) => o.repeat(32);
const E_ = (i: number) => rep(`0${i}`);
const F1 = rep("11");
const F2 = rep("22");
const [EM, EN, EO, EP] = ["6d", "6e", "6f", "70"];
const K_ROW = record(["key", entity]);
const A_ROW = record(["act", ref], ["finding", ref], ["method", entity]);
const S_ROW = record(["findings", set(ref)], ["key", entity]);
const K = (...keys: string[]) => make(set(K_ROW), keys.map((k) => [["key", En(k)]]));
const A = (rows: readonly (readonly [number, string, string])[]) =>
  make(set(A_ROW), rows.map(([e, f, m]) => [["act", Rf(E_(e))], ["finding", Rf(f)], ["method", En(m)]]));
const START: [number, string, string][] = [[1, F1, EM], [2, F2, EM], [5, F2, EN], [6, F1, EN], [7, F1, EP]];
const REPLACE: [number, string, string][] = [[1, F1, EM], [3, F2, EM], [5, F2, EN], [6, F1, EN], [7, F1, EP]];
const ADD: [number, string, string][] = [[1, F1, EM], [3, F2, EM], [4, F2, EM], [5, F2, EN], [6, F1, EN], [7, F1, EP]];
const STATES = { start: START, replace: REPLACE, add: ADD };

const PARAMS: Spec["params"] = [["K", "relation", set(K_ROW)], ["A", "relation", set(A_ROW)]];
const FINDINGS = collect("findings", field(row, "finding"));
const SUMM = (reducers: readonly S[] = [FINDINGS]): S => SUMMARIZE(opd("K"), opd("A"), field(row, "method"), reducers);
const EX_ROW = record(["left", S_ROW], ["value", ref]);
const P_ROW = record(["findings", set(ref)]);
const PX_ROW = record(["left", P_ROW], ["value", ref]);
/** s = summarize; e = expand s.rows by findings; p = project s to findings; px = expand p by findings. */
const S21 = prog({
  params: PARAMS,
  ins: [
    ["s", SUMM()],
    ["e", EXPAND(opd("s", "rows"), field(row, "findings"))],
    ["p", PROJECT(opd("s", "rows"), rec(["findings", field(row, "findings")]))],
    ["px", EXPAND(opd("p", "rows"), field(row, "findings"))],
  ],
  outs: [["s", set(S_ROW), opd("s", "rows")], ["e", set(EX_ROW), opd("e", "rows")], ["p", set(P_ROW), opd("p", "rows")], ["px", set(PX_ROW), opd("px", "rows")]],
});
const summaryRow = (findings: readonly string[], key: string) => [["findings", findings.map(Rf)], ["key", En(key)]];

describe("relations §21 in a program: which acts support each collected finding", () => {
  for (const [state, rows] of Object.entries(STATES)) {
    test(`${state}: rows ({},o), ({f1,f2},m), ({f1,f2},n) at K positions 2, 0, 1; groups and producers; no request reaches e7`, () => {
      const m = new ProgramWork();
      const r = run(plan(S21), [["K", K(EM, EN, EO)], ["A", A(rows)]], ["s", "e", "p", "px"], m);
      const s = ins(r, 0).summary!;
      assert.equal(enc(s.result), enc(make(set(S_ROW), [summaryRow([], EO), summaryRow([F1, F2], EM), summaryRow([F1, F2], EN)])));
      assert.deepEqual([0, 1, 2].map((i) => s.request(i)), [2, 0, 1]);
      const add = state === "add";
      assert.deepEqual([s.group(0), s.group(1), s.group(2)], [[], add ? [0, 1, 2] : [0, 1], add ? [3, 4] : [2, 3]]);
      // Producers of f1 and f2 (elements 0 and 1, f1 < f2) in m's and n's rows.
      assert.deepEqual([s.producers(1, 0, 0), s.producers(1, 0, 1)], [[0], add ? [1, 2] : [1]]);
      assert.deepEqual([s.producers(2, 0, 0), s.producers(2, 0, 1)], add ? [[4], [3]] : [[3], [2]]);
      assert.throws(() => s.producers(0, 0, 0), RangeError);
      // The summary alone: E runs on every row of A (2 occurrences each) and V on the four or five
      // requested rows only (2 each): 18 at Start and Replace, 22 at Add.
      const alone = new ProgramWork();
      run(plan(S21), [["K", K(EM, EN, EO)], ["A", A(rows)]], ["s"], alone);
      assert.equal(alone.expressions.executed, 2 * rows.length + 2 * (rows.length - 1));
      assert.equal(alone.resultNodes, 19);
      void m;
      // 19 result nodes: 5 type, 1 + 3 × 3 payload and four elements.
      assert.equal(s.resultNodes, 19);
      // Expand: (m,f1), (m,f2), (n,f1), (n,f2) with ranges [0,0), [0,2), [2,4); each left is a whole summary row.
      const e = ins(r, 1).operation!;
      assert.deepEqual([0, 1, 2].map((i) => e.expansionRange(i)), [[0, 0], [0, 2], [2, 4]]);
      assert.deepEqual([0, 1, 2, 3].map((i) => e.expansionSource(i)), [[1, null], [1, null], [2, null], [2, null]]);
      // (m,f2) resolves through summary row 1, element 1, to e2 at Start and to e3 (and e4 at Add).
      const actOf = (p: number) => rows[p]![0];
      assert.deepEqual(s.producers(1, 0, 1).map(actOf), state === "start" ? [2] : add ? [3, 4] : [3]);
      // Follow both copies after projection: p rows {} and {f1,f2} from summary rows [0] and [1,2].
      assert.deepEqual(ins(r, 2).operation!.links(), { kind: "project", contributors: [[0], [1, 2]] });
      const px = ins(r, 3).operation!;
      assert.deepEqual([px.expansionSource(0), px.expansionSource(1)], [[1, null], [1, null]]);
      const follow = (element: number) => [1, 2].flatMap((sr) => s.producers(sr, 0, element)).sort((x, y) => x - y);
      assert.deepEqual([follow(0), follow(1)], add ? [[0, 4], [1, 2, 3]] : [[0, 3], [1, 2]]);
      assert.deepEqual(follow(1).map(actOf), state === "start" ? [2, 5] : add ? [3, 4, 5] : [3, 5]);
    });
  }

  test("Add with sources first, then findings: fields findings, key, sources; 29 nodes, 32 occurrences; element 1 from [1] and [1,2]", () => {
    const p = prog({ params: PARAMS, ins: [["s", SUMM([collect("sources", field(row, "act")), FINDINGS])]], outs: [["s", set(record(["findings", set(ref)], ["key", entity], ["sources", set(ref)])), opd("s", "rows")]] });
    const m = new ProgramWork();
    const r = run(plan(p), [["K", K(EM, EN, EO)], ["A", A(ADD)]], ["s"], m);
    const s = ins(r, 0).summary!;
    assert.equal(enc(s.result), enc(make(set(record(["findings", set(ref)], ["key", entity], ["sources", set(ref)])), [
      [["findings", []], ["key", En(EO)], ["sources", []]],
      [["findings", [Rf(F1), Rf(F2)]], ["key", En(EM)], ["sources", [1, 3, 4].map((i) => Rf(E_(i)))]],
      [["findings", [Rf(F1), Rf(F2)]], ["key", En(EN)], ["sources", [5, 6].map((i) => Rf(E_(i)))]],
    ])));
    assert.deepEqual([s.resultNodes, m.expressions.executed, m.resultNodes], [29, 32, 29]);
    assert.deepEqual([s.producers(1, 0, 1), s.producers(1, 1, 1)], [[1], [1, 2]]);
    assert.deepEqual([0, 1, 2].map((e) => s.producers(1, 0, e)), [[0], [1], [2]]);
    assert.deepEqual(programInstruction(plan(p), 0).reducerTags, ["collect", "collect"]);
  });

  test("Add with a count n declared first: reducer 1 is sources, reducer 2 findings; 33 nodes and 32 occurrences; reducer 0 throws TypeError", () => {
    const p = prog({
      params: PARAMS, ins: [["s", SUMM([count("n"), collect("sources", field(row, "act")), FINDINGS])]],
      outs: [["s", set(record(["findings", set(ref)], ["key", entity], ["n", num], ["sources", set(ref)])), opd("s", "rows")]],
    });
    const m = new ProgramWork();
    const s = ins(run(plan(p), [["K", K(EM, EN, EO)], ["A", A(ADD)]], ["s"], m), 0).summary!;
    assert.deepEqual([s.resultNodes, m.expressions.executed], [33, 32]);
    assert.deepEqual([s.producers(1, 1, 1), s.producers(1, 2, 1)], [[1], [1, 2]]);
    assert.throws(() => s.producers(1, 0, 0), TypeError);
    assert.deepEqual(s.reducers(), ["n", "sources", "findings"]);
    const f = programInstruction(plan(p), 0);
    assert.deepEqual([f.reducers, f.reducerTags], [["n", "sources", "findings"], ["count", "collect", "collect"]]);
    assert.deepEqual(f.expressions.map((x) => x.path), [[3], [4, 1, 1, 1], [4, 2, 1, 1]]);
    // The counts count acts: 3 for m and 2 for n, not the two distinct findings.
    const W = record(["findings", set(ref)], ["key", entity], ["n", num], ["sources", set(ref)]);
    assert.equal(enc(s.result), enc(make(set(W), [
      [["findings", []], ["key", En(EO)], ["n", N(0)], ["sources", []]],
      [["findings", [Rf(F1), Rf(F2)]], ["key", En(EM)], ["n", N(3)], ["sources", [1, 3, 4].map((i) => Rf(E_(i)))]],
      [["findings", [Rf(F1), Rf(F2)]], ["key", En(EN)], ["n", N(2)], ["sources", [5, 6].map((i) => Rf(E_(i)))]],
    ])));
  });

  test("A empty gives ({},m), ({},n), ({},o); K empty gives no rows; omitting an argument fails binding", () => {
    const p = plan(S21);
    const empty = ins(run(p, [["K", K(EM, EN, EO)], ["A", A([])]], ["s"]), 0).summary!;
    assert.equal(enc(empty.result), enc(make(set(S_ROW), [summaryRow([], EM), summaryRow([], EN), summaryRow([], EO)])));
    assert.deepEqual([0, 1, 2].map((i) => empty.request(i)), [0, 1, 2]);
    const none = ins(run(p, [["K", K()], ["A", A(ADD)]], ["s"]), 0).summary!;
    assert.deepEqual([none.resultSize, none.inputSize], [0, 6]);
    assert.equal(refusal(runProgram(p, [["A", A(ADD)]], ["s"], null, [])), `invalid-binding ${at(["parameters", 0])}`);
    assert.equal(refusal(runProgram(p, [["K", K(EM)]], ["s"], null, [])), `invalid-binding ${at(["parameters", 1])}`);
  });

  test("nested values: collecting each summary row's findings keeps {} and {f1,f2} as two elements, the latter from m and n", () => {
    const U_ROW = record(["key", bool]);
    const NEST = record(["key", bool], ["sets", set(set(ref))]);
    const p = prog({
      params: [...PARAMS!, ["U", "relation", set(U_ROW)]],
      ins: [["s", SUMM()], ["t", SUMMARIZE(opd("U"), opd("s", "rows"), TRUE, [collect("sets", field(row, "findings"))])]],
      outs: [["t", set(NEST), opd("t", "rows")]],
    });
    const r = run(plan(p), [["K", K(EM, EN, EO)], ["A", A(START)], ["U", make(set(U_ROW), [[["key", B(true)]]])]], ["t"]);
    const t = ins(r, 1).summary!;
    assert.equal(enc(t.result), enc(make(set(NEST), [[["key", B(true)], ["sets", [[], [Rf(F1), Rf(F2)]]]]])));
    assert.deepEqual([t.producers(0, 0, 0), t.producers(0, 0, 1)], [[0], [1, 2]]);
  });

  test("a case binder, a typed None and a literal as V, at their own types", () => {
    const p = prog({
      params: PARAMS,
      ins: [["s", SUMM([
        collect("bound", ["case", ["some", field(row, "finding")], lit(ref, bs(F2)), "x", ["local", "x"]]),
        collect("nothing", ["none", H(ref)]),
        collect("word", lit(text, tx("hi"))),
      ])]],
      outs: [["s", set(record(["bound", set(ref)], ["key", entity], ["nothing", set(option(ref))], ["word", set(text)])), opd("s", "rows")]],
    });
    const s = ins(run(plan(p), [["K", K(EM)], ["A", A(START)]], ["s"]), 0).summary!;
    assert.equal(enc(s.result), enc(make(set(record(["bound", set(ref)], ["key", entity], ["nothing", set(option(ref))], ["word", set(text)])), [
      [["bound", [Rf(F1), Rf(F2)]], ["key", En(EM)], ["nothing", [{ kind: "none" }]], ["word", [T("hi")]]],
    ])));
    // None and hi each come from both rows of m's group.
    assert.deepEqual([s.producers(0, 1, 0), s.producers(0, 2, 0)], [[0, 1], [0, 1]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Checking: the plan's names, tags, paths and spans; parameters used only in V; faults

const VP_ROW = record(["finding", ref], ["tag", text]);
const CHILD = prog({
  params: [...PARAMS!, ["tag", "value", text]],
  ins: [["s", SUMM([collect("tagged", rec(["finding", field(row, "finding")], ["tag", param("tag")]))])]],
  outs: [["s", set(record(["key", entity], ["tagged", set(VP_ROW)])), opd("s", "rows")]],
});
const CHILD_OUT = set(record(["key", entity], ["tagged", set(VP_ROW)]));

describe("checking collect in a program", () => {
  test("names, tags, the paths [3] and [4,i,1,1], their octets, and a value parameter used only in V", () => {
    const p = plan(CHILD);
    const f = programInstruction(p, 0);
    assert.deepEqual([f.reducers, f.reducerTags, f.parameters], [["tagged"], ["collect"], [2]]);
    const bytes = unhex(CHILD);
    const [e, v] = f.expressions;
    assert.deepEqual([e!.path, v!.path], [[3], [4, 0, 1, 1]]);
    assert.equal(hex(bytes.subarray(e!.start, e!.end)), cb(field(row, "method")));
    assert.equal(hex(bytes.subarray(v!.start, v!.end)), cb(rec(["finding", field(row, "finding")], ["tag", param("tag")])));
  });

  test("two calls with different value arguments used only inside V give different elements", () => {
    const iface = [PARAMS!.map(([n, k, t]) => [n, k, H(t)]).concat([["tag", "value", H(text)]]), [], [["s", H(CHILD_OUT)]]];
    const callWith = (tag: string): S => ["call", "c", [["K", "relation", opd("K")], ["A", "relation", opd("A")], ["tag", "value", lit(text, tx(tag))]], [], ["s"]];
    const parent = prog({
      params: PARAMS,
      imports: [["c", { h: bs(sha(CHILD)) }, iface]],
      ins: [["one", callWith("a")], ["two", callWith("b")]],
      outs: [["one", CHILD_OUT, opd("one", "s")], ["two", CHILD_OUT, opd("two", "s")]],
    });
    const r = run(graphOf(parent, [CHILD]), [["K", K(EM)], ["A", A(START)]], ["one", "two"]);
    const want = (tag: string) => enc(make(CHILD_OUT, [[["key", En(EM)], ["tagged", [F1, F2].map((f) => [["finding", Rf(f)], ["tag", T(tag)]])]]]));
    assert.deepEqual(runResults(r).map((x) => enc(x.value)), [want("a"), want("b")]);
  });

  const BAD_V = collect("findings", field(row, "nosuch"));
  test("a bad term in an unused instruction, malformed collect, duplicate names and the key name are invalid at their declaration", () => {
    const base = (reducers: readonly S[], extra: readonly (readonly [string, S])[] = []) => prog({
      params: PARAMS, ins: [["s", SUMM()], ...extra, ["u", SUMM(reducers)]], outs: [["s", set(S_ROW), opd("s", "rows")]],
    });
    const AT_U = `invalid-program ${at(["instructions", 1])}`;
    assert.equal(check(base([BAD_V])), AT_U);
    assert.equal(check(base([["findings", ["collect"]]])), AT_U);
    assert.equal(check(base([["findings", ["collect", field(row, "finding"), field(row, "finding")]]])), AT_U);
    assert.equal(check(base([FINDINGS, count("findings")])), AT_U);
    assert.equal(check(base([collect("key", field(row, "finding"))])), AT_U);
    // A V checked on K's row instead of A's: K has no field finding.
    assert.equal(check(base([collect("k", field(row, "key"))])), AT_U);
    // An empty input changes nothing: the check needs no data.
    assert.equal(check(base([FINDINGS])), "ok");
  });

  test("a binder in V must avoid every program name, later instructions included", () => {
    const withBinder = (name: string, later: string) => prog({
      params: PARAMS,
      ins: [["s", SUMM([collect("b", ["case", ["some", field(row, "finding")], lit(ref, bs(F2)), name, ["local", name]])])], [later, SUMM()]],
      outs: [["s", set(record(["b", set(ref)], ["key", entity])), opd("s", "rows")]],
    });
    assert.equal(check(withBinder("x", "y")), "ok");
    assert.equal(check(withBinder("y", "y")), `invalid-program ${at(["instructions", 0])}`);
    assert.equal(check(withBinder("K", "y")), `invalid-program ${at(["instructions", 0])}`);
  });

  test("a fault in an imported child's collect carries the import prefix", () => {
    const child = prog({ params: PARAMS, ins: [["s", SUMM([BAD_V])]], outs: [["k", set(K_ROW), opd("K")]] });
    const parent = prog({
      params: PARAMS,
      imports: [["c", { h: bs(sha(child)) }, [PARAMS!.map(([n, k, t]) => [n, k, H(t)]), [], [["k", H(set(K_ROW))]]]]],
      ins: [],
      outs: [["k", set(K_ROW), opd("K")]],
    });
    const items = new Map([[sha(parent), [unhex(parent)]], [sha(child), [unhex(child)]]]);
    const r = resolveProgram(unhex(sha(parent)), (pin) => items.get(hex(pin)) ?? []);
    assert.equal(refusal(r), `invalid-program ${at(["imports", 0], ["instructions", 0])}`);
  });

  test("superseded stops, kept as controls: sum and mean now check beside collect like any reducer (3.51)", () => {
    // Slice 3.51 (docs/alg2/3-51-program-means.md) runs sum and mean in programs. Each former stop is now
    // a fault at the instruction or a plan, decided in declaration order; nothing is Unimplemented.
    const one = (reducers: readonly S[]) => prog({ params: PARAMS, ins: [["s", SUMM(reducers)]], outs: [["k", set(K_ROW), opd("K")]] });
    const AT_0 = `invalid-program ${at(["instructions", 0])}`;
    const ONE = lit(num, "820101");
    for (const tag of ["sum", "mean"]) {
      // A Ref term is not a Number.
      assert.equal(check(one([FINDINGS, ["n", [tag, field(row, "finding")]]])), AT_0, tag);
      // Arity and an unknown field are faults now, not local stops.
      assert.equal(check(one([["n", [tag]]])), AT_0, tag);
      assert.equal(check(one([["n", [tag, field(row, "nosuch")]]])), AT_0, tag);
      // The name check runs: a repeated name after a collect is a fault.
      assert.equal(check(one([FINDINGS, ["findings", [tag, ONE]]])), AT_0, tag);
      assert.equal(check(one([["findings", ["collect"]], ["n", [tag, ONE]]])), AT_0, tag);
      // A bad collect V after a valid numeric reducer is reached and refused.
      assert.equal(check(one([["n", [tag, ONE]], BAD_V])), AT_0, tag);
      // A Number term beside collect checks.
      assert.equal(check(one([FINDINGS, ["n", [tag, ONE]]])), "ok", tag);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection and misuse

describe("inspecting a collect in a program", () => {
  test("forged handles, bad positions, caller mutation, repeated and nested runs on one meter", () => {
    const p = plan(S21);
    assert.throws(() => programInstruction({} as unknown as ProgramPlan, 0), TypeError);
    assert.throws(() => programInstruction(p, 4), RangeError);
    const m = new ProgramWork();
    const args = (): [string, Value][] => [["K", K(EM, EN, EO)], ["A", A(START)]];
    const r1 = run(p, args(), ["s"], m);
    const s = ins(r1, 0).summary!;
    const got = s.producers(1, 0, 1);
    got.push(99);
    assert.deepEqual(s.producers(1, 0, 1), [1]);
    const tags = programInstruction(p, 0).reducerTags!;
    tags[0] = "count";
    assert.deepEqual(programInstruction(p, 0).reducerTags, ["collect"]);
    for (const [pos, red, el] of [[-1, 0, 0], [3, 0, 0], [1, 1, 0], [1, 0, 2], [1.5, 0, 0]] as const) {
      assert.throws(() => s.producers(pos, red, el), RangeError, `${pos} ${red} ${el}`);
    }
    // A second run on the same meter keeps its own allowance: each fits 19 nodes alone.
    const low = lowerTo({ resultNodes: 19 });
    const m2 = new ProgramWork();
    ran(runProgramWith(p, args(), ["s"], null, [], m2, low));
    ran(runProgramWith(p, args(), ["s"], null, [], m2, low));
    assert.equal(m2.resultNodes, 38);
    // A nested run from a decision callback on the same meter keeps a separate allowance too.
    const m3 = new ProgramWork();
    let nested: RunProgramResult | null = null;
    const outer = runContextWith(p, args(), ["s"], null, [], [], [], () => {
      if (nested === null) nested = runContextWith(p, args(), ["s"], null, [], [], [], () => true, m3, low);
      return true;
    }, m3, low);
    assert.ok(outer.ok && nested !== null && (nested as RunProgramResult).ok);
    assert.equal(m3.resultNodes, 38);
    // Inspection reruns nothing: one more call leaves the meter as it was.
    const before = JSON.stringify(m);
    void s.producers(2, 0, 0);
    void s.group(2);
    assert.equal(JSON.stringify(m), before);
  });
});

// ---------------------------------------------------------------------------------------------
// The result-node allowance and the run's occurrences around collect

describe("collect against the run allowance", () => {
  const connectRun = (o: Partial<Record<keyof typeof PROGRAM_LIMITS, number>>, meter: ProgramWork) =>
    runContextWith(connectGraphOf(CONNECT, []), [["entity", value(ENTITY_ARG)], ["dest", value(DEST_ARG)], ["curator", value(CURATOR_ARG)]],
      ["answer", "contributors"], null, connectTable(connectLab(CASE["01"]), []), connectBind(), [], () => true, meter, lowerTo(o));

  test("Connect at 01: 776 result nodes and 851 occurrences fit; one short stops", () => {
    // The first 39 instructions spend 759 nodes and 837 steps. 39's minimum is its type (8 nodes),
    // K's payload (Set, row, key record and two Entities: 5) and one node per field of its one
    // request (2): 15. E costs 5 on each of two kept rows (10) and V costs 2 on each (4): 851. The
    // distinct Texts block and ship cost one node each: 759 + 15 + 2 = 776.
    for (const o of [{ resultNodes: 776 }, { occurrences: 851 }]) {
      const m = new ProgramWork();
      assert.ok(connectRun(o, m).ok, JSON.stringify(o));
      assert.deepEqual([m.resultNodes, m.expressions.executed], [776, 851]);
    }
    const m = new ProgramWork();
    assert.throws(() => connectRun({ occurrences: 850 }, m), ExecutionLimit);
    assert.equal(m.expressions.executed, 850);
  });

  test("cap 773: the minimum of 15 stops 39 before grouping; cap 775: ship stops after all 851 steps; both leave 759 nodes", () => {
    const a = new ProgramWork();
    assert.throws(() => connectRun({ resultNodes: 773 }, a), ExecutionLimit);
    assert.deepEqual([a.resultNodes, a.expressions.executed], [759, 837]);
    const b = new ProgramWork();
    assert.throws(() => connectRun({ resultNodes: 775 }, b), ExecutionLimit);
    assert.deepEqual([b.resultNodes, b.expressions.executed], [759, 851]);
  });

  // K = {true}; A rows (k true, v a, w 1), (true, a, 1), (true, b, 1). Type: Set, record, Bool, two
  // Sets and their Text and Number: 7. Minimum 7 + K's payload 3 + 2 fields = 12. vs admits a (13),
  // its duplicate (no charge) and b (14); later admits 1 (15). E and each V cost 2 per row.
  const KB = record(["key", bool]);
  const AB = record(["k", bool], ["v", text], ["w", num]);
  const TWO = prog({
    params: [["K", "relation", set(KB)], ["A", "relation", set(AB)]],
    ins: [["s", SUMMARIZE(opd("K"), opd("A"), field(row, "k"), [collect("vs", field(row, "v")), collect("later", field(row, "w"))])]],
    outs: [["s", set(record(["key", bool], ["later", set(num)], ["vs", set(text)])), opd("s", "rows")]],
  });
  const twoArgs = (): [string, Value][] => [["K", make(set(KB), [[["key", B(true)]]])],
    ["A", make(set(AB), [[["k", B(true)], ["v", T("a")], ["w", N(1)]], [["k", B(true)], ["v", T("a")], ["w", N(2)]], [["k", B(true)], ["v", T("b")], ["w", N(1)]]])]];
  test("a distinct element crosses the remaining allowance before a later term runs; a duplicate fits", () => {
    // The two a rows differ in w, so A has three rows; later then admits 1 and 2: 16 in all.
    const full = new ProgramWork();
    ran(runProgramWith(plan(TWO), twoArgs(), ["s"], null, [], full, lowerTo({ resultNodes: 16 })));
    assert.deepEqual([full.resultNodes, full.expressions.executed], [16, 18]);
    // 15 fits vs (a, a, b) and later's 1, and stops at later's second element, after its three terms.
    const at15 = new ProgramWork();
    assert.throws(() => runProgramWith(plan(TWO), twoArgs(), ["s"], null, [], at15, lowerTo({ resultNodes: 15 })), ExecutionLimit);
    assert.deepEqual([at15.resultNodes, at15.expressions.executed], [0, 18]);
    // 13 fits a and its duplicate and stops at b: later's terms never run.
    const at13 = new ProgramWork();
    assert.throws(() => runProgramWith(plan(TWO), twoArgs(), ["s"], null, [], at13, lowerTo({ resultNodes: 13 })), ExecutionLimit);
    assert.deepEqual([at13.resultNodes, at13.expressions.executed], [0, 12]);
  });

  // s at Start costs 19 nodes. The expand of s.rows by findings: type Set, record, left record,
  // findings Set, Ref, key Entity, value Ref (7); payload 1 + four rows of 1 + (1 + 1 + 2 + 1) + 1 = 29: 36.
  const FOLLOW = prog({
    params: PARAMS,
    ins: [["s", SUMM()], ["e", EXPAND(opd("s", "rows"), field(row, "findings"))]],
    outs: [["e", set(EX_ROW), opd("e", "rows")]],
  });
  test("a completed summary followed by an expand over the remaining allowance keeps just the summary's charge, also across a call", () => {
    const args = (): [string, Value][] => [["K", K(EM, EN, EO)], ["A", A(START)]];
    const fit = new ProgramWork();
    ran(runProgramWith(plan(FOLLOW), args(), ["e"], null, [], fit, lowerTo({ resultNodes: 55 })));
    assert.equal(fit.resultNodes, 55);
    const short = new ProgramWork();
    assert.throws(() => runProgramWith(plan(FOLLOW), args(), ["e"], null, [], short, lowerTo({ resultNodes: 54 })), ExecutionLimit);
    assert.equal(short.resultNodes, 19);
    // The summary in a child, the expand in the parent: the allowance continues across the call.
    const child = prog({ params: PARAMS, ins: [["s", SUMM()]], outs: [["s", set(S_ROW), opd("s", "rows")]] });
    const parent = prog({
      params: PARAMS,
      imports: [["c", { h: bs(sha(child)) }, [PARAMS!.map(([n, k, t]) => [n, k, H(t)]), [], [["s", H(set(S_ROW))]]]]],
      ins: [["cc", ["call", "c", [["K", "relation", opd("K")], ["A", "relation", opd("A")]], [], ["s"]]], ["e", EXPAND(opd("cc", "s"), field(row, "findings"))]],
      outs: [["e", set(EX_ROW), opd("e", "rows")]],
    });
    const g = graphOf(parent, [child]);
    const cfit = new ProgramWork();
    ran(runProgramWith(g, args(), ["e"], null, [], cfit, lowerTo({ resultNodes: 55 })));
    const cshort = new ProgramWork();
    assert.throws(() => runProgramWith(g, args(), ["e"], null, [], cshort, lowerTo({ resultNodes: 54 })), ExecutionLimit);
    assert.deepEqual([cfit.resultNodes, cshort.resultNodes], [55, 19]);
    // The summary in the parent, the expand in a child that receives its rows: the child continues
    // the parent's remaining allowance of 35 at cap 54, so its expand of 36 stops there.
    const expander = prog({
      params: [["S", "relation", set(S_ROW)]],
      ins: [["e", EXPAND(opd("S"), field(row, "findings"))]],
      outs: [["e", set(EX_ROW), opd("e", "rows")]],
    });
    const caller = prog({
      params: PARAMS,
      imports: [["x", { h: bs(sha(expander)) }, [[["S", "relation", H(set(S_ROW))]], [], [["e", H(set(EX_ROW))]]]]],
      ins: [["s", SUMM()], ["cx", ["call", "x", [["S", "relation", opd("s", "rows")]], [], ["e"]]]],
      outs: [["e", set(EX_ROW), opd("cx", "e")]],
    });
    const g2 = graphOf(caller, [expander]);
    const pfit = new ProgramWork();
    ran(runProgramWith(g2, args(), ["e"], null, [], pfit, lowerTo({ resultNodes: 55 })));
    const pshort = new ProgramWork();
    assert.throws(() => runProgramWith(g2, args(), ["e"], null, [], pshort, lowerTo({ resultNodes: 54 })), ExecutionLimit);
    assert.deepEqual([pfit.resultNodes, pshort.resultNodes], [55, 19]);
  });

  test("a local stop at collect precedes the next read: its route is never called", () => {
    const q = record(["ref", ref]);
    const HDR = record(["key", record(["ref", ref])], ["value", record(["author", { kind: "key" }], ["authored", option({ kind: "time" })],
      ["generation", num], ["lower", option({ kind: "time" })], ["profile", text], ["ref", ref], ["upper", option({ kind: "time" })])]);
    const p = prog({
      params: [...PARAMS!, ["q", "relation", set(q)]],
      slots: ["s"],
      ins: [["x", SUMM()], ["h", ["read", "s", "body", opd("q")]]],
      outs: [["x", set(S_ROW), opd("x", "rows")], ["h", set(HDR), opd("h", "rows")]],
    });
    const log: Call[] = [];
    assert.throws(() => runProgramWith(plan(p), [["K", K(EM, EN, EO)], ["A", A(START)], ["q", make(set(q), [[["ref", Rf(F1)]]])]], ["x", "h"], null,
      [column("S", { source: "53", revision: "01", boundary: "01" }, store(), log, true)], new ProgramWork(), lowerTo({ resultNodes: 18 })), ExecutionLimit);
    assert.deepEqual(log, []);
  });

  test("a large shared inferred type with a small input: ten doubling self joins, then collect the whole row once, twice or four times", () => {
    // R0 has 15 Text fields (16 nodes); Rk = {left Rk−1, right Rk−1} has 17 · 2^k − 1. One row of R10 has
    // 17,407 payload nodes. collect(row) n times: type 3 + n · 17,408; four exceed 65,536 when checked.
    const R0 = record(...Array.from({ length: 15 }, (_, i): [string, ValueType] => [`f${String(i).padStart(2, "0")}`, text]));
    const KB2 = record(["key", bool]);
    const chain = (n: number) => {
      const list: [string, S][] = [];
      let prev: S = opd("X");
      for (let k = 1; k <= 10; k += 1) {
        list.push([`j${k}`, JOIN(prev, prev, TRUE, TRUE)]);
        prev = opd(`j${k}`, "rows");
      }
      list.push(["s", SUMMARIZE(opd("U"), prev, TRUE, Array.from({ length: n }, (_, i) => collect(`c${i}`, row)))]);
      list.push(["o", PROJECT(opd("s", "rows"), rec(["key", field(row, "key")]))]);
      return prog({ params: [["X", "relation", set(R0)], ["U", "relation", set(KB2)]], ins: list, outs: [["o", set(KB2), opd("o", "rows")]] });
    };
    assert.ok(unhex(chain(4)).length < 1_200);
    const args = (): [string, Value][] => [["X", make(set(R0), [Array.from({ length: 15 }, (_, i) => [`f${String(i).padStart(2, "0")}`, T("")])])],
      ["U", make(set(KB2), [[["key", B(true)]]])]];
    const m = new ProgramWork();
    run(plan(chain(1)), args(), ["o"], m);
    // Joins: Σ 34 · 2^k for k = 1..10. The summary: 3 + 17,408 type, 3 K payload, 1 field, one element 17,407.
    // The final projection to {key}: Set, record, Bool type and 1 + 2 payload (no new-form charge).
    assert.equal(m.resultNodes, 34 * 2_046 + 3 + 17_408 + 3 + 1 + 17_407);
    // Twice: the type fits (34,819) but the second element passes 65,536.
    const twice = new ProgramWork();
    assert.throws(() => run(plan(chain(2)), args(), ["o"], twice), ExecutionLimit);
    assert.equal(twice.resultNodes, 34 * 2_046);
    assert.throws(() => checkProgram(unhex(chain(4))), ExecutionLimit);
  });
});

// ---------------------------------------------------------------------------------------------
// Two reservation gaps from 3.46

describe("reservations left open by 3.46", () => {
  const SEEDS = record(["ref", ref]);
  const ROLES = record(["role", text]);
  const SUPPRESS: S = [[], "suppress"];
  const SURV = set(record(["ref", ref]));
  const coordsOf = (s: string): Coords => ({ source: s, revision: "01", boundary: "01" });

  test("S of width two with separate H and P of width one each reserves four positions, even with no demands", () => {
    const p = prog({
      params: [["D", "relation", set(SEEDS)], ["roles", "relation", set(ROLES)]],
      slots: ["s", "h", "p"],
      ins: [["c", ["correct", opd("D"), "s", opd("roles"), "h", "p", SUPPRESS]]],
      outs: [["c", SURV, opd("c", "survivors")]],
    });
    const log: Call[] = [];
    const table = ["51", "52", "53", "54"].map((s, i) => declared(column(`c${i}`, coordsOf(s), store(), log, true)));
    const m = new ProgramWork();
    const r = runProgramContext(plan(p), [["D", make(set(SEEDS), [])], ["roles", make(set(ROLES), [[["role", T("negates")]]])]], ["c"], null,
      table, [["s", [0, 1]], ["h", [2]], ["p", [3]]], [], () => true, m);
    assert.ok(r.ok, refusal(r));
    assert.deepEqual([m.steps, m.widths], [1, 4]);
    assert.deepEqual(log, []);
  });

  test("known D and computed roles with a later fixed read: three uses fit; two stop at the correction before its first pin, after the earlier read", () => {
    const d = rep("aa");
    const c0 = coordsOf("53");
    const s = store();
    listFresh(s, bodyQuestion(c0, F1), H_EMPTY, []);
    listFresh(s, negQuestion(c0, d), NEG_EMPTY, []);
    listFresh(s, proofQuestion(c0, F1), P_EMPTY, []);
    const HDR = record(["key", record(["ref", ref])], ["value", record(["author", { kind: "key" }], ["authored", option({ kind: "time" })],
      ["generation", num], ["lower", option({ kind: "time" })], ["profile", text], ["ref", ref], ["upper", option({ kind: "time" })])]);
    const PRF = record(["key", record(["ref", ref])], ["value", record(["proof", { kind: "bytes" }], ["ref", ref], ["signer", { kind: "key" }])]);
    const p = prog({
      params: [["D", "relation", set(SEEDS)], ["q", "relation", set(SEEDS)]],
      slots: ["s"],
      ins: [
        ["r0", ["read", "s", "body", opd("q")]],
        ["roles", ["values", H(ROLES), [rec(["role", lit(text, tx("negates"))])]]],
        ["c", ["correct", opd("D"), "s", opd("roles", "rows"), "s", "s", SUPPRESS]],
        ["r1", ["read", "s", "proof", opd("q")]],
      ],
      outs: [["c", SURV, opd("c", "survivors")], ["r0", set(HDR), opd("r0", "rows")], ["r1", set(PRF), opd("r1", "rows")]],
    });
    const go2 = (uses: number, log: Call[]) => runContextWith(plan(p),
      [["D", make(set(SEEDS), [[["ref", Rf(d)]]])], ["q", make(set(SEEDS), [[["ref", Rf(F1)]]])]], ["c", "r0", "r1"], null,
      [declared(column("S", c0, s, log))], [["s", [0]]], [], () => true, new ProgramWork(), PROGRAM_LIMITS,
      { ...DEFAULT_SEQUENCE_LIMITS, uses } as SequenceLimits);
    const all: Call[] = [];
    assert.ok(go2(3, all).ok);
    assert.deepEqual(all.filter((x) => x.kind === "pins").length, 3);
    // Preflight reserves the two fixed reads (body and proof on q). r0 then runs; the correction's
    // |D| × |roles| × |S| = 1 is reserved when reached, past 2, before its incoming pin.
    const log: Call[] = [];
    assert.throws(() => go2(2, log), ExecutionLimit);
    assert.deepEqual(log.map((x) => [x.kind, x.arg]), all.slice(0, 4).map((x) => [x.kind, x.arg]));
    assert.equal(log.filter((x) => x.kind === "pins").length, 1);
  });
});
