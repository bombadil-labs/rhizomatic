// Slice 3.51 (docs/alg2/3-51-program-means.md), evidence 3: relations.md §20 and §5 as programs, a child
// Tally called twice on different credits and a summary fed by a selected call port. Each run is
// retained at Replay, inspected on execution and again on the calculation of its own Basis after the
// items travel as bytes, and verified offline with no store.
//
// Derivations (hand, before any witness call; private compositions recorded for the Rust export).
//
// §20, readings. The supplied expanded rows are relations.md §19's six selections, built here from the
// §19 table with u = 1/50 and ε = 2⁻⁶⁰: rows {left {delta, id, margin, relative}, value}. Whole-row
// order compares left first, so delta: e (−u−ε), a (−u), b (0), c (u), d (u+ε), h (2u), positions 0–5.
// Their values are −u−ε, −u, 0, u, u+ε, u. "six" groups every row under the Text "all": sum 1/50 (the
// opposite pairs cancel), mean 1/300, n 6. "ratios" projects {ratio = row.value}: five distinct rows
// −u−ε, −u, 0, u, u+ε with contributors [0], [1], [2], [3, 5], [4]. "five" sums 0, mean 0, n 5. With
// K = {all, empty} both results put (None, empty, 0, None) first: None precedes Some. With no readings
// all precedes empty by key. Position 3 of the five ratios traces to expanded 3 and 5, ids c and h.
//
// §20, items. relations.md §5's five rows (b supplied twice), whole-row order (amount, item, rank,
// tag): b (−1, x, 3), d (0, y, 0), c (1/2, x, 1), a (1/2, x, 3), w (5, w, 9) at 0–4. "whole" groups
// on row.item: x [0, 2, 3] sum 0 mean 0, y [1] 0 and 0, z empty. "after" projects {amount, item}:
// (−1,x), (0,y), (1/2,x) from [2, 3], (5,w); x sums −1/2 over 2, mean −1/4. "mixed" (w, x, y, z)
// sums rank and means sub(0, amount): w 9 and −5, x 3 + 1 + 3 = 7 and 0, y 0 and 0.
//
// §5 with all six reducers. n = count, amounts = collect(amount), listed = list(amount, [rank desc]),
// winner = first([rank desc]), total = sum(amount), avg = mean(amount). x: rank desc ties a and b at
// 3, broken by the whole row (amount first), b (−1) before a: listed [−1, 1/2, 1/2] from [0, 3, 2],
// winner b at 0; amounts {−1, 1/2} with producers [0] and [2, 3]; total 0, avg 0. y: [0], d, {0}, 0,
// 0. z: empty. Result rows order by amounts first (a Set compares item by item, a proper prefix
// first): z's {} then x's {−1, 1/2} then y's {0}.
//
// Twice. A parent with Tally's parameters calls Tally (as a child) at a with credit literal 1 and at b
// with credit literal 1/2, selecting sources and evidence, and summarizes a's selected evidence port
// with §26's V and the parent's own credit parameter (1 + 2⁻⁶⁰). At t, mask 7: a's sources (Some(0),
// t, 2, Some(0)); b's (Some(−1/4), t, 2, Some(−1/2)); the parent's (Some(2⁻⁶¹), t, 2, Some(2⁻⁶⁰)).

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { calculationArgument, calculationInstruction, calculationResult } from "../src/calculation.ts";
import { runCall, runInstanceInstruction, runInstruction, runResults } from "../src/program.ts";
import { encodeValue, makeValue, ValueWork, type OperationLinks, type SummaryRun, type Value, type ValueType } from "../src/value.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { retain, type RetainInputs } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { verifyClaim } from "./reproduce-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { ar, claimOfItems, clean, decl, enc, fld, I_, itemsOf, OFFERS_T, opd, program, sha, summarize, tx, X } from "./prefer-fixture.ts";
import { CREDITS, creditHex, DISTINCT_T, MEAN_T, model, numP, PARAMS, q, REDUCERS, TALLY, type Q } from "./tally-fixture.ts";
import { argsOf as tallyArgs } from "./tally-fixture.ts";
import { rec } from "./hand.ts";

type Ty = ValueType;
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const N = (x: Q): Target => ({ kind: "number", numerator: x.n, denominator: x.d });
const T = (v: string): Target => ({ kind: "text", value: v });
const none = { kind: "none" } as const;
const some = (v: unknown) => ({ kind: "some", value: v });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const digest = (v: Value) => {
  const e = encodeValue(v);
  return [e.bytes.length, hex(e.digest)] as const;
};
/** Verify offline with no store at all. */
const verifyNoStore = (x: ReturnType<typeof itemsOf>, o: RetainInputs) => {
  const never = () => { throw new Error("a verification without slots asks nothing"); };
  return verifyClaim(claimOfItems(x), o, { rosters: never, bodies: never, held: never }).r.ok;
};
const executed = (run: Parameters<typeof runInstruction>[0], k: number) => {
  const x = runInstruction(run, k);
  assert.ok(x.executed);
  return x;
};
function calcSummary(calc: ReturnType<typeof calculated>, child: number, k: number): SummaryRun {
  const c = calculationInstruction(calc, child, k);
  assert.ok(c.executed && c.operation === "summarize");
  return c.run;
}
function calcLinks(calc: ReturnType<typeof calculated>, child: number, k: number): OperationLinks {
  const c = calculationInstruction(calc, child, k);
  assert.ok(c.executed && c.operation === "project");
  return c.run.links();
}
const groupsOf = (s: SummaryRun) => Array.from({ length: s.resultSize }, (_, j) => [s.request(j), s.group(j)]);

// Typed hex types for program declarations (05 §2).
const KEY_TEXT_T = rec(["key", "02"]);
const OUT_T = ar("0d", rec(["avg", ar("0b", "01")], ["key", "02"], ["n", "01"], ["total", ar("0b", "01")]));
const MEANS = (v: string) => [["total", ar(tx("sum"), v)], ["n", ar(tx("count"))], ["avg", ar(tx("mean"), v)]] as const;
const ALL = X.literal("02", tx("all"));

// Value types for arguments and expected results.
const KEY_TEXT = record(["key", text]);
const OUT_TY = record(["avg", option(num)], ["key", text], ["n", num], ["total", option(num)]);
const keysOf = (...ks: string[]) => make(set(KEY_TEXT), ks.map((k) => [["key", T(k)]]));
const optN = (x: Q | null) => (x === null ? none : some(N(x)));
const out = (avg: Q | null, key: string, n: number, total: Q | null) => [["avg", optN(avg)], ["key", T(key)], ["n", N(q(n))], ["total", optN(total)]];
const outs = (...rows: unknown[]) => enc(make(set(OUT_TY), rows));

// ---------------------------------------------------------------------------------------------
// §20, readings: the supplied expanded rows

const U = q(1, 50);
const EPS = q(1n, 1n << 60n);
const add = (x: Q, y: Q) => q(x.n * y.d + y.n * x.d, x.d * y.d);
const neg = (x: Q) => q(-x.n, x.d);
const DIFF_TY = record(["delta", num], ["id", text], ["margin", num], ["relative", option(num)]);
const EXPANDED_TY = record(["left", DIFF_TY], ["value", num]);
/** §19's six selections: id, delta, margin and the selected relative. */
const SELECTED: readonly [string, Q, Q, Q][] = [
  ["e", neg(add(U, EPS)), U, neg(add(U, EPS))], ["a", neg(U), U, neg(U)], ["b", q(0), U, q(0)],
  ["c", U, U, U], ["d", add(U, EPS), U, add(U, EPS)], ["h", q(2, 50), q(2, 50), U],
];
const expandedOf = (ids: readonly string[]) => make(set(EXPANDED_TY), SELECTED.filter(([id]) => ids.includes(id)).map(([id, delta, margin, rel]) =>
  [["left", [["delta", N(delta)], ["id", T(id)], ["margin", N(margin)], ["relative", some(N(rel))]]], ["value", N(rel)]]));
const EXPANDED_T = ar("0d", rec(["left", rec(["delta", "01"], ["id", "02"], ["margin", "01"], ["relative", ar("0b", "01")])], ["value", "01"]));
const RATIO_T = ar("0d", rec(["ratio", "01"]));
const READINGS = clean(program({
  params: [decl.param("K", "relation", ar("0d", KEY_TEXT_T)), decl.param("X", "relation", EXPANDED_T)],
  instructions: [
    decl.ins("ratios", I_.project(opd("X"), X.record(["ratio", fld("value")]))),
    decl.ins("six", summarize(opd("K"), opd("X"), ALL, MEANS(fld("value")))),
    decl.ins("five", summarize(opd("K"), opd("ratios", "rows"), ALL, MEANS(fld("ratio")))),
  ],
  outputs: [decl.out("six", OUT_T, opd("six", "rows")), decl.out("five", OUT_T, opd("five", "rows")), decl.out("ratios", RATIO_T, opd("ratios", "rows"))],
}));
const readingsInputs = (k: Value, x: Value): RetainInputs => ({
  selection: () => selectionOf(READINGS, []), args: () => [["K", k], ["X", x]], answers: ["six", "five"], candidates: ["ratios"], table: () => [],
});

describe("relations.md §20 in a program: six readings or five distinct ratios", () => {
  const ALL6 = ["e", "a", "b", "c", "d", "h"];
  test("the supplied expanded rows are §19's published Expanded relative: 312 octets", () => {
    assert.deepEqual(digest(expandedOf(ALL6)), [312, "48c580961b66f18dfb9d87b430ac2cd211c911fd51dbc4f5ccb46d1ebb9094c1"]);
  });
  test("both means with the published bytes; 1/50 at ratio position 3 follows to c and h; execution and calculation; offline", () => {
    const o = readingsInputs(keysOf("all", "empty"), expandedOf(ALL6));
    const p = retain(o);
    assert.ok(p.r.outcome.ok);
    const run = p.r.outcome.run;
    const [six, five] = runResults(run);
    assert.deepEqual(digest(six!.value), [94, "b81b9f1839449c5a3980f3ce8514102e6b36af6a3756cf335e8f785083d77357"]);
    assert.deepEqual(digest(five!.value), [91, "c485713b0b66820ae0c3d2e9b58a25d42f7ef569581e4097d30ce51f6052bd6c"]);
    assert.equal(enc(six!.value), outs(out(null, "empty", 0, null), out(q(1, 300), "all", 6, q(1, 50))));
    assert.equal(enc(five!.value), outs(out(null, "empty", 0, null), out(q(0), "all", 5, q(0))));
    const x = itemsOf(p);
    const calc = calculated(x.basis, graphOf(READINGS, []));
    const paths: [SummaryRun, SummaryRun, OperationLinks][] = [
      [executed(run, 1).summary!, executed(run, 2).summary!, executed(run, 0).operation!.links()],
      [calcSummary(calc, 0, 1), calcSummary(calc, 0, 2), calcLinks(calc, 0, 0)],
    ];
    for (const [s6, s5, ratios] of paths) {
      assert.deepEqual(groupsOf(s6), [[1, []], [0, [0, 1, 2, 3, 4, 5]]]);
      assert.deepEqual(groupsOf(s5), [[1, []], [0, [0, 1, 2, 3, 4]]]);
      assert.ok(ratios.kind === "project");
      assert.deepEqual(ratios.contributors, [[0], [1], [2], [3, 5], [4]]);
      const traced = ratios.contributors[s5.group(1)[3]!]!;
      assert.deepEqual(traced.map((i) => ALL6[i]), ["c", "h"]);
      assert.deepEqual([s6.numericVisits(), s5.numericVisits()], [12, 10]);
    }
    assert.equal(verifyNoStore(x, o), true);
  });
  test("no readings, no requests and a repeated c: the published bytes; the means do not change", () => {
    const empty = retain(readingsInputs(keysOf("all", "empty"), expandedOf([])));
    assert.ok(empty.r.outcome.ok);
    const [s0, f0] = runResults(empty.r.outcome.run);
    assert.deepEqual(digest(f0!.value), [85, "270c208e8f7002f677f354f5b838256e3606709412571fcfab4ad9b9612398e3"]);
    assert.equal(enc(s0!.value), enc(f0!.value));
    const noRequests = retain(readingsInputs(keysOf(), expandedOf(ALL6)));
    assert.ok(noRequests.r.outcome.ok);
    for (const r of runResults(noRequests.r.outcome.run).slice(0, 2)) assert.deepEqual(digest(r.value), [63, "6ad4c93ccaaa4c095edba73f38899461960ba85f140d2709abc19e46e8fa5337"]);
    const s1 = executed(noRequests.r.outcome.run, 1).summary!;
    assert.equal(s1.numericVisits(), 0);
    // Another delivery of c is the same Set: the same items.
    const again = make(set(EXPANDED_TY), [...SELECTED, SELECTED[3]!].map(([id, delta, margin, rel]) =>
      [["left", [["delta", N(delta)], ["id", T(id)], ["margin", N(margin)], ["relative", some(N(rel))]]], ["value", N(rel)]]));
    const a = itemsOf(retain(readingsInputs(keysOf("all", "empty"), again)));
    const b = itemsOf(retain(readingsInputs(keysOf("all", "empty"), expandedOf(ALL6))));
    assert.deepEqual([a.answer, a.basis], [b.answer, b.basis]);
  });
});

// ---------------------------------------------------------------------------------------------
// §20, items, and §5 with all six reducers

const ITEM_TY = record(["amount", num], ["item", text], ["rank", num], ["tag", text]);
const ITEM_ROW_T = rec(["amount", "01"], ["item", "02"], ["rank", "01"], ["tag", "02"]);
const ITEM_T = ar("0d", ITEM_ROW_T);
const itemRow = (item: string, tag: string, rank: number, amount: Q) => [["amount", N(amount)], ["item", T(item)], ["rank", N(q(rank))], ["tag", T(tag)]];
const ROWS5 = [itemRow("x", "a", 3, q(1, 2)), itemRow("x", "b", 3, q(-1)), itemRow("x", "c", 1, q(1, 2)), itemRow("y", "d", 0, q(0)), itemRow("w", "e", 9, q(5))];
const ITEMS = make(set(ITEM_TY), [...ROWS5, ROWS5[1]]);
const MIXED = [["total", ar(tx("sum"), fld("rank"))], ["n", ar(tx("count"))],
  ["avg", ar(tx("mean"), X.bin("sub", X.literal("01", numP(q(0))), fld("amount")))]] as const;
const ORDER = ar(ar(fld("rank"), tx("desc")));
const SIX_T = ar("0d", rec(["amounts", ar("0d", "01")], ["avg", ar("0b", "01")], ["key", "02"], ["listed", ar("0c", "01")], ["n", "01"], ["total", ar("0b", "01")],
  ["winner", ar("0b", ITEM_ROW_T)]));
const ALL_SIX = [["n", ar(tx("count"))], ["amounts", ar(tx("collect"), fld("amount"))], ["listed", ar(tx("list"), fld("amount"), ORDER)],
  ["winner", ar(tx("first"), ORDER)], ["total", ar(tx("sum"), fld("amount"))], ["avg", ar(tx("mean"), fld("amount"))]] as const;
const ITEMS_P = clean(program({
  params: [decl.param("K", "relation", ar("0d", KEY_TEXT_T)), decl.param("W", "relation", ar("0d", KEY_TEXT_T)), decl.param("A", "relation", ITEM_T)],
  instructions: [
    decl.ins("whole", summarize(opd("K"), opd("A"), fld("item"), MEANS(fld("amount")))),
    decl.ins("proj", I_.project(opd("A"), X.record(["amount", fld("amount")], ["item", fld("item")]))),
    decl.ins("after", summarize(opd("K"), opd("proj", "rows"), fld("item"), MEANS(fld("amount")))),
    decl.ins("mixed", summarize(opd("W"), opd("A"), fld("item"), MIXED)),
    decl.ins("all6", summarize(opd("K"), opd("A"), fld("item"), ALL_SIX)),
  ],
  outputs: [decl.out("whole", OUT_T, opd("whole", "rows")), decl.out("after", OUT_T, opd("after", "rows")), decl.out("mixed", OUT_T, opd("mixed", "rows")),
    decl.out("all6", SIX_T, opd("all6", "rows"))],
}));
const ITEMS_INPUTS: RetainInputs = {
  selection: () => selectionOf(ITEMS_P, []), args: () => [["K", keysOf("x", "y", "z")], ["W", keysOf("w", "x", "y", "z")], ["A", ITEMS]],
  answers: ["whole", "after", "mixed", "all6"], table: () => [],
};

describe("relations.md §20 items and §5 with all six reducers in one program", () => {
  test("whole rows, after projection, two different expressions and all six reducers; execution and calculation; offline", () => {
    const p = retain(ITEMS_INPUTS);
    assert.ok(p.r.outcome.ok);
    const run = p.r.outcome.run;
    const [whole, after, mixed, all6] = runResults(run);
    assert.deepEqual(digest(whole!.value), [99, "349f9c3d165fd637c42a760cd225736d26bab862ef5203610118fc24a1079ae8"]);
    assert.deepEqual(digest(after!.value), [99, "32034c4469de941c73a2a17f2eb6b23f70d3253d97667364ba5c7727d39bc628"]);
    assert.deepEqual(digest(mixed!.value), [113, "79457ee4d64e511a971bc367970706f55cc772e011365863d1d9c125a48228cd"]);
    assert.equal(enc(whole!.value), outs(out(null, "z", 0, null), out(q(0), "x", 3, q(0)), out(q(0), "y", 1, q(0))));
    assert.equal(enc(after!.value), outs(out(null, "z", 0, null), out(q(-1, 4), "x", 2, q(-1, 2)), out(q(0), "y", 1, q(0))));
    assert.equal(enc(mixed!.value), outs(out(null, "z", 0, null), out(q(-5), "w", 1, q(9)), out(q(0), "x", 3, q(7)), out(q(0), "y", 1, q(0))));
    // §5's table, by hand; rows z, x, y by amounts.
    const SIX_TY = record(["amounts", set(num)], ["avg", option(num)], ["key", text], ["listed", list(num)], ["n", num], ["total", option(num)],
      ["winner", option(ITEM_TY)]);
    const sixRow = (amounts: Q[], avg: Q | null, key: string, listed: Q[], n: number, total: Q | null, winner: unknown) =>
      [["amounts", amounts.map(N)], ["avg", optN(avg)], ["key", T(key)], ["listed", listed.map(N)], ["n", N(q(n))], ["total", optN(total)],
        ["winner", winner === null ? none : some(winner)]];
    assert.equal(enc(all6!.value), enc(make(set(SIX_TY), [
      sixRow([], null, "z", [], 0, null, null),
      sixRow([q(-1), q(1, 2)], q(0), "x", [q(-1), q(1, 2), q(1, 2)], 3, q(0), ROWS5[1]),
      sixRow([q(0)], q(0), "y", [q(0)], 1, q(0), ROWS5[3]),
    ])));
    const x = itemsOf(p);
    const calc = calculated(x.basis, graphOf(ITEMS_P, []));
    const paths: [SummaryRun, SummaryRun, OperationLinks, SummaryRun, SummaryRun][] = [
      [executed(run, 0).summary!, executed(run, 2).summary!, executed(run, 1).operation!.links(), executed(run, 3).summary!, executed(run, 4).summary!],
      [calcSummary(calc, 0, 0), calcSummary(calc, 0, 2), calcLinks(calc, 0, 1), calcSummary(calc, 0, 3), calcSummary(calc, 0, 4)],
    ];
    for (const [w, a, proj, m, s6] of paths) {
      assert.deepEqual(groupsOf(w), [[2, []], [0, [0, 2, 3]], [1, [1]]]);
      assert.deepEqual(groupsOf(a), [[2, []], [0, [0, 2]], [1, [1]]]);
      assert.ok(proj.kind === "project");
      // (−1,x) from b, (0,y) from d, (1/2,x) from c and a, (5,w) from w.
      assert.deepEqual(proj.contributors, [[0], [1], [2, 3], [4]]);
      assert.deepEqual(a.group(1).map((g) => proj.contributors[g]), [[0], [2, 3]]);
      assert.deepEqual(groupsOf(m), [[3, []], [0, [4]], [1, [0, 2, 3]], [2, [1]]]);
      assert.deepEqual(groupsOf(s6), [[2, []], [0, [0, 2, 3]], [1, [1]]]);
      assert.deepEqual(s6.reducerTags(), ["count", "collect", "list", "first", "sum", "mean"]);
      assert.deepEqual([s6.ordering(1, 2), s6.winner(1, 3), s6.producers(1, 1, 0), s6.producers(1, 1, 1), s6.winner(0, 3)], [[0, 3, 2], 0, [0], [2, 3], null]);
      // Numeric visits: whole 2 × 4, after 2 × 3, mixed 2 × 5, all six 2 × 4.
      assert.deepEqual([w.numericVisits(), a.numericVisits(), m.numericVisits(), s6.numericVisits()], [8, 6, 10, 8]);
    }
    assert.equal(verifyNoStore(x, ITEMS_INPUTS), true);
  });
});

// ---------------------------------------------------------------------------------------------
// A child Tally called twice on different credits, and a summary fed by a selected call port

const TALLY_IFACE = iface(PARAMS, [], [port("mappings", MEAN_T), port("sources", MEAN_T), port("eligible", OFFERS_T), port("evidence", DISTINCT_T)]);
const tallyCall = (credit: string) => call("tally", [arg("requests", "relation", opd("requests")), arg("offers", "relation", opd("offers")),
  arg("credit", "value", credit)], [], ["sources", "evidence"]);
const TWICE = clean(program({
  params: PARAMS, imports: [imp("tally", sha(TALLY), TALLY_IFACE)],
  instructions: [
    decl.ins("a", tallyCall(X.literal("01", numP(q(1))))),
    decl.ins("b", tallyCall(X.literal("01", numP(q(1, 2))))),
    decl.ins("fed", summarize(opd("requests"), opd("a", "evidence"), fld("key"), REDUCERS)),
  ],
  outputs: [decl.out("ka", MEAN_T, opd("a", "sources")), decl.out("kb", MEAN_T, opd("b", "sources")), decl.out("fed", MEAN_T, opd("fed", "rows"))],
}));

describe("a child Tally called twice on different credits; a summary fed by a selected port", () => {
  test("separate instances with their own sums and means; the port's rows trace back into the first call; calculation; offline", () => {
    const o: RetainInputs = {
      selection: () => selectionOf(TWICE, [TALLY]), args: () => tallyArgs({ requests: ["t"], mask: 7, credit: CREDITS[2]! }),
      answers: ["ka", "kb", "fed"], table: () => [],
    };
    const p = retain(o);
    assert.ok(p.r.outcome.ok);
    const run = p.r.outcome.run;
    const one = model({ requests: ["t"], mask: 7, credit: q(1) });
    const half = model({ requests: ["t"], mask: 7, credit: q(1, 2) });
    const last = model({ requests: ["t"], mask: 7, credit: CREDITS[2]! });
    assert.deepEqual(runResults(run).map((r) => enc(r.value)), [one.sources.hex, half.sources.hex, last.sources.hex]);
    assert.equal(enc(runResults(run)[2]!.value), outs2(last));
    const a = runCall(run, 0, 0);
    const b = runCall(run, 0, 1);
    assert.ok(a.executed && b.executed);
    assert.notEqual(a.child, b.child);
    // Each instance ran its own two summaries; the port value is the child's distinct result.
    for (const [child, m] of [[a.child, one], [b.child, half]] as const) {
      const s = runInstanceInstruction(run, child, 2);
      assert.ok(s.executed && s.summary !== null);
      assert.deepEqual(groupsOf(s.summary), [[0, [0, 1]]]);
      assert.equal(enc(s.value), m.sources.hex);
      assert.equal(s.summary.numericVisits(), 4);
    }
    const fed = executed(run, 2).summary!;
    assert.equal(fed.input, a.ports[1]!.value);
    assert.equal(enc(fed.input), one.distinctHex);
    const aDistinct = runInstanceInstruction(run, a.child, 0);
    assert.ok(aDistinct.executed);
    assert.equal(aDistinct.value, a.ports[1]!.value);
    const al = aDistinct.operation!.links();
    assert.ok(al.kind === "project");
    // fed's group [0, 1] at t follows through the port to a's distinct and to offers [0, 2] and [1].
    assert.deepEqual(fed.group(0).map((g) => al.contributors[g]), [[0, 2], [1]]);
    // The calculation of the Basis alone.
    const x = itemsOf(p);
    const calc = calculated(x.basis, graphOf(TWICE, [TALLY]));
    const ca = calculationInstruction(calc, 0, 0);
    const cb = calculationInstruction(calc, 0, 1);
    assert.ok(ca.executed && ca.operation === "call" && cb.executed && cb.operation === "call");
    assert.notEqual(ca.child, cb.child);
    for (const [child, m, credit] of [[ca.child, one, q(1)], [cb.child, half, q(1, 2)]] as const) {
      const s = calcSummary(calc, child, 2);
      assert.equal(enc(s.result), m.sources.hex);
      const c = calculationArgument(calc, child, 2);
      assert.ok(c.present);
      assert.equal(enc(c.value), creditHex(credit));
    }
    const cfed = calcSummary(calc, 0, 2);
    assert.equal(cfed.input, ca.ports[1]);
    // The child's selected results are sources then evidence: evidence is selected result 1.
    assert.equal(calculationResult(calc, ca.child, 1).value, ca.ports[1]);
    const cl = calcLinks(calc, ca.child, 0);
    assert.ok(cl.kind === "project");
    assert.deepEqual(cfed.group(0).map((g) => cl.contributors[g]), [[0, 2], [1]]);
    assert.equal(verifyNoStore(x, o), true);
  });
});

/** The parent's own fed summary at the last credit: Some(2⁻⁶¹), t, 2, Some(2⁻⁶⁰), by hand. */
function outs2(m: ReturnType<typeof model>): string {
  const r = m.sources.rows[0]!;
  assert.deepEqual([r.avg, r.total], [q(1n, 1n << 61n), q(1n, 1n << 60n)]);
  return m.sources.hex;
}
