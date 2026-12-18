// Slice 4.1 (docs/alg2/4-1-observed-outputs.md), evidence 2: One and Two of program bytes §13
// with verdicts selected and support designated at Start, Withdraw and Restore, and Trace's
// explanation outputs. Every expected value and site below comes from the hand tables of
// ./handoff-fixture.ts, ./threshold-fixture.ts and ./shared-fixture.ts (§12's values, discovery
// §10's nine results, §13's sites) before any witness call; the witness is never consulted for an
// expected value.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { encodeValue, type Value } from "../src/value.ts";
import { ProgramWork, runCandidate, runCorrection, runProgramObserved, type Decision, type ObservedResult, type ProgramGraph } from "../src/program.ts";
import {
  compareObservations, observationField, observationFields, observationRefusal, ObservationWork, type Observation,
} from "../src/observation.ts";
import { standingDecision } from "../src/standing.ts";
import { correctionStanding } from "../src/correct.ts";
import { POLICY } from "./calls-fixture.ts";
import { graphOf, lazyValue, value } from "./restrictions-helpers.ts";
import { decisionsHex, survivorsHex, causesHex } from "./shared-fixture.ts";
import { BUDGET, G, REPORT, V12 } from "./threshold-fixture.ts";
import { ar, bindOf, file, hex, labOf, m, ma, mb, n, sha, SNAPSHOTS, tableOf, tx, unhex, type Call, type Lab, type Snapshot } from "./handoff-fixture.ts";

const ONE = hex(file("one.cbor"));
const TWO = hex(file("two.cbor"));
type Name = "One" | "Two";
const GRAPHS: Record<Name, () => ProgramGraph> = {
  One: lazyValue(() => graphOf(ONE, [POLICY])),
  Two: lazyValue(() => graphOf(TWO, [POLICY])),
};
// Trace: One with four more outputs (§13 "Select an explanation"), as in ./handoff.test.ts.
const TRACE_T = {
  survivors: ar("0d", ar("0e", ar(ar(tx("ref"), "06")))),
  causes: ar("0d", ar("0e", ar(ar(tx("disputes"), ar("0d", "06")), ar(tx("suppressors"), ar("0d", "06")), ar(tx("target"), "06")))),
  decisions: ar("0d", ar("0e", ar(ar(tx("disposition"), "02"), ar(tx("effective"), "00"), ar(tx("source"), "06"), ar(tx("target"), "06")))),
};
const TRACE = (() => {
  const h = ONE;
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
const argsOf = (): [string, Value][] => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]];
const enc = (v: Value) => hex(encodeValue(v).bytes);

// §13's table with §12's values: support and verdict by program and snapshot.
const EXPECTED: Record<Snapshot, Record<Name, { support: string[]; verdict: boolean }>> = {
  start: { One: { support: [mb, ma], verdict: true }, Two: { support: [mb, ma], verdict: true } },
  withdraw: { One: { support: [ma], verdict: true }, Two: { support: [], verdict: false } },
  restore: { One: { support: [mb, ma], verdict: true }, Two: { support: [mb, ma], verdict: true } },
};
// Discovery §10's nine results.
const NINE: Record<Snapshot, { survivors: string; causes: string; decisions: string }> = {
  start: { survivors: survivorsHex([mb, ma]), causes: causesHex([[mb, [], []], [ma, [], []]]), decisions: decisionsHex([]) },
  withdraw: { survivors: survivorsHex([ma]), causes: causesHex([[ma, [], []], [n, [], []], [mb, [n], []]]), decisions: decisionsHex([[n, mb, "suppress", true]]) },
  restore: {
    survivors: survivorsHex([mb, ma]),
    causes: causesHex([[m, [], []], [mb, [], []], [ma, [], []], [n, [m], []]]),
    decisions: decisionsHex([[n, mb, "suppress", false], [m, n, "suppress", true]]),
  },
};

interface Go {
  graph?: ProgramGraph;
  name?: Name;
  snap?: Snapshot;
  lab?: Lab;
  labels?: readonly string[];
  candidates?: readonly string[];
  level?: "answer" | "candidates";
  log?: Call[];
  decide?: (d: Decision) => boolean | undefined;
  meter?: ProgramWork;
}
const go = (o: Go = {}): ObservedResult => runProgramObserved(
  o.graph ?? GRAPHS[o.name ?? "One"](), argsOf(), o.labels ?? ["verdicts"], o.level ?? "candidates", null,
  tableOf(o.lab ?? labOf(o.snap ?? "withdraw"), o.log ?? []), bindOf(), [], o.decide ?? (() => true), o.candidates ?? ["support"], o.meter);
const ok = (r: ObservedResult) => {
  assert.ok(r.ok, `observed run succeeds: ${r.ok ? "" : `${r.reason} ${JSON.stringify(r.site)}`}`);
  return r;
};
const fields = (obs: Observation, rec: "answer" | "candidates") =>
  Array.from({ length: observationFields(obs, rec) }, (_, i) => [observationField(obs, rec, i).label, enc(observationField(obs, rec, i).value)]);
const site = (r: ObservedResult) => (r.ok ? "ok" : `${r.reason} ${JSON.stringify(r.site)}`);

describe("program bytes §13 by hand", () => {
  test("One, Two and Trace: the published pins", () => {
    assert.deepEqual([unhex(ONE).length, sha(ONE)], [4_311, "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa"]);
    assert.deepEqual([unhex(TWO).length, sha(TWO)], [4_311, "61af292106c2bd28f6a5911703acb7680fa35efbb6b389e7286beb4d2e42a5c8"]);
    assert.deepEqual([unhex(TRACE).length, sha(TRACE)], [4_528, "06360b43f95315fd384c236d769bd7464c292c589204df04a1a120743826000a"]);
  });
});

describe("One and Two: verdicts selected, support designated, at all three snapshots", () => {
  const observed = lazyValue(() => {
    const out = {} as Record<Name, Record<Snapshot, Observation>>;
    for (const name of ["One", "Two"] as const) {
      out[name] = {} as Record<Snapshot, Observation>;
      for (const s of SNAPSHOTS) {
        const seen: Decision[] = [];
        const r = ok(go({ name, snap: s, decide: (d) => (seen.push(d), true) }));
        assert.deepEqual(seen[0], { kind: "execution", path: [], pin: sha(name === "One" ? ONE : TWO), selection: ["verdicts"], level: "candidates", candidates: ["support"] });
        assert.equal(seen.length, 15);
        const e = EXPECTED[s][name];
        assert.deepEqual(fields(r.observation, "answer"), [["verdicts", V12.verdicts(e.verdict)]], `${name} ${s}`);
        assert.deepEqual(fields(r.observation, "candidates"), [["support", V12.support(e.support)]], `${name} ${s}`);
        assert.deepEqual(runCandidate(r.run, 0).operand.kind, "instruction");
        out[name][s] = r.observation;
      }
    }
    return out;
  });
  test("One from Start to Withdraw: equal at Answer, different at Candidates", () => {
    const o = observed().One;
    assert.deepEqual([compareObservations(o.start, o.withdraw, "answer"), compareObservations(o.start, o.withdraw, "candidates")], ["equal", "different"]);
  });
  test("Two from Start to Withdraw: different at both", () => {
    const o = observed().Two;
    assert.deepEqual([compareObservations(o.start, o.withdraw, "answer"), compareObservations(o.start, o.withdraw, "candidates")], ["different", "different"]);
  });
  test("Start and Restore agree at both levels for each root, though the graph behind them changed", () => {
    for (const name of ["One", "Two"] as const) {
      const o = observed()[name];
      assert.deepEqual([compareObservations(o.start, o.restore, "answer"), compareObservations(o.start, o.restore, "candidates")], ["equal", "equal"], name);
    }
    // One and Two agree at Start and Restore; at Withdraw they differ at Answer.
    assert.equal(compareObservations(observed().One.start, observed().Two.start, "candidates"), "equal");
    assert.equal(compareObservations(observed().One.withdraw, observed().Two.withdraw, "answer"), "different");
  });
});

describe("Trace: an explanation as candidates", () => {
  test("select survivors, designate signed, causes and decisions; the two decisions at Restore", () => {
    for (const s of SNAPSHOTS) {
      const meter = new ProgramWork();
      const r = ok(go({ graph: TRACE_GRAPH(), snap: s, labels: ["survivors"], candidates: ["decisions", "signed", "causes"], meter }));
      assert.deepEqual(fields(r.observation, "answer"), [["survivors", NINE[s].survivors]]);
      // Root declaration order: signed, causes, decisions.
      assert.deepEqual(fields(r.observation, "candidates"), [["signed", V12.signed([mb, ma])], ["causes", NINE[s].causes], ["decisions", NINE[s].decisions]], s);
      // Exactly 12–24 run, the policy call stays idle: 13 instructions.
      assert.equal(meter.executed, 13);
      // The local link of each designated port back to the executed correction.
      const corr = runCorrection(r.run, 0, 24);
      assert.ok(corr.executed);
      assert.deepEqual([1, 2].map((i) => runCandidate(r.run, i).operand), [
        { kind: "instruction", instruction: 24, label: "causes" }, { kind: "instruction", instruction: 24, label: "decisions" },
      ]);
      assert.equal(runCandidate(r.run, 2).value, corr.ports[2]!.value);
      if (s === "restore") {
        const st = correctionStanding(corr.correction);
        assert.deepEqual([0, 1].map((i) => [hex(standingDecision(st, i).source), hex(standingDecision(st, i).target), standingDecision(st, i).effective]),
          [[n, mb, false], [m, n, true]]);
      }
    }
  });
  test("signed alone: designating decisions is invalid-binding at the root before access", () => {
    const log: Call[] = [];
    const seen: Decision[] = [];
    const r = go({ graph: TRACE_GRAPH(), labels: ["signed"], candidates: ["decisions"], log, decide: (d) => (seen.push(d), true) });
    assert.equal(site(r), "invalid-binding []");
    assert.deepEqual([log, seen.length], [[], 1]);
    // survivors selected: all three ports of the demanded correction qualify, as does signed.
    for (const c of ["causes", "decisions", "signed"]) assert.ok(go({ graph: TRACE_GRAPH(), labels: ["survivors"], candidates: [c] }).ok, c);
  });

  test("refusals: incomplete at 24 agree; 18 without 8, a denial at 24 and nested sites differ", () => {
    const at24 = [["survivors"], ["causes"], ["decisions"]].map((labels) =>
      go({ graph: TRACE_GRAPH(), lab: labOf("withdraw", { skipEvidence: [17] }), labels, candidates: labels[0] === "survivors" ? ["signed", "decisions"] : [] }));
    for (const r of at24) assert.equal(site(r), "incomplete [[\"instructions\",24]]");
    // One and Two refuse alike without A's observation for 17.
    const one24 = go({ name: "One", lab: labOf("withdraw", { skipEvidence: [17] }) });
    const two24 = go({ name: "Two", lab: labOf("withdraw", { skipEvidence: [17] }), level: "answer", candidates: [] });
    for (const r of [one24, two24]) assert.equal(site(r), "incomplete [[\"instructions\",24]]");
    const all24 = [...at24, one24, two24].map((r) => r.observation);
    for (const a of all24) for (const b of all24) for (const level of ["answer", "candidates"] as const) assert.equal(compareObservations(a, b, level), "equal");
    // Without 8: incomplete at 18.
    const at18 = go({ name: "One", lab: labOf("withdraw", { withhold: [8] }) });
    assert.equal(site(at18), "incomplete [[\"instructions\",18]]");
    // A denial of the correction's key flows: invalid-binding at 24.
    const denied = go({ graph: TRACE_GRAPH(), labels: ["survivors"], candidates: [], decide: (d) => d.kind !== "correction" });
    // With the undemanded support designated the root fault comes first, before any slot or key decision.
    assert.equal(site(go({ graph: TRACE_GRAPH(), labels: ["survivors"], candidates: ["support"], decide: (d) => d.kind !== "correction" })), "invalid-binding []");
    assert.equal(site(denied), "invalid-binding [[\"instructions\",24]]");
    // Nested: the policy call at 1 refuses at its read 1 (withheld response 1, or a denied key), or at the call itself.
    const nestedIncomplete = go({ name: "One", lab: labOf("withdraw", { withhold: [1] }) });
    assert.equal(site(nestedIncomplete), "incomplete [[\"instructions\",1],[\"instructions\",1]]");
    const nestedDenied = go({ name: "One", decide: (d) => !(d.kind === "key" && d.path.length === 1 && d.path[0] === 1 && d.ordinal === 1) });
    assert.equal(site(nestedDenied), "invalid-binding [[\"instructions\",1],[\"instructions\",1]]");
    const callDenied = go({ name: "One", decide: (d) => !(d.kind === "argument" && d.path.length === 0 && d.ordinal === 1) });
    assert.equal(site(callDenied), "invalid-binding [[\"instructions\",1]]");
    const meter = new ObservationWork();
    const pairs: [ObservedResult, ObservedResult, string][] = [
      [one24, at18, "different"], [one24, denied, "different"], [nestedIncomplete, nestedDenied, "different"],
      [nestedDenied, callDenied, "different"], [callDenied, nestedDenied, "different"], [nestedIncomplete, one24, "different"],
    ];
    for (const level of ["answer", "candidates"] as const) {
      for (const [a, b, want] of pairs) assert.equal(compareObservations(a.observation, b.observation, level, meter), want, `${site(a)} / ${site(b)}`);
    }
    // Refusals never equal a success, even one that selects the same outputs.
    const success = ok(go({ name: "One" }));
    for (const r of [one24, at18, denied]) assert.equal(compareObservations(r.observation, success.observation, "candidates"), "different");
    assert.deepEqual(observationRefusal(nestedDenied.observation), { reason: "invalid-binding", site: [["instructions", 1], ["instructions", 1]] });
  });
});
