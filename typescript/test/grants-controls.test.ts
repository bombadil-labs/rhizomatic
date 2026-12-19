// Slice 3.48 (docs/alg2/3-48-program-grants.md), evidence 4: the four positive private execution
// controls and the demand cases. Each control is a program by hand on the lab at Withdraw with u
// bound to (M, A). Its expected groups, hits, decisions and survivors are derived in the comment
// before each test from handoff §1, §20's grants and chapter 08 §§4–6, never from the witness. The
// four controls are recorded for shared vectors before the Rust export:
//
// 1. An earlier correction port. first suppresses n → b under Permit's test 0 (hits [2,3]); its
//    decisions hold one row (suppress, true, n, b). second's exists reads first.decisions with
//    E = F = source and predicate g.effective: group [0], hit [0], so second disputes n → b. n has no
//    incoming negation, so the dispute is effective; a dispute removes no seed: survivors {b}.
// 2. Two selected ports of one call. split keeps toA = grants with target a ([n,{K},a]) and toB =
//    those with target b (rows 0–3 in typed order). With wanted K, test 0 over toB has group [1,2,3]
//    and hits [2,3] and wins; test 1 over toA has group [0] and hit [0] but loses to test 0.
// 3. Two calls to one program with different grants. The child judges n → b under Permit's test 0
//    alone. With all five grants it suppresses: survivors {}. With grants 1 and 4 (§20) the group is
//    [0,1] with no hit: ignored, survivors {b}.
// 4. A restricted slot. The table is (A, M) and u = (A, M). The call narrows the child's slot v to
//    parent position 1, M alone. The child reads body n in v and judges n → b in v: M's one Header
//    row is the group [0] and hits when its author J is inspect. The hit's read row has one
//    contributor, demand 0, component 0 of v, which is table column 1: M, not A.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { correctionJudgment } from "../src/correct.ts";
import {
  runCall, runCorrection, runExistsOperand, runInstance, runInstruction, runProgramContext, runResults, runSlot, type Restriction, type ProgramGraph,
  type ProgramRun, type RunProgramResult,
} from "../src/program.ts";
import { contributorsAt, strictDemand } from "../src/strict.ts";
import { encodeValue, judgmentExists, judgmentSite, type Value } from "../src/value.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { labOf, tableOf, type Lab } from "./handoff-fixture.ts";
import { valueOf, arrayItems, retain, type RetainInputs } from "./retain-fixture.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { calculationExists, calculationContributors, calculationUse } from "../src/calculation.ts";
import { transport, verifyClaim } from "./reproduce-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { basisBytes } from "../src/basis.ts";
import {
  a, ar, b, B_T, bs, boolHex, correctOf, EXISTS, FALSE, G_T, GRANT_EXISTS, grantsHex, HEADER_EXISTS, HEADERS, hex, I_T, J, K, keyHex, n, OUTPUTS,
  PARAMS, permit, permitRule, R_T, refsHex, ROLES_HEX, sha, T_T, tx, JUDGE, TWICE, itemsOf, claimOfItems,
} from "./grants-fixture.ts";

const rowField = (nm: string) => X.field(X.row, nm);
const gField = (nm: string) => X.field(rowField("g"), nm);
const ruleOf = (tests: readonly (readonly [string, string])[], fallback = "ignore") => ar(ar(...tests.map(([e, x]) => ar(e, tx(x)))), tx(fallback));
const correct = (D: string, slot: string, rule: string) => ar(tx("correct"), D, tx(slot), opd("roles"), tx(slot), tx(slot), rule);
const enc = (v: Value) => hex(encodeValue(v).bytes);
const standaloneOf = (pairHex: string) => enc(valueOf(pairHex));

/** One context run on the lab at Withdraw. */
function go(graph: ProgramGraph, args: readonly (readonly [string, string])[], selection: readonly string[], o: {
  lab?: Lab; order?: ("M" | "A")[]; restrictions?: Restriction[];
} = {}): RunProgramResult {
  return runProgramContext(graph, args.map(([nm, h]) => [nm, valueOf(h)] as const), selection, null,
    tableOf(o.lab ?? labOf("withdraw"), [], { order: o.order ?? ["M", "A"] }), [["u", [0, 1]]], o.restrictions ?? [], () => true);
}
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, refusal(r));
  return r.run;
};
const judgmentOf = (run: ProgramRun, instance: number, instruction: number, row = 0) => {
  const c = runCorrection(run, instance, instruction);
  assert.ok(c.executed);
  return correctionJudgment(c.correction, row)!;
};

/** Check the transported Basis and repeat on a fresh lab, with the producer's routes closed. */
function offline(root: string, children: string[], args: readonly (readonly [string, string])[], restricted = false) {
  const order: ("A" | "M")[] = restricted ? ["A", "M"] : ["M", "A"];
  const recipient: RetainInputs = {
    selection: () => selectionOf(root, children), args: () => args.map(([nm, h]) => [nm, valueOf(h)] as const),
    answers: ["survivors"], candidates: restricted ? [] : ["decisions"],
    table: (log) => tableOf(labOf("withdraw"), log as never, { order }), assignments: [["u", [0, 1]]],
    restrictions: restricted ? [[[0], 0, [[1]]]] : [],
  };
  const claim = claimOfItems(itemsOf(retain(recipient)));
  const lab = labOf("withdraw");
  const { rosters, bodies, held } = transport(order.map((name) => lab[name]), order, claim.evaluation);
  assert.ok(verifyClaim(claim, recipient, { rosters, bodies, held }).r.ok);
  return calculated(claim.basis, graphOf(root, children));
}

// ---------------------------------------------------------------------------------------------
// 1. An earlier correction port

const CHAIN = program({
  params: [decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("grants", "relation", G_T), decl.param("wanted", "value", "07")],
  slots: [decl.slot("u")],
  instructions: [
    decl.ins("first", correct(opd("D"), "u", ruleOf([[GRANT_EXISTS(), "suppress"]]))),
    decl.ins("second", correct(opd("D"), "u", ruleOf([[EXISTS(opd("first", "decisions"), rowField("source"), rowField("source"), gField("effective")), "dispute"]]))),
  ],
  outputs: [decl.out("survivors", I_T, opd("second", "survivors")), decl.out("decisions", T_T, opd("second", "decisions"))],
});
const CHAIN_ARGS = [["D", refsHex(b)], ["roles", ROLES_HEX], ["grants", grantsHex()], ["wanted", keyHex(K)]] as const;
const T_ROW = (d: string, e: boolean, s: string, t: string) => ar(tx(d), e ? "f5" : "f4", bs(s), bs(t));

describe("private control 1: an exists operand is an earlier correction's port", () => {
  test("second reads first.decisions: group [0], hit [0], an effective dispute; b survives", () => {
    const run = ran(go(graphOf(CHAIN, []), CHAIN_ARGS, ["survivors", "decisions"]));
    const out = runResults(run).map((x) => enc(x.value));
    assert.deepEqual(out, [standaloneOf(refsHex(b)), standaloneOf(ar(T_T, ar(T_ROW("dispute", true, n, b))))]);
    const first = runCorrection(run, 0, 0);
    assert.ok(first.executed);
    assert.equal(enc(first.ports[2]!.value), standaloneOf(ar(T_T, ar(T_ROW("suppress", true, n, b)))));
    const op = runExistsOperand(run, 0, 1, 0, 0)!;
    assert.deepEqual([op.operand, op.link], [2, { kind: "instruction", instruction: 0, label: "decisions" }]);
    // The same Value the producer returned, not an equal copy.
    assert.equal(op.value, first.ports[2]!.value);
    const e = judgmentExists(judgmentOf(run, 0, 1), 0, 0)!;
    assert.deepEqual([e.group, e.hits], [[0], [0]]);
    assert.equal(e.rows, first.ports[2]!.value);
  });

  test("the same groups through Replay and the calculation of its Basis", () => {
    const calc = offline(CHAIN, [], CHAIN_ARGS);
    const e = calculationExists(calc, 1, 0, 0, 0)!;
    assert.deepEqual(e.link, { kind: "instruction", instruction: 0, label: "decisions", port: 2 });
    assert.deepEqual([e.group, e.hits], [[0], [0]]);
  });
});

// ---------------------------------------------------------------------------------------------
// 2. Two selected ports of one call

const SPLIT = program({
  params: [decl.param("p", "relation", G_T)],
  instructions: [
    decl.ins("onA", ar(tx("where"), opd("p"), X.bin("eq", rowField("target"), X.literal("06", bs(a))))),
    decl.ins("onB", ar(tx("where"), opd("p"), X.bin("eq", rowField("target"), X.literal("06", bs(b))))),
  ],
  outputs: [decl.out("toA", G_T, opd("onA", "rows")), decl.out("toB", G_T, opd("onB", "rows"))],
});
const SPLIT_IFACE = iface([decl.param("p", "relation", G_T)], [], [port("toA", G_T), port("toB", G_T)]);
const signed = (A: string) => EXISTS(A, rowField("source"), rowField("ref"), X.bin("member", X.param("wanted"), gField("sourceSigners")));
const PORTS = program({
  params: [decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("grants", "relation", G_T), decl.param("wanted", "value", "07")],
  slots: [decl.slot("u")],
  imports: [imp("split", sha(SPLIT), SPLIT_IFACE)],
  instructions: [
    decl.ins("copy", call("split", [arg("p", "relation", opd("grants"))], [], ["toA", "toB"])),
    decl.ins("fix", correct(opd("D"), "u", ruleOf([[signed(opd("copy", "toB")), "suppress"], [signed(opd("copy", "toA")), "dispute"]]))),
  ],
  outputs: [decl.out("survivors", I_T, opd("fix", "survivors")), decl.out("decisions", T_T, opd("fix", "decisions"))],
});

describe("private control 2: two selected ports of one call", () => {
  test("toB and toA bind their own ports: groups [1,2,3] and [0], hits [2,3] and [0]; test 0 suppresses", () => {
    const run = ran(go(graphOf(PORTS, [SPLIT]), CHAIN_ARGS, ["survivors", "decisions"]));
    const cc = runCall(run, 0, 0);
    assert.ok(cc.executed);
    const [toA, toB] = cc.ports.map((x) => x.value);
    assert.equal(enc(toA!), standaloneOf(grantsHex([4])));
    assert.equal(enc(toB!), standaloneOf(grantsHex([0, 1, 2, 3])));
    const j = judgmentOf(run, 0, 1);
    const e0 = judgmentExists(j, 0, 0)!;
    const e1 = judgmentExists(j, 1, 0)!;
    assert.deepEqual([e0.group, e0.hits, e1.group, e1.hits], [[1, 2, 3], [2, 3], [0], [0]]);
    assert.equal(e0.rows, toB);
    assert.equal(e1.rows, toA);
    assert.deepEqual(runExistsOperand(run, 0, 1, 0, 0)!.link, { kind: "instruction", instruction: 0, label: "toB" });
    assert.deepEqual(runExistsOperand(run, 0, 1, 1, 0)!.link, { kind: "instruction", instruction: 0, label: "toA" });
    assert.equal(enc(runResults(run)[1]!.value), standaloneOf(ar(T_T, ar(T_ROW("suppress", true, n, b)))));
    const calc = offline(PORTS, [SPLIT], CHAIN_ARGS);
    const first = calculationExists(calc, 0, 0, 0, 0)!;
    const second = calculationExists(calc, 0, 0, 1, 0)!;
    assert.deepEqual([first.group, first.hits, second.group, second.hits], [[1, 2, 3], [2, 3], [0], [0]]);
    assert.deepEqual([first.link, second.link], [
      { kind: "instruction", instruction: 0, label: "toB", port: 1 },
      { kind: "instruction", instruction: 0, label: "toA", port: 0 },
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
// 3. Two calls to one program with different grants

describe("private control 3: two calls to one program with different grants", () => {
  test("each child judges its own grants: suppress with all five, ignore with grants 1 and 4", () => {
    const run = ran(go(graphOf(TWICE, [JUDGE]),
      [["D", refsHex(b)], ["roles", ROLES_HEX], ["all", grantsHex()], ["some", grantsHex([1, 4])], ["wanted", keyHex(K)]], ["one", "two"]));
    assert.deepEqual(runResults(run).map((x) => enc(x.value)), [standaloneOf(refsHex()), standaloneOf(refsHex(b))]);
    const c1 = runCall(run, 0, 0);
    const c2 = runCall(run, 0, 1);
    assert.ok(c1.executed && c2.executed);
    const e1 = judgmentExists(judgmentOf(run, c1.child, 0), 0, 0)!;
    const e2 = judgmentExists(judgmentOf(run, c2.child, 0), 0, 0)!;
    assert.deepEqual([e1.group, e1.hits, e2.group, e2.hits], [[1, 2, 3, 4], [2, 3], [0, 1], []]);
    assert.equal(e1.rows, runInstance(run, c1.child).arguments[2]);
    assert.equal(e2.rows, runInstance(run, c2.child).arguments[2]);
    assert.notEqual(enc(e1.rows), enc(e2.rows));
  });
});

// ---------------------------------------------------------------------------------------------
// 4. A restricted slot

const READER = program({
  params: [decl.param("keys", "relation", I_T), decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("inspect", "value", "07")],
  slots: [decl.slot("v")],
  instructions: [
    decl.ins("h", ar(tx("read"), tx("v"), tx("body"), opd("keys"))),
    decl.ins("fix", correct(opd("D"), "v", ruleOf([[HEADER_EXISTS({ A: opd("h", "rows") }), "suppress"]]))),
  ],
  outputs: [decl.out("survivors", I_T, opd("fix", "survivors")), decl.out("seen", B_T, opd("h", "rows"))],
});
const READER_PARAMS = [decl.param("keys", "relation", I_T), decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("inspect", "value", "07")];
const READER_IFACE = iface(READER_PARAMS, [decl.slot("v")], [port("survivors", I_T), port("seen", B_T)]);
const OUTER = program({
  params: READER_PARAMS,
  slots: [decl.slot("u")],
  imports: [imp("reader", sha(READER), READER_IFACE)],
  instructions: [decl.ins("c", call("reader",
    [arg("keys", "relation", opd("keys")), arg("D", "relation", opd("D")), arg("roles", "relation", opd("roles")), arg("inspect", "value", X.param("inspect"))],
    [src("v", "u")], ["survivors"]))],
  outputs: [decl.out("survivors", I_T, opd("c", "survivors"))],
});

describe("private control 4: a child hit through a restricted slot", () => {
  test("v narrowed to M at table column 1: the hit's row traces to component 0 of v, column 1, M", () => {
    const run = ran(go(graphOf(OUTER, [READER]), [["keys", refsHex(n)], ["D", refsHex(b)], ["roles", ROLES_HEX], ["inspect", keyHex(J)]], ["survivors"],
      { order: ["A", "M"], restrictions: [[[0], 0, [[1]]]] }));
    assert.equal(enc(runResults(run)[0]!.value), standaloneOf(refsHex()));
    const c = runCall(run, 0, 0);
    assert.ok(c.executed);
    const v = runSlot(run, c.child, 0);
    assert.deepEqual([v.components, v.names], [[1], ["M"]]);
    const e = judgmentExists(judgmentOf(run, c.child, 1), 0, 0)!;
    assert.deepEqual([e.group, e.hits], [[0], [0]]);
    const childRead = runExistsOperand(run, c.child, 1, 0, 0)!;
    assert.deepEqual(childRead.link, { kind: "instruction", instruction: 0, label: "rows" });
    assert.equal(childRead.value, e.rows);
    // Row 0's one contributor is demand 0: key 0, component 0 of v, which is table column 1.
    const r0 = runInstanceInstructionOf(run, c.child, 0);
    const contributors = contributorsAt(r0, 0);
    assert.deepEqual(contributors, [{ demand: strictDemand(r0, 0, 0).demand, row: 0 }]);
    assert.equal(v.components[0], 1);
    const calc = offline(OUTER, [READER], [["keys", refsHex(n)], ["D", refsHex(b)], ["roles", ROLES_HEX], ["inspect", keyHex(J)]], true);
    const site = calculationExists(calc, 0, 0, 0, 0)!;
    assert.deepEqual([site.group, site.hits], [[0], [0]]);
    assert.deepEqual(calculationContributors(calc, 0, 0), [{ use: 0, row: 0 }]);
    const use = calculationUse(calc, 0);
    assert.deepEqual([use.member, use.component], [0, 1]);
  });
});

import { runInstanceInstruction } from "../src/program.ts";
import type { StrictRead } from "../src/strict.ts";
function runInstanceInstructionOf(run: ProgramRun, instance: number, instruction: number): StrictRead {
  const x = runInstanceInstruction(run, instance, instruction);
  assert.ok(x.executed && x.read !== null);
  return x.read;
}

// ---------------------------------------------------------------------------------------------
// Equal siblings: two ports of one call that carry the same Value are still two operands

const ECHO = program({
  params: [decl.param("p", "relation", G_T)],
  outputs: [decl.out("left", G_T, opd("p")), decl.out("right", G_T, opd("p"))],
});
const ECHO_IFACE = iface([decl.param("p", "relation", G_T)], [], [port("left", G_T), port("right", G_T)]);

describe("equal siblings: a site follows its own producer port, not an equal Value", () => {
  test("echo's left and right are both p: test 0 traces to right (operand 2), test 1 to left (operand 3)", () => {
    const h = permit({
      imports: [imp("echo", sha(ECHO), ECHO_IFACE)],
      before: [decl.ins("copy", call("echo", [arg("p", "relation", opd("grants"))], [], ["left", "right"]))],
      test0: GRANT_EXISTS({ A: opd("copy", "right") }),
      second: GRANT_EXISTS({ A: opd("copy", "left") }),
    });
    const run = ran(go(graphOf(h, [ECHO]), permitArgs(), ["keep"]));
    const r = runExistsOperand(run, 0, 2, 0, 0)!;
    const l = runExistsOperand(run, 0, 2, 1, 0)!;
    assert.deepEqual([r.operand, r.link, l.operand, l.link], [
      2, { kind: "instruction", instruction: 1, label: "right" }, 3, { kind: "instruction", instruction: 1, label: "left" },
    ]);
    // The same Value object flows through both ports.
    assert.equal(r.value, l.value);
    const j = judgmentOf(run, 0, 2);
    assert.deepEqual([judgmentExists(j, 0, 0)!.hits, judgmentExists(j, 1, 0)!.hits], [[2, 3], [2, 3]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Demand cases (Permit and its variants)

const permitArgs = (o: { D?: string[]; roles?: boolean; grants?: number[] } = {}): [string, string][] => [
  ["D", refsHex(...(o.D ?? [b]))], ["roles", o.roles === false ? ar(R_T, ar()) : ROLES_HEX], ["keys", refsHex(n)], ["grants", grantsHex(o.grants)],
  ["wanted", keyHex(K)], ["inspect", keyHex(J)], ["idle", boolHex(false)],
];

describe("demand: hidden parameters, idle siblings, empty operands, no roles, undemanded candidates", () => {
  test("a hidden value parameter in E, F and the predicate is demanded, even with no pair; the Basis carries it", () => {
    const hidden = X.bin("and", FALSE, EXISTS(opd("grants"),
      ar(tx("if"), X.param("hE"), rowField("source"), rowField("source")),
      ar(tx("if"), X.param("hF"), rowField("ref"), rowField("ref")),
      X.param("hP")));
    const h = program({
      params: [...PARAMS, decl.param("hE", "value", "00"), decl.param("hF", "value", "00"), decl.param("hP", "value", "00")],
      slots: [decl.slot("u")],
      instructions: [HEADERS, decl.ins("fix", correctOf(permitRule({ second: hidden })))],
      outputs: OUTPUTS,
    });
    for (const D of [[b], []]) {
      const args = [...permitArgs({ D }), ["hE", boolHex(true)], ["hF", boolHex(true)], ["hP", boolHex(true)]] as [string, string][];
      const p = retain({
        selection: () => selectionOf(h, []), args: () => args.map(([nm, x]) => [nm, valueOf(x)] as const), answers: ["keep"], candidates: [],
        table: (log) => tableOf(labOf("withdraw"), log as never, { order: ["M", "A"] }), assignments: [["u", [0, 1]]],
      });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const basis = hex(basisBytes(p.r.basis!));
      const items = arrayItems(basis);
      const ordinals = arrayItems(items[6]!).map((e) => arrayItems(e)[0]);
      // D, roles, grants, wanted, then hE (7), hF (8) and hP (9). The hidden test replaced the header
      // test, so neither keys (2), inspect (5) nor idle (6) is demanded.
      assert.deepEqual(ordinals, ["00", "01", "03", "04", "07", "08", "09"]);
      const graph = graphOf(h, []);
      assert.equal(stage(basis, graph), "pass");
      for (const k of [4, 5, 6]) {
        const dropped = [...items];
        dropped[6] = ar(...arrayItems(items[6]!).filter((_, i) => i !== k));
        assert.equal(stage(ar(...dropped), graph), "inputs", `drop ${ordinals[k]}`);
      }
    }
  });

  test("an idle sibling correction and its only read never run; Permit asks the same six questions", () => {
    const extra = decl.ins("extra", ar(tx("read"), tx("u"), tx("proof"), opd("keys")));
    const spare = decl.ins("spare", correctOf(permitRule({
      second: HEADER_EXISTS({ A: opd("extra", "rows"), predicate: X.bin("eq", X.field(gField("value"), "signer"), X.param("inspect")) }),
    })));
    const h = permit({ after: [extra, spare] });
    const log: unknown[] = [];
    const r = runProgramContext(graphOf(h, []), permitArgs().map(([nm, x]) => [nm, valueOf(x)] as const), ["keep"], null,
      tableOf(labOf("withdraw"), log as never, { order: ["M", "A"] }), [["u", [0, 1]]], [], () => true);
    const run = ran(r);
    assert.deepEqual([runInstruction(run, 2).executed, runCorrection(run, 0, 3).executed], [false, false]);
    assert.equal((log as { kind: string }[]).filter((x) => x.kind === "answer").length, 6);
  });

  test("an empty operand: group [] and the fallback ignores; no roles: no pair, the read still runs", () => {
    const empty = ran(go(graphOf(permit(), []), permitArgs({ grants: [] }), ["keep", "decisions"]));
    const e = judgmentExists(judgmentOf(empty, 0, 1), 0, 0)!;
    assert.deepEqual([e.group, e.hits, enc(runResults(empty)[0]!.value)], [[], [], standaloneOf(refsHex(b))]);
    assert.deepEqual(judgmentSite(judgmentOf(empty, 0, 1), 0, 0), { matched: false, witnesses: [] });
    const noRoles = ran(go(graphOf(permit(), []), permitArgs({ roles: false }), ["keep", "decisions"]));
    assert.equal(runInstruction(noRoles, 0).executed, true);
    assert.deepEqual(runResults(noRoles).map((x) => enc(x.value)), [standaloneOf(refsHex(b)), standaloneOf(ar(T_T, ar()))]);
  });

  test("an equal but undemanded candidate is refused at the root; the demanded one is accepted", () => {
    const again = decl.ins("again", ar(tx("read"), tx("u"), tx("body"), opd("keys")));
    const h = program({
      params: PARAMS, slots: [decl.slot("u")], instructions: [HEADERS, decl.ins("fix", correctOf(permitRule())), again],
      outputs: [...OUTPUTS, decl.out("copy", B_T, opd("again", "rows"))],
    });
    const p = (candidates: string[]) => retain({
      selection: () => selectionOf(h, []), args: () => permitArgs().map(([nm, x]) => [nm, valueOf(x)] as const), answers: ["keep"], candidates,
      table: (log) => tableOf(labOf("withdraw"), log as never, { order: ["M", "A"] }), assignments: [["u", [0, 1]]],
    });
    assert.equal(refusal(p(["seen"]).r.outcome), "ok");
    // copy would equal seen, but no demanded instruction produces it.
    assert.equal(refusal(p(["copy"]).r.outcome), "invalid-binding []");
  });

  test("an earlier read used only in a hidden test, inside a child: the refusal is prefixed by the call", () => {
    const PARENT = program({
      params: PARAMS, slots: [decl.slot("u")],
      imports: [imp("permit", sha(PERMIT_PLAIN()), iface(PARAMS, [decl.slot("u")], [port("keep", I_T)]))],
      instructions: [decl.ins("c", call("permit", [
        arg("D", "relation", opd("D")), arg("roles", "relation", opd("roles")), arg("keys", "relation", opd("keys")), arg("grants", "relation", opd("grants")),
        arg("wanted", "value", X.param("wanted")), arg("inspect", "value", X.param("inspect")), arg("idle", "value", X.param("idle")),
      ], [src("u", "u")], ["keep"]))],
      outputs: [decl.out("keep", I_T, opd("c", "keep"))],
    });
    // Withdraw's question 10 is M's body at n: the hidden test's only read.
    const lab = labOf("withdraw", { withhold: [10] });
    assert.equal(refusal(go(graphOf(PARENT, [PERMIT_PLAIN()]), permitArgs(), ["keep"], { lab })), 'incomplete [["instructions",0],["instructions",0]]');
    assert.equal(refusal(go(graphOf(PARENT, [PERMIT_PLAIN()]), permitArgs(), ["keep"])), "ok");
  });
});

/** Permit with only keep as output: the import interface of a child needs exactly its ports. */
function PERMIT_PLAIN(): string {
  return program({ params: PARAMS, slots: [decl.slot("u")], instructions: [HEADERS, decl.ins("fix", correctOf(permitRule()))], outputs: [OUTPUTS[0]!] });
}
