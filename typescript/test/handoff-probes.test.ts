// Slice 3.46 (docs/alg2/3-46-handoff.md), evidence item 6: one small named test per required fault.
// Each runs alone (--test-name-pattern "probe NN") and must fail under its mutation. Expected values
// are derived by hand as in ./handoff.test.ts; the witness is never consulted.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { correctionFields, correctionReadContributors } from "../src/correct.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { sharedDemands, sharedEntry, sharedUses } from "../src/shared.ts";
import { encodeValue, RULE_LIMITS, rulePair, type Value } from "../src/value.ts";
import {
  checkProgram, programInstruction, ProgramWork, runCorrection, runProgramContext, runResults, runShared, type Decision, type ProgramRun,
  type RunProgramResult,
} from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { arg, call, iface, imp, port, POLICY, src } from "./calls-fixture.ts";
import { decl, H_T, I_, I_T, opd, program, qValue, standalone, X } from "./policy-fixture.ts";
import { graphOf, lazyValue, refusal, value } from "./restrictions-helpers.ts";
import { causesHex, decisionsHex, survivorsHex } from "./shared-fixture.ts";
import { BUDGET, G, REPORT, V12 } from "./threshold-fixture.ts";
import {
  ar, bindOf, CAUSES_T, callsOf, clean, correctOp, DECISIONS_T, file, hex, labOf, m, ma, mb, n, ONE_RULE, ROLES_T, ruleOf, RX, sha, tableOf,
  TEST0, TEST1, tx, unhex, type Call, type Lab, listFresh, bodyQuestion, aAt, H_EMPTY,
} from "./handoff-fixture.ts";

const enc = (v: Value) => hex(encodeValue(v).bytes);
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
const out = (run: ProgramRun) => runResults(run).map((x) => enc(x.value));
const check = (h: string) => refusal(checkProgram(unhex(h)));

// One and Two over the handoff stores.
const ONE = lazyValue(() => graphOf(hex(file("one.cbor")), [POLICY]));
const handoffArgs = (): [string, Value][] => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]];
const one = (lab: Lab, o: { log?: Call[]; meter?: ProgramWork; decide?: (d: Decision) => boolean | undefined } = {}) =>
  runProgramContext(ONE(), handoffArgs(), ["verdicts", "support"], null, tableOf(lab, o.log ?? []), bindOf(), [], o.decide ?? (() => true), o.meter);

// Small roots: D, roles; slots changes (M, A), maps (M), archive (A); table M at 0, A at 1.
const D_PARAM = decl.param("D", "relation", I_T);
const ROLES_PARAM = decl.param("roles", "relation", ROLES_T);
const SLOTS = [decl.slot("changes"), decl.slot("maps"), decl.slot("archive")];
const BIND: [string, number[]][] = [["changes", [0, 1]], ["maps", [0]], ["archive", [1]]];
const ROLES_V = clean(standalone(ROLES_T, ar(ar(tx("negates")))));
const OUTS = [decl.out("survivors", I_T, opd("x", "survivors")), decl.out("causes", CAUSES_T, opd("x", "causes")),
  decl.out("decisions", DECISIONS_T, opd("x", "decisions"))];
const small = (instructions: string[], outputs = OUTS, params = [D_PARAM, ROLES_PARAM]) =>
  clean(program({ params, slots: SLOTS, instructions, outputs }));
const runSmall = (h: string, d: readonly string[], o: { lab?: Lab; log?: Call[]; labels?: string[]; decide?: (x: Decision) => boolean | undefined } = {}) => {
  const p = checkProgram(unhex(h));
  assert.ok(p.ok, refusal(p));
  return runProgramContext(p.plan, [["D", value(qValue(d))], ["roles", value(ROLES_V)]], o.labels ?? ["survivors", "causes", "decisions"], null,
    tableOf(o.lab ?? labOf("withdraw"), o.log ?? [], { order: ["M", "A"] }), BIND, [], o.decide ?? (() => true));
};
const X0 = (rule = ONE_RULE, S = "changes", H = "changes", P = "changes", D = opd("D"), roles = opd("roles")) =>
  decl.ins("x", correctOp(D, S, roles, H, P, rule));

// The child Fix (act guards test 1) and a parent calling it twice (./handoff-calls.test.ts).
const ACT_RULE = ruleOf([[TEST0, "ignore"], [RX.bin("and", RX.param("act"), TEST1), "suppress"]], "dispute");
const FIX_PARAMS = [D_PARAM, ROLES_PARAM, decl.param("act", "value", "00")];
const FIX_SLOTS = [decl.slot("sources"), decl.slot("headers"), decl.slot("proofs")];
const FIX_PORTS = [["survivors", I_T], ["causes", CAUSES_T], ["decisions", DECISIONS_T]] as const;
const FIX = clean(program({
  params: FIX_PARAMS, slots: FIX_SLOTS,
  instructions: [decl.ins("fixed", correctOp(opd("D"), "sources", opd("roles"), "headers", "proofs", ACT_RULE))],
  outputs: FIX_PORTS.map(([l, t]) => decl.out(l, t, opd("fixed", l))),
}));
const FIX_IFACE = iface(FIX_PARAMS, FIX_SLOTS, FIX_PORTS.map(([l, t]) => port(l, t)));
const fixCall = (name: string, d: string, act: boolean, slots: readonly [string, string, string], selected: readonly string[]) =>
  decl.ins(name, call("fix", [arg("D", "relation", d), arg("roles", "relation", opd("roles")), arg("act", "value", RX.bool(act))],
    [src("sources", slots[0]), src("headers", slots[1]), src("proofs", slots[2])], selected));
const twoCalls = (second: readonly [string, string, string] = ["changes", "changes", "changes"]) => clean(program({
  params: [decl.param("d1", "relation", I_T), decl.param("d2", "relation", I_T), ROLES_PARAM],
  slots: [decl.slot("maps"), decl.slot("changes")],
  imports: [imp("fix", sha(FIX), FIX_IFACE)],
  instructions: [
    decl.ins("before", I_.read("maps", "body", opd("d1"))),
    fixCall("first", opd("d1"), true, ["changes", "changes", "changes"], ["survivors", "decisions"]),
    fixCall("second", opd("d2"), false, second, ["survivors", "causes"]),
    decl.ins("after", I_.read("maps", "body", opd("second", "survivors"))),
  ],
  outputs: [decl.out("before", H_T, opd("before", "rows")), decl.out("s1", I_T, opd("first", "survivors")),
    decl.out("s2", I_T, opd("second", "survivors")), decl.out("after", H_T, opd("after", "rows"))],
}));
const runTwo = (o: { root?: string; d2?: readonly string[]; labels?: string[]; lab?: Lab; log?: Call[]; restrictions?: [number[], number, [number][]][];
  decide?: (d: Decision) => boolean | undefined; rule?: Partial<typeof RULE_LIMITS> } = {}) =>
  runContextWith(graphOf(o.root ?? twoCalls(), [FIX]), [["d1", value(qValue([mb, ma]))], ["d2", value(qValue(o.d2 ?? [mb]))], ["roles", value(ROLES_V)]],
    o.labels ?? ["before", "s1", "s2", "after"], null, tableOf(o.lab ?? labOf("withdraw"), o.log ?? [], { order: ["M", "A"] }), [["maps", [0]], ["changes", [0, 1]]],
    o.restrictions ?? [], o.decide ?? (() => true), new ProgramWork(), PROGRAM_LIMITS, DEFAULT_SEQUENCE_LIMITS, { ...RULE_LIMITS, ...o.rule });
/** The Fix run's new entries in order (./handoff-calls.test.ts): root read, then the first correction only. */
const NEW = [[8, 6], [13, 16], [10, 19, 11, 20, 18], [12, 15], [14, 17]];

describe("probes: checking the instruction", () => {
  test("probe 01: a roles producer runs before the correction", () => {
    const h = small([decl.ins("rs", ar(tx("values"), ar("0e", ar(ar(tx("role"), "02"))), ar(X.record(["role", X.literal("02", tx("negates"))])))),
      X0(ruleOf([], "suppress"), "changes", "changes", "changes", opd("D"), opd("rs", "rows"))]);
    assert.deepEqual(out(ran(runSmall(h, [mb])))[0], survivorsHex([]));
  });
  test("probe 02: D of Set({ref Text}) is invalid", () => {
    const refText = ar("0d", ar("0e", ar(ar(tx("ref"), "02"))));
    assert.equal(check(small([X0()], [decl.out("o", refText, opd("D"))], [decl.param("D", "relation", refText), ROLES_PARAM])),
      'invalid-program [["instructions",0]]');
  });
  test("probe 03: every selected correction port keeps its own relation", () => {
    assert.deepEqual(out(ran(runSmall(small([X0()]), [mb]))), [survivorsHex([]), causesHex([[n, [], []], [mb, [n], []]]),
      decisionsHex([[n, mb, "suppress", true]])]);
  });
  test("probe 04: a correction has no rows port", () => {
    assert.equal(check(small([X0()], [decl.out("o", I_T, opd("x", "rows"))])), 'invalid-program [["outputs",0]]');
  });
  test("probe 05: a signer selection hidden in an untaken if arm still enters the pair type and is asked", () => {
    const hidden = ar(tx("if"), RX.bool(false), RX.bin("member", X.literal("07", "5820" + "00".repeat(32)), RX.field(RX.row, "sourceSigners")), RX.bool(false));
    const h = small([X0(ruleOf([[hidden, "ignore"]], "suppress"))]);
    const p = checkProgram(unhex(h));
    assert.ok(p.ok);
    assert.deepEqual(rulePair(programInstruction(p.plan, 0).correct!.rule).endpoints, ["sourceSigners"]);
    const lab = labOf("withdraw");
    const log: Call[] = [];
    ran(runSmall(h, [mb], { lab, log }));
    assert.ok(log.some((c) => c.kind === "answer" && c.arg === lab.questions.get(20)!.q));
  });
  test("probe 06: a binder cannot take a later instruction's name", () => {
    const binder = RX.kase(RX.field(RX.row, "sourceHeader"), RX.bool(false), "later", RX.bool(true));
    assert.equal(check(small([X0(ruleOf([[binder, "ignore"]], "dispute")), decl.ins("later", I_.read("maps", "body", opd("D")))])),
      'invalid-program [["instructions",0]]');
  });
});

describe("probes: authorization", () => {
  test("probe 07: a skipped call's correction is still authorized", () => {
    const log: Call[] = [];
    assert.deepEqual(runTwo({ labels: ["s1"], log, decide: (d) => !(d.kind === "correction" && d.path.join("/") === "2") }),
      { ok: false, reason: "invalid-binding", site: [["instructions", 2], ["instructions", 0]] });
    assert.deepEqual(log, []);
  });
  test("probe 08: a correction decision names the narrowed columns", () => {
    const asked: Decision[] = [];
    ran(runTwo({ restrictions: [[[2], 2, [[0]]]], decide: (d) => (asked.push(d), true) }));
    const x = asked.filter((d) => d.kind === "correction")[1] as Extract<Decision, { kind: "correction" }>;
    assert.deepEqual(x.slots, [{ slot: 0, columns: [0, 1] }, { slot: 1, columns: [0, 1] }, { slot: 2, columns: [0] }]);
  });
  test("probe 09: H and P stay apart: H = maps, P = archive", () => {
    const lab = labOf("withdraw");
    const log: Call[] = [];
    ran(runSmall(small([X0(ONE_RULE, "changes", "maps", "archive")]), [mb], { lab, log }));
    // b 13, 16; body n in M (10), proof n in A (20), body b in M (8).
    assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => c.arg), [13, 16, 10, 20, 8].map((k) => lab.questions.get(k)!.q));
  });
  test("probe 10: a proof-only column is snapshotted with its answer function", () => {
    const lab = labOf("withdraw");
    const log: Call[] = [];
    ran(runSmall(small([X0(ONE_RULE, "maps", "maps", "changes")]), [mb], { lab, log }));
    assert.deepEqual(log.filter((c) => c.route === "A" && c.kind === "answer").map((c) => c.arg), [lab.questions.get(20)!.q]);
  });
  test("probe 11: each call binds its own first argument", () => {
    // Both calls run: the first with d1 = {b, a}, the second with d2 = {a}, whose survivors are {a}.
    assert.deepEqual(out(ran(runTwo({ d2: [ma], labels: ["s1", "s2"] }))), [survivorsHex([ma]), survivorsHex([ma])]);
  });
});

describe("probes: one comparison", () => {
  test("probe 12: the comparison continues into a call: the second correction asks nothing new", () => {
    const lab = labOf("withdraw");
    const log: Call[] = [];
    ran(runTwo({ lab, log }));
    assert.deepEqual(log, NEW.flatMap((qs) => callsOf(lab, qs)));
  });
  test("probe 13: entry 6 (M body b) is asked once though the correction uses it again", () => {
    const lab = labOf("withdraw");
    const log: Call[] = [];
    ran(one(lab, { log }));
    assert.equal(log.filter((c) => c.kind === "answer" && c.arg === lab.questions.get(8)!.q).length, 1);
  });
  test("probe 14: a reused entry keeps its later demand", () => {
    const run = ran(one(labOf("withdraw")));
    assert.deepEqual(sharedUses(runShared(run), 6), [{ step: 5, kind: "read", demand: 0 }, { step: 7, kind: "endpoint", demand: 4 }]);
  });
  test("probe 15: m → n's target header reuses n's body read: ten endpoint demands, no second pair", () => {
    const run = ran(one(labOf("restore")));
    const c = runCorrection(run, 0, 24);
    assert.ok(c.executed);
    assert.equal(sharedDemands(runShared(run), 7, "endpoint"), 10);
    assert.deepEqual(correctionFields(c.correction, 1).at(-1), { name: "targetHeader", read: 0 });
  });
  test("probe 16: incoming demands keep their component order on the shared path", () => {
    const run = ran(one(labOf("restore")));
    assert.deepEqual([0, 1, 4, 5].map((d) => sharedEntry(runShared(run), 7, "incoming", d)), [10, 11, 19, 20]);
  });
  test("probe 17: proof demands keep their component order on the shared path", () => {
    const run = ran(one(labOf("restore")));
    assert.deepEqual([2, 3, 8, 9].map((d) => sharedEntry(runShared(run), 7, "endpoint", d)), [14, 15, 23, 24]);
    const c = runCorrection(run, 0, 24);
    assert.ok(c.executed);
    assert.deepEqual(correctionReadContributors(c.correction, 4, 0), [{ demand: 9, row: 0 }]);
  });
  test("probe 18: an ineffective decision stays in decisions", () => {
    const run = ran(one(labOf("restore")));
    const c = runCorrection(run, 0, 24);
    assert.ok(c.executed);
    assert.equal(enc(c.ports[2]!.value), decisionsHex([[n, mb, "suppress", false], [m, n, "suppress", true]]));
  });
  test("probe 19: the count reads survivors, not D", () => {
    assert.deepEqual(out(ran(one(labOf("withdraw")))), [V12.verdicts(true), V12.support([ma])]);
  });
  test("probe 20: a suppressed withdrawal loses its effect", () => {
    assert.deepEqual(out(ran(one(labOf("restore")))), [V12.verdicts(true), V12.support([mb, ma])]);
  });
});

describe("probes: refusals and limits", () => {
  test("probe 21: a failed 16 does not block a rule without matching", () => {
    const meter = new ProgramWork();
    assert.equal(refusal(one(labOf("withdraw", { withhold: [16] }), { meter })), 'incomplete [["instructions",24]]');
    assert.deepEqual([meter.demands.correct.traversal.visits, meter.demands.correct.judgments], [3, 1]);
  });
  test("probe 22: a withheld proof is no empty answer: without 20, n is never reached", () => {
    const meter = new ProgramWork();
    assert.equal(refusal(one(labOf("withdraw", { withhold: [20] }), { meter })), 'incomplete [["instructions",24]]');
    assert.deepEqual([meter.demands.correct.traversal.visits, meter.demands.correct.judgments], [2, 0]);
  });
  test("probe 23: a failure inside a call keeps its call prefix", () => {
    assert.equal(refusal(one(labOf("withdraw", { withhold: [1] }))), 'incomplete [["instructions",1],["instructions",1]]');
  });
  test("probe 24: nothing continues after a refusal at a correction", () => {
    const lab = labOf("withdraw", { withhold: [16] });
    const log: Call[] = [];
    assert.deepEqual(runTwo({ lab, log }), { ok: false, reason: "incomplete", site: [["instructions", 1], ["instructions", 0]] });
    assert.deepEqual(log, NEW.flatMap((qs) => callsOf(lab, qs)));
  });
  // A child reads its D, then corrects it; the parent computes D by projection: both reservations are made when reached.
  const CF = clean(program({
    params: [D_PARAM, ROLES_PARAM], slots: [decl.slot("changes")],
    instructions: [decl.ins("r0", I_.read("changes", "body", opd("D"))), decl.ins("x", correctOp(opd("D"), "changes", opd("roles"), "changes", "changes", ruleOf([], "suppress")))],
    outputs: [decl.out("s", I_T, opd("x", "survivors")), decl.out("h", H_T, opd("r0", "rows"))],
  }));
  const CF_PARENT = clean(program({
    params: [D_PARAM, ROLES_PARAM], slots: [decl.slot("changes")],
    imports: [imp("cf", sha(CF), iface([D_PARAM, ROLES_PARAM], [decl.slot("changes")], [port("s", I_T), port("h", H_T)]))],
    instructions: [
      decl.ins("ids", I_.project(opd("D"), X.record(["ref", RX.field(RX.row, "ref")]))),
      decl.ins("c", call("cf", [arg("D", "relation", opd("ids", "rows")), arg("roles", "relation", opd("roles"))], [src("changes", "changes")], ["s", "h"])),
    ],
    outputs: [decl.out("s", I_T, opd("c", "s"))],
  }));
  test("probe 25: computed seeds reserve at the correction: the child's read runs first", () => {
    const lab = labOf("withdraw");
    // A answers its body question for a with a committed miss.
    listFresh(lab.A, bodyQuestion(aAt("withdraw"), ma), H_EMPTY, []);
    const log: Call[] = [];
    const l = { ...DEFAULT_SEQUENCE_LIMITS, uses: 7 } as SequenceLimits;
    // r0 reserves 2 × 2 = 4 and asks 8, 18, 6 and A's body a; the correction's 2 × 1 × 2 = 4 then exceed 7.
    assert.throws(() => runContextWith(graphOf(CF_PARENT, [CF]), [["D", value(qValue([mb, ma]))], ["roles", value(ROLES_V)]], ["s"], null,
      tableOf(lab, log, { order: ["M", "A"] }), [["changes", [0, 1]]], [], () => true, new ProgramWork(), PROGRAM_LIMITS, l), ExecutionLimit);
    assert.equal(log.filter((c) => c.kind === "answer").length, 4);
  });
  // A root reads D, corrects D (known) and reads D again: preflight reserves 2 + 4 + 2 = 8.
  const KNOWN = small([decl.ins("r0", I_.read("maps", "body", opd("D"))), decl.ins("x", correctOp(opd("D"), "changes", opd("roles"), "changes", "changes",
    ruleOf([], "suppress"))), decl.ins("r2", I_.read("maps", "body", opd("D")))], [decl.out("s", I_T, opd("x", "survivors")), decl.out("a", H_T, opd("r2", "rows")),
    decl.out("f", H_T, opd("r0", "rows"))]);
  test("probe 26: known seeds reserve in preflight: seven uses stop before any callback", () => {
    const log: Call[] = [];
    const p = checkProgram(unhex(KNOWN));
    assert.ok(p.ok);
    const l = { ...DEFAULT_SEQUENCE_LIMITS, uses: 7 } as SequenceLimits;
    assert.throws(() => runContextWith(p.plan, [["D", value(qValue([mb, ma]))], ["roles", value(ROLES_V)]], ["f", "s", "a"], null,
      tableOf(labOf("withdraw"), log, { order: ["M", "A"] }), BIND, [], () => true, new ProgramWork(), PROGRAM_LIMITS, l), ExecutionLimit);
    assert.deepEqual(log, []);
  });
  test("probe 27: one rule allowance across calls: 27 + 16 = 43 fits, 42 stops", () => {
    ran(runTwo({ labels: ["s1", "s2"], rule: { steps: 43 } }));
    assert.throws(() => runTwo({ labels: ["s1", "s2"], rule: { steps: 42 } }), ExecutionLimit);
  });
  const restore = (program: Partial<typeof PROGRAM_LIMITS>, joint: Partial<typeof LIMITS> = {}) => runContextWith(ONE(), handoffArgs(), ["verdicts", "support"], null,
    tableOf(labOf("restore"), []), bindOf(), [], () => true, new ProgramWork(), lowered({ ...PROGRAM_LIMITS, ...program }),
    { ...DEFAULT_SEQUENCE_LIMITS, joint: { ...LIMITS, ...joint } });
  test("probe 28: rule steps count toward the run's occurrences: 361 stops at Restore", () => {
    ran(restore({ occurrences: 362 }));
    assert.throws(() => restore({ occurrences: 361 }), ExecutionLimit);
  });
  test("probe 29: delivered octets continue across the correction: 35,327 stops at Restore", () => {
    ran(restore({}, { octets: 35_328 }));
    assert.throws(() => restore({}, { octets: 35_327 }), ExecutionLimit);
  });
});
