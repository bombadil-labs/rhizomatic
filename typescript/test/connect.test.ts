// Slice 3.47 (docs/alg2/3-47-two-tools.md), vectors/alg2/two-tools.md: Connect from its pinned
// bytes. Every expected value, digest, question, callback, decision, count and position below is
// derived by hand in ./connect-fixture.ts or in the comments here and checked against the published
// vectors before any witness call; the witness is never consulted for an expected value.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  correctionFields, correctionMisses, correctionOccurrences, correctionReadContributors, correctionReadMisses, correctionStanding, inspectCorrection,
} from "../src/correct.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { rowEvidence } from "../src/response.ts";
import { encodeRequest } from "../src/request.ts";
import { sharedEntry, sharedEntryFields, sharedSteps, sharedUseCount, sharedUses } from "../src/shared.ts";
import { standingDecision, standingTarget } from "../src/standing.ts";
import { contributorsAt, strictMisses } from "../src/strict.ts";
import { encodeValue, type Value } from "../src/value.ts";
import {
  checkProgram, programInstruction, programPin, ProgramWork, runCorrection, runDemandSlot, runInstanceInstruction, runProgramContext,
  runProgramSlots, runResults, runShared, runStepInstruction, runStepKind,
  type Decision, type ProgramGraph, type ProgramRun, type RunProgramResult,
} from "../src/program.ts";
import { arrayItems } from "./computed-fixture.ts";
import { graphOf, lazyValue, oracle, refusal, value } from "./restrictions-helpers.ts";
import {
  allCallsOf, answerHex, at, AT_R, bindOf, BODIES, CASE, CASES, clean, CONNECT, CONNECT_BYTES, CONTRIBUTING, contributorsHex, CURATOR_ARG,
  DEST, DEST_ARG, deliveredOf, ENTITY_ARG, entriesOf, F, hex, I, keyOfUse, labOf, PUBLISHED_BODIES, PUBLISHED_CONCAT, PUBLISHED_RESULTS, plainTableOf,
  positionsOf, proofBy, qOf, REFS, sha, tableOf, tx, unhex, usesOf, withTools, withheldCallsOf, exploreOf, FLOW_OF,
  type Call, type CaseName, type Component, type Lab, type Tools, type Use,
} from "./connect-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Helpers

const enc = (v: Value) => hex(encodeValue(v).bytes);
const GRAPH = lazyValue((): ProgramGraph => graphOf(CONNECT, []));
const PIN = "80b14c1fd2a8dd55e2aefae4e33acc070e456c4079ff59a9d0097a384a547a34";
const BOTH = ["answer", "contributors"];
const argsOf = (): [string, Value][] => [["entity", value(ENTITY_ARG)], ["dest", value(DEST_ARG)], ["curator", value(CURATOR_ARG)]];

interface Go {
  name?: CaseName;
  lab?: Lab;
  labels?: readonly string[];
  order?: readonly Component[];
  tools?: Tools;
  argsReversed?: boolean;
  bindReversed?: boolean;
  log?: Call[];
  meter?: ProgramWork;
  decide?: (d: Decision) => boolean | undefined;
  guard?: () => void;
}
const go = (o: Go = {}): RunProgramResult => {
  const lab = o.lab ?? labOf(CASE[o.name ?? "01"]);
  const bind = bindOf(o.order, o.tools?.[0] === "S");
  return runProgramContext(GRAPH(), o.argsReversed === true ? argsOf().reverse() : argsOf(), o.labels ?? BOTH, null,
    tableOf(lab, o.log ?? [], { ...(o.order === undefined ? {} : { order: o.order }), ...(o.guard === undefined ? {} : { guard: o.guard }) }),
    o.bindReversed === true ? bind.reverse() : bind, [], o.decide ?? (() => true), o.meter);
};
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
const out = (run: ProgramRun) => runResults(run).map((x) => [x.label, enc(x.value)]);
const expected = (name: CaseName, labels: readonly string[] = BOTH) => {
  const ms = CONTRIBUTING[name];
  // Results return in declaration order: answer, then contributors.
  return BOTH.filter((l) => labels.includes(l)).map((l) => [l, clean(l === "answer" ? answerHex(ms) : contributorsHex(ms))]);
};
const op = (run: ProgramRun, k: number) => {
  const x = runInstanceInstruction(run, 0, k);
  assert.ok(x.executed, `instruction ${k} ran`);
  return x;
};
const corr = (run: ProgramRun, k: number) => {
  const c = runCorrection(run, 0, k);
  assert.ok(c.executed, `correction ${k} ran`);
  return c.correction;
};
/** The step of each demanded read or correction, in execution order (§2). */
const STEPS = [3, 5, 6, 11, 12, 27, 30, 37];
const stepOf = (k: number) => STEPS.indexOf(k);

/** The 11 decisions of a full run, in binding-walk order, for a table order. */
const DECISIONS = (labels: readonly string[] = BOTH, order: readonly Component[] = ["C", "E", "S"], tools: Tools = ["E", "S"]): Decision[] => {
  const p = positionsOf(order);
  const C = [p.C];
  const T = tools.map((x) => p[x]);
  return [
    { kind: "execution", path: [], pin: PIN, selection: [...labels] },
    { kind: "slot", path: [], ordinal: 0, columns: C, parents: null },
    { kind: "slot", path: [], ordinal: 1, columns: T, parents: null },
    { kind: "key", path: [], ordinal: 3, slot: 0, columns: C },
    { kind: "key", path: [], ordinal: 5, slot: 0, columns: C },
    { kind: "key", path: [], ordinal: 6, slot: 0, columns: C },
    { kind: "correction", path: [], ordinal: 11, slots: [0, 1, 2].map(() => ({ slot: 0, columns: C })) },
    { kind: "key", path: [], ordinal: 12, slot: 0, columns: C },
    { kind: "key", path: [], ordinal: 27, slot: 1, columns: T },
    { kind: "key", path: [], ordinal: 30, slot: 1, columns: T },
    { kind: "correction", path: [], ordinal: 37, slots: [0, 1, 2].map(() => ({ slot: 1, columns: T })) },
  ];
};

// The brief's table (Evidence 1) for 01–03 with both outputs, each derived in the comments below.
//
// Uses / entries: §3's table lists the logical uses per site: 01 has 1 + 2 + 2 + 2 + 2 + 2 + 6 + 4
// = 21, all distinct; 02 has 1 + 2 + 2 + 7 + 1 + 2 + 4 + 2 = 21 with body n and proof n reused
// at 11 (19 entries); 03 has 1 + 2 + 2 + 12 + 2 = 19 with body m, proof m, body n and proof n
// reused (15 entries). Entry links are entries plus uses. The logical question octets sum the
// request octets of every use, and the candidates are the two evidence bodies and two proofs of
// each entry plus one body per distinct row Ref; both are summed in the fixture from the hand
// bytes (deliveredOf). Cumulative checks: one per step that adds a strict answer (eight steps at
// 01 and 02; at 03 the reads at 12 and 30 and the correction at 37 add none: five). Entries across
// them: the strict entries known at each check, summed. Lookups are two per entry; verifications
// two per entry plus each verified author proof row. Ordinary and rule steps, operand rows and
// result nodes are the brief's, and are checked against the witness below without being
// recomputed there.
const WORK: Record<"01" | "02" | "03", {
  ordinary: number; rule: number; rows: number; nodes: number; uses: number; entries: number; links: number; octets: number;
  checks: number; across: number; lookups: number; verifications: number; candidates: number; delivered: number;
}> = {
  "01": { ordinary: 851, rule: 0, rows: 167, nodes: 776, uses: 21, entries: 21, links: 42, octets: 2129, checks: 8, across: 74, lookups: 42, verifications: 44, candidates: 99, delivered: 27_343 },
  "02": { ordinary: 492, rule: 42, rows: 101, nodes: 526, uses: 21, entries: 19, links: 40, octets: 2095, checks: 8, across: 79, lookups: 38, verifications: 41, candidates: 92, delivered: 25_176 },
  "03": { ordinary: 89, rule: 84, rows: 27, nodes: 235, uses: 19, entries: 15, links: 34, octets: 1863, checks: 5, across: 37, lookups: 30, verifications: 34, candidates: 76, delivered: 20_573 },
};

// ---------------------------------------------------------------------------------------------
// By hand, before any witness call

describe("two tools, by hand", () => {
  test("Connect: 5,779 octets, the published pin, 40 instructions with the §2 shapes", () => {
    assert.equal(CONNECT_BYTES.length, 5779);
    assert.equal(sha(CONNECT_BYTES), PIN);
    const root = arrayItems(CONNECT_BYTES, 0);
    assert.equal(root.items.length, 8);
    const [s6, e6] = root.items[6]!;
    const ins = arrayItems(CONNECT_BYTES, s6);
    assert.equal(ins.end, e6);
    assert.equal(ins.items.length, 40);
    // Each instruction is [name, [tag, …]]; read the name and the tag from the octets.
    const NAMES: [string, string][] = [
      ["wanted", "values"], ["roles", "values"], ["findMaps", "values"], ["published", "read"], ["ids", "project"], ["headers", "read"],
      ["signatures", "read"], ["authors", "where"], ["proofs", "where"], ["verified", "match"], ["candidates", "project"], ["maps", "correct"],
      ["parts", "read"], ["keys", "project"], ["sizes", "summarize"], ["unique", "where"], ["single", "match"], ["rightDest", "where"],
      ["texts", "expand"], ["filingRole", "where"], ["context", "where"], ["valueRole", "where"], ["filing", "join"], ["scopes", "join"],
      ["complete", "join"], ["dictionary", "project"], ["findData", "values"], ["incoming", "read"], ["filings", "match"], ["records", "project"],
      ["pointers", "read"], ["local", "join"], ["others", "where"], ["associated", "join"], ["strings", "expand"], ["links", "project"],
      ["matched", "project"], ["data", "correct"], ["kept", "match"], ["answer", "summarize"],
    ];
    ins.items.forEach(([a], k) => {
      const [name, tag] = NAMES[k]!;
      const head = "82" + tx(name);
      assert.equal(hex(CONNECT_BYTES.subarray(a, a + head.length / 2)), head, `instruction ${k}`);
      const op = a + head.length / 2;
      assert.equal(hex(CONNECT_BYTES.subarray(op + 1, op + 1 + tx(tag).length / 2)), tx(tag), `tag ${k}`);
    });
    // 39: [name, ["summarize", K, A, E, reducers]]; E is the op's item 3, V of reducer 0 its item [4,0,1,1].
    const [a39, b39] = ins.items[39]!;
    assert.deepEqual([a39, b39], [5431, 5593]);
    const op39 = arrayItems(CONNECT_BYTES, a39 + 1 + tx("answer").length / 2);
    assert.deepEqual(op39.items[3], [5474, 5543]);
    const reducers = arrayItems(CONNECT_BYTES, op39.items[4]![0]);
    const entry0 = arrayItems(CONNECT_BYTES, reducers.items[0]![0]);
    const collect = arrayItems(CONNECT_BYTES, entry0.items[1]![0]);
    assert.deepEqual(entry0.items[1], [5552, 5579]);
    assert.deepEqual(collect.items[1], [5561, 5579]);
    assert.equal(hex(CONNECT_BYTES.subarray(5561, 5579)), ar3(tx("field"), ar3(tx("row")), tx("value")));
  });

  test("§1: every body's octets and Ref, signed by K, J and L", () => {
    for (const [k, [len, ref]] of Object.entries(PUBLISHED_BODIES)) {
      assert.equal(BODIES[k]!.length, len, k);
      assert.equal(REFS[k], ref, k);
    }
  });

  test("§2: the ten typed sets, from the contributor rows", () => {
    for (const [k, v] of Object.entries(PUBLISHED_RESULTS)) {
      const ms = k === "" ? [] : k.split(",");
      for (const [item, h] of [["answer", answerHex(ms)], ["contributors", contributorsHex(ms)]] as const) {
        assert.deepEqual([unhex(h).length, sha(h)], v[item], `${k} ${item}`);
      }
    }
  });

  test("§3: the nine concatenations of first uses at 01–03", () => {
    for (const name of ["01", "02", "03"] as const) {
      const c = CASE[name];
      const lab = labOf(c);
      const entries = entriesOf(c);
      const parts = {
        requests: entries.map((u) => qOf(c, u.ask)),
        observations: entries.map((u) => sha(lab.evidence.get(keyOfUse(c, u))!.o)),
        responses: entries.map((u) => lab.answers.get(keyOfUse(c, u))!.resp),
      };
      for (const item of ["requests", "observations", "responses"] as const) {
        const h = parts[item].join("");
        assert.deepEqual([unhex(h).length, sha(h)], PUBLISHED_CONCAT[name][item], `${name} ${item}`);
      }
    }
  });

  test("the exploration model of 08 §§3–5 reproduces the hand correction uses of every case", () => {
    for (const name of CASES) {
      const c = CASE[name];
      const f = FLOW_OF()[name];
      assert.deepEqual(exploreOf(c, 11, f.verified), f.at11, `${name} at 11`);
      assert.deepEqual(exploreOf(c, 37, f.matched), f.at37, `${name} at 37`);
    }
  });

  test("the brief's work table from the hand bytes: uses, entries, links, question octets, candidates and delivered octets", () => {
    for (const name of ["01", "02", "03"] as const) {
      const c = CASE[name];
      const lab = labOf(c);
      const uses = usesOf(c);
      const entries = entriesOf(c);
      const w = WORK[name];
      assert.deepEqual([uses.length, entries.length, uses.length + entries.length], [w.uses, w.entries, w.links], name);
      assert.equal(uses.reduce((t, u) => t + unhex(qOf(c, u.ask)).length, 0), w.octets, name);
      const bodies = entries.reduce((t, u) => t + lab.answers.get(keyOfUse(c, u))!.candidates.length, 0);
      assert.equal(4 * entries.length + bodies, w.candidates, name);
      assert.equal(entries.reduce((t, u) => t + deliveredOf(lab, u), 0), w.delivered, name);
      assert.equal(2 * entries.length, w.lookups, name);
    }
    // §3's note: at 02 the endpoint batch at n uses entries 7, 8, 2 and 4.
    const c = CASE["02"];
    const entries = entriesOf(c).map((u) => keyOfUse(c, u));
    const batch = usesOf(c).filter((u) => u.site === 11).slice(2, 6).map((u) => entries.indexOf(keyOfUse(c, u)));
    assert.deepEqual(batch, [7, 8, 2, 4]);
  });
});
const ar3 = (...xs: string[]) => (0x80 + xs.length).toString(16) + xs.join("");

// ---------------------------------------------------------------------------------------------
// The full runs

describe("two tools: every case on one checked graph", () => {
  test("checking Connect: 241 ordinary and 92 rule occurrences; 39's names, tags and spans", () => {
    const m = new ProgramWork();
    const r = checkProgram(CONNECT_BYTES, m);
    assert.ok(r.ok);
    assert.equal(hex(programPin(r.plan)), PIN);
    assert.deepEqual([m.expressions.checked, m.rules.expressions.checked], [241, 92]);
    const f = programInstruction(r.plan, 39);
    assert.equal(f.operation, "summarize");
    assert.deepEqual(f.reducers, ["values", "count"]);
    assert.deepEqual(f.reducerTags, ["collect", "count"]);
    assert.deepEqual(f.expressions, [{ path: [3], start: 5474, end: 5543 }, { path: [4, 0, 1, 1], start: 5561, end: 5579 }]);
    assert.deepEqual(f.operands, [{ kind: "instruction", instruction: 0, label: "rows" }, { kind: "instruction", instruction: 38, label: "rows" }]);
    assert.deepEqual(f.parameters, []);
    // 14's count keeps a tag list too, and every other instruction has none.
    assert.deepEqual([programInstruction(r.plan, 14).reducerTags, programInstruction(r.plan, 13).reducerTags], [["count"], null]);
    // The plan's fields are fresh copies.
    f.reducerTags!.push("x");
    f.expressions[1]!.path.push(9);
    assert.deepEqual(programInstruction(r.plan, 39).reducerTags, ["collect", "count"]);
    assert.deepEqual(programInstruction(r.plan, 39).expressions[1]!.path, [4, 0, 1, 1]);
  });

  for (const name of CASES) {
    test(`${name}: the results, every callback in order, no retry and every decision`, () => {
      const lab = labOf(CASE[name]);
      const log: Call[] = [];
      const o = oracle(DECISIONS());
      const m = new ProgramWork();
      const run = ran(go({ lab, log, decide: o.decide, meter: m }));
      assert.deepEqual(out(run), expected(name));
      assert.deepEqual(log, allCallsOf(lab));
      assert.equal(o.seen.length, 11);
      const answers = log.filter((c) => c.kind === "answer").map((c) => c.arg);
      assert.equal(new Set(answers).size, answers.length, "no retry");
      // 40 instructions, eight steps in §2 order, and 17 reserved slot positions: four catalog reads
      // of width one, two tools reads of width two and all three slots of both corrections.
      assert.deepEqual([m.executed, m.steps, m.widths], [40, 8, 17]);
      assert.deepEqual(Array.from({ length: 8 }, (_, t) => runStepInstruction(run, t)), STEPS);
      assert.deepEqual(Array.from({ length: 8 }, (_, t) => runStepKind(run, t)), ["read", "read", "read", "correct", "read", "read", "read", "correct"]);
      // The uses of the shared run, in order, are the hand uses.
      const shared = runShared(run);
      assert.equal(sharedUseCount(shared), usesOf(CASE[name]).length);
      assert.equal(sharedSteps(shared), 8);
    });
  }

  for (const name of ["01", "02", "03"] as const) {
    test(`${name}: the brief's work table`, () => {
      const m = new ProgramWork();
      ran(go({ name, meter: m }));
      const w = WORK[name];
      const d = m.demands;
      assert.deepEqual([m.expressions.executed, d.correct.rules.expressions.executed], [w.ordinary, w.rule]);
      assert.deepEqual([m.operandRows, m.resultNodes], [w.rows, w.nodes]);
      assert.deepEqual([d.sequence.uses, d.sequence.entries, m.entryLinks, d.sequence.useOctets], [w.uses, w.entries, w.links, w.octets]);
      assert.deepEqual([d.sequence.rowChecks, d.sequence.rowCheckEntries], [w.checks, w.across]);
      assert.deepEqual([d.lookups, d.verifications], [w.lookups, w.verifications]);
      assert.deepEqual([d.candidates, d.octets], [w.candidates, w.delivered]);
      assert.deepEqual([m.executionDecisions, m.slotDecisions, m.argumentDecisions, m.keyDecisions, m.correctionDecisions], [1, 2, 0, 6, 2]);
    });
  }

  test("09 with E at revision 03 and an empty proof answer for e: x is ignored, both results equal m,n; two tests of 18 rule steps, 851 ordinary", () => {
    const m = new ProgramWork();
    const run = ran(go({ name: "09r3", meter: m }));
    assert.deepEqual(out(run), expected("01"));
    assert.deepEqual([m.expressions.executed, m.demands.correct.rules.expressions.executed], [851, 36]);
    const k = corr(run, 37);
    const st = correctionStanding(k);
    assert.deepEqual([hex(standingDecision(st, 0).source), hex(standingDecision(st, 0).target)], [REFS.x, REFS.e]);
    assert.deepEqual([standingDecision(st, 0).disposition, standingDecision(st, 0).effective], ["ignore", false]);
    // The ignored pair reaches no source: two visits, e and s.
    assert.equal(inspectCorrection(k).visits, 2);
  });

  test("0a: a co-signature does not make J the author; z falls at 7", () => {
    const za = ran(go({ name: "0a" }));
    assert.deepEqual(out(za), expected("01"));
    // 7 authors keeps m and n of the headers z, m, n (z by K, in Ref order first).
    assert.deepEqual(op(za, 7).operation!.links(), { kind: "where", decisions: [false, true, true], kept: [1, 2] });
    // 8 proofs keeps J's proof of z and those of m and n; K's proof of z falls: proofs rows z(J), z(K), m, n.
    assert.deepEqual(op(za, 8).operation!.links(), { kind: "where", decisions: [true, false, true, true], kept: [0, 2, 3] });
  });

  test("0b: a proof by K does not stand for J's; n falls at 8", () => {
    const zb = ran(go({ name: "0b" }));
    assert.deepEqual(out(zb), expected("02"));
    assert.deepEqual(op(zb, 7).operation!.links(), { kind: "where", decisions: [true, true], kept: [0, 1] });
    assert.deepEqual(op(zb, 8).operation!.links(), { kind: "where", decisions: [true, false], kept: [0] });
  });
});

// ---------------------------------------------------------------------------------------------
// Selections, orders and permutations

describe("two tools: selections, orders and the same judgments under permutation", () => {
  const executed = (run: ProgramRun) => Array.from({ length: 40 }, (_, k) => k).filter((k) => {
    if (k === 11 || k === 37) return runCorrection(run, 0, k).executed;
    return runInstanceInstruction(run, 0, k).executed;
  });
  for (const name of ["01", "02", "03"] as const) {
    test(`${name}: each selection and both label orders`, () => {
      const all = Array.from({ length: 40 }, (_, k) => k);
      for (const labels of [["answer"], ["contributors"], BOTH, ["contributors", "answer"]]) {
        const lab = labOf(CASE[name]);
        const log: Call[] = [];
        const o = oracle(DECISIONS(labels));
        const m = new ProgramWork();
        const run = ran(go({ name, lab, log, labels, decide: o.decide, meter: m }));
        assert.deepEqual(out(run), expected(name, labels), labels.join());
        // Both outputs need both corrections even at 03, and the same requests.
        assert.deepEqual(log, allCallsOf(lab), labels.join());
        // Contributors alone skips 0 and 39; answer alone needs 38 and so everything.
        const skip = labels.length === 1 && labels[0] === "contributors";
        assert.deepEqual(executed(run), skip ? all.filter((k) => k !== 0 && k !== 39) : all, labels.join());
        assert.equal(m.executed, skip ? 38 : 40);
      }
    });

    test(`${name}: permuted arguments, table, assignments, tools union and candidate delivery`, () => {
      for (const order of [["S", "C", "E"], ["E", "S", "C"]] as const) {
        for (const tools of [["E", "S"], ["S", "E"]] as const) {
          const lab = labOf(CASE[name], { reverseCandidates: true });
          const log: Call[] = [];
          const o = oracle(DECISIONS(BOTH, order, tools));
          const run = ran(go({ name, lab, log, order, tools, argsReversed: true, bindReversed: true, decide: o.decide }));
          assert.deepEqual(out(run), expected(name), `${order} ${tools}`);
          assert.deepEqual(log, withTools(tools, () => allCallsOf(lab)), `${order} ${tools}`);
          if (name === "01") {
            // At 27 the S demand of the one key is demand 0 under (S, E) and 1 under (E, S); s is incoming row 3.
            const sDemand = tools[0] === "S" ? 0 : 1;
            assert.deepEqual(contributorsAt(op(run, 27).read!, 3), [{ demand: sDemand, row: 0 }]);
            assert.deepEqual(runDemandSlot(run, stepOf(27), "read", sDemand), { slot: 1, position: sDemand, column: positionsOf(order).S, name: "S" });
          }
        }
      }
    });
  }

  test("01: the fixed-slot route and the context route give the same results and requests", () => {
    const lab = labOf(CASE["01"]);
    const log: Call[] = [];
    const run = ran(runProgramSlots(GRAPH(), argsOf(), BOTH, null, plainTableOf(lab, log), bindOf()));
    assert.deepEqual(out(run), expected("01"));
    assert.deepEqual(log, allCallsOf(lab));
  });

  test("deny the correction at 37: invalid-binding there before any store callback", () => {
    for (const labels of [BOTH, ["contributors"]]) {
      const log: Call[] = [];
      const o = oracle(DECISIONS(labels), new Set([10]));
      const r = go({ log, labels, decide: o.decide });
      assert.deepEqual(r, { ok: false, reason: "invalid-binding", site: [["instructions", 37]] });
      assert.deepEqual(log, []);
      assert.equal(o.seen.length, 11);
    }
  });

  test("unreachable holdings add no request and no work", () => {
    for (const name of ["01", "02", "03"] as const) {
      const a = new ProgramWork();
      const b = new ProgramWork();
      const la: Call[] = [];
      const lb: Call[] = [];
      ran(go({ name, meter: a, log: la }));
      ran(go({ name, lab: labOf(CASE[name], { extra: true }), meter: b, log: lb }));
      assert.deepEqual(JSON.stringify(b), JSON.stringify(a), name);
      assert.deepEqual(lb, la, name);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Withhold each first answer of 01–03 alone: 21 + 19 + 15 = 55 runs.

describe("two tools: withhold each distinct answer alone", () => {
  for (const name of ["01", "02", "03"] as const) {
    test(`${name}: the first refusing site, the exact requests, no partial output and nothing later`, () => {
      const c = CASE[name];
      const entries = entriesOf(c);
      assert.equal(entries.length, WORK[name].entries);
      for (const u of entries) {
        const key = keyOfUse(c, u);
        const lab = labOf(c, { withhold: new Set([key]) });
        const log: Call[] = [];
        const r = go({ name, lab, log });
        // The site of its first use refuses after finishing that step (08 §5); nothing later is asked.
        const x = withheldCallsOf(lab, key);
        assert.equal(x.site, u.site);
        assert.deepEqual(r, { ok: false, reason: "incomplete", site: [["instructions", u.site]] }, key);
        assert.deepEqual(Object.keys(r).sort(), ["ok", "reason", "site"]);
        assert.deepEqual(log, x.calls, key);
        const answers = log.filter((y) => y.kind === "answer").map((y) => y.arg);
        assert.equal(new Set(answers).size, answers.length, "no retry");
      }
    });
  }

  test("§3's named cases: 02 proof n at 6, proof w at 11 without I(w); 01 S's pointers(b) at 30, E's I(s) at 37; 03 S's incoming at R at 27", () => {
    const one = (name: CaseName, u: Use) => {
      const c = CASE[name];
      const log: Call[] = [];
      const r = go({ name, lab: labOf(c, { withhold: new Set([keyOfUse(c, u)]) }), log });
      return { r, log };
    };
    assert.equal(refusal(one("02", { site: 6, ask: at("C", F("proof", "n")) }).r), 'incomplete [["instructions",6]]');
    const w = one("02", { site: 11, ask: at("C", F("proof", "w")) });
    assert.equal(refusal(w.r), 'incomplete [["instructions",11]]');
    assert.ok(!w.log.some((x) => x.arg === qOf(CASE["02"], at("C", I("w")))), "no I(w)");
    // A committed proof miss (07, 08) is an answer, not a refusal.
    assert.ok(go({ name: "07" }).ok && go({ name: "08" }).ok);
    assert.equal(refusal(one("01", { site: 30, ask: at("S", F("pointers", "b")) }).r), 'incomplete [["instructions",30]]');
    assert.equal(refusal(one("01", { site: 37, ask: at("E", I("s")) }).r), 'incomplete [["instructions",37]]');
    assert.equal(refusal(one("03", { site: 27, ask: at("S", AT_R) }).r), 'incomplete [["instructions",27]]');
    void DEST;
  });
});

// ---------------------------------------------------------------------------------------------
// Follow each value back to the stores, every callback armed after success

function inspected(name: CaseName, o: { tools?: Tools } = {}): { run: ProgramRun; lab: Lab } {
  let armed = false;
  const guard = () => { if (armed) throw new Error("an armed route was called"); };
  const lab = labOf(CASE[name]);
  const run = ran(go({ name, lab, guard, ...o, decide: () => { guard(); return true; } }));
  armed = true;
  return { run, lab };
}
/** The request (hex) behind demand d of a read step. */
const requestOf = (run: ProgramRun, k: number, kind: "read" | "incoming" | "endpoint", d: number) =>
  hex(encodeRequest(sharedEntryFields(runShared(run), sharedEntry(runShared(run), stepOf(k), kind, d)).request));

describe("two tools: trace each value", () => {
  test("01: block and ship to the signed responses and back; the unmatched b, where t and r fell out", () => {
    const { run, lab } = inspected("01");
    const c = lab.c;
    // 39: one request, group [0,1] of kept; block (element 0) from kept 1, ship (element 1) from kept 0.
    const sum = op(run, 39).summary!;
    assert.deepEqual([sum.request(0), sum.group(0), sum.reducers(), sum.reducerTags()], [0, [0, 1], ["values", "count"], ["collect", "count"]]);
    assert.deepEqual([sum.producers(0, 0, 0), sum.producers(0, 0, 1)], [[1], [0]]);
    assert.throws(() => sum.producers(0, 1, 0), TypeError);
    assert.throws(() => sum.producers(0, 0, 2), RangeError);
    assert.throws(() => sum.producers(1, 0, 0), RangeError);
    assert.deepEqual(sum.elementStorage(), { producers: 2, boundaries: 3, fields: 1 });
    // 38 kept: both links rows find their source among the survivors e, s.
    assert.deepEqual(op(run, 38).operation!.links(), { kind: "match", mode: "present", decisions: [true, true], kept: [0, 1], groups: [0, 1] });
    // 37: no decision, four completed incoming misses: I(e) and I(s) in E and S.
    const k37 = corr(run, 37);
    assert.deepEqual(correctionMisses(k37), [0, 1, 2, 3]);
    assert.deepEqual([requestOf(run, 37, "incoming", 2), requestOf(run, 37, "incoming", 3)], [qOf(c, at("E", I("s"))), qOf(c, at("S", I("s")))]);
    // 35 links from strings 0 and 1; 34 opens associated 0 and 1.
    assert.deepEqual(op(run, 35).operation!.links(), { kind: "project", contributors: [[0], [1]] });
    const strings = op(run, 34).operation!;
    assert.deepEqual([strings.expansionSource(0), strings.expansionSource(1), strings.opens], [[0, null], [1, null], "option"]);
    // 33: others rows b, e, s; b's (Some(build), verdict, subject) misses; e finds dictionary 0 (m), s dictionary 1 (n).
    const assoc = op(run, 33).operation!;
    assert.deepEqual(assoc.links(), { kind: "join", groups: [null, 0, 1], pairs: [[1, 0], [2, 1]] });
    // 32: local pairs (b,b1),(b,b0),(e,e1),(e,e0),(s,s0),(s,s1): keep the other position. b's verdict reaches 32.
    assert.deepEqual(op(run, 32).operation!.links(), { kind: "where", decisions: [true, false, true, false, true, false], kept: [0, 2, 4] });
    assert.deepEqual(op(run, 31).operation!.links(), { kind: "join", groups: [0, 1, 2], pairs: [[0, 0], [0, 1], [1, 2], [1, 3], [2, 4], [2, 5]] });
    // 30 pointers: b in E (rows 0,1), e in E (2,3), s in S (4,5); b in S, e in S and s in E are completed misses.
    const pointers = op(run, 30).read!;
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((r) => contributorsAt(pointers, r)), [
      [{ demand: 0, row: 0 }], [{ demand: 0, row: 1 }], [{ demand: 2, row: 0 }], [{ demand: 2, row: 1 }], [{ demand: 5, row: 0 }], [{ demand: 5, row: 1 }],
    ]);
    assert.deepEqual(strictMisses(pointers), [1, 3, 4]);
    assert.equal(requestOf(run, 30, "read", 5), qOf(c, at("S", F("pointers", "s"))));
    // 28: incoming b, r, e, s; r misses on role; s matches n's (desk, subject). t never entered 27.
    assert.deepEqual(op(run, 28).operation!.links(), { kind: "match", mode: "present", decisions: [true, false, true, true], kept: [0, 2, 3], groups: [0, null, 0, 1] });
    const incoming = op(run, 27).read!;
    assert.deepEqual([0, 1, 2, 3].map((r) => contributorsAt(incoming, r)), [[{ demand: 0, row: 0 }], [{ demand: 0, row: 1 }], [{ demand: 0, row: 2 }], [{ demand: 1, row: 0 }]]);
    assert.equal(lab.answers.get(keyOfUse(c, { site: 27, ask: at("E", AT_R) }))!.candidates.join(), "b,r,e".split(",").sort((x, y) => (REFS[x]! < REFS[y]! ? -1 : 1)).join());
    assert.ok(!lab.answers.get(keyOfUse(c, { site: 27, ask: at("E", AT_R) }))!.candidates.includes("t"));
    assert.equal(requestOf(run, 27, "read", 1), qOf(c, at("S", AT_R)));
    // The mapping side of block: dictionary 1 ← complete 1 ← scopes 1 ← filing 1 ← rightDest 1 ← single 7 ← parts 7 (n at 3).
    assert.deepEqual(op(run, 25).operation!.links(), { kind: "project", contributors: [[0], [1]] });
    for (const k of [22, 23, 24]) assert.deepEqual(op(run, k).operation!.links(), { kind: "join", groups: [0, 1], pairs: [[0, 0], [1, 1]] }, `${k}`);
    assert.deepEqual(op(run, 17).operation!.links(), { kind: "where", decisions: [false, false, false, true, false, false, false, true], kept: [3, 7] });
    const parts = op(run, 12).read!;
    assert.deepEqual(contributorsAt(parts, 7), [{ demand: 1, row: 3 }]);
    assert.equal(requestOf(run, 12, "read", 1), qOf(c, at("C", F("pointers", "n"))));
    // n's signature: 9 verified keeps authors 1 with proofs group 1; the proof read's row 1 is demand 1.
    assert.deepEqual(op(run, 9).operation!.links(), { kind: "match", mode: "present", decisions: [true, true], kept: [0, 1], groups: [0, 1] });
    assert.deepEqual(contributorsAt(op(run, 6).read!, 1), [{ demand: 1, row: 0 }]);
    assert.equal(requestOf(run, 6, "read", 1), qOf(c, at("C", F("proof", "n"))));
    // The other direction: each of these entries has exactly its one use.
    const shared = runShared(run);
    for (const [k, d] of [[27, 1], [30, 5], [12, 1], [6, 1]] as const) {
      const e = sharedEntry(shared, stepOf(k), "read", d);
      assert.deepEqual(sharedUses(shared, e), [{ step: stepOf(k), kind: "read", demand: d }], `${k}/${d}`);
    }
  });

  test("01: each value reaches its tool pointer and signed dictionary row with the matching receipt and observation", () => {
    const { run, lab } = inspected("01");
    const shared = runShared(run);
    const summary = op(run, 39).summary!;
    // In 01 both producers survive 38 and the projection at 35 keeps their order.
    // In 32 the retained local pairs are at 0, 2 and 4. The value pointer has no
    // context, so it comes first in each tool's pointers response, even for e.
    const readRow = (k: number, resultRow: number, ask: Use["ask"]) => {
      const links = contributorsAt(op(run, k).read!, resultRow);
      assert.equal(links.length, 1);
      const { demand, row } = links[0]!;
      const step = stepOf(k);
      const entry = sharedEntry(shared, step, "read", demand);
      assert.deepEqual(sharedUses(shared, entry), [{ step, kind: "read", demand }]);
      const fields = sharedEntryFields(shared, entry);
      assert.equal(fields.name, ask.comp);
      assert.equal(hex(encodeRequest(fields.request)), qOf(lab.c, ask));
      const evidence = lab.evidence.get(keyOfUse(lab.c, { site: k, ask }))!;
      const issuer = inspectCoverage(fields.demand.coverage).issuers[0]!;
      assert.deepEqual(issuer.observation.proofs, [evidence.po]);
      assert.deepEqual(issuer.observation.bytes, evidence.o);
      assert.deepEqual(issuer.receipt!.proofs, [evidence.pz]);
      assert.deepEqual(issuer.receipt!.bytes, evidence.z);
      assert.equal(fields.demand.mode, "strict");
      return rowEvidence(fields.demand.response, row);
    };
    for (const [element, tool, source, position, mapping] of [[0, "S", "s", 0, "n"], [1, "E", "e", 1, "m"]] as const) {
      const producer = summary.producers(0, 0, element)[0]!;
      const [associated] = op(run, 34).operation!.expansionSource(producer);
      const [other, dictionary] = op(run, 33).operation!.pairSources(associated);
      const filter = op(run, 32).operation!.links();
      assert.equal(filter.kind, "where");
      const [, pointer] = op(run, 31).operation!.pairSources(filter.kept[other]!);
      const value = readRow(30, pointer, at(tool, F("pointers", source)));
      assert.deepEqual([hex(value.ref), value.position, value.body], [REFS[source], position, BODIES[source]]);
      const proof = readRow(6, dictionary, at("C", F("proof", mapping)));
      assert.deepEqual([hex(proof.ref), proof.body], [REFS[mapping], BODIES[mapping]]);
      assert.equal(hex(proof.proof!), proofBy("J", BODIES[mapping]!));
    }
  });

  test("02: w suppresses n; the endpoint batch reuses entries 2 and 4 for n's header and proof; 07 and 08 differ", () => {
    const { run, lab } = inspected("02");
    const k = corr(run, 11);
    const st = correctionStanding(k);
    assert.deepEqual([hex(standingDecision(st, 0).source), hex(standingDecision(st, 0).target)], [REFS.w, REFS.n]);
    assert.deepEqual([standingDecision(st, 0).disposition, standingDecision(st, 0).effective], ["suppress", true]);
    assert.deepEqual(correctionOccurrences(k, 0), [{ position: 0, links: [{ demand: 1, row: 0 }] }]);
    assert.deepEqual(correctionFields(k, 0), [
      { name: "sourceHeader", read: 0 }, { name: "sourceSigners", read: 1 }, { name: "targetHeader", read: 2 }, { name: "targetSigners", read: 3 },
    ]);
    // w's proof row by J; n's header and proof come from the entries of 5 and 6.
    assert.deepEqual(correctionReadContributors(k, 1, 0), [{ demand: 1, row: 0 }]);
    const shared = runShared(run);
    assert.deepEqual([0, 1, 2, 3].map((d) => sharedEntry(shared, 3, "endpoint", d)), [7, 8, 2, 4]);
    assert.deepEqual(sharedUses(shared, 2), [{ step: 1, kind: "read", demand: 1 }, { step: 3, kind: "endpoint", demand: 2 }]);
    assert.deepEqual(sharedUses(shared, 4), [{ step: 2, kind: "read", demand: 1 }, { step: 3, kind: "endpoint", demand: 3 }]);
    assert.equal(hex(encodeRequest(sharedEntryFields(shared, 4).request)), qOf(lab.c, at("C", F("proof", "n"))));
    // 07: n's committed empty proof answer is a miss at 6; n never enters 11.
    const r7 = ran(go({ name: "07" }));
    assert.deepEqual(strictMisses(op(r7, 6).read!), [1]);
    assert.equal(inspectCorrection(corr(r7, 11)).visits, 1);
    // 08: w's committed empty proof gives the ignored decision; n survives and w is never visited.
    const r8 = ran(go({ name: "08" }));
    const k8 = corr(r8, 11);
    const st8 = correctionStanding(k8);
    assert.deepEqual([standingDecision(st8, 0).disposition, standingDecision(st8, 0).effective], ["ignore", false]);
    assert.deepEqual(correctionReadMisses(k8), [1]);
    assert.equal(inspectCorrection(k8).visits, 2);
  });

  test("03: the requested key still has one row: count zero and an empty set", () => {
    const { run } = inspected("03");
    const sum = op(run, 39).summary!;
    assert.deepEqual([sum.resultSize, sum.request(0), sum.group(0), sum.inputSize], [1, 0, [], 0]);
    assert.throws(() => sum.producers(0, 0, 0), RangeError);
    assert.deepEqual(sum.elementStorage(), { producers: 0, boundaries: 0, fields: 1 });
    // The incoming read at R still ran with an empty dictionary.
    assert.equal(op(run, 27).read !== null, true);
  });

  test("04: d disputes n, which stands", () => {
    const { run } = inspected("04");
    const st = correctionStanding(corr(run, 11));
    assert.deepEqual([hex(standingDecision(st, 0).source), standingDecision(st, 0).disposition, standingDecision(st, 0).effective], [REFS.d, "dispute", true]);
    // Causes rows in record order (disputes, suppressors, target): the empty dispute sets of m and d
    // by target Ref (42 < a3), then n with {d}.
    assert.deepEqual([0, 1, 2].map((r) => [hex(standingTarget(st, r).target), standingTarget(st, r).standing, standingTarget(st, r).disputes]), [
      [REFS.m, true, []], [REFS.d, true, []], [REFS.n, true, [0]],
    ]);
  });

  test("05: three links, two sources, both producers of ship", () => {
    const { run } = inspected("05");
    const sum = op(run, 39).summary!;
    assert.deepEqual([sum.group(0), sum.producers(0, 0, 0), sum.producers(0, 0, 1)], [[0, 1, 2], [2], [0, 1]]);
    // 33: e finds dictionary rows m and p (both (build, status, subject)).
    assert.deepEqual(op(run, 33).operation!.links(), { kind: "join", groups: [null, 0, 1], pairs: [[1, 0], [1, 1], [2, 2]] });
  });

  test("06: q's repeated context at 1 and 4 counts two, so q has no dictionary row and cannot license b", () => {
    const { run } = inspected("06");
    // parts: m 0–3, q 4–8, n 9–12; keys: m 0–3, q 4–7, n 8–11 by (ref, role); (q, context) merges q1 and q4.
    assert.deepEqual(op(run, 13).operation!.links().kind, "project");
    assert.deepEqual((op(run, 13).operation!.links() as { contributors: number[][] }).contributors[4], [5, 8]);
    const sizes = op(run, 14).summary!;
    assert.deepEqual([sizes.request(4), sizes.group(4)], [4, [5, 8]]);
    const unique = op(run, 15).operation!.links() as { decisions: boolean[]; kept: number[] };
    assert.deepEqual(unique.decisions.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0), [4]);
    assert.deepEqual(op(run, 25).operation!.resultSize, 2);
    assert.deepEqual(out(run), expected("06"));
  });

  test("09: x suppresses e while m survives; S's empty answers for x and e", () => {
    const { run, lab } = inspected("09");
    const k = corr(run, 37);
    const st = correctionStanding(k);
    assert.deepEqual([hex(standingDecision(st, 0).source), hex(standingDecision(st, 0).target), standingDecision(st, 0).disposition, standingDecision(st, 0).effective],
      [REFS.x, REFS.e, "suppress", true]);
    // Endpoint demands: body x E, S; proof x E, S; body e E, S; proof e E, S: S's four are completed misses.
    assert.deepEqual(correctionFields(k, 0).map((f) => f.name), ["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"]);
    for (let r = 0; r < 4; r += 1) assert.deepEqual(correctionReadContributors(k, r, 0), [{ demand: 2 * r, row: 0 }], `read ${r}`);
    assert.equal(requestOf(run, 37, "endpoint", 7), qOf(lab.c, at("S", F("proof", "e"))));
    // m survives at 11; 38 keeps only s's row.
    assert.deepEqual(runCorrection(run, 0, 11).executed, true);
    assert.deepEqual(op(run, 38).operation!.links(), { kind: "match", mode: "present", decisions: [false, true], kept: [1], groups: [null, 0] });
  });
});
