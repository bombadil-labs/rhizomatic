// Slice 3.50 (docs/alg2/3-50-ordered-choices.md), evidence 3 and 4 on supplied rows: list and first
// beside count, collect, sum and mean in relations §5, order variants, repeated and reversed
// delivery, typed orders where CBOR order disagrees, Options, tuples and compound values, static
// faults, inspection and misuse.
//
// Derivation of relations §5. A's fields in name order are amount, item, rank, tag, so whole-row
// order compares amount first: positions 0 (−1,x,3,b), 1 (0,y,0,d), 2 (1/2,x,1,c), 3 (1/2,x,3,a),
// 4 (5,w,9,e); c precedes a by rank 1 < 3. K = {x,y,z} at 0, 1, 2. x's group is [0,2,3], y's [1],
// z's empty; w is unrequested. Rank descending ties b and a at 3; the whole row puts b (0) first:
// [0,3,2], list(amount) = [−1,1/2,1/2], first = b. The empty order keeps [0,2,3]: b,c,a. Rank desc
// then tag asc: [3,0,2]: a,b,c. Result rows order by count first: z (0), y (1), x (3).

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  checkSummary, compareValues, ExpressionWork, makeValue, runSummary, SummaryRun, summaryType, ValueWork,
  type Binding, type CheckedSummary, type ParameterDeclaration, type Value, type ValueType,
} from "../src/value.ts";

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const N = (n: bigint | number, d: bigint | number = 1n): Target => ({ kind: "number", numerator: BigInt(n), denominator: BigInt(d) });
const T = (value: string): Target => ({ kind: "text", value });
const B = (value: boolean): Target => ({ kind: "bool", value });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
type X = unknown[];
const row: X = ["row"];
const field = (e: unknown, s: string | number): X => ["field", e, s];
const param = (n: string): X => ["param", n];
const COUNT = ["count"];
const collectOf = (v: unknown): X => ["collect", v];
const sumOf = (v: unknown): X => ["sum", v];
const meanOf = (v: unknown): X => ["mean", v];
const listOf = (v: unknown, order: unknown): X => ["list", v, order];
const firstOf = (order: unknown): X => ["first", order];
const summarize = (k: string, a: string, e: unknown, reducers: unknown): X => ["summarize", [k], [a], e, reducers];
const same = (a: Value, b: Value, m?: string) => assert.deepEqual(compareValues(a, b), { ok: true, order: "equal" }, m);
const checked = (item: unknown, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedSummary => {
  const r = checkSummary(item, params, m);
  assert.ok(r.ok, "the summary checks");
  return r.summary;
};
const invalid = (item: unknown, params: readonly ParameterDeclaration[], m?: string) =>
  assert.deepEqual(checkSummary(item, params), { ok: false, reason: "invalid-program" }, m);
const ran = (s: CheckedSummary, b: readonly Binding[], m?: ExpressionWork): SummaryRun => {
  const r = runSummary(s, b, m);
  assert.ok(r.ok, "the run succeeds");
  return r.run;
};

// ---------------------------------------------------------------------------------------------
// relations §5

const ROW = record(["amount", num], ["item", text], ["rank", num], ["tag", text]);
const KT = record(["key", text]);
const DECLS: ParameterDeclaration[] = [["K", "relation", set(KT)], ["A", "relation", set(ROW)]];
const r5 = (item: string, tag: string, rank: number, amount: Target) => [["amount", amount], ["item", T(item)], ["rank", N(rank)], ["tag", T(tag)]];
/** The result position of the request at K position k, by the run's own request links. */
const xAt = (r: SummaryRun, k = 0) => [0, 1, 2].find((j) => r.request(j) === k)!;
const ROWS = [r5("x", "a", 3, N(1, 2)), r5("x", "b", 3, N(-1)), r5("x", "c", 1, N(1, 2)), r5("y", "d", 0, N(0)), r5("w", "e", 9, N(5))];
const A5 = make(set(ROW), ROWS);
const K5 = make(set(KT), [[["key", T("x")]], [["key", T("y")]], [["key", T("z")]]]);
const RANK_DESC: X = [[field(row, "rank"), "desc"]];
const SIX: [string, X][] = [
  ["count", COUNT], ["set", collectOf(field(row, "amount"))], ["list", listOf(field(row, "amount"), RANK_DESC)], ["first", firstOf(RANK_DESC)],
  ["sum", sumOf(field(row, "amount"))], ["mean", meanOf(field(row, "amount"))],
];
const BY_ITEM = field(row, "item");
const OUT = record(["count", num], ["first", option(ROW)], ["key", text], ["list", list(num)], ["mean", option(num)], ["set", set(num)], ["sum", option(num)]);
const rowOf = (item: string, tag: string, rank: number, amount: Target) => r5(item, tag, rank, amount);
const out = (count: number, first: unknown, key: string, l: Target[], mean: unknown, s: Target[], sum: unknown) =>
  [["count", N(count)], ["first", first], ["key", T(key)], ["list", l], ["mean", mean], ["set", s], ["sum", sum]];

describe("relations §5 with all six reducers supplied", () => {
  test("the table: x, y and z; no w; result rows z, y, x; groups, orders, winners and list producers", () => {
    const s = checked(summarize("K", "A", BY_ITEM, SIX), DECLS);
    assert.deepEqual(s.reducerTags(), ["count", "collect", "list", "first", "sum", "mean"]);
    assert.deepEqual(s.reducerDirections(), [null, null, ["desc"], ["desc"], null, null]);
    assert.deepEqual(summaryType(s), set(OUT));
    const r = ran(s, [["K", K5], ["A", A5]]);
    same(r.result, make(set(OUT), [
      out(0, none, "z", [], none, [], none),
      out(1, some(rowOf("y", "d", 0, N(0))), "y", [N(0)], some(N(0)), [N(0)], some(N(0))),
      out(3, some(rowOf("x", "b", 3, N(-1))), "x", [N(-1), N(1, 2), N(1, 2)], some(N(0)), [N(-1), N(1, 2)], some(N(0))),
    ]));
    assert.deepEqual([0, 1, 2].map((j) => r.request(j)), [2, 1, 0]);
    assert.deepEqual([0, 1, 2].map((j) => r.group(j)), [[], [1], [0, 2, 3]]);
    assert.deepEqual([r.ordering(2, 2), r.ordering(2, 3), r.winner(2, 3), r.winner(1, 3), r.winner(0, 3)], [[0, 3, 2], [0, 3, 2], 0, 1, null]);
    assert.deepEqual([0, 1, 2].map((i) => r.listProducer(2, 2, i)), [0, 3, 2]);
    assert.deepEqual([r.producers(2, 1, 0), r.producers(2, 1, 1)], [[0], [2, 3]]);
    // One descriptor per request per ordered field; three retained positions per nonempty order over x, one over y.
    assert.deepEqual(r.orderStorage(), { descriptors: 6, positions: 8, rowVisits: 8, comparisons: r.orderStorage().comparisons });
    // x: g = 3 gives at most 3⌈log₂ 3⌉ = 6 comparisons per order; y's singleton none.
    assert.ok(r.orderStorage().comparisons <= 12);
  });

  test("order variants: empty gives b,c,a; rank desc then tag asc gives a,b,c; repeated and reversed delivery change nothing", () => {
    const tags = (r: SummaryRun) => r.ordering(xAt(r), 0).map((p) => ["b", "d", "c", "a", "e"][p]);
    const one = (order: X) => ran(checked(summarize("K", "A", BY_ITEM, [["f", firstOf(order)]]), DECLS), [["K", K5], ["A", A5]]);
    assert.deepEqual(tags(one([])), ["b", "c", "a"]);
    assert.deepEqual(tags(one([[field(row, "rank"), "desc"], [field(row, "tag"), "asc"]])), ["a", "b", "c"]);
    // The b row twice and the rows reversed: the same Set, the same result and links.
    const twice = make(set(ROW), [...ROWS, ROWS[1]!].reverse());
    same(twice, A5);
    const s = checked(summarize("K", "A", BY_ITEM, SIX), DECLS);
    const a = ran(s, [["K", K5], ["A", A5]]);
    const b = ran(s, [["A", twice], ["K", K5]]);
    same(a.result, b.result);
    assert.deepEqual([b.ordering(2, 2), b.winner(2, 3)], [a.ordering(2, 2), a.winner(2, 3)]);
    // Projecting to (item, amount) first: x count 2, sum −1/2, mean −1/4.
    const P = record(["amount", num], ["item", text]);
    const projected = make(set(P), ROWS.map((x) => [x[1], x[0]]));
    const p = ran(checked(summarize("K", "A", BY_ITEM, [["c", COUNT], ["s", sumOf(field(row, "amount"))], ["m", meanOf(field(row, "amount"))]]),
      [["K", "relation", set(KT)], ["A", "relation", set(P)]]), [["K", K5], ["A", projected]]);
    same(p.result, make(set(record(["c", num], ["key", text], ["m", option(num)], ["s", option(num)])), [
      [["c", N(0)], ["key", T("z")], ["m", none], ["s", none]], [["c", N(1)], ["key", T("y")], ["m", some(N(0))], ["s", some(N(0))]],
      [["c", N(2)], ["key", T("x")], ["m", some(N(-1, 4))], ["s", some(N(-1, 2))]],
    ]));
  });

  test("work: 58 executed occurrences, none on w's unrequested row; x's orders need two comparisons each", () => {
    // E (field, row) on all five rows: 10. Over x's three rows and y's one: collect 2, list V 2 and its
    // term 2, first's term 2, sum 2, mean 2: 12 per row, 48. Count runs no term.
    const m = new ExpressionWork();
    const r = ran(checked(summarize("K", "A", BY_ITEM, SIX), DECLS), [["K", K5], ["A", A5]], m);
    assert.equal(m.executed, 58);
    // x by rank desc: the stable merge sort of offsets [b, c, a] compares c with a, then b with a (a tie
    // broken by the whole row), then appends c: two per order, none for y's singleton.
    assert.equal(r.orderStorage().comparisons, 4);
  });

  test("with no reducers the result is the three requested keys", () => {
    same(ran(checked(summarize("K", "A", BY_ITEM, []), DECLS), [["K", K5], ["A", A5]]).result, K5);
  });
});

// ---------------------------------------------------------------------------------------------
// Typed orders, Options, tuples, compound values

const V = record(["n", num], ["t", text], ["o", option(num)]);
const VDECLS: ParameterDeclaration[] = [["K", "relation", set(record(["key", bool]))], ["A", "relation", set(V)]];
const KTRUE = make(set(record(["key", bool])), [[["key", B(true)]]]);
const vRow = (n: Target, t: string, o: unknown) => [["n", n], ["t", T(t)], ["o", o]];
const LIT_TRUE: X = ["literal", make(bool, B(true))];

describe("typed orders, where CBOR order disagrees", () => {
  // Rows in whole-row order: n first. −1 < 1/2 < 1 by value, though CBOR puts the negative integer last.
  const rows = [vRow(N(1, 2), "b", some(N(-1))), vRow(N(-1), "aa", none), vRow(N(1), "ab", some(N(2)))];
  const A = make(set(V), rows);
  // Positions: 0 (−1,aa,None), 1 (1/2,b,Some −1), 2 (1,ab,Some 2).
  const run = (order: X) => ran(checked(summarize("K", "A", LIT_TRUE, [["f", firstOf(order)], ["l", listOf(field(row, "t"), order)]]), VDECLS),
    [["K", KTRUE], ["A", A]]);
  test("a negative Number, Texts of different lengths and an Option: ascending and descending", () => {
    assert.deepEqual(run([[field(row, "n"), "desc"]]).ordering(0, 0), [2, 1, 0]);
    // Text by UTF-8 octets: aa < ab < b, though CBOR length prefixes put b first.
    assert.deepEqual(run([[field(row, "t"), "asc"]]).ordering(0, 0), [0, 2, 1]);
    assert.deepEqual(run([[field(row, "t"), "desc"]]).ordering(0, 1), [1, 2, 0]);
    // None first, then Some by contents.
    assert.deepEqual(run([[field(row, "o"), "asc"]]).ordering(0, 0), [0, 1, 2]);
    assert.deepEqual(run([[field(row, "o"), "desc"]]).ordering(0, 0), [2, 1, 0]);
    // A tuple term and a repeated term: (o present?, t) on the record, then t again.
    const isSome: X = ["case", field(row, "o"), ["literal", make(bool, B(false))], "v", ["literal", make(bool, B(true))]];
    assert.deepEqual(run([[["tuple", [isSome, field(row, "t")]], "desc"], [field(row, "t"), "asc"]]).ordering(0, 0), [1, 2, 0]);
    // The whole-row tie break stays ascending after a descending term that ties everything.
    assert.deepEqual(run([[LIT_TRUE, "desc"]]).ordering(0, 0), [0, 1, 2]);
    // A compound V: the whole row in each list position, equal values kept apart.
    const r = ran(checked(summarize("K", "A", LIT_TRUE, [["l", listOf(["record", [["one", LIT_TRUE]]], [])]]), VDECLS), [["K", KTRUE], ["A", A]]);
    same(r.resultRow(0), make(record(["key", bool], ["l", list(record(["one", bool]))]), [["key", B(true)], ["l", [[["one", B(true)]], [["one", B(true)]], [["one", B(true)]]]]]));
    assert.deepEqual([0, 1, 2].map((i) => r.listProducer(0, 0, i)), [0, 1, 2]);
  });

  test("a parameter read only in a later term is demanded and bound; an empty reducer name and one relation in both roles", () => {
    const decls: ParameterDeclaration[] = [...VDECLS, ["p", "value", num]];
    const s = checked(summarize("K", "A", LIT_TRUE, [["", firstOf([[field(row, "t"), "asc"], [param("p"), "asc"]])]]), decls);
    assert.deepEqual(runSummary(s, [["K", KTRUE], ["A", A]]), { ok: false, reason: "invalid-binding" });
    assert.equal(ran(s, [["K", KTRUE], ["A", A], ["p", make(num, N(1))]]).winner(0, 0), 0);
    // K in both roles: the winner of each key's singleton group is that row.
    const self = ran(checked(summarize("K", "K", field(row, "key"), [["w", firstOf([])], ["l", listOf(field(row, "key"), [[field(row, "key"), "desc"]])]]),
      [["K", "relation", set(record(["key", bool]))]]), [["K", make(set(record(["key", bool])), [[["key", B(false)]], [["key", B(true)]]])]]);
    assert.deepEqual([self.winner(0, 0), self.winner(1, 0), self.listProducer(1, 1, 0)], [0, 1, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// Static faults and controls

describe("static faults", () => {
  const item = (reducers: unknown) => summarize("K", "A", BY_ITEM, reducers);
  test("missing order, extra operand, non-array order, wrong pair length, bad direction, bad field, type fault, leaked binder", () => {
    for (const bad of [
      ["list", field(row, "amount")], ["first"], ["first", RANK_DESC, RANK_DESC], ["list", field(row, "amount"), RANK_DESC, RANK_DESC],
      ["first", "asc"], ["first", [[field(row, "rank")]]], ["first", [[field(row, "rank"), "desc", "asc"]]], ["first", [[field(row, "rank"), "DESC"]]],
      ["first", [[field(row, "rank"), ""]]], ["first", [[field(row, "rank"), true]]], ["first", [field(row, "rank")]], ["first", [[field(row, "first"), "asc"]]],
      ["first", [[["eq", field(row, "rank"), ["literal", make(text, T("3"))]], "asc"]]], ["first", [[["local", "pick"], "asc"]]],
      ["list", field(row, "nosuch"), []], ["list", ["param", "A"], []], ["first", [[param("A"), "asc"]]],
    ]) invalid(item([["f", bad]]), DECLS, JSON.stringify(bad));
    // A binder of V does not reach the order, nor a binder of one term the next.
    const caseV: X = ["case", ["some", field(row, "rank")], field(row, "rank"), "v", ["local", "v"]];
    invalid(item([["f", listOf(caseV, [[["local", "v"], "asc"]])]]), DECLS);
    invalid(item([["f", firstOf([[caseV, "asc"], [["local", "v"], "asc"]])]]), DECLS);
    assert.ok(checkSummary(item([["f", listOf(caseV, [[caseV, "asc"]])]]), DECLS).ok);
    // Names: repeated, "key", after the entries; the first fault decides in declaration order.
    invalid(item([["f", firstOf([])], ["f", listOf(field(row, "amount"), [])]]), DECLS);
    invalid(item([["key", firstOf([])]]), DECLS);
    invalid(item([["f", firstOf([[field(row, "nosuch"), "asc"]])], ["g", ["list", field(row, "amount")]]]), DECLS);
    // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix reads its
    // operands now, and these are not expressions. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): occurrence
    // reads its operands too. Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes
    // selection that kept the stop is a valid order term, so a later fault after it is reached.
    invalid(item([["f", firstOf([[["prefix", T("a"), T("a")], "asc"]])]]), DECLS);
    invalid(item([["f", firstOf([[["occurrence", T("a"), T("a")], "asc"]])]]), DECLS);
    const MEDIA = ["field", ["literal", make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array() })], "media"];
    assert.ok(checkSummary(item([["f", firstOf([[MEDIA, "asc"]])]]), DECLS).ok);
    invalid(item([["f", firstOf([[MEDIA, "asc"]])], ["g", ["first"]]]), DECLS);
    invalid(item([["g", ["first"]], ["f", firstOf([[MEDIA, "asc"]])]]), DECLS);
    invalid(item([["f", firstOf([[["field", MEDIA[1], "contents"], "asc"]])]]), DECLS);
  });

  test("controls: an empty order, a repeated pair and the whole row as a term check; a constant prefix leaves every winner", () => {
    const base = ran(checked(item([["f", firstOf(RANK_DESC)]]), DECLS), [["K", K5], ["A", A5]]);
    for (const order of [[...RANK_DESC, ...RANK_DESC], [[LIT_TRUE, "asc"], ...RANK_DESC]]) {
      const r = ran(checked(item([["f", firstOf(order)]]), DECLS), [["K", K5], ["A", A5]]);
      same(r.result, base.result);
      assert.deepEqual(r.ordering(xAt(r), 0), base.ordering(xAt(base), 0));
    }
    const whole = ran(checked(item([["f", firstOf([[row, "asc"]])]]), DECLS), [["K", K5], ["A", A5]]);
    assert.deepEqual(whole.ordering(xAt(whole), 0), [0, 2, 3]);
  });

  test("each syntax array is read once: shape, entries and directions through counting proxies", () => {
    const reads = new Map<string, number>();
    const watch = <T extends object>(name: string, x: T): T => new Proxy(x, {
      get(t, k, r) {
        if (typeof k === "string") reads.set(`${name}.${k}`, (reads.get(`${name}.${k}`) ?? 0) + 1);
        return Reflect.get(t, k, r);
      },
    });
    const pair = watch("pair", [field(row, "rank"), "desc"]);
    const order = watch("order", [pair]);
    const reducer = watch("reducer", ["first", order]);
    assert.ok(checkSummary(item([["f", reducer]]), DECLS).ok);
    for (const k of ["order.length", "order.0", "pair.length", "pair.0", "pair.1", "reducer.length", "reducer.0", "reducer.1"]) assert.equal(reads.get(k), 1, k);
  });

  test("type and depth: a result type at the node limit, 128 levels and one past each, checked before the order is read", () => {
    // first over rows of R: 3 + levels(R) levels. A row of 125 levels fits exactly with the outer Set, record and Option.
    const deep = (levels: number): Ty => {
      let t: Ty = bool;
      for (let i = 1; i < levels - 1; i += 1) t = option(t);
      return record(["v", t]);
    };
    const at = (levels: number) => [["K", "relation", set(record(["key", bool]))], ["A", "relation", set(deep(levels))]] as ParameterDeclaration[];
    const poison = new Proxy([], { get() { throw new Error("the order was read"); } });
    assert.ok(checkSummary(summarize("K", "A", LIT_TRUE, [["f", firstOf([])]]), at(125)).ok);
    assert.throws(() => checkSummary(summarize("K", "A", LIT_TRUE, [["f", firstOf(poison)]]), at(126)), ExecutionLimit);
    // list of a U of 125 levels fits; 126 stops before its order.
    const deepV = (levels: number): X => {
      let e: X = LIT_TRUE;
      for (let i = 1; i < levels; i += 1) e = ["some", e];
      return e;
    };
    assert.ok(checkSummary(summarize("K", "A", LIT_TRUE, [["l", listOf(deepV(125), [])]]), at(3)).ok);
    assert.throws(() => checkSummary(summarize("K", "A", LIT_TRUE, [["l", listOf(deepV(126), poison)]]), at(3)), ExecutionLimit);
    // The fitting 125-level first runs on an empty A: None.
    const s125 = checkSummary(summarize("K", "A", LIT_TRUE, [["f", firstOf([])]]), at(125));
    assert.ok(s125.ok);
    const e = runSummary(s125.summary, [["K", KTRUE], ["A", make(set(deep(125)), [])]]);
    assert.ok(e.ok);
    assert.equal(e.run.winner(0, 0), null);
  });

  test("nodes: each first charges A's full row type per appearance; two fields over a wide row cross where one fits", () => {
    // K's type 3 (Set, record, Bool). A row of f Bool fields is 1 + f nodes. The result: Set, record,
    // key 1, then per first an Option and the row: 3 + n(2 + f). Two firsts at f = 32,764 cost 65,535;
    // at f = 32,765 they cost 65,537 and stop, while one first costs 32,770.
    const wide = (f: number): Ty => record(...Array.from({ length: f }, (_, i) => [`f${String(i).padStart(5, "0")}`, bool] as [string, Ty]));
    const decls = (f: number) => [["K", "relation", set(record(["key", bool]))], ["A", "relation", set(wide(f))]] as ParameterDeclaration[];
    const two = [["a", firstOf([])], ["b", firstOf([])]];
    assert.ok(checkSummary(summarize("K", "A", LIT_TRUE, two), decls(32764)).ok);
    // The second appearance is charged before its order is read: a poisoned order is never touched.
    const poison = new Proxy([], { get() { throw new Error("the order was read"); } });
    assert.throws(() => checkSummary(summarize("K", "A", LIT_TRUE, [["a", firstOf([])], ["b", firstOf(poison)]]), decls(32765)), ExecutionLimit);
    assert.ok(checkSummary(summarize("K", "A", LIT_TRUE, [["a", firstOf([])]]), decls(32765)).ok);
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection and misuse

describe("inspection and misuse", () => {
  const s = checked(summarize("K", "A", BY_ITEM, SIX), DECLS);
  const r = ran(s, [["K", K5], ["A", A5]]);
  test("checks in order: result position, reducer position, tag, then list position; RangeError and TypeError", () => {
    assert.throws(() => r.ordering(3, 2), RangeError);
    assert.throws(() => r.ordering(-1, 99), RangeError);
    assert.throws(() => r.ordering(0, 6), RangeError);
    assert.throws(() => r.ordering(9, 1), RangeError);
    assert.throws(() => r.ordering(0, 1), TypeError);
    assert.throws(() => r.winner(0, 2), TypeError);
    assert.throws(() => r.listProducer(2, 3, 0), TypeError);
    assert.throws(() => r.listProducer(2, 3, 99), TypeError);
    assert.throws(() => r.listProducer(2, 2, 3), RangeError);
    assert.throws(() => r.listProducer(0, 2, 0), RangeError);
    assert.throws(() => r.listProducer(2, 2, 1.5), RangeError);
    assert.throws(() => r.producers(2, 2, 0), TypeError);
  });
  test("fresh arrays; forged and proxied handles throw TypeError", () => {
    const a = r.ordering(2, 2);
    a.push(99);
    a[0] = 7;
    assert.deepEqual(r.ordering(2, 2), [0, 3, 2]);
    const g = r.ordering(1, 3);
    g.pop();
    assert.deepEqual(r.ordering(1, 3), [1]);
    for (const m of ["ordering", "winner", "listProducer", "orderStorage"] as const) {
      assert.throws(() => (SummaryRun.prototype[m] as (...x: number[]) => unknown).call({}, 0, 0, 0), TypeError, m);
      assert.throws(() => (SummaryRun.prototype[m] as (...x: number[]) => unknown).call(new Proxy(r, {}), 0, 0, 0), TypeError, m);
    }
    assert.throws(() => s.reducerDirections.call({}), TypeError);
  });
  test("a reused meter accumulates; each run gets fresh allowances", () => {
    const m = new ExpressionWork();
    ran(s, [["K", K5], ["A", A5]], m);
    const once = m.executed;
    ran(s, [["K", K5], ["A", A5]], m);
    assert.equal(m.executed, 2 * once);
  });
});

describe("fresh process loads", () => {
  test("each changed source module loaded first keeps the summary and program boundaries", () => {
    for (const first of ["value", "internal/program", "program", "calculation", "internal/calculation"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { SummaryRun, checkSummary } = await load("value");
        for (const m of ["ordering", "winner", "listProducer", "orderStorage"]) assert.throws(() => SummaryRun.prototype[m].call({}, 0, 0, 0), TypeError);
        const r = checkSummary(["summarize", ["K"], ["K"], ["field", ["row"], "key"], [["f", ["first", []]]]],
          [["K", "relation", { kind: "set", of: { kind: "record", fields: [["key", { kind: "bool" }]] } }]]);
        assert.equal(r.ok, true);
        assert.deepEqual(r.summary.reducerDirections(), [[]]);
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});
