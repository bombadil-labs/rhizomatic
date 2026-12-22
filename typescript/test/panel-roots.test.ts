// Slice 3.53 (docs/alg2/3-53-panel-items.md), evidence 3: the other roots of item links in
// vectors/alg2/replay.md §30, "Other roots of item links", and the brief's controls. Every expected
// collection, path, link and null below is derived by hand beside the assertion, before any witness
// call, from chapter 01 order and the written syntax.
//
// Match and attach (hand). Left rows x = a, b; right rows x = a, c, d. The left key
// Set(Text, [row.x, row.x]) gives {a} and {b}, both items to element 0, the miss at b included. The
// right key Set(Text, [row.x]) gives {a}, {c}, {d}, one item each, even with the left relation empty.
// present keeps a (left 0); absent keeps b (left 1). attach gives Some(right 0) at a and None at b.
//
// The summary control (hand, §30). board gains pick = first by W desc, then List(Text, [B, A]) asc;
// ships = sum of if(W, 1, 0); share = mean of the same, with W = member(ship, Set(Text, [A, B])).
// Declaration order: unique 0, line 1, count 2, pick 3, ships 4, share 5; field order count, key,
// line, pick, share, ships, unique. Mixed group {K,L}: both W are true; pair 0 has [B, A] =
// [block, ship], pair 2 [ship, block], so pair 0 wins and pair 2 is the losing alternative, ships
// Some(2), share Some(1). W's Set is {block, ship}: ship (element 1) from item 0 at pair 0 (A ship)
// and item 1 at pair 2 (B ship). {K}: pair 1 alone, W's Set {ship} from both items, Some(1) twice.
// {L}: None three times. With variant 1 only pair 1 is requested: pairs 0 and 2 keep grouping links
// and give null for every pick term and numeric term.
//
// Forms (hand). A summary over A = {x: a}, {x: b} groups by a record with fields in name order:
// c = if(eq(row.x, "a"), Set(Text, [row.x]), Set(Text, [row.x, row.x])); d = case(some(row.x),
// Set(Text, []), b, Set(Text, [local b, local b])); e = Set(Text, []); f and g = the same host
// array Set(Text, [row.x]); h = param s, an equal Set(Text) {a} with no constructor. Sites in
// preorder: c's then [1,0,1,2], c's else [1,0,1,3], d's None arm [1,1,1,2], d's Some arm
// [1,1,1,4], e [1,2,1], f [1,3,1], g [1,4,1]. Row a: then {a}, else unreached, None arm
// unreached, Some arm {a} from items 0 and 1, e reached and empty, f and g {a} each. Row b: then
// unreached, else {b} from both items.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { calculationInstruction } from "../src/calculation.ts";
import { runChild, runInstanceInstruction, runInstruction, runResults } from "../src/program.ts";
import {
  checkOperation, checkSummary, ExpressionWork, inspectGrouping, inspectItems, inspectKey, inspectOrder, inspectPredicate, inspectReducer,
  inspectValues, ItemInspection, makeValue, runOperation, runSummary, ValueWork, type OperationRun, type ParameterDeclaration, type SummaryRun,
  type Value,
} from "../src/value.ts";
import { recordField } from "../src/internal/value/row-match.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf, refusal, value } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { standalone } from "./policy-fixture.ts";
import { verifyClaim } from "./reproduce-fixture.ts";
import { claimOfItems, clean, decl, enc, fld, itemsOf, OFFER_ROW, OFFERS_T, opd, X } from "./prefer-fixture.ts";
import {
  A_, ar, argsOf, B_, BOARD_ROW, calcSites, ctor, execSites, num, panel, panelRun, REDUCERS, sha, tx, verifyPanel, type Reducer,
} from "./panel-fixture.ts";
import { text, type Ty } from "./helpers/types.ts";

const T = (s: string) => ({ kind: "text", value: s });
const rel = (...fields: [string, Ty][]): Ty => ({ kind: "set", of: { kind: "record", fields } });
const X_T = rel(["x", text]);
const rowsOf = (...xs: string[]): Value => {
  const v = makeValue(X_T, xs.map((x) => [["x", T(x)]]));
  assert.ok(v.ok);
  return v.value;
};
const V = ["field", ["row"], "x"];
const textOf = (x: string): Value => {
  const v = makeValue(text, T(x));
  assert.ok(v.ok);
  return v.value;
};
/** A supplied literal holds a checked Value. */
const litX = (x: string) => ["literal", textOf(x)];
const LEFT = ["set", text, [V, V]];
const RIGHT = ["set", text, [V]];
const setHex = (xs: readonly string[]) => standalone(ar("0d", "02"), ar(...xs.map(tx)));
const DECLS: ParameterDeclaration[] = [["L", "relation", X_T], ["R", "relation", X_T]];
const opRun = (item: unknown, left: Value, right: Value): OperationRun => {
  const c = checkOperation(item, DECLS);
  assert.ok(c.ok, "checks");
  const r = runOperation(c.operation, [["L", left], ["R", right]]);
  assert.ok(r.ok, "runs");
  return r.run;
};
const site = (ins: ItemInspection, i = 0) => [ins.site(i), ins.elements(i), ins.collection(i) === null ? null : enc(ins.collection(i)!)];

describe("§30: match, join and attach keys on supplied relations", () => {
  const L2 = rowsOf("a", "b");
  const R3 = rowsOf("a", "c", "d");
  const EMPTY = rowsOf();
  const kinds: [string, unknown][] = [
    ["present", ["match", ["L"], ["R"], LEFT, RIGHT, "present"]],
    ["absent", ["match", ["L"], ["R"], LEFT, RIGHT, "absent"]],
    ["attach", ["attach", ["L"], ["R"], LEFT, RIGHT]],
    ["join", ["join", ["L"], ["R"], LEFT, RIGHT]],
  ];
  test("both left items lead to element 0, the miss at b included; each right key has one item, c and d nobody looked up", () => {
    for (const [what, item] of kinds) {
      const r = opRun(item, L2, R3);
      for (const [i, x] of ["a", "b"].entries()) {
        const ins = inspectKey(r, "left", i);
        assert.deepEqual([ins.operation, ins.root, ins.position], [r.kind, "left", i], what);
        assert.deepEqual(site(ins), [{ path: [], kind: "set", items: 2, reached: true, elements: 1 }, [0, 0], setHex([x])], `${what} left ${x}`);
        assert.deepEqual(ins.items(0, 0), [0, 1], what);
      }
      for (const [i, x] of ["a", "c", "d"].entries()) {
        const ins = inspectKey(r, "right", i);
        assert.deepEqual(site(ins), [{ path: [], kind: "set", items: 1, reached: true, elements: 1 }, [0], setHex([x])], `${what} right ${x}`);
      }
      // Each role's own size: two left rows, three right rows.
      assert.throws(() => inspectKey(r, "left", 2), RangeError, what);
      assert.deepEqual(inspectKey(r, "right", 2).position, 2, what);
      assert.throws(() => inspectKey(r, "right", 3), RangeError, what);
    }
    // present keeps a, absent keeps b; attach is Some(a) and None.
    const links = kinds.map(([, item]) => opRun(item, L2, R3).links());
    assert.ok(links[0]!.kind === "match" && links[1]!.kind === "match" && links[2]!.kind === "attach");
    assert.deepEqual([links[0]!.kept, links[1]!.kept, links[2]!.attached], [[0], [1], [[0, 0], [1, null]]]);
  });
  test("with the left relation empty the right keys still open; the left has no position", () => {
    for (const [what, item] of kinds) {
      const r = opRun(item, EMPTY, R3);
      assert.throws(() => inspectKey(r, "left", 0), RangeError, what);
      for (const [i, x] of ["a", "c", "d"].entries()) assert.deepEqual(site(inspectKey(r, "right", i))[2], setHex([x]), what);
    }
  });
  test("distinct key expressions and a self match: the role selects the expression on one relation", () => {
    const self = opRun(["match", ["L"], ["L"], LEFT, RIGHT, "present"], L2, R3);
    assert.equal(self.input, self.rightInput);
    for (const i of [0, 1]) {
      assert.deepEqual([inspectKey(self, "left", i).site(0).items, inspectKey(self, "right", i).site(0).items], [2, 1]);
      assert.deepEqual([inspectKey(self, "left", i).root, inspectKey(self, "right", i).root], ["left", "right"]);
    }
    // Keys with no constructor have no site; a constructor deeper in the right key has its own path.
    const deep = opRun(["match", ["L"], ["R"], ["some", V], ["some", ["if", ["eq", V, litX("a")], V, V]], "present"], L2, R3);
    assert.equal(inspectKey(deep, "left", 0).count, 0);
    const nested = opRun(["join", ["L"], ["R"], ["record", [["k", RIGHT]]], ["record", [["k", ["set", text, [V, litX("z")]]]]]], L2, R3);
    assert.deepEqual(site(inspectKey(nested, "right", 1)), [{ path: [1, 0, 1], kind: "set", items: 2, reached: true, elements: 2 }, [0, 1], setHex(["c", "z"])]);
    assert.deepEqual(site(inspectKey(nested, "left", 1)), [{ path: [1, 0, 1], kind: "set", items: 1, reached: true, elements: 1 }, [0], setHex(["b"])]);
  });
});

describe("§30: a program match, on execution and on its calculated Basis", () => {
  const MATCH_P = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(decl.param("offers", "relation", OFFERS_T)), ar(), ar(),
    ar(decl.ins("m", ar(tx("match"), opd("offers"), opd("offers"), ctor("set", "02", [fld("value"), fld("value")]), ctor("set", "02", [fld("value")]), tx("present")))),
    ar(decl.out("kept", OFFERS_T, opd("m", "rows")))));
  test("offers m, n, p: left keys {ship}, {block}, {ship} from both items; right keys one item each; verifies offline", () => {
    const p = retain({ selection: () => selectionOf(MATCH_P, []), args: () => argsOf(7), answers: ["kept"], candidates: [], table: () => [] });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome as never));
    const x = itemsOf(p);
    const calc = calculated(x.basis, graphOf(MATCH_P, []));
    const e = runInstruction(p.r.outcome.run, 0);
    const c = calculationInstruction(calc, 0, 0);
    assert.ok(e.executed && e.operation !== null && c.executed && c.operation === "match");
    for (const r of [e.operation, c.run]) {
      for (const [i, v] of ["ship", "block", "ship"].entries()) {
        assert.deepEqual(site(inspectKey(r, "left", i)), [{ path: [], kind: "set", items: 2, reached: true, elements: 1 }, [0, 0], setHex([v])]);
        assert.deepEqual(site(inspectKey(r, "right", i)), [{ path: [], kind: "set", items: 1, reached: true, elements: 1 }, [0], setHex([v])]);
      }
    }
    const never = () => { throw new Error("nothing may be asked"); };
    assert.ok(verifyClaimOf(x, MATCH_P, never));
  });
});
function verifyClaimOf(x: ReturnType<typeof itemsOf>, program: string, never: () => never): boolean {
  return verifyClaim(claimOfItems(x), { selection: () => selectionOf(program, []), args: () => argsOf(7), answers: ["kept"], candidates: [], table: () => [] },
    { rosters: never, bodies: never, held: never }).r.ok;
}

// ---------------------------------------------------------------------------------------------
// The summary control

const W = (a: string, b: string) => X.bin("member", X.literal("02", tx("ship")), ctor("set", "02", [a, b]));
const ONE_OR_ZERO = X.if(W(A_, B_), X.literal("01", num(1)), X.literal("01", num(0)));
const PAIR_ROW = ar("0e", ar(ar(tx("left"), OFFER_ROW), ar(tx("right"), OFFER_ROW)));
const CONTROL: Reducer[] = [
  ["pick", ar(tx("first"), ar(ar(W(A_, B_), tx("desc")), ar(ctor("list", "02", [B_, A_]), tx("asc"))))],
  ["ships", ar(tx("sum"), ONE_OR_ZERO)],
  ["share", ar(tx("mean"), ONE_OR_ZERO)],
];
const CONTROL_ROW = ar("0e", ar(
  ar(tx("count"), "01"), ar(tx("key"), ar("0d", "07")), ar(tx("line"), ar("0c", ar("0d", "02"))), ar(tx("pick"), ar("0b", PAIR_ROW)),
  ar(tx("share"), ar("0b", "01")), ar(tx("ships"), ar("0b", "01")), ar(tx("unique"), ar("0d", ar("0d", "02")))));
const PICK = 3;
const SHIPS = 4;
const SHARE = 5;
const controlOf = (variant: 0 | 1 = 0) => panel({ variant, reducers: [...REDUCERS(), ...CONTROL], boardT: ar("0d", CONTROL_ROW) });

describe("§30: the summary control", () => {
  test("pick, ships and share: winners, losers, both order terms, W's items and the numeric terms per group; on execution and on the Basis", () => {
    const program = controlOf();
    const p = panelRun({ program });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome as never));
    const x = itemsOf(p);
    // The Answer of Panel is unchanged where the fields agree; the control's own result is checked by field.
    const calc = calculated(x.basis, graphOf(program, []));
    for (const [label, s] of [["run", execSites(p.r.outcome.run)], ["Basis", calcSites(calc)]] as const) {
      const board = s.sum(3);
      assert.deepEqual(board.reducers(), ["unique", "line", "count", "pick", "ships", "share"], label);
      // {L}, {K}, {K,L}.
      const field = (j: number, name: string) => enc(recordField(board.resultRow(j), name, new ValueWork()));
      const some = (n: number) => standalone(ar("0b", "01"), ar(num(n)));
      const none = standalone(ar("0b", "01"), ar());
      assert.deepEqual([field(0, "ships"), field(0, "share"), field(1, "ships"), field(1, "share"), field(2, "ships"), field(2, "share")],
        [none, none, some(1), some(1), some(2), some(1)], label);
      assert.deepEqual([board.winner(0, PICK), board.winner(1, PICK), board.winner(2, PICK)], [null, 1, 0], label);
      assert.deepEqual(board.ordering(2, PICK), [0, 2], label);
      // The losing row still has both order terms; the second term is List(Text, [B, A]).
      for (const [pair, list] of [[0, ["block", "ship"]], [2, ["ship", "block"]], [1, ["ship", "ship"]]] as const) {
        const t0 = inspectOrder(board, pair, PICK, 0)!;
        const t1 = inspectOrder(board, pair, PICK, 1)!;
        assert.deepEqual([t0.root, t0.reducer, t0.term, t1.term], ["order", PICK, 0, 1], label);
        assert.deepEqual(site(t0), [{ path: [2], kind: "set", items: 2, reached: true, elements: list[0] === list[1] ? 1 : 2 },
          pair === 1 ? [0, 0] : pair === 0 ? [1, 0] : [0, 1], setHex(pair === 1 ? ["ship"] : ["block", "ship"])], `${label} W of ${pair}`);
        assert.deepEqual(site(t1), [{ path: [], kind: "list", items: 2, reached: true, elements: 2 }, [0, 1],
          standalone(ar("0c", "02"), ar(...list.map(tx)))], `${label} [B, A] of ${pair}`);
        // ship's items in W: item 0 at pair 0 (A), item 1 at pair 2 (B), both at pair 1.
        const ship = pair === 1 ? 0 : 1;
        assert.deepEqual(t0.items(0, ship), pair === 0 ? [0] : pair === 2 ? [1] : [0, 1], `${label} ship of ${pair}`);
        assert.throws(() => inspectOrder(board, pair, PICK, 2), RangeError, label);
        // The numeric terms: W sits at [1] inside the if, its Set at [1, 2].
        for (const reducer of [SHIPS, SHARE]) {
          const v = inspectReducer(board, pair, reducer)!;
          assert.deepEqual([v.root, v.reducer, v.site(0).path, v.elements(0)], ["value", reducer, [1, 2], t0.elements(0)], label);
        }
      }
      assert.throws(() => inspectReducer(board, 0, PICK), TypeError, "first has no value");
      assert.throws(() => inspectOrder(board, 0, SHIPS, 0), TypeError, "sum has no order");
      assert.throws(() => inspectOrder(board, 0, SHARE, 0), TypeError, "mean has no order");
    }
    assert.equal(verifyPanel(claimOfItems(x), { program }).r.ok, true);
  });
  test("variant 1: pairs 0 and 2 keep their grouping keys; no pick term or numeric term is evaluated there, and the null costs nothing", () => {
    const p = panelRun({ program: controlOf(1) });
    assert.ok(p.r.outcome.ok);
    const board = execSites(p.r.outcome.run).sum(3);
    for (const pair of [0, 2]) {
      assert.deepEqual(inspectGrouping(board, pair).elements(0), pair === 0 ? [0, 1] : [1, 0]);
      const m = new ExpressionWork();
      for (const reducer of [0, 1, SHIPS, SHARE]) assert.equal(inspectReducer(board, pair, reducer, m), null);
      for (const term of [0, 1]) assert.equal(inspectOrder(board, pair, PICK, term, m), null);
      assert.equal(inspectOrder(board, pair, 1, 0, m), null);
      assert.deepEqual(m.toJSON(), new ExpressionWork().toJSON());
    }
    assert.notEqual(inspectOrder(board, 1, PICK, 1), null);
  });
  test("open inner elements through a subsequent expansion: each opened D or H to its board row, element, producers and their items", () => {
    const OPENED_T = ar("0d", ar("0e", ar(ar(tx("left"), BOARD_ROW), ar(tx("value"), ar("0d", "02")))));
    const program = panel({
      after: [decl.ins("open", ar(tx("expand"), opd("board", "rows"), fld("unique")))],
      outputs: [decl.out("opened", OPENED_T, opd("open", "rows")), decl.out("eligible", OFFERS_T, opd("offers"))],
    });
    const p = retain({ selection: () => selectionOf(program, []), args: () => argsOf(7), answers: ["opened"], candidates: ["eligible"], table: () => [] });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome as never));
    const calc = calculated(itemsOf(p).basis, graphOf(program, []));
    for (const [label, s] of [["run", execSites(p.r.outcome.run)], ["Basis", calcSites(calc)]] as const) {
      const open = s.op(4);
      const board = s.sum(3);
      // {K} gives H; {K,L} gives D: two opened rows, from board rows 1 and 2.
      assert.equal(open.resultSize, 2, label);
      const traced = [0, 1].map((j) => {
        const [row, position] = open.expansionSource(j);
        assert.equal(position, null, label);
        const element = j - open.expansionRange(row)[0];
        const producers = board.producers(row, 0, element);
        // Every producer's own Set and the items behind each of its elements: no equality inference.
        return [row, producers, producers.map((k) => inspectReducer(board, k, 0)!.elements(0))];
      });
      assert.deepEqual(traced, [[1, [1], [[0, 0]]], [2, [0, 2], [[1, 0], [0, 1]]]], label);
      // The expand itself opens no constructor of its own.
      assert.equal(inspectItems(open, 0).count, 0, label);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Forms: arms, binders, empty sites, shared syntax and equal unrelated values

describe("forms on a supplied summary: chosen and skipped arms, a local binder, an evaluated empty site, shared syntax, an equal unrelated value", () => {
  const KEY_FIELDS: [string, Ty][] = ["c", "d", "e", "f", "g", "h"].map((n) => [n, { kind: "set", of: text }]);
  const KEY: Ty = { kind: "record", fields: KEY_FIELDS };
  const decls: ParameterDeclaration[] = [["K", "relation", rel(["key", KEY])], ["A", "relation", X_T], ["s", "value", { kind: "set", of: text }]];
  const lit = litX;
  const SHARED = ["set", text, [V]];
  const E = ["record", [
    ["c", ["if", ["eq", V, lit("a")], ["set", text, [V]], ["set", text, [V, V]]]],
    ["d", ["case", ["some", V], ["set", text, []], "b", ["set", text, [["local", "b"], ["local", "b"]]]]],
    ["e", ["set", text, []]],
    ["f", SHARED],
    ["g", SHARED],
    ["h", ["param", "s"]],
  ]];
  const keyOf = (x: string) => [
    ["c", [T(x)]], ["d", [T(x)]], ["e", []], ["f", [T(x)]], ["g", [T(x)]], ["h", [T("a")]],
  ];
  const run = (requested: string[]): SummaryRun => {
    const c = checkSummary(["summarize", ["K"], ["A"], E, [["xs", ["collect", ["set", text, [V]]]], ["n", ["count"]], ["first", ["first", []]]]], decls);
    assert.ok(c.ok, "checks");
    const K = makeValue(decls[0]![2], requested.map((x) => [["key", keyOf(x)]]));
    const s = makeValue({ kind: "set", of: text }, [T("a")]);
    assert.ok(K.ok && s.ok);
    const r = runSummary(c.summary, [["A", rowsOf("a", "b")], ["K", K.value], ["s", s.value]]);
    assert.ok(r.ok, "runs");
    return r.run;
  };
  const PATHS = [[1, 0, 1, 2], [1, 0, 1, 3], [1, 1, 1, 2], [1, 1, 1, 4], [1, 2, 1], [1, 3, 1], [1, 4, 1]];
  test("row a: then and Some arms reached, else and None not; e reached empty; f and g apart; h has no site", () => {
    const g = inspectGrouping(run(["a"]), 0);
    assert.equal(g.count, 7);
    assert.deepEqual(PATHS.map((_, i) => g.site(i).path), PATHS);
    assert.deepEqual(PATHS.map((_, i) => [g.site(i).reached, g.site(i).elements]), [[true, 1], [false, null], [false, null], [true, 1], [true, 0], [true, 1], [true, 1]]);
    assert.deepEqual([g.elements(0), g.elements(3), g.elements(4), g.elements(5), g.elements(6)], [[0], [0, 0], [], [0], [0]]);
    assert.deepEqual([g.collection(1), g.collection(2)], [null, null]);
    assert.equal(enc(g.collection(4)!), setHex([]));
    assert.throws(() => g.elements(1), RangeError, "a link query at a skipped site");
    assert.throws(() => g.items(2, 0), RangeError);
    assert.throws(() => g.items(4, 0), RangeError, "no element in an empty Set");
  });
  test("row b: the else arm from both items; the then arm unreached", () => {
    const g = inspectGrouping(run(["a"]), 1);
    assert.deepEqual(PATHS.map((_, i) => g.site(i).reached), [false, true, false, true, true, true, true]);
    assert.deepEqual([g.elements(1), g.items(1, 0), enc(g.collection(1)!)], [[0, 0], [0, 1], setHex(["b"])]);
  });
  test("reducer values: the requested row opens, the unrequested one is null; a first has no value and an empty order no term, even on an unrequested row", () => {
    const r = run(["a"]);
    assert.deepEqual(site(inspectReducer(r, 0, 0)!), [{ path: [], kind: "set", items: 1, reached: true, elements: 1 }, [0], setHex(["a"])]);
    assert.equal(inspectReducer(r, 1, 0), null);
    for (const row of [0, 1]) {
      assert.throws(() => inspectReducer(r, row, 1), TypeError, "count");
      assert.throws(() => inspectReducer(r, row, 2), TypeError, "first");
      assert.throws(() => inspectOrder(r, row, 2, 0), RangeError, "an empty order has no term");
      assert.throws(() => inspectOrder(r, row, 0, 0), TypeError, "collect has no order");
    }
    // Nothing requested: every row is unrequested; grouping still opens.
    const none = run([]);
    assert.equal(inspectReducer(none, 0, 0), null);
    assert.equal(inspectGrouping(none, 0).count, 7);
  });
});

// ---------------------------------------------------------------------------------------------
// Sparse bindings

describe("sparse bindings: an absent earlier parameter and a later one read only inside a constructor", () => {
  // Names in order: offers, spare, tag. spare is never read; tag only inside the predicate's Set.
  const P = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"),
    ar(decl.param("spare", "value", "02"), decl.param("offers", "relation", OFFERS_T), decl.param("tag", "value", "02")), ar(), ar(),
    ar(decl.ins("w", ar(tx("where"), opd("offers"), X.bin("member", fld("value"), ctor("set", "02", [X.param("tag"), X.literal("02", tx("none"))]))))),
    ar(decl.out("kept", OFFERS_T, opd("w", "rows")))));
  const args = (): [string, Value][] => [...argsOf(7), ["spare", value(standalone("02", tx("unused")))], ["tag", value(standalone("02", tx("block")))]];
  test("the calculated where leaves spare unbound and still reads tag in the right place", () => {
    const p = retain({ selection: () => selectionOf(P, []), args, answers: ["kept"], candidates: [], table: () => [] });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome as never));
    const calc = calculated(itemsOf(p).basis, graphOf(P, []));
    const c = calculationInstruction(calc, 0, 0);
    assert.ok(c.executed && c.operation === "where");
    assert.deepEqual(c.run.bindings().map(([n]) => n), ["offers", "tag"]);
    const e = runInstruction(p.r.outcome.run, 0);
    assert.ok(e.executed && e.operation !== null);
    for (const r of [e.operation, c.run]) {
      // m ship, n block, p ship: {block, none} each time, tag to element 0 and the literal to element 1.
      for (let i = 0; i < 3; i += 1) {
        assert.deepEqual(site(inspectPredicate(r, i)), [{ path: [2], kind: "set", items: 2, reached: true, elements: 2 }, [0, 1], setHex(["block", "none"])]);
      }
    }
    // n alone is kept.
    assert.equal(runResults(p.r.outcome.run)[0]!.value === undefined, false);
  });
});

// ---------------------------------------------------------------------------------------------
// A child on two inputs

describe("a child twice on different inputs", () => {
  const XS_T = ar("0d", ar("0e", ar(ar(tx("x"), "02"))));
  const PAIR_T = ar("0d", ar("0e", ar(ar(tx("left"), ar("0e", ar(ar(tx("x"), "02")))), ar(tx("right"), ar("0e", ar(ar(tx("x"), "02")))))));
  const CHILD_PARAMS = [decl.param("a", "value", "02"), decl.param("xs", "relation", XS_T)];
  const CHILD = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(...CHILD_PARAMS), ar(), ar(),
    ar(decl.ins("j", ar(tx("join"), opd("xs"), opd("xs"), ctor("set", "02", [fld("x"), X.param("a")]), ctor("set", "02", [fld("x")])))),
    ar(decl.out("rows", PAIR_T, opd("j", "rows")))));
  const childCall = (xs: string, a: string) => call("child", [arg("a", "value", X.literal("02", tx(a))), arg("xs", "relation", opd(xs))], [], ["rows"]);
  const PARENT = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(decl.param("one", "relation", XS_T), decl.param("two", "relation", XS_T)), ar(),
    ar(imp("child", sha(CHILD), iface(CHILD_PARAMS, [], [port("rows", PAIR_T)]))),
    ar(decl.ins("c1", childCall("one", "a")), decl.ins("c2", childCall("two", "z"))),
    ar(decl.out("first", PAIR_T, opd("c1", "rows")), decl.out("second", PAIR_T, opd("c2", "rows")))));
  const xsHex = (...xs: string[]) => standalone(XS_T, ar(...xs.map((x) => ar(tx(x)))));
  test("each call's left keys are its own: {a} and {a,b} in the first, {c,z} in the second, on execution and on the Basis", () => {
    const p = retain({
      selection: () => selectionOf(PARENT, [CHILD]), args: () => [["one", value(xsHex("a", "b"))], ["two", value(xsHex("c"))]], answers: ["first", "second"],
      candidates: [], table: () => [],
    });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome as never));
    const run = p.r.outcome.run;
    const calc = calculated(itemsOf(p).basis, graphOf(PARENT, [CHILD]));
    // First the same position of each call in turn: the second call's own key, not the first's.
    const firstKeys = [0, 1].map((k) => {
      const e = runInstanceInstruction(run, runChild(run, 0, k), 0);
      assert.ok(e.executed && e.operation !== null);
      const ins = inspectKey(e.operation, "left", 0);
      return [ins.elements(0), enc(ins.collection(0)!)];
    });
    assert.deepEqual(firstKeys, [[[0, 0], setHex(["a"])], [[0, 1], setHex(["c", "z"])]], "call 1 after call 0");
    for (const k of [0, 1]) {
      const c = calculationInstruction(calc, 0, k);
      assert.ok(c.executed && c.operation === "call");
      const e = runInstanceInstruction(run, runChild(run, 0, k), 0);
      const b = calculationInstruction(calc, c.child, 0);
      assert.ok(e.executed && e.operation !== null && b.executed && b.operation === "join");
      for (const [label, r] of [["run", e.operation], ["Basis", b.run]] as const) {
        const got = (k === 0 ? [0, 1] : [0]).map((i) => {
          const ins = inspectKey(r, "left", i);
          return [ins.elements(0), JSON.stringify(enc(ins.collection(0)!))];
        });
        // {a} from [a, a]: both to 0; {a, b} from [b, a]: b to 1, a to 0; {c, z} from [c, z].
        const want = k === 0
          ? [[[0, 0], JSON.stringify(setHex(["a"]))], [[1, 0], JSON.stringify(setHex(["a", "b"]))]]
          : [[[0, 1], JSON.stringify(setHex(["c", "z"]))]];
        assert.deepEqual(got, want, `${label} call ${k}`);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Handles, coordinates, copies and module loads

describe("handles, coordinates, copies and module loads", () => {
  const p = panelRun();
  assert.ok(p.r.outcome.ok);
  const s = execSites(p.r.outcome.run);
  const cross = s.op(0);
  const pairs = s.op(1);
  const panels = s.vals(2);
  const board = s.sum(3);
  test("a forged, proxied or wrong run, a wrong role or a bad meter is TypeError", () => {
    for (const forged of [{}, null, 7, new Proxy(cross, {}), new Proxy(board, {}), new Proxy(panels, {})]) {
      assert.throws(() => inspectKey(forged as never, "left", 0), TypeError);
      assert.throws(() => inspectPredicate(forged as never, 0), TypeError);
      assert.throws(() => inspectValues(forged as never, 0), TypeError);
      assert.throws(() => inspectGrouping(forged as never, 0), TypeError);
      assert.throws(() => inspectReducer(forged as never, 0, 0), TypeError);
      assert.throws(() => inspectOrder(forged as never, 0, 1, 0), TypeError);
    }
    assert.throws(() => inspectKey(pairs, "left", 0), TypeError, "a where has no key");
    assert.throws(() => inspectPredicate(cross, 0), TypeError, "a join has no predicate");
    assert.throws(() => inspectValues(board as never, 0), TypeError);
    assert.throws(() => inspectGrouping(panels as never, 0), TypeError);
    for (const role of ["Left", "both", 0, undefined, null]) assert.throws(() => inspectKey(cross, role as never, 0), TypeError, String(role));
    assert.throws(() => inspectKey(cross, "sideways" as never, 99), TypeError, "the role before the position");
    for (const m of [{}, new ValueWork(), new Proxy(new ExpressionWork(), {})]) {
      assert.throws(() => inspectKey(cross, "left", 0, m as never), TypeError);
      assert.throws(() => inspectPredicate(pairs, 0, m as never), TypeError);
      assert.throws(() => inspectValues(panels, 0, m as never), TypeError);
      assert.throws(() => inspectGrouping(board, 0, m as never), TypeError);
      assert.throws(() => inspectReducer(board, 0, 0, m as never), TypeError);
      assert.throws(() => inspectOrder(board, 0, 1, 0, m as never), TypeError);
    }
    assert.throws(() => new (ItemInspection as unknown as new (...xs: unknown[]) => unknown)(Symbol("x"), {}), TypeError);
  });
  test("bad positions are RangeError, checked in order: position in A, reducer, kind, then term", () => {
    for (const bad of [-1, 99, 1.5, "0", -0, Number.NaN, 2 ** 53]) {
      assert.throws(() => inspectKey(cross, "left", bad as never), RangeError, String(bad));
      assert.throws(() => inspectKey(cross, "right", bad as never), RangeError, String(bad));
      assert.throws(() => inspectPredicate(pairs, bad as never), RangeError, String(bad));
      assert.throws(() => inspectValues(panels, bad as never), RangeError, String(bad));
      assert.throws(() => inspectGrouping(board, bad as never), RangeError, String(bad));
      assert.throws(() => inspectReducer(board, bad as never, 0), RangeError, String(bad));
      assert.throws(() => inspectReducer(board, 0, bad as never), RangeError, String(bad));
      assert.throws(() => inspectOrder(board, 0, 1, bad as never), RangeError, String(bad));
    }
    // Position before reducer, reducer before kind, kind before term.
    assert.throws(() => inspectReducer(board, 99, 2), /no row/);
    assert.throws(() => inspectOrder(board, 99, 9, 9), /no row/);
    assert.throws(() => inspectOrder(board, 0, 9, 0), /no reducer/);
    assert.throws(() => inspectOrder(board, 0, 2, 9), TypeError, "count's kind before the term");
    assert.throws(() => inspectOrder(board, 0, 1, 1), /no order term/);
  });
  test("a meter needs its private brand before either a position error or an unrequested row", () => {
    const v1 = panelRun({ program: panel({ variant: 1 }) });
    assert.ok(v1.r.outcome.ok);
    const b = execSites(v1.r.outcome.run).sum(3);
    const trap = { getPrototypeOf(): never { throw new Error("inspection consulted the caller's prototype"); } };
    for (const m of [Object.create(ExpressionWork.prototype), new Proxy(new ExpressionWork(), {}), new Proxy(new ExpressionWork(), trap)]) {
      assert.throws(() => inspectReducer(b, 0, 0, m), TypeError);
      assert.throws(() => inspectOrder(b, 0, 1, 0, m), TypeError);
      assert.throws(() => inspectGrouping(b, -1, m), TypeError);
      assert.throws(() => inspectValues(panels, -1, m), TypeError);
      assert.throws(() => inspectPredicate(pairs, -1, m), TypeError);
      assert.throws(() => inspectKey(cross, "left", -1, m), TypeError);
    }
  });
  test("bad coordinates on an unrequested row still refuse: the term of variant 1's pair 0 included", () => {
    const v1 = panelRun({ program: panel({ variant: 1 }) });
    assert.ok(v1.r.outcome.ok);
    const b = execSites(v1.r.outcome.run).sum(3);
    assert.equal(inspectReducer(b, 0, 0), null);
    assert.throws(() => inspectOrder(b, 0, 1, 1), RangeError);
    assert.throws(() => inspectOrder(b, 0, 1, -1), RangeError);
    assert.throws(() => inspectReducer(b, 0, 2), TypeError);
    assert.throws(() => inspectReducer(b, 0, 3), RangeError);
    assert.throws(() => inspectOrder(b, 0, 0, 0), TypeError);
    assert.throws(() => inspectReducer(b, 3, 0), RangeError);
  });
  test("returned arrays are fresh; later link queries add no work", () => {
    const m = new ExpressionWork();
    const ins = inspectReducer(board, 0, 1, m)!;
    const before = JSON.stringify(m.toJSON());
    const site0 = ins.site(0);
    site0.path.push(9);
    const elements = ins.elements(0);
    elements[0] = 7;
    const items = ins.items(0, 0);
    items.push(5);
    assert.deepEqual([ins.site(0).path, ins.elements(0), ins.items(0, 0)], [[], [1, 0], [1]]);
    for (let k = 0; k < 100; k += 1) {
      ins.site(0);
      ins.collection(0);
      ins.element(0, 1);
      ins.items(0, 1);
    }
    assert.equal(JSON.stringify(m.toJSON()), before);
  });
  test("each source module loaded first: every new accessor checks, runs and inspects in a fresh process", () => {
    for (const first of ["value", "internal/program", "program", "calculation"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const v = await load("value");
        const t = { kind: "text" };
        const X = { kind: "set", of: { kind: "record", fields: [["x", t]] } };
        const A = v.makeValue(X, [[["x", { kind: "text", value: "a" }]]]).value;
        const S = ["set", t, [["field", ["row"], "x"], ["field", ["row"], "x"]]];
        const join = v.runOperation(v.checkOperation(["join", ["A"], ["A"], S, S], [["A", "relation", X]]).operation, [["A", A]]).run;
        assert.deepEqual(v.inspectKey(join, "right", 0).items(0, 0), [0, 1]);
        const where = v.runOperation(v.checkOperation(["where", ["A"], ["member", ["field", ["row"], "x"], S]], [["A", "relation", X]]).operation, [["A", A]]).run;
        assert.deepEqual(v.inspectPredicate(where, 0).elements(0), [0, 0]);
        const vals = v.runValues(v.checkValues(["values", { kind: "record", fields: [["s", { kind: "set", of: t }]] },
          [["record", [["s", ["set", t, [["literal", v.makeValue(t, { kind: "text", value: "b" }).value], ["literal", v.makeValue(t, { kind: "text", value: "a" }).value]]]]]]]], []).values, []).run;
        assert.deepEqual(v.inspectValues(vals, 0).elements(0), [1, 0]);
        const K = v.makeValue({ kind: "set", of: { kind: "record", fields: [["key", t]] } }, [[["key", { kind: "text", value: "a" }]]]).value;
        const sum = v.runSummary(v.checkSummary(["summarize", ["K"], ["A"], ["field", ["row"], "x"], [["l", ["list", S, [[S, "asc"]]]]]],
          [["A", "relation", X], ["K", "relation", { kind: "set", of: { kind: "record", fields: [["key", t]] } }]]).summary, [["A", A], ["K", K]]).run;
        assert.deepEqual([v.inspectGrouping(sum, 0).count, v.inspectReducer(sum, 0, 0).elements(0), v.inspectOrder(sum, 0, 0, 0).items(0, 0)], [0, [0, 0], [0, 1]]);
        assert.ok(v.inspectReducer(sum, 0, 0) instanceof v.ItemInspection);
        assert.throws(() => v.inspectGrouping({}, 0), TypeError);
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});
