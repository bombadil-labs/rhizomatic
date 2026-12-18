// Slice 4.1 (docs/alg2/4-1-observed-outputs.md), evidence 1: observation §8, same answer and
// count, different tool records. Connect at 05 and Loose at 01 agree at Answer and differ at
// Candidates. Loose's bytes, every typed value, question, callback, decision and count below is
// derived by hand from vectors/alg2/two-tools.md, observations.md §8 and ./connect-fixture.ts
// and checked against the published digests before any witness call; the witness is never
// consulted for an expected value. The traces follow actual row links after success with every
// route and decision armed.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { correctionMisses, correctionStanding } from "../src/correct.ts";
import { inspectStanding } from "../src/standing.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { encodeRequest } from "../src/request.ts";
import { rowEvidence } from "../src/response.ts";
import { sharedEntry, sharedEntryFields, sharedUse, sharedUseCount, sharedUses } from "../src/shared.ts";
import { contributorsAt } from "../src/strict.ts";
import { encodeValue, inspectValue, type Value, type ValueInput } from "../src/value.ts";
import {
  programInstruction, ProgramWork, runCandidate, runCorrection, runInstanceInstruction, runPlan, runProgramContext, runProgramObserved, runResults,
  runShared, runStepInstruction,
  type Decision, type ObservedResult, type ProgramGraph, type ProgramRun,
} from "../src/program.ts";
import { compareObservations, observationField, observationFields, observationForm, projectObservation, type Observation } from "../src/observation.ts";
import { arrayItems } from "./computed-fixture.ts";
import { fresh } from "./computed-fixture.ts";
import { hd } from "./hand.ts";
import { column, pinOf, standalone, store, X } from "./policy-fixture.ts";
import { graphOf, lazyValue, value } from "./restrictions-helpers.ts";
import { declared, guarded } from "./threshold-fixture.ts";
import {
  allCallsOf, answerOf, ANSWER_T, ar, at, BODIES, bindOf, bs, callsOf, CASE, clean, CONNECT, CONNECT_BYTES, CONTRIBUTORS_T, coords, CURATOR_ARG,
  DEST_ARG, ENTITY_ARG, F, hex, I, J, K, keyOfUse, labOf, proofBy, PUBLISHED_RESULTS, qOf, REFS, sha, tx, unhex, usesOf, utf8,
  type Call, type Case, type Component, type Lab, type Use,
} from "./connect-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Loose, by hand

const opd = (...names: string[]) => ar(...names.map(tx));
const LEFT = (f: string) => X.field(X.field(X.field(X.row, "left"), "value"), f);
const RIGHT = (f: string) => X.field(X.field(X.field(X.row, "right"), "value"), f);
/** Instruction 33 of Connect, re-encoded by hand: the join on (context, field, role). */
const CONNECT_33 = ar(tx("associated"), ar(tx("join"), opd("others", "rows"), opd("dictionary", "rows"),
  X.record(["context", LEFT("context")], ["field", RIGHT("role")], ["role", LEFT("role")]),
  X.record(["context", X.field(X.row, "context")], ["field", X.field(X.row, "field")], ["role", X.field(X.row, "role")])));
/** Loose's instruction 33: the named field `field` and its term removed from both key expressions. */
const LOOSE_33 = ar(tx("associated"), ar(tx("join"), opd("others", "rows"), opd("dictionary", "rows"),
  X.record(["context", LEFT("context")], ["role", LEFT("role")]),
  X.record(["context", X.field(X.row, "context")], ["role", X.field(X.row, "role")])));
const SPAN_33 = (() => {
  const root = arrayItems(CONNECT_BYTES, 0);
  return arrayItems(CONNECT_BYTES, root.items[6]![0]).items[33]!;
})();
const LOOSE = hex(CONNECT_BYTES.subarray(0, SPAN_33[0])) + clean(LOOSE_33) + hex(CONNECT_BYTES.subarray(SPAN_33[1]));
const PIN_CONNECT = "80b14c1fd2a8dd55e2aefae4e33acc070e456c4079ff59a9d0097a384a547a34";
const PIN_LOOSE = "7e58d33a9f03a14566dc882e57583590f1f7016f77c912c55b476af71b43511a";
const CONNECT_GRAPH = lazyValue((): ProgramGraph => graphOf(CONNECT, []));
const LOOSE_GRAPH = lazyValue((): ProgramGraph => graphOf(LOOSE, []));

// Contributors (two-tools §2) in field order destination, filingPosition, mapping, root, source,
// value, valuePosition: by filing position, then mapping Ref, then source Ref.
interface Row { readonly mapping: string; readonly source: string }
const VALUE_OF: Record<string, { value: string; filing: number; at: number }> = {
  m: { value: "ship", filing: 0, at: 1 }, p: { value: "ship", filing: 0, at: 1 }, n: { value: "block", filing: 1, at: 0 },
};
const num = (n: number) => ar(hd(0, n), "01");
const ordered = (rows: readonly Row[]) => rows.slice().sort((a, b) =>
  VALUE_OF[a.mapping]!.filing - VALUE_OF[b.mapping]!.filing || (REFS[a.mapping]! < REFS[b.mapping]! ? -1 : REFS[a.mapping]! > REFS[b.mapping]! ? 1 : 0)
  || (REFS[a.source]! < REFS[b.source]! ? -1 : 1));
const contributors = (rows: readonly Row[]) => standalone(CONTRIBUTORS_T, ar(...ordered(rows).map((r) => {
  const v = VALUE_OF[r.mapping]!;
  return ar(bs(utf8("release")), num(v.filing), bs(REFS[r.mapping]!), bs(utf8("R")), bs(REFS[r.source]!), tx(v.value), num(v.at));
})));
const answer = (rows: readonly Row[]) => {
  const values = [...new Set(rows.map((r) => VALUE_OF[r.mapping]!.value))].sort();
  return standalone(ANSWER_T, ar(ar(num(rows.length), ar(bs(utf8("release")), bs(utf8("R"))), ar(...values.map(tx)))));
};
const R = (mapping: string, source: string): Row => ({ mapping, source });
const CONNECT_05 = [R("m", "e"), R("p", "e"), R("n", "s")];
const CONNECT_01 = [R("m", "e"), R("n", "s")];
const LOOSE_01 = [R("m", "b"), R("m", "e"), R("n", "s")];
const LOOSE_05 = [R("m", "b"), R("m", "e"), R("p", "b"), R("p", "e"), R("n", "s")];

/** The uses of Loose: Connect's, with I(b) asked first at 37 in E then S (b precedes e and s in Ref order). */
const looseUses = (c: Case): Use[] => {
  const u = usesOf(c);
  const before = u.filter((x) => x.site !== 37);
  return [...before, { site: 37, ask: at("E", I("b")) }, { site: 37, ask: at("S", I("b")) }, ...u.filter((x) => x.site === 37)];
};
// Each key in tools goes to both columns. Exchange the routes and leave catalog untouched.
const supportFirst = (uses: readonly Use[]): Use[] => uses.map((u) => u.ask.comp === "C" ? u : {
  site: u.site, ask: { ...u.ask, comp: u.ask.comp === "E" ? "S" : "E" },
});
const distinct = (c: Case, uses: readonly Use[]) => {
  const seen = new Set<string>();
  return uses.filter((u) => {
    const k = keyOfUse(c, u);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
/** The three stores of a case over the given uses, as in labOf: fresh coverage of each committed answer. */
function labFor(c: Case, uses: readonly Use[], withhold: ReadonlySet<string> = new Set()): Lab {
  const stores: Record<Component, ReturnType<typeof store>> = { C: store(), E: store(), S: store() };
  const evidence = new Map();
  const answers = new Map();
  for (const u of distinct(c, uses)) {
    const k = keyOfUse(c, u);
    const q = qOf(c, u.ask);
    const a = answerOf(c, u.ask);
    const ev = fresh(q, a.resp);
    evidence.set(k, ev);
    answers.set(k, a);
    const s = stores[u.ask.comp];
    s.pins.set(q, () => [pinOf(K, J, sha(ev.o))]);
    s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
    s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
    const w = withhold.has(k);
    s.answers.set(q, () => ({ response: w ? null : unhex(a.resp), candidates: w ? [] : a.candidates.map((y) => BODIES[y]!) }));
  }
  return { c, ...stores, evidence, answers };
}
/** Callback batches in use order: one per read site; at a correction one per incoming key (C: one use, tools: two). */
function callsFor(lab: Lab, uses: readonly Use[]): Call[] {
  const batches: Use[][] = [];
  for (const u of uses) {
    const last = batches[batches.length - 1];
    const correction = u.site === 11 || u.site === 37;
    const per = u.ask.comp === "C" ? 1 : 2;
    if (last !== undefined && last[0]!.site === u.site && (!correction || last.length < per)) last.push(u);
    else batches.push([u]);
  }
  const seen = new Set<string>();
  return batches.flatMap((b) => callsOf(lab, b.filter((u) => {
    const k = keyOfUse(lab.c, u);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  })));
}
const tableOf = (lab: Lab, log: Call[], guard: () => void = () => {}) =>
  (["C", "E", "S"] as const).map((comp) => declared(guarded(column(comp, coords(lab.c, comp), lab[comp], log), guard)));
const argsOf = (): [string, Value][] => [["entity", value(ENTITY_ARG)], ["dest", value(DEST_ARG)], ["curator", value(CURATOR_ARG)]];

/** The eleven decisions of Connect or Loose with an output selected, in binding-walk order. */
const DECISIONS = (pin: string, labels: readonly string[], level: "answer" | "candidates" | null, candidates: readonly string[] = []): Decision[] => {
  const all = [0, 1, 2].map(() => ({ slot: 0, columns: [0] }));
  const tools = [0, 1, 2].map(() => ({ slot: 1, columns: [1, 2] }));
  return [
    level === null ? { kind: "execution", path: [], pin, selection: [...labels] } : { kind: "execution", path: [], pin, selection: [...labels], level, candidates: [...candidates] },
    { kind: "slot", path: [], ordinal: 0, columns: [0], parents: null },
    { kind: "slot", path: [], ordinal: 1, columns: [1, 2], parents: null },
    { kind: "key", path: [], ordinal: 3, slot: 0, columns: [0] },
    { kind: "key", path: [], ordinal: 5, slot: 0, columns: [0] },
    { kind: "key", path: [], ordinal: 6, slot: 0, columns: [0] },
    { kind: "correction", path: [], ordinal: 11, slots: all },
    { kind: "key", path: [], ordinal: 12, slot: 0, columns: [0] },
    { kind: "key", path: [], ordinal: 27, slot: 1, columns: [1, 2] },
    { kind: "key", path: [], ordinal: 30, slot: 1, columns: [1, 2] },
    { kind: "correction", path: [], ordinal: 37, slots: tools },
  ];
};

interface Go {
  graph: ProgramGraph;
  reversed?: boolean;
  lab: Lab;
  labels?: readonly string[];
  candidates?: readonly string[];
  level?: "answer" | "candidates";
  log?: Call[];
  decide?: (d: Decision) => boolean | undefined;
  meter?: ProgramWork;
  guard?: () => void;
}
const go = (o: Go): ObservedResult => runProgramObserved(o.graph, argsOf(), o.labels ?? ["answer"], o.level ?? "candidates", null,
  tableOf(o.lab, o.log ?? [], o.guard), bindOf(undefined, o.reversed), [], o.decide ?? (() => true), o.candidates ?? ["contributors"], o.meter);
const ok = (r: ObservedResult) => {
  assert.ok(r.ok, `observed run succeeds: ${r.ok ? "" : `${r.reason} ${JSON.stringify(r.site)}`}`);
  return r;
};
const enc = (v: Value) => hex(encodeValue(v).bytes);
const fields = (obs: Observation, rec: "answer" | "candidates") =>
  Array.from({ length: observationFields(obs, rec) }, (_, i) => [observationField(obs, rec, i).label, enc(observationField(obs, rec, i).value)]);
/** An oracle: each input must be the next listed decision. */
const oracle = (expected: readonly Decision[]) => {
  const seen: Decision[] = [];
  return {
    seen,
    decide: (d: Decision) => {
      assert.deepEqual(d, expected[seen.length], `decision ${seen.length}`);
      seen.push(d);
      return true;
    },
  };
};
/** The (component, request) of every use of a shared run, in order. */
const usedKeys = (run: ProgramRun) => {
  const shared = runShared(run);
  return Array.from({ length: sharedUseCount(shared) }, (_, u) => {
    const f = sharedEntryFields(shared, sharedUse(shared, u).entry);
    return `${f.name}:${hex(encodeRequest(f.request))}`;
  });
};

describe("observation §8, by hand", () => {
  test("Loose: Connect with the field term removed at 33, 5,704 octets and the published SHA-256", () => {
    assert.equal(hex(CONNECT_BYTES.subarray(SPAN_33[0], SPAN_33[1])), clean(CONNECT_33), "the hand encoding of Connect's 33");
    assert.deepEqual([unhex(LOOSE).length, sha(LOOSE)], [5704, PIN_LOOSE]);
    assert.deepEqual([CONNECT_BYTES.length, sha(CONNECT)], [5779, PIN_CONNECT]);
  });
  test("the typed values and digests of §8", () => {
    const check = (h: string, [n, d]: [number, string], what: string) => assert.deepEqual([unhex(h).length, sha(h)], [n, d], what);
    check(answer(CONNECT_05), [110, "59498728bd2c2a7f1c0d93472c18a3a0606dd298256b4db8ca33ad4c9af2f980"], "answer, Connect at 05");
    check(answer(LOOSE_01), [110, "59498728bd2c2a7f1c0d93472c18a3a0606dd298256b4db8ca33ad4c9af2f980"], "answer, Loose at 01");
    check(contributors(CONNECT_05), [387, "ccd8faedc0ab0629c52dc218dd62043d5dbf8a0accab69ffcdc9e8709ddb7772"], "contributors, Connect");
    check(contributors(LOOSE_01), [387, "0177e9526ee6b0890bed478ecc37038af039e4062abb1e5582b3127d38051fde"], "contributors, Loose");
    check(answer(LOOSE_05), [110, "bce9604245dbbe7c7500d21594f954f2f33c296b4a6b6ff5444f67328848fa05"], "answer, Loose on 05");
    check(contributors(LOOSE_05), [567, "0f9465fb9be819307bd274cd38ed25757c48ab18f12cb384892711ac40b086e7"], "contributors, Loose on 05");
    // Connect at 01: the published m,n rows.
    check(answer(CONNECT_01), PUBLISHED_RESULTS["m,n"]!.answer, "answer, Connect at 01");
    check(contributors(CONNECT_01), PUBLISHED_RESULTS["m,n"]!.contributors, "contributors, Connect at 01");
    // Read the rows at positions 0–2: mapping and source of each, as §8's table.
    assert.deepEqual(ordered(CONNECT_05).map((r) => `${r.mapping},${r.source}`), ["m,e", "p,e", "n,s"]);
    assert.deepEqual(ordered(LOOSE_01).map((r) => `${r.mapping},${r.source}`), ["m,b", "m,e", "n,s"]);
  });
  test("the questions: Loose 23 at 01 and 27 at 05; Connect 25 at 05; my batches reproduce the fixture's calls", () => {
    assert.equal(distinct(CASE["01"], looseUses(CASE["01"])).length, 23);
    assert.equal(distinct(CASE["05"], usesOf(CASE["05"])).length, 25);
    assert.equal(distinct(CASE["05"], looseUses(CASE["05"])).length, 27);
    assert.equal(distinct(CASE["01"], usesOf(CASE["01"])).length, 21);
    // Connect at 05 adds body, proof, incoming negates and pointers of p to the 21 of 01.
    const extra = distinct(CASE["05"], usesOf(CASE["05"])).map((u) => `${u.ask.comp}:${u.ask.index}:${u.ask.ref ?? u.ask.target}`)
      .filter((k) => !distinct(CASE["01"], usesOf(CASE["01"])).some((u) => `${u.ask.comp}:${u.ask.index}:${u.ask.ref ?? u.ask.target}` === k));
    assert.deepEqual(extra, ["C:body:p", "C:proof:p", `C:incoming:${at("C", I("p")).target}`, "C:pointers:p"]);
    // Independent batching of the Connect uses gives the fixture's callbacks.
    for (const name of ["01", "05"] as const) {
      const lab = labOf(CASE[name]);
      assert.deepEqual(callsFor(lab, usesOf(CASE[name])), allCallsOf(lab), name);
    }
  });
});

describe("observation §8: Connect at 05 and Loose at 01", () => {
  const RUNS = {
    connect: { graph: CONNECT_GRAPH, pin: PIN_CONNECT, c: CASE["05"], uses: () => usesOf(CASE["05"]), rows: CONNECT_05 },
    loose: { graph: LOOSE_GRAPH, pin: PIN_LOOSE, c: CASE["01"], uses: () => looseUses(CASE["01"]), rows: LOOSE_01 },
  } as const;
  type Who = keyof typeof RUNS;
  const observed = (who: Who, o: Partial<Go> = {}) => {
    const x = RUNS[who];
    const lab = o.lab ?? labFor(x.c, x.uses());
    return { lab, r: go({ graph: x.graph(), lab, ...o }) };
  };

  test("both readers: count 3 and values {block, ship}; exact decisions, requests and uses; 40 instructions", () => {
    for (const who of ["connect", "loose"] as const) {
      for (const level of ["answer", "candidates"] as const) {
        const x = RUNS[who];
        const log: Call[] = [];
        const o = oracle(DECISIONS(x.pin, ["answer"], level, ["contributors"]));
        const meter = new ProgramWork();
        const { lab, r } = observed(who, { log, decide: o.decide, meter, level });
        const run = ok(r);
        assert.equal(o.seen.length, 11);
        assert.deepEqual(fields(run.observation, "answer"), [["answer", clean(answer(x.rows))]], who);
        if (level === "candidates") assert.deepEqual(fields(run.observation, "candidates"), [["contributors", clean(contributors(x.rows))]], who);
        else assert.equal(observationForm(run.observation), "answer");
        assert.deepEqual(log, callsFor(lab, x.uses()), `${who}: the full ordered requests`);
        assert.deepEqual(usedKeys(run.run), x.uses().map((u) => keyOfUse(x.c, u)), `${who}: the full ordered uses`);
        assert.equal(meter.executed, 40);
        // The local run's results are just the answer; the candidate is the contributors export at 38.
        assert.deepEqual(runResults(run.run).map((y) => y.label), ["answer"]);
        const k = runCandidate(run.run, 0);
        assert.deepEqual([k.label, k.output, k.operand], ["contributors", 1, { kind: "instruction", instruction: 38, label: "rows" }]);
        assert.equal(enc(k.value), clean(contributors(x.rows)));
      }
    }
  });

  test("both catalogs with Support first: the tool order changes uses, never the observed records", () => {
    for (const c of [CASE["01"], CASE["05"]]) {
      for (const loose of [false, true]) {
        const normal = loose ? looseUses(c) : usesOf(c);
        const reversed = supportFirst(normal);
        const graph = loose ? LOOSE_GRAPH() : CONNECT_GRAPH();
        const log: Call[] = [];
        const lab = labFor(c, normal);
        const run = ok(go({ graph, lab, log, reversed: true }));
        const rows = c === CASE["01"] ? (loose ? LOOSE_01 : CONNECT_01) : (loose ? LOOSE_05 : CONNECT_05);
        assert.deepEqual(fields(run.observation, "answer"), [["answer", clean(answer(rows))]]);
        assert.deepEqual(fields(run.observation, "candidates"), [["contributors", clean(contributors(rows))]]);
        assert.deepEqual(log, callsFor(lab, reversed));
        assert.deepEqual(usedKeys(run.run), reversed.map((u) => keyOfUse(c, u)));
        assert.deepEqual(contributorsAt(op(run.run, 27).read!, 3), [{ demand: 0, row: 0 }]);
      }
    }
  });

  test("equal at Answer, different at Candidates, equal again after projection; unavailable below the level", () => {
    const c = ok(observed("connect").r).observation;
    const l = ok(observed("loose").r).observation;
    assert.equal(compareObservations(c, l, "answer"), "equal");
    assert.equal(compareObservations(c, l, "candidates"), "different");
    assert.equal(compareObservations(projectObservation(c), projectObservation(l), "answer"), "equal");
    assert.equal(compareObservations(projectObservation(c), l, "candidates"), "unavailable");
    assert.equal(compareObservations(c, projectObservation(l), "candidates"), "unavailable");
    const ca = ok(observed("connect", { level: "answer" }).r).observation;
    assert.equal(compareObservations(ca, l, "candidates"), "unavailable");
    assert.equal(compareObservations(ca, l, "answer"), "equal");
    // With no designation on either side the two Candidates observations agree too.
    const c0 = ok(observed("connect", { candidates: [] }).r).observation;
    const l0 = ok(observed("loose", { candidates: [] }).r).observation;
    assert.equal(compareObservations(c0, l0, "candidates"), "equal");
    assert.equal(compareObservations(c0, c, "candidates"), "different", "an empty candidate record is not a designated relation");
    assert.equal(compareObservations(c0, c, "answer"), "equal");
  });

  test("the old run, no designation and a valid designation: the same results, requests and execution work", () => {
    for (const who of ["connect", "loose"] as const) {
      const x = RUNS[who];
      const lab = labFor(x.c, x.uses());
      const oldLog: Call[] = [];
      const old = new ProgramWork();
      const r0 = runProgramContext(x.graph(), argsOf(), ["answer"], null, tableOf(lab, oldLog), bindOf(), [], () => true, old);
      assert.ok(r0.ok);
      for (const level of ["answer", "candidates"] as const) {
        for (const candidates of [[], ["contributors"]]) {
          const log: Call[] = [];
          const meter = new ProgramWork();
          const run = ok(go({ graph: x.graph(), lab, log, meter, level, candidates }));
          assert.deepEqual(runResults(run.run).map((y) => enc(y.value)), runResults(r0.run).map((y) => enc(y.value)));
          assert.deepEqual(log, oldLog);
          const a = meter.toJSON() as Record<string, unknown>;
          const b = old.toJSON() as Record<string, unknown>;
          for (const key of Object.keys(b)) {
            if (key === "designations" || key === "exposedFields" || key === "parameterMarks") continue;
            assert.deepEqual(a[key], b[key], `${who} ${level} ${candidates}: ${key}`);
          }
          assert.deepEqual([meter.designations, meter.exposedFields], [candidates.length, 1 + (level === "candidates" ? candidates.length : 0)]);
        }
      }
    }
  });

  test("contributors alone: both skip 0 and 39; designating answer is invalid-binding at the root before access; both as answers differ", () => {
    for (const who of ["connect", "loose"] as const) {
      const meter = new ProgramWork();
      const run = ok(observed(who, { labels: ["contributors"], candidates: [], meter }).r);
      assert.equal(meter.executed, 38);
      assert.equal(runInstanceInstruction(run.run, 0, 0).executed, false);
      assert.equal(runInstanceInstruction(run.run, 0, 39).executed, false);
      const log: Call[] = [];
      const seen: Decision[] = [];
      const r = observed(who, { labels: ["contributors"], candidates: ["answer"], log, decide: (d) => (seen.push(d), true) }).r;
      assert.deepEqual([r.ok, r.ok ? null : r.reason, r.ok ? null : r.site], [false, "invalid-binding", []]);
      assert.deepEqual([log, seen.length], [[], 1]);
    }
    const both = (who: Who) => ok(observed(who, { labels: ["answer", "contributors"], candidates: [] }).r).observation;
    assert.equal(compareObservations(both("connect"), both("loose"), "answer"), "different");
  });

  test("withhold either additional I(b) from Loose: incomplete at 37 even at Answer with no designation; the refusals agree; neither is zero contributors", () => {
    const c = CASE["01"];
    const refusals: Observation[] = [];
    for (const comp of ["E", "S"] as const) {
      for (const [level, candidates] of [["answer", []], ["candidates", ["contributors"]]] as const) {
        const lab = labFor(c, looseUses(c), new Set([keyOfUse(c, { site: 37, ask: at(comp, I("b")) })]));
        for (const reversed of [false, true]) {
          const log: Call[] = [];
          const r = go({ graph: LOOSE_GRAPH(), lab, level, candidates, reversed, log });
          assert.deepEqual([r.ok, r.ok ? null : r.reason, r.ok ? null : r.site], [false, "incomplete", [["instructions", 37]]], `${comp} ${level}`);
          // The missing I(b) leaves the other seeds reachable through the end of 37.
          const expected = reversed ? supportFirst(looseUses(c)) : looseUses(c);
          assert.deepEqual(log, callsFor(lab, expected));
          refusals.push(r.observation);
        }
      }
    }
    for (const a of refusals) for (const b of refusals) for (const level of ["answer", "candidates"] as const) assert.equal(compareObservations(a, b, level), "equal");
    // Connect at 03: a success with count zero and an empty contributor relation.
    const lab3 = labOf(CASE["03"]);
    const zero = ok(go({ graph: CONNECT_GRAPH(), lab: lab3 })).observation;
    assert.deepEqual(fields(zero, "answer"), [["answer", clean(answer([]))]]);
    assert.deepEqual(fields(zero, "candidates"), [["contributors", clean(contributors([]))]]);
    const none = ok(go({ graph: CONNECT_GRAPH(), lab: labOf(CASE["03"]), candidates: [] })).observation;
    assert.equal(compareObservations(zero, none, "candidates"), "different");
    assert.equal(compareObservations(zero, none, "answer"), "equal");
    for (const level of ["answer", "candidates"] as const) {
      assert.equal(compareObservations(refusals[0]!, zero, level), "different");
      assert.equal(compareObservations(refusals[0]!, none, level), "different");
    }
  });

  test("controls: Connect on 01 counts 2; Loose on 05 admits b under m and p, counts 5 and asks 27 questions", () => {
    const c1 = ok(go({ graph: CONNECT_GRAPH(), lab: labOf(CASE["01"]) })).observation;
    assert.deepEqual(fields(c1, "answer"), [["answer", clean(answer(CONNECT_01))]]);
    const c = CASE["05"];
    const lab = labFor(c, looseUses(c));
    const log: Call[] = [];
    const l5 = ok(go({ graph: LOOSE_GRAPH(), lab, log }));
    assert.deepEqual(fields(l5.observation, "answer"), [["answer", clean(answer(LOOSE_05))]]);
    assert.deepEqual(fields(l5.observation, "candidates"), [["contributors", clean(contributors(LOOSE_05))]]);
    assert.deepEqual(log, callsFor(lab, looseUses(c)));
    assert.equal(new Set(log.filter((y) => y.kind === "answer").map((y) => `${y.route}:${y.arg}`)).size, 27);
    // The diagonal: Connect at 01 and Loose at 05 differ at Answer from each other and from the pair above.
    const l1 = ok(observed("loose").r).observation;
    const c5 = ok(observed("connect").r).observation;
    for (const [a, b] of [[c1, l5.observation], [c1, c5], [l5.observation, l1]] as const) assert.equal(compareObservations(a, b, "answer"), "different");
  });
});

// ---------------------------------------------------------------------------------------------
// Trace after success, every route and decision armed

const op = (run: ProgramRun, k: number) => {
  const x = runInstanceInstruction(run, 0, k);
  assert.ok(x.executed, `instruction ${k} ran`);
  return x;
};
const responseOf = (d: ReturnType<typeof sharedEntryFields>["demand"]) => {
  assert.equal(d.mode, "strict");
  return (d as Extract<typeof d, { mode: "strict" }>).response;
};

/** The operand rows behind row `row` of instruction k, by its own links; reads, corrections, values and summaries end a path. */
function back(run: ProgramRun, k: number, row: number): [k: number, row: number][] {
  const f = programInstruction(runPlan(run), k);
  if (f.operation === "read" || f.operation === "correct" || f.operation === "values" || f.operation === "summarize") return [];
  const ran = op(run, k).operation!;
  const links = ran.links();
  const operand = (i: number) => f.operands[i]!;
  const step: [number, number][] = [];
  switch (links.kind) {
    case "where": step.push([0, links.kept[row]!]); break;
    case "project": for (const r of links.contributors[row]!) step.push([0, r]); break;
    case "match": {
      const left = links.kept[row]!;
      step.push([0, left]);
      const g = links.groups[left];
      if (g !== null && g !== undefined) for (const r of ran.group(g)) step.push([1, r]);
      break;
    }
    case "join": step.push([0, links.pairs[row]![0]], [1, links.pairs[row]![1]]); break;
    case "expand": step.push([0, links.sources[row]![0]]); break;
    default: throw new Error(`unexpected ${links.kind}`);
  }
  return step.flatMap(([i, r]) => {
    const o = operand(i);
    return o.kind === "parameter" ? [] : [[o.instruction, r] as [number, number]];
  });
}
/** Every read row reached backwards from (k, row), by instruction. */
function readsBehind(run: ProgramRun, k: number, row: number): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>();
  const todo: [number, number][] = [[k, row]];
  const seen = new Set<string>();
  while (todo.length > 0) {
    const [i, r] = todo.pop()!;
    const key = `${i}/${r}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (programInstruction(runPlan(run), i).operation === "read") {
      if (!out.has(i)) out.set(i, new Set());
      out.get(i)!.add(r);
      continue;
    }
    todo.push(...back(run, i, r));
  }
  return out;
}
/** A field of row r of a relation, from its inspected input: names in record order. */
const rowField = (v: Value, r: number, ...path: string[]): ValueInput => {
  let x: ValueInput = (inspectValue(v).value as ValueInput[])[r]!;
  for (const name of path) x = (x as [string, ValueInput][]).find(([n]) => n === name)![1];
  return x;
};
const STEPS = [3, 5, 6, 11, 12, 27, 30, 37];
const stepOf = (k: number) => STEPS.indexOf(k);
/** The shared entry, request and component behind row `row` of the read at k. */
function entryOf(run: ProgramRun, k: number, row: number) {
  const links = contributorsAt(op(run, k).read!, row);
  assert.equal(links.length, 1, `one contributor of ${k}/${row}`);
  const { demand, row: responseRow } = links[0]!;
  const shared = runShared(run);
  const entry = sharedEntry(shared, stepOf(k), "read", demand);
  // Both directions: the entry lists this use among its uses.
  assert.ok(sharedUses(shared, entry).some((u) => u.step === stepOf(k) && u.kind === "read" && u.demand === demand), `the entry of ${k}/${row} lists its use`);
  assert.equal(runStepInstruction(run, stepOf(k)), k);
  const fields2 = sharedEntryFields(shared, entry);
  return { entry, name: fields2.name, request: hex(encodeRequest(fields2.request)), demand: fields2.demand, responseRow };
}

describe("observation §8: follow the records behind ship", () => {
  function armed(graph: ProgramGraph, lab: Lab) {
    let on = false;
    const guard = () => { if (on) throw new Error("an armed route or decision was called"); };
    const r = ok(go({ graph, lab, guard, decide: () => { guard(); return true; } }));
    on = true;
    return r;
  }
  /** The two branches behind one contributor row at 38: the tool pointer of its source and the dictionary row of its mapping. */
  function branches(run: ProgramRun, contributor: number) {
    // 38 keeps 35's rows; 35 projects 34's; 34 expands 33's; 33 pairs others (32) with the dictionary (25).
    const [k35] = back(run, 38, contributor).filter(([k]) => k === 35);
    const [k34] = back(run, 35, k35![1]);
    const [k33] = back(run, 34, k34![1]);
    const [others, dictionary] = back(run, 33, k33![1]);
    assert.deepEqual([others![0], dictionary![0]], [32, 25]);
    // others → 32 → 31: the value pointer at 30 on the right.
    const [k31] = back(run, 32, others![1]);
    const [, pointer] = back(run, 31, k31![1]);
    assert.equal(pointer![0], 30);
    return { pointer: pointer![1], dictionary: dictionary![1], others: others![1], associated: k33![1] };
  }
  /** The mapping whose pointers built a dictionary row: every read-12 row behind it comes from one entry, pointers(y) in C. */
  function mappingOf(run: ProgramRun, lab: Lab, dictionary: number): string {
    const behind = readsBehind(run, 25, dictionary);
    const rows = [...behind.get(12)!];
    const requests = new Set(rows.map((r) => entryOf(run, 12, r).request));
    assert.equal(requests.size, 1, "one mapping's pointers");
    const [q] = requests;
    const ys = Object.keys(REFS).filter((y) => qOf(lab.c, at("C", F("pointers", y))) === q);
    assert.equal(ys.length, 1);
    return ys[0]!;
  }

  test("Connect at 05: both producers of ship reach e's one value pointer and the separate mappings m and p, each with its own proof match", () => {
    const lab = labOf(CASE["05"]);
    const { run } = armed(CONNECT_GRAPH(), lab);
    const sum = op(run, 39).summary!;
    const f39 = programInstruction(runPlan(run), 39);
    assert.deepEqual(f39.operands[1], { kind: "instruction", instruction: 38, label: "rows" });
    // ship is element 1 of values; its producers are contributor rows 0 and 1.
    const producers = sum.producers(0, 0, 1);
    assert.deepEqual(producers, [0, 1]);
    const seen = producers.map((p) => {
      const b = branches(run, p);
      const tool = entryOf(run, 30, b.pointer);
      assert.deepEqual([tool.name, tool.request], ["E", qOf(lab.c, at("E", F("pointers", "e")))]);
      const ev = rowEvidence(responseOf(tool.demand), tool.responseRow);
      assert.deepEqual([hex(ev.ref), ev.position, hex(ev.body)], [REFS.e, 1, hex(BODIES.e!)]);
      assert.deepEqual(rowField(op(run, 30).value!, b.pointer, "value", "role"), { kind: "text", value: "status" });
      // The receipt and observation of e's pointers answer.
      const evidence = lab.evidence.get(keyOfUse(lab.c, { site: 30, ask: at("E", F("pointers", "e")) }))!;
      const issuer = inspectCoverage(tool.demand.coverage).issuers[0]!;
      assert.deepEqual([issuer.observation.bytes, issuer.observation.proofs, issuer.receipt!.bytes, issuer.receipt!.proofs], [evidence.o, [evidence.po], evidence.z, [evidence.pz]]);
      return { pointer: b.pointer, entry: tool.entry, mapping: mappingOf(run, lab, b.dictionary), dictionary: b.dictionary };
    });
    // One value pointer, one entry; two dictionary rows of two different mappings.
    assert.deepEqual([seen[0]!.pointer, seen[0]!.entry], [seen[1]!.pointer, seen[1]!.entry]);
    assert.deepEqual(seen.map((s) => s.mapping), ["m", "p"]);
    assert.notEqual(seen[0]!.dictionary, seen[1]!.dictionary);
    // The proof match at 9: each verified row's body (5) and its J proof (6), with receipt and observation.
    const mappings = runCorrection(run, 0, 11);
    assert.ok(mappings.executed);
    const standing = inspectStanding(correctionStanding(mappings.correction));
    assert.equal(standing.pairs, 0);
    assert.equal(enc(standing.survivors), enc(standing.candidates));
    assert.equal(enc(standing.candidates), enc(op(run, 10).value!));
    for (const { mapping: y, dictionary } of seen) {
      // One catalog column. Each pointer demand gives the key position in survivors.
      // Every mapping stands at 05, so these positions also index the input to 11.
      const positions = new Set([...readsBehind(run, 25, dictionary).get(12)!].map((r) =>
        contributorsAt(op(run, 12).read!, r)[0]!.demand));
      assert.equal(positions.size, 1);
      const [seed] = positions;
      const reads = readsBehind(run, 10, seed!);
      const bodies = [...reads.get(5)!].map((r) => entryOf(run, 5, r));
      assert.deepEqual(bodies.map((b) => b.request), [qOf(lab.c, at("C", F("body", y)))]);
      const proofs = [...reads.get(6)!].map((r) => entryOf(run, 6, r));
      assert.equal(proofs.length, 1);
      const p = proofs[0]!;
      assert.equal(p.request, qOf(lab.c, at("C", F("proof", y))));
      const ev = rowEvidence(responseOf(p.demand), p.responseRow);
      assert.deepEqual([hex(ev.ref), hex(ev.proof!)], [REFS[y], proofBy("J", BODIES[y]!)]);
      const evidence = lab.evidence.get(keyOfUse(lab.c, { site: 6, ask: at("C", F("proof", y)) }))!;
      const issuer = inspectCoverage(p.demand.coverage).issuers[0]!;
      assert.deepEqual([issuer.observation.bytes, issuer.receipt!.bytes], [evidence.o, evidence.z]);
    }
  });

  test("Loose at 01: b enters at 33 under m; the candidate rows name sources b and e, and only the local trace shows b's verdict role against m's status", () => {
    const c = CASE["01"];
    const lab = labFor(c, looseUses(c));
    const loose = armed(LOOSE_GRAPH(), lab);
    const connect = armed(CONNECT_GRAPH(), labOf(c));
    // Where b enters: others rows b, e, s; Connect misses b at 33, Loose joins it to m.
    assert.deepEqual(op(connect.run, 33).operation!.links(), { kind: "join", groups: [null, 0, 1], pairs: [[1, 0], [2, 1]] });
    assert.deepEqual(op(loose.run, 33).operation!.links(), { kind: "join", groups: [0, 0, 1], pairs: [[0, 0], [1, 0], [2, 1]] });
    // The recipient's view: the contributor rows name m with b and m with e.
    const k = runCandidate(loose.run, 0);
    assert.deepEqual([0, 1, 2].map((r) => [hex((rowField(k.value, r, "mapping") as { address: Uint8Array }).address), hex((rowField(k.value, r, "source") as { address: Uint8Array }).address)]),
      [[REFS.m, REFS.b], [REFS.m, REFS.e], [REFS.n, REFS.s]]);
    // The local trace: both ship producers; b's value pointer has role verdict, e's status; m's dictionary row asks for status.
    const sum = op(loose.run, 39).summary!;
    assert.deepEqual(sum.producers(0, 0, 1), [0, 1]);
    const pointers = op(loose.run, 30).value!;
    const dict = op(loose.run, 25).value!;
    const roles = [0, 1].map((p) => {
      const b = branches(loose.run, p);
      const tool = entryOf(loose.run, 30, b.pointer);
      const source = Object.keys(REFS).find((y) => tool.request === qOf(c, at("E", F("pointers", y))))!;
      return {
        source, mapping: mappingOf(loose.run, lab, b.dictionary),
        role: (rowField(pointers, b.pointer, "value", "role") as { value: string }).value,
        field: rowField(dict, b.dictionary, "field"),
      };
    });
    assert.deepEqual(roles.map((x2) => [x2.source, x2.mapping, x2.role]), [["b", "m", "verdict"], ["e", "m", "status"]]);
    assert.deepEqual(roles[0]!.field, roles[1]!.field, "one dictionary row for both: m's value role");
    assert.deepEqual(roles[0]!.field, { kind: "text", value: "status" });
    // At 37 Loose asks I(b) first; both tools answered empty.
    const corr = runCorrection(loose.run, 0, 37);
    assert.ok(corr.executed);
    assert.deepEqual(correctionMisses(corr.correction), [0, 1, 2, 3, 4, 5]);
    for (const [d, component] of (["E", "S"] as const).entries()) {
      const shared = runShared(loose.run);
      const e = sharedEntry(shared, stepOf(37), "incoming", d);
      const f = sharedEntryFields(shared, e);
      assert.deepEqual([f.name, hex(encodeRequest(f.request))], [component, qOf(c, at(component, I("b")))]);
    }
  });
});
