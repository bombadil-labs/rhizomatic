// Slice 3.46 (docs/alg2/3-46-handoff.md), evidence item 3: a correction inside a child called
// twice. The child Fix runs one correct instruction under One's rule with a Bool value parameter
// act guarding test 1. Every expected question, entry, decision and result is derived by hand from
// the Withdraw stores of coverage §6 in the comments below; the witness is never consulted.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { encodeRequest } from "../src/request.ts";
import { sharedEntries, sharedEntry, sharedEntryFields, sharedUse, sharedUseCount, sharedUses } from "../src/shared.ts";
import { encodeValue, type Value } from "../src/value.ts";
import {
  ProgramWork, runCorrection, runDecisions, runProgramContext, runResults, runShared, runStepInstance, runStepInstruction, runInstance,
  type Decision, type ProgramGraph, type ProgramRun, type Restriction, type RunProgramResult,
} from "../src/program.ts";
import { runSymbolicContext } from "../src/internal/program.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { decl, H_T, hr, I_T, I_, opd, pinOf, program, qValue, standalone } from "./policy-fixture.ts";
import { graphOf, refusal, value } from "./restrictions-helpers.ts";
import { causesHex, decisionsHex, survivorsHex } from "./shared-fixture.ts";
import {
  ar, CAUSES_T, callsOf, clean, correctOp, DECISIONS_T, hex, labOf, ma, mb, n, ROLES_T, ruleOf, RX, sha, TEST0, TEST1, tableOf, tx, unhex,
  type Call, type Lab,
} from "./handoff-fixture.ts";
import { fresh } from "./computed-fixture.ts";
import { MB_SPEC, MA_SPEC, J, K } from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// The child Fix and its parent

/** Test 1 only when act holds: act = true is One's rule, act = false leaves n → b to the dispute fallback. */
const ACT_RULE = ruleOf([[TEST0, "ignore"], [RX.bin("and", RX.param("act"), TEST1), "suppress"]], "dispute");
const FIX_PARAMS = [decl.param("D", "relation", I_T), decl.param("roles", "relation", ROLES_T), decl.param("act", "value", "00")];
// The binders s and t of One's tests must avoid every slot name of Fix (11 §2), so its slots are not named s, h or p.
const FIX_SLOTS = [decl.slot("sources"), decl.slot("headers"), decl.slot("proofs")];
const FIX_PORTS = [["survivors", I_T], ["causes", CAUSES_T], ["decisions", DECISIONS_T]] as const;
const FIX = clean(program({
  params: FIX_PARAMS,
  slots: FIX_SLOTS,
  instructions: [decl.ins("fixed", correctOp(opd("D"), "sources", opd("roles"), "headers", "proofs", ACT_RULE))],
  outputs: FIX_PORTS.map(([l, t]) => decl.out(l, t, opd("fixed", l))),
}));
const FIX_IFACE = iface(FIX_PARAMS, FIX_SLOTS, FIX_PORTS.map(([l, t]) => port(l, t)));

interface ParentOptions {
  /** The caller slots mapped to s, h and p at the second call. */
  second?: readonly [string, string, string];
  /** The second call's D. */
  d2?: string;
}
/**
 * Parent: d1, d2, roles; slots maps and changes. 0 reads maps.body at d1, 1 calls Fix (D = d1,
 * act = true) selecting survivors and decisions, 2 calls Fix (D = d2, act = false) selecting
 * survivors and causes, 3 reads maps.body at 2's survivors.
 */
const parent = (o: ParentOptions = {}) => clean(program({
  params: [decl.param("d1", "relation", I_T), decl.param("d2", "relation", I_T), decl.param("roles", "relation", ROLES_T)],
  slots: [decl.slot("maps"), decl.slot("changes")],
  imports: [imp("fix", sha(FIX), FIX_IFACE)],
  instructions: [
    decl.ins("before", I_.read("maps", "body", opd("d1"))),
    decl.ins("first", call("fix", [arg("D", "relation", opd("d1")), arg("roles", "relation", opd("roles")), arg("act", "value", RX.bool(true))],
      [src("sources", "changes"), src("headers", "changes"), src("proofs", "changes")], ["survivors", "decisions"])),
    decl.ins("second", call("fix", [arg("D", "relation", o.d2 ?? opd("d2")), arg("roles", "relation", opd("roles")), arg("act", "value", RX.bool(false))],
      [src("sources", o.second?.[0] ?? "changes"), src("headers", o.second?.[1] ?? "changes"), src("proofs", o.second?.[2] ?? "changes")],
      ["survivors", "causes"])),
    decl.ins("after", I_.read("maps", "body", opd("second", "survivors"))),
  ],
  outputs: [
    decl.out("before", H_T, opd("before", "rows")),
    decl.out("s1", I_T, opd("first", "survivors")),
    decl.out("d1", DECISIONS_T, opd("first", "decisions")),
    decl.out("s2", I_T, opd("second", "survivors")),
    decl.out("c2", CAUSES_T, opd("second", "causes")),
    decl.out("after", H_T, opd("after", "rows")),
  ],
}));
const PARENT = parent();
const graph = (root = PARENT): ProgramGraph => graphOf(root, [FIX]);
const ROLES_V = clean(standalone(ROLES_T, ar(ar(tx("negates")))));
const argsOf = (d1: readonly string[] = [mb, ma], d2: readonly string[] = [mb]): [string, Value][] =>
  [["d1", value(qValue(d1))], ["d2", value(qValue(d2))], ["roles", value(ROLES_V)]];
const ALL = ["before", "s1", "d1", "s2", "c2", "after"];
/** Table M at 0 and A at 1; maps = M, changes = (M, A). */
const BIND: [string, number[]][] = [["maps", [0]], ["changes", [0, 1]]];

interface Go {
  root?: string;
  lab?: Lab;
  labels?: readonly string[];
  log?: Call[];
  meter?: ProgramWork;
  decide?: (d: Decision) => boolean | undefined;
  restrictions?: Restriction[];
  args?: [string, Value][];
}
const go = (o: Go = {}): RunProgramResult => runProgramContext(graph(o.root), o.args ?? argsOf(), o.labels ?? ALL, null,
  tableOf(o.lab ?? labOf("withdraw"), o.log ?? [], { order: ["M", "A"] }), BIND, o.restrictions ?? [], o.decide ?? (() => true), o.meter);
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
const enc = (v: Value) => hex(encodeValue(v).bytes);
const out = (run: ProgramRun) => Object.fromEntries(runResults(run).map((x) => [x.label, enc(x.value)]));
const headersOf = (refs: readonly string[]) => clean(standalone(H_T, ar(...refs.map((r) => clean(hr(r, r === mb ? MB_SPEC : MA_SPEC))).sort())));
/** The questions of each use of the run, as coverage §6 numbers at Withdraw. */
const usedQuestions = (run: ProgramRun, lab: Lab): number[] => {
  const byQ = new Map([...lab.questions.values()].map((x) => [x.q, x.number]));
  const s = runShared(run);
  return Array.from({ length: sharedUseCount(s) }, (_, u) => byQ.get(hex(encodeRequest(sharedEntryFields(s, sharedUse(s, u).entry).request)))!);
};

// ---------------------------------------------------------------------------------------------
// By hand, at Withdraw (coverage §6 numbers):
// step 0, before: body b, a in M: 8, 6.
// step 1, first (act = true, D = {b, a}): b incoming 13, 16; n → b fields 10, 19, 11, 20, 8 (hit), 18;
//   a incoming 12, 15; n incoming 14, 17. Test 1 holds: suppress. Survivors {a}.
// step 2, second (act = false, D = {b}): b incoming 13, 16 (hits); n → b fields, all hits; the
//   fallback disputes n → b, so n is still visited: 14, 17 (hits). Survivors {b}; b disputed by n.
// step 3, after: body b in M: 8 (hit).
// Entries: 8, 6, 13, 16, 10, 19, 11, 20, 18, 12, 15, 14, 17: thirteen. Uses: 2 + 12 + 10 + 1 = 25.
const USES = [8, 6, 13, 16, 10, 19, 11, 20, 8, 18, 12, 15, 14, 17, 13, 16, 10, 19, 11, 20, 8, 18, 14, 17, 8];
const NEW = [[8, 6], [13, 16], [10, 19, 11, 20, 18], [12, 15], [14, 17]];
const RESULTS = {
  before: headersOf([mb, ma]),
  s1: survivorsHex([ma]),
  d1: decisionsHex([[n, mb, "suppress", true]]),
  s2: survivorsHex([mb]),
  c2: causesHex([[mb, [], [n]], [n, [], []]]),
  after: headersOf([mb]),
};
const decisionsOf = (pin: string, labels: readonly string[], p2: { slot: number; columns: number[]; parents: number[] | null }[] = [
  { slot: 0, columns: [0, 1], parents: null }, { slot: 1, columns: [0, 1], parents: null }, { slot: 2, columns: [0, 1], parents: null },
]): Decision[] => {
  const child = (path: number[], slots: { slot: number; columns: number[]; parents: number[] | null }[]): Decision[] => [
    ...slots.map((x): Decision => ({ kind: "slot", path, ordinal: x.slot, columns: x.columns, parents: x.parents })),
    { kind: "correction", path, ordinal: 0, slots: slots.map((x) => ({ slot: x.slot, columns: x.columns })) },
  ];
  return [
    { kind: "execution", path: [], pin, selection: [...labels] },
    { kind: "slot", path: [], ordinal: 0, columns: [0], parents: null },
    { kind: "slot", path: [], ordinal: 1, columns: [0, 1], parents: null },
    { kind: "key", path: [], ordinal: 0, slot: 0, columns: [0] },
    { kind: "argument", path: [], ordinal: 1 },
    ...child([1], [{ slot: 0, columns: [0, 1], parents: null }, { slot: 1, columns: [0, 1], parents: null }, { slot: 2, columns: [0, 1], parents: null }]),
    { kind: "argument", path: [], ordinal: 2 },
    ...child([2], p2),
    { kind: "key", path: [], ordinal: 3, slot: 0, columns: [0] },
  ];
};

describe("a correction inside a child called twice", () => {
  test("binders of the rule avoid the child's namespace: slots named s, h and p make Fix invalid at its instruction 0", async () => {
    const { checkProgram } = await import("../src/program.ts");
    const bad = clean(program({
      params: FIX_PARAMS,
      slots: [decl.slot("s"), decl.slot("h"), decl.slot("p")],
      instructions: [decl.ins("fixed", correctOp(opd("D"), "s", opd("roles"), "h", "p", ACT_RULE))],
      outputs: FIX_PORTS.map(([l, t]) => decl.out(l, t, opd("fixed", l))),
    }));
    assert.equal(refusal(checkProgram(unhex(bad))), 'invalid-program [["instructions",0]]');
  });

  test("two calls: different D and act, several selected ports, reads before and after, reuse in both directions", () => {
    const lab = labOf("withdraw");
    const log: Call[] = [];
    const asked: Decision[] = [];
    const m = new ProgramWork();
    const run = ran(go({ lab, log, meter: m, decide: (d) => (asked.push(d), true) }));
    assert.deepEqual(out(run), RESULTS);
    assert.deepEqual(asked, decisionsOf(sha(PARENT), ALL));
    assert.equal(runDecisions(run), asked.length);
    // Steps: 0 (root read), 1 (child at [1]), 2 (child at [2]), 3 (root read).
    assert.deepEqual([0, 1, 2, 3].map((t) => [runInstance(run, runStepInstance(run, t)).path.join("/"), runStepInstruction(run, t)]),
      [["", 0], ["1", 0], ["2", 0], ["", 3]]);
    assert.deepEqual(usedQuestions(run, lab), USES);
    // Only new entries call out: nothing after the first correction.
    assert.deepEqual(log, NEW.flatMap((qs) => callsOf(lab, qs)));
    const shared = runShared(run);
    assert.equal(sharedEntries(shared), 13);
    // Parent → child: the root read's entry 0 (body b) is the target header of n → b in both calls (endpoint demand 4).
    assert.deepEqual(sharedUses(shared, 0), [
      { step: 0, kind: "read", demand: 0 }, { step: 1, kind: "endpoint", demand: 4 }, { step: 2, kind: "endpoint", demand: 4 }, { step: 3, kind: "read", demand: 0 },
    ]);
    // Child → parent: the later root read reuses that entry; b's incoming entries serve both calls.
    assert.deepEqual(sharedUses(shared, 2), [{ step: 1, kind: "incoming", demand: 0 }, { step: 2, kind: "incoming", demand: 0 }]);
    assert.equal(sharedEntry(shared, 3, "read", 0), 0);
    // Each call keeps its own judgment: rule steps 14 + 13 then 14 + 2 (act false stops the and).
    const first = runCorrection(run, 1, 0);
    const second = runCorrection(run, 2, 0);
    assert.ok(first.executed && second.executed);
    assert.deepEqual([first.occurrences, second.occurrences], [27, 16]);
    assert.equal(m.demands.correct.rules.expressions.executed, 43);
    assert.deepEqual([first.step, second.step], [1, 2]);
  });

  test("the second call takes its own first argument: D = {a} gives no pair at all", () => {
    const lab = labOf("withdraw");
    const run = ran(go({ lab, args: argsOf([mb, ma], [ma]) }));
    // D = {a}: a's incoming is empty in both components; survivors {a}; nothing new is asked.
    assert.equal(out(run).s2, survivorsHex([ma]));
    assert.equal(out(run).c2, causesHex([[ma, [], []]]));
  });

  test("H narrower than P: h = maps at the second call; the decision names slot 1 [M] and slot 2 [M, A]", () => {
    const root = parent({ second: ["changes", "maps", "changes"] });
    const lab = labOf("withdraw");
    const asked: Decision[] = [];
    const run = ran(go({ root, lab, decide: (d) => (asked.push(d), true) }));
    assert.deepEqual(asked, decisionsOf(sha(root), ALL, [
      { slot: 0, columns: [0, 1], parents: null }, { slot: 1, columns: [0], parents: null }, { slot: 2, columns: [0, 1], parents: null },
    ]));
    // The second call's n → b fields: body n in H = (M): 10; proof n in P = (M, A): 11, 20; body b in H: 8.
    assert.deepEqual(usedQuestions(run, lab).slice(14, 14 + 6), [13, 16, 10, 11, 20, 8]);
    assert.deepEqual(out(run), RESULTS);
  });

  test("a restriction narrows the second call's p to M: the decision carries the narrowed columns and P asks M alone", () => {
    const lab = labOf("withdraw");
    const asked: Decision[] = [];
    const run = ran(go({ lab, restrictions: [[[2], 2, [[0]]]], decide: (d) => (asked.push(d), true) }));
    assert.deepEqual(asked, decisionsOf(sha(PARENT), ALL, [
      { slot: 0, columns: [0, 1], parents: null }, { slot: 1, columns: [0, 1], parents: null }, { slot: 2, columns: [0], parents: [0] },
    ]));
    // n → b at the second call: body n 10, 19; proof n 11 only; body b 8, 18.
    assert.deepEqual(usedQuestions(run, lab).slice(14, 14 + 7), [13, 16, 10, 19, 11, 8, 18]);
    assert.deepEqual(out(run), RESULTS);
  });

  test("a proof-only component: S = H = maps and P = changes; A answers only proof questions", () => {
    const root = parent({ second: ["maps", "maps", "changes"] });
    const lab = labOf("withdraw");
    const log: Call[] = [];
    const run = ran(go({ root, lab, log, labels: ["s2"] }));
    // Only the second call runs (s2 needs neither the root read nor the first call): b incoming 13; n → b: 10, 11, 20, 8;
    // n incoming 14. A answers 20 only.
    assert.deepEqual(usedQuestions(run, lab), [13, 10, 11, 20, 8, 14]);
    assert.deepEqual(log.filter((c) => c.route === "A" && c.kind === "answer").map((c) => c.arg), [lab.questions.get(20)!.q]);
    assert.equal(out(run).s2, survivorsHex([mb]));
  });

  test("a skipped child's denial and an executed child's withheld answer, each at its full path", () => {
    // s1 alone skips the second call; its correction decision is still asked and denied.
    const log: Call[] = [];
    const r = go({ labels: ["s1"], log, decide: (d) => !(d.kind === "correction" && d.path.join("/") === "2") });
    assert.deepEqual(r, { ok: false, reason: "invalid-binding", site: [["instructions", 2], ["instructions", 0]] });
    assert.deepEqual(log, []);
    // Withhold A's incoming at b (16): the first call refuses incomplete inside its correction.
    const log2: Call[] = [];
    const lab = labOf("withdraw", { withhold: [16] });
    assert.deepEqual(go({ lab, log: log2 }), { ok: false, reason: "incomplete", site: [["instructions", 1], ["instructions", 0]] });
    // The whole first correction explores before refusing; nothing of the second call or the later read is asked.
    assert.deepEqual(log2, NEW.flatMap((qs) => callsOf(lab, qs)));
  });

  test("a second rule over the same evidence: a sibling call with act = false reuses every answer and disputes instead", () => {
    const lab = labOf("withdraw");
    const log: Call[] = [];
    const run = ran(go({ lab, log, args: argsOf([mb, ma], [mb, ma]) }));
    // Same D in both calls: every answer of the second is a hit; the dispute keeps b.
    assert.equal(out(run).s1, survivorsHex([ma]));
    assert.equal(out(run).s2, survivorsHex([mb, ma]));
    assert.deepEqual(log, NEW.flatMap((qs) => callsOf(lab, qs)));
  });
});

// ---------------------------------------------------------------------------------------------
// Comparisons across a read and a correction

describe("one comparison across a read and a correction", () => {
  test("a collision across a read and the correction: a label filing n and b at one address refuses identity-conflict at the correction", () => {
    // Under the label, n's body (first met as a candidate of 13, in the first correction) collides with b's (met at the root read).
    const label = (ref: Uint8Array) => (hex(ref) === n ? unhex(mb) : ref);
    const r = runSymbolicContext(graph(), argsOf(), ALL, null, tableOf(labOf("withdraw"), [], { order: ["M", "A"] }), BIND, [], () => true, label);
    assert.deepEqual(r, { ok: false, reason: "identity-conflict", site: [["instructions", 1], ["instructions", 0]] });
    // Without the collision the symbolic run passes and returns no handle.
    assert.deepEqual(runSymbolicContext(graph(), argsOf(), ALL, null, tableOf(labOf("withdraw"), [], { order: ["M", "A"] }), BIND, [], () => true,
      (ref) => ref), { ok: true });
  });

  test("an omission exposed by the later step: a committed empty body of n at the root read, then the correction meets n", () => {
    // Root reads maps.body at d1 = {b, n}: for n, M commits to an empty answer under fresh evidence. Alone that read passes.
    const lab = labOf("withdraw");
    const q = lab.questions.get(10)!.q;
    const empty = clean(standalone(H_T, "80"));
    const ev = fresh(q, empty);
    lab.M.pins.set(q, () => [pinOf(K, J, sha(ev.o))]);
    lab.M.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
    lab.M.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
    lab.M.answers.set(q, () => ({ response: unhex(empty), candidates: [] }));
    const alone = ran(go({ lab, args: argsOf([mb, n], [mb]), labels: ["before"] }));
    assert.equal(out(alone).before, headersOf([mb]));
    // With the first call (D = {b, n}), 13 returns n's occurrence in M: n's body must be in M, so the cumulative
    // implied-row check over every entry so far refuses at the call.
    const r = go({ lab, args: argsOf([mb, n], [mb]), labels: ["before", "s1"] });
    assert.deepEqual(r, { ok: false, reason: "incomplete", site: [["instructions", 1], ["instructions", 0]] });
  });
});

