// Hand fixtures for slice 4.10 (docs/alg2/4-10-produce-basis.md): Gate of basis §9, built by the
// hand encoder of ./hand.ts and ./policy-fixture.ts and checked against its published length and
// pin, and small helpers that run the Basis entry and read its result. No witness code builds an
// expected value here.

import { ar, sha, tx, unhex, hex } from "./hand.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";

/** A = [13,[14,[["n",1]]]]: a relation of one Number field. */
export const A_T = ar("0d", ar("0e", ar(ar(tx("n"), "01"))));
/** An integer Number over 1, as the payload [n, 1] of 01 §1. */
export const num = (n: number) => ar(n < 24 ? n.toString(16).padStart(2, "0") : "18" + n.toString(16).padStart(2, "0"), "01");
/** A with the given integer rows, ascending. */
export const aPair = (rows: readonly number[]) => ar(A_T, ar(...rows.map((n) => ar(num(n)))));
export const numberPair = (n: number) => ar("01", num(n));
export const boolPair = (b: boolean) => ar("00", b ? "f5" : "f4");

export const GATE = program({
  params: [decl.param("on", "value", "00"), decl.param("a", "relation", A_T), decl.param("limit", "value", "01")],
  instructions: [decl.ins("f", I_.where(opd("a"), X.if(X.param("on"), X.bin("gt", X.field(X.row, "n"), X.param("limit")), X.literal("00", "f5"))))],
  outputs: [decl.out("kept", A_T, opd("f", "rows")), decl.out("input", A_T, opd("a"))],
});
export const GATE_PIN = "3fbab351b658f1a1f9786303bd44b9cab35bcc31a8903dbabb4bf483e9dca485";
export const gateLength = () => unhex(GATE).length;
export const gatePin = () => sha(GATE);
export { hex };

// ---------------------------------------------------------------------------------------------
// Running the entry and checking one produced item against independent expectations

import assert from "node:assert/strict";
import { basisBytes, basisDigest, basisLength, basisRequest, basisRequests, decodeBasis, projectBasis, sameBasis, type BasisItem } from "../src/basis.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import {
  ProgramWork, runDecision, runDecisions, runEntries, runEntry, runProgramObserved, runResults, runSequence, runShared, type Assignment, type ContextColumn,
  type Decision, type ObservedResult, type ProgramRun, type Restriction,
} from "../src/program.ts";
import { sharedEntries, sharedEntryFields, sharedUses } from "../src/shared.ts";
import { selectionGraph, type Selection } from "../src/publication.ts";
import { encodeRequest, requestQuestion, type Request } from "../src/request.ts";
import { demandAt } from "../src/demands.ts";
import { sequenceStep } from "../src/sequence.ts";
import { encodeValuePair, type Value } from "../src/value.ts";
import { linkCount, linkEntry, linkPosition, ProduceWork, runBasis, type RunBasisResult } from "../src/produce.ts";
import { rebuild } from "./basis-fixture.ts";

export const site = (r: { ok: boolean; reason?: string; site?: unknown }) => (r.ok ? "ok" : `${r.reason} ${JSON.stringify(r.site)}`);

export interface Inputs {
  readonly selection: () => Selection;
  readonly args: () => readonly (readonly [string, Value])[];
  readonly answers: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "basis" | "replay";
  readonly batch?: boolean;
  readonly clock?: bigint | null;
  /** A fresh table whose routes log each call. */
  readonly table: (log: unknown[]) => readonly unknown[];
  readonly assignments?: readonly Assignment[];
  readonly restrictions?: readonly Restriction[];
  readonly decide?: (d: Decision) => boolean | undefined;
}

/** Run the Basis entry on a fresh table. */
export function produce(o: Inputs, meter: ProduceWork = new ProduceWork()): { r: RunBasisResult; log: unknown[]; seen: Decision[]; meter: ProduceWork } {
  const log: unknown[] = [];
  const seen: Decision[] = [];
  const r = runBasis(o.selection(), o.args() as never, o.answers, o.candidates ?? [], o.level ?? "replay", o.batch ?? false, o.clock ?? null,
    o.table(log) as never, (o.assignments ?? []) as never, (o.restrictions ?? []) as never, (d) => (seen.push(d), o.decide === undefined ? true : o.decide(d)),
    meter);
  return { r, log, seen, meter };
}

/** The distinct entries of a run, by number: [column name, every use as "step kind demand"]. */
export function entriesOf(run: ProgramRun): { name: string; uses: string[]; request: string; index: string; key: string }[] {
  const question = (q: Request) => {
    const { index, key } = requestQuestion(q);
    return { request: hex(encodeRequest(q)), index, key: hex(encodeValuePair(key).bytes) };
  };
  let shared;
  try {
    shared = runShared(run);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
  }
  if (shared !== undefined) {
    const s = shared;
    return Array.from({ length: sharedEntries(s) }, (_, e) => {
      const f = sharedEntryFields(s, e);
      return { name: f.name, uses: sharedUses(s, e).map((u) => `${u.step} ${u.kind} ${u.demand}`), ...question(f.request) };
    });
  }
  const seq = runSequence(run);
  return Array.from({ length: runEntries(run) }, (_, e) => {
    const x = runEntry(run, e);
    const [t, d] = x.uses[0]!;
    return { name: x.name, uses: x.uses.map(([t2, d2]) => `${t2} read ${d2}`), ...question(demandAt(sequenceStep(seq, t).demands, d).request) };
  });
}

/**
 * The existing observed runner on a fresh table at Candidates, against the produced run: the same
 * outcome, observation, results, callbacks, decisions apart from the execution decision's extra
 * fields, distinct entries and uses, and program work.
 */
export function againstRunner(o: Inputs, p: ReturnType<typeof produce>): ObservedResult {
  const log: unknown[] = [];
  const seen: Decision[] = [];
  const pm = new ProgramWork();
  const old = runProgramObserved(selectionGraph(o.selection()), o.args() as never, o.answers, "candidates", o.clock ?? null,
    o.table(log) as ContextColumn[], (o.assignments ?? []) as Assignment[], (o.restrictions ?? []) as Restriction[],
    (d) => (seen.push(d), o.decide === undefined ? true : o.decide(d)), o.candidates ?? [], pm);
  assert.equal(site(p.r.outcome as never), site(old as never));
  assert.deepEqual(p.log, log, "the same callbacks in the same order");
  assert.equal(p.seen.length, seen.length);
  assert.deepEqual(p.seen.slice(1), seen.slice(1), "the same permissions");
  const e0 = p.seen[0] as Decision & { kind: "execution" };
  assert.equal(e0.recordCalls, undefined, "no permission for a call trace is requested");
  const { batch, publications, level, ...rest } = e0;
  const { level: oldLevel, ...oldRest } = seen[0] as Decision & { kind: "execution" };
  assert.deepEqual([rest, level, oldLevel, batch, Array.isArray(publications)], [oldRest, o.level ?? "replay", "candidates", o.batch ?? false, true]);
  assert.equal(JSON.stringify(p.meter.root.program), JSON.stringify(pm), "the same program work");
  if (p.r.outcome.ok && old.ok) {
    const run = p.r.outcome.run;
    assert.deepEqual(runResults(run).map((x) => [x.label, enc(x.value)]), runResults(old.run).map((x) => [x.label, enc(x.value)]));
    assert.deepEqual(entriesOf(run), entriesOf(old.run), "the same distinct entries and uses");
    assert.equal(runDecisions(run), runDecisions(old.run));
    const d0 = runDecision(run, 0);
    assert.deepEqual(d0, e0, "inspection keeps the entire execution decision, including batch and publications");
    if (d0.kind === "execution" && d0.publications?.length) {
      const copy = d0.publications[0]!;
      assert.notEqual(copy.path, e0.publications![0]!.path);
      (copy.path as bigint[]).push(99n);
      assert.deepEqual(runDecision(run, 0), e0);
    }
  }
  return old;
}

/**
 * Every check of one produced success against its independently published length and digest:
 * the item decodes at its digest, rebuilds from inspection under the hand encoder, both projections
 * equal the local result bytes, the links are a permutation and its inverse, and each table
 * position's entry carries the run entry's own name, index and key.
 */
export function checkItem(r: RunBasisResult, octets: number | null, digest: string | null): BasisItem {
  assert.ok(r.outcome.ok, site(r.outcome as never));
  const b = r.basis!;
  const bytes = basisBytes(b);
  if (octets !== null && digest !== null) {
    assert.deepEqual([basisLength(b), bytes.length, sha(hex(bytes)), hex(basisDigest(b))], [octets, octets, digest, digest]);
  }
  assert.equal(hex(basisDigest(b)), sha(hex(bytes)));
  const d = decodeBasis(bytes, basisDigest(b));
  assert.ok(d.ok);
  assert.ok(sameBasis(d.basis, b));
  assert.equal(rebuild(b), hex(bytes), "rebuilt from inspection by the hand encoder");
  const local = encodeObservation(r.outcome.observation);
  assert.equal(hex(resultBytes(projectBasis(b, "candidates"))), hex(resultBytes(local)), "Candidates projection");
  assert.equal(hex(resultBytes(projectBasis(b, "answer"))), hex(resultBytes(projectResult(local))), "Answer projection");
  const links = r.links!;
  const n = basisRequests(b);
  assert.equal(linkCount(links), n);
  const entries = entriesOf(r.outcome.run);
  assert.equal(entries.length, n);
  const seen = new Set<number>();
  for (let p = 0; p < n; p += 1) {
    const e = linkEntry(links, p);
    assert.equal(linkPosition(links, e), p);
    seen.add(e);
    const q = basisRequest(b, p);
    assert.deepEqual([q.name, q.index, hex(encodeValuePair(q.key).bytes)], [entries[e]!.name, entries[e]!.index, entries[e]!.key]);
  }
  assert.equal(seen.size, n);
  return b;
}

export { encodeValuePair, requestQuestion };

/** The run of a success. */
export function runOf(r: RunBasisResult): ProgramRun {
  assert.ok(r.outcome.ok, site(r.outcome as never));
  return r.outcome.run;
}

// ---------------------------------------------------------------------------------------------
// R of basis §2 and its column L: K's complete receipt for the empty body response E, J's
// observation of it, and J established silent by K's observation of an empty list

import { a, author, COVERAGE, HEADER_T, J, K, lab, observation, OBSERVATION, receipt, REF_KEY_T, refKey, response, wrap } from "./hand.ts";
import { column, pinOf, store, type Call, type Coords } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { pairValue, selectionOf } from "./root-fixture.ts";
import { Q_ARG } from "./basis-fixture.ts";
import { clean } from "./hand.ts";
import { graphOf, lazyValue } from "./helpers/programs.ts";
import { enc } from "./helpers/values.ts";
export { enc } from "./helpers/values.ts";

export const R_PROGRAM = clean(program({
  params: [decl.param("r", "relation", ar("0d", ar("0e", ar(ar(tx("ref"), "06")))))],
  slots: [decl.slot("s")],
  instructions: [decl.ins("x", I_.read("s", "body", opd("r"))), decl.ins("y", I_.project(opd("x", "rows"), X.record()))],
  outputs: [decl.out("o", ar("0d", ar("0e", "80")), opd("y", "rows"))],
}));
/** U: R with operation "probe" for "read". */
export const U_PROGRAM = R_PROGRAM.replace("8464" + "72656164", "84" + "6570726f6265");
export const QD = clean(lab("body", REF_KEY_T, refKey(a)));
export const E_RESP = clean(response(REF_KEY_T, HEADER_T, []));
const COORDS: Coords = { source: "53", revision: "01", boundary: "50" };

/** One L column for R: K's receipt at the given qualification, J's observation of it, and J as given. */
export function lColumn(o: { j?: "silent" | "absent" | "speaking"; qualification?: "01" | "02"; jFirst?: boolean; name?: string } = {}) {
  return (log: unknown[]) => {
    const s = store();
    const z = wrap(K, COVERAGE, receipt(QD, o.qualification ?? "02", sha(E_RESP)));
    const ob = wrap(J, OBSERVATION, observation(QD, K, "32", [sha(z)]));
    const roster = [pinOf(K, J, sha(ob))];
    const bodies = [z, ob];
    if (o.j !== "absent") {
      const members: string[] = [];
      if (o.j === "speaking") {
        const other = wrap(J, COVERAGE, receipt(QD, o.qualification ?? "02", sha(E_RESP)));
        bodies.push(other);
        members.push(sha(other));
      }
      const observedJ = wrap(K, OBSERVATION, observation(QD, J, "05", members));
      bodies.push(observedJ);
      const pin = pinOf(J, K, sha(observedJ));
      if (o.jFirst === true) roster.unshift(pin);
      else roster.push(pin);
    }
    s.pins.set(QD, () => roster);
    for (const body of bodies) s.held.set(sha(body), () => ({ bodies: [body], proofs: [author(body)] }));
    s.answers.set(QD, () => ({ response: unhex(E_RESP), candidates: [] }));
    return [declared(column(o.name ?? "L", COORDS, s, log as Call[]))];
  };
}
export const rInputs = (o: Parameters<typeof lColumn>[0] = {}): Inputs => ({
  selection: () => selectionOf(R_PROGRAM, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"], level: "basis",
  table: lColumn(o), assignments: [["s", [0]]],
});
/** R over one slot of k columns c0 … c(k−1) supplied in reverse table order, K alone: k entries. */
export function nColumns(k: number): Inputs {
  const names = Array.from({ length: k }, (_, i) => `c${String(k - 1 - i).padStart(2, "0")}`);
  return {
    selection: () => selectionOf(R_PROGRAM, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"], level: "basis",
    table: (log) => names.flatMap((n) => lColumn({ name: n, j: "absent" })(log)),
    assignments: [["s", names.map((_, i) => i)]],
  };
}
export const R_GRAPH = lazyValue(() => graphOf(R_PROGRAM, []));
