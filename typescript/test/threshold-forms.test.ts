// Slice 3.44 (docs/alg2/3-44-threshold.md): expand, join and summarize as program instructions on
// supplied relations. relations.md §§13 and 16–18 in small programs, the three forms through
// calls, every static fault, inspection and misuse, and the shared bound on new result nodes.
// Program bytes are written by a small hand encoder below; every expected value is a published
// digest or a value built independently with makeValue from the rows the vectors list.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { ExecutionLimit, Unimplemented } from "../src/restricted.ts";
import { encodeValue, makeValue, setSize, type Value, type ValueType } from "../src/value.ts";
import {
  checkProgram, programInstruction, ProgramWork, resolveProgram, runCall, runChild, runInstanceInstruction, runInstanceOperand,
  runInstances, runInstruction, runOperand, runProgram, runResults,
  type ProgramGraph, type ProgramPlan, type ProgramRun, type RunProgramResult,
} from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runProgramWith } from "../src/internal/program.ts";
import { ar, bs, e as eRef, hd, hex, int, o1, sha, tx, unhex } from "./hand.ts";
import { section } from "./calls-fixture.ts";
import { column, store, type Call } from "./policy-fixture.ts";

// ---------------------------------------------------------------------------------------------
// A hand encoder for program syntax (11 §§1–3) and type items (05 §2)

type S = string | number | boolean | { readonly h: string } | readonly S[];
const cb = (x: S): string =>
  typeof x === "string" ? tx(x)
    : typeof x === "number" ? hd(0, x)
      : typeof x === "boolean" ? (x ? "f5" : "f4")
        : Array.isArray(x) ? ar(...(x as readonly S[]).map(cb))
          : (x as { h: string }).h;
const CODES: Record<string, number> = {
  bool: 0, number: 1, text: 2, bytes: 3, time: 4, entity: 5, ref: 6, key: 7, external: 8, occurrence: 9, target: 10,
};
const ty = (t: ValueType): string => {
  switch (t.kind) {
    case "option":
      return ar(hd(0, 11), ty(t.of));
    case "list":
      return ar(hd(0, 12), ty(t.of));
    case "set":
      return ar(hd(0, 13), ty(t.of));
    case "record":
      return ar(hd(0, 14), ar(...t.fields.slice().sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([n, f]) => ar(tx(n), ty(f)))));
    case "tuple":
      return ar(hd(0, 15), ar(...t.items.map(ty)));
    default:
      return hd(0, CODES[t.kind]!);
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

// Types and inputs.
const bool: ValueType = { kind: "bool" };
const num: ValueType = { kind: "number" };
const text: ValueType = { kind: "text" };
const ref: ValueType = { kind: "ref" };
const entity: ValueType = { kind: "entity" };
const target: ValueType = { kind: "target" };
const option = (of: ValueType): ValueType => ({ kind: "option", of });
const list = (of: ValueType): ValueType => ({ kind: "list", of });
const set = (of: ValueType): ValueType => ({ kind: "set", of });
const record = (...fields: [string, ValueType][]): ValueType => ({ kind: "record", fields });
const tuple = (...items: ValueType[]): ValueType => ({ kind: "tuple", items });
const B = (value: boolean): Target => ({ kind: "bool", value });
const N = (n: bigint | number, d: bigint | number = 1n): Target => ({ kind: "number", numerator: BigInt(n), denominator: BigInt(d) });
const T = (value: string): Target => ({ kind: "text", value });
const Rf = (h: string): Target => ({ kind: "ref", address: unhex(h) });
const En = (h: string): Target => ({ kind: "entity", name: unhex(h) });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });
const make = (t: ValueType, input: unknown): Value => {
  const r = makeValue(t, input);
  assert.ok(r.ok, "a test input");
  return r.value;
};
const enc = (v: Value) => hex(encodeValue(v).bytes);
const digest = (v: Value): [number, string] => {
  const b = encodeValue(v).bytes;
  return [b.length, sha(b)];
};

// Expressions and instructions.
const row: S = ["row"];
const field = (x: S, s: string | number): S => ["field", x, s];
const param = (n: string): S => ["param", n];
const rec = (...fields: [string, S][]): S => ["record", fields];
const lit = (t: ValueType, payload: string): S => ["literal", [H(t), { h: payload }]];
const TRUE = lit(bool, "f5");
const number = (n: number | bigint, d: number | bigint = 1) => ar(int(n), int(d));
const EXPAND = (a: S, x: S): S => ["expand", a, x];
const JOIN = (a: S, b: S, x: S, y: S): S => ["join", a, b, x, y];
const SUMMARIZE = (k: S, a: S, x: S, reducers: readonly S[]): S => ["summarize", k, a, x, reducers];
const count = (name: string): S => [name, ["count"]];
const WHERE = (a: S, x: S): S => ["where", a, x];
const PROJECT = (a: S, x: S): S => ["project", a, x];
const VALUES = (t: ValueType, rows: readonly S[]): S => ["values", H(t), rows];
const opd = (...names: string[]): S => names;

// Checking and running.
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
const operation = (r: ProgramRun, k: number, instance = 0) => {
  const f = runInstanceInstruction(r, instance, k);
  assert.ok(f.executed);
  return f;
};
const graphOf = (root: string, children: readonly string[], meter?: ProgramWork): ProgramGraph => {
  const items = new Map([root, ...children].map((h) => [sha(h), [unhex(h)]]));
  const r = resolveProgram(unhex(sha(root)), (pin) => items.get(hex(pin)) ?? [], meter);
  assert.ok(r.ok, `resolves: ${refusal(r)}`);
  return r.graph;
};
const lowerTo = (o: Partial<Record<keyof typeof PROGRAM_LIMITS, number>>) => lowered({ ...PROGRAM_LIMITS, ...o });

// ---------------------------------------------------------------------------------------------
// relations.md §16 in a program: what did the reader open?

/** A pointers row {key {ref}, value Pointer} with context None. */
const POINTER = record(["context", option(text)], ["position", num], ["ref", ref], ["role", text], ["target", target]);
const PTR_ROW = record(["key", record(["ref", ref])], ["value", POINTER]);
const ptr = (r: string, position: number, role: string, t: Target) =>
  [["key", [["ref", Rf(r)]]], ["value", [["context", none], ["position", N(position)], ["ref", Rf(r)], ["role", T(role)], ["target", t]]]];
const OPENED = record(["left", PTR_ROW], ["value", num]);
/** expand(rows, extract(1, row.value.target)): instructions 4 and 9 of One. */
const READING = prog({
  params: [["rows", "relation", set(PTR_ROW)]],
  ins: [["opened", EXPAND(opd("rows"), ["extract", 1, field(field(row, "value"), "target")])]],
  outs: [["opened", set(OPENED), opd("opened", "rows")]],
});

describe("relations.md §16 in a program: readings", () => {
  test("ms and cap: one row each, value Number, the pointer position kept in left", () => {
    const p = plan(READING);
    assert.deepEqual(programInstruction(p, 0).operation, "expand");
    for (const [r, position, role, t, octets, d] of [
      [o1, 1, "elapsedMs", N(1000), 218, "c517a89797b60b4db34108a86dfc4b9768bf3153b11bdfe82c4314650e24e87d"],
      [eRef, 0, "limitSeconds", N(4, 5), 217, "a35a8601da6590df8dc391d4d1d8102eddf937958d0dd603a12023705945a036"],
    ] as const) {
      const input = make(set(PTR_ROW), [ptr(r, position, role, t)]);
      const x = run(p, [["rows", input]], ["opened"]);
      const f = operation(x, 0);
      assert.deepEqual(digest(f.value), [octets, d]);
      const o = f.operation!;
      assert.deepEqual([o.opens, o.expansionRange(0), o.expansionSource(0)], ["option", [0, 1], [0, null]]);
      assert.equal(enc(o.selection(0)), enc(make(option(num), some(t))));
    }
  });
  test("a selected None and zero input rows give the same empty result; only the first keeps a selection", () => {
    const p = plan(READING);
    const textual = run(p, [["rows", make(set(PTR_ROW), [ptr(o1, 1, "elapsedMs", T("1000"))])]], ["opened"]);
    const empty = run(p, [["rows", make(set(PTR_ROW), [])]], ["opened"]);
    for (const x of [textual, empty]) {
      assert.deepEqual(digest(operation(x, 0).value), [121, "0f271e836d85ee2b59614608f8afe160e562c0bfa2834d3cfc3e12db706f9247"]);
    }
    const o = operation(textual, 0).operation!;
    assert.equal(enc(o.selection(0)), enc(make(option(num), none)));
    assert.deepEqual(o.links(), { kind: "expand", opens: "option", ranges: [[0, 0]], sources: [] });
    assert.deepEqual(operation(empty, 0).operation!.links(), { kind: "expand", opens: "option", ranges: [], sources: [] });
    assert.throws(() => operation(empty, 0).operation!.selection(0), RangeError);
  });
  test("treat None as no row: an Option expansion of None and Some(2) gives one row from input 1", () => {
    const OPT = record(["k", text], ["o", option(num)]);
    const p = plan(prog({
      params: [["X", "relation", set(OPT)]],
      ins: [["x", EXPAND(opd("X"), field(row, "o"))]],
      outs: [["x", set(record(["left", OPT], ["value", num])), opd("x", "rows")]],
    }));
    const input = make(set(OPT), [[["k", T("a")], ["o", none]], [["k", T("b")], ["o", some(N(2))]]]);
    const o = operation(run(p, [["X", input]], ["x"]), 0).operation!;
    assert.deepEqual(o.links(), { kind: "expand", opens: "option", ranges: [[0, 0], [0, 1]], sources: [[1, null]] });
    assert.equal(o.resultSize, 1);
  });
});

// Findings by method.
const O = Rf(o1);
const Bf = Rf(eRef);
const [Mm, Nm, Om] = [En("6d"), En("6e"), En("6f")];
const SET_ROW = record(["findings", set(ref)], ["method", entity]);
const LIST_ROW = record(["findings", list(ref)], ["method", entity]);
const PAIR_ROW = record(["method", entity], ["ref", ref]);
const SET_IN = [[["findings", [O, Bf]], ["method", Mm]], [["findings", [Bf]], ["method", Nm]], [["findings", []], ["method", Om]]];
const listIn = (mList: Target[]) => [[["findings", mList]], [["findings", [Bf]]], [["findings", []]]].map((f, i) => [...f, ["method", [Mm, Nm, Om][i]!]]);
const METHOD_REF = rec(["method", field(field(row, "left"), "method")], ["ref", field(row, "value")]);
const findings = (rowTy: ValueType, isList: boolean) => prog({
  params: [["X", "relation", set(rowTy)]],
  ins: [["x", EXPAND(opd("X"), field(row, "findings"))], ["p", PROJECT(opd("x", "rows"), METHOD_REF)]],
  outs: [
    ["x", set(record(["left", rowTy], ...(isList ? [["position", num]] as [string, ValueType][] : []), ["value", ref])), opd("x", "rows")],
    ["p", set(PAIR_ROW), opd("p", "rows")],
  ],
});

describe("relations.md §16 in a program: findings by method", () => {
  const variants = [
    { name: "Set", rowTy: SET_ROW, input: SET_IN, list: false, octets: 361, d: "c9ad63050a72fbe269944ada60c9ecf5f65d89ab090f07339ce9eb6d0bab0620",
      ranges: [[0, 0], [0, 2], [2, 3]], sources: [[1, null], [1, null], [2, null]], contributors: [[0], [1], [2]] },
    { name: "List", rowTy: LIST_ROW, input: listIn([Bf, O, Bf]), list: true, octets: 593,
      d: "82c6518e14d1ebf3155418439295e382798cfeb92740c89a218bd14659d58b3e",
      ranges: [[0, 0], [0, 1], [1, 4]], sources: [[1, 0], [2, 0], [2, 1], [2, 2]], contributors: [[2], [1, 3], [0]] },
    { name: "Reordered list", rowTy: LIST_ROW, input: listIn([Bf, Bf, O]), list: true, octets: 593,
      d: "805ad4c52a215426850628edbe9c41a4008a61324aeac399827aa346aed63501",
      ranges: [[0, 0], [0, 1], [1, 4]], sources: [[1, 0], [2, 0], [2, 1], [2, 2]], contributors: [[3], [1, 2], [0]] },
  ];
  for (const v of variants) {
    test(`${v.name}: expansion rows, positions and the common projection`, () => {
      const x = run(plan(findings(v.rowTy, v.list)), [["X", make(set(v.rowTy), v.input)]], ["x", "p"]);
      const ex = operation(x, 0);
      assert.deepEqual(digest(ex.value), [v.octets, v.d]);
      const l = ex.operation!.links();
      assert.ok(l.kind === "expand");
      assert.deepEqual([l.opens, l.ranges, l.sources], [v.list ? "list" : "set", v.ranges, v.sources]);
      assert.deepEqual(operation(x, 1).operation!.links(), { kind: "project", contributors: v.contributors });
      assert.deepEqual(digest(operation(x, 1).value), [161, "f6683cf0c202fce2746eb7a608aed21a78dfb8351a17436100a42ca4ba260763"]);
      // The empty collection of o keeps its selection and contributes nothing.
      assert.equal(enc(ex.operation!.selection(0)), enc(make(v.list ? list(ref) : set(ref), [])));
    });
  }
  test("merge no equal List elements: [B,O,B] keeps B at positions 0 and 2", () => {
    const x = run(plan(findings(LIST_ROW, true)), [["X", make(set(LIST_ROW), listIn([Bf, O, Bf]))]], ["x"]);
    const o = operation(x, 0).operation!;
    assert.equal(o.resultSize, 4);
    assert.deepEqual([o.expansionSource(1), o.expansionSource(3)], [[2, 0], [2, 2]]);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §13 in a program: which pairs produced the same answer?

const MAPPING_KEY = record(["context", option(text)], ["filing", text], ["role", text]);
const TICKET_ROW = record(["result", tuple(text, target)], ["ticket", record(["area", option(text)], ["kind", text])]);
const MAPPING_ROW = record(["id", text], ["mapping", MAPPING_KEY]);
const JOINED = record(["left", TICKET_ROW], ["right", MAPPING_ROW]);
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
const tools = (labels: readonly string[]) => make(set(TICKET_ROW), labels.map(toolInput));
const maps = (labels: readonly string[]) => make(set(MAPPING_ROW), labels.map(mapInput));
const TOOL_KEY = rec(
  ["context", field(field(row, "ticket"), "area")],
  ["filing", field(field(row, "ticket"), "kind")],
  ["role", field(field(row, "result"), 0)],
);
const TOOLS_JOIN = prog({
  params: [["tools", "relation", set(TICKET_ROW)], ["mappings", "relation", set(MAPPING_ROW)]],
  ins: [
    ["j", JOIN(opd("tools"), opd("mappings"), TOOL_KEY, field(row, "mapping"))],
    ["l", PROJECT(opd("j", "rows"), field(row, "left"))],
    ["r", PROJECT(opd("j", "rows"), field(row, "right"))],
  ],
  outs: [["j", set(JOINED), opd("j", "rows")], ["l", set(TICKET_ROW), opd("l", "rows")], ["r", set(MAPPING_ROW), opd("r", "rows")]],
});
const SEVEN = ["e", "s", "b", "t", "r", "u", "e2"];

describe("relations.md §13 in a program: joined pairs", () => {
  test("six pairs with both input positions; duplicate keys on both sides, None matching None; misses keep keys", () => {
    const x = run(plan(TOOLS_JOIN), [["tools", tools(SEVEN)], ["mappings", maps(["m", "n", "p", "q"])]], ["l", "r", "j"]);
    const j = operation(x, 0);
    assert.deepEqual(digest(j.value), [483, "cc4f9e6fcb2113e9a8cf4f98af386801ad91bd9723096d1cbba448110b84e813"]);
    // Tools in Set order r, e, e2, s, t, u, b; mappings m, n, p, q.
    const o = j.operation!;
    assert.deepEqual(o.links(), {
      kind: "join", groups: [null, 1, 1, 2, 0, null, null], pairs: [[1, 0], [1, 3], [2, 0], [2, 3], [3, 1], [4, 2]],
    });
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((k) => o.pairSources(k)), [[1, 0], [1, 3], [2, 0], [2, 3], [3, 1], [4, 2]]);
    assert.deepEqual([o.group(1), o.group(0)], [[0, 3], [2]]);
    // Project left: e [0,1], e2 [2,3], s [4], t [5]; right: m [0,2], n [4], p [5], q [1,3].
    assert.deepEqual(operation(x, 1).operation!.links(), { kind: "project", contributors: [[0, 1], [2, 3], [4], [5]] });
    assert.deepEqual(operation(x, 2).operation!.links(), { kind: "project", contributors: [[0, 2], [4], [5], [1, 3]] });
    assert.deepEqual(programInstruction(plan(TOOLS_JOIN), 0).operands, [{ kind: "parameter", parameter: 0 }, { kind: "parameter", parameter: 1 }]);
  });
  test("removing mappings and an empty side: the published joins and one typed empty join", () => {
    const p = plan(TOOLS_JOIN);
    for (const [ids, octets, d] of [
      [["n", "p", "q"], 361, "2cd3978543aa3aaa70191aa428a908cfb7b558ea9a9ddf1c31c16f4650683e21"],
      [["n", "p"], 239, "f555e29410f9a28ace00e6e7b5a06993cc9ed2d6bb9b9d9665d33d26d8e94018"],
      [[], 139, "5d980b9faf868c23e04eaa3133f39d15d4fb3912ffdfe847fa421e6ba4371913"],
    ] as const) {
      const x = run(p, [["tools", tools(SEVEN)], ["mappings", maps(ids)]], ["j"]);
      assert.deepEqual(digest(operation(x, 0).value), [octets, d], ids.join());
    }
    const noTools = run(p, [["tools", tools([])], ["mappings", maps(["m", "n", "p", "q"])]], ["j"]);
    assert.deepEqual(digest(operation(noTools, 0).value), [139, "5d980b9faf868c23e04eaa3133f39d15d4fb3912ffdfe847fa421e6ba4371913"]);
  });
  test("keep every pair per key: two right rows under one key give two pairs", () => {
    const x = run(plan(TOOLS_JOIN), [["tools", tools(["e"])], ["mappings", maps(["m", "q"])]], ["j"]);
    assert.deepEqual(operation(x, 0).operation!.links(), { kind: "join", groups: [0], pairs: [[0, 0], [0, 1]] });
  });
  test("keep the right position: pairs name right input positions, not key order", () => {
    // Right rows ordered by id: m before p, while p's key (context None) sorts before m's.
    const x = run(plan(TOOLS_JOIN), [["tools", tools(["e", "t"])], ["mappings", maps(["m", "p"])]], ["j"]);
    // Tools in Set order e, t: e finds m at right position 0 and t finds p at 1.
    assert.deepEqual(operation(x, 0).operation!.links(), { kind: "join", groups: [1, 0], pairs: [[0, 0], [1, 1]] });
    assert.deepEqual(operation(x, 0).operation!.pairSources(1), [1, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §18 in a program: did the measurement exceed the budget?

const D = 2n ** 54n;
const MEASURE = prog({
  params: [["elapsed", "relation", set(PTR_ROW)], ["seconds", "relation", set(PTR_ROW)]],
  ins: [
    ["ms", EXPAND(opd("elapsed"), ["extract", 1, field(field(row, "value"), "target")])],
    ["cap", EXPAND(opd("seconds"), ["extract", 1, field(field(row, "value"), "target")])],
    ["pair", JOIN(opd("ms", "rows"), opd("cap", "rows"), TRUE, TRUE)],
    ["over", WHERE(opd("pair", "rows"), ["gt", field(field(row, "left"), "value"), ["mul", lit(num, number(1000)), field(field(row, "right"), "value")]])],
  ],
  outs: [["over", set(record(["left", OPENED], ["right", OPENED])), opd("over", "rows")]],
});
const measure = (elapsed: Target | null, budget: Target) => run(plan(MEASURE), [
  ["elapsed", make(set(PTR_ROW), elapsed === null ? [] : [ptr(o1, 1, "elapsedMs", elapsed)])],
  ["seconds", make(set(PTR_ROW), [ptr(eRef, 0, "limitSeconds", budget)])],
], ["over"]);
const OVER_EMPTY: [number, string] = [226, "cddafabe70d14e19a7a309b4d9953b985d194c6d8ecf386599d004422900b6ed"];

describe("relations.md §18 in a program: a strict threshold", () => {
  test("4/5: the pair passes and over has the original 420 octets", () => {
    const x = measure(N(1000), N(4, 5));
    assert.deepEqual(operation(x, 3).operation!.links(), { kind: "where", decisions: [true], kept: [0] });
    assert.deepEqual(digest(operation(x, 3).value), [420, "6bcc83470092c54efcc2cd6e091c16a65ef5060adbfa28b99ef59f9966347d45"]);
    assert.equal(enc(operation(x, 2).value), enc(operation(x, 3).value));
  });
  test("reject equality at the measurement test: budget 1 gives [false] and the empty over", () => {
    const x = measure(N(1000), N(1));
    assert.deepEqual(operation(x, 3).operation!.links(), { kind: "where", decisions: [false], kept: [] });
    assert.deepEqual(digest(operation(x, 3).value), OVER_EMPTY);
  });
  test("exact products: (D−1)/D passes with the 452-octet over; (D+1)/D fails though both round to 1000", () => {
    const lower = measure(N(1000), N(D - 1n, D));
    assert.deepEqual(operation(lower, 3).operation!.links(), { kind: "where", decisions: [true], kept: [0] });
    assert.deepEqual(digest(operation(lower, 3).value), [452, "9e95cafbe77f089ff3c4c0c1132cf97fbda9dd6ad94ccad7ba40824e8d8a83c5"]);
    const upper = measure(N(1000), N(D + 1n, D));
    assert.deepEqual(operation(upper, 3).operation!.links(), { kind: "where", decisions: [false], kept: [] });
    // Both neighbouring products round to 1000 in binary64.
    assert.equal(Number(125n * (D - 1n)) / 2 ** 51, 1000);
    assert.equal(Number(125n * (D + 1n)) / 2 ** 51, 1000);
  });
  test("Text elapsed or no elapsed row: no evaluation at 11 and the same empty over", () => {
    for (const elapsed of [T("1000"), null]) {
      const x = measure(elapsed, N(4, 5));
      assert.deepEqual(operation(x, 3).operation!.links(), { kind: "where", decisions: [], kept: [] });
      assert.deepEqual(digest(operation(x, 3).value), OVER_EMPTY);
      // The right key still runs once: an unrequested group of one.
      assert.deepEqual(operation(x, 2).operation!.storage(), { requests: 0, references: 0, groups: 1, positions: 1 });
    }
    assert.equal(operation(measure(T("1000"), N(4, 5)), 0).operation!.inputSize, 1);
    assert.equal(operation(measure(null, N(4, 5)), 0).operation!.inputSize, 0);
  });
});

// Which acts reach the count? Instructions 25–29 of One and Two, acts on supplied survivors and over.
const I_T: ValueType = set(record(["ref", ref]));
const OVER_T = set(record(["left", OPENED], ["right", OPENED]));
const tail = (name: "one.cbor" | "two.cbor") => {
  const params = section(name, 3);
  const ins = section(name, 6).slice(25, 30);
  const from = cb(["standing", "survivors"]) + cb(["over", "rows"]);
  assert.equal(ins[0]!.split(from).length, 2);
  ins[0] = ins[0]!.replace(from, cb(["survivors"]) + cb(["over"]));
  return cb(["rhizomatic.program", 2, "preview.1",
    [{ h: params[0]! }, { h: params[1]! }, { h: params[2]! }, ["survivors", "relation", H(I_T)], ["over", "relation", H(OVER_T)]],
    [], [], ins.map((h) => ({ h })), [["kept", H(I_T), ["kept", "rows"]], ["counts", { h: COUNTS_TY }, ["counts", "rows"]]]]);
};
const X_TY = record(["budget", ref], ["report", ref], ["use", record(["account", text], ["lab", entity], ["purpose", text], ["scope", entity])]);
const COUNTS_TY = ty(set(record(["key", X_TY], ["total", num])));
const refs = (...rs: string[]) => make(I_T, rs.map((r) => [["ref", Rf(r)]]));
const MA = "d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86";
const MB = "b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576";

describe("relations.md §18 in a program: which acts reach the count?", () => {
  test("the four rows of the table under One's and Two's thresholds", async () => {
    const { REPORT, BUDGET, G } = await import("./threshold-fixture.ts");
    const { value } = await import("./restrictions-helpers.ts");
    const overRow = measure(N(1000), N(4, 5));
    const ones = operation(overRow, 3).value;
    const empty = make(OVER_T, []);
    const cases: [Value, string[], number, string[], string[]][] = [
      [ones, [MA, MB], 2, [MB, MA], [MB, MA]],
      [ones, [MA], 1, [MA], []],
      [ones, [], 0, [], []],
      [empty, [MA, MB], 0, [], []],
    ];
    for (const [name, threshold] of [["one.cbor", 1], ["two.cbor", 2]] as const) {
      const p = plan(tail(name));
      for (const [over, survivors, total, one, two] of cases) {
        const x = run(p, [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])], ["survivors", refs(...survivors)], ["over", over]],
          ["counts", "kept"]);
        const c = runResults(x)[1]!;
        assert.equal(c.label, "counts");
        const totals = operation(x, 2).summary!;
        assert.equal(setSize(totals.result), 1);
        assert.equal(totals.group(0).length, total);
        assert.equal(enc(runResults(x)[0]!.value), enc(refs(...(threshold === 1 ? one : two))), `${name} ${survivors.length} ${total}`);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §17 in a program: what does the count include?

const ITEM_TY = record(["amount", num], ["item", text], ["rank", num], ["tag", text]);
const itemRow = (item: string, tag: string, rank: number, amount: Target) => [["item", T(item)], ["tag", T(tag)], ["rank", N(rank)], ["amount", amount]];
const ITEMS = () => make(set(ITEM_TY), [
  itemRow("x", "a", 3, N(1, 2)), itemRow("x", "b", 3, N(-1)), itemRow("x", "c", 1, N(1, 2)), itemRow("y", "d", 0, N(0)),
  itemRow("w", "e", 9, N(5)), itemRow("x", "b", 3, N(-1)),
]);
const KEY_TEXT = record(["key", text]);
const keysOf = (...ks: string[]) => make(set(KEY_TEXT), ks.map((k) => [["key", T(k)]]));
const countsProgram = (names: readonly string[]) => {
  const fields: [string, ValueType][] = [["key", text], ...names.map((n): [string, ValueType] => [n, num])];
  return prog({
    params: [["A", "relation", set(ITEM_TY)], ["K", "relation", set(KEY_TEXT)]],
    ins: [["c", SUMMARIZE(opd("K"), opd("A"), field(row, "item"), names.map(count))]],
    outs: [["c", set(record(...fields)), opd("c", "rows")]],
  });
};

describe("relations.md §17 in a program: when a field name changes result order", () => {
  const variants = [
    { names: ["count"], requests: [2, 1, 0], groups: [[], [1], [0, 2, 3]], octets: 67, d: "a0c23b3d49531baf2516c6c54f6613bb8be8324792f0f0057b34ab3cf562f80f" },
    { names: ["total"], requests: [0, 1, 2], groups: [[0, 2, 3], [1], []], octets: 67, d: "aaf4bab514850e166b1f2ab56b74e4f63bc88e0a49cfe6e125233aff93e59011" },
    { names: ["total", ""], requests: [2, 1, 0], groups: [[], [1], [0, 2, 3]], octets: 79, d: "f13d090bf62af4046eeaf4a90e872f7b257ba2c0144f4d9391149558179b836a" },
    { names: [], requests: [0, 1, 2], groups: [[0, 2, 3], [1], []], octets: 50, d: "212971b0064585b124fa17a096264c58bb77da8a9105960efc3c59e552646aa0" },
  ];
  for (const v of variants) {
    test(`names ${JSON.stringify(v.names)}: K positions ${v.requests.join()} and complete groups in A`, () => {
      const m = new ProgramWork();
      const p = plan(countsProgram(v.names));
      assert.deepEqual(programInstruction(p, 0).reducers, v.names);
      const x = run(p, [["A", ITEMS()], ["K", keysOf("x", "y", "z")]], ["c"], m);
      const s = operation(x, 0).summary!;
      assert.deepEqual(digest(s.result), [v.octets, v.d]);
      assert.deepEqual(s.links(), { kind: "summarize", reducers: v.names, requests: v.requests, groups: v.groups });
      // E once per distinct row of A, even with no reducers: five rows, two occurrences each.
      assert.equal(operation(x, 0).occurrences, 10);
    });
  }
  test("lose no K permutation: with count before key the result rows carry K positions 2,1,0", () => {
    const x = run(plan(countsProgram(["count"])), [["A", ITEMS()], ["K", keysOf("x", "y", "z")]], ["c"]);
    const s = operation(x, 0).summary!;
    assert.deepEqual([s.request(0), s.request(1), s.request(2)], [2, 1, 0]);
    assert.deepEqual([s.group(0), s.group(2)], [[], [0, 2, 3]]);
  });
  test("w requested too: (0,z), (1,w), (1,y), (3,x), K positions 3,0,2,1", () => {
    const x = run(plan(countsProgram(["count"])), [["A", ITEMS()], ["K", keysOf("w", "x", "y", "z")]], ["c"]);
    const s = operation(x, 0).summary!;
    assert.deepEqual(s.links(), { kind: "summarize", reducers: ["count"], requests: [3, 0, 2, 1], groups: [[], [4], [1], [0, 2, 3]] });
    assert.deepEqual(digest(s.result), [73, "46d5e71c69380a7497f678146bba366a8da3e3fb8fbe79a11348f9580f91ad3e"]);
  });
  test("several counts with a field before key change row order: (0,0,z), (1,1,y), (3,3,x)", () => {
    const x = run(plan(countsProgram(["a", "b"])), [["A", ITEMS()], ["K", keysOf("x", "y", "z")]], ["c"]);
    const s = operation(x, 0).summary!;
    assert.deepEqual([s.links().requests, s.reducers()], [[2, 1, 0], ["a", "b"]]);
    const rowTy = record(["a", num], ["b", num], ["key", text]);
    assert.equal(enc(s.result), enc(make(set(rowTy), [[0, "z"], [1, "y"], [3, "x"]].map(([n, k]) => [["a", N(n as number)], ["b", N(n as number)], ["key", T(k as string)]]))));
  });
  test("count each group whole: x counts 3 from three distinct rows", () => {
    const x = run(plan(countsProgram(["total"])), [["A", ITEMS()], ["K", keysOf("x")]], ["c"]);
    assert.equal(enc(operation(x, 0).value), enc(make(set(record(["key", text], ["total", num])), [[["key", T("x")], ["total", N(3)]]])));
  });
  test("a requested zero beside unrequested rows: K {a, z} gives (a,0) and (z,0); w, x and y stay accessible", () => {
    // a sorts before every group of A and z after: neither request may take an unrequested group.
    const x = run(plan(countsProgram(["total"])), [["A", ITEMS()], ["K", keysOf("a", "z")]], ["c"]);
    const s = operation(x, 0).summary!;
    assert.equal(enc(s.result), enc(make(set(record(["key", text], ["total", num])), [[["key", T("a")], ["total", N(0)]], [["key", T("z")], ["total", N(0)]]])));
    assert.deepEqual([s.request(0), s.group(0), s.request(1), s.group(1)], [0, [], 1, []]);
    assert.deepEqual(s.storage(), { requests: 2, references: 0, groups: 3, positions: 5 });
    assert.equal(enc(s.inputKey(4)), enc(make(text, T("w"))));
  });
  test("K empty or A empty: no rows, or one zero per request", () => {
    const p = plan(countsProgram(["total"]));
    const noK = operation(run(p, [["A", ITEMS()], ["K", keysOf()]], ["c"]), 0);
    assert.equal(setSize(noK.value), 0);
    // E still runs on all five rows of A: two occurrences each.
    assert.equal(noK.occurrences, 10);
    const noA = operation(run(p, [["A", make(set(ITEM_TY), [])], ["K", keysOf("x", "y")]], ["c"]), 0);
    assert.equal(enc(noA.value), enc(make(set(record(["key", text], ["total", num])), [[["key", T("x")], ["total", N(0)]], [["key", T("y")], ["total", N(0)]]])));
  });
  test("skip no grouping without reducers: E still runs on every row and each group stays inspectable", () => {
    const x = run(plan(countsProgram([])), [["A", ITEMS()], ["K", keysOf("x", "y")]], ["c"]);
    const f = operation(x, 0);
    assert.equal(f.occurrences, 10);
    assert.equal(enc(f.value), enc(keysOf("x", "y")));
    assert.deepEqual([f.summary!.group(0), f.summary!.group(1)], [[0, 2, 3], [1]]);
  });
});

describe("relations.md §17 in a program: count the acts in the handoff", () => {
  test("instructions 26 and 27 of One on supplied acts: (x,2), (x,1) either act, (x,0), and no request", async () => {
    const { REPORT, BUDGET, G, V12 } = await import("./threshold-fixture.ts");
    const { value } = await import("./restrictions-helpers.ts");
    const params = section("one.cbor", 3);
    const [domain, counts] = section("one.cbor", 6).slice(26, 28) as [string, string];
    const from = cb(["acts", "rows"]);
    assert.equal(counts.split(from).length, 2);
    const p = plan(cb(["rhizomatic.program", 2, "preview.1",
      [{ h: params[0]! }, { h: params[1]! }, { h: params[2]! }, ["acts", "relation", H(I_T)]], [], [],
      [{ h: domain }, { h: counts.replace(from, cb(["acts"])) }], [["counts", { h: COUNTS_TY }, ["counts", "rows"]]]]));
    const base: [string, Value][] = [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]];
    for (const [acts, total, group] of [[[MA, MB], 2, [0, 1]], [[MA], 1, [0]], [[MB], 1, [0]], [[], 0, []]] as const) {
      const x = run(p, [...base, ["acts", refs(...acts)]], ["counts"]);
      const s = operation(x, 1).summary!;
      assert.equal(enc(s.result), V12.counts(total));
      assert.deepEqual(s.group(0), group);
      if (acts.length === 1) assert.equal(enc(s.inputRow(0)), enc(make(record(["ref", ref]), [["ref", Rf(acts[0]!)]])));
    }
    // No request: K as a parameter, empty.
    const q = plan(cb(["rhizomatic.program", 2, "preview.1",
      [{ h: params[0]! }, { h: params[1]! }, { h: params[2]! }, ["acts", "relation", H(I_T)], ["domain", "relation", H(set(record(["key", X_TY])))]],
      [], [], [{ h: counts.replace(from, cb(["acts"])).replace(cb(["domain", "rows"]), cb(["domain"])) }], [["counts", { h: COUNTS_TY }, ["counts", "rows"]]]]));
    const noDomain = make(set(record(["key", X_TY])), []);
    const x = run(q, [...base, ["acts", refs(MA, MB)], ["domain", noDomain]], ["counts"]);
    assert.deepEqual(digest(operation(x, 0).value), [111, "36ed627afec12e2969aaa7e351a0c30ee274b70d255cd2b584b37ef706a9ff48"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Operands: producers, one operand twice, two ports of one call, a child twice

const K_ROW = record(["k", text]);
const KS = (...ks: string[]) => make(set(K_ROW), ks.map((k) => [["k", T(k)]]));
const PAIR_K = record(["left", K_ROW], ["right", K_ROW]);
const L_ROW = record(["k", text], ["v", list(num)]);
const EX_ROW = record(["left", L_ROW], ["position", num], ["value", num]);
const S_ROW = record(["key", text], ["n", num]);
const lRows = (...rs: [string, number[]][]) => make(set(L_ROW), rs.map(([k, v]) => [["k", T(k)], ["v", v.map((x) => N(x))]]));
const sRows = (...rs: [string, number][]) => make(set(S_ROW), rs.map(([k, c]) => [["key", T(k)], ["n", N(c)]]));
const exRows = (...rs: [[string, number[]], number, number][]) =>
  make(set(EX_ROW), rs.map(([[k, v], p, x]) => [["left", [["k", T(k)], ["v", v.map((y) => N(y))]]], ["position", N(p)], ["value", N(x)]]));

describe("operands in a program: producers, roles and call ports", () => {
  test("mark K's producer: a summary over a values K runs it even when only the summary is selected", () => {
    const p = plan(prog({
      params: [["A", "relation", set(K_ROW)]],
      ins: [
        ["K", VALUES(KEY_TEXT, [rec(["key", lit(text, tx("a"))])])],
        ["s", SUMMARIZE(opd("K", "rows"), opd("A"), field(row, "k"), [count("n")])],
      ],
      outs: [["s", set(S_ROW), opd("s", "rows")]],
    }));
    const x = run(p, [["A", KS("a", "b")]], ["s"]);
    assert.equal(enc(runResults(x)[0]!.value), enc(sRows(["a", 1])));
    assert.ok(runInstruction(x, 0).executed);
  });
  test("mark the right producer: a join on a values right side runs it", () => {
    const p = plan(prog({
      params: [["A", "relation", set(K_ROW)]],
      ins: [
        ["r", VALUES(K_ROW, [rec(["k", lit(text, tx("b"))])])],
        ["j", JOIN(opd("A"), opd("r", "rows"), field(row, "k"), field(row, "k"))],
      ],
      outs: [["j", set(PAIR_K), opd("j", "rows")]],
    }));
    const x = run(p, [["A", KS("a", "b")]], ["j"]);
    assert.equal(enc(runResults(x)[0]!.value), enc(make(set(PAIR_K), [[["left", [["k", T("b")]]], ["right", [["k", T("b")]]]]])));
    assert.ok(runInstruction(x, 0).executed);
  });
  test("charge a repeated operand per role: a self join and a self summary charge both positions", () => {
    const p = plan(prog({
      params: [["X", "relation", set(K_ROW)], ["K", "relation", set(KEY_TEXT)]],
      ins: [
        ["j", JOIN(opd("X"), opd("X"), TRUE, TRUE)],
        ["s", SUMMARIZE(opd("K"), opd("K"), field(row, "key"), [count("n")])],
      ],
      outs: [["j", set(PAIR_K), opd("j", "rows")], ["s", set(S_ROW), opd("s", "rows")]],
    }));
    assert.deepEqual(programInstruction(p, 0).operands, [{ kind: "parameter", parameter: 0 }, { kind: "parameter", parameter: 0 }]);
    assert.deepEqual(programInstruction(p, 1).operands, [{ kind: "parameter", parameter: 1 }, { kind: "parameter", parameter: 1 }]);
    const m = new ProgramWork();
    const x = run(p, [["X", KS("a", "b")], ["K", keysOf("a", "b", "c")]], ["j", "s"], m);
    // 2 + 2 for the join, 3 + 3 for the summary.
    assert.equal(m.operandRows, 10);
    assert.deepEqual(operation(x, 0).operation!.links(), { kind: "join", groups: [0, 0], pairs: [[0, 0], [0, 1], [1, 0], [1, 1]] });
    assert.equal(enc(operation(x, 1).value), enc(sRows(["a", 1], ["b", 1], ["c", 1])));
    assert.equal(runInstanceOperand(x, 0, 0, 0), runInstanceOperand(x, 0, 0, 1));
  });

  // A child that runs all three forms: ex = expand(L, row.v); j = join(ex, L) on k; s = summarize(K, ex) on k.
  const CHILD = prog({
    params: [["L", "relation", set(L_ROW)], ["K", "relation", set(KEY_TEXT)]],
    ins: [
      ["ex", EXPAND(opd("L"), field(row, "v"))],
      ["j", JOIN(opd("ex", "rows"), opd("L"), field(field(row, "left"), "k"), field(row, "k"))],
      ["s", SUMMARIZE(opd("K"), opd("ex", "rows"), field(field(row, "left"), "k"), [count("n")])],
    ],
    outs: [
      ["ex", set(EX_ROW), opd("ex", "rows")],
      ["j", set(record(["left", EX_ROW], ["right", L_ROW])), opd("j", "rows")],
      ["s", set(S_ROW), opd("s", "rows")],
      ["keys", set(KEY_TEXT), opd("K")],
    ],
  });
  const CHILD_IFACE: S = [
    [["L", "relation", H(set(L_ROW))], ["K", "relation", H(set(KEY_TEXT))]], [],
    [["ex", H(set(EX_ROW))], ["j", H(set(record(["left", EX_ROW], ["right", L_ROW])))], ["s", H(set(S_ROW))], ["keys", H(set(KEY_TEXT))]],
  ];
  const callChild = (l: string, k: string): S => ["call", "f", [["L", "relation", [l]], ["K", "relation", [k]]], [], ["ex", "j", "s", "keys"]];
  const PARENT = prog({
    params: [["L1", "relation", set(L_ROW)], ["K1", "relation", set(KEY_TEXT)], ["L2", "relation", set(L_ROW)], ["K2", "relation", set(KEY_TEXT)]],
    imports: [["f", { h: bs(sha(CHILD)) }, CHILD_IFACE]],
    ins: [
      ["c1", callChild("L1", "K1")],
      ["c2", callChild("L2", "K2")],
      ["both", JOIN(opd("c1", "ex"), opd("c1", "keys"), field(field(row, "left"), "k"), field(row, "key"))],
      ["again", SUMMARIZE(opd("c1", "keys"), opd("c1", "ex"), field(field(row, "left"), "k"), [count("n")])],
    ],
    outs: [
      ["s1", set(S_ROW), opd("c1", "s")],
      ["s2", set(S_ROW), opd("c2", "s")],
      ["both", set(record(["left", EX_ROW], ["right", KEY_TEXT])), opd("both", "rows")],
      ["again", set(S_ROW), opd("again", "rows")],
    ],
  });
  const L1 = lRows(["a", [1, 1]], ["b", []]);
  const L2 = lRows(["c", [5]]);
  const parentArgs = (): [string, Value][] => [["L1", L1], ["K1", keysOf("a", "c")], ["L2", L2], ["K2", keysOf("c")]];

  test("a child runs all three forms twice under different bindings; never an earlier call's result", () => {
    const g = graphOf(PARENT, [CHILD]);
    const x = ran(runProgram(g, parentArgs(), ["s1", "s2", "both", "again"], null, []));
    assert.equal(runInstances(x), 3);
    const [c1, c2] = [runChild(x, 0, 0), runChild(x, 0, 1)];
    assert.deepEqual([c1, c2], [1, 2]);
    // Call 1: [1,1] at positions 0 and 1 of a; b opens nothing. Call 2: [5] at c.
    assert.equal(enc(operation(x, 0, c1).value), enc(exRows([["a", [1, 1]], 0, 1], [["a", [1, 1]], 1, 1])));
    assert.equal(enc(operation(x, 0, c2).value), enc(exRows([["c", [5]], 0, 5])));
    assert.deepEqual(operation(x, 0, c1).operation!.links(), { kind: "expand", opens: "list", ranges: [[0, 2], [2, 2]], sources: [[0, 0], [0, 1]] });
    assert.deepEqual(operation(x, 1, c1).operation!.links(), { kind: "join", groups: [0, 0], pairs: [[0, 0], [1, 0]] });
    assert.deepEqual(operation(x, 1, c2).operation!.links(), { kind: "join", groups: [0], pairs: [[0, 0]] });
    assert.deepEqual(operation(x, 2, c1).summary!.links(), { kind: "summarize", reducers: ["n"], requests: [0, 1], groups: [[0, 1], []] });
    assert.deepEqual(operation(x, 2, c2).summary!.links(), { kind: "summarize", reducers: ["n"], requests: [0], groups: [[0]] });
    assert.deepEqual(runResults(x).map((r) => [r.label, enc(r.value)]), [
      ["s1", enc(sRows(["a", 2], ["c", 0]))],
      ["s2", enc(sRows(["c", 1]))],
      ["both", enc(make(set(record(["left", EX_ROW], ["right", KEY_TEXT])), [0, 1].map((pos) => [
        ["left", [["left", [["k", T("a")], ["v", [N(1), N(1)]]]], ["position", N(pos)], ["value", N(1)]]], ["right", [["key", T("a")]]]])))],
      ["again", enc(sRows(["a", 2], ["c", 0]))],
    ]);
    const call = runCall(x, 0, 1);
    assert.ok(call.executed);
    assert.equal(enc(call.ports[2]!.value), enc(sRows(["c", 1])));
  });
  test("two ports of one call as both operands of a join and a summary: never collapsed", () => {
    const g = graphOf(PARENT, [CHILD]);
    const x = ran(runProgram(g, parentArgs(), ["both", "again"], null, []));
    const pl = runInstruction(x, 2);
    assert.ok(pl.executed);
    const p0 = programInstruction(plan(PARENT), 2).operands;
    assert.deepEqual(p0, [{ kind: "instruction", instruction: 0, label: "ex" }, { kind: "instruction", instruction: 0, label: "keys" }]);
    assert.deepEqual(programInstruction(plan(PARENT), 3).operands, [
      { kind: "instruction", instruction: 0, label: "keys" }, { kind: "instruction", instruction: 0, label: "ex" },
    ]);
    assert.equal(enc(runOperand(x, 3, 0)), enc(keysOf("a", "c")));
    assert.equal(enc(runOperand(x, 3, 1)), enc(exRows([["a", [1, 1]], 0, 1], [["a", [1, 1]], 1, 1])));
    assert.deepEqual(operation(x, 3).summary!.links(), { kind: "summarize", reducers: ["n"], requests: [0, 1], groups: [[0, 1], []] });
    // Only c1 runs: c2 is not demanded by both or again.
    assert.deepEqual(runCall(x, 0, 1), { executed: false });
  });
  test("check E on A's row, not K's: E reads a field that only A's row has", () => {
    assert.equal(check(prog({
      params: [["A", "relation", set(K_ROW)], ["K", "relation", set(KEY_TEXT)]],
      ins: [["s", SUMMARIZE(opd("K"), opd("A"), field(row, "k"), [count("n")])]],
      outs: [["s", set(S_ROW), opd("s", "rows")]],
    })), "ok");
  });
  test("a value parameter read only in F belongs to the join's parameters", () => {
    const p = plan(prog({
      params: [["A", "relation", set(K_ROW)], ["p", "value", text], ["K", "relation", set(K_ROW)]],
      ins: [["j", JOIN(opd("A"), opd("K"), field(row, "k"), param("p"))]],
      outs: [["j", set(PAIR_K), opd("j", "rows")]],
    }));
    assert.deepEqual(programInstruction(p, 0).parameters, [1]);
    const q = plan(prog({
      params: [["A", "relation", set(K_ROW)], ["p", "value", text], ["K", "relation", set(KEY_TEXT)]],
      ins: [["s", SUMMARIZE(opd("K"), opd("A"), ["if", ["eq", field(row, "k"), param("p")], param("p"), field(row, "k")], [count("n")])]],
      outs: [["s", set(S_ROW), opd("s", "rows")]],
    }));
    assert.deepEqual(programInstruction(q, 0).parameters, [1]);
    assert.deepEqual(programInstruction(q, 0).expressions.map((x) => x.path), [[3]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Static faults and local stops

const FAULT_PARAMS: Spec["params"] = [
  ["A", "relation", set(L_ROW)], ["K", "relation", set(KEY_TEXT)], ["p", "value", text], ["Kt", "relation", set(tuple(text))],
];
/** One instruction at position 0, an unused label, and a later instruction named "later". */
const withIns = (op: S, out: readonly [string, ValueType, S] = ["kept", set(L_ROW), opd("A")]) => prog({
  params: FAULT_PARAMS,
  ins: [["x", op], ["later", WHERE(opd("A"), TRUE)]],
  outs: [out],
});
const AT0 = `invalid-program ${at(["instructions", 0])}`;
const SUM = (reducers: unknown): S => SUMMARIZE(opd("K"), opd("A"), field(row, "k"), reducers as S[]);

describe("static faults at the declaration, even under an unused label", () => {
  const faults: [string, S][] = [
    ["expand arity", ["expand", opd("A")]],
    ["expand of Text", EXPAND(opd("A"), field(row, "k"))],
    ["expand on a wrong current row", EXPAND(opd("A"), field(row, "key"))],
    ["join arity four", ["join", opd("A"), opd("K"), field(row, "k")]],
    ["join arity six", ["join", opd("A"), opd("K"), field(row, "k"), field(row, "key"), "present"]],
    ["join keys of different types", JOIN(opd("A"), opd("K"), field(row, "k"), field(row, "v"))],
    ["join F on the left row", JOIN(opd("A"), opd("K"), field(row, "k"), field(row, "k"))],
    ["join on a value parameter", JOIN(opd("A"), opd("p"), field(row, "k"), param("p"))],
    ["join forward reference", JOIN(opd("A"), opd("later", "rows"), field(row, "k"), field(row, "k"))],
    ["join unknown label", JOIN(opd("A"), opd("x", "survivors"), field(row, "k"), field(row, "k"))],
    ["summarize arity", ["summarize", opd("K"), opd("A"), field(row, "k")]],
    ["K not {key T}", SUMMARIZE(opd("A"), opd("A"), field(row, "k"), [count("n")])],
    ["K a tuple", SUMMARIZE(opd("Kt"), opd("A"), field(row, "k"), [count("n")])],
    ["E of another type", SUMMARIZE(opd("K"), opd("A"), field(row, "v"), [count("n")])],
    ["E on K's row", SUMMARIZE(opd("K"), opd("A"), field(row, "key"), [count("n")])],
    ["reducers not an array", SUM("count")],
    ["an entry not an array", SUM(["n"])],
    ["an entry of one item", SUM([["n"]])],
    ["a name not Text", SUM([[7, ["count"]]])],
    ["a reducer not an array", SUM([["n", "count"]])],
    ["an empty reducer", SUM([["n", []]])],
    ["count with an operand", SUM([["n", ["count", row]]])],
    ["an unknown tag", SUM([["n", ["median"]]])],
    ["a repeated name", SUM([count("n"), count("n")])],
    ["the name key", SUM([count("key")])],
    ["a binder named like a later instruction", SUMMARIZE(opd("K"), opd("A"),
      ["case", ["some", field(row, "k")], field(row, "k"), "later", ["local", "later"]], [count("n")])],
  ];
  for (const [name, op] of faults) {
    test(`${name}: invalid-program at instructions[0]`, () => assert.equal(check(withIns(op)), AT0));
  }
  test("skip no bad unmarked reducer: an unknown tag faults even when no output reads the summary", () => {
    assert.equal(check(withIns(SUM([["n", ["bogus"]]]))), AT0);
  });
  test("a binder that avoids every name checks", () => {
    assert.equal(check(withIns(SUMMARIZE(opd("K"), opd("A"), ["case", ["some", field(row, "k")], field(row, "k"), "t", ["local", "t"]], [count("n")]))), "ok");
    assert.equal(check(withIns(SUMMARIZE(opd("K"), opd("A"), ["case", ["some", field(row, "k")], lit(text, tx("")), "t", ["local", "t"]], [count("n")]))), "ok");
  });
  test("wrong result types at the output", () => {
    const j = JOIN(opd("A"), opd("A"), field(row, "k"), field(row, "k"));
    assert.equal(check(withIns(j, ["o", set(L_ROW), opd("x", "rows")])), `invalid-program ${at(["outputs", 0])}`);
    assert.equal(check(withIns(SUM([count("n")]), ["o", set(record(["key", text], ["m", num])), opd("x", "rows")])), `invalid-program ${at(["outputs", 0])}`);
    assert.equal(check(withIns(SUM([count("n")]), ["o", set(S_ROW), opd("x", "rows")])), "ok");
    assert.equal(check(withIns(EXPAND(opd("A"), field(row, "v")), ["o", set(EX_ROW), opd("x", "rows")])), "ok");
  });
  test("an empty reducer name and zero reducers check: fields \"\", key and n; or key alone", () => {
    const p = plan(withIns(SUM([count(""), count("n")]), ["o", set(record(["", num], ["key", text], ["n", num])), opd("x", "rows")]));
    assert.deepEqual(programInstruction(p, 0).reducers, ["", "n"]);
    assert.equal(check(withIns(SUM([]), ["o", set(KEY_TEXT), opd("x", "rows")])), "ok");
  });
  test("superseded stops, kept as controls: sum and mean check their operands and names in a program (3.51)", () => {
    // collect runs in a program from slice 3.47 (docs/alg2/3-47-two-tools.md), list and first from 3.50
    // (docs/alg2/3-50-ordered-choices.md), sum and mean from 3.51 (docs/alg2/3-51-program-means.md). The
    // former local stops are now faults at the instruction, in declaration order.
    const ONE = lit(num, "820101");
    for (const tag of ["sum", "mean"]) {
      // A Text term is not a Number.
      assert.equal(check(withIns(SUM([["n", [tag, field(row, "k")]]]))), AT0, tag);
      // A wrong arity, and a name that repeats an earlier one.
      assert.equal(check(withIns(SUM([["n", [tag]]]))), AT0, tag);
      assert.equal(check(withIns(SUM([count("n"), ["n", [tag, ONE]]]))), AT0, tag);
      // A bad entry before it is a fault, as before.
      assert.equal(check(withIns(SUM([["n", ["count", row]], ["m", [tag, ONE]]]))), AT0, tag);
      // A Number term checks.
      assert.equal(check(withIns(SUM([count("n"), ["m", [tag, ONE]]]))), "ok", tag);
    }
  });
  test("the earliest fault decides; a Bytes selection in V is checked (3.58); a pending instruction after a fault never stops", () => {
    // From slice 3.51 a sum runs in a program. Superseded by slice 3.56
    // (docs/alg2/3-56-reference-prefixes.md, item 4): prefix checks now. Superseded by slice 3.57
    // (docs/alg2/3-57-occurrences.md, item 3): occurrence of two Texts is a type fault. Superseded by
    // slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes selection that kept the stop checks, so
    // its Text in a sum is the fault wherever it is; a pending union keeps the stop order. Superseded
    // by slice 3.59 (docs/alg2/3-59-union.md): union checks, so a pending walk kept the stop order;
    // by slice 3.61 (docs/alg2/3-61-reach.md) walk checks, so a pending probe kept it; by slice 3.64
    // (docs/alg2/3-64-ready.md) probe checks, so no pending instruction remains.
    const occurred = prog({
      params: FAULT_PARAMS,
      ins: [["y", SUM([["n", ["sum", ["occurrence", field(row, "k"), field(row, "k")]]]])]],
      outs: [["kept", set(L_ROW), opd("A")]],
    });
    assert.equal(check(occurred), AT0);
    const media = SUM([["n", ["sum", ["field", lit({ kind: "bytes" }, ar(tx("text/plain"), bs(""))), "media"]]]]);
    const union = ["probe", opd("A"), opd("A")];
    const p = prog({
      params: FAULT_PARAMS,
      ins: [["x", EXPAND(opd("A"), field(row, "k"))], ["y", media]],
      outs: [["kept", set(L_ROW), opd("A")]],
    });
    assert.equal(check(p), AT0);
    const q = prog({
      params: FAULT_PARAMS,
      ins: [["y", media], ["x", EXPAND(opd("A"), field(row, "k"))]],
      outs: [["kept", set(L_ROW), opd("A")]],
    });
    assert.equal(check(q), AT0, "the sum of the selected Text is the first fault");
    const afterFault = prog({ params: FAULT_PARAMS, ins: [["x", EXPAND(opd("A"), field(row, "k"))], ["u", union]], outs: [["kept", set(L_ROW), opd("A")]] });
    assert.equal(check(afterFault), AT0);
    // Slice 3.64 (docs/alg2/3-64-ready.md) checks probe: the former pending probe first is a fault at its position.
    const beforeFault = prog({ params: FAULT_PARAMS, ins: [["u", union], ["x", EXPAND(opd("A"), field(row, "k"))]], outs: [["kept", set(L_ROW), opd("A")]] });
    assert.equal(check(beforeFault), AT0);
    // The former union stop checks: the later fault decides after it.
    const unionFirst = prog({ params: FAULT_PARAMS, ins: [["u", ["union", opd("A"), opd("A")]], ["x", EXPAND(opd("A"), field(row, "k"))]], outs: [["kept", set(L_ROW), opd("A")]] });
    assert.equal(check(unionFirst), 'invalid-program [["instructions",1]]');
    // The superseded stop, kept as a control: the sum of a Text field is now the first fault itself.
    const r = prog({
      params: FAULT_PARAMS,
      ins: [["y", SUM([["n", ["sum", field(row, "k")]]])], ["x", EXPAND(opd("A"), field(row, "k"))]],
      outs: [["kept", set(L_ROW), opd("A")]],
    });
    assert.equal(check(r), AT0);
  });

  test("a fault in a nested import carries the import prefix", () => {
    const child = withIns(SUM([["n", ["median"]]]));
    const parent = prog({
      params: [["A", "relation", set(L_ROW)]],
      imports: [["c", { h: bs(sha(child)) }, [FAULT_PARAMS.map(([n, k, t]) => [n, k, H(t)]), [], [["kept", H(set(L_ROW))]]]]],
      ins: [],
      outs: [["o", set(L_ROW), opd("A")]],
    });
    const items = new Map([[sha(parent), [unhex(parent)]], [sha(child), [unhex(child)]]]);
    const r = resolveProgram(unhex(sha(parent)), (pin) => items.get(hex(pin)) ?? []);
    assert.equal(refusal(r), `invalid-program ${at(["imports", 0], ["instructions", 0])}`);
    assert.equal(check(parent), "ok");
  });
  test("the original One and Two now check through correct at 24 (slice 3.46 replaced the local stop)", () => {
    for (const name of ["one.cbor", "two.cbor"] as const) {
      const meter = new ProgramWork();
      const root = cb(["rhizomatic.program", 2, "preview.1", section(name, 3).map((h) => ({ h })), section(name, 4).map((h) => ({ h })),
        section(name, 5).map((h) => ({ h })), section(name, 6).map((h) => ({ h })), section(name, 7).map((h) => ({ h }))]);
      assert.equal(checkProgram(unhex(root), meter).ok, true);
      // Every declaration: 3 parameters, 4 slots, 1 import, 32 instructions and 2 outputs.
      assert.equal(meter.declarations, 3 + 4 + 1 + 32 + 2);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection and misuse

const THREE = prog({
  params: [["L", "relation", set(L_ROW)], ["K", "relation", set(KEY_TEXT)], ["q", "relation", I_T]],
  slots: ["s"],
  ins: [
    ["ex", EXPAND(opd("L"), field(row, "v"))],
    ["j", JOIN(opd("ex", "rows"), opd("L"), field(field(row, "left"), "k"), field(row, "k"))],
    ["c", SUMMARIZE(opd("K"), opd("ex", "rows"), field(field(row, "left"), "k"), [count("n")])],
    ["h", ["read", "s", "body", opd("q")]],
    ["unused", JOIN(opd("L"), opd("L"), TRUE, TRUE)],
  ],
  outs: [
    ["c", set(S_ROW), opd("c", "rows")],
    ["j", set(record(["left", EX_ROW], ["right", L_ROW])), opd("j", "rows")],
    ["pairs", set(record(["left", L_ROW], ["right", L_ROW])), opd("unused", "rows")],
  ],
});

describe("inspection: sealed handles, fresh copies, positions, skipped producers and armed routes", () => {
  test("every entered instruction exposes its operands, value parameters, result and evidence; routes armed throughout", () => {
    // An empty q: the read takes zero keys and asks nothing, so the route is armed from the start.
    const log: Call[] = [];
    const x = ran(runProgram(plan(THREE), [["L", lRows(["a", [1, 1]], ["b", []])], ["K", keysOf("a", "c")], ["q", make(I_T, [])]], ["c", "j"], null,
      [column("S", { source: "53", revision: "01", boundary: "01" }, store(), log, true)]));
    const p = plan(THREE);
    assert.deepEqual(programInstruction(p, 2).operands, [
      { kind: "parameter", parameter: 1 }, { kind: "instruction", instruction: 0, label: "rows" },
    ]);
    const ex = operation(x, 0).operation!;
    const j = operation(x, 1).operation!;
    const c = operation(x, 2).summary!;
    // An expansion row and its input and element; a join row and both positions; a summary row, its K position and group.
    assert.deepEqual([ex.expansionSource(1), enc(ex.inputRow(0)), enc(ex.selection(0))], [[0, 1], enc(make(L_ROW, [["k", T("a")], ["v", [N(1), N(1)]]])), enc(make(list(num), [N(1), N(1)]))]);
    assert.deepEqual([j.pairSources(1), enc(j.rightRow(0))], [[1, 0], enc(make(L_ROW, [["k", T("a")], ["v", [N(1), N(1)]]]))]);
    assert.deepEqual([c.request(1), c.group(0), c.group(1), enc(c.key(1))], [1, [0, 1], [], enc(make(text, T("c")))]);
    // The summary's own operands are the very values its producers returned.
    assert.equal(c.input, operation(x, 0).value);
    assert.equal(c.domain, runInstanceOperand(x, 0, 2, 0));
    // The unselected join was skipped; its operand cannot be read.
    assert.deepEqual(runInstruction(x, 4), { executed: false });
    assert.throws(() => runOperand(x, 4, 0), RangeError);
    // Bad positions and misuse.
    assert.throws(() => runInstruction(x, 5), RangeError);
    assert.throws(() => c.group(2), RangeError);
    assert.throws(() => c.request(-1), RangeError);
    assert.throws(() => j.pairSources(9), RangeError);
    assert.throws(() => ex.expansionSource(2), RangeError);
    assert.throws(() => c.producers(0, 0, 0), TypeError);
    assert.throws(() => ex.pairSources(0), TypeError);
    assert.throws(() => runInstruction({} as ProgramRun, 0), TypeError);
    assert.throws(() => programInstruction({} as ProgramPlan, 0), TypeError);
    assert.deepEqual(log, []);
  });
  test("fresh inspection copies and owned bytes: changing returned arrays or the input bytes changes nothing", () => {
    const bytes = unhex(countsProgram(["total"]));
    const p = plan(hex(bytes));
    const first = programInstruction(p, 0);
    first.reducers!.push("x");
    (first.operands as unknown[]).pop();
    bytes.fill(0);
    assert.deepEqual(programInstruction(p, 0).reducers, ["total"]);
    assert.equal(programInstruction(p, 0).operands.length, 2);
    const x = run(p, [["A", ITEMS()], ["K", keysOf("x")]], ["c"]);
    const s = operation(x, 0).summary!;
    s.links().groups[0]!.push(99);
    s.group(0).push(99);
    s.reducers().push("y");
    assert.deepEqual([s.group(0), s.reducers()], [[0, 2, 3], ["total"]]);
  });
  test("host errors propagate unchanged and leave no run", () => {
    const boom = new Error("host");
    const args: unknown[] = [["A", ITEMS()]];
    Object.defineProperty(args, 1, { get() { throw boom; }, enumerable: true });
    assert.throws(() => runProgram(plan(countsProgram(["total"])), args as [string, Value][], ["c"], null, []), (e) => e === boom);
  });
  test("successive runs on one meter keep separate allowances", () => {
    const meter = new ProgramWork();
    const limits = lowerTo({ resultNodes: 27, occurrences: 4 });
    const x = prog({
      params: [["X", "relation", set(K_ROW)]],
      ins: [["j", JOIN(opd("X"), opd("X"), TRUE, TRUE)]],
      outs: [["j", set(PAIR_K), opd("j", "rows")]],
    });
    const p = plan(x);
    for (let i = 0; i < 2; i += 1) ran(runProgramWith(p, [["X", KS("a", "b")]], ["j"], null, [], meter, limits));
    assert.deepEqual([meter.resultNodes, meter.expressions.executed], [54, 8]);
  });
});

// ---------------------------------------------------------------------------------------------
// The shared bound on new result nodes (docs/alg2/3-44-threshold.md, "Work and storage")

/** join(X, X, true, true) over {a, b}: type Set, record, left {k Text} and right {k Text} = 6 nodes;
 * payload: the Set node and four pairs of 1 + 2 + 2 = 21. In all 27. */
const PRODUCT = prog({
  params: [["X", "relation", set(K_ROW)], ["K", "relation", set(KEY_TEXT)], ["L", "relation", set(L_ROW)]],
  ins: [
    ["s", SUMMARIZE(opd("K"), opd("X"), field(row, "k"), [count("n")])],
    ["j", JOIN(opd("X"), opd("X"), TRUE, TRUE)],
    ["ex", EXPAND(opd("L"), field(row, "v"))],
  ],
  outs: [["j", set(PAIR_K), opd("j", "rows")], ["s", set(S_ROW), opd("s", "rows")], ["ex", set(EX_ROW), opd("ex", "rows")]],
});
const productArgs = (): [string, Value][] => [["X", KS("a", "b")], ["K", keysOf("a", "b")], ["L", lRows(["a", [1, 1]])]];
const limitedRun = (labels: string[], resultNodes: number, meter = new ProgramWork()) =>
  runProgramWith(plan(PRODUCT), productArgs(), labels, null, [], meter, lowerTo({ resultNodes }));

describe("result nodes of expand, join and summarize: one allowance per run", () => {
  test("each form alone fits at its size and stops one short before emitting: join 27, expand 25, summary 11", () => {
    // expand of (a,[1,1]): type 1 + 1 + 4 + 1 + 1 = 8; payload 1 + 2 × (1 + 5 + 1) + (3 − 1) = 17; 25.
    // summarize: type Set, record, Text, Number = 4; K's payload 1 + 2 × 2 and one count per request = 7; 11.
    for (const [label, size, counter] of [["j", 27, "pairs"], ["ex", 25, "expansions"], ["s", 11, "summaries"]] as const) {
      const fit = new ProgramWork();
      ran(limitedRun([label], size, fit));
      assert.equal(fit.resultNodes, size, label);
      const short = new ProgramWork();
      assert.throws(() => limitedRun([label], size - 1, short), ExecutionLimit, label);
      assert.equal(short.resultNodes, 0, label);
      assert.equal(short.expressions.toJSON()[counter], 0, `${label}: no ${counter} formed`);
    }
  });
  test("check the join size before making pairs: a stopped join forms no pair", () => {
    const m = new ProgramWork();
    assert.throws(() => limitedRun(["j"], 26, m), ExecutionLimit);
    assert.equal(m.expressions.pairs, 0);
  });
  test("forget no summary charge: a summary of 11 then a join of 27 stops at 37 and fits at 38; the meter keeps 11", () => {
    const m = new ProgramWork();
    assert.throws(() => limitedRun(["j", "s"], 37, m), ExecutionLimit);
    assert.equal(m.resultNodes, 11);
    // The join alone fits under the same limit.
    ran(limitedRun(["j"], 37));
    const both = new ProgramWork();
    ran(limitedRun(["j", "s"], 38, both));
    assert.equal(both.resultNodes, 38);
  });
  test("an empty result charges its type and Set node: the join of nothing costs 7, stops at 6", () => {
    const p = plan(PRODUCT);
    const empty: [string, Value][] = [["X", KS()], ["K", keysOf()], ["L", lRows()]];
    const m = new ProgramWork();
    ran(runProgramWith(p, empty, ["j"], null, [], m, lowerTo({ resultNodes: 7 })));
    assert.equal(m.resultNodes, 7);
    assert.throws(() => runProgramWith(p, empty, ["j"], null, [], new ProgramWork(), lowerTo({ resultNodes: 6 })), ExecutionLimit);
  });
  test("no reset at a call: two calls of a 27-node join fit at 54 and stop at 53 in the second call", () => {
    const child = prog({
      params: [["X", "relation", set(K_ROW)]],
      ins: [["j", JOIN(opd("X"), opd("X"), TRUE, TRUE)]],
      outs: [["j", set(PAIR_K), opd("j", "rows")]],
    });
    const callJ = (): S => ["call", "f", [["X", "relation", ["X"]]], [], ["j"]];
    const parent = prog({
      params: [["X", "relation", set(K_ROW)]],
      imports: [["f", { h: bs(sha(child)) }, [[["X", "relation", H(set(K_ROW))]], [], [["j", H(set(PAIR_K))]]]]],
      ins: [["c1", callJ()], ["c2", callJ()]],
      outs: [["one", set(PAIR_K), opd("c1", "j")], ["two", set(PAIR_K), opd("c2", "j")]],
    });
    const g = graphOf(parent, [child]);
    const fit = new ProgramWork();
    ran(runProgramWith(g, [["X", KS("a", "b")]], ["one", "two"], null, [], fit, lowerTo({ resultNodes: 54 })));
    assert.equal(fit.resultNodes, 54);
    const short = new ProgramWork();
    assert.throws(() => runProgramWith(g, [["X", KS("a", "b")]], ["one", "two"], null, [], short, lowerTo({ resultNodes: 53 })), ExecutionLimit);
    assert.deepEqual([short.resultNodes, short.executedInstances], [27, 1]);
  });
  test("a stop precedes a later independent read: its route is never called", () => {
    const p = plan(prog({
      params: [["X", "relation", set(K_ROW)], ["q", "relation", I_T]],
      slots: ["s"],
      ins: [["j", JOIN(opd("X"), opd("X"), TRUE, TRUE)], ["h", ["read", "s", "body", opd("q")]]],
      outs: [["j", set(PAIR_K), opd("j", "rows")], ["h", set(record(["key", record(["ref", ref])], ["value", record(["author", { kind: "key" }],
        ["authored", option({ kind: "time" })], ["generation", num], ["lower", option({ kind: "time" })], ["profile", text], ["ref", ref],
        ["upper", option({ kind: "time" })])])), opd("h", "rows")]],
    }));
    const log: Call[] = [];
    assert.throws(() => runProgramWith(p, [["X", KS("a", "b")], ["q", refs(MA)]], ["j", "h"], null,
      [column("S", { source: "53", revision: "01", boundary: "01" }, store(), log, true)], new ProgramWork(), lowerTo({ resultNodes: 26 })), ExecutionLimit);
    assert.deepEqual(log, []);
  });
  test("a large shared inferred type with small inputs: doubling self joins check to eleven levels and stop at twelve", () => {
    // R0 has 15 Text fields: 16 nodes. Rk = {left Rk−1, right Rk−1} has 17 · 2^k − 1 nodes, so Set(Rk) has 17 · 2^k
    // and Set(R12) exceeds 65,536 with its payload node. One input row of 16 payload nodes gives 17 · 2^k − 1 at level k.
    const R0 = record(...Array.from({ length: 15 }, (_, i): [string, ValueType] => [`f${String(i).padStart(2, "0")}`, text]));
    const chain = (n: number) => {
      const ins: [string, S][] = [];
      let prev: S = opd("X");
      for (let k = 1; k <= n; k += 1) {
        ins.push([`j${k}`, JOIN(prev, prev, TRUE, TRUE)]);
        prev = opd(`j${k}`, "rows");
      }
      // A small projection at the end, so no output writes the inferred type out.
      ins.push(["o", PROJECT(prev, rec(["n", lit(num, number(1))]))]);
      return prog({ params: [["X", "relation", set(R0)]], ins, outs: [["o", set(record(["n", num])), opd("o", "rows")]] });
    };
    const one = make(set(R0), [Array.from({ length: 15 }, (_, i) => [`f${String(i).padStart(2, "0")}`, T("")])]);
    // The program octets stay small: the inferred types are never written out.
    assert.ok(unhex(chain(11)).length < 1_024);
    const m = new ProgramWork();
    run(plan(chain(10)), [["X", one]], ["o"], m);
    // Join k charges 17 · 2^k type nodes and 17 · 2^k payload nodes: Σ 34 · 2^k for k = 1..10 = 34 · 2,046.
    assert.equal(m.resultNodes, 34 * 2_046);
    // Eleven levels check; one row then needs 2 × 34,816 nodes at the last join, past its own 65,536.
    const eleven = plan(chain(11));
    const short = new ProgramWork();
    assert.throws(() => run(eleven, [["X", one]], ["o"], short), ExecutionLimit);
    assert.equal(short.resultNodes, 34 * 2_046);
    assert.throws(() => checkProgram(unhex(chain(12))), ExecutionLimit);
  });
});

describe("support contributors", () => {
  test("keep every support contributor: two support rows project to one verdict with contributors [0,1]", () => {
    const W = record(["verdict", bool], ["witness", ref]);
    const p = plan(prog({
      params: [["W", "relation", set(W)]],
      ins: [["v", PROJECT(opd("W"), rec(["verdict", field(row, "verdict")]))]],
      outs: [["v", set(record(["verdict", bool])), opd("v", "rows")]],
    }));
    const x = run(p, [["W", make(set(W), [[["verdict", B(true)], ["witness", Rf(MB)]], [["verdict", B(true)], ["witness", Rf(MA)]]])]], ["v"]);
    assert.deepEqual(operation(x, 0).operation!.links(), { kind: "project", contributors: [[0, 1]] });
  });
});
