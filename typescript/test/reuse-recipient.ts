// The recipient of slice 4.25 (docs/alg2/4-25-reuse-evidence.md, trial steps 2–4): a private test
// helper for these holdings, not a general reader. It uses only public modules of ../src and the
// file and response helpers of the handoff trial unchanged (Index, Lookups, CheckWork, Questions,
// heldAt and rowRefs of ../trials/handoff/check.ts, Answers of ../trials/handoff/fresh.ts). It never
// reads a file, a sender record, signing material, a fixture route or an expected result: the
// caller hands it the delivered bytes and T's independent choices (./reuse-fixture.ts ClaimChoice).
//
// receive: one delivery of at most 32,768 octets, copied, inspected with inspectFile and indexed
// once by the SHA-256 of each member's original bytes (unequal candidates kept, refused members
// included, copies combined). The helper's own copy of the delivery is then zeroed, so any later
// read of the file bytes would see zeros (the guard of trial step 4).
//
// verifyReceived: the claim resolved from its own file alone. The four items by T's expected Replay
// digest (exactly one candidate of the required kind at each digest), the program closure through
// T's pins only, then verifyReplay with T's columns, issuer and observer at T's observation pins,
// the coverage bodies by Ref from this file and each evaluation position answered from the Basis's
// own embedded pair (heldAt) with this file's candidates at each distinct row Ref. Every resolver
// call, answer call and decision is logged; a Ref or row body the file lacks is recorded as absent,
// so a missing input is told apart from a verification that ran and failed. On success the request
// index is built once from the Basis: (name, exact q rebuilt from T's columns) → entry position.
//
// runNarrow: a new evaluation of T's narrower question through runReplay, from a verified Survey and
// at most one independently verified supplement (so at most two files). Its routes, by component:
// - pins: Survey's recorded authority for that exact (name, q), accepted only for T's issuer and
//   observer; a question Survey never recorded gets T's issuer with no pin (incomplete).
// - lookup: bodies from Survey's file alone and the author proofs Survey's evaluation records for
//   that Ref.
// - answer (strict delivery only; a probe never asks): Survey's own entry when it holds rows.
//   Otherwise the supplement, only under T's explicit grant naming that supplement's Replay, the
//   same component and binding, the exact q and T's authority and pinned observation, checked in
//   that order before any response is taken: the supplement's entry must be strict, carry exactly
//   that one authority and hold rows. The typed response is restored from its embedded pair (an
//   empty Set included). Row bodies always come from Survey's file. Nothing is joined, inferred from
//   a body, or chosen by program, Ref, key or digest alone. Every decision is logged with its
//   source and entry position, and every refusal names the check that refused it.
//
// Work (ReuseWork): deliveries, octets, members inspected, member-index entries; request indexes
// built and their rows; Basis entries read (entryReads, every access after indexing goes through
// entryAt); digest lookups and candidates visited (Lookups); request lookups, one map key each;
// response selections by source. Linear in input and visited candidate bytes; no scan per question.

import { basisRequest, basisRequests, type BasisItem } from "../src/basis.ts";
import type { StrictAnswer } from "../src/acquire.ts";
import type { Candidates, RosterEntry } from "../src/coverage.ts";
import { inspectFile, type InspectedMember, Work } from "../src/file.ts";
import type { InvocationIdentity } from "../src/invocation.ts";
import type { ContextColumn, Decision, Restriction } from "../src/program.ts";
import { selectPublications, type Selection } from "../src/publication.ts";
import {
  evaluationAuthentication, evaluationAuthentications, evaluationInvocation, evaluationRequest, evaluationRequests, replayBasis, replayEvaluation, type ReplayItem,
} from "../src/replay.ts";
import { verifyReplay, VerifyWork } from "../src/reproduce.ts";
import { encodeRequest, makeRequest, type Request } from "../src/request.ts";
import { type ReplayRecord, runReplay } from "../src/retain.ts";
import type { RootColumn } from "../src/root.ts";
import { encodeValue, makeValue, type Value } from "../src/value.ts";
import { CheckWork, heldAt, hexOf, Index, type Location, Lookups, Questions, rowRefs, sameBytes, sha256 } from "../trials/handoff/check.ts";
import { Answers } from "../trials/handoff/fresh.ts";
import type { ClaimChoice } from "./reuse-fixture.ts";

/** Test bounds only: two files of at most 32,768 octets each in a new evaluation. A later trial with its own
 * intake (./fork-loose-recipient.ts) passes receive its own octet bound and a visitor of each inspected member. */
export const LIMITS = Object.freeze({ files: 2, octets: 32_768 });

export class ReuseWork {
  deliveries = 0;
  fileOctets = 0;
  membersInspected = 0;
  requestIndexes = 0;
  requestRows = 0;
  entryReads = 0;
  requestLookups = 0;
  readonly selections = { survey: 0, supplement: 0, refused: 0, missing: 0 };
  readonly lookups = new Lookups();
}

// ---------------------------------------------------------------------------------------------
// Intake

export interface Received {
  readonly label: string;
  readonly octets: number;
  readonly digest: Uint8Array;
  readonly members: number;
  readonly index: Index;
  readonly build: CheckWork;
}
export type Receipt = { readonly ok: true; readonly received: Received } | { readonly ok: false; readonly reason: string };

export function receive(label: string, bytes: Uint8Array, work: ReuseWork, octets: number = LIMITS.octets, visit?: (m: InspectedMember) => void): Receipt {
  if (bytes.length > octets) return { ok: false, reason: `more than ${octets} octets` };
  const copy = new Uint8Array(bytes);
  const intake = new Work();
  const r = inspectFile(copy, undefined, intake);
  work.deliveries += 1;
  work.fileOctets += bytes.length;
  if (!r.ok) return { ok: false, reason: r.reason };
  work.membersInspected += r.members.length;
  const build = new CheckWork();
  const index = new Index(sha256, build);
  for (const m of r.members) {
    index.add(m.bytes, m.outcome, { delivery: 0, position: m.position });
    visit?.(m);
  }
  copy.fill(0); // any later read of the delivery sees zeros
  return { ok: true, received: { label, octets: bytes.length, digest: r.digest, members: r.members.length, index, build } };
}

// ---------------------------------------------------------------------------------------------
// Verification of one claim from its own file

export interface Items {
  readonly replay: ReplayItem;
  readonly evaluation: ReplayItem;
  readonly basis: BasisItem;
  readonly invocation: InvocationIdentity;
}
export interface AnswerLog {
  readonly position: number;
  readonly name: string;
  readonly index: string;
  readonly octets: number;
  readonly rows: readonly { readonly ref: string; readonly at: readonly Location[] }[];
}
export interface Verified {
  readonly label: string;
  readonly received: Received;
  readonly replay: Uint8Array;
  readonly items: Items;
  readonly selection: Selection;
  readonly choice: ClaimChoice;
  /** (name, exact q) → entry position, built once. */
  readonly requests: Answers;
}
export type Stage = "items" | "selection" | "verification" | "verified";
export interface Attempt {
  readonly ok: boolean;
  readonly stage: Stage;
  readonly reason: string;
  /** Refs the file lacked when the check asked: coverage bodies and row bodies. */
  readonly absent: readonly string[];
  readonly resolved: readonly { readonly ref: string; readonly at: readonly Location[] }[];
  readonly answers: readonly AnswerLog[];
  readonly decisions: readonly Decision[];
  readonly meter: VerifyWork | null;
  readonly verified: Verified | null;
}

const lookupKind = <K extends string>(r: Received, digest: Uint8Array, kind: K, lookups: Lookups) => {
  const found = r.index.lookup(digest, lookups);
  if (found.length !== 1) return found.length === 0 ? `${r.label} lacks the ${kind} ${hexOf(digest).slice(0, 8)}…` : `two ${kind} members at one digest`;
  const o = found[0]!.outcome as { kind: string };
  return o.kind === kind ? o : `the member at ${hexOf(digest).slice(0, 8)}… is not a ${kind}`;
};
export function itemsOf(r: Received, expected: Uint8Array, lookups: Lookups): Items | string {
  const replay = lookupKind(r, expected, "replay", lookups);
  if (typeof replay === "string") return replay;
  const rItem = (replay as unknown as { item: ReplayItem }).item;
  const evaluation = lookupKind(r, replayEvaluation(rItem), "evaluation", lookups);
  if (typeof evaluation === "string") return evaluation;
  const eItem = (evaluation as unknown as { item: ReplayItem }).item;
  const basis = lookupKind(r, replayBasis(rItem), "basis", lookups);
  if (typeof basis === "string") return basis;
  const invocation = lookupKind(r, evaluationInvocation(eItem), "invocation", lookups);
  if (typeof invocation === "string") return invocation;
  return {
    replay: rItem, evaluation: eItem, basis: (basis as unknown as { basis: BasisItem }).basis,
    invocation: (invocation as unknown as { identity: InvocationIdentity }).identity,
  };
}
/** The closure through T's pins only: every candidate at each, refused bytes included. */
export function selectionOf(r: Received, pins: readonly Uint8Array[], lookups: Lookups) {
  const allowed = new Set(pins.map(hexOf));
  return selectPublications(pins[0]!, (pin) => (allowed.has(hexOf(pin)) ? r.index.lookup(pin, lookups).map((x) => x.bytes) : []), []);
}
/** T's exact q for a component name, index and key, from T's own columns. */
export function questionOf(columns: readonly RootColumn[], name: string, index: string, key: Value): Uint8Array | null {
  const c = columns.find((x) => x.name === name);
  if (c === undefined) return null;
  const q = makeRequest({
    generation: 2, profile: "preview.1", source: c.source, revision: c.revision, boundary: c.boundary, cutoffs: [], at: null, index: index as never, key,
  });
  return q.ok ? encodeRequest(q.request) : null;
}
/** Every Basis entry access after indexing goes through here and is counted. */
export function entryAt(basis: BasisItem, p: number, work: ReuseWork) {
  work.entryReads += 1;
  return basisRequest(basis, p);
}
/** The request index of a verified Basis, built once in one pass. */
export function requestsOf(basis: BasisItem, columns: readonly RootColumn[], work: ReuseWork): Answers {
  const rows: [string, Uint8Array, number][] = [];
  for (let p = 0; p < basisRequests(basis); p += 1) {
    const e = entryAt(basis, p, work);
    const q = questionOf(columns, e.name, e.index, e.key);
    if (q !== null) rows.push([e.name, q, p]);
  }
  work.requestIndexes += 1;
  work.requestRows += rows.length;
  const a = Answers.of(rows);
  if (a === null) throw new Error("one (name, q) twice in a verified Basis");
  return a;
}

/** T's context: the empty record, chosen independently (no delivery supplies it). */
export function emptyRecord(): Value {
  const v = makeValue({ kind: "record", fields: [] }, []);
  if (!v.ok) throw new Error("the empty record is a value");
  return v.value;
}

export interface VerifyOptions {
  readonly decide?: (d: Decision) => boolean;
  readonly context?: Value;
}

/** Verifies T's claim from this file alone (see the module comment). */
export function verifyReceived(r: Received, c: ClaimChoice, work: ReuseWork, o: VerifyOptions = {}): Attempt {
  const absent: string[] = [];
  const resolved: { ref: string; at: Location[] }[] = [];
  const answers: AnswerLog[] = [];
  const decisions: Decision[] = [];
  const end = (stage: Stage, reason: string, meter: VerifyWork | null = null): Attempt =>
    ({ ok: false, stage, reason, absent, resolved, answers, decisions, meter, verified: null });
  const items = itemsOf(r, c.replay, work.lookups);
  if (typeof items === "string") return end("items", items);
  const selected = selectionOf(r, c.pins, work.lookups);
  if (!selected.ok) return end("selection", `the program closure does not resolve at T's pins (${selected.reason})`);
  const build = new CheckWork();
  const pins = Questions.parse(c.pinTable, c.columns.map((x) => x.name), build);
  if (pins === null) return end("items", "T's pin table is malformed");
  const decide = o.decide ?? (() => true);
  const meter = new VerifyWork();
  const ok = verifyReplay(
    c.replay, items.replay, items.evaluation, items.basis, items.invocation, selected.selection, c.args, c.answers, c.candidates, "replay", c.batch, null,
    c.columns, c.assignments as never, c.restrictions, (d) => { decisions.push(d); return decide(d); }, o.context ?? emptyRecord(),
    (column: number, q: Request): readonly RosterEntry[] | null => {
      const pin = pins.pin(c.columns[column]!.name, q, work.lookups);
      return pin === undefined ? null : [{ issuer: c.issuer, pin: { observer: c.observer, observation: pin } }];
    },
    (ref: Uint8Array) => {
      const hit = r.index.lookup(ref, work.lookups);
      resolved.push({ ref: hexOf(ref), at: hit.flatMap((x) => x.at) });
      if (hit.length === 0) absent.push(hexOf(ref));
      return hit.length === 0 ? null : hit.map((x) => x.bytes);
    },
    (position: number): StrictAnswer => {
      const e = entryAt(items.basis, position, work);
      const held = heldAt(items.basis, position, r.index, work.lookups);
      const refs = e.response.form === "rows" ? rowRefs(e.response.rows) : [];
      const instrument = new Lookups(); // logging only, apart from the check's own lookups
      const rows = refs.map((ref) => ({ ref: hexOf(ref), at: r.index.lookup(ref, instrument).flatMap((x) => x.at) }));
      for (const x of rows) if (x.at.length === 0 && !absent.includes(x.ref)) absent.push(x.ref);
      answers.push({ position, name: e.name, index: e.index, octets: held.response?.length ?? 0, rows });
      return held;
    },
    meter,
  ).ok;
  if (!ok) return end("verification", absent.length > 0 ? "a required input is missing from the file" : "the prior Replay does not reproduce", meter);
  const verified: Verified = {
    label: r.label, received: r, replay: c.replay, items, selection: selected.selection, choice: c, requests: requestsOf(items.basis, c.columns, work),
  };
  return { ok: true, stage: "verified", reason: "", absent, resolved, answers, decisions, meter, verified };
}

// ---------------------------------------------------------------------------------------------
// The new evaluation

/** T's explicit grant to reuse one strict response of a verified supplement. */
export interface Grant {
  /** The supplement's Replay digest: the source T verified. */
  readonly source: Uint8Array;
  readonly name: string;
  readonly binding: { readonly source: Uint8Array; readonly revision: Uint8Array; readonly boundary: Uint8Array };
  readonly q: Uint8Array;
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
  readonly observation: Uint8Array;
}
export interface NarrowChoice {
  readonly pins: readonly Uint8Array[];
  readonly args: readonly (readonly [string, Value])[];
  readonly answers: readonly string[];
  readonly candidates: readonly string[];
  readonly batch: boolean;
  readonly restrictions: readonly Restriction[];
  readonly columns: readonly RootColumn[];
  readonly assignments: readonly (readonly [string, readonly number[]])[];
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
  readonly decide: (d: Decision) => boolean;
  readonly context: Value;
}
export type Source = "survey" | "supplement";
export type Logged =
  | { readonly kind: "pin"; readonly name: string; readonly q: string; readonly pinned: string | null }
  | { readonly kind: "body"; readonly ref: string; readonly source: Source; readonly at: readonly Location[]; readonly proofs: number }
  | {
    readonly kind: "answer"; readonly name: string; readonly q: string; readonly source: Source | null; readonly entry: number | null;
    readonly refused: string | null; readonly octets: number; readonly rows: readonly { readonly ref: string; readonly at: readonly Location[] }[];
  };
export type Narrow =
  | { readonly kind: "success"; readonly record: ReplayRecord; readonly log: readonly Logged[] }
  | { readonly kind: "refused"; readonly reason: string; readonly site: readonly (readonly [string, number])[]; readonly log: readonly Logged[] }
  | { readonly kind: "not-started"; readonly reason: string; readonly log: readonly Logged[] };

const sameAuthority = (a: { issuer: Uint8Array; observer: Uint8Array; observation: Uint8Array }, issuer: Uint8Array, observer: Uint8Array, observation: Uint8Array) =>
  sameBytes(a.issuer, issuer) && sameBytes(a.observer, observer) && sameBytes(a.observation, observation);

/** The routes of the new evaluation (see the module comment); exported for the call identities. */
export function narrowTable(survey: Verified, supplement: Verified | null, grant: Grant | null, n: NarrowChoice, work: ReuseWork, log: Logged[]): (RootColumn & ContextColumn)[] {
  // Survey's recorded authorities by (name, exact q), and its recorded author proofs by Ref: one pass each.
  const authority = new Map<string, { issuer: Uint8Array; observer: Uint8Array; observation: Uint8Array }[]>();
  const ev = survey.items.evaluation;
  for (let p = 0; p < evaluationRequests(ev); p += 1) {
    const x = evaluationRequest(ev, p);
    const q = questionOf(survey.choice.columns, x.name, x.index, x.key);
    if (q !== null) authority.set(Questions.key(x.name, hexOf(q)), x.authorities);
  }
  const proofs = new Map<string, Uint8Array[]>();
  for (let a = 0; a < evaluationAuthentications(ev); a += 1) {
    const x = evaluationAuthentication(ev, a);
    proofs.set(hexOf(x.ref), [...(proofs.get(hexOf(x.ref)) ?? []), x.proof]);
  }
  const pinOf = (name: string, q: Uint8Array) => {
    const as = authority.get(Questions.key(name, hexOf(q)));
    if (as === undefined || as.length !== 1 || !sameBytes(as[0]!.issuer, n.issuer) || !sameBytes(as[0]!.observer, n.observer)) return null;
    return as[0]!.observation;
  };
  const bodiesAt = (refs: readonly Uint8Array[]) => {
    const distinct = new Map<string, Uint8Array>();
    for (const ref of refs) distinct.set(hexOf(ref), ref);
    // Log the positions of the very candidates returned to the runner.
    const hits = new Map([...distinct].map(([key, ref]) => [key, survey.received.index.lookup(ref, work.lookups)]));
    const rows = refs.map((ref) => ({ ref: hexOf(ref), at: hits.get(hexOf(ref))!.flatMap((x) => x.at) }));
    const candidates = [...hits.values()].flatMap((hit) => hit.map((x) => x.bytes));
    return { rows, candidates };
  };
  return n.columns.map((col) => ({
    ...col,
    pins: (q: Request): RosterEntry[] => {
      const qb = encodeRequest(q);
      const pinned = pinOf(col.name, qb);
      log.push({ kind: "pin", name: col.name, q: hexOf(qb), pinned: pinned === null ? null : hexOf(pinned) });
      return [{ issuer: n.issuer, pin: pinned === null ? null : { observer: n.observer, observation: pinned } }];
    },
    lookup: (ref: Uint8Array): Candidates | null => {
      const hit = survey.received.index.lookup(ref, work.lookups);
      const held = proofs.get(hexOf(ref)) ?? [];
      log.push({ kind: "body", ref: hexOf(ref), source: "survey", at: hit.flatMap((x) => x.at), proofs: held.length });
      return hit.length === 0 && held.length === 0 ? null : { bodies: hit.map((x) => x.bytes), proofs: held };
    },
    answer: (q: Request): StrictAnswer => {
      const qb = encodeRequest(q);
      const done = (source: Source | null, entry: number | null, refused: string | null, a: StrictAnswer, rows: { ref: string; at: Location[] }[] = []) => {
        log.push({ kind: "answer", name: col.name, q: hexOf(qb), source, entry, refused, octets: a.response?.length ?? 0, rows });
        return a;
      };
      work.requestLookups += 1;
      const p = survey.requests.at(col.name, q);
      if (p !== undefined) {
        const e = entryAt(survey.items.basis, p, work);
        if (e.response.form === "rows") {
          work.selections.survey += 1;
          const b = bodiesAt(rowRefs(e.response.rows));
          return done("survey", p, null, { response: encodeValue(e.response.rows).bytes, candidates: b.candidates }, b.rows);
        }
      }
      const refuse = (why: string) => {
        work.selections.refused += 1;
        return done(null, null, why, { response: null, candidates: [] });
      };
      // The supplement, only under T's explicit grant, every check before any response is taken.
      if (supplement === null) {
        work.selections.missing += 1;
        return done(null, null, "no delivery in Survey and no supplement", { response: null, candidates: [] });
      }
      if (grant === null || !sameBytes(grant.source, supplement.replay)) return refuse("no grant for this supplement");
      if (grant.name !== col.name || !sameBytes(grant.binding.source, col.source) || !sameBytes(grant.binding.revision, col.revision)
        || !sameBytes(grant.binding.boundary, col.boundary)) return refuse("the grant is for another binding");
      if (!sameBytes(grant.q, qb)) return refuse("the grant is for another question");
      const own = pinOf(col.name, qb);
      if (own === null || !sameBytes(own, grant.observation)) return refuse("the grant's observation is not T's pin for this question");
      work.requestLookups += 1;
      const s = supplement.requests.at(col.name, q);
      if (s === undefined) return refuse("the supplement did not ask this question");
      const er = evaluationRequest(supplement.items.evaluation, s);
      if (er.authorities.length !== 1 || !sameAuthority(er.authorities[0]!, grant.issuer, grant.observer, grant.observation)) {
        return refuse("the supplement's authority differs");
      }
      // Independently require the recipient's choices even if the grant
      // and the supplement agree with one another.
      if (!sameAuthority(grant, n.issuer, n.observer, own)) return refuse("the grant differs from T's authority");
      if (!er.strict) return refuse("the supplement holds only a commitment");
      const e = entryAt(supplement.items.basis, s, work);
      if (e.response.form !== "rows") return refuse("the supplement holds only a commitment");
      work.selections.supplement += 1;
      const b = bodiesAt(rowRefs(e.response.rows));
      return done("supplement", s, null, { response: encodeValue(e.response.rows).bytes, candidates: b.candidates }, b.rows);
    },
  }));
}

/** T's narrower question afresh (see the module comment). */
export function runNarrow(survey: Verified, supplement: Verified | null, grant: Grant | null, n: NarrowChoice, work: ReuseWork): Narrow {
  const log: Logged[] = [];
  if (supplement !== null && supplement === survey) throw new Error("two inputs at most, and distinct");
  const selected = selectionOf(survey.received, n.pins, work.lookups);
  if (!selected.ok) return { kind: "not-started", reason: "the program closure does not resolve from Survey", log };
  const table = narrowTable(survey, supplement, grant, n, work, log);
  const r = runReplay(selected.selection, n.args, n.answers, n.candidates, "replay", n.batch, null, table, n.assignments as never, n.restrictions, n.decide, n.context);
  if (r.record !== null) return { kind: "success", record: r.record, log };
  const outcome = r.outcome;
  if (outcome.ok) throw new Error("a run without a record is a refusal");
  return { kind: "refused", reason: outcome.reason, site: outcome.site.map((s) => [s[0], s[1]] as const), log };
}
