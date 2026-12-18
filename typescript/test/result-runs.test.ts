// Slice 4.2 (docs/alg2/4-2-result-bytes.md), evidence 2: result bytes §6 and handoff §3. Which
// contributors travel? Connect at 05 and Loose at 01 in both tool orders, Connect at 03, One and
// Two at Start, Withdraw and Restore, and Trace's explanation. Every expected item is assembled by
// the hand encoder of ./result-fixture.ts from the hand values of ./loose-fixture.ts,
// ./threshold-fixture.ts and ./shared-fixture.ts and checked against the published octets and
// digests (and the two committed files) before any witness call. The runs read signed evidence;
// every route and decision is armed to throw before anything is encoded, decoded or inspected.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { inspectValue, type Value } from "../src/value.ts";
import { runProgramObserved, type Decision, type ObservedResult, type ProgramGraph } from "../src/program.ts";
import { compareObservations, observationField, observationLabels, projectObservation, type Observation } from "../src/observation.ts";
import {
  decodeResult, encodeObservation, projectResult, resultBytes, resultDigest, resultField, resultFields, resultForm, resultLabels, resultLength,
  type PortableResult,
} from "../src/result.ts";
import { POLICY } from "./calls-fixture.ts";
import { graphOf, lazyValue, value } from "./restrictions-helpers.ts";
import { causesHex, decisionsHex, survivorsHex } from "./shared-fixture.ts";
import { BUDGET, G, REPORT, V12 } from "./threshold-fixture.ts";
import {
  bindOf as handoffBind, file, labOf as handoffLab, m, ma, mb, n, SNAPSHOTS, tableOf as handoffTable, type Snapshot,
} from "./handoff-fixture.ts";
import { at, CASE, I, keyOfUse, labOf as connectLab, REFS, type Call as ConnectCall } from "./connect-fixture.ts";
import {
  answer, CONNECT_01, CONNECT_05, CONNECT_GRAPH, contributors, go as toolGo, labFor, LOOSE_01, LOOSE_GRAPH, looseUses, ok as toolOk,
} from "./loose-fixture.ts";
import { usesOf as connectUses } from "./connect-fixture.ts";
import { answerItem, ar, candidatesItem, clean, field, hex, measure, refusalItem, sha, tx, unhex } from "./result-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Helpers

const itemOf = (r: PortableResult) => hex(resultBytes(r));
/** Encode, check against the hand item, decode with and without the digest and check again. */
function sent(o: Observation, h: string): PortableResult {
  const r = encodeObservation(o);
  assert.deepEqual([itemOf(r), resultLength(r), hex(resultDigest(r))], [clean(h), unhex(h).length, sha(h)]);
  for (const expected of [undefined, unhex(sha(h))]) {
    const d = decodeResult(unhex(h), expected);
    assert.ok(d.ok);
    assert.equal(itemOf(d.result), clean(h));
  }
  return r;
}
const received = (h: string): PortableResult => {
  const d = decodeResult(unhex(h), unhex(sha(h)));
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.result;
};
/** The bytes a recipient compares at a level, projecting first; null when the level is unavailable. */
const atLevel = (r: PortableResult, level: "answer" | "candidates") =>
  level === "answer" ? itemOf(projectResult(r)) : resultForm(r) === "candidates" || resultForm(r) === "refusal" ? itemOf(r) : null;
/** 4.1 equality on the runs agrees with byte equality at every common available level. */
function agree(observations: readonly Observation[]) {
  const results = observations.map((o) => encodeObservation(o));
  for (let i = 0; i < observations.length; i += 1) {
    for (let j = 0; j < observations.length; j += 1) {
      for (const level of ["answer", "candidates"] as const) {
        const local = compareObservations(observations[i]!, observations[j]!, level);
        const a = atLevel(results[i]!, level);
        const b = atLevel(results[j]!, level);
        if (a === null || b === null) assert.equal(local, "unavailable");
        else assert.equal(local, a === b ? "equal" : "different", `${i} ${j} ${level}`);
      }
    }
  }
}
/** Routes and decisions that throw once armed. */
function arming() {
  let armed = false;
  return { guard: () => { if (armed) throw new Error("an armed route or decision was called"); }, arm: () => { armed = true; } };
}

// ---------------------------------------------------------------------------------------------
// §6 Connect at 05 and Loose at 01

const ANSWER_FIELD = (rows: Parameters<typeof answer>[0]) => field("answer", answer(rows));
const CONTRIB_FIELD = (rows: Parameters<typeof contributors>[0]) => field("contributors", contributors(rows));
const TOOLS = {
  answer: answerItem([ANSWER_FIELD(CONNECT_05)]),
  connect: candidatesItem([ANSWER_FIELD(CONNECT_05)], [CONTRIB_FIELD(CONNECT_05)]),
  loose: candidatesItem([ANSWER_FIELD(LOOSE_01)], [CONTRIB_FIELD(LOOSE_01)]),
  none: candidatesItem([ANSWER_FIELD(CONNECT_05)], []),
  at37: refusalItem("incomplete", [["instructions", 37]]),
  answer03: answerItem([ANSWER_FIELD([])]),
  with03: candidatesItem([ANSWER_FIELD([])], [CONTRIB_FIELD([])]),
  without03: candidatesItem([ANSWER_FIELD([])], []),
};
const NAME_OF = new Map(Object.entries(REFS).map(([k, v]) => [clean(v), k]));

describe("result bytes §6 by hand: which contributors travel?", () => {
  test("the published octets and digests", () => {
    assert.equal(answerItem([ANSWER_FIELD(LOOSE_01)]), TOOLS.answer, "either Answer");
    assert.deepEqual(measure(TOOLS.answer), [131, "bd891b6d247bd1e531a12883fa7fb683bc27b4dfae2fdebee2d7aa31c1510ee9"]);
    assert.deepEqual(measure(TOOLS.connect), [512, "abf698199da827adfd83b5a4839d2c8e050a0d60bccd606f4323ecaef463b211"]);
    assert.deepEqual(measure(TOOLS.loose), [512, "45bb166e600d672457a3981383c10b80a01d9114960590389e0378263828e043"]);
    assert.equal(candidatesItem([ANSWER_FIELD(LOOSE_01)], []), TOOLS.none);
    assert.deepEqual(measure(TOOLS.none), [140, "1efb334d82b87e2c9a26d505c38d2ef947e5877d1406f8387fc5c75d2c4f4c2f"]);
    assert.deepEqual(measure(TOOLS.at37), [66, "b40ed8e539204ba5f81b2f6bd4be7b72731ec3ea2ef6c73c4ff99a4e3e69de10"]);
    assert.deepEqual(measure(TOOLS.answer03), [120, "7543d5ea0516562e24d280dcc8722a7ff0b4bb5c50b8a3fb6113b8c09e8f6c3e"]);
    assert.deepEqual(measure(TOOLS.with03), [230, "4d774ec651c9bc3a6f50e7ffdd613926be7a00716ca83494adca59b28e7d6e8b"]);
    assert.deepEqual(measure(TOOLS.without03), [129, "77775b0df9500e89873702c62f2678d012aaddf4f232c5926e4887ef706742c2"]);
  });
});

describe("result bytes §6: Connect at 05 and Loose at 01, both tool orders", () => {
  const RUNS = {
    connect: { graph: CONNECT_GRAPH, c: CASE["05"], uses: () => connectUses(CASE["05"]), item: TOOLS.connect },
    loose: { graph: LOOSE_GRAPH, c: CASE["01"], uses: () => looseUses(CASE["01"]), item: TOOLS.loose },
  } as const;
  const run = (who: keyof typeof RUNS, o: { reversed?: boolean; level?: "answer" | "candidates"; candidates?: string[]; withhold?: string } = {}) => {
    const x = RUNS[who];
    const { guard, arm } = arming();
    const lab = labFor(x.c, x.uses(), o.withhold === undefined ? new Set() : new Set([o.withhold]));
    const r = toolGo({
      graph: x.graph(), lab, guard, decide: () => { guard(); return true; }, reversed: o.reversed ?? false, level: o.level ?? "candidates",
      candidates: o.candidates ?? ["contributors"],
    });
    arm();
    return r;
  };

  test("Answer 131 for both; Candidates 512 each; 140 with no designation; contributor rows as received", () => {
    const all: Observation[] = [];
    for (const reversed of [false, true]) {
      for (const who of ["connect", "loose"] as const) {
        const a = sent(toolOk(run(who, { reversed, level: "answer" })).observation, TOOLS.answer);
        const c = sent(toolOk(run(who, { reversed })).observation, RUNS[who].item);
        const none = sent(toolOk(run(who, { reversed, candidates: [] })).observation, TOOLS.none);
        assert.equal(itemOf(projectResult(c)), itemOf(a));
        assert.equal(itemOf(projectResult(none)), TOOLS.answer);
        all.push(toolOk(run(who, { reversed })).observation, toolOk(run(who, { reversed, level: "answer" })).observation);
      }
    }
    agree(all);
    // After receipt: the exact (mapping, source) of each contributor row, in received order.
    const rowsOf = (h: string) => {
      const r = received(h);
      assert.deepEqual([resultLabels(r, "answer"), resultLabels(r, "candidates")], [["answer"], ["contributors"]]);
      const { type, value: v } = inspectValue(resultField(r, "candidates", 0).value);
      assert.equal(type.kind, "set");
      return (v as readonly (readonly [string, { kind: string; address?: Uint8Array; value?: string }])[][]).map((row) => {
        const get = (name: string) => row.find(([k]) => k === name)![1];
        return `${NAME_OF.get(hex(get("mapping").address!))},${NAME_OF.get(hex(get("source").address!))},${get("value").value}`;
      });
    };
    assert.deepEqual(rowsOf(TOOLS.connect), ["m,e,ship", "p,e,ship", "n,s,block"]);
    assert.deepEqual(rowsOf(TOOLS.loose), ["m,b,ship", "m,e,ship", "n,s,block"], "two sources for ship under m");
    // The outputs pair is byte-identical in both Candidates items; the candidate pairs differ.
    const answers = [TOOLS.connect, TOOLS.loose].map((h) => itemOf(projectResult(received(h))));
    assert.deepEqual(answers, [TOOLS.answer, TOOLS.answer]);
  });

  test("withhold either I(b) from Loose: the 66-octet refusal at instructions[37] at every level and order", () => {
    const c = CASE["01"];
    const refusals: Observation[] = [];
    for (const comp of ["E", "S"] as const) {
      const withhold = keyOfUse(c, { site: 37, ask: at(comp, I("b")) });
      for (const reversed of [false, true]) {
        for (const [level, candidates] of [["answer", []], ["candidates", ["contributors"]], ["candidates", []]] as const) {
          const r = run("loose", { reversed, level, candidates: [...candidates], withhold });
          assert.ok(!r.ok);
          const p = sent(r.observation, TOOLS.at37);
          assert.equal(projectResult(p), p);
          refusals.push(r.observation);
        }
      }
    }
    agree(refusals);
    // Never read the refusal as zero contributors.
    assert.notEqual(TOOLS.at37, TOOLS.with03);
  });

  test("Connect at 03: zero contributions travel as a designated empty field; no designation leaves the record empty", () => {
    const { guard, arm } = arming();
    const log: ConnectCall[] = [];
    const go3 = (o: { level?: "answer" | "candidates"; candidates?: string[] }) =>
      toolOk(toolGo({ graph: CONNECT_GRAPH(), lab: connectLab(CASE["03"]), guard, log, decide: () => { guard(); return true; }, ...o })).observation;
    const obs = [go3({ level: "answer" }), go3({}), go3({ candidates: [] })];
    arm();
    const [a, w, wo] = [sent(obs[0]!, TOOLS.answer03), sent(obs[1]!, TOOLS.with03), sent(obs[2]!, TOOLS.without03)];
    assert.deepEqual([itemOf(projectResult(w)), itemOf(projectResult(wo))], [itemOf(a), itemOf(a)]);
    assert.deepEqual([resultFields(w, "candidates"), resultFields(wo, "candidates")], [1, 0]);
    agree(obs);
  });
});

// ---------------------------------------------------------------------------------------------
// §6 and handoff §3: One, Two and Trace

const ONE = hex(file("one.cbor"));
const TWO = hex(file("two.cbor"));
type Name = "One" | "Two";
const GRAPHS: Record<Name, () => ProgramGraph> = {
  One: lazyValue(() => graphOf(ONE, [POLICY])),
  Two: lazyValue(() => graphOf(TWO, [POLICY])),
};
// Trace: One with four more outputs (program bytes §13 "Select an explanation"), as in ./observed-handoff.test.ts.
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

interface HGo {
  graph?: ProgramGraph;
  name?: Name;
  snap?: Snapshot;
  skip?: readonly number[];
  labels?: readonly string[];
  candidates?: readonly string[];
  level?: "answer" | "candidates";
  guard?: () => void;
}
const hgo = (o: HGo = {}): ObservedResult => {
  const guard = o.guard ?? (() => {});
  const lab = handoffLab(o.snap ?? "withdraw", o.skip === undefined ? {} : { skipEvidence: o.skip });
  return runProgramObserved(o.graph ?? GRAPHS[o.name ?? "One"](), argsOf(), o.labels ?? ["verdicts"], o.level ?? "candidates", null,
    handoffTable(lab, [], { guard }), handoffBind(), [], (_: Decision) => { guard(); return true; }, o.candidates ?? ["support"]);
};
const hok = (r: ObservedResult) => {
  assert.ok(r.ok, `observed run succeeds: ${r.ok ? "" : `${r.reason} ${JSON.stringify(r.site)}`}`);
  return r.observation;
};

// Handoff §3's items by hand from §12's values (threshold fixture).
const VERDICTS = (present: boolean) => field("verdicts", V12.verdicts(present));
const SUPPORT = (refs: string[]) => field("support", V12.support(refs));
const HANDOFF = {
  answerX: answerItem([VERDICTS(true)]),
  emptyVerdicts: answerItem([VERDICTS(false)]),
  ba: candidatesItem([VERDICTS(true)], [SUPPORT([mb, ma])]),
  a: candidatesItem([VERDICTS(true)], [SUPPORT([ma])]),
  empty: candidatesItem([VERDICTS(false)], [SUPPORT([])]),
  at24: refusalItem("incomplete", [["instructions", 24]]),
};
const EXPECTED: Record<Snapshot, Record<Name, { candidates: string; answer: string }>> = {
  start: { One: { candidates: HANDOFF.ba, answer: HANDOFF.answerX }, Two: { candidates: HANDOFF.ba, answer: HANDOFF.answerX } },
  withdraw: { One: { candidates: HANDOFF.a, answer: HANDOFF.answerX }, Two: { candidates: HANDOFF.empty, answer: HANDOFF.emptyVerdicts } },
  restore: { One: { candidates: HANDOFF.ba, answer: HANDOFF.answerX }, Two: { candidates: HANDOFF.ba, answer: HANDOFF.answerX } },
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
const TRACE_ITEMS = Object.fromEntries(SNAPSHOTS.map((s) => [s, {
  answer: answerItem([field("survivors", NINE[s].survivors)]),
  candidates: candidatesItem([field("survivors", NINE[s].survivors)],
    [field("signed", V12.signed([mb, ma])), field("causes", NINE[s].causes), field("decisions", NINE[s].decisions)]),
}])) as Record<Snapshot, { answer: string; candidates: string }>;

describe("handoff §3 and result bytes §6 by hand", () => {
  test("the eight chapter 12 items of handoff §3, two committed files and Trace's five items", () => {
    assert.deepEqual(measure(HANDOFF.answerX), [248, "cbfc9fc92e67435f90911152e6fcb60461e849d7bc55b18aca59efcd5234de19"]);
    assert.deepEqual(measure(HANDOFF.emptyVerdicts), [141, "cc72f6f5791bdfa7d8727e0199a973a3b012fc335041ab306cb394949c79f9af"]);
    assert.deepEqual(measure(HANDOFF.ba), [647, "2e5459b585e270c8dcfe1b135c28e59dd019c26571c96ac37f6f74660056bec3"]);
    assert.deepEqual(measure(HANDOFF.a), [506, "87e298d27c35abee9d30d74a4ddca229a5b75f19eedfbbaaac8459fc3cbaeffa"]);
    assert.deepEqual(measure(HANDOFF.empty), [258, "b3c9a9d2522b2101d0d3226ab7b1f6e3f6930d48c68eb9d16cf997e0282d10a4"]);
    assert.deepEqual(measure(HANDOFF.at24), [66, "2f65145175d0e8b13501f3d846de07ddbb86d96b55d8da0c9b1749f0e05cb3a9"]);
    assert.equal(hex(file("start.cbor")), HANDOFF.ba);
    assert.equal(hex(file("two-withdraw.cbor")), HANDOFF.empty);
    assert.equal(TRACE_ITEMS.start.answer, TRACE_ITEMS.restore.answer);
    assert.deepEqual(measure(TRACE_ITEMS.start.answer), [135, "74a452df28b38d657d88645179389cd9acd7d23fb667cbe6a30a6a9f83274363"]);
    assert.deepEqual(measure(TRACE_ITEMS.withdraw.answer), [100, "47f8e8cae8cd92e2c4b69b55d0416b49715919b8fb2279b4d714cd92f6d08a58"]);
    assert.deepEqual(measure(TRACE_ITEMS.start.candidates), [421, "8fd3b83439cef3ece700f87ac91a4e97601c509315a8b3b2ab5ecd0e560a891d"]);
    assert.deepEqual(measure(TRACE_ITEMS.withdraw.candidates), [536, "b098b523bf17b3dc15f98e94fcbf0665c66e116c6d01c75d7736a6ba9d1ef37b"]);
    assert.deepEqual(measure(TRACE_ITEMS.restore.candidates), [687, "b56bccdfa085be8e35c712c969f6f1701713b071a2cc260b488a513698605289"]);
    // The two support reports are comparisons, not results.
    for (const f of ["loss.cbor", "stop.cbor"]) assert.deepEqual(decodeResult(file(f)), { ok: false, reason: "invalid-encoding" });
  });
});

describe("handoff §3: One and Two at all three snapshots", () => {
  test("Candidates and Answer at each snapshot; Start and Restore send the same bytes; projection; the committed files", () => {
    const { guard, arm } = arming();
    const obs: Record<string, Observation> = {};
    for (const name of ["One", "Two"] as const) {
      for (const s of SNAPSHOTS) {
        obs[`${name} ${s} c`] = hok(hgo({ name, snap: s, guard }));
        obs[`${name} ${s} a`] = hok(hgo({ name, snap: s, guard, level: "answer", candidates: [] }));
      }
    }
    arm();
    for (const name of ["One", "Two"] as const) {
      for (const s of SNAPSHOTS) {
        const e = EXPECTED[s][name];
        const c = sent(obs[`${name} ${s} c`]!, e.candidates);
        sent(obs[`${name} ${s} a`]!, e.answer);
        assert.equal(itemOf(projectResult(c)), e.answer);
        assert.equal(itemOf(encodeObservation(projectObservation(obs[`${name} ${s} c`]!))), e.answer, "the local projection encodes alike");
      }
    }
    assert.equal(itemOf(encodeObservation(obs["One start c"]!)), hex(file("start.cbor")));
    assert.equal(itemOf(encodeObservation(obs["Two start c"]!)), hex(file("start.cbor")));
    assert.equal(itemOf(encodeObservation(obs["Two withdraw c"]!)), hex(file("two-withdraw.cbor")));
    // Received from the files.
    for (const f of ["start.cbor", "two-withdraw.cbor"]) {
      const r = received(hex(file(f)));
      assert.deepEqual([resultLabels(r, "answer"), resultLabels(r, "candidates")], [["verdicts"], ["support"]]);
    }
    agree(Object.values(obs));
  });
  test("withhold A's observation for 17 at Withdraw: both rules send the 66-octet refusal at instructions[24]", () => {
    const refusals: Observation[] = [];
    for (const name of ["One", "Two"] as const) {
      for (const [level, candidates] of [["answer", []], ["candidates", ["support"]]] as const) {
        const r = hgo({ name, skip: [17], level, candidates: [...candidates] });
        assert.ok(!r.ok);
        sent(r.observation, HANDOFF.at24);
        refusals.push(r.observation);
      }
    }
    agree(refusals);
  });
});

describe("result bytes §6: Trace at all three snapshots", () => {
  test("survivors selected; signed, causes and decisions designated: declaration order locally, Text order on receipt", () => {
    const { guard, arm } = arming();
    const obs = SNAPSHOTS.map((s) => hok(hgo({ graph: TRACE_GRAPH(), snap: s, labels: ["survivors"], candidates: ["decisions", "signed", "causes"], guard })));
    const answers = SNAPSHOTS.map((s) => hok(hgo({ graph: TRACE_GRAPH(), snap: s, labels: ["survivors"], level: "answer", candidates: [], guard })));
    arm();
    SNAPSHOTS.forEach((s, i) => {
      assert.deepEqual(observationLabels(obs[i]!, "candidates"), ["signed", "causes", "decisions"], "root declaration order");
      const c = sent(obs[i]!, TRACE_ITEMS[s].candidates);
      assert.deepEqual(resultLabels(c, "candidates"), ["causes", "decisions", "signed"], "Text order");
      const r = received(TRACE_ITEMS[s].candidates);
      assert.deepEqual(resultLabels(r, "candidates"), ["causes", "decisions", "signed"]);
      const local = observationField(obs[i]!, "candidates", 2);
      assert.equal(local.label, "decisions");
      assert.deepEqual(inspectValue(local.value), inspectValue(resultField(r, "candidates", 1).value));
      assert.equal(itemOf(projectResult(c)), TRACE_ITEMS[s].answer);
      assert.equal(itemOf(projectResult(r)), TRACE_ITEMS[s].answer);
      sent(answers[i]!, TRACE_ITEMS[s].answer);
    });
    // Start and Restore: the same Answer and signed rows, different causes and decisions.
    const [start, , restore] = SNAPSHOTS.map((s) => received(TRACE_ITEMS[s].candidates));
    assert.equal(itemOf(projectResult(start!)), itemOf(projectResult(restore!)));
    const fieldHex = (r: PortableResult, label: string) => {
      const i = resultLabels(r, "candidates").indexOf(label);
      return resultField(r, "candidates", i).value;
    };
    for (const [label, same] of [["signed", true], ["causes", false], ["decisions", false]] as const) {
      const a = inspectValue(fieldHex(start!, label));
      const b = inspectValue(fieldHex(restore!, label));
      assert.equal(JSON.stringify(a, big) === JSON.stringify(b, big), same, label);
    }
    // The two decisions at Restore, as received: the withdrawal n of b lost its effect; m's withdrawal of n is effective.
    const decisions = inspectValue(fieldHex(restore!, "decisions")).value as unknown as readonly (readonly [string, { address?: Uint8Array; value?: unknown }])[][];
    assert.deepEqual(decisions.map((row) => row.map(([k, v]) => `${k}=${v.address !== undefined ? hex(v.address) : String(v.value)}`)), [
      [`disposition=suppress`, `effective=false`, `source=${n}`, `target=${mb}`],
      [`disposition=suppress`, `effective=true`, `source=${m}`, `target=${n}`],
    ], "typed order: disposition equal, then effective false before true");
    agree([...obs, ...answers]);
  });
});

const big = (_: string, v: unknown) => (typeof v === "bigint" ? `${v}n` : v instanceof Uint8Array ? hex(v) : v);
