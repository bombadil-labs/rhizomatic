// Slice 3.46 (docs/alg2/3-46-handoff.md), evidence item 4: small correction programs, static faults,
// deferred controls, binding order, hostile host inputs, copies, forged handles and bad positions.
// Each expected question, result and site is derived by hand in the comments; the witness is never
// consulted for an expected value.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  correctionJudgment, correctionOccurrences, correctionRow, correctionSourceContributors, correctionSourceRow, inspectCorrection,
} from "../src/correct.ts";
import { encodeRequest } from "../src/request.ts";
import { Unimplemented } from "../src/restricted.ts";
import { sharedEntry, sharedEntryFields, sharedUse, sharedUseCount, sharedUses } from "../src/shared.ts";
import { encodeValue, judgmentSite, rulePair, type Value } from "../src/value.ts";
import {
  checkProgram, programInstruction, ProgramWork, runCorrection, runDecision, runDemandSlot, runProgram, runProgramContext, runResults, runShared,
  runStepSlots, type Decision, type ProgramRun, type RunProgramResult,
} from "../src/program.ts";
import { decl, I_, I_T, opd, program, qValue, standalone } from "./policy-fixture.ts";
import { refusal, value } from "./restrictions-helpers.ts";
import { causesHex, decisionsHex, survivorsHex } from "./shared-fixture.ts";
import {
  ar, bodyQuestion, CAUSES_T, clean, correctOp, DECISIONS_T, H_EMPTY, hex, labOf, listFresh, ma, mb, n, N, NEG_EMPTY, negBy, negQuestion,
  ONE_RULE, P_EMPTY, proofQuestion, questionOf, ROLES_T, ruleOf, RX, sha, TEST0, TEST1, tableOf, tx, unhex, type Call, type Lab,
} from "./handoff-fixture.ts";
import { bodyResp, column, hr, pr, proofResp, store, type Coords, type Store } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { bodyHex, bs, file, J, MA, MB, MB_SPEC, N_SPEC, pointer, POINTER_T, REF_KEY_T, refKey, response, row, tg } from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// One correct instruction at the root

const D_PARAM = decl.param("D", "relation", I_T);
const ROLES_PARAM = decl.param("roles", "relation", ROLES_T);
const SLOTS = [decl.slot("changes"), decl.slot("maps"), decl.slot("archive")];
const OUTS = [decl.out("survivors", I_T, opd("x", "survivors")), decl.out("causes", CAUSES_T, opd("x", "causes")),
  decl.out("decisions", DECISIONS_T, opd("x", "decisions"))];
/** Root: D, roles; slots changes, maps, archive; one correction x; its three ports. */
const root = (rule: string, S = "changes", H = "changes", P = "changes", o: { params?: string[]; slots?: string[] } = {}) => clean(program({
  params: o.params ?? [D_PARAM, ROLES_PARAM],
  slots: o.slots ?? SLOTS,
  instructions: [decl.ins("x", correctOp(opd("D"), S, opd("roles"), H, P, rule))],
  outputs: OUTS,
}));
const plan = (h: string) => {
  const r = checkProgram(unhex(h));
  assert.ok(r.ok, `checks: ${refusal(r)}`);
  return r.plan;
};
const ROLES_V = clean(standalone(ROLES_T, ar(ar(tx("negates")))));
const NO_ROLES = clean(standalone(ROLES_T, "80"));
const argsOf = (d: readonly string[], roles = ROLES_V): [string, Value][] => [["D", value(qValue(d))], ["roles", value(roles)]];
/** Table M at 0 and A at 1; changes = (M, A), maps = M, archive = A. */
const BIND: [string, number[]][] = [["changes", [0, 1]], ["maps", [0]], ["archive", [1]]];
const enc = (v: Value) => hex(encodeValue(v).bytes);
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
const out = (run: ProgramRun) => runResults(run).map((x) => enc(x.value));
const goRoot = (h: string, d: readonly string[], o: { lab?: Lab; log?: Call[]; roles?: string; decide?: (x: Decision) => boolean | undefined; clock?: bigint | null; table?: ReturnType<typeof tableOf> } = {}) =>
  runProgramContext(plan(h), argsOf(d, o.roles), ["survivors", "causes", "decisions"], o.clock ?? null,
    o.table ?? tableOf(o.lab ?? labOf("withdraw"), o.log ?? [], { order: ["M", "A"] }), BIND, [], o.decide ?? (() => true));
const usedQuestions = (run: ProgramRun, lab: Lab, extra: ReadonlyMap<string, string> = new Map()): (number | string)[] => {
  const byQ = new Map<string, number | string>([...lab.questions.values()].map((x) => [x.q, x.number]));
  for (const [q, nm] of extra) byQ.set(q, nm);
  const s = runShared(run);
  return Array.from({ length: sharedUseCount(s) }, (_, u) => byQ.get(hex(encodeRequest(sharedEntryFields(s, sharedUse(s, u).entry).request)))!);
};

describe("small correction programs", () => {
  test("empty D: no visit and no request; three empty relations; the correction decision is still asked", () => {
    const log: Call[] = [];
    const asked: Decision[] = [];
    const m = new ProgramWork();
    const r = runProgramContext(plan(root(ONE_RULE)), argsOf([]), ["survivors", "causes", "decisions"], null,
      tableOf(labOf("withdraw"), log, { order: ["M", "A"] }), BIND, [], (d) => (asked.push(d), true), m);
    // Discovery §10's empty relations: 41, 73 and 79 octets.
    assert.deepEqual(out(ran(r)).map((h) => [unhex(h).length, sha(h)]), [
      [41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
      [73, "956fc520870549e01a4e80ee46031c5de3e45975817a03a99309147f27aca3e1"],
      [79, "656f88c84f811dd011f06f4ca5ff84bd5524873ff8921a4e3d27284e3d79ff94"],
    ]);
    assert.deepEqual(log, []);
    assert.deepEqual(asked.at(-1), { kind: "correction", path: [], ordinal: 0, slots: [{ slot: 0, columns: [0, 1] }, { slot: 0, columns: [0, 1] }, { slot: 0, columns: [0, 1] }] });
    // One step reserving all three widths, 2 + 2 + 2.
    assert.deepEqual([m.steps, m.widths, m.demands.sequence.uses], [1, 6, 0]);
  });

  test("zero roles: standing seeds with no edges keep their causes rows; nothing is asked", () => {
    const log: Call[] = [];
    const run = ran(goRoot(root(ONE_RULE), [mb, ma], { roles: NO_ROLES, log }));
    assert.deepEqual(out(run), [survivorsHex([mb, ma]), causesHex([[mb, [], []], [ma, [], []]]), decisionsHex([])]);
    assert.deepEqual(log, []);
    const c = runCorrection(run, 0, 0);
    assert.ok(c.executed);
    assert.equal(inspectCorrection(c.correction).visits, 0);
  });

  test("a constant rule asks no endpoint: incoming only, n suppresses b", () => {
    const lab = labOf("withdraw");
    const run = ran(goRoot(root(ruleOf([], "suppress")), [mb, ma], { lab }));
    assert.deepEqual(usedQuestions(run, lab), [13, 16, 12, 15, 14, 17]);
    assert.deepEqual(out(run), [survivorsHex([ma]), causesHex([[ma, [], []], [n, [], []], [mb, [n], []]]), decisionsHex([[n, mb, "suppress", true]])]);
  });

  test("hidden matching and pointer sites together: the whole group at b and one pointers(n) read in S, even behind a true test", () => {
    const lab = labOf("withdraw");
    const M = mAtW();
    const A = aAtW();
    const qMp = questionOf(M, "pointers", REF_KEY_T, refKey(n));
    const qAp = questionOf(A, "pointers", REF_KEY_T, refKey(n));
    listFresh(lab.M, qMp, N_POINTERS, [N]);
    listFresh(lab.A, qAp, PTR_EMPTY, []);
    const p = RX.bin("eq", RX.field(RX.field(RX.row, "p"), "position"), RX.num(0));
    const role = RX.bin("eq", RX.field(RX.field(RX.row, "p"), "role"), RX.text("negates"));
    const rule = ruleOf([[RX.bin("or", RX.bool(true), RX.matching(p)), "suppress"], [RX.pointer(role), "ignore"]], "dispute");
    const run = ran(goRoot(root(rule), [mb, ma], { lab }));
    const names = new Map([[qMp, "M pointers n"], [qAp, "A pointers n"]]);
    assert.deepEqual(usedQuestions(run, lab, names), [13, 16, "M pointers n", "A pointers n", 12, 15, 14, 17]);
    assert.deepEqual(out(run)[2], decisionsHex([[n, mb, "suppress", true]]));
    // Withhold A's pointers(n): the pair is blocked although test 0 is true; n is never reached; incomplete at 0.
    const lab2 = labOf("withdraw");
    listFresh(lab2.M, qMp, N_POINTERS, [N]);
    listFresh(lab2.A, qAp, PTR_EMPTY, [], false);
    assert.deepEqual(goRoot(root(rule), [mb, ma], { lab: lab2 }), { ok: false, reason: "incomplete", site: [["instructions", 0]] });
  });

  test("a later field selection fixes the whole pair's type: test 0 compares whole pairs that carry targetHeader", () => {
    const rule = ruleOf([[RX.bin("ne", RX.row, RX.row), "ignore"], [RX.kase(RX.field(RX.row, "targetHeader"), RX.bool(false), "t", RX.bool(true)), "suppress"]], "dispute");
    const p = plan(root(rule));
    assert.deepEqual(rulePair(programInstruction(p, 0).correct!.rule).endpoints, ["targetHeader"]);
    const lab = labOf("withdraw");
    const run = ran(goRoot(root(rule), [mb], { lab }));
    // b incoming 13, 16; the target header of n → b: body b 8, 18; then n incoming 14, 17.
    assert.deepEqual(usedQuestions(run, lab), [13, 16, 8, 18, 14, 17]);
    assert.deepEqual(out(run)[0], survivorsHex([]));
  });

  test("slots of unequal widths: H = maps (M) and P = archive (A); n's proof is a miss in A, so test 0 ignores n → b", () => {
    const lab = labOf("withdraw");
    const asked: Decision[] = [];
    const run = ran(goRoot(root(ONE_RULE, "changes", "maps", "archive"), [mb, ma], { lab, decide: (d) => (asked.push(d), true) }));
    assert.deepEqual(asked.at(-1), { kind: "correction", path: [], ordinal: 0, slots: [{ slot: 0, columns: [0, 1] }, { slot: 1, columns: [0] }, { slot: 2, columns: [1] }] });
    // b incoming 13, 16; n → b: body n in M 10, proof n in A 20, body b in M 8; a incoming 12, 15. n is not reached.
    assert.deepEqual(usedQuestions(run, lab), [13, 16, 10, 20, 8, 12, 15]);
    assert.deepEqual(out(run), [survivorsHex([mb, ma]), causesHex([[mb, [], []], [ma, [], []]]), decisionsHex([[n, mb, "ignore", false]])]);
    assert.deepEqual(runStepSlots(run, 0), { S: 0, H: 1, P: 2 });
    assert.deepEqual(runDemandSlot(run, 0, "endpoint", 1), { slot: 2, position: 0, column: 1, name: "A" });
    assert.deepEqual(runDemandSlot(run, 0, "endpoint", 0), { slot: 1, position: 0, column: 0, name: "M" });
  });

  test("source and matching witnesses at different positions: c1 negates b at 1 and carries a note at 0", () => {
    // A fresh M at revision 05 holds b and c1; S = maps. The rule needs the occurrence at 1 and the note at 0 of c1.
    const M5: Coords = { source: "4d", revision: "05", boundary: "01" };
    const s = store();
    const q13 = negQuestion(M5, mb);
    const qp = questionOf(M5, "pointers", REF_KEY_T, refKey(C1_REF));
    const qc = negQuestion(M5, C1_REF);
    listFresh(s, q13, clean(response(INCOMING_RT, POINTER_T, [row(ar(tx("negates"), tg.ref(mb)), pointer(null, 1, C1_REF, "negates", tg.ref(mb)))])), [C1]);
    listFresh(s, qp, clean(response(REF_KEY_T, POINTER_T, [
      row(refKey(C1_REF), pointer(null, 0, C1_REF, "note", tg.text("x"))), row(refKey(C1_REF), pointer(null, 1, C1_REF, "negates", tg.ref(mb))),
    ])), [C1]);
    listFresh(s, qc, NEG_EMPTY, []);
    const atOne = RX.bin("eq", RX.field(RX.field(RX.row, "p"), "position"), RX.num(1));
    const note = RX.bin("eq", RX.field(RX.field(RX.row, "p"), "role"), RX.text("note"));
    const rule = ruleOf([[RX.bin("and", RX.matching(atOne), RX.pointer(note)), "suppress"]], "ignore");
    const log: Call[] = [];
    const table = [declared(column("M", M5, s, log)), declared(column("A", aAtW(), store(), log))];
    const run = ran(goRoot(root(rule, "maps", "archive", "archive"), [mb], { table }));
    assert.deepEqual(out(run)[2], decisionsHex([[C1_REF, mb, "suppress", true]]));
    const c = runCorrection(run, 0, 0);
    assert.ok(c.executed);
    const j = correctionJudgment(c.correction, 0)!;
    // The matching site's witness is group entry 0 (the occurrence at position 1); the pointer site's is source row 0 (position 0).
    assert.deepEqual(judgmentSite(j, 0, 0), { matched: true, witnesses: [0] });
    assert.deepEqual(judgmentSite(j, 0, 1), { matched: true, witnesses: [0] });
    assert.deepEqual(correctionOccurrences(c.correction, 0), [{ position: 1, links: [{ demand: 0, row: 0 }] }]);
    assert.deepEqual(correctionRow(c.correction, 0, 0), { decision: 0, occurrence: 0, position: 1 });
    assert.deepEqual(correctionSourceContributors(c.correction, 0, 0), [{ demand: 0, row: 0 }]);
    assert.deepEqual(correctionSourceRow(c.correction, 0, 0), { read: 0, row: 0 });
    // Both questions go to M in S, even though H and P point to the archive.
    const shared = runShared(run);
    for (const [kind, entry] of [["incoming", 0], ["source", 1]] as const) {
      assert.equal(sharedEntry(shared, 0, kind, 0), entry);
      assert.deepEqual(sharedUses(shared, entry), [{ step: 0, kind, demand: 0 }]);
      assert.deepEqual(runDemandSlot(run, 0, kind, 0), { slot: 1, position: 0, column: 0, name: "M" });
    }
    assert.throws(() => runDemandSlot(run, 0, "source", 1), RangeError);
    assert.deepEqual(log.filter((x) => x.kind === "answer").map((x) => x.arg), [q13, qp, qc]);
  });

  test("a typed none in a rule checks the present arm even when the absent arm wins", () => {
    const withType = (type: string) => {
      const expr = RX.kase(ar(tx("none"), type), RX.bool(true), "v", RX.local("v"));
      return root(ruleOf([[expr, "suppress"]], "ignore"));
    };
    assert.deepEqual(out(ran(goRoot(withType("00"), [mb])))[2], decisionsHex([[n, mb, "suppress", true]]));
    assert.equal(check(withType("02")), AT0); // The present arm must return Bool.
    assert.equal(check(withType("181f")), AT0); // Unknown type.
  });

  test("a single-slot root through the oldest entry: S = H = P = the sole slot over M", () => {
    const h = root(ONE_RULE, "only", "only", "only", { slots: [decl.slot("only")] });
    const lab = labOf("withdraw");
    const log: Call[] = [];
    const run = ran(runProgram(plan(h), argsOf([mb, ma]), ["survivors", "decisions"], null, tableOf(lab, log, { order: ["M"] })));
    // b 13; n → b: body n 10, proof n 11, body b 8; a 12; n 14.
    assert.deepEqual(usedQuestions(run, lab), [13, 10, 11, 8, 12, 14]);
    assert.deepEqual(runResults(run).map((x) => enc(x.value)), [survivorsHex([ma]), decisionsHex([[n, mb, "suppress", true]])]);
  });

  test("a validity time and a cutoff reach every question of the correction", () => {
    // M at 07 with cutoff (3, 0, untimed included) and A at 07, clock Time(7): every q is fresh.
    const cut = [[3, 0n, true]] as const;
    const M7: Coords = { source: "4d", revision: "07", boundary: "01" };
    const A7: Coords = { source: "41", revision: "07", boundary: "01" };
    const qm = (index: string, keyT: string, key: string) => clean(qHexAt(M7, 7n, index, keyT, key, cut));
    const qa = (index: string, keyT: string, key: string) => clean(qHexAt(A7, 7n, index, keyT, key, []));
    const neg = (t: string) => ar(tx("negates"), tg.ref(t));
    const M = store();
    const A = store();
    const asked: string[] = [];
    const entries: [Store, string, string, readonly Uint8Array[]][] = [
      [M, qm("incoming", INCOMING_RT, neg(mb)), negBy(n, mb), [N]], [A, qa("incoming", INCOMING_RT, neg(mb)), NEG_EMPTY, []],
      [M, qm("body", REF_KEY_T, refKey(n)), clean(bodyResp([hr(n, N_SPEC)])), [N]], [A, qa("body", REF_KEY_T, refKey(n)), H_EMPTY, []],
      [M, qm("proof", REF_KEY_T, refKey(n)), clean(proofResp([pr(n, hex(file("n-proof.cbor")), J)])), [N]], [A, qa("proof", REF_KEY_T, refKey(n)), P_EMPTY, []],
      [M, qm("body", REF_KEY_T, refKey(mb)), clean(bodyResp([hr(mb, MB_SPEC)])), [MB]], [A, qa("body", REF_KEY_T, refKey(mb)), H_EMPTY, []],
      [M, qm("incoming", INCOMING_RT, neg(n)), NEG_EMPTY, []], [A, qa("incoming", INCOMING_RT, neg(n)), NEG_EMPTY, []],
    ];
    for (const [s, q, resp, cands] of entries) {
      listFresh(s, q, resp, cands);
      asked.push(q);
    }
    const log: Call[] = [];
    const table = [declared({ ...column("M", M7, M, log), cutoffs: cut.map((x) => [...x] as [number, bigint, boolean]) }), declared(column("A", A7, A, log))];
    const run = ran(goRoot(root(ONE_RULE), [mb], { table, clock: 7n }));
    assert.deepEqual(out(run), [survivorsHex([]), causesHex([[n, [], []], [mb, [n], []]]), decisionsHex([[n, mb, "suppress", true]])]);
    assert.deepEqual(log.filter((x) => x.kind === "answer").map((x) => x.arg), asked);
  });

  test("a repeated run with unreachable extra holdings: no scan; the second run on one meter does the same work", () => {
    // The extra holdings throw if any route is asked about them.
    const lab = labOf("withdraw", { extra: true });
    const m = new ProgramWork();
    const counts = () => ({ uses: m.demands.sequence.uses, entries: m.demands.sequence.entries, octets: m.demands.octets, lookups: m.demands.lookups });
    const once = () => runProgramContext(plan(root(ONE_RULE)), argsOf([mb, ma]), ["survivors"], null, tableOf(lab, [], { order: ["M", "A"] }), BIND, [],
      () => true, m);
    const r1 = once();
    const after1 = counts();
    const r2 = once();
    assert.ok(r1.ok && r2.ok);
    assert.equal(out(r1.run)[0], survivorsHex([ma]));
    // b 2, n → b fields 6, a 2, n 2: twelve uses and twelve entries (no earlier read asks body b), each run alike.
    assert.deepEqual([after1.uses, after1.entries], [12, 12]);
    assert.deepEqual(counts(), { uses: 2 * after1.uses, entries: 2 * after1.entries, octets: 2 * after1.octets, lookups: 2 * after1.lookups });
  });
});

// ---------------------------------------------------------------------------------------------
// Static faults, deferred controls and binding

/** An unused correction x: the output reads D directly, so x never runs. */
const unused = (op: string, o: { params?: string[]; slots?: string[]; after?: string[]; outs?: string[] } = {}) => clean(program({
  params: o.params ?? [D_PARAM, ROLES_PARAM],
  slots: o.slots ?? SLOTS,
  instructions: [decl.ins("x", op), ...(o.after ?? [])],
  outputs: o.outs ?? [decl.out("o", I_T, opd("D"))],
}));
const check = (h: string) => refusal(checkProgram(unhex(h)));
const AT0 = 'invalid-program [["instructions",0]]';

describe("static faults at the correction, even unused", () => {
  test("form, operand types and slots", () => {
    const ok = correctOp(opd("D"), "changes", opd("roles"), "changes", "changes", ONE_RULE);
    assert.equal(check(unused(ok)), "ok");
    // Arity six.
    assert.equal(check(unused(ar(tx("correct"), opd("D"), tx("changes"), opd("roles"), tx("changes"), tx("changes")))), AT0);
    // D of Set({ref Text}); roles of Set({role Ref}); D given a correction-free Set({ref Ref, x Bool}).
    const refText = ar("0d", ar("0e", ar(ar(tx("ref"), "02"))));
    assert.equal(check(unused(ok, { params: [decl.param("D", "relation", refText), ROLES_PARAM], outs: [decl.out("o", refText, opd("D"))] })), AT0);
    const roleRef = ar("0d", ar("0e", ar(ar(tx("role"), "06"))));
    assert.equal(check(unused(ok, { params: [D_PARAM, decl.param("roles", "relation", roleRef)] })), AT0);
    // roles in D's place and D in roles' place.
    assert.equal(check(unused(correctOp(opd("roles"), "changes", opd("D"), "changes", "changes", ONE_RULE))), AT0);
    // An unknown slot at S, H or P; a slot written as an array.
    for (const [S, H, P] of [["nope", "changes", "changes"], ["changes", "nope", "changes"], ["changes", "changes", "nope"]]) {
      assert.equal(check(unused(correctOp(opd("D"), S!, opd("roles"), H!, P!, ONE_RULE))), AT0, `${S} ${H} ${P}`);
    }
    assert.equal(check(unused(ar(tx("correct"), opd("D"), ar(tx("changes")), opd("roles"), tx("changes"), tx("changes"), ONE_RULE))), AT0);
    // A value parameter as D.
    assert.equal(check(unused(correctOp(opd("v"), "changes", opd("roles"), "changes", "changes", ONE_RULE), { params: [D_PARAM, ROLES_PARAM, decl.param("v", "value", "06")] })), AT0);
  });

  test("the rule: dispositions, fallback, Bool tests, nested forms and an exists inside a predicate", () => {
    const at = (rule: string) => check(unused(correctOp(opd("D"), "changes", opd("roles"), "changes", "changes", rule)));
    assert.equal(at(ruleOf([[TEST0, "allow"]], "dispute")), AT0);
    assert.equal(at(ruleOf([[TEST0, "ignore"]], "allow")), AT0);
    assert.equal(at(ar(ar(ar(TEST0, tx("ignore"))))), AT0);
    assert.equal(at(ruleOf([[RX.num(1), "ignore"]], "dispute")), AT0);
    assert.equal(at(ruleOf([[RX.matching(RX.matching(RX.bool(true))), "ignore"]], "dispute")), AT0);
    const exists = ar(tx("exists"), opd("D"), RX.row, RX.row, RX.bool(true));
    assert.equal(at(ruleOf([[RX.matching(exists), "ignore"]], "dispute")), AT0);
    // A value parameter the program lacks.
    assert.equal(at(ruleOf([[RX.param("nope"), "ignore"]], "dispute")), AT0);
    // A relation parameter is no value for the rule.
    assert.equal(at(ruleOf([[RX.bin("eq", RX.param("D"), RX.param("D")), "ignore"]], "dispute")), AT0);
    // A constant rule and a rule reading a declared value parameter check.
    assert.equal(at(ruleOf([], "ignore")), "ok");
    const withV = unused(correctOp(opd("D"), "changes", opd("roles"), "changes", "changes", ruleOf([[RX.param("v"), "ignore"]], "dispute")),
      { params: [D_PARAM, ROLES_PARAM, decl.param("v", "value", "00")] });
    assert.equal(check(withV), "ok");
    assert.deepEqual(programInstruction(plan(withV), 0).parameters, [2]);
  });

  test("ports: no rows port, unknown labels and mistyped consumers fault at the consumer", () => {
    const op = correctOp(opd("D"), "changes", opd("roles"), "changes", "changes", ONE_RULE);
    assert.equal(check(unused(op, { outs: [decl.out("o", I_T, opd("x", "rows"))] })), 'invalid-program [["outputs",0]]');
    assert.equal(check(unused(op, { outs: [decl.out("o", I_T, opd("x", "nope"))] })), 'invalid-program [["outputs",0]]');
    assert.equal(check(unused(op, { outs: [decl.out("o", CAUSES_T, opd("x", "survivors"))] })), 'invalid-program [["outputs",0]]');
    assert.equal(check(unused(op, { outs: [decl.out("o", I_T, opd("x", "causes"))] })), 'invalid-program [["outputs",0]]');
    // Each port is a relation operand wherever its type fits: survivors as keys of a later read, decisions alone.
    const later = [decl.ins("y", I_.read("maps", "body", opd("x", "survivors")))];
    assert.equal(check(unused(op, { after: later, outs: [decl.out("o", DECISIONS_T, opd("x", "decisions"))] })), "ok");
    // causes as read keys: the wrong schema faults at the reader.
    assert.equal(check(unused(op, { after: [decl.ins("y", I_.read("maps", "body", opd("x", "causes")))] })), 'invalid-program [["instructions",1]]');
  });

  test("binders: no collision with any parameter, slot, import or later instruction, no shadowing, no capture across a predicate", () => {
    const at = (rule: string, after: string[] = []) => check(unused(correctOp(opd("D"), "changes", opd("roles"), "changes", "changes", rule), { after }));
    const bind = (nm: string, body: string) => RX.kase(RX.field(RX.row, "sourceHeader"), RX.bool(false), nm, body);
    assert.equal(at(ruleOf([[bind("ok", RX.bool(true)), "ignore"]], "dispute")), "ok");
    for (const nm of ["D", "roles", "changes", "maps", "x"]) assert.equal(at(ruleOf([[bind(nm, RX.bool(true)), "ignore"]], "dispute")), AT0, nm);
    // A later instruction's name.
    assert.equal(at(ruleOf([[bind("later", RX.bool(true)), "ignore"]], "dispute"), [decl.ins("later", I_.read("maps", "body", opd("D")))]), AT0);
    // Shadowing an active binder.
    assert.equal(at(ruleOf([[bind("u", bind("u", RX.bool(true))), "ignore"]], "dispute")), AT0);
    // Disjoint tests may reuse a name.
    assert.equal(at(ruleOf([[bind("u", RX.bool(true)), "ignore"], [bind("u", RX.bool(false)), "suppress"]], "dispute")), "ok");
    // Capture from outside a matching predicate, and reuse of the outer name inside it.
    const inner = (body: string) => RX.matching(body);
    assert.equal(at(ruleOf([[bind("u", inner(RX.bin("eq", RX.local("u"), RX.local("u")))), "ignore"]], "dispute")), AT0);
    assert.equal(at(ruleOf([[bind("u", inner(RX.kase(RX.field(RX.row, "p"), RX.bool(false), "u", RX.bool(true)))), "ignore"]], "dispute")), AT0);
  });
});

describe("former deferred controls in a program rule", () => {
  const exists = ar(tx("exists"), opd("D"), RX.row, RX.row, RX.bool(true));
  const correlate = ar(tx("correlate"), opd("D"), RX.row, RX.row, RX.bool(true));
  // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of two Texts is a
  // checked Bool test now. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3):
  // occurrence of two Texts is a type fault. Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item
  // 4): the Bytes selection that kept the last expression stop checks. media is its Text, a type
  // fault as a test; selected compares it, a valid Bool test. No expression form stops in a rule,
  // so the order controls compare faults, and a pending instruction keeps the stop. Superseded by
  // slice 3.59 (docs/alg2/3-59-union.md): union checks now, so the pending walk kept the stop; and by
  // slice 3.61 (docs/alg2/3-61-reach.md): walk checks, so the pending probe kept it; and by slice 3.64
  // (docs/alg2/3-64-ready.md): probe checks, so the former pending probe below is an ordinary fault.
  const prefixed = RX.bin("prefix", RX.text("a"), RX.text("b"));
  const occurred = RX.bin("occurrence", RX.text("a"), RX.text("b"));
  const media = RX.field(ar(tx("literal"), ar("03", ar(tx("text/plain"), bs("")))), "media");
  const selected = RX.bin("eq", media, RX.text("text/plain"));
  const pending = decl.ins("pending", ar(tx("probe"), opd("D"), opd("D")));
  const unioned = decl.ins("pending", ar(tx("union"), opd("D"), opd("D")));
  const stops = (h: string) => assert.throws(() => checkProgram(unhex(h)), (e: unknown) => e instanceof Unimplemented);
  const withRule = (rule: string, o: { before?: string[]; after?: string[] } = {}) => clean(program({
    params: [D_PARAM, ROLES_PARAM],
    slots: SLOTS,
    instructions: [...(o.before ?? []), decl.ins("x", correctOp(opd("D"), "changes", opd("roles"), "changes", "changes", rule)), ...(o.after ?? [])],
    outputs: [decl.out("o", I_T, opd("D"))],
  }));
  // Superseded by slices 3.48 and 3.49 (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md):
  // exists and correlate are both checked in a program rule. Each former stop is now an ordinary
  // result. For exists E sees the pair {source, target} and F a row {ref Ref} of D; for correlate E
  // sees {p, pair}; so the keys differ in type. An unknown earlier operand and a short form are invalid.
  test("exists and correlate in a test are checked against their operands; a Bytes selection checks", () => {
    for (const form of [exists, correlate]) assert.equal(check(withRule(ruleOf([[form, "ignore"]], "dispute"))), AT0);
    for (const tag of ["exists", "correlate"]) {
      assert.equal(check(withRule(ruleOf([[ar(tx(tag), opd("nope", "rows"), RX.row, RX.row, RX.bool(true)), "ignore"]], "dispute"))), AT0, tag);
      assert.equal(check(withRule(ruleOf([[ar(tx(tag), opd("D")), "ignore"]], "dispute"))), AT0, tag);
    }
    // A well-typed exists over D checks: E row.source, F row.ref.
    const ok = ar(tx("exists"), opd("D"), RX.field(RX.row, "source"), RX.field(RX.row, "ref"), RX.bool(true));
    assert.equal(check(withRule(ruleOf([[ok, "ignore"]], "dispute"))), "ok");
    // A well-typed correlate over D checks: E pair.source on {p, pair}, F row.ref.
    const okC = ar(tx("correlate"), opd("D"), RX.field(RX.field(RX.row, "pair"), "source"), RX.field(RX.row, "ref"), RX.bool(true));
    assert.equal(check(withRule(ruleOf([[okC, "ignore"]], "dispute"))), "ok");
    assert.equal(check(withRule(ruleOf([[selected, "ignore"]], "dispute"))), "ok", "the former stop checks");
    assert.equal(check(withRule(ruleOf([[media, "ignore"]], "dispute"))), AT0, "a Text test is a type fault");
    assert.equal(check(withRule(ruleOf([[prefixed, "ignore"]], "dispute"))), "ok", "the former stop checks");
    assert.equal(check(withRule(ruleOf([[occurred, "ignore"]], "dispute"))), AT0, "the later former stop is a type fault");
  });
  test("order: a first-pass fault anywhere wins; typing goes in tree order and reaches every test", () => {
    const badArity = ar(tx("not"), RX.bool(true), RX.bool(true));
    assert.equal(check(withRule(ruleOf([[badArity, "ignore"], [selected, "suppress"]], "dispute"))), AT0);
    assert.equal(check(withRule(ruleOf([[RX.num(1), "ignore"], [selected, "suppress"]], "dispute"))), AT0);
    assert.equal(check(withRule(ruleOf([[selected, "ignore"], [badArity, "suppress"]], "dispute"))), AT0);
    // The former stop let a later type fault go unseen; it is reached now.
    assert.equal(check(withRule(ruleOf([[selected, "ignore"], [RX.num(1), "suppress"]], "dispute"))), AT0);
    assert.equal(check(withRule(ruleOf([[selected, "ignore"], [selected, "suppress"]], "dispute"))), "ok");
    // With a checked exists or correlate instead, typing runs and the non-Bool test is invalid.
    for (const form of [exists, correlate]) assert.equal(check(withRule(ruleOf([[RX.num(1), "ignore"], [form, "suppress"]], "dispute"))), AT0);
    assert.equal(check(withRule(ruleOf([[ar(tx("correlate"), opd("nope")), "ignore"], [selected, "suppress"]], "dispute"))), AT0);
  });
  test("an earlier instruction's fault wins over a later stop; a later fault never hides an earlier stop", () => {
    const fault = decl.ins("bad", I_.read("nope", "body", opd("D")));
    assert.equal(check(withRule(ruleOf([[selected, "ignore"]], "dispute"), { before: [fault] })), AT0);
    assert.equal(check(withRule(ruleOf([[selected, "ignore"]], "dispute"), { after: [fault] })), 'invalid-program [["instructions",1]]');
    assert.equal(check(withRule(ruleOf([[selected, "ignore"]], "dispute"), { before: [fault], after: [pending] })), AT0);
    // Slice 3.64 (docs/alg2/3-64-ready.md) checks probe: the former pending probe is a fault at its own
    // position, before or after the correction. No instruction form stops any more.
    assert.equal(check(withRule(ruleOf([[selected, "ignore"]], "dispute"), { before: [pending], after: [fault] })), AT0);
    assert.equal(check(withRule(ruleOf([[selected, "ignore"]], "dispute"), { after: [pending] })), 'invalid-program [["instructions",1]]');
    void stops;
    // The former stop checks now: an idle union after the correction is ordinary, and the later fault decides.
    assert.equal(check(withRule(ruleOf([[selected, "ignore"]], "dispute"), { after: [unioned] })), "ok");
    assert.equal(check(withRule(ruleOf([[selected, "ignore"]], "dispute"), { before: [unioned], after: [fault] })), 'invalid-program [["instructions",2]]');
  });
});

describe("binding, host inputs and inspection", () => {
  const READ_FIRST = clean(program({
    params: [D_PARAM, ROLES_PARAM],
    slots: SLOTS,
    instructions: [
      decl.ins("r0", I_.read("maps", "body", opd("D"))),
      decl.ins("x", correctOp(opd("D"), "changes", opd("roles"), "maps", "archive", ONE_RULE)),
      decl.ins("r2", I_.read("archive", "body", opd("D"))),
    ],
    outputs: [decl.out("o", I_T, opd("x", "survivors"))],
  }));
  const go = (decide: (d: Decision) => unknown, log: Call[] = []) => runProgramContext(plan(READ_FIRST), argsOf([mb]), ["o"], null,
    tableOf(labOf("withdraw"), log, { order: ["M", "A"] }), BIND, [], decide as (d: Decision) => boolean | undefined);
  test("decisions in declaration order: the earlier key, the correction, the later key; a denial stops there before any data", () => {
    const asked: string[] = [];
    const record = (deny: string | null) => (d: Decision) => {
      asked.push(`${d.kind}:${"ordinal" in d ? d.ordinal : ""}`);
      return `${d.kind}:${"ordinal" in d ? d.ordinal : ""}` !== deny;
    };
    ran(go(record(null)));
    assert.deepEqual(asked, ["execution:", "slot:0", "slot:1", "slot:2", "key:0", "correction:1", "key:2"]);
    for (const [deny, site] of [["key:0", 0], ["correction:1", 1], ["key:2", 2]] as const) {
      asked.length = 0;
      const log: Call[] = [];
      assert.deepEqual(go(record(deny), log), { ok: false, reason: "invalid-binding", site: [["instructions", site]] });
      assert.deepEqual(log, []);
      assert.equal(asked.at(-1), deny);
    }
    // Undefined denies too.
    assert.deepEqual(go((d) => (d.kind === "correction" ? undefined : true)), { ok: false, reason: "invalid-binding", site: [["instructions", 1]] });
  });
  test("hostile decision replies and the frozen input", () => {
    assert.throws(() => go((d) => (d.kind === "correction" ? 1 : true)), TypeError);
    const boom = new Error("host");
    assert.throws(() => go((d) => { if (d.kind === "correction") throw boom; return true; }), (e: unknown) => e === boom);
    let seen: Decision | null = null;
    ran(go((d) => { if (d.kind === "correction") seen = d; return true; }));
    const x = seen! as Extract<Decision, { kind: "correction" }>;
    assert.ok(Object.isFrozen(x) && Object.isFrozen(x.slots) && x.slots.every((b) => Object.isFrozen(b) && Object.isFrozen(b.columns)));
    assert.deepEqual(x.slots, [{ slot: 0, columns: [0, 1] }, { slot: 1, columns: [0] }, { slot: 2, columns: [1] }]);
  });
  test("fresh copies, forged handles and bad positions", () => {
    const run = ran(go(() => true));
    const d = runDecision(run, 5) as Extract<Decision, { kind: "correction" }>;
    assert.equal(d.kind, "correction");
    (d.slots[0]!.columns as number[]).push(9);
    assert.deepEqual((runDecision(run, 5) as typeof d).slots[0]!.columns, [0, 1]);
    const f = programInstruction(plan(READ_FIRST), 1).correct!;
    f.labels.push("x");
    assert.deepEqual(programInstruction(plan(READ_FIRST), 1).correct!.labels, ["survivors", "causes", "decisions"]);
    assert.throws(() => runCorrection({} as ProgramRun, 0, 1), TypeError);
    assert.throws(() => runShared({} as ProgramRun), TypeError);
    assert.throws(() => runCorrection(run, 0, 9), RangeError);
    assert.throws(() => runCorrection(run, 3, 1), RangeError);
    assert.throws(() => runCorrection(run, 0, 0), RangeError);
    assert.throws(() => runStepSlots(run, -1), RangeError);
    assert.throws(() => runDemandSlot(run, 1, "incoming", 99), RangeError);
    assert.throws(() => runDemandSlot(run, 1.5, "incoming", 0), RangeError);
  });
});

// ---------------------------------------------------------------------------------------------
// Local fixtures

import { INCOMING_T, qHex } from "./hand.ts";
import { aAt, mAt } from "./handoff-fixture.ts";
const INCOMING_RT = INCOMING_T.rt;
const mAtW = () => mAt("withdraw");
const aAtW = () => aAt("withdraw");
const N_POINTERS = clean(response(REF_KEY_T, POINTER_T, [row(refKey(n), pointer(null, 0, n, "negates", tg.ref(mb)))]));
const PTR_EMPTY = clean(response(REF_KEY_T, POINTER_T, []));
const C1_SPEC = { author: J, pointers: [["note", tg.text("x"), null], ["negates", tg.ref(mb), null]] as [string, string, null][] };
const C1 = unhex(bodyHex(C1_SPEC));
const C1_REF = sha(C1);
const qHexAt = (c: Coords, at: bigint, index: string, keyT: string, key: string, cut: readonly (readonly [number, bigint, boolean])[]) =>
  qHex(c.source, c.revision, c.boundary, at, index, keyT, key, cut);
void bodyQuestion;
void proofQuestion;
void MA;
