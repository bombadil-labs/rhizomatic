// Slice 3.59 (docs/alg2/3-59-union.md), evidence 3: forms. Every edit of replay §42 standalone and
// resolved, idle copies at spare included; Pool imported with a malformed union at spare; Cite with
// two selecting claims and with the argument flow at two denied; both designations and the self
// union's demand; an unused earlier value parameter on calculation; a local stop for a pending
// instruction. Then supplied rows: relations §2's final self union, its program form followed through
// project to both values positions, typed order against encoded order, negative and fractional
// Numbers, tuples, proper prefixes, empty records, a field called rows, identical inputs built apart,
// one checked input reused, reversed and repeated delivery, API misuse, bad bindings, single reads
// per appearance, fresh copies and changed modules loaded first in fresh processes. Every expected
// row and role is derived by hand next to its assertion.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { Unimplemented } from "../src/restricted.ts";
import { calculationArgument, calculationInstruction } from "../src/calculation.ts";
import { checkProgram, ProgramWork, resolveProgram, runInstruction } from "../src/program.ts";
import {
  CheckedOperation, checkOperation, checkValues, encodeValuePair, ExpressionWork, inspectItems, inspectKey, inspectPredicate, makeValue, operationType,
  runOperation, runValues, type Binding, type OperationRun, type ParameterDeclaration, type Value, type ValuesRun, type ValueType,
} from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { selectionOf } from "./root-fixture.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { itemsOf } from "./addresses-fixture.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";
import { iface, imp, port, table } from "./calls-fixture.ts";
import { ar, clean, hex, sha, tx, unhex } from "./hand.ts";
import { ALPHA_T, CLIPS_T, SITES_T } from "./alphabet-fixture.ts";
import { argsOf, clipsAt, clipsHex, pool, POOL, POOL_PARAMS, poolInputs, poolRun, union } from "./pool-fixture.ts";
import { cite, citeRun, callOf, CITE, POINTED } from "./cite-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Helpers for supplied rows

type Ty = ValueType;
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const bool: Ty = { kind: "bool" };
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const tuple = (...items: Ty[]): Ty => ({ kind: "tuple", items });
const N = (numerator: bigint | number, denominator: bigint | number = 1n): Target => ({ kind: "number", numerator: BigInt(numerator), denominator: BigInt(denominator) });
const T = (value: string): Target => ({ kind: "text", value });
const B = (value: boolean): Target => ({ kind: "bool", value });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
const enc = (v: Value) => hex(encodeValuePair(v).bytes);
const U = ["union", ["A"], ["B"]];
function checked(item: unknown, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedOperation {
  const r = checkOperation(item, params, m);
  assert.ok(r.ok, "expected the union to check");
  return r.operation;
}
function ran(op: CheckedOperation, bindings: readonly Binding[], m?: ExpressionWork): OperationRun {
  const r = runOperation(op, bindings, m);
  assert.ok(r.ok, "expected the run to succeed");
  return r.run;
}
/** Union A and B of one Set type: the run and each result row's roles as [ordinal, position]. */
function unite(type: Ty, a: Value, b: Value): { run: OperationRun; roles: [0 | 1, number][][] } {
  const r = ran(checked(U, [["A", "relation", type], ["B", "relation", type]]), [["A", a], ["B", b]]);
  return { run: r, roles: Array.from({ length: r.resultSize }, (_, j) => r.unionSources(j).map(([s, q]) => [s === "left" ? 0 : 1, q] as [0 | 1, number])) };
}

// ---------------------------------------------------------------------------------------------
// §42's edits

const at = (...ks: number[]) => `invalid-program ${JSON.stringify(ks.map((k) => ["instructions", k]))}`;
const standalone = (h: string) => refusal(checkProgram(unhex(h)));
const closure = (h: string, items: readonly string[] = []) => refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup));
const both = (h: string, items: readonly string[] = []) => {
  const s = standalone(h);
  assert.equal(closure(h, items), s, "the closure agrees with the standalone check");
  return s;
};
const SPARE_OUT = decl.ins("spare", union(opd("west"), opd("east")));
/** The same edit as the operation of clips, or as an unused spare appended to the original. */
const OPERAND_EDITS: readonly (readonly [string, string])[] = [
  ["omit the second operand", ar(tx("union"), opd("west"))],
  ["append a third", ar(tx("union"), opd("west"), opd("east"), opd("east"))],
  ["write Union", ar(tx("Union"), opd("west"), opd("east"))],
  ["the Text east", ar(tx("union"), opd("west"), tx("east"))],
  ["[]", ar(tx("union"), opd("west"), ar())],
  ["[east, rows]", ar(tx("union"), opd("west"), opd("east", "rows"))],
  ["[unknown]", ar(tx("union"), opd("west"), opd("unknown"))],
  ["[spare]", ar(tx("union"), opd("west"), opd("spare"))],
];
const CLIP_ROW = (fields: [string, string][]) => ar("0d", ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t)))));
/** Changed declarations of east (and, for spare, of a new parameter alone). */
const DECL_EDITS: readonly (readonly [string, string, string])[] = [
  ["a value parameter of the same Set type", "value", CLIPS_T],
  ["id of type Option(Text)", "relation", CLIP_ROW([["data", "03"], ["id", ar("0b", "02")]])],
  ["id renamed name", "relation", CLIP_ROW([["data", "03"], ["name", "02"]])],
  ["one extra field", "relation", CLIP_ROW([["data", "03"], ["extra", "00"], ["id", "02"]])],
  ["the positional record (Bytes, Text)", "relation", ar("0d", ar("0f", ar("03", "02")))],
];

describe("§42: edits to the union of Pool, standalone and resolved", () => {
  test("each operand edit: invalid-program at instructions[0]; as an unused spare after the original, at instructions[3]", () => {
    for (const [name, op] of OPERAND_EDITS) {
      assert.equal(both(pool({ clips: op })), at(0), name);
      assert.equal(both(pool({ after: [decl.ins("spare", op)] })), at(3), `spare: ${name}`);
    }
    // The unchanged spare checks.
    assert.equal(both(pool({ after: [SPARE_OUT] })), "ok");
    assert.equal(both(POOL), "ok");
  });

  test("union checks arity, then stops at the first value operand before resolving another", () => {
    // The private declarations would also reject a duplicate value name later.
    // Count the attempted operand resolutions so the first check is observable.
    const params = [...POOL_PARAMS, decl.param("odd", "value", CLIPS_T)];
    const odd = opd("odd");
    const west = opd("west");
    for (const [clips, count] of [
      [ar(tx("union"), odd, west, west), 0],
      [union(odd, west), 1],
      [union(west, odd), 2],
    ] as const) {
      const m = new ProgramWork();
      assert.equal(refusal(checkProgram(unhex(pool({ params, clips })), m)), at(0));
      assert.equal(m.operands, count);
    }
  });

  test("each changed declaration of east: invalid-program at instructions[0]; for spare, a new parameter alone fails at instructions[3]", () => {
    for (const [name, kind, type] of DECL_EDITS) {
      const params = [POOL_PARAMS[0]!, decl.param("east", kind, type)];
      assert.equal(both(pool({ params })), at(0), name);
      const spareParams = [...POOL_PARAMS, decl.param("odd", kind, type)];
      assert.equal(both(pool({ params: spareParams, after: [decl.ins("spare", union(opd("west"), opd("odd")))] })), at(3), `spare: ${name}`);
      // The same added parameter, unused, leaves the program valid.
      assert.equal(both(pool({ params: spareParams })), "ok", `unused: ${name}`);
    }
  });

  test("an idle union checks the whole clip row even when west fills both roles", () => {
    const cost = (after: string[]) => {
      const m = new ProgramWork();
      assert.ok(checkProgram(unhex(pool({ after })), m).ok);
      return m.expressions;
    };
    const base = cost([]);
    for (const right of ["west", "east"]) {
      const m = cost([decl.ins("spare", union(opd("west"), opd(right)))]);
      // Each distinct operand declares Set(record(data Bytes, id Text)) once.
      // Equality visits just the record, Bytes and Text, even for west against itself.
      assert.equal(m.declarationNodes - base.declarationNodes, right === "west" ? 4 : 8);
      assert.equal(m.values.typeChecks - base.values.typeChecks, 3, right);
    }
  });

  test("on empty inputs the edited program is refused before any run; the original runs on empty inputs", () => {
    assert.equal(standalone(pool({ clips: OPERAND_EDITS[0]![1] })), at(0));
    const p = poolRun({ west: 0, east: 0 });
    assert.ok(p.r.outcome.ok);
  });

  test("Pool imported with a malformed union at spare: invalid-program at imports[0], instructions[3]", () => {
    const child = pool({ after: [decl.ins("spare", ar(tx("union"), opd("west")))] });
    assert.equal(standalone(child), at(3));
    const parent = clean(program({
      params: POOL_PARAMS,
      imports: [imp("pool", sha(child), iface(POOL_PARAMS, [], [port("alphabet", ALPHA_T), port("sites", SITES_T)]))],
      outputs: [decl.out("o", CLIPS_T, opd("west"))],
    }));
    assert.equal(standalone(parent), "ok", "the standalone parent checks its declared interface only");
    assert.equal(closure(parent, [child]), 'invalid-program [["imports",0],["instructions",3]]');
    // The unedited child resolves under the same parent shape.
    const good = clean(program({
      params: POOL_PARAMS,
      imports: [imp("pool", sha(POOL), iface(POOL_PARAMS, [], [port("alphabet", ALPHA_T), port("sites", SITES_T)]))],
      outputs: [decl.out("o", CLIPS_T, opd("west"))],
    }));
    assert.equal(closure(good, [POOL]), "ok");
  });

  test("the former pending instruction is a fault now, after the union and as its operand's consumer", () => {
    // Superseded stop (docs/alg2/3-61-reach.md): walk checks, so the pending probe kept the stop.
    // Superseded again (docs/alg2/3-64-ready.md): probe checks, so this malformed probe is a fault at
    // its own declaration, and a probe in clips' place is a fault there.
    const after = checkProgram(unhex(pool({ after: [decl.ins("pending", ar(tx("probe"), opd("clips", "rows"), opd("clips", "rows")))] })));
    assert.ok(!after.ok && after.reason === "invalid-program");
    // Superseded stop (docs/alg2/3-60-unique.md): attach checks now. Its Set({left, right Option})
    // reaches opened, whose expression reads row.data, so the consumer refuses it; the pending walk
    // kept the local stop at the same place; since slice 3.61 a pending probe does.
    const attached = checkProgram(unhex(pool({ clips: ar(tx("attach"), opd("west"), opd("east"), X.row, X.row) })));
    assert.ok(!attached.ok && attached.reason === "invalid-program");
    assert.deepEqual(attached.site, [["instructions", 1]]);
    // The malformed probe in clips' place faults at its own position, before its consumer.
    const probed = checkProgram(unhex(pool({ clips: ar(tx("probe"), opd("west"), opd("east")) })));
    assert.ok(!probed.ok && probed.reason === "invalid-program");
    assert.deepEqual(probed.site, [["instructions", 0]]);
  });
});

describe("§42: designations and the demand of a self union", () => {
  const again = decl.ins("again", union(opd("west"), opd("east")));
  const outs = (extra: string) => [
    decl.out("alphabet", ALPHA_T, opd("used", "rows")), decl.out("sites", SITES_T, opd("opened", "rows")), decl.out(extra, CLIPS_T, opd(extra === "repeat" ? "again" : "clips", "rows")),
  ];
  test("designating only a repeated union's output beside alphabet is invalid-binding at the root; clips.rows through a new output succeeds", () => {
    const repeat = pool({ after: [again], outputs: outs("repeat") });
    const bad = poolRun({ program: repeat, candidates: ["repeat"] });
    assert.equal(refusal(bad.r.outcome), "invalid-binding []");
    assert.deepEqual(bad.log, []);
    const direct = pool({ outputs: outs("clips") });
    const good = poolRun({ program: direct, candidates: ["clips"] });
    assert.ok(good.r.outcome.ok, refusal(good.r.outcome));
    const run = good.r.outcome.run;
    const u = runInstruction(run, 0);
    assert.ok(u.executed && u.operation !== null && u.operation !== undefined);
    assert.equal(u.operation.kind, "union");
  });

  test("an unused earlier value parameter: the Basis omits it; the calculation leaves it a hole and the union binds only its two relations", () => {
    const h = pool({ params: [decl.param("unused", "value", "01"), ...POOL_PARAMS] });
    const seven = make(num, N(7));
    const inputs = poolInputs({ program: h });
    const p = retain({ ...inputs, args: () => [["unused", seven], ...argsOf({})] });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const items = itemsOf(p);
    assert.deepEqual(arrayItems(arrayItems(items.basis)[6]!), [ar("01", clipsHex(clipsAt(11))), ar("02", clipsHex(clipsAt(22)))], "only west and east are demanded");
    const g = graphOf(h, []);
    assert.equal(stage(items.basis, g), "pass");
    const calc = calculated(items.basis, g);
    assert.deepEqual(calculationArgument(calc, 0, 0), { present: false });
    const x = calculationInstruction(calc, 0, 0);
    assert.ok(x.executed && x.operation === "union");
    assert.deepEqual(x.run.bindings().map(([n]) => n), ["east", "west"], "no value parameter is bound for the union");
    assert.equal(x.run.resultSize, 5);
    // On execution the same union binds the value parameter too (every declaration is supplied).
    const r = runInstruction(p.r.outcome.run, 0);
    assert.ok(r.executed && r.operation !== null && r.operation !== undefined);
    assert.deepEqual(r.operation.bindings().map(([n]) => n), ["east", "unused", "west"]);
    assert.deepEqual([...Array(5).keys()].map((j) => r.operation!.unionSources(j)), [...Array(5).keys()].map((j) => x.run.unionSources(j)));
  });
});

describe("§43: Cite with a changed selection and a denied flow", () => {
  test("two selects claims while both still unions witnesses: invalid-program at instructions[2], standalone and resolved", () => {
    const h = cite({ two: callOf("y", ["claims"]) });
    assert.equal(both(h, [POINTED]), at(2));
    // Selecting claims as well keeps the witnesses port: the union checks.
    assert.equal(both(cite({ two: callOf("y", ["claims", "witnesses"]) }), [POINTED]), "ok");
    assert.equal(both(CITE, [POINTED]), "ok");
  });

  test("the argument flow at two denied in the original Cite: invalid-binding at instructions[1] before any store access", () => {
    const p = citeRun({ x: 0, y: 1, decide: (d) => !(d.kind === "argument" && d.path.length === 0 && d.ordinal === 1) });
    assert.equal(refusal(p.r.outcome), at(1).replace("invalid-program", "invalid-binding"));
    assert.deepEqual(p.log.filter((c) => (c as { kind: string }).kind === "answer"), [], "no store answer was asked for");
    const q = citeRun({ x: 0, y: 1, decide: (d) => !(d.kind === "argument" && d.path.length === 0 && d.ordinal === 0) });
    assert.equal(refusal(q.r.outcome), at(0).replace("invalid-program", "invalid-binding"));
  });
});

// ---------------------------------------------------------------------------------------------
// Supplied rows

describe("supplied rows: relations §2's final self union and its program form", () => {
  test("values [1,1,2] of {v}: two rows; project to {}: one row with two contributors; its self union: one row with both roles", () => {
    const vRow = record(["v", num]);
    const values = checkValues(["values", vRow, [1, 1, 2].map((n) => ["record", [["v", ["literal", make(num, N(n))]]]])], []);
    assert.ok(values.ok);
    const vr = runValues(values.values, []);
    assert.ok(vr.ok);
    assert.equal(vr.run.resultSize, 2);
    assert.deepEqual([vr.run.contributors(0), vr.run.contributors(1)], [[0, 1], [2]], "the basis of v = 1 includes positions 0 and 1");
    const empty = record();
    const pr = runOperation(checked(["project", ["A"], ["record", []]], [["A", "relation", set(vRow)]]), [["A", vr.run.result]]);
    assert.ok(pr.ok);
    const projected = pr.run;
    assert.equal(projected.resultSize, 1);
    const pl = projected.links();
    assert.ok(pl.kind === "project");
    assert.deepEqual(pl.contributors, [[0, 1]]);
    const self = ran(checked(["union", ["P"], ["P"]], [["P", "relation", set(empty)]]), [["P", projected.result]]);
    assert.equal(self.resultSize, 1);
    assert.deepEqual(self.unionSources(0), [["left", 0], ["right", 0]], "both operand roles");
    assert.equal(self.input, self.rightInput, "one bound input");
    // The same projection on the empty relation has zero rows; its self union keeps the schema.
    const none = runOperation(checked(["project", ["A"], ["record", []]], [["A", "relation", set(vRow)]]), [["A", make(set(vRow), [])]]);
    assert.ok(none.ok && none.run.resultSize === 0);
    const e = ran(checked(["union", ["P"], ["P"]], [["P", "relation", set(empty)]]), [["P", none.run.result]]);
    assert.equal(e.resultSize, 0);
    assert.equal(enc(e.result), enc(none.run.result));
    assert.deepEqual(e.links(), { kind: "union", sources: [] });
  });

  test("in a program: from the union row through both roles to the project row and both values positions, on execution and calculation", () => {
    const V_ROW = ar("0e", ar(ar(tx("v"), "01")));
    const E_T = ar("0d", ar("0e", "80"));
    const lit = (n: number) => X.record(["v", X.literal("01", ar(n === 1 ? "01" : "02", "01"))]);
    const h = clean(program({
      params: [decl.param("r", "relation", E_T)],
      instructions: [
        decl.ins("vs", ar(tx("values"), V_ROW, ar(lit(1), lit(1), lit(2)))),
        decl.ins("p", I_.project(opd("vs", "rows"), X.record())),
        decl.ins("u", union(opd("p", "rows"), opd("p", "rows"))),
      ],
      outputs: [decl.out("o", E_T, opd("u", "rows"))],
    }));
    const p = retain({
      selection: () => selectionOf(h, []), args: () => [["r", make(set(record()), [])]], answers: ["o"], candidates: [], table: () => [], assignments: [],
    });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const run = p.r.outcome.run;
    const calc = calculated(itemsOf(p).basis, graphOf(h, []));
    const follow = (vs: ValuesRun, pr: OperationRun, u: OperationRun) => {
      assert.equal(u.resultSize, 1);
      assert.deepEqual(u.unionSources(0), [["left", 0], ["right", 0]]);
      const pl = pr.links();
      assert.ok(pl.kind === "project");
      return u.unionSources(0).map(([, q]) => {
        assert.deepEqual(pl.contributors[q], [0, 1], "the empty record has both value rows");
        return pl.contributors[q]!.map((k) => vs.contributors(k));
      });
    };
    const viaRun = follow(runInstruction(run, 0).executed ? (runInstruction(run, 0) as { values: ValuesRun }).values : assert.fail(),
      (runInstruction(run, 1) as { operation: OperationRun }).operation, (runInstruction(run, 2) as { operation: OperationRun }).operation);
    const c = (k: number) => calculationInstruction(calc, 0, k) as unknown as { run: never };
    const viaCalc = follow(c(0).run as ValuesRun, c(1).run as OperationRun, c(2).run as OperationRun);
    assert.deepEqual(viaRun, [[[0, 1], [2]], [[0, 1], [2]]], "each role reaches value rows 0 and 1, written at 0, 1 and 2");
    assert.deepEqual(viaCalc, viaRun);
  });
});

describe("supplied rows: order, shapes and identity", () => {
  test("typed order, not encoded order: negative and fractional Numbers, Text by octets, tuples and proper prefixes", () => {
    // Number: −1 < 1/3 < 1/2 < 1, while CBOR heads would put 1 (01) before −1 (20) and [1,2] before [1,3].
    const n = set(record(["v", num]));
    const v = (...xs: Target[]) => make(n, xs.map((x) => [["v", x]]));
    const left = v(N(1), N(-1), N(1, 2));
    const right = v(N(1, 3), N(1));
    const a = unite(n, left, right);
    assert.deepEqual(a.run.links(), { kind: "union", sources: [[["left", 0]], [["right", 0]], [["left", 1]], [["left", 2], ["right", 1]]] });
    assert.equal(enc(a.run.result), enc(v(N(-1), N(1, 3), N(1, 2), N(1))));
    // Text: "aa" < "b" by UTF-8 octets, though the CBOR length head puts "b" first.
    const t = set(record(["s", text]));
    const u = unite(t, make(t, [[["s", T("b")]]]), make(t, [[["s", T("aa")]]]));
    assert.deepEqual(u.roles, [[[1, 0]], [[0, 0]]]);
    // Tuples compare item by item; a List that is a proper prefix sorts first.
    const tp = set(tuple(num, text));
    const tt = unite(tp, make(tp, [[N(1), T("z")], [N(2), T("a")]]), make(tp, [[N(1), T("a")], [N(2), T("a")]]));
    assert.deepEqual(tt.roles, [[[1, 0]], [[0, 0]], [[0, 1], [1, 1]]]);
    const lp = set(record(["l", list(num)]));
    const lt = unite(lp, make(lp, [[["l", [N(1), N(2)]]]]), make(lp, [[["l", [N(1)]]], [["l", []]]]));
    assert.deepEqual(lt.roles, [[[1, 0]], [[1, 1]], [[0, 0]]], "[] < [1] < [1,2]");
  });

  test("empty records, a field called rows, identical inputs built apart and one checked input reused", () => {
    const e = set(record());
    const one = make(e, [[]]);
    assert.deepEqual(unite(e, one, make(e, [])).roles, [[[0, 0]]]);
    assert.deepEqual(unite(e, one, make(e, [[]])).roles, [[[0, 0], [1, 0]]]);
    const rows = set(record(["rows", num]));
    const r = unite(rows, make(rows, [[["rows", N(1)]]]), make(rows, [[["rows", N(2)]]]));
    assert.deepEqual(r.roles, [[[0, 0]], [[1, 0]]]);
    assert.deepEqual(operationType(checked(U, [["A", "relation", rows], ["B", "relation", rows]])), rows);
    // Built apart, equal: every row has both roles at its own position.
    const n = set(record(["v", num]));
    const a1 = make(n, [0, 2, 4].map((x) => [["v", N(x)]]));
    const a2 = make(n, [4, 2, 0].map((x) => [["v", N(x)]]));
    assert.notEqual(a1, a2);
    const apart = unite(n, a1, a2);
    assert.deepEqual(apart.roles, [[[0, 0], [1, 0]], [[0, 1], [1, 1]], [[0, 2], [1, 2]]]);
    // One checked input under both names: the same links; each role keeps its own input.
    const reused = unite(n, a1, a1);
    assert.deepEqual(reused.roles, apart.roles);
    assert.equal(reused.run.input, reused.run.rightInput);
  });

  test("reversed and repeated delivery before forming the Sets gives the same inputs, result and links", () => {
    const r = set(record(["i", num], ["s", text]));
    const rows = (xs: [number, string][]) => xs.map(([i, s]) => [["s", T(s)], ["i", N(i)]]);
    const a = make(r, rows([[0, "a"], [2, "c"], [4, "e"]]));
    const b = make(r, rows([[1, "b"], [2, "c"], [5, "f"]]));
    const a2 = make(r, rows([[4, "e"], [2, "c"], [4, "e"], [0, "a"], [2, "c"]]));
    const b2 = make(r, rows([[5, "f"], [5, "f"], [2, "c"], [1, "b"]]));
    assert.equal(enc(a2), enc(a));
    assert.equal(enc(b2), enc(b));
    const x = unite(r, a, b);
    const y = unite(r, a2, b2);
    assert.equal(enc(y.run.result), enc(x.run.result));
    assert.deepEqual(y.run.links(), x.run.links());
    assert.deepEqual(x.roles, [[[0, 0]], [[1, 0]], [[0, 1], [1, 1]], [[0, 2]], [[1, 2]]]);
  });
});

describe("supplied rows: API misuse, bindings, reads and copies", () => {
  const n = set(record(["v", num]));
  const D: ParameterDeclaration[] = [["A", "relation", n], ["B", "relation", n]];
  const op = () => checked(U, D);
  const A = make(n, [[["v", N(1)]], [["v", N(3)]]]);
  const Bv = make(n, [[["v", N(2)]], [["v", N(3)]]]);

  test("checks: arity three, A then B as relations, exact row types with names, in that order", () => {
    const bad = (item: unknown, decls: readonly ParameterDeclaration[] = D, msg?: string) =>
      assert.deepEqual(checkOperation(item, decls), { ok: false, reason: "invalid-program" }, msg);
    bad(["union", ["A"]]);
    bad(["union", ["A"], ["B"], ["B"]]);
    bad(["union", "A", ["B"]]);
    bad(["union", ["A"], []]);
    bad(["union", ["A"], ["C"]]);
    bad(["union", ["A"], ["B"]], [["A", "relation", n], ["B", "value", n]], "a value parameter of the same Set type");
    bad(U, [["A", "relation", set(record(["x", num]))], ["B", "relation", set(record(["y", num]))]], "names differ");
    bad(U, [["A", "relation", set(record(["x", num]))], ["B", "relation", set(record(["x", text]))]], "types differ");
    bad(U, [["A", "relation", set(record(["x", num]))], ["B", "relation", set(tuple(num))]], "record and tuple");
    bad(U, [["A", "relation", set(record(["x", num]))], ["B", "relation", set(record(["x", num], ["y", num]))]], "one extra field");
    assert.throws(() => checkOperation(["union", ["A", "rows"], ["B"]], D), Unimplemented, "an earlier-instruction operand stays a stop");
    // A fault in A comes before one in B; arity before both.
    bad(["union", ["missing"], ["B", "rows"]]);
    assert.ok(checkOperation(U, D).ok);
    const c = op();
    assert.deepEqual([c.kind, c.operand, c.rightOperand, c.mode, c.opens], ["union", "A", "B", undefined, undefined]);
    assert.deepEqual(operationType(c), n);
  });

  test("a supplied union checks the full row type even for one declaration in both roles", () => {
    const rows = set(record(["v", num], ["w", text]));
    const decls: ParameterDeclaration[] = [["A", "relation", rows], ["B", "relation", rows]];
    for (const right of ["A", "B"]) {
      const m = new ExpressionWork();
      checked(["union", ["A"], [right]], right === "A" ? decls.slice(0, 1) : decls, m);
      // The Set counts in each declaration. The row comparison starts at the record.
      assert.equal(m.declarationNodes, right === "A" ? 4 : 8);
      assert.equal(m.values.typeChecks, 3, right);
    }
  });

  test("forged handles and wrong kinds throw TypeError; bad positions throw RangeError; a union has no expression root", () => {
    const r = ran(op(), [["A", A], ["B", Bv]]);
    assert.throws(() => runOperation({} as CheckedOperation, []), TypeError);
    assert.throws(() => runOperation(new Proxy(op(), {}), [["A", A], ["B", Bv]]), TypeError);
    for (const f of [
      () => r.leftKey(0), () => r.groupKey(0), () => r.group(0), () => r.storage(), () => r.pairSources(0), () => r.attachmentSources(0),
      () => r.selection(0), () => r.expansionRange(0), () => r.expansionSource(0),
      () => inspectItems(r, 0), () => inspectPredicate(r, 0), () => inspectKey(r, "left", 0),
    ]) assert.throws(f, TypeError);
    for (const p of [-1, 3, 1.5, NaN]) {
      assert.throws(() => r.unionSources(p), RangeError, String(p));
      assert.throws(() => r.resultRow(p), RangeError);
    }
    assert.throws(() => r.inputRow(2), RangeError);
    assert.throws(() => r.rightRow(2), RangeError);
    const where = ran(checked(["where", ["A"], ["literal", make(bool, B(true))]], [["A", "relation", n]]), [["A", A]]);
    assert.throws(() => where.unionSources(0), TypeError);
    assert.throws(() => where.rightRow(0), TypeError);
  });

  test("bad bindings: missing, repeated, extra, mistyped or unknown give invalid-binding", () => {
    const o = op();
    for (const b of [
      [["A", A]], [["A", A], ["A", A]], [["A", A], ["B", Bv], ["C", A]], [["A", A], ["B", make(set(record(["v", text])), [])]], [["A", A], ["C", Bv]],
    ] as Binding[][]) assert.deepEqual(runOperation(o, b), { ok: false, reason: "invalid-binding" });
  });

  test("each field of the item and each binding entry is read once per appearance", () => {
    const reads: PropertyKey[] = [];
    const item = new Proxy(["union", ["A"], ["B"]], {
      get(target, key) {
        reads.push(key);
        return Reflect.get(target, key);
      },
    });
    checked(item, D);
    assert.deepEqual(reads, ["length", "0", "1", "2"]);
    let entries = 0;
    const bindings: unknown[] = [];
    for (const [i, v] of ([["A", A], ["B", Bv]] as unknown[]).entries()) {
      Object.defineProperty(bindings, i, { get: () => { entries += 1; return v; }, enumerable: true });
    }
    ran(op(), bindings as Binding[]);
    assert.equal(entries, 2);
  });

  test("fresh copies: links, sources and rows are new on every call; mutation changes nothing", () => {
    const r = ran(op(), [["A", A], ["B", Bv]]);
    const l1 = r.links();
    assert.ok(l1.kind === "union");
    l1.sources[0]!.push(["right", 99]);
    l1.sources[2]![0]![1] = 99;
    assert.deepEqual(r.links(), { kind: "union", sources: [[["left", 0]], [["right", 0]], [["left", 1], ["right", 1]]] });
    const s = r.unionSources(2);
    s.pop();
    assert.deepEqual(r.unionSources(2), [["left", 1], ["right", 1]]);
    assert.notEqual(r.resultRow(0), r.resultRow(0));
    assert.equal(enc(r.resultRow(2)), enc(make(record(["v", num]), [["v", N(3)]])));
    assert.equal(r.bindings().length, 2);
    // The result is a checked Set usable as a relation argument of another run, unchanged.
    const again = ran(op(), [["A", r.result], ["B", r.result]]);
    assert.equal(enc(again.result), enc(r.result));
  });

  test("in a fresh process, whichever changed module loads first, a union checks and runs alike", () => {
    for (const first of ["value", "program", "calculation", "retain", "reproduce"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { checkOperation, runOperation, makeValue, ExpressionWork } = await load("value");
        const n = { kind: "set", of: { kind: "record", fields: [["v", { kind: "number" }]] } };
        const N = (x) => [["v", { kind: "number", numerator: BigInt(x), denominator: 1n }]];
        const c = checkOperation(["union", ["A"], ["B"]], [["A", "relation", n], ["B", "relation", n]]);
        assert.equal(c.ok, true);
        const m = new ExpressionWork();
        const r = runOperation(c.operation, [["A", makeValue(n, [N(1), N(3)]).value], ["B", makeValue(n, [N(2), N(3)]).value]], m);
        assert.equal(r.ok, true);
        assert.deepEqual(r.run.links(), { kind: "union", sources: [[["left", 0]], [["right", 0]], [["left", 1], ["right", 1]]] });
        assert.deepEqual([m.executed, m.values.comparisons], [0, 3]);
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});
