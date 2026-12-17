// Slice 3.46 (docs/alg2/3-46-handoff.md), program bytes §13: the original One and Two through
// instruction 24 at Start, Withdraw and Restore. Every expected value, length, digest, question,
// batch, entry, link and count below is derived by hand in ./handoff-fixture.ts or in the comments
// here, and checked against the published vectors before any witness call; the witness is never
// consulted for an expected value.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  correctionFields, correctionMisses, correctionOccurrences, correctionRead, correctionReadContributors, correctionReadMisses, correctionReadOf,
  correctionReadUses, correctionRow, correctionStanding, inspectCorrection,
} from "../src/correct.ts";
import { encodeRequest } from "../src/request.ts";
import {
  sharedDemands, sharedEntries, sharedEntry, sharedEntryFields, sharedStep, sharedSteps, sharedUseCount, sharedUses,
} from "../src/shared.ts";
import { standingDecision, standingTarget } from "../src/standing.ts";
import { encodeValue, setSize, type Value } from "../src/value.ts";
import {
  checkProgram, programInstruction, programPin, ProgramWork, runCall, runCorrection, runDecision, runDecisions, runDemandSlot, runEntries,
  runEntry, runInstance, runInstanceInstruction, runInstances, runProgramContext, runProgramSlots, runResults, runSequence, runShared,
  runStepInstance, runStepInstruction, runStepKind, runStepSlot, runStepSlots,
  type Decision, type ProgramGraph, type ProgramRun, type RunProgramResult,
} from "../src/program.ts";
import { POLICY } from "./calls-fixture.ts";
import { graphOf, lazyValue, refusal, value } from "./restrictions-helpers.ts";
import { causesHex, decisionsHex, survivorsHex } from "./shared-fixture.ts";
import { BUDGET, G, REPORT, V12 } from "./threshold-fixture.ts";
import {
  allCallsOf, ar, batchesOf, bindOf, CONCATENATIONS, entriesOf, file, fromFile, hex, labOf, ma, mb, m, n, positionsOf, PUBLISHED_ENTRIES,
  questionsOf, sha, SNAPSHOTS, tableOf, tx, unhex, usesOf, deliveredOf, callsOf, type Call, type Component, type Lab, type Snapshot,
} from "./handoff-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Helpers

const enc = (v: Value) => hex(encodeValue(v).bytes);
const ONE = hex(file("one.cbor"));
const TWO = hex(file("two.cbor"));
type Name = "One" | "Two";
const ROOT: Record<Name, string> = { One: ONE, Two: TWO };
const GRAPHS: Record<Name, () => ProgramGraph> = {
  One: lazyValue(() => graphOf(ONE, [POLICY])),
  Two: lazyValue(() => graphOf(TWO, [POLICY])),
};
const argsOf = (): [string, Value][] => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]];
const permit = () => true;

interface Go {
  argsReversed?: boolean;
  name?: Name;
  graph?: ProgramGraph;
  snap?: Snapshot;
  lab?: Lab;
  labels?: readonly string[];
  order?: readonly Component[];
  reversed?: boolean;
  log?: Call[];
  meter?: ProgramWork;
  decide?: (d: Decision) => boolean | undefined;
  guard?: () => void;
}
const assignmentsOf = (o: Go) => {
  const b = bindOf(o.order);
  if (o.reversed === true) {
    const p = positionsOf(o.order);
    b[3] = ["changes", [p.A, p.M]];
  }
  return b;
};
const go = (o: Go = {}): RunProgramResult => runProgramContext(
  o.graph ?? GRAPHS[o.name ?? "One"](), o.argsReversed === true ? argsOf().reverse() : argsOf(), o.labels ?? ["verdicts", "support"], null,
  tableOf(o.lab ?? labOf(o.snap ?? "withdraw"), o.log ?? [], { ...(o.order === undefined ? {} : { order: o.order }), ...(o.guard === undefined ? {} : { guard: o.guard }) }),
  assignmentsOf(o), [], o.decide ?? permit, o.meter);
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
const out = (run: ProgramRun) => runResults(run).map((x) => [x.label, enc(x.value)]);
const steps = (run: ProgramRun) => sharedSteps(runShared(run));
/** The site of each step: call path then instruction. */
const sitesOf = (run: ProgramRun) => Array.from({ length: steps(run) }, (_, t) =>
  [...runInstance(run, runStepInstance(run, t)).path, runStepInstruction(run, t)].join("/"));
/** Every q of every use of the shared run, in the order asked, as question numbers of a snapshot. */
const usedQuestions = (run: ProgramRun, lab: Lab): number[] => {
  const byQ = new Map([...lab.questions.values()].map((x) => [x.q, x.number]));
  const shared = runShared(run);
  const out2: number[] = [];
  for (let u = 0; u < sharedUseCount(shared); u += 1) {
    const e = sharedUseOf(shared, u);
    out2.push(byQ.get(hex(encodeRequest(sharedEntryFields(shared, e).request)))!);
  }
  return out2;
};
import { sharedUse } from "../src/shared.ts";
const sharedUseOf = (shared: ReturnType<typeof runShared>, u: number) => sharedUse(shared, u).entry;
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
/** The instruction ordinals an instance executed, calls and corrections included. */
const executedOf = (run: ProgramRun, instance: number): number[] => {
  const plan = runInstance(run, instance).plan;
  const k: number[] = [];
  for (let i = 0; ; i += 1) {
    let f;
    try {
      f = programInstruction(plan, i);
    } catch {
      break;
    }
    const executed = f.operation === "call" ? runCall(run, instance, i).executed
      : f.operation === "correct" ? runCorrection(run, instance, i).executed : runInstanceInstruction(run, instance, i).executed;
    if (executed) k.push(i);
  }
  return k;
};
const correctionOf = (run: ProgramRun) => {
  const c = runCorrection(run, 0, 24);
  assert.ok(c.executed);
  return c;
};

// Discovery §10's nine results, by hand: survivors {ref}, causes [target, suppressors, disputes], decisions [source, target, disposition, effective].
const NINE: Record<Snapshot, { survivors: string; causes: string; decisions: string }> = {
  start: { survivors: survivorsHex([mb, ma]), causes: causesHex([[mb, [], []], [ma, [], []]]), decisions: decisionsHex([]) },
  withdraw: { survivors: survivorsHex([ma]), causes: causesHex([[ma, [], []], [n, [], []], [mb, [n], []]]), decisions: decisionsHex([[n, mb, "suppress", true]]) },
  restore: {
    survivors: survivorsHex([mb, ma]),
    causes: causesHex([[m, [], []], [mb, [], []], [ma, [], []], [n, [m], []]]),
    decisions: decisionsHex([[n, mb, "suppress", false], [m, n, "suppress", true]]),
  },
};
const NINE_PUBLISHED: Record<Snapshot, Record<"survivors" | "causes" | "decisions", [number, string]>> = {
  start: {
    survivors: [111, "1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d"],
    causes: [147, "cfe9cc117002b6da3616a6738ee8f05c51b13d1177caf91f5ac6d33c563735e3"],
    decisions: [79, "656f88c84f811dd011f06f4ca5ff84bd5524873ff8921a4e3d27284e3d79ff94"],
  },
  withdraw: {
    survivors: [76, "e073e3f7f8b4b663a58d540801a8f61ecf696e7e92ef93f9ca5578551f5ca0a3"],
    causes: [218, "f33f8a5bf8e6c009c659dc57a42d717d49f8afb2f58c104f272415253039ae39"],
    decisions: [158, "71942f52a9f3ab1ab0a2d5578654300b19f8388cd1cf60b1eea28d1da2010af4"],
  },
  restore: {
    survivors: [111, "1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d"],
    causes: [255, "61f47533a4710bcb2d8392ec545f3fd86402a5756b59567e2e55985bc11c16e0"],
    decisions: [237, "5ea7aca703737e257d43b0b3e404d1a0a7aba0406be5545c4a8a68987f0243d9"],
  },
};

// §13's table, read with §12's values: count at 27, pass at 28 and support by program.
const EXPECTED: Record<Snapshot, Record<Name, { support: string[]; verdict: boolean }>> = {
  start: { One: { support: [mb, ma], verdict: true }, Two: { support: [mb, ma], verdict: true } },
  withdraw: { One: { support: [ma], verdict: true }, Two: { support: [], verdict: false } },
  restore: { One: { support: [mb, ma], verdict: true }, Two: { support: [mb, ma], verdict: true } },
};

// The brief's work table (docs/alg2/3-46-handoff.md, "Evidence for merge" 1), derived below.
//
// Ordinary expression steps: 3.44 measured 315 for At1 at Withdraw with instruction 24 a match of
// d (2 rows) against allow (3 rows): 5 steps, and 25 matching 2 rows with over (1): 3. The original
// runs 23 (a record with one literal: 2) and 24 (no ordinary step). With s survivors and c
// counted acts kept, 25 costs s + 1, 27 costs 6s, 28 costs 4, 29 costs 6s + 2c', 30 costs 10k and
// 31 costs 5k for k kept acts. Start and Restore (s = 2, k = 2): 315 + 2 − 5 = 312. Withdraw One
// (s = 1, k = 1): 312 − 1 − 6 − 6 − 10 − 5 + 0 = 284 (25: 2, 27: 6, 29: 6 + 2, 30: 10, 31: 5).
// Two at Withdraw rejects the count of 1: 29 costs 6, 30 and 31 nothing: 284 − 2 − 10 − 5 = 267.
// Rule steps: one judgment costs 14 for test 0 (or, not, case, field, row, member, field, local,
// field, row; case, field, row, literal) and 11 for test 1 (case, field, row; case, field, row;
// eq, field, local, field, local): 25. Start judges no pair, Withdraw one, Restore two.
// Operand rows: 3.44 charged 67; 24 now charges |D| + |roles| = 2 + 1 = 3 for 2 + 3, so 65 at
// Start and Restore; Withdraw One charges one row less at 25, 27, 29, 30 and 31: 60; Two one more
// less at each of 29, 30 and 31: 57.
// Uses / entries: ten for the reads; b and a incoming give 4 more (14 / 14); n → b fields 6 (one
// repeat of 8) and n incoming 2 give 22 / 21; m → n fields 4 and m incoming 2 give 28 / 27.
// Cumulative checks: seven reads plus one correction; entries across them 34 + 14, 21, 27.
// Lookups: two per entry. Verifications: two per entry plus each verified proof row (O1, a, b,
// then n, then m): 31, 46, 59. Candidates: four evidence bodies per entry plus the bodies behind
// the rows (12 from the reads; n twice at Withdraw; n twice and m three times at Restore).
const WORK: Record<Snapshot, {
  ordinary: Record<Name, number>; rule: number; rows: Record<Name, number>; visits: number; judgments: number; uses: number; entries: number;
  checks: number; across: number; lookups: number; verifications: number; candidates: number; octets: number;
}> = {
  start: {
    ordinary: { One: 312, Two: 312 }, rule: 0, rows: { One: 65, Two: 65 }, visits: 2, judgments: 0, uses: 14, entries: 14, checks: 8, across: 48,
    lookups: 28, verifications: 31, candidates: 68, octets: 19_588,
  },
  withdraw: {
    ordinary: { One: 284, Two: 267 }, rule: 25, rows: { One: 60, Two: 57 }, visits: 3, judgments: 1, uses: 22, entries: 21, checks: 8, across: 55,
    lookups: 42, verifications: 46, candidates: 99, octets: 27_993,
  },
  restore: {
    ordinary: { One: 312, Two: 312 }, rule: 50, rows: { One: 65, Two: 65 }, visits: 4, judgments: 2, uses: 28, entries: 27, checks: 8, across: 61,
    lookups: 54, verifications: 59, candidates: 126, octets: 35_328,
  },
};

const TRACE_T = {
  survivors: ar("0d", ar("0e", ar(ar(tx("ref"), "06")))),
  causes: ar("0d", ar("0e", ar(ar(tx("disputes"), ar("0d", "06")), ar(tx("suppressors"), ar("0d", "06")), ar(tx("target"), "06")))),
  decisions: ar("0d", ar("0e", ar(ar(tx("disposition"), "02"), ar(tx("effective"), "00"), ar(tx("source"), "06"), ar(tx("target"), "06")))),
};
/** Trace: One with four more outputs, each operand's exact result type (§13 "Select an explanation"). */
const TRACE = (() => {
  const bytes = file("one.cbor");
  // The outputs array is the root's last item: a 2-item array (82) of 2 outputs at a known offset.
  const h = hex(bytes);
  const outputs = h.slice(h.lastIndexOf("82" + "83" + tx("verdicts")));
  const extra = [
    ar(tx("signed"), ar("0d", ar("0e", ar(ar(tx("ref"), "06")))), ar(tx("d"), tx("rows"))),
    ar(tx("survivors"), TRACE_T.survivors, ar(tx("standing"), tx("survivors"))),
    ar(tx("causes"), TRACE_T.causes, ar(tx("standing"), tx("causes"))),
    ar(tx("decisions"), TRACE_T.decisions, ar(tx("standing"), tx("decisions"))),
  ];
  return h.slice(0, h.length - outputs.length) + "86" + outputs.slice(2) + extra.join("");
})();
const TRACE_GRAPH = lazyValue(() => graphOf(TRACE, [POLICY]));

// ---------------------------------------------------------------------------------------------
// By hand, before any witness call

describe("program bytes §13, by hand", () => {
  test("One and Two: 4,311 octets, the handoff pins, one different octet at 3633 (1 then 2, the threshold at 28)", () => {
    const a = unhex(ONE);
    const b = unhex(TWO);
    assert.deepEqual([a.length, sha(ONE)], [4_311, "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa"]);
    assert.deepEqual([b.length, sha(TWO)], [4_311, "61af292106c2bd28f6a5911703acb7680fa35efbb6b389e7286beb4d2e42a5c8"]);
    assert.deepEqual(range(0, a.length).filter((i) => a[i] !== b[i]), [3633]);
    assert.deepEqual([a[3633], b[3633]], [1, 2]);
  });
  test("Trace: 4,528 octets and the published pin", () => {
    assert.deepEqual([unhex(TRACE).length, sha(TRACE)], [4_528, "06360b43f95315fd384c236d769bd7464c292c589204df04a1a120743826000a"]);
  });
  test("discovery §10: all nine typed results, by hand", () => {
    for (const s of SNAPSHOTS) {
      for (const k of ["survivors", "causes", "decisions"] as const) {
        assert.deepEqual([unhex(NINE[s][k]).length, sha(NINE[s][k])], NINE_PUBLISHED[s][k], `${s} ${k}`);
      }
    }
  });
  test("§12's counts, support and verdicts for each snapshot, by hand", () => {
    // Count 2 at Start and Restore, 1 at Withdraw; the threshold is 1 in One and 2 in Two.
    assert.equal(sha(V12.counts(2)), "893fa06d5ad5b47544af7bfa26a96ce3d55d22185b6957d3dc898c4d56f3be5d");
    assert.equal(sha(V12.counts(1)), "8e5d693912cd39e51f7c9a3d233fc4a53dcda5b15b4e7a54828eac16f5489ac4");
    assert.equal(sha(V12.support([mb, ma])), "39952d6ed4cd735e480d4c314afcf1a53cfc3b91084d93b834047af5a64a1559");
    assert.equal(sha(V12.support([ma])), "62cc55c9037691aab464e175f04e6a836cb4018867075b872a58fd6df2200e4b");
    assert.equal(sha(V12.support([])), "5b2340a17a13d07e72d56e351caf2dbd13503a2e53aa407e27f3bbaeca080960");
    assert.equal(sha(V12.verdicts(false)), "560c8c39c37355574306ce6d06ec187408cb3a3e0fea9d2f54d490dd22efd52c");
  });
  for (const s of SNAPSHOTS) {
    test(`${s}: the use, entry and response concatenations of §13`, () => {
      const lab = labOf(s);
      const q = (k: number) => lab.questions.get(k)!.q;
      const c = CONCATENATIONS[s];
      const uses = usesOf(s).map(q).join("");
      const entries = entriesOf(s).map(q).join("");
      const responses = entriesOf(s).map((k) => lab.questions.get(k)!.resp).join("");
      assert.deepEqual([unhex(uses).length, sha(uses)], c.uses, "uses");
      assert.deepEqual([unhex(entries).length, sha(entries)], c.entries, "entries");
      assert.deepEqual([unhex(responses).length, sha(responses)], c.responses, "responses");
    });
    test(`${s}: §13's entry numbers per batch are the first-use numbering of its uses`, () => {
      const entries = entriesOf(s);
      assert.deepEqual(batchesOf(s).map((b) => b.qs.map((x) => entries.indexOf(x))), PUBLISHED_ENTRIES[s]);
    });
    test(`${s}: candidates and delivered octets of the work table from the fixture`, () => {
      const lab = labOf(s);
      const entries = entriesOf(s);
      const bodies = entries.reduce((t, k) => t + lab.questions.get(k)!.candidates.length, 0);
      assert.equal(4 * entries.length + bodies, WORK[s].candidates);
      assert.equal(entries.reduce((t, k) => t + deliveredOf(lab, k), 0), WORK[s].octets);
    });
  }
  test("fresh coverage signed as in handoff §4 reproduces the file's evidence at Withdraw", async () => {
    const { fresh } = await import("./computed-fixture.ts");
    const lab = labOf("withdraw");
    let n2 = 0;
    for (const x of lab.questions.values()) {
      if (!fromFile(x.q)) continue;
      const ev = lab.evidence.get(x.number)!;
      const again = fresh(x.q, x.resp);
      assert.deepEqual([hex(again.o), hex(again.z), hex(again.po), hex(again.pz)], [hex(ev.o), hex(ev.z), hex(ev.po), hex(ev.pz)], `q ${x.number}`);
      n2 += 1;
    }
    // Questions 0–20 are the file's 21 questions at Withdraw.
    assert.equal(n2, 21);
  });
});

// ---------------------------------------------------------------------------------------------
// The full runs

const DECISIONS = (selection: readonly string[], name: Name = "One", order?: readonly Component[]): Decision[] => {
  const p = positionsOf(order);
  return [
    { kind: "execution", path: [], pin: sha(ROOT[name]), selection: [...selection] },
    { kind: "slot", path: [], ordinal: 0, columns: [p.R], parents: null },
    { kind: "slot", path: [], ordinal: 1, columns: [p.E], parents: null },
    { kind: "slot", path: [], ordinal: 2, columns: [p.M], parents: null },
    { kind: "slot", path: [], ordinal: 3, columns: [p.M, p.A], parents: null },
    { kind: "argument", path: [], ordinal: 1 },
    { kind: "slot", path: [1], ordinal: 0, columns: [p.R], parents: null },
    { kind: "key", path: [1], ordinal: 0, slot: 0, columns: [p.R] },
    { kind: "key", path: [1], ordinal: 1, slot: 0, columns: [p.R] },
    { kind: "key", path: [], ordinal: 2, slot: 0, columns: [p.R] },
    { kind: "key", path: [], ordinal: 7, slot: 1, columns: [p.E] },
    { kind: "key", path: [], ordinal: 13, slot: 2, columns: [p.M] },
    { kind: "key", path: [], ordinal: 18, slot: 2, columns: [p.M] },
    { kind: "key", path: [], ordinal: 19, slot: 2, columns: [p.M] },
    { kind: "correction", path: [], ordinal: 24, slots: [0, 1, 2].map(() => ({ slot: 3, columns: [p.M, p.A] })) },
  ];
};

describe("program bytes §13: One and Two at every snapshot", () => {
  for (const s of SNAPSHOTS) {
    for (const name of ["One", "Two"] as const) {
      test(`${name} at ${s}: outputs, the three ports of 24, the batches in order and the work table`, () => {
        const m = new ProgramWork();
        const graph = graphOf(ROOT[name], [POLICY], m);
        const lab = labOf(s);
        const log: Call[] = [];
        const asked: Decision[] = [];
        const run = ran(go({ graph, lab, log, meter: m, decide: (d) => (asked.push(d), true) }));
        const x = EXPECTED[s][name];
        assert.deepEqual(out(run), [["verdicts", V12.verdicts(x.verdict)], ["support", V12.support(x.support)]]);
        const c = correctionOf(run);
        assert.deepEqual(c.ports.map((p) => [p.label, enc(p.value)]), [
          ["survivors", NINE[s].survivors], ["causes", NINE[s].causes], ["decisions", NINE[s].decisions],
        ]);
        // Fifteen decisions in the walk order, the correction last with S, H and P all changes.
        assert.deepEqual(asked, DECISIONS(["verdicts", "support"], name));
        assert.equal(runDecisions(run), 15);
        assert.deepEqual(runDecision(run, 14), DECISIONS(["verdicts", "support"], name)[14]);
        // Seven reads and one correction, eight steps; every callback once in batch order.
        assert.deepEqual(sitesOf(run), ["1/0", "1/1", "2", "7", "13", "18", "19", "24"]);
        assert.deepEqual(Array.from({ length: 8 }, (_, t) => runStepKind(run, t)), [...Array(7).fill("read"), "correct"]);
        assert.deepEqual(usedQuestions(run, lab), usesOf(s));
        assert.deepEqual(log, allCallsOf(lab));
        const w = WORK[s];
        const d = m.demands;
        assert.deepEqual([m.graphBodies, m.executedInstances, m.executed], [2, 2, 38]);
        assert.deepEqual([m.expressions.checked, m.rules.expressions.checked], [199, 29]);
        assert.deepEqual([m.expressions.executed, d.correct.rules.expressions.executed], [w.ordinary[name], w.rule]);
        assert.equal(c.occurrences, w.rule);
        assert.equal(m.operandRows, w.rows[name]);
        assert.deepEqual([m.steps, m.widths], [8, 13]);
        assert.equal(m.resultNodes, 122);
        assert.deepEqual([d.correct.traversal.visits, d.correct.judgments], [w.visits, w.judgments]);
        assert.deepEqual([d.sequence.uses, d.sequence.entries], [w.uses, w.entries]);
        assert.deepEqual([sharedUseCount(runShared(run)), sharedEntries(runShared(run)), runEntries(run)], [w.uses, w.entries, w.entries]);
        assert.deepEqual([d.sequence.rowChecks, d.sequence.rowCheckEntries], [w.checks, w.across]);
        assert.deepEqual([d.lookups, d.verifications], [w.lookups, w.verifications]);
        assert.deepEqual([d.candidates, d.octets], [w.candidates, w.octets]);
        assert.deepEqual([m.executionDecisions, m.slotDecisions, m.argumentDecisions, m.keyDecisions, m.correctionDecisions], [1, 5, 1, 7, 1]);
        assert.deepEqual(executedOf(run, 0), range(0, 32));
        assert.deepEqual(executedOf(run, 1), range(0, 6));
        assert.equal(runInstances(run), 2);
      });
    }
  }

  test("checking either graph: 199 ordinary and 29 rule occurrences; 24's fields by instruction", () => {
    for (const name of ["One", "Two"] as const) {
      const m = new ProgramWork();
      const plan = checkProgram(unhex(ROOT[name]), m);
      assert.ok(plan.ok);
      // The standalone check of the root: 164 ordinary root occurrences (3.44's 166 less the match at 24) and the rule's 29.
      assert.deepEqual([m.rules.expressions.checked], [29]);
      const f = programInstruction(plan.plan, 24);
      assert.equal(f.operation, "correct");
      assert.deepEqual(f.operands, [{ kind: "instruction", instruction: 22, label: "rows" }, { kind: "instruction", instruction: 23, label: "rows" }]);
      assert.deepEqual(f.parameters, []);
      assert.equal(f.checked, 29);
      assert.deepEqual(f.correct!.slots, { S: 3, H: 3, P: 3 });
      assert.deepEqual(f.correct!.names, { S: "changes", H: "changes", P: "changes" });
      assert.deepEqual(f.correct!.labels, ["survivors", "causes", "decisions"]);
      assert.deepEqual(f.correct!.results.map((t) => t.kind), ["set", "set", "set"]);
      assert.deepEqual(f.expressions.map((e) => e.path), [[6]]);
      // 25 links to survivors by port.
      assert.deepEqual(programInstruction(plan.plan, 25).operands[0], { kind: "instruction", instruction: 24, label: "survivors" });
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Following both decisions at Restore (§13 "At Restore follow both decisions in both directions")

describe("§13: follow each decision to the store rows and back, with every route armed after success", () => {
  test("Restore: n → b and m → n, their incoming rows, signers, misses, the shared header read and the entries behind each", () => {
    let armed = false;
    const lab = labOf("restore");
    const run = ran(go({
      snap: "restore", lab, guard: () => { if (armed) throw new Error("an armed route was called"); },
      decide: () => { if (armed) throw new Error("an armed decision was asked"); return true; },
    }));
    armed = true;
    const c = correctionOf(run);
    const k = c.correction;
    const shared = runShared(run);
    assert.equal(c.step, 7);
    // Decisions in row order: n → b (suppress, ineffective) then m → n (suppress, effective).
    const st = correctionStanding(k);
    assert.deepEqual(hex(standingDecision(st, 0).source) + hex(standingDecision(st, 0).target), n + mb);
    assert.deepEqual([standingDecision(st, 0).disposition, standingDecision(st, 0).effective], ["suppress", false]);
    assert.deepEqual(hex(standingDecision(st, 1).source) + hex(standingDecision(st, 1).target), m + n);
    assert.deepEqual([standingDecision(st, 1).disposition, standingDecision(st, 1).effective], ["suppress", true]);
    // Causes rows m, b, a, n; row 3 (n) links to decision 1; decision 0's source n is row 3, decision 1's source m is row 0.
    assert.deepEqual([0, 1, 2, 3].map((r) => standingTarget(st, r).decisions), [[], [0], [], [1]]);
    assert.deepEqual(standingTarget(st, 3).suppressors, [1]);
    assert.deepEqual([standingDecision(st, 0).sourceRow, standingDecision(st, 1).sourceRow], [3, 0]);
    // Visits b, a, n, m; r = 1 and |S| = 2: incoming demand 2i is M's, 2i + 1 is A's.
    assert.equal(inspectCorrection(k).visits, 4);
    // n → b: incoming demand 0 row 0, entry 10.
    assert.deepEqual(correctionOccurrences(k, 0), [{ position: 0, links: [{ demand: 0, row: 0 }] }]);
    assert.deepEqual(correctionRow(k, 0, 0), { decision: 0, occurrence: 0, position: 0 });
    assert.equal(sharedEntry(shared, 7, "incoming", 0), 10);
    // m → n: incoming demand 5 row 0, entry 20.
    assert.deepEqual(correctionOccurrences(k, 1), [{ position: 0, links: [{ demand: 5, row: 0 }] }]);
    assert.deepEqual(correctionRow(k, 5, 0), { decision: 1, occurrence: 0, position: 0 });
    assert.equal(sharedEntry(shared, 7, "incoming", 5), 20);
    // Every other incoming demand is a completed miss.
    assert.deepEqual(correctionMisses(k), [1, 2, 3, 4, 6, 7]);
    // Reads: 0 body n, 1 proof n, 2 body b (n → b); 3 body m, 4 proof m (m → n); m → n's target header reuses read 0.
    assert.deepEqual(correctionFields(k, 0), [{ name: "sourceHeader", read: 0 }, { name: "sourceSigners", read: 1 }, { name: "targetHeader", read: 2 }]);
    assert.deepEqual(correctionFields(k, 1), [{ name: "sourceHeader", read: 3 }, { name: "sourceSigners", read: 4 }, { name: "targetHeader", read: 0 }]);
    assert.deepEqual(correctionReadUses(k, 0), [{ decision: 0, name: "sourceHeader" }, { decision: 1, name: "targetHeader" }]);
    assert.deepEqual([0, 1, 2, 3, 4].map((i) => [correctionRead(k, i).index, hex(correctionRead(k, i).ref), correctionRead(k, i).first]),
      [["body", n, 0], ["proof", n, 2], ["body", mb, 4], ["body", m, 6], ["proof", m, 8]]);
    // n's signer: read 1, endpoint demand 2 row 0, entry 14; demand 3 at entry 15 is a completed miss.
    assert.deepEqual(correctionReadContributors(k, 1, 0), [{ demand: 2, row: 0 }]);
    assert.deepEqual([sharedEntry(shared, 7, "endpoint", 2), sharedEntry(shared, 7, "endpoint", 3)], [14, 15]);
    // m's signer: read 4, endpoint demand 9 row 0, entry 24; demand 8 at entry 23 is a completed miss.
    assert.deepEqual(correctionReadContributors(k, 4, 0), [{ demand: 9, row: 0 }]);
    assert.deepEqual([sharedEntry(shared, 7, "endpoint", 9), sharedEntry(shared, 7, "endpoint", 8)], [24, 23]);
    // The shared header of n: endpoint demand 0 row 0 at entry 12; its A miss is entry 13. No second pair of demands.
    assert.deepEqual(correctionReadContributors(k, 0, 0), [{ demand: 0, row: 0 }]);
    assert.deepEqual([sharedEntry(shared, 7, "endpoint", 0), sharedEntry(shared, 7, "endpoint", 1)], [12, 13]);
    assert.equal(sharedDemands(shared, 7, "endpoint"), 10);
    assert.deepEqual(correctionReadMisses(k), [1, 3, 5, 6, 8]);
    // Entry 6 (question 8, M body b: the read at 18 asks b then a in Ref order) serves that read and n → b's
    // target header: its second use is endpoint demand 4.
    assert.deepEqual(sharedUses(shared, 6), [{ step: 5, kind: "read", demand: 0 }, { step: 7, kind: "endpoint", demand: 4 }]);
    assert.deepEqual(correctionReadOf(k, 4), { read: 2, component: 0, rows: 1 });
    // Every demand's local slot position, global column and name.
    assert.deepEqual(runDemandSlot(run, 7, "incoming", 5), { slot: 3, position: 1, column: 3, name: "A" });
    assert.deepEqual(runDemandSlot(run, 7, "endpoint", 9), { slot: 3, position: 1, column: 3, name: "A" });
    assert.deepEqual(runDemandSlot(run, 7, "endpoint", 0), { slot: 3, position: 0, column: 2, name: "M" });
    assert.deepEqual(runDemandSlot(run, 5, "read", 1), { slot: 2, position: 0, column: 2, name: "M" });
    assert.deepEqual(runDemandSlot(run, 7, "endpoint", 4), { slot: 3, position: 0, column: 2, name: "M" });
    // Each entry back to its question and checked evidence.
    for (const [entry, k2] of [[10, 13], [20, 17], [14, 11], [24, 24], [12, 10], [13, 19]] as const) {
      const f = sharedEntryFields(shared, entry);
      assert.equal(hex(encodeRequest(f.request)), lab.questions.get(k2)!.q, `entry ${entry}`);
      assert.equal(f.name, lab.questions.get(k2)!.component);
    }
    // The step of the correction is a correction, with slots S, H and P all changes (local slot 3).
    assert.deepEqual(runStepSlots(run, 7), { S: 3, H: 3, P: 3 });
    const step = sharedStep(shared, 7);
    assert.ok(step.kind === "correct");
    assert.deepEqual([step.S, step.H, step.P], [[2, 3], [2, 3], [2, 3]]);
  });

  test("Withdraw: the cause row of b links to decision 0; the verdict projects two support rows only at Start and Restore", () => {
    const run = ran(go({ snap: "withdraw" }));
    const st = correctionStanding(correctionOf(run).correction);
    assert.deepEqual([0, 1, 2].map((r) => standingTarget(st, r).decisions), [[], [], [0]]);
    assert.deepEqual(standingTarget(st, 2).suppressors, [0]);
    assert.equal(standingDecision(st, 0).sourceRow, 1);
    // At Restore, projecting the two witnesses away at 31 gives one verdict with contributors [0,1].
    const restore = ran(go({ snap: "restore" }));
    const r31 = runInstanceInstruction(restore, 0, 31);
    assert.ok(r31.executed);
    assert.deepEqual(r31.operation!.links(), { kind: "project", contributors: [[0, 1]] });
  });

  test("the measurement through the call to the roster and proof: support → acts → 24's survivors; the call's two reads, entries 0 and 1", () => {
    const run = ran(go({ snap: "withdraw" }));
    const call = runCall(run, 0, 1);
    assert.ok(call.executed);
    assert.equal(call.child, 1);
    assert.deepEqual(call.ports.map((p) => p.label), ["verdicts"]);
    const shared = runShared(run);
    // Steps 0 and 1 are the child's reads of R: body then proof of O1, entries 0 and 1.
    assert.deepEqual([runStepInstance(run, 0), runStepInstruction(run, 0), runStepInstance(run, 1), runStepInstruction(run, 1)], [1, 0, 1, 1]);
    assert.deepEqual([sharedEntry(shared, 0, "read", 0), sharedEntry(shared, 1, "read", 0)], [0, 1]);
    const lab = labOf("withdraw");
    assert.equal(hex(encodeRequest(sharedEntryFields(shared, 1).request)), lab.questions.get(1)!.q);
    // 25 matches 24's survivors (a) with over; 27 counts it.
    assert.equal(enc(correctionOf(run).ports[0]!.value), NINE.withdraw.survivors);
    const acts = runInstanceInstruction(run, 0, 25);
    assert.ok(acts.executed);
    assert.equal(setSize(acts.value), 1);
  });

  test("older accessors that need one slot or an unqualified demand refuse a correction explicitly", () => {
    const run = ran(go({ snap: "restore" }));
    assert.throws(() => runSequence(run), TypeError);
    assert.throws(() => runEntry(run, 0), TypeError);
    assert.throws(() => runStepSlot(run, 7), TypeError);
    assert.throws(() => runInstanceInstruction(run, 0, 24), RangeError);
    assert.equal(runStepSlot(run, 5), 2);
    assert.throws(() => runStepSlots(run, 5), TypeError);
    assert.throws(() => runDemandSlot(run, 7, "read", 0), RangeError);
    assert.throws(() => runDemandSlot(run, 7, "nope" as never, 0), TypeError);
    assert.throws(() => runDemandSlot(run, 7, "endpoint", 10), RangeError);
    assert.throws(() => runCorrection(run, 0, 23), RangeError);
    assert.throws(() => runStepKind(run, 8), RangeError);
  });
});

// ---------------------------------------------------------------------------------------------
// Permutations: labels, input orders, table positions, reversed changes and the fixed-slot path

describe("the same judgments under every permutation", () => {
  const ORDERS: readonly (readonly Component[])[] = [["R", "E", "M", "A"], ["A", "M", "E", "R"], ["M", "R", "A", "E"]];
  const SELECTIONS: readonly (readonly string[])[] = [["verdicts"], ["support"], ["verdicts", "support"], ["support", "verdicts"]];
  for (const s of SNAPSHOTS) {
    test(`${s}: both pins, every selection, three table orders, changes in both orders, context and fixed-slot paths`, () => {
      for (const name of ["One", "Two"] as const) {
        const x = EXPECTED[s][name];
        const want: Record<string, string> = { verdicts: V12.verdicts(x.verdict), support: V12.support(x.support) };
        for (const order of ORDERS) {
          for (const reversed of [false, true]) {
            for (const labels of SELECTIONS) {
              const lab = labOf(s);
              const log: Call[] = [];
              // Both argument orders: the second reverses the named arguments.
              const run = ran(go({ name, lab, order, reversed, labels, log, argsReversed: labels.length === 2 && labels[0] === "support" }));
              // Results in declaration order whatever the selection order.
              const expected = ["verdicts", "support"].filter((l) => labels.includes(l)).map((l) => [l, want[l]]);
              assert.deepEqual(out(run), expected, `${name} ${order.join("")} ${reversed} ${labels.join(",")}`);
              assert.deepEqual(correctionOf(run).ports.map((p) => enc(p.value)), [NINE[s].survivors, NINE[s].causes, NINE[s].decisions]);
              // Reversed changes swap M and A in every correction batch: derive the uses from the batch table.
              const swapped = (qs: readonly number[]) => {
                const outq: number[] = [];
                for (let i = 0; i < qs.length; i += 2) outq.push(qs[i + 1]!, qs[i]!);
                return outq;
              };
              const uses = batchesOf(s).flatMap((b) => (reversed && b.step === 7 ? swapped(b.qs) : b.qs));
              assert.deepEqual(usedQuestions(run, lab), uses);
              // The callbacks follow the uses: new entries only, batch by batch.
              const seen = new Set<number>();
              const calls: Call[] = [];
              for (const b of batchesOf(s)) {
                const qs = reversed && b.step === 7 ? swapped(b.qs) : b.qs;
                const fresh = qs.filter((k) => !seen.has(k));
                for (const k of fresh) seen.add(k);
                calls.push(...callsOf(lab, fresh));
              }
              assert.deepEqual(log, calls);
            }
          }
        }
        // The fixed-slot path: no decisions, the same table and assignments.
        const lab = labOf(s);
        const r = runProgramSlots(GRAPHS[name](), argsOf(), ["verdicts", "support"], null, tableOf(lab, []), bindOf());
        assert.deepEqual(out(ran(r)), [["verdicts", want.verdicts], ["support", want.support]]);
      }
    });
  }

  test("Restore with changes reversed: new local positions for both decisions, derived from the batch order", () => {
    const run = ran(go({ snap: "restore", reversed: true }));
    const k = correctionOf(run).correction;
    // b's incoming: demand 0 is A's (16), 1 is M's (13) holding n; at n, demand 4 is A's (17) holding m.
    assert.deepEqual(correctionOccurrences(k, 0), [{ position: 0, links: [{ demand: 1, row: 0 }] }]);
    assert.deepEqual(correctionOccurrences(k, 1), [{ position: 0, links: [{ demand: 4, row: 0 }] }]);
    // n's proof read: demands 2 (A, miss) and 3 (M, row); m's proof read: 8 (A, row) and 9 (M, miss).
    assert.deepEqual(correctionReadContributors(k, 1, 0), [{ demand: 3, row: 0 }]);
    assert.deepEqual(correctionReadContributors(k, 4, 0), [{ demand: 8, row: 0 }]);
    assert.deepEqual(correctionReadMisses(k), [0, 2, 4, 7, 9]);
    // Inverse links: each received row back to its decision, the ineffective n → b included.
    assert.deepEqual(correctionRow(k, 1, 0), { decision: 0, occurrence: 0, position: 0 });
    assert.deepEqual(correctionRow(k, 4, 0), { decision: 1, occurrence: 0, position: 0 });
    assert.deepEqual(correctionMisses(k), [0, 2, 3, 5, 6, 7]);
    // The first-use entries with A before M: entry of M's body b is still 6 (asked at 18), A's body b is new.
    const shared = runShared(run);
    assert.deepEqual(sharedUses(shared, 6), [{ step: 5, kind: "read", demand: 0 }, { step: 7, kind: "endpoint", demand: 5 }]);
  });
});

// ---------------------------------------------------------------------------------------------
// Trace: select an explanation (§13)

describe("§13 Trace: which instructions each selection runs", () => {
  test("signed alone runs 12–22 and leaves the call idle; any one correction output runs 12–24; every decision is still asked", () => {
    for (const labels of [["signed"], ["survivors"], ["causes"], ["decisions"]]) {
      const asked: Decision[] = [];
      const log: Call[] = [];
      const lab = labOf("withdraw");
      const run = ran(go({ graph: TRACE_GRAPH(), lab, labels, log, decide: (d) => (asked.push(d), true) }));
      const signed = labels[0] === "signed";
      assert.deepEqual(executedOf(run, 0), range(12, signed ? 23 : 25), labels[0]);
      assert.equal(runInstances(run), 1);
      // The authorization still covers the idle call and the correction.
      const expected = DECISIONS(labels, "One").map((d) => (d.kind === "execution" ? { ...d, pin: sha(TRACE) } : d));
      assert.deepEqual(asked, expected);
      const value2 = runResults(run)[0]!.value;
      if (signed) {
        assert.equal(enc(value2), V12.signed([mb, ma]));
        // No correction ran: the run keeps its Sequence.
        assert.equal(runSequence(run) !== null, true);
        assert.throws(() => runShared(run), TypeError);
      } else {
        assert.equal(enc(value2), NINE.withdraw[labels[0] as "survivors"]);
      }
    }
  });
  test("omit only A's observation for 17: signed still gives b,a; each correction output refuses incomplete at 24", () => {
    const signed = ran(go({ graph: TRACE_GRAPH(), lab: labOf("withdraw", { skipEvidence: [17] }), labels: ["signed"] }));
    assert.equal(enc(runResults(signed)[0]!.value), V12.signed([mb, ma]));
    for (const labels of [["survivors"], ["causes"], ["decisions"]]) {
      const r = go({ graph: TRACE_GRAPH(), lab: labOf("withdraw", { skipEvidence: [17] }), labels });
      assert.deepEqual(r, { ok: false, reason: "incomplete", site: [["instructions", 24]] });
    }
  });
  test("deny the correction's key flows: even signed alone refuses invalid-binding at 24 before the first request", () => {
    for (const labels of [["signed"], ["decisions"]]) {
      const log: Call[] = [];
      const r = go({ graph: TRACE_GRAPH(), labels, log, decide: (d) => d.kind !== "correction" });
      assert.deepEqual(r, { ok: false, reason: "invalid-binding", site: [["instructions", 24]] });
      assert.deepEqual(log, []);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Withholding (§13 and the brief's evidence item 2)

/** The batches a Withdraw run reaches with question k withheld, and the site it refuses at, derived from 08 §5. */
function withheldAt(k: number): { batches: number[][]; site: (readonly [string, number])[] } {
  const all = batchesOf("withdraw");
  const read = all.findIndex((b) => b.step < 7 && b.qs.includes(k));
  if (read >= 0) {
    const b = all[read]!;
    const site = b.site.split("/").map((x) => ["instructions", Number(x)] as const);
    return { batches: all.slice(0, read + 1).map((x) => [...x.qs]), site };
  }
  // Inside the correction. Without 13 nothing witnesses n → b: no field batch, no visit to n.
  // Without a field of n → b (10, 11, 18, 19, 20) the pair is blocked and n is never reached.
  // Every other withheld archive answer leaves the exploration whole.
  const drop = new Set<string>();
  if (k === 13) drop.add("n → b fields").add("n incoming");
  if ([10, 11, 18, 19, 20].includes(k)) drop.add("n incoming");
  return { batches: all.filter((b) => !drop.has(b.site)).map((b) => [...b.qs]), site: [["instructions", 24]] };
}

describe("withhold each of the 21 Withdraw responses alone", () => {
  for (const name of ["One", "Two"] as const) {
    test(`${name}: the exact first site, the callback prefix, no retry and no partial output`, () => {
      for (let k = 0; k <= 20; k += 1) {
        const lab = labOf("withdraw", { withhold: [k] });
        const log: Call[] = [];
        const m = new ProgramWork();
        const r = go({ name, lab, log, meter: m });
        const x = withheldAt(k);
        assert.deepEqual(r, { ok: false, reason: "incomplete", site: x.site }, `withhold ${k}`);
        const seen = new Set<number>();
        const calls: Call[] = [];
        for (const qs of x.batches) {
          const fresh = qs.filter((q) => !seen.has(q));
          for (const q of fresh) seen.add(q);
          calls.push(...callsOf(lab, fresh));
        }
        assert.deepEqual(log, calls, `callbacks with ${k} withheld`);
        const answers = log.filter((c) => c.kind === "answer").map((c) => c.arg);
        assert.equal(new Set(answers).size, answers.length, "no retry");
        // A refusal carries only its reason and site.
        assert.deepEqual(Object.keys(r).sort(), ["ok", "reason", "site"]);
      }
    });
  }
  test("§13: without 17 the reader judges n → b and visits n, yet cannot establish whether n stands", () => {
    const m = new ProgramWork();
    const r = go({ lab: labOf("withdraw", { withhold: [17] }), meter: m });
    assert.deepEqual(r, { ok: false, reason: "incomplete", site: [["instructions", 24]] });
    assert.deepEqual([m.demands.correct.judgments, m.demands.correct.traversal.visits], [1, 3]);
  });
  test("§13: without 20 both visit a, never visit n and refuse at 24; without 16 both visit n; without 1 both refuse at 1/1", () => {
    for (const name of ["One", "Two"] as const) {
      const m20 = new ProgramWork();
      assert.equal(refusal(go({ name, lab: labOf("withdraw", { withhold: [20] }), meter: m20 })), 'incomplete [["instructions",24]]');
      assert.deepEqual([m20.demands.correct.traversal.visits, m20.demands.correct.judgments], [2, 0]);
      const m16 = new ProgramWork();
      assert.equal(refusal(go({ name, lab: labOf("withdraw", { withhold: [16] }), meter: m16 })), 'incomplete [["instructions",24]]');
      // M still witnesses n → b; neither test needs matching.
      assert.deepEqual([m16.demands.correct.traversal.visits, m16.demands.correct.judgments], [3, 1]);
      assert.equal(refusal(go({ name, lab: labOf("withdraw", { withhold: [1] }) })), 'incomplete [["instructions",1],["instructions",1]]');
      assert.equal(refusal(go({ name, lab: labOf("withdraw", { withhold: [8] }) })), 'incomplete [["instructions",18]]');
    }
  });
  test("handoff §5: omit just A's observation for n: either rule refuses incomplete at instructions[24]", () => {
    for (const name of ["One", "Two"] as const) {
      assert.deepEqual(go({ name, lab: labOf("withdraw", { skipEvidence: [17] }) }), { ok: false, reason: "incomplete", site: [["instructions", 24]] });
    }
  });
});

// ---------------------------------------------------------------------------------------------
// What a reader can explain from the runs alone (docs/alg2/3-46-handoff.md, opening questions)

describe("explaining the three questions of the brief", () => {
  test("why One and Two disagree at Withdraw: the same correction and count, only the threshold at 28 differs", () => {
    const one = ran(go({ name: "One", snap: "withdraw" }));
    const two = ran(go({ name: "Two", snap: "withdraw" }));
    // Identical decisions and survivors at 24, identical counts at 27.
    assert.deepEqual(correctionOf(one).ports.map((p) => enc(p.value)), correctionOf(two).ports.map((p) => enc(p.value)));
    const at = (run: ProgramRun, k: number) => {
      const f = runInstanceInstruction(run, 0, k);
      assert.ok(f.executed);
      return enc(f.value);
    };
    assert.equal(at(one, 27), at(two, 27));
    assert.equal(at(one, 27), V12.counts(1));
    // 28 keeps the count of 1 in One (threshold 1) and drops it in Two (threshold 2).
    const kept = (run: ProgramRun) => {
      const f = runInstanceInstruction(run, 0, 28);
      assert.ok(f.executed);
      return setSize(f.value);
    };
    assert.deepEqual([kept(one), kept(two)], [1, 0]);
  });
  test("why Start and Restore agree with different causes: equal outputs, two decisions only at Restore", () => {
    const start = ran(go({ snap: "start" }));
    const restore = ran(go({ snap: "restore" }));
    assert.deepEqual(out(start), out(restore));
    assert.equal(enc(correctionOf(start).ports[0]!.value), enc(correctionOf(restore).ports[0]!.value));
    assert.notEqual(enc(correctionOf(start).ports[2]!.value), enc(correctionOf(restore).ports[2]!.value));
    assert.equal(enc(correctionOf(restore).ports[2]!.value), NINE.restore.decisions);
  });
  test("which missing archive answer stops the judgment: each of 15–20 refuses at 24; the reader finds out there", () => {
    for (const k of [15, 16, 17, 18, 19, 20]) {
      assert.deepEqual(go({ snap: "withdraw", lab: labOf("withdraw", { withhold: [k] }) }), { ok: false, reason: "incomplete", site: [["instructions", 24]] }, `${k}`);
    }
  });
});
