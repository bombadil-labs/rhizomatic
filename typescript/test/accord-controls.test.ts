// Slice 3.49 (docs/alg2/3-49-program-correlate.md), evidence 3 and 4: private program compositions and
// static controls of a correlate form in a program rule, on the (L,R) stores of ./accord-fixture.ts.
// Every expected hit, decision and survivor is derived in the comment before each test from discovery
// §§8, 16, 18–20 and chapter 08 §§4–6, never from the witness. These compositions are recorded as cases
// to carry into the independent Rust export:
//
// 1. Two calls of one correction with different grants. judge runs Accord's rule in its own slot v.
//    one passes echo's right port (all seven grants) with v = (L,R): §22 under uses, survivors {f}.
//    two omits grant 3 and narrows v to R alone. R holds a, b and d.
//    Only b → f and a → f remain. Grant 4 moves to row 3 and still authorizes both uses pointers
//    at a → f. A stale index would give four hits instead of two even though f falls either way.
//    An earlier ordinary read of pointers(a) in u, and the parent's own correction, come first, so the
//    later source reads of a reuse their table entries at nonzero global use numbers.
// 2. Equal siblings. own's test 0 correlates over echo.right and test 1 over echo.left: one Value
//    through two ports, still two operands (2 and 3), each traced to its own port.
// 3. An ignored pair: seed a alone, ignore on the form, otherwise suppress (discovery §20's last case).
//    c → a hits (0,6): ignored, effective false; its judgment and hits are kept.
// 4. All four forms in one test and a repeated operand: matching, pointer, exists and correlate, then a
//    second correlate over the same grants. Each keeps hits in its own domain; three operand links.
// 5. A hidden earlier read failing before the correction: and(false, correlate(hdr.rows, …)). The read
//    is demanded; withholding its answer refuses incomplete at instructions[0].

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  calculationCorrection, calculationCorrections, calculationCorrelate, calculationCorrelateRow, calculationExists, calculationPair, calculationSite, calculationSourceRead,
  calculationSourceRow, calculationSourceUse, calculationUse, CalculationWork,
} from "../src/calculation.ts";
import { correctionJudgment, inspectCorrection } from "../src/correct.ts";
import {
  checkProgram, programInstruction, runCall, runCorrection, runCorrelateOperand, runExistsOperand, runInstance, runInstruction, runProgramContext,
  runResults, runSlot, type ProgramGraph, type ProgramRun, type Restriction, type RunProgramResult,
} from "../src/program.ts";
import { judgmentCorrelate, judgmentExists, judgmentSite, judgmentSiteKind, ruleCorrelateOperand, ruleOperand } from "../src/value.ts";
import { basisBytes } from "../src/basis.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { transport, verifyClaim } from "./reproduce-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import {
  a, ACCORD_FORM, ACCORD_RULE, accord, accordInputs as inputsFor, accordTable, ar, bs, c, CORRELATE, correctOf, decisionRows, ECHO, ECHO_IFACE,
  EXTRACT_E, f, G_ROWS, G_T, grantsHex, hex, I_T, itemsOf, claimOfItems, K, keyHex, model, PARAMS, refsHex, rolesHex, ruleOf, sha, storesOf, T_T, textHex, tx,
  unhex,
} from "./accord-fixture.ts";
import { L0, qBody, withhold, bodyAt, type Call, type Vary } from "./rows-fixture.ts";
import { POINTER_T, REF_KEY_T, rec } from "./hand.ts";
import { FALSE_LITERAL, TRUE_LITERAL } from "./helpers/programs.ts";
import { enc } from "./helpers/values.ts";

const standaloneOf = (pairHex: string) => enc(valueOf(pairHex));
const P_ROWS_T = ar("0d", rec(["key", REF_KEY_T], ["value", POINTER_T]));
const ARGS5 = (o: { D?: string[]; roles?: string[]; grants?: number[]; role?: string } = {}): [string, string][] => [
  ["D", refsHex(...(o.D ?? [f]))], ["roles", rolesHex(o.roles)], ["grants", grantsHex(o.grants)], ["K", keyHex(K)], ["role", textHex(o.role ?? "uses")],
];

/** One context run on the (L,R) stores with u = (L,R). */
function go(graph: ProgramGraph, args: readonly (readonly [string, string])[], selection: readonly string[], o: {
  vary?: Vary; restrictions?: Restriction[]; log?: Call[];
} = {}): RunProgramResult {
  return runProgramContext(graph, args.map(([nm, h]) => [nm, valueOf(h)] as const), selection, null, accordTable(storesOf(o.vary), o.log ?? []),
    [["u", [0, 1]]], o.restrictions ?? [], () => true);
}
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, refusal(r));
  return r.run;
};
const judgmentOf = (run: ProgramRun, instance: number, instruction: number, row: number) => {
  const x = runCorrection(run, instance, instruction);
  assert.ok(x.executed);
  return correctionJudgment(x.correction, row)!;
};
/** Retain on the (L,R) stores, verify the transported claim with the producer's routes closed, then calculate its Basis. */
function offline(root: string, children: string[], args: readonly (readonly [string, string])[], answers: string[], restrictions: Restriction[] = []) {
  const recipient: RetainInputs = {
    selection: () => selectionOf(root, children), args: () => args.map(([nm, h]) => [nm, valueOf(h)] as const), answers, candidates: [],
    table: (log) => accordTable(storesOf(), log as Call[]), assignments: [["u", [0, 1]]], restrictions,
  };
  const claim = claimOfItems(itemsOf(retain(recipient)));
  const s = storesOf();
  const t = transport([s.L, s.R], ["L", "R"], claim.evaluation);
  assert.ok(verifyClaim(claim, recipient as never, { rosters: t.rosters, bodies: t.bodies, held: t.held }).r.ok, "the transported claim verifies");
  return { calc: calculated(claim.basis, graphOf(root, children)), basis: claim.basis };
}

// ---------------------------------------------------------------------------------------------
// 1 and 2. Two calls with different grants, a restricted slot, a selected port and its equal sibling

const JUDGE_PARAMS = PARAMS();
const JUDGE = program({
  params: JUDGE_PARAMS, slots: [decl.slot("v")],
  instructions: [decl.ins("fix", ar(tx("correct"), opd("D"), tx("v"), opd("roles"), tx("v"), tx("v"), ACCORD_RULE()))],
  outputs: [decl.out("survivors", I_T, opd("fix", "survivors")), decl.out("decisions", T_T, opd("fix", "decisions"))],
});
const JUDGE_IFACE = iface(JUDGE_PARAMS, [decl.slot("v")], [port("survivors", I_T), port("decisions", T_T)]);
const judgeCall = (grants: string) => call("judge",
  [arg("D", "relation", opd("D")), arg("roles", "relation", opd("roles")), arg("grants", "relation", grants), arg("K", "value", X.param("K")),
    arg("role", "value", X.param("role"))], [src("v", "u")], ["survivors"]);
const OWN_RULE = ruleOf([[ACCORD_FORM({ A: opd("copy", "right") }), "suppress"], [ACCORD_FORM({ A: opd("copy", "left") }), "dispute"]], "dispute");
const TWICE = program({
  params: [...PARAMS(), decl.param("some", "relation", G_T), decl.param("keys", "relation", I_T)],
  slots: [decl.slot("u")],
  imports: [imp("echo", sha(ECHO), ECHO_IFACE), imp("judge", sha(JUDGE), JUDGE_IFACE)],
  instructions: [
    decl.ins("head", ar(tx("read"), tx("u"), tx("pointers"), opd("keys"))),
    decl.ins("copy", call("echo", [arg("p", "relation", opd("grants"))], [], ["left", "right"])),
    decl.ins("own", correctOf(OWN_RULE)),
    decl.ins("one", judgeCall(opd("copy", "right"))),
    decl.ins("two", judgeCall(opd("some"))),
  ],
  outputs: [
    decl.out("seen", P_ROWS_T, opd("head", "rows")), decl.out("own", I_T, opd("own", "survivors")),
    decl.out("one", I_T, opd("one", "survivors")), decl.out("two", I_T, opd("two", "survivors")),
  ],
});
const SOME = grantsHex([0, 1, 2, 4, 5, 6]);
const TWICE_ARGS: [string, string][] = [...ARGS5(), ["some", SOME], ["keys", refsHex(a)]];
const RESTRICT: Restriction[] = [[[4], 0, [[1]]]];
const SELECT = ["seen", "own", "one", "two"];

describe("private control 1 and 2: two calls with different grants, a restricted slot, a selected port and its equal sibling", () => {
  test("the run: own and one follow §22 under uses; two judges a → f and b → f in R alone; f falls there", () => {
    const run = ran(go(graphOf(TWICE, [ECHO, JUDGE]), TWICE_ARGS, SELECT, { restrictions: RESTRICT }));
    const out = runResults(run).map((x) => enc(x.value));
    const m = model({ role: "uses" });
    assert.deepEqual(out.slice(1), [m.survivors, m.survivors, standaloneOf(refsHex())]);
    // own: test 0 over right (operand 2), test 1 over left (operand 3): one Value, two ports.
    const r = runCorrelateOperand(run, 0, 2, 0, 0)!;
    const l = runCorrelateOperand(run, 0, 2, 1, 0)!;
    assert.deepEqual([r.operand, r.link, l.operand, l.link], [
      2, { kind: "instruction", instruction: 1, label: "right" }, 3, { kind: "instruction", instruction: 1, label: "left" },
    ]);
    assert.equal(r.value, l.value);
    const copyCall = runCall(run, 0, 1);
    assert.ok(copyCall.executed);
    assert.equal(r.value, copyCall.ports[1]!.value);
    m.pairs.forEach((p, e) => {
      const j = judgmentOf(run, 0, 2, decisionRows(m)[e]!);
      // Both tests run at every pair, after a winner too, and see the same combinations.
      assert.deepEqual([judgmentCorrelate(j, 0, 0)!.combinations, judgmentCorrelate(j, 1, 0)!.combinations], [p.combinations, p.combinations]);
    });
    // one and two: two instances of judge, each with its own grants.
    const one = runCall(run, 0, 3);
    const two = runCall(run, 0, 4);
    assert.ok(one.executed && two.executed);
    assert.notEqual(one.child, two.child);
    const v = runSlot(run, two.child, 0);
    assert.deepEqual([v.components, v.names], [[1], ["R"]]);
    const oneOp = runCorrelateOperand(run, one.child, 0, 0, 0)!;
    const twoOp = runCorrelateOperand(run, two.child, 0, 0, 0)!;
    assert.deepEqual([oneOp.link, twoOp.link], [{ kind: "parameter", parameter: 2 }, { kind: "parameter", parameter: 2 }]);
    assert.equal(oneOp.value, runInstance(run, one.child).arguments[2]);
    assert.equal(twoOp.value, runInstance(run, two.child).arguments[2]);
    assert.equal(enc(twoOp.value!), standaloneOf(SOME));
    const k2 = runCorrection(run, two.child, 0);
    assert.ok(k2.executed);
    assert.equal(inspectCorrection(k2.correction).pairs, 2);
    // In decision order the dispute b → f precedes the suppression a → f.
    const sites = [0, 1].map((row) => judgmentCorrelate(correctionJudgment(k2.correction, row)!, 0, 0)!);
    assert.deepEqual(sites.map((s) => s.combinations), [[], [[0, 3], [1, 3]]]);
    const first = judgmentOf(run, one.child, 0, decisionRows(m)[0]!);
    assert.deepEqual(judgmentCorrelate(first, 0, 0)!.combinations, [[0, 3], [0, 4], [1, 3], [1, 4]]);
  });

  test("Replay and the calculated Basis trace both judge instances, the restricted slot and the reused source entries", () => {
    const { calc } = offline(TWICE, [ECHO, JUDGE], TWICE_ARGS, SELECT, RESTRICT);
    assert.equal(calculationCorrections(calc), 3);
    const [own, one, two] = [0, 1, 2].map((k) => calculationCorrection(calc, k));
    assert.deepEqual([own!.instance, own!.instruction, one!.instruction, two!.instruction], [0, 2, 0, 0]);
    assert.notEqual(one!.instance, two!.instance);
    assert.deepEqual(own!.operands.slice(2), [
      { kind: "instruction", instruction: 1, label: "right", port: 1 }, { kind: "instruction", instruction: 1, label: "left", port: 0 },
    ]);
    assert.deepEqual([one!.operands[2], two!.operands[2]], [{ kind: "parameter", parameter: 2 }, { kind: "parameter", parameter: 2 }]);
    assert.deepEqual([two!.components.S, two!.pairs], [[1], 2]);
    const m = model({ role: "uses" });
    m.pairs.forEach((p, e) => {
      for (const k of [0, 1]) assert.deepEqual(calculationCorrelate(calc, k, e, 0, 0)!.combinations, p.combinations, `correction ${k} pair ${e}`);
      assert.deepEqual(calculationCorrelate(calc, 0, e, 1, 0)!.combinations, p.combinations, "own's test 1 after a winner");
    });
    // two: the a → f site reads R's pointers(a) alone; each hit has one copy, at slot position 0 of v, table column 1.
    // In R alone, incoming quotes at f encounters b before a.
    for (let e = 0; e < 2; e += 1) {
      const site = calculationCorrelate(calc, 2, e, 0, 0)!;
      assert.equal(enc(site.rows), standaloneOf(SOME));
      assert.deepEqual(site.combinations, e === 0 ? [] : [[0, 3], [1, 3]]);
      for (const [i] of site.combinations) {
        const copies = calculationSourceRow(calc, 2, site.read, i).contributors;
        assert.equal(copies.length, 1);
        const use = calculationSourceUse(calc, copies[0]!.use);
        assert.deepEqual([use.member, use.component], [0, 1]);
      }
    }
    // The ordinary read of pointers(a) came first: its two uses are 0 and 1. Every later source use of
    // pointers(a) answers from the same table entries at a nonzero global use number.
    const headEntries = [0, 1].map((u) => calculationUse(calc, u).entry);
    for (const k of [0, 1, 2]) {
      const reads = calculationCorrection(calc, k).sourceReads;
      for (let r = 0; r < reads; r += 1) {
        const read = calculationSourceRead(calc, k, r);
        if (hex(read.ref) !== a) continue;
        assert.ok(read.first > 1, "a later contributor has a nonzero offset");
        for (let w = 0; w < read.width; w += 1) assert.ok(headEntries.includes(calculationSourceUse(calc, read.first + w).entry));
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// 3. An ignored pair

describe("private control 3: an ignored pair keeps its judgment and hits", () => {
  test("seed a, ignore on the form, otherwise suppress: c → a ignored with hit (0,6), effective false; run and Basis agree", () => {
    const h = accord({ rule: ruleOf([[ACCORD_FORM(), "ignore"]], "suppress") });
    const args = ARGS5({ D: [a] });
    const run = ran(go(graphOf(h, []), args, ["keep", "decisions"]));
    const out = runResults(run).map((x) => enc(x.value));
    // c → a is the only pair; an ignored decision is listed with effective false; a survives.
    assert.equal(out[0], standaloneOf(refsHex(a)));
    assert.equal(out[1], standaloneOf(ar(T_T, ar(ar(tx("ignore"), "f4", bs(c), bs(a))))));
    const j = judgmentOf(run, 0, 0, 0);
    assert.deepEqual(judgmentCorrelate(j, 0, 0)!.combinations, [[0, 6]]);
    assert.deepEqual(judgmentSite(j, 0, 0), { matched: true, witnesses: [0] });
    const { calc } = offline(h, [], args, ["keep", "decisions"]);
    const p = calculationPair(calc, 0, 0);
    assert.deepEqual([p.disposition, p.effective, p.admitted], ["ignore", false, false]);
    assert.deepEqual(calculationCorrelate(calc, 0, 0, 0, 0)!.combinations, [[0, 6]]);
  });
});

// ---------------------------------------------------------------------------------------------
// 4. All four forms and a repeated operand

describe("private control 4: four forms in one test and a repeated operand", () => {
  const EXISTS_G = ar(tx("exists"), opd("grants"), X.field(X.row, "source"), X.field(X.row, "ref"), TRUE_LITERAL);
  const MIXED = ruleOf([
    [X.bin("or", X.bin("or", ar(tx("matching"), TRUE_LITERAL), ar(tx("pointer"), TRUE_LITERAL)), X.bin("or", EXISTS_G, ACCORD_FORM())), "suppress"],
    [ACCORD_FORM(), "dispute"],
  ], "dispute");
  test("operand links D, roles, then grants three times in test then tree order; each site in its own domain", () => {
    const h = accord({ rule: MIXED });
    const r = checkProgram(unhex(h));
    assert.ok(r.ok, refusal(r));
    const fix = programInstruction(r.plan, 0);
    assert.deepEqual(fix.operands.map((x) => (x.kind === "parameter" ? x.parameter : -1)), [0, 1, 2, 2, 2]);
    const rule = fix.correct!.rule;
    assert.deepEqual([ruleOperand(rule, 0, 2), ruleCorrelateOperand(rule, 0, 3), ruleCorrelateOperand(rule, 1, 0)], [0, 1, 2]);
    assert.deepEqual([ruleCorrelateOperand(rule, 0, 2), ruleOperand(rule, 0, 3), ruleOperand(rule, 0, 0), ruleCorrelateOperand(rule, 0, 1)], [null, null, null, null]);
    const run = ran(go(graphOf(h, []), ARGS5(), ["keep"]));
    const m = model();
    // Every test-0 site suppresses here (matching(true) holds at each pair), so the decisions rows differ
    // from Accord's: find a → f as the one pair whose source read has four rows.
    const k0 = runCorrection(run, 0, 0);
    assert.ok(k0.executed);
    const j = [0, 1, 2, 3, 4].map((row) => correctionJudgment(k0.correction, row)!).find((x) => judgmentCorrelate(x, 1, 0)!.sources === 4)!;
    assert.deepEqual([0, 1, 2, 3].map((s) => judgmentSiteKind(j, 0, s)), ["matching", "pointer", "exists", "correlate"]);
    // matching: every member of a → f's incoming group; pointer: every row of pointers(a); exists: grants
    // whose ref is a (2, 3, 4); correlate: the source rows with a hit (0 and 1).
    const pointerRows = judgmentSite(j, 0, 1).witnesses;
    assert.deepEqual(pointerRows, [0, 1, 2, 3]);
    assert.deepEqual(judgmentExists(j, 0, 2)!.hits, [2, 3, 4]);
    assert.deepEqual(judgmentSite(j, 0, 3).witnesses, [0, 1]);
    assert.deepEqual(judgmentCorrelate(j, 1, 0)!.combinations, m.pairs[0]!.combinations);
    for (const [t, s, op] of [[0, 3, 3], [1, 0, 4]] as const) assert.equal(runCorrelateOperand(run, 0, 0, t, s)!.operand, op);
    assert.equal(runExistsOperand(run, 0, 0, 0, 2)!.operand, 2);
    assert.equal(runCorrelateOperand(run, 0, 0, 0, 2), null);
    const { calc } = offline(h, [], ARGS5(), ["keep"]);
    const k = calculationCorrection(calc, 0);
    assert.equal(k.operands.length, 5);
    assert.deepEqual(calculationSite(calc, 0, 0, 0, 1).hits, [0, 1, 2, 3]);
    assert.deepEqual(calculationExists(calc, 0, 0, 0, 2)!.hits, [2, 3, 4]);
    assert.deepEqual(calculationCorrelate(calc, 0, 0, 0, 3)!.pointers, [0, 1]);
    assert.equal(calculationCorrelate(calc, 0, 0, 0, 2), null);
    assert.equal(calculationExists(calc, 0, 0, 0, 3), null);
  });
});

// ---------------------------------------------------------------------------------------------
// 5. Demand: a hidden earlier read, sparse parameters, idle siblings, empty D, no roles, an empty source

describe("demand: hidden reads, sparse parameters, idle instructions and empty inputs", () => {
  test("a hidden correlate over an earlier read: the read is demanded; withholding L's body answer refuses incomplete at instructions[0]", () => {
    const hidden = X.bin("and", FALSE_LITERAL, CORRELATE(opd("hdr", "rows"), EXTRACT_E, X.some(X.field(X.field(X.row, "key"), "ref")), TRUE_LITERAL));
    const h = accord({
      params: [...PARAMS(), decl.param("keys", "relation", I_T)],
      before: [decl.ins("hdr", ar(tx("read"), tx("u"), tx("body"), opd("keys")))],
      rule: ruleOf([[hidden, "ignore"], [ACCORD_FORM(), "suppress"]], "dispute"),
    });
    const args: [string, string][] = [...ARGS5(), ["keys", refsHex(a)]];
    const run = ran(go(graphOf(h, []), args, ["keep"]));
    assert.equal(runInstruction(run, 0).executed, true);
    const op = runCorrelateOperand(run, 0, 1, 0, 0)!;
    assert.deepEqual(op.link, { kind: "instruction", instruction: 0, label: "rows" });
    const withheld: Vary = (s) => withhold(s.L!, qBody(L0, a), bodyAt(L0, "a").resp, bodyAt(L0, "a").bodies);
    assert.equal(refusal(go(graphOf(h, []), args, ["keep"], { vary: withheld })), 'incomplete [["instructions",0]]');
  });

  test("sparse parameters: role, read only inside the predicate, is demanded with no pair; an unread value parameter is not", () => {
    const h = accord({ params: [...PARAMS(), decl.param("unused", "value", "00")] });
    for (const D of [[f], []]) {
      const args: [string, string][] = [...ARGS5({ D }), ["unused", ar("00", "f5")]];
      const p = retain({
        selection: () => selectionOf(h, []), args: () => args.map(([nm, x]) => [nm, valueOf(x)] as const), answers: ["keep"], candidates: [],
        table: (log) => accordTable(storesOf(), log as Call[]), assignments: [["u", [0, 1]]],
      });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const basis = hex(basisBytes(p.r.basis!));
      const items = arrayItems(basis);
      assert.deepEqual(arrayItems(items[6]!).map((e) => arrayItems(e)[0]), ["00", "01", "02", "03", "04"], `D ${D.length}`);
      const graph = graphOf(h, []);
      assert.equal(stage(basis, graph), "pass");
      for (const k of [2, 3, 4]) {
        const dropped = [...items];
        dropped[6] = ar(...arrayItems(items[6]!).filter((_, i) => i !== k));
        assert.equal(stage(ar(...dropped), graph), "inputs", `drop ${k}`);
      }
      const added = [...items];
      added[6] = ar(...arrayItems(items[6]!), ar("05", ar("00", "f5")));
      assert.equal(stage(ar(...added), graph), "inputs", "add the unread parameter");
    }
  });

  test("an idle correlate correction never runs and asks nothing; empty D and no roles ask no source question", () => {
    const spare = decl.ins("spare", correctOf(ACCORD_RULE(ACCORD_FORM({ A: opd("fix", "decisions"), E: X.some(X.field(X.field(X.row, "pair"), "source")),
      F: X.some(X.field(X.row, "source")), predicate: TRUE_LITERAL }))));
    const h = accord({ after: [spare] });
    const log: Call[] = [];
    const run = ran(go(graphOf(h, []), ARGS5(), ["keep"], { log }));
    assert.equal(runCorrection(run, 0, 1).executed, false);
    assert.equal(log.filter((x) => x.kind === "answer").length, 28);
    for (const [name, args] of [["empty D", ARGS5({ D: [] })], ["no roles", ARGS5({ roles: [] })]] as const) {
      const l: Call[] = [];
      const r = ran(go(graphOf(accord(), []), args, ["keep"], { log: l }));
      const k = runCorrection(r, 0, 0);
      assert.ok(k.executed);
      assert.equal(inspectCorrection(k.correction).pairs, 0, name);
      assert.equal(l.some((x) => x.kind === "answer" && x.arg.includes(hex(Buffer.from("pointers")))), false, `${name}: no pointers question`);
    }
  });

  test("every source empty in a supplied Basis: each pair has no E, yet the site's index is built at the first judgment", () => {
    // Replace all eight pointers answers of the uses Basis by their empty Set, and take the results of
    // the empty-G run, whose ten keys all miss: every pair disputes, as here with no source row at all.
    const x = itemsOf(retain(inputsFor()));
    const emptyG = itemsOf(retain(inputsFor({ grants: [] })));
    const top = arrayItems(x.basis);
    const table = arrayItems(top[9]!).map((entry) => {
      const e = arrayItems(entry);
      if (Buffer.from(unhex(e[1]!).subarray(1)).toString("utf8") !== "pointers") return entry;
      const [type] = arrayItems(e[5]!) as [string, string];
      e[5] = ar(type, ar());
      return ar(...e);
    });
    top[9] = ar(...table);
    top[10] = arrayItems(emptyG.basis)[10]!;
    top[11] = arrayItems(emptyG.basis)[11]!;
    const basis = ar(...top);
    const meter = new CalculationWork();
    const calc = calculated(basis, graphOf(accord(), []), meter);
    const rule = meter.rule;
    assert.deepEqual([rule.visits, rule.indexes, rule.keys, rule.lookups, rule.predicateRuns], [5, 1, 7, 0, 0]);
    for (let e = 0; e < 5; e += 1) {
      const site = calculationCorrelate(calc, 0, e, 0, 0)!;
      assert.deepEqual([site.sources, site.size, site.combinations], [0, 7, []]);
    }
    // F gives Some(target) in grant order, including keys no pointer ever requested.
    G_ROWS.forEach(([, , target], j) => {
      const { key } = calculationCorrelateRow(calc, 0, 0, 0, 0, j);
      assert.equal(enc(key), standaloneOf(ar(ar("0b", "06"), ar(bs(target)))));
    });
  });
});
