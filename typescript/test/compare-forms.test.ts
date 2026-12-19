// Slice 3.52 (docs/alg2/3-52-collection-items.md), evidence 3 on §28 of vectors/alg2/replay.md: the
// static edits of each constructor of Compare, standalone, resolved, idle and imported; the valid
// controls (empty items, a single item, a repeated item); the expansion of each projection, followed
// back to the pair expressions; an expansion of the same values from a supplied parameter; and the
// copy control with two arms. Every expectation is derived by hand below before any witness call.
//
// Expansions (hand). At mask 7, variant 0, ordered holds [block,ship], [ship,block] and [ship,ship], so
// expand gives 2 + 2 + 2 = 6 List rows, each with its position, ordered by the whole row {left,
// position, value}: left row first, so input order, then position. distinct holds {block,ship} and
// {ship}: 2 + 1 = 3 Set rows. [ship,ship] is input 2 of the List expansion, rows 4 and 5 at positions 0
// and 1; it comes from pair 1, items 0 (L, offer m) and 1 (R, offer p).
//
// Copy control (hand). verdicts = if(eq(L, R), Set(Text, [L, R]), Set(Text, [R, L])). Pair 1 (m,p) is
// ship = ship: the first arm, items L and R both reach element 0. Pairs 0 (m,n) and 2 (n,p) disagree:
// the second arm [R, L], giving [block, ship] and [ship, block]; block is item 0 for pair 0 and item 1
// for pair 2. The projection coalesces pairs 0 and 2 into {block,ship}, row 0, and pair 1 into {ship},
// row 1. Expanding gives block, ship from row 0 then ship from row 1.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls } from "../src/calls.ts";
import { checkProgram, resolveProgram, runInstruction, type ProgramRun } from "../src/program.ts";
import { selectPublications } from "../src/publication.ts";
import { inspectItems, type OperationRun } from "../src/value.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf, refusal, value as valueOf } from "./restrictions-helpers.ts";
import { lookupOf, selectionOf } from "./root-fixture.ts";
import { iface, imp, port, table } from "./calls-fixture.ts";
import { calculationInstruction } from "../src/calculation.ts";
import { standalone } from "./policy-fixture.ts";
import { ar, clean, decl, enc, fld, itemsOf, keyP, OFFERS_T, opd, sha, tx, unhex, X } from "./prefer-fixture.ts";
import {
  compare, COMPARE, compareRun, ctor, DISTINCT_ROW, DISTINCT_T, DISTINCT_X, L_, model, ORDERED_ROW, ORDERED_T, OUTPUTS, R_, side, verifyCompare,
} from "./compare-fixture.ts";

const check = (h: string) => refusal(checkProgram(unhex(h)) as never);
const AT = (k: number) => `invalid-program [["instructions",${k}]]`;
const selected = (h: string) => refusal(selectPublications(unhex(sha(h)), lookupOf([h]), []) as never);

const LEFT_MAPPING = side("left", "mapping");
const RIGHT_MAPPING = side("right", "mapping");
/** §28's edit table for a constructor `tag` with items L, R. */
function edits(tag: "list" | "set"): [string, string][] {
  const items = (...xs: string[]) => ar(...xs);
  const out: [string, string][] = [
    ["T omitted", ar(tx(tag), items(L_, R_))],
    ["another operand appended", ar(tx(tag), "02", items(L_, R_), ar())],
    ["the Text \"Text\" for T", ar(tx(tag), tx("Text"), items(L_, R_))],
    ["T alone changed to Ref", ar(tx(tag), "06", items(L_, R_))],
    ["the items array replaced by false", ar(tx(tag), "02", "f4")],
    ["R as the bare Text \"ship\"", ar(tx(tag), "02", items(L_, tx("ship")))],
    ["L as left.mapping", ar(tx(tag), "02", items(LEFT_MAPPING, R_))],
    ["R as right.mapping", ar(tx(tag), "02", items(L_, RIGHT_MAPPING))],
    ["R as Some(R)", ar(tx(tag), "02", items(L_, X.some(R_)))],
    ["R as param offers", ar(tx(tag), "02", items(L_, X.param("offers")))],
    ["R as local pick", ar(tx(tag), "02", items(L_, X.local("pick")))],
    ["L as case(Some(L), L, pairs, local pairs)", ar(tx(tag), "02", items(X.kase(X.some(L_), L_, "pairs", X.local("pairs")), R_))],
    ["R as if(true, R, right.mapping)", ar(tx(tag), "02", items(L_, X.if(X.literal("00", "f5"), R_, RIGHT_MAPPING)))],
  ];
  if (tag === "set") {
    out.push(["a literal Set(Text) [ship, block]", X.literal(ar("0d", "02"), ar(tx("ship"), tx("block")))]);
    out.push(["a literal Set(Text) [ship, ship]", X.literal(ar("0d", "02"), ar(tx("ship"), tx("ship")))]);
  }
  return out;
}
const ONLY_DISTINCT = [OUTPUTS[1]!, OUTPUTS[2]!];
const ONLY_ORDERED = [OUTPUTS[0]!, OUTPUTS[2]!];
const edited = (tag: "list" | "set", x: string, idle = false) =>
  tag === "list" ? compare({ ordered: x, ...(idle ? { outputs: ONLY_DISTINCT } : {}) }) : compare({ distinct: x, ...(idle ? { outputs: ONLY_ORDERED } : {}) });

describe("§28: open a collection and check its syntax", () => {
  test("each edit is invalid-program at its instruction: standalone, resolved, at selection with the output unselected, and idle; each pin differs", () => {
    assert.equal(check(COMPARE), "ok");
    const pins = new Set<string>();
    for (const tag of ["list", "set"] as const) {
      const k = tag === "list" ? 2 : 3;
      for (const [what, x] of edits(tag)) {
        const h = edited(tag, x);
        const idle = edited(tag, x, true);
        assert.equal(check(h), AT(k), `${tag}: ${what}`);
        assert.equal(refusal(resolveProgram(unhex(sha(h)), table([h]).lookup) as never), AT(k), `${tag} resolved: ${what}`);
        // Selection checks the whole program before any argument exists: no offers are needed.
        assert.equal(selected(h), AT(k), `${tag} selected: ${what}`);
        assert.equal(check(idle), AT(k), `${tag} idle: ${what}`);
        pins.add(sha(h));
        pins.add(sha(idle));
      }
    }
    assert.equal(pins.size, 2 * (edits("list").length + edits("set").length));
    // The idle controls without an edit are valid.
    assert.equal(check(compare({ outputs: ONLY_DISTINCT })), "ok");
    assert.equal(check(compare({ outputs: ONLY_ORDERED })), "ok");
  });

  test("through an import: the child's constructor fault carries the import prefix, even at an idle call site", () => {
    const P = [decl.param("offers", "relation", OFFERS_T)];
    const parentOf = (c: string, calls: boolean) => clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(...P), ar(),
      ar(imp("compare", sha(c), iface(P, [], [port("ordered", ORDERED_T), port("distinct", DISTINCT_T), port("eligible", OFFERS_T)]))),
      ar(...(calls ? [decl.ins("c", ar(tx("call"), tx("compare"), ar(ar(tx("offers"), tx("relation"), opd("offers"))), ar(), ar(tx("distinct"))))] : [])),
      ar(decl.out("eligible", OFFERS_T, opd("offers")))));
    for (const calls of [false, true]) {
      for (const tag of ["list", "set"] as const) {
        const child = edited(tag, edits(tag)[3]![1]);
        const parent = parentOf(child, calls);
        assert.equal(refusal(resolveProgram(unhex(sha(parent)), table([parent, child]).lookup) as never),
          `invalid-program [["imports",0],["instructions",${tag === "list" ? 2 : 3}]]`, `${tag} ${calls}`);
      }
      const parent = parentOf(COMPARE, calls);
      assert.equal(refusal(resolveProgram(unhex(sha(parent)), table([parent, COMPARE]).lookup) as never), "ok");
    }
  });
});

/** Run an edited Compare at a mask and return its run and items. */
const runOf = (h: string, mask = 7) => {
  const p = compareRun({ program: h, mask });
  assert.ok(p.r.outcome.ok, `run ${refusal(p.r.outcome as never)}`);
  return { run: p.r.outcome.run, x: itemsOf(p) };
};
const op = (r: ProgramRun, k: number): OperationRun => {
  const e = runInstruction(r, k);
  assert.ok(e.executed && e.operation !== null);
  return e.operation;
};

describe("§28: valid controls", () => {
  const rowP = (xs: readonly string[], _tag?: "0c" | "0d") => ar(keyP("t"), ar(...xs.map(tx)));
  test("empty items: one row with the typed empty collection and all three pair contributors; its expansion has no rows; both sites reached with no elements", () => {
    for (const tag of ["list", "set"] as const) {
      const k = tag === "list" ? 2 : 3;
      const ctorX = ctor(tag, "02", []);
      const expand = decl.ins("open", ar(tx("expand"), opd(tag === "list" ? "ordered" : "distinct", "rows"), fld("verdicts")));
      const openT = tag === "list"
        ? ar("0d", ar("0e", ar(ar(tx("left"), ORDERED_ROW), ar(tx("position"), "01"), ar(tx("value"), "02"))))
        : ar("0d", ar("0e", ar(ar(tx("left"), DISTINCT_ROW), ar(tx("value"), "02"))));
      const outputs = [...OUTPUTS, decl.out("open", openT, opd("open", "rows"))];
      const h = tag === "list" ? compare({ ordered: ctorX, after: [expand], outputs }) : compare({ distinct: ctorX, after: [expand], outputs });
      const p = compareRun({ program: h, answers: ["ordered", "distinct", "open"] });
      assert.ok(p.r.outcome.ok);
      const run = p.r.outcome.run;
      const x = itemsOf(p);
      const proj = op(run, k);
      assert.equal(enc(proj.result), standalone(tag === "list" ? ORDERED_T : DISTINCT_T, ar(rowP([], tag === "list" ? "0c" : "0d"))), tag);
      const links = proj.links();
      assert.ok(links.kind === "project");
      assert.deepEqual(links.contributors, [[0, 1, 2]], tag);
      for (let p = 0; p < 3; p += 1) {
        const ins = inspectItems(proj, p);
        assert.deepEqual(ins.site(0), { path: [1, 1, 1], kind: tag, items: 0, reached: true, elements: 0 });
        assert.deepEqual(ins.elements(0), []);
        assert.throws(() => ins.items(0, 0), RangeError);
      }
      assert.equal(op(run, 4).resultSize, 0, tag);
      assert.equal(verifyCompare({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation },
        { program: h, answers: ["ordered", "distinct", "open"] }).r.ok, true);
    }
  });
  test("a single item R; [L, L] gives two List positions or one Set element with two contributors per pair", () => {
    const single = runOf(compare({ ordered: ctor("list", "02", [R_]), distinct: ctor("set", "02", [R_]) }));
    // Pairs (m,n), (m,p), (n,p): R is block, ship, ship.
    assert.equal(enc(op(single.run, 2).result), standalone(ORDERED_T, ar(rowP(["block"], "0c"), rowP(["ship"], "0c"))));
    assert.deepEqual(inspectItems(op(single.run, 3), 1).elements(0), [0]);
    const twice = runOf(compare({ ordered: ctor("list", "02", [L_, L_]), distinct: ctor("set", "02", [L_, L_]) }));
    // L is ship, ship, block: Lists [block,block] and [ship,ship]; Sets {block} and {ship}.
    assert.equal(enc(op(twice.run, 2).result), standalone(ORDERED_T, ar(rowP(["block", "block"], "0c"), rowP(["ship", "ship"], "0c"))));
    assert.equal(enc(op(twice.run, 3).result), standalone(DISTINCT_T, ar(rowP(["block"], "0d"), rowP(["ship"], "0d"))));
    for (let p = 0; p < 3; p += 1) {
      const li = inspectItems(op(twice.run, 2), p);
      assert.deepEqual([li.elements(0), li.items(0, 0), li.items(0, 1)], [[0, 1], [0], [1]]);
      const si = inspectItems(op(twice.run, 3), p);
      assert.deepEqual([si.site(0).elements, si.elements(0), si.items(0, 0)], [1, [0, 0], [0, 1]]);
    }
  });
  test("program-bytes §4: [\"set\",0,[true,true]] checks to one Bool with two contributing positions; the duplicate literal Set does not", () => {
    const TRUE = X.literal("00", "f5");
    const repeated = ar(tx("set"), "00", ar(TRUE, TRUE));
    assert.equal(check(compare({ distinct: X.if(X.bin("member", TRUE, repeated), DISTINCT_X(), DISTINCT_X()) })), "ok");
    const dup = X.literal(ar("0d", "00"), ar("f5", "f5"));
    assert.equal(check(compare({ distinct: X.if(X.bin("member", TRUE, dup), DISTINCT_X(), DISTINCT_X()) })), AT(3));
    // The constructor runs: both positions reach the one element.
    const { run } = runOf(compare({ distinct: X.if(X.bin("member", TRUE, repeated), DISTINCT_X(), ctor("set", "02", [])) }));
    const ins = inspectItems(op(run, 3), 0);
    // Preorder: the if's condition holds the Bool Set at [1, 1, 1, 1, 2], then the chosen arm, then the empty arm.
    assert.deepEqual([0, 1, 2].map((i) => ins.site(i)), [
      { path: [1, 1, 1, 1, 2], kind: "set", items: 2, reached: true, elements: 1 },
      { path: [1, 1, 1, 2], kind: "set", items: 2, reached: true, elements: 2 },
      { path: [1, 1, 1, 3], kind: "set", items: 0, reached: false, elements: null },
    ]);
    assert.deepEqual([ins.elements(0), ins.items(0, 0)], [[0, 0], [0, 1]]);
    assert.equal(ins.collection(2), null);
    assert.throws(() => ins.elements(2), RangeError);
  });
});

describe("§28: expansions of both projections", () => {
  const EXPANDS = [
    decl.ins("openOrdered", ar(tx("expand"), opd("ordered", "rows"), fld("verdicts"))),
    decl.ins("openDistinct", ar(tx("expand"), opd("distinct", "rows"), fld("verdicts"))),
  ];
  const LIST_X = ar("0d", ar("0e", ar(ar(tx("left"), ORDERED_ROW), ar(tx("position"), "01"), ar(tx("value"), "02"))));
  const SET_X = ar("0d", ar("0e", ar(ar(tx("left"), DISTINCT_ROW), ar(tx("value"), "02"))));
  const H = compare({
    after: EXPANDS,
    outputs: [decl.out("listRows", LIST_X, opd("openOrdered", "rows")), decl.out("setRows", SET_X, opd("openDistinct", "rows")), OUTPUTS[2]!],
  });
  test("six List rows and three Set rows, each with its complete left row; both ship positions of [ship,ship] survive and lead to pair 1's two expressions, on execution and on the Basis", () => {
    const p = compareRun({ program: H, answers: ["listRows", "setRows"] });
    assert.ok(p.r.outcome.ok);
    const x = itemsOf(p);
    const calc = calculated(x.basis, graphOf(H, []));
    const m = model(7);
    const orderedRow = (r: { list: readonly string[] }) => ar(keyP("t"), ar(...r.list.map(tx)));
    const listRows = m.orderedRows.flatMap((r) => r.list.map((v, i) => ar(orderedRow(r), ar(i.toString(16).padStart(2, "0"), "01"), tx(v))));
    const setRows = m.distinctRows.flatMap((r) => r.set.map((v) => ar(ar(keyP("t"), ar(...r.set.map(tx))), tx(v))));
    assert.deepEqual([listRows.length, setRows.length], [6, 3]);
    const sites = [
      (k: number) => op(p.r.outcome.ok ? p.r.outcome.run : (null as never), k),
      (k: number) => {
        const c = calculationInstruction(calc, 0, k);
        assert.ok(c.executed && (c.operation === "project" || c.operation === "expand" || c.operation === "where" || c.operation === "join"));
        return c.run;
      },
    ];
    for (const at of sites) {
      assert.equal(enc(at(4).result), standalone(LIST_X, ar(...listRows)));
      assert.equal(enc(at(5).result), standalone(SET_X, ar(...setRows)));
      // [ship,ship] is ordered row 2: List rows 4 and 5, positions 0 and 1.
      assert.deepEqual([at(4).expansionSource(4), at(4).expansionSource(5)], [[2, 0], [2, 1]]);
      const ol = at(2).links();
      const kept = at(1).links();
      assert.ok(ol.kind === "project" && kept.kind === "where");
      const traced = [4, 5].map((j) => {
        const [input, position] = at(4).expansionSource(j);
        return ol.contributors[input]!.map((pair) => {
          const items = inspectItems(at(2), pair).items(0, position!);
          const [l, r] = at(0).pairSources(kept.kept[pair]!);
          return [pair, items, items.map((i) => (i === 0 ? l : r))];
        });
      });
      assert.deepEqual(traced, [[[1, [0], [0]]], [[1, [1], [2]]]]);
      // The expansion itself holds no constructor: its expression is row.verdicts.
      assert.equal(inspectItems(at(4), 2).count, 0);
      assert.equal(inspectItems(at(5), 1).count, 0);
      // The {ship} Set row: expansion row 2 is element 0 of distinct row 1, from pair 1's items 0 and 1.
      const dl = at(3).links();
      assert.ok(dl.kind === "project");
      const [input] = at(5).expansionSource(2);
      const [start] = at(5).expansionRange(input);
      assert.deepEqual(dl.contributors[input]!.map((pair) => inspectItems(at(3), pair).items(0, 2 - start)), [[0, 1]]);
    }
    assert.equal(verifyCompare({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation }, { program: H, answers: ["listRows", "setRows"] }).r.ok, true);
  });

  test("the same values from a supplied parameter alone: the same rows and no link to any pair expression", () => {
    const m = model(7);
    // First inspect the pair expressions that built these Lists: an equal value elsewhere must not borrow their links.
    const built = compareRun();
    assert.ok(built.r.outcome.ok);
    for (let pair = 0; pair < 3; pair += 1) assert.equal(inspectItems(op(built.r.outcome.run, 2), pair).count, 1);
    const rowsOf = (r: { list: readonly string[] }) => ar(keyP("t"), ar(...r.list.map(tx)));
    const supplied = standalone(ORDERED_T, ar(...m.orderedRows.map(rowsOf)));
    const LIST_X = ar("0d", ar("0e", ar(ar(tx("left"), ORDERED_ROW), ar(tx("position"), "01"), ar(tx("value"), "02"))));
    const h = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(decl.param("ordered", "relation", ORDERED_T)), ar(), ar(),
      ar(decl.ins("open", ar(tx("expand"), opd("ordered"), fld("verdicts")))), ar(decl.out("rows", LIST_X, opd("open", "rows")))));
    const r = runCalls(selectionOf(h, []), [["ordered", valueOf(supplied)]], ["rows"], [], "candidates", false, null, [], [], [], () => true);
    assert.ok(r.outcome.ok);
    const e = op(r.outcome.run, 0);
    assert.equal(e.resultSize, 6);
    for (let i = 0; i < e.inputSize; i += 1) assert.equal(inspectItems(e, i).count, 0);
  });
});

describe("§28: the copy control", () => {
  const COPY = X.if(X.bin("eq", L_, R_), ctor("set", "02", [L_, R_]), ctor("set", "02", [R_, L_]));
  const H = compare({ distinct: COPY, after: [decl.ins("open", ar(tx("expand"), opd("distinct", "rows"), fld("verdicts")))] });
  test("{ship} from both items of the first arm; {block,ship} from the second arm of pairs 0 and 2, block at items 0 and 1; the skipped arm and the condition supply no item", () => {
    const { run, x } = runOf(H);
    assert.equal(enc(op(run, 3).result), model(7).distinctHex);
    const dl = op(run, 3).links();
    assert.ok(dl.kind === "project");
    assert.deepEqual(dl.contributors, [[0, 2], [1]]);
    const calc = calculated(x.basis, graphOf(H, []));
    const c3 = calculationInstruction(calc, 0, 3);
    assert.ok(c3.executed && c3.operation === "project");
    for (const proj of [op(run, 3), c3.run]) {
      const at = (pair: number) => {
        const ins = inspectItems(proj, pair);
        // Preorder: the first arm at [1, 1, 1, 2], the second at [1, 1, 1, 3]; the condition holds none.
        assert.deepEqual([ins.count, ins.site(0).path, ins.site(1).path], [2, [1, 1, 1, 2], [1, 1, 1, 3]]);
        return ins;
      };
      const one = at(1);
      assert.deepEqual([one.site(0).reached, one.site(1).reached, one.elements(0), one.items(0, 0)], [true, false, [0, 0], [0, 1]]);
      const zero = at(0);
      const two = at(2);
      // Pair 0 is (ship, block): the second arm [R, L] = [block, ship]. Pair 2 is (block, ship): [ship, block].
      assert.deepEqual([zero.site(0).reached, zero.site(1).reached, zero.elements(1), zero.items(1, 0)], [false, true, [0, 1], [0]]);
      assert.deepEqual([two.site(0).reached, two.site(1).reached, two.elements(1), two.items(1, 0)], [false, true, [1, 0], [1]]);
      assert.equal(zero.collection(0), null);
    }
    // The condition is a dependency: both items' values decide the arm, and the plan reads no parameter.
    assert.equal(verifyCompare({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation }, { program: H }).r.ok, true);
  });
  test("a bad Ref item in either arm is invalid at the projection, even with no offers", () => {
    const bad = [
      X.if(X.bin("eq", L_, R_), ctor("set", "02", [L_, RIGHT_MAPPING]), ctor("set", "02", [R_, L_])),
      X.if(X.bin("eq", L_, R_), ctor("set", "02", [L_, R_]), ctor("set", "02", [LEFT_MAPPING, L_])),
    ];
    for (const b of bad) {
      const h = compare({ distinct: b });
      assert.equal(check(h), AT(3));
      assert.equal(selected(h), AT(3));
    }
  });
});

