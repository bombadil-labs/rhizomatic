// The Loose program of observation §8 and the shared run helpers of slice 4.1's two-tool tests,
// moved unchanged from ./observed-tools.test.ts so that slice 4.2 can run the same cases. Every
// expected value is derived by hand from vectors/alg2/two-tools.md, observations.md §8 and
// ./connect-fixture.ts; the witness is never consulted for an expected value.

import assert from "node:assert/strict";
import { correctionMisses, correctionStanding } from "../src/correct.ts";
import { inspectStanding } from "../src/standing.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { encodeRequest } from "../src/request.ts";
import { rowEvidence } from "../src/response.ts";
import { sharedEntry, sharedEntryFields, sharedUse, sharedUseCount, sharedUses } from "../src/shared.ts";
import { contributorsAt } from "../src/strict.ts";
import { inspectValue, type Value, type ValueInput } from "../src/value.ts";
import {
  programInstruction, ProgramWork, runCandidate, runCorrection, runInstanceInstruction, runPlan, runProgramContext, runProgramObserved, runResults,
  runShared, runStepInstruction,
  type Decision, type ObservedResult, type ProgramGraph, type ProgramRun,
} from "../src/program.ts";
import { compareObservations, observationField, observationFields, observationForm, projectObservation, type Observation } from "../src/observation.ts";
import type { Inputs } from "./produce-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arrayItems } from "./computed-fixture.ts";
import { fresh } from "./computed-fixture.ts";
import { hd } from "./hand.ts";
import { column, opd, pinOf, standalone, store, X } from "./policy-fixture.ts";
import { graphOf, lazyValue, value } from "./restrictions-helpers.ts";
import { declared, guarded } from "./threshold-fixture.ts";
import {
  allCallsOf, answerOf, ANSWER_T, ar, at, BODIES, bindOf, bs, callsOf, CASE, clean, CONNECT, CONNECT_BYTES, CONTRIBUTORS_T, coords, CURATOR_ARG,
  DEST_ARG, ENTITY_ARG, F, hex, I, J, K, keyOfUse, labOf, proofBy, PUBLISHED_RESULTS, qOf, REFS, sha, tx, unhex, usesOf, utf8,
  type Call, type Case, type Component, type Lab, type Use,
} from "./connect-fixture.ts";
import { enc } from "./helpers/values.ts";
export { opd } from "./policy-fixture.ts";
export { enc } from "./helpers/values.ts";

// ---------------------------------------------------------------------------------------------
// Loose, by hand

export const LEFT = (f: string) => X.field(X.field(X.field(X.row, "left"), "value"), f);
export const RIGHT = (f: string) => X.field(X.field(X.field(X.row, "right"), "value"), f);
/** Instruction 33 of Connect, re-encoded by hand: the join on (context, field, role). */
export const CONNECT_33 = ar(tx("associated"), ar(tx("join"), opd("others", "rows"), opd("dictionary", "rows"),
  X.record(["context", LEFT("context")], ["field", RIGHT("role")], ["role", LEFT("role")]),
  X.record(["context", X.field(X.row, "context")], ["field", X.field(X.row, "field")], ["role", X.field(X.row, "role")])));
/** Loose's instruction 33: the named field `field` and its term removed from both key expressions. */
export const LOOSE_33 = ar(tx("associated"), ar(tx("join"), opd("others", "rows"), opd("dictionary", "rows"),
  X.record(["context", LEFT("context")], ["role", LEFT("role")]),
  X.record(["context", X.field(X.row, "context")], ["role", X.field(X.row, "role")])));
export const SPAN_33 = (() => {
  const root = arrayItems(CONNECT_BYTES, 0);
  return arrayItems(CONNECT_BYTES, root.items[6]![0]).items[33]!;
})();
export const LOOSE = hex(CONNECT_BYTES.subarray(0, SPAN_33[0])) + clean(LOOSE_33) + hex(CONNECT_BYTES.subarray(SPAN_33[1]));
export const PIN_CONNECT = "80b14c1fd2a8dd55e2aefae4e33acc070e456c4079ff59a9d0097a384a547a34";
export const PIN_LOOSE = "7e58d33a9f03a14566dc882e57583590f1f7016f77c912c55b476af71b43511a";
export const CONNECT_GRAPH = lazyValue((): ProgramGraph => graphOf(CONNECT, []));
export const LOOSE_GRAPH = lazyValue((): ProgramGraph => graphOf(LOOSE, []));

// Contributors (two-tools §2) in field order destination, filingPosition, mapping, root, source,
// value, valuePosition: by filing position, then mapping Ref, then source Ref.
export interface Row { readonly mapping: string; readonly source: string }
export const VALUE_OF: Record<string, { value: string; filing: number; at: number }> = {
  m: { value: "ship", filing: 0, at: 1 }, p: { value: "ship", filing: 0, at: 1 }, n: { value: "block", filing: 1, at: 0 },
};
export const num = (n: number) => ar(hd(0, n), "01");
export const ordered = (rows: readonly Row[]) => rows.slice().sort((a, b) =>
  VALUE_OF[a.mapping]!.filing - VALUE_OF[b.mapping]!.filing || (REFS[a.mapping]! < REFS[b.mapping]! ? -1 : REFS[a.mapping]! > REFS[b.mapping]! ? 1 : 0)
  || (REFS[a.source]! < REFS[b.source]! ? -1 : 1));
export const contributors = (rows: readonly Row[]) => standalone(CONTRIBUTORS_T, ar(...ordered(rows).map((r) => {
  const v = VALUE_OF[r.mapping]!;
  return ar(bs(utf8("release")), num(v.filing), bs(REFS[r.mapping]!), bs(utf8("R")), bs(REFS[r.source]!), tx(v.value), num(v.at));
})));
export const answer = (rows: readonly Row[]) => {
  const values = [...new Set(rows.map((r) => VALUE_OF[r.mapping]!.value))].sort();
  return standalone(ANSWER_T, ar(ar(num(rows.length), ar(bs(utf8("release")), bs(utf8("R"))), ar(...values.map(tx)))));
};
export const R = (mapping: string, source: string): Row => ({ mapping, source });
export const CONNECT_05 = [R("m", "e"), R("p", "e"), R("n", "s")];
export const CONNECT_01 = [R("m", "e"), R("n", "s")];
export const LOOSE_01 = [R("m", "b"), R("m", "e"), R("n", "s")];
export const LOOSE_05 = [R("m", "b"), R("m", "e"), R("p", "b"), R("p", "e"), R("n", "s")];

/** The uses of Loose: Connect's, with I(b) asked first at 37 in E then S (b precedes e and s in Ref order). */
export const looseUses = (c: Case): Use[] => {
  const u = usesOf(c);
  const before = u.filter((x) => x.site !== 37);
  return [...before, { site: 37, ask: at("E", I("b")) }, { site: 37, ask: at("S", I("b")) }, ...u.filter((x) => x.site === 37)];
};
// Each key in tools goes to both columns. Exchange the routes and leave catalog untouched.
export const supportFirst = (uses: readonly Use[]): Use[] => uses.map((u) => u.ask.comp === "C" ? u : {
  site: u.site, ask: { ...u.ask, comp: u.ask.comp === "E" ? "S" : "E" },
});
export const distinct = (c: Case, uses: readonly Use[]) => {
  const seen = new Set<string>();
  return uses.filter((u) => {
    const k = keyOfUse(c, u);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
/** The three stores of a case over the given uses, as in labOf: fresh coverage of each committed answer. */
export function labFor(c: Case, uses: readonly Use[], withhold: ReadonlySet<string> = new Set()): Lab {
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
export function callsFor(lab: Lab, uses: readonly Use[]): Call[] {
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
export const tableOf = (lab: Lab, log: Call[], guard: () => void = () => {}) =>
  (["C", "E", "S"] as const).map((comp) => declared(guarded(column(comp, coords(lab.c, comp), lab[comp], log), guard)));
export const argsOf = (): [string, Value][] => [["entity", value(ENTITY_ARG)], ["dest", value(DEST_ARG)], ["curator", value(CURATOR_ARG)]];

/** The eleven decisions of Connect or Loose with an output selected, in binding-walk order. */
export const DECISIONS = (pin: string, labels: readonly string[], level: "answer" | "candidates" | null, candidates: readonly string[] = []): Decision[] => {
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

export interface Go {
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
export const go = (o: Go): ObservedResult => runProgramObserved(o.graph, argsOf(), o.labels ?? ["answer"], o.level ?? "candidates", null,
  tableOf(o.lab, o.log ?? [], o.guard), bindOf(undefined, o.reversed), [], o.decide ?? (() => true), o.candidates ?? ["contributors"], o.meter);
export const ok = (r: ObservedResult) => {
  assert.ok(r.ok, `observed run succeeds: ${r.ok ? "" : `${r.reason} ${JSON.stringify(r.site)}`}`);
  return r;
};
export const fields = (obs: Observation, rec: "answer" | "candidates") =>
  Array.from({ length: observationFields(obs, rec) }, (_, i) => [observationField(obs, rec, i).label, enc(observationField(obs, rec, i).value)]);
/** An oracle: each input must be the next listed decision. */
export const oracle = (expected: readonly Decision[]) => {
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
export const usedKeys = (run: ProgramRun) => {
  const shared = runShared(run);
  return Array.from({ length: sharedUseCount(shared) }, (_, u) => {
    const f = sharedEntryFields(shared, sharedUse(shared, u).entry);
    return `${f.name}:${hex(encodeRequest(f.request))}`;
  });
};
export const tool = (which: "connect01" | "connect05" | "loose01", withhold: ReadonlySet<string> = new Set()): Inputs => {
  const c = which === "connect05" ? CASE["05"] : CASE["01"];
  const root = which === "loose01" ? LOOSE : CONNECT;
  const uses = () => (which === "loose01" ? looseUses(c) : usesOf(c));
  return {
    selection: () => selectionOf(root, []), args: argsOf, answers: ["answer"], candidates: ["contributors"], level: "replay",
    table: (log) => tableOf(labFor(c, uses(), withhold), log as Call[]), assignments: bindOf(),
  };
};
