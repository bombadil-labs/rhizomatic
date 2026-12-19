// Slice 3.50 (docs/alg2/3-50-ordered-choices.md), evidence 3 through programs: §24's copy example
// (replay.md, "Follow both copies"), the same after passing the collection through a call, and a child
// summary called twice with different preferences. Every expectation is derived here from §24's table
// and the hand model of ./prefer-fixture.ts; each run is followed on execution and again on the
// calculation of its own Basis.
//
// Copies. With all six offers and K, the offers Set is t's m, n, p at 0, 1, 2 (release < z by octets),
// then z's at 3, 4, 5. Both board rows have count 3 and verdicts [ship, ship, block]; t's come from
// [0, 2, 1] and z's from [3, 5, 4]. Projecting to {verdicts} merges the two rows into one with
// contributors [0, 1] (board's rows in result order t, z). Expanding verdicts gives positions 0, 1, 2;
// following each through both copies gives [0,3], [2,5] and [1,4]. Position 0 never reaches 2 or 5.
//
// The calls (private compositions carried forward for the Rust export). Pick, a child, summarizes
// offers on key with winner = first by O then eq(row.value, param tie) descending; tie is read only in
// that last term, which never breaks a tie here (m and p are both ships). Its sibling idle lists
// values and is never selected. The parent calls Pick with preferred K and tie ship (selecting board
// and again, the same rows) and again with L: winners m (0) and n (1) on the same offers.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationArgument, calculationInstruction, calculationResult } from "../src/calculation.ts";
import { runCall, runInstanceInstruction, runInstruction, runResults, type ProgramGraph } from "../src/program.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import {
  ar, bs, BOARD, clean, decl, enc, fld, FIRST, I_, itemsOf, K, KEY_T, L, LIST, O_TERMS, OFFER_ROW, OFFERS, offersHex, opd, orderOf, PARAMS,
  preferredHex, program, requestsHex, sha, summarize, tx, X, type Offer,
} from "./prefer-fixture.ts";

const ALL6: Offer[] = [...OFFERS, ...OFFERS.map((o) => ({ ...o, at: "z" as const }))];
const V_ROW = ar("0e", ar(ar(tx("verdicts"), ar("0c", "02"))));
const X_T = ar("0d", ar("0e", ar(ar(tx("left"), V_ROW), ar(tx("position"), "01"), ar(tx("value"), "02"))));
const PROJECT_V = I_.project(opd("board", "rows"), X.record(["verdicts", fld("verdicts")]));
const EXPAND = (from: string) => ar(tx("expand"), from, fld("verdicts"));
const COPIES = clean(program({
  params: PARAMS,
  instructions: [decl.ins("board", BOARD()), decl.ins("v", PROJECT_V), decl.ins("x", EXPAND(opd("v", "rows")))],
  outputs: [decl.out("opened", X_T, opd("x", "rows"))],
}));
const ECHO = clean(program({ params: [decl.param("p", "relation", ar("0d", V_ROW))], outputs: [decl.out("out", ar("0d", V_ROW), opd("p"))] }));
const ECHO_IMPORT = imp("echo", sha(ECHO), iface([decl.param("p", "relation", ar("0d", V_ROW))], [], [port("out", ar("0d", V_ROW))]));
const THROUGH = clean(program({
  params: PARAMS, imports: [ECHO_IMPORT],
  instructions: [decl.ins("board", BOARD()), decl.ins("v", PROJECT_V), decl.ins("c", call("echo", [arg("p", "relation", opd("v", "rows"))], [], ["out"])),
    decl.ins("x", EXPAND(opd("c", "out")))],
  outputs: [decl.out("opened", X_T, opd("x", "rows"))],
}));
/** An executed root instruction, asserted. */
const ex = (run: Parameters<typeof runInstruction>[0], k: number) => {
  const x = runInstruction(run, k);
  assert.ok(x.executed);
  return x;
};
const argsAll = () => [
  ["requests", value(requestsHex(["t", "z"]))], ["offers", value(offersHex(ALL6))], ["preferred", value(preferredHex("K"))],
] as [string, ReturnType<typeof value>][];

describe("§24: follow both copies", () => {
  const EXPECT = [[0, 3], [2, 5], [1, 4]];
  test("direct: one projected row from both board rows, three positions, producers [0,3], [2,5], [1,4] on execution and calculation", () => {
    const p = retain({ selection: () => selectionOf(COPIES, []), args: argsAll, answers: ["opened"], table: () => [] });
    assert.ok(p.r.outcome.ok);
    const run = p.r.outcome.run;
    const graph = graphOf(COPIES, []);
    const calc = calculated(itemsOf(p).basis, graph);
    const paths = [
      { board: ex(run, 0).summary!, v: ex(run, 1).operation!, x: ex(run, 2).operation! },
      (() => {
        const b = calculationInstruction(calc, 0, 0);
        const v = calculationInstruction(calc, 0, 1);
        const x = calculationInstruction(calc, 0, 2);
        assert.ok(b.executed && b.operation === "summarize" && v.executed && v.operation === "project" && x.executed && x.operation === "expand");
        return { board: b.run, v: v.run, x: x.run };
      })(),
    ];
    for (const { board, v, x } of paths) {
      assert.deepEqual([board.ordering(0, 1), board.ordering(1, 1)], [[0, 2, 1], [3, 5, 4]]);
      const vl = v.links();
      assert.ok(vl.kind === "project");
      assert.deepEqual(vl.contributors, [[0, 1]]);
      assert.equal(x.resultSize, 3);
      const traced = [0, 1, 2].map((j) => {
        const [input, position] = x.expansionSource(j);
        assert.deepEqual([input, position], [0, j]);
        return vl.contributors[input]!.map((b: number) => board.listProducer(b, 1, position!));
      });
      assert.deepEqual(traced, EXPECT);
      // The first ship position never reaches the second ship's producers.
      assert.ok(!traced[0]!.some((q) => EXPECT[1]!.includes(q)));
    }
  });

  test("through a call: the expanded list follows the port to the child's argument and back to both board rows", () => {
    const p = retain({ selection: () => selectionOf(THROUGH, [ECHO]), args: argsAll, answers: ["opened"], table: () => [] });
    assert.ok(p.r.outcome.ok);
    const run = p.r.outcome.run;
    const c = runCall(run, 0, 2);
    assert.ok(c.executed);
    // The child's argument is v's result and its port the same Value.
    assert.equal(c.arguments[0], ex(run, 1).value);
    assert.equal(c.ports[0]!.value, c.arguments[0]);
    const calc = calculated(itemsOf(p).basis, graphOf(THROUGH, [ECHO]));
    const cc = calculationInstruction(calc, 0, 2);
    assert.ok(cc.executed && cc.operation === "call");
    const v = calculationInstruction(calc, 0, 1);
    assert.ok(v.executed && v.operation === "project");
    assert.equal(cc.arguments[0], v.value);
    const childArg = calculationArgument(calc, cc.child, 0);
    assert.ok(childArg.present);
    assert.equal(childArg.value, v.value);
    assert.equal(calculationResult(calc, cc.child, 0).value, cc.ports[0]);
    const x = calculationInstruction(calc, 0, 3);
    const b = calculationInstruction(calc, 0, 0);
    assert.ok(x.executed && x.operation === "expand" && b.executed && b.operation === "summarize");
    assert.equal(x.run.input, cc.ports[0]);
    const vl = v.run.links();
    assert.ok(vl.kind === "project");
    const traced = [0, 1, 2].map((j) => {
      const [input, position] = x.run.expansionSource(j);
      return vl.contributors[input]!.map((r) => b.run.listProducer(r, 1, position!));
    });
    assert.deepEqual(traced, [[0, 3], [2, 5], [1, 4]]);
  });

  test("the same list supplied as a relation opens to the same three positions with no link back to offers", () => {
    const SUPPLIED = clean(program({
      params: [decl.param("v", "relation", ar("0d", V_ROW))], instructions: [decl.ins("x", EXPAND(opd("v")))], outputs: [decl.out("opened", X_T, opd("x", "rows"))],
    }));
    const listed = value(clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1") + ar("0d", V_ROW) + ar(ar(ar(tx("ship"), tx("ship"), tx("block"))))));
    const p = retain({ selection: () => selectionOf(SUPPLIED, []), args: () => [["v", listed]], answers: ["opened"], table: () => [] });
    assert.ok(p.r.outcome.ok);
    const direct = retain({ selection: () => selectionOf(COPIES, []), args: argsAll, answers: ["opened"], table: () => [] });
    assert.ok(direct.r.outcome.ok);
    assert.equal(enc(runResults(p.r.outcome.run)[0]!.value), enc(runResults(direct.r.outcome.run)[0]!.value));
    const x = ex(p.r.outcome.run, 0).operation!;
    assert.deepEqual([0, 1, 2].map((j) => x.expansionSource(j)), [[0, 0], [0, 1], [0, 2]]);
    // The input is the supplied argument itself: no producing instruction exists to follow.
    assert.equal(x.input, listed);
  });
});

// ---------------------------------------------------------------------------------------------
// A child summary called twice

const PICK_T = ar("0d", ar("0e", ar(ar(tx("key"), KEY_T), ar(tx("winner"), ar("0b", OFFER_ROW)))));
const IDLE_T = ar("0d", ar("0e", ar(ar(tx("key"), KEY_T), ar(tx("l"), ar("0c", "02")))));
const TIE_TERM = X.bin("eq", fld("value"), X.param("tie"));
const PICK_PARAMS = [...PARAMS, decl.param("tie", "value", "02")];
const PICK = clean(program({
  params: PICK_PARAMS,
  instructions: [
    decl.ins("board", summarize(opd("requests"), opd("offers"), fld("key"), [["winner", FIRST(orderOf(...O_TERMS, [TIE_TERM, "desc"]))]])),
    decl.ins("idle", summarize(opd("requests"), opd("offers"), fld("key"), [["l", LIST(fld("value"), orderOf())]])),
  ],
  outputs: [decl.out("board", PICK_T, opd("board", "rows")), decl.out("again", PICK_T, opd("board", "rows")), decl.out("idle", IDLE_T, opd("idle", "rows"))],
}));
const PICK_IFACE = iface(PICK_PARAMS, [], [port("board", PICK_T), port("again", PICK_T), port("idle", IDLE_T)]);
const pickCall = (who: string, selected: readonly string[]) => call("pick", [
  arg("requests", "relation", opd("requests")), arg("offers", "relation", opd("offers")), arg("preferred", "value", X.literal("07", bs(who))),
  arg("tie", "value", X.literal("02", tx("ship"))),
], [], selected);
const TWICE = clean(program({
  params: PARAMS.slice(0, 2), imports: [imp("pick", sha(PICK), PICK_IFACE)],
  instructions: [decl.ins("a", pickCall(K, ["board", "again"])), decl.ins("b", pickCall(L, ["board"]))],
  outputs: [decl.out("ka", PICK_T, opd("a", "board")), decl.out("kb", PICK_T, opd("a", "again")), decl.out("lb", PICK_T, opd("b", "board"))],
}));

describe("a child summary called twice with different preferences", () => {
  test("separate winners m and n, equal sibling ports, a later-term parameter bound, an idle sibling: execution and calculation", () => {
    const args = () => [["requests", value(requestsHex(["t"]))], ["offers", value(offersHex(OFFERS))]] as [string, ReturnType<typeof value>][];
    const graph: ProgramGraph = graphOf(TWICE, [PICK]);
    const p = retain({ selection: () => selectionOf(TWICE, [PICK]), args, answers: ["ka", "kb", "lb"], table: () => [] });
    assert.ok(p.r.outcome.ok);
    const run = p.r.outcome.run;
    const a = runCall(run, 0, 0);
    const b = runCall(run, 0, 1);
    assert.ok(a.executed && b.executed);
    assert.notEqual(a.child, b.child);
    // Equal sibling ports: board and again are the same rows.
    assert.equal(enc(a.ports[0]!.value), enc(a.ports[1]!.value));
    const inst = (child: number, k: number) => {
      const x = runInstanceInstruction(run, child, k);
      assert.ok(x.executed);
      return x;
    };
    const winners = [a.child, b.child].map((child) => inst(child, 0).summary!.winner(0, 0));
    assert.deepEqual(winners, [0, 1]);
    // The later term ran on every row of each call, with tie bound: 3 rows × (6 + 4) occurrences of O and the tie term, plus 2 for grouping each.
    assert.deepEqual([a.child, b.child].map((child) => inst(child, 0).occurrences), [36, 36]);
    // The idle sibling never ran in either call.
    assert.deepEqual([a.child, b.child].map((child) => runInstanceInstruction(run, child, 1).executed), [false, false]);
    const calc = calculated(itemsOf(p).basis, graph);
    const ca = calculationInstruction(calc, 0, 0);
    const cb = calculationInstruction(calc, 0, 1);
    assert.ok(ca.executed && ca.operation === "call" && cb.executed && cb.operation === "call");
    const cw = [ca.child, cb.child].map((child) => {
      const s = calculationInstruction(calc, child, 0);
      assert.ok(s.executed && s.operation === "summarize");
      return [s.run.winner(0, 0), s.run.ordering(0, 0)];
    });
    assert.deepEqual(cw, [[0, [0, 2, 1]], [1, [1, 0, 2]]]);
    assert.deepEqual([ca.child, cb.child].map((child) => calculationInstruction(calc, child, 1).executed), [false, false]);
    for (const child of [ca.child, cb.child]) {
      const tie = calculationArgument(calc, child, 3);
      assert.ok(tie.present);
      assert.equal(enc(tie.value), clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1") + "02" + tx("ship")));
    }
    assert.equal(enc(ca.ports[0]!), enc(ca.ports[1]!));
  });
});
