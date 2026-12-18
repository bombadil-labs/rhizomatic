// Slice 4.12 (docs/alg2/4-12-calculation.md), evidence 3: every supported pure operation through
// the calculation. One root and one child, written here in chapter 11 notation by the hand encoder
// of ./policy-fixture.ts and ./calls-fixture.ts; every expected relation is derived beside the case
// from 07 §§2–4 and 09 §5 and encoded by hand before the witness runs.
//
// Child(x A, y Number, z Bool), no slots:
//   0 v  values({n}, [ {n: 7}, {n: 7} ])           two equal expressions, one row
//   1 e  expand(x, some(row.n))                    {left, value} per row of x
//   outputs vals = v, opened = e, echo = x
// Root(lim Number, a A, spare Bool, b A), no slots:
//   0 w   where(a, row.n > lim)
//   1 m   match(a, w, row, row, absent)            a's rows that w rejected
//   2 s   match(a, a, row, row, present)           a self operation
//   3 j   join(a, a, row.n, row.n)                 a self join
//   4 c1  call child(x ← w, y ← lim, z ← true) selecting vals and opened
//   5 c2  call child(x ← a, y ← lim, z ← false) selecting echo: the sibling
//   6 p   project(c1.opened, {n: row.value})
//   7 dom values({key Bool}, [ {key: true} ])
//   8 g   summarize(dom, p, true, all = collect(row.n), cnt = count)
//   9 g2  summarize(dom, b, true, all = collect(row.n), cnt = count)
// spare is never mentioned. y is ignored by the child. The calculation runs exactly the marked
// instructions of the selected outputs.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationArgument, calculationField, calculationInstruction, calculationResult, CalculationWork } from "../src/calculation.ts";
import { encodeValuePair, type Value } from "../src/value.ts";
import { ar, hex, int, rec, sha, tx } from "./hand.ts";
import { item, record } from "./inputs-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { num } from "./produce-fixture.ts";
import { calculated, stage } from "./calculation-fixture.ts";

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
const N_R = rec(["n", "01"]);
const A_T = ar("0d", N_R);
const E_R = rec(["left", N_R], ["value", "01"]);
const E_T = ar("0d", E_R);
const J_T = ar("0d", rec(["left", N_R], ["right", N_R]));
const K_R = rec(["key", "00"]);
const G_T = ar("0d", rec(["all", ar("0d", "01")], ["cnt", "01"], ["key", "00"]));
const TRUE = X.literal("00", "f5");
const N = X.field(X.row, "n");

const CHILD_PARAMS = [decl.param("x", "relation", A_T), decl.param("y", "value", "01"), decl.param("z", "value", "00")];
const CHILD = program({
  params: CHILD_PARAMS,
  instructions: [
    decl.ins("v", ar(tx("values"), N_R, ar(X.record(["n", X.literal("01", num(7))]), X.record(["n", X.literal("01", num(7))])))),
    decl.ins("e", ar(tx("expand"), opd("x"), X.some(N))),
  ],
  outputs: [decl.out("vals", A_T, opd("v", "rows")), decl.out("opened", E_T, opd("e", "rows")), decl.out("echo", A_T, opd("x"))],
});
const CHILD_IFACE = iface(CHILD_PARAMS, [], [port("vals", A_T), port("opened", E_T), port("echo", A_T)]);
const summarize = (domain: string, input: string) =>
  ar(tx("summarize"), domain, input, TRUE, ar(ar(tx("all"), ar(tx("collect"), N)), ar(tx("cnt"), ar(tx("count")))));
const ROOT = program({
  params: [decl.param("lim", "value", "01"), decl.param("a", "relation", A_T), decl.param("spare", "value", "00"), decl.param("b", "relation", A_T)],
  imports: [imp("child", sha(CHILD), CHILD_IFACE)],
  instructions: [
    decl.ins("w", I_.where(opd("a"), X.bin("gt", N, X.param("lim")))),
    decl.ins("m", I_.match(opd("a"), opd("w", "rows"), X.row, X.row, "absent")),
    decl.ins("s", I_.match(opd("a"), opd("a"), X.row, X.row, "present")),
    decl.ins("j", ar(tx("join"), opd("a"), opd("a"), N, N)),
    decl.ins("c1", call("child", [arg("x", "relation", opd("w", "rows")), arg("y", "value", X.param("lim")), arg("z", "value", TRUE)], [], ["vals", "opened"])),
    decl.ins("c2", call("child", [arg("x", "relation", opd("a")), arg("y", "value", X.param("lim")), arg("z", "value", X.literal("00", "f4"))], [], ["echo"])),
    decl.ins("p", I_.project(opd("c1", "opened"), X.record(["n", X.field(X.row, "value")]))),
    decl.ins("dom", ar(tx("values"), K_R, ar(X.record(["key", TRUE])))),
    decl.ins("g", summarize(opd("dom", "rows"), opd("p", "rows"))),
    decl.ins("g2", summarize(opd("dom", "rows"), opd("b"))),
  ],
  outputs: [
    decl.out("kept", A_T, opd("w", "rows")), decl.out("rejected", A_T, opd("m", "rows")), decl.out("self", A_T, opd("s", "rows")),
    decl.out("pairs", J_T, opd("j", "rows")), decl.out("vals", A_T, opd("c1", "vals")), decl.out("groups", G_T, opd("g", "rows")),
    decl.out("others", G_T, opd("g2", "rows")), decl.out("sib", A_T, opd("c2", "echo")),
  ],
});
const GRAPH = lazyValue(() => graphOf(ROOT, [CHILD]));

// Hand payloads.
const nRow = (n: number) => ar(num(n));
const aRows = (ns: readonly number[]) => ar(...ns.map(nRow));
const jRows = (ns: readonly number[]) => ar(...ns.map((n) => ar(nRow(n), nRow(n))));
const gRows = (ns: readonly number[]) => ar(ar(ar(...ns.map(num)), num(ns.length), "f5"));
const TYPES: Record<string, string> = { kept: A_T, rejected: A_T, self: A_T, pairs: J_T, vals: A_T, groups: G_T, others: G_T, sib: A_T };

/**
 * By hand, for a and lim (b supplied equal to the projected rows when asked): w keeps n > lim, m keeps
 * the rest, s keeps a, j pairs each row with itself, the child's vals is {7}, p is w's values, and
 * both groups collect them with their count.
 */
function expected(a: readonly number[], lim: number): Record<string, string> {
  const kept = a.filter((n) => n > lim);
  return {
    kept: aRows(kept), rejected: aRows(a.filter((n) => n <= lim)), self: aRows(a), pairs: jRows(a), vals: aRows([7]), groups: gRows(kept),
    others: gRows(kept), sib: aRows(a),
  };
}
/** A claim selecting `answers` and designating `designated`, each field by the hand payload unless overridden. */
function claim(o: {
  a: readonly number[]; lim: number; answers: readonly string[]; designated?: readonly string[]; args?: readonly (readonly [number, string])[];
  override?: Record<string, string>;
}): string {
  const want = { ...expected(o.a, o.lim), ...o.override };
  const fields = (labels: readonly string[]) => record(labels.slice().sort().map((l) => [l, TYPES[l]!, want[l]!] as const));
  const all = [...o.answers, ...(o.designated ?? [])];
  const args = o.args ?? [
    [0, ar("01", num(o.lim))], [1, ar(A_T, aRows(o.a))],
    ...(all.includes("others") ? [[3, ar(A_T, aRows(o.a.filter((n) => n > o.lim)))] as const] : []),
  ];
  return item({ pin: sha(ROOT), publications: [], at: null, args, slots: [], restrictions: [], requests: [], outputs: fields(o.answers), candidates: fields(o.designated ?? []) });
}
const EVERYTHING = ["groups", "kept", "pairs", "rejected", "self", "vals"];

describe("pure operations through the calculation", () => {
  test("every supported operation at once: the hand results pass, spare stays absent, the skipped sibling never runs", () => {
    const c = calculated(claim({ a: [5, 6, 7], lim: 5, answers: [...EVERYTHING, "others"] }), GRAPH());
    assert.deepEqual([0, 1, 2, 3].map((p) => calculationArgument(c, 0, p).present), [true, true, false, true]);
    assert.deepEqual(Array.from({ length: 10 }, (_, k) => calculationInstruction(c, 0, k).executed), [true, true, true, true, true, false, true, true, true, true]);
    const w = calculationInstruction(c, 0, 0);
    const m = calculationInstruction(c, 0, 1);
    const s = calculationInstruction(c, 0, 2);
    const j = calculationInstruction(c, 0, 3);
    assert.ok(w.executed && w.operation === "where" && m.executed && m.operation === "match" && s.executed && s.operation === "match");
    assert.ok(j.executed && j.operation === "join");
    // The rejected row of w is the one m keeps: decisions and alternatives stay linked.
    const wl = w.run.links();
    const ml = m.run.links();
    assert.ok(wl.kind === "where" && ml.kind === "match");
    assert.deepEqual([wl.decisions, ml.decisions, ml.groups], [[false, true, true], [true, false, false], [null, 0, 1]]);
    // A self operation binds one operand in both roles.
    assert.equal(s.run.input, s.run.rightInput);
    const jl = j.run.links();
    assert.ok(jl.kind === "join");
    assert.deepEqual(jl.pairs, [[0, 0], [1, 1], [2, 2]]);
  });
  test("several selected ports of one call, an ignored value argument, values in the child", () => {
    const c = calculated(claim({ a: [5, 6, 7], lim: 5, answers: ["groups", "vals"] }), GRAPH());
    const c1 = calculationInstruction(c, 0, 4);
    assert.ok(c1.executed && c1.operation === "call");
    // Every argument once in the imported order: x from w, y = lim though the child ignores it, z = true.
    assert.deepEqual(c1.arguments.map(enc), [ar(A_T, aRows([6, 7])), ar("01", num(5)), ar("00", "f5")]);
    const w = calculationInstruction(c, 0, 0);
    assert.ok(w.executed && w.operation === "where");
    assert.equal(c1.arguments[0], w.value);
    // Both selected ports, each linked to its own child output: vals (0) and opened (1).
    assert.deepEqual([calculationResult(c, 1, 0).output, calculationResult(c, 1, 1).output], [0, 1]);
    assert.deepEqual(c1.ports, [calculationResult(c, 1, 0).value, calculationResult(c, 1, 1).value]);
    // The child's values: two equal expressions, one row with both contributors.
    const v = calculationInstruction(c, 1, 0);
    assert.ok(v.executed && v.operation === "values");
    assert.deepEqual(v.run.contributors(0), [0, 1]);
    // The child binds all three arguments, the ignored ones included.
    assert.deepEqual([0, 1, 2].map((p) => calculationArgument(c, 1, p).present), [true, true, true]);
  });
  test("trace a collect through the call, the projection and the expand back to w and a, beside an equal collection from b", () => {
    const c = calculated(claim({ a: [5, 6, 7], lim: 5, answers: ["groups", "others"], designated: ["kept"] }), GRAPH());
    const g = calculationInstruction(c, 0, 8);
    const g2 = calculationInstruction(c, 0, 9);
    assert.ok(g.executed && g.operation === "summarize" && g2.executed && g2.operation === "summarize");
    // Equal rows, unrelated producers: equality alone supplies no edge.
    assert.equal(enc(g.value), enc(g2.value));
    assert.notEqual(g.run.input, g2.run.input);
    const b = calculationArgument(c, 0, 3);
    assert.ok(b.present);
    assert.equal(g2.run.input, b.value);
    // Element 6 (Set position 0) of collect "all" (reducer 0) in result row 0: produced by p's row 0.
    assert.deepEqual([g.run.producers(0, 0, 0), g.run.producers(0, 0, 1)], [[0], [1]]);
    const p = calculationInstruction(c, 0, 6);
    assert.ok(p.executed && p.operation === "project");
    assert.equal(g.run.input, p.value);
    const pl = p.run.links();
    assert.ok(pl.kind === "project");
    assert.deepEqual(pl.contributors, [[0], [1]]);
    // p's input is c1's port opened, the child's expand e; its rows come from x's rows 0 and 1.
    const c1 = calculationInstruction(c, 0, 4);
    assert.ok(c1.executed && c1.operation === "call");
    assert.equal(p.run.input, c1.ports[1]);
    const e = calculationInstruction(c, c1.child, 1);
    assert.ok(e.executed && e.operation === "expand");
    assert.equal(e.value, c1.ports[1]);
    assert.deepEqual([e.run.expansionSource(0), e.run.expansionSource(1)], [[0, null], [1, null]]);
    // x is c1's first argument, w's rows; w kept a's rows 1 and 2.
    const x = calculationArgument(c, c1.child, 0);
    assert.ok(x.present);
    assert.equal(x.value, c1.arguments[0]);
    const w = calculationInstruction(c, 0, 0);
    assert.ok(w.executed && w.operation === "where");
    const wl = w.run.links();
    assert.ok(wl.kind === "where");
    assert.deepEqual(wl.kept, [1, 2]);
    // The selected fields in Text order are g's and g2's rows; the designated kept is w's.
    assert.deepEqual([calculationField(c, "outputs", 0), calculationField(c, "outputs", 1), calculationField(c, "candidates", 0)], [g.value, g2.value, w.value]);
  });
  test("empty input: every relation is empty and typed; the child still runs and its values item still yields 7", () => {
    const c = calculated(claim({ a: [], lim: 5, answers: EVERYTHING }), GRAPH());
    const g = calculationInstruction(c, 0, 8);
    assert.ok(g.executed && g.operation === "summarize");
    // The requested group exists with an empty collection and a zero count.
    assert.equal(enc(g.value), ar(G_T, gRows([])));
  });
  test("a wrong last result fails after all the earlier fields compare; a candidate with the right row count and wrong rows fails", () => {
    const meter = new CalculationWork();
    assert.equal(stage(claim({ a: [5, 6, 7], lim: 5, answers: EVERYTHING, override: { vals: aRows([8]) } }), GRAPH(), meter), "fail");
    assert.deepEqual([meter.fields, meter.negatives], [6, 1]);
    const m2 = new CalculationWork();
    assert.equal(stage(claim({ a: [5, 6, 7], lim: 5, answers: ["groups"], designated: ["kept"], override: { kept: aRows([6, 8]) } }), GRAPH(), m2), "fail");
    assert.deepEqual([m2.fields, m2.negatives], [2, 1]);
    // The candidate never stands in for an operand: designating it changes no instruction.
    const ok = calculated(claim({ a: [5, 6, 7], lim: 5, answers: ["groups"], designated: ["kept"] }), GRAPH());
    assert.deepEqual([0, 1, 2, 3].map((k) => calculationInstruction(ok, 0, k).executed), [true, false, false, false]);
  });
  test("numbers compare exactly, whatever their width: lim at 2^70 + 1/3 against rows on either side", () => {
    const big = (1n << 70n) * 3n + 1n;
    const lim = ar("01", ar(int(big), "03"));
    const a = ar(A_T, ar(ar(ar(int(1n << 70n), "01")), ar(ar(int((1n << 70n) + 1n), "01"))));
    const h = item({
      pin: sha(ROOT), publications: [], at: null, args: [[0, lim], [1, a]], slots: [], restrictions: [], requests: [],
      outputs: record([["kept", A_T, ar(ar(ar(int((1n << 70n) + 1n), "01")))]]), candidates: record([]),
    });
    assert.equal(stage(h, GRAPH()), "pass");
  });
});

// One collected element produced by every row of a group, through a call.
const ONE_CHILD = program({
  params: [decl.param("x", "relation", A_T)],
  instructions: [
    decl.ins("dom", ar(tx("values"), K_R, ar(X.record(["key", TRUE])))),
    decl.ins("g", ar(tx("summarize"), opd("dom", "rows"), opd("x"), TRUE, ar(ar(tx("all"), ar(tx("collect"), X.literal("01", num(1)))))))],
  outputs: [decl.out("groups", ar("0d", rec(["all", ar("0d", "01")], ["key", "00"])), opd("g", "rows"))],
});
const ONE_ROOT = program({
  params: [decl.param("a", "relation", A_T)],
  imports: [imp("one", sha(ONE_CHILD), iface([decl.param("x", "relation", A_T)], [], [port("groups", ar("0d", rec(["all", ar("0d", "01")], ["key", "00"])))]))],
  instructions: [decl.ins("c", call("one", [arg("x", "relation", opd("a"))], [], ["groups"]))],
  outputs: [decl.out("groups", ar("0d", rec(["all", ar("0d", "01")], ["key", "00"])), opd("c", "groups"))],
});

describe("a collected element keeps every producer", () => {
  test("collect(1) over three rows in a child: element 1 has producers 0, 1 and 2, each a row of the caller's a", () => {
    const h = item({
      pin: sha(ONE_ROOT), publications: [], at: null, args: [[0, ar(A_T, aRows([5, 6, 7]))]], slots: [], restrictions: [], requests: [],
      outputs: record([["groups", ar("0d", rec(["all", ar("0d", "01")], ["key", "00"])), ar(ar(ar(num(1)), "f5"))]]), candidates: record([]),
    });
    const c = calculated(h, graphOf(ONE_ROOT, [ONE_CHILD]));
    const call_ = calculationInstruction(c, 0, 0);
    assert.ok(call_.executed && call_.operation === "call");
    const g = calculationInstruction(c, call_.child, 1);
    assert.ok(g.executed && g.operation === "summarize");
    assert.deepEqual(g.run.producers(0, 0, 0), [0, 1, 2]);
    const a = calculationArgument(c, 0, 0);
    assert.ok(a.present);
    assert.equal(g.run.input, a.value);
    assert.equal(call_.arguments[0], a.value);
  });
});
