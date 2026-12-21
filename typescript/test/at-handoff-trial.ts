// The exchange of slice 4.26 (docs/alg2/4-26-at-handoff.md, steps 1–4), shared by the guarded child
// ./at-handoff-generate.ts and the in-process cases. Each step hands the next only what the brief
// allows:
// - publish: the trusted local steps. The AT sender gets a copy of One's file and, for Y, a separately
//   framed file of just 24 and 21, each with its own grant (./at-handoff-sender.ts).
// - streamOf: copies of the individual record deliveries in the order of a plan; binary or JSON per
//   step; DIDs, collection and reported revisions stipulated. Nothing else travels.
// - receive: the reader (./at-handoff-reader.ts) on copies of a prefix, with its own choices.
// - checkSummary and forkSummary: the 4.22 and 4.23 consumers, unchanged, on a fresh copy of the
//   recovered bytes and their own inputs, after the deliveries are closed. Their reports are reduced
//   to plain data here for comparison with the expectations of ./at-handoff-fixture.ts.

import { encodeFile, readFile } from "../src/file.ts";
import { projectBasis } from "../src/basis.ts";
import { evaluationAuthentication, evaluationAuthentications } from "../src/replay.ts";
import { projectResult, resultBytes, type PortableResult } from "../src/result.ts";
import { checkOne, type Context, type Report } from "../trials/handoff/check.ts";
import { type Choices, T, TWO, type TwoChoices } from "../trials/handoff/choices.ts";
import { firstDifference, forkCheck, type ForkReport } from "../trials/handoff/fork.ts";
import type { Explanation } from "../trials/handoff/explain.ts";
import { COLLECTION, digestOf, hexOf, REVISION, type Step, vector, X, Y } from "./at-handoff-fixture.ts";
import { type Choice, type Delivery, intake, type ReaderLimits, ReaderWork, recover, type Recovery, type Attempt, LIMITS as READER_LIMITS } from "./at-handoff-reader.ts";
import { fileDigest, type Grant, keysIn, type Released, send, type Sent, SenderWork } from "./at-handoff-sender.ts";

// ---------------------------------------------------------------------------------------------
// Step 1

export interface Published {
  readonly x: Sent;
  readonly y: Sent;
  readonly yFile: Uint8Array;
  readonly work: { readonly x: SenderWork; readonly y: SenderWork };
}
/** The local grants of the trial: X the whole file, Y the separately framed file of 24 and 21. */
export const grantsFor = (file: Uint8Array, yFile: Uint8Array): Grant[] => [
  { did: X, file: fileDigest(file), keys: keysIn(file) },
  { did: Y, file: fileDigest(yFile), keys: keysIn(yFile) },
];
/** Y's file: just members 24 and 21 of One, framed separately. Never the envelope itself. */
export function yFileOf(file: Uint8Array): Uint8Array {
  const r = readFile(file);
  if (!r.ok) throw new Error("One's file reads");
  return encodeFile([r.members[24]!, r.members[21]!]).bytes;
}
export function publish(file: Uint8Array, grants?: readonly Grant[]): Published {
  const yFile = yFileOf(file);
  const g = grants ?? grantsFor(file, yFile);
  const wx = new SenderWork();
  const wy = new SenderWork();
  const x = send(new Uint8Array(file), { did: X, collection: COLLECTION, revision: REVISION[X]! }, g, wx);
  const y = send(new Uint8Array(yFile), { did: Y, collection: COLLECTION, revision: REVISION[Y]! }, g, wy);
  return { x, y, yFile, work: { x: wx, y: wy } };
}

// ---------------------------------------------------------------------------------------------
// Step 2

/** One delivery of a released record, as fresh copies. */
export function deliveryOf(r: Released, s: Sent & { ok: true }, representation: "binary" | "json"): Delivery {
  return {
    representation, did: s.did, collection: s.collection, key: r.key, cid: r.cid, revision: s.revision,
    record: new Uint8Array(representation === "binary" ? r.record : r.json), ...(r.blob === null ? {} : { blob: new Uint8Array(r.blob.bytes) }),
  };
}
/** The deliveries of a plan: X by One's file position, Y by the key of the member framed for it. */
export function streamOf(p: Published, plan: readonly Step[], file: Uint8Array): Delivery[] {
  if (!p.x.ok || !p.y.ok) throw new Error("both publications were released");
  const one = readFile(file);
  if (!one.ok) throw new Error("One's file reads");
  const x = p.x;
  const y = p.y;
  return plan.map((s) => {
    if (s.did === X) return deliveryOf(x.records[s.position]!, x, s.representation);
    const key = digestOf(one.members[s.position]!);
    const r = y.records.find((z) => z.key === key);
    if (r === undefined) throw new Error(`Y released no record for position ${s.position}`);
    return deliveryOf(r, y, s.representation);
  });
}
export const copies = (list: readonly Delivery[]): Delivery[] =>
  list.map((d) => ({ ...d, record: new Uint8Array(d.record), ...(d.blob === undefined ? {} : { blob: new Uint8Array(d.blob) }) }));

// ---------------------------------------------------------------------------------------------
// Step 3

export interface Received {
  readonly ok: boolean;
  readonly reason: string;
  readonly attempts: readonly Attempt[];
  readonly recovery: Recovery | null;
  readonly closed: boolean;
  readonly work: ReaderWork;
}
export function receive(list: readonly Delivery[], choice: Choice, limits: ReaderLimits = READER_LIMITS): Received {
  const work = new ReaderWork();
  const r = intake(copies(list), work, limits);
  if (!r.ok) return { ok: false, reason: r.reason, attempts: [], recovery: null, closed: true, work };
  const recovery = recover(r.index, choice, work, limits);
  return { ok: recovery.ok, reason: recovery.reason, attempts: r.attempts, recovery, closed: r.deliveries.closed, work };
}

// ---------------------------------------------------------------------------------------------
// Step 4

const CONTEXT_PATHS = { pins: "handoff/withdraw-pins.json", roster: "lab/roster-1.cbor", rosterProof: "lab/proof-1.cbor", publicationProof: "handoff/publication-proof.cbor" } as const;
/** T's own context inputs, read apart from every delivery (handoff §6). */
export const contextOf = (): Context => ({
  pins: vector(CONTEXT_PATHS.pins), roster: vector(CONTEXT_PATHS.roster), rosterProof: vector(CONTEXT_PATHS.rosterProof), publicationProof: vector(CONTEXT_PATHS.publicationProof),
});
export const twoProgram = (): Uint8Array => vector("handoff/two.cbor");
export const withFresh = (c: Choices = T): Choices => ({ ...c, permissions: { ...c.permissions, fresh: true } });
export const GRANTED: TwoChoices = { ...TWO, grant: true };

const sized = (b: Uint8Array): [number, string] => [b.length, digestOf(b)];

export interface EntryTrace {
  readonly entry: number;
  readonly observation: readonly number[];
  readonly observationProofs: readonly number[];
  readonly receipts: readonly { readonly at: readonly number[]; readonly proofs: readonly number[] }[];
  readonly rows: readonly (readonly number[])[];
}
export interface ExplanationSummary {
  readonly uses: readonly number[];
  readonly entries: number;
  readonly trace: readonly EntryTrace[];
  readonly count: string;
  readonly enough: boolean;
  readonly results: readonly (readonly number[])[];
  readonly kept: readonly (readonly [string, boolean, boolean])[];
  readonly answer: [number, string];
  readonly candidates: [number, string];
}
export const TRACED = [4, 12, 18, 19, 20];
export function explanationSummary(x: Explanation): ExplanationSummary {
  const at = (l: { readonly at: readonly { readonly position: number }[] }) => l.at.map((y) => y.position);
  return {
    uses: x.uses.map((u) => u.entry),
    entries: x.entries.length,
    trace: TRACED.map((e) => {
      const y = x.entries[e]!;
      if (y.position !== e) throw new Error("entries are in table order");
      return { entry: e, observation: at(y.observation), observationProofs: y.observationProofs, receipts: y.receipts.map((r) => ({ at: at(r.body), proofs: r.proofs })), rows: y.rows.map(at) };
    }),
    count: x.count,
    enough: x.enough,
    results: x.results.map((r) => r.rows),
    kept: x.mappings.map((m) => [hexOf(m.ref), m.standing, m.kept] as const),
    answer: sized(x.answer),
    candidates: sized(x.candidates),
  };
}
export interface Signers {
  readonly authentications: readonly (readonly [string, string])[];
  readonly roster: string | null;
  readonly publication: string | null;
  readonly report: string | null;
  readonly mappings: readonly string[];
}
export interface CheckSummary {
  readonly status: number;
  readonly stage: string | null;
  readonly fresh: { readonly kind: string; readonly reason: string | null; readonly site: readonly (readonly [string, number])[]; readonly result: [number, string] | null };
  readonly explanation: ExplanationSummary | null;
  readonly signers: Signers | null;
  readonly intake: { readonly deliveries: number; readonly octets: number; readonly members: number };
  readonly lookups: { readonly digests: number; readonly candidates: number; readonly questions: number };
}
export function signersOf(r: Report): Signers | null {
  if (r.items === null) return null;
  const ev = r.items.evaluation;
  const authentications = Array.from({ length: evaluationAuthentications(ev) }, (_, i) => {
    const a = evaluationAuthentication(ev, i);
    return [hexOf(a.ref), hexOf(a.signer)] as const;
  });
  return {
    authentications,
    roster: r.premises === null ? null : hexOf(r.premises.roster.signer),
    publication: r.premises === null ? null : hexOf(r.premises.publication.signer),
    report: r.explanation === null ? null : hexOf(r.explanation.reportProof.signer),
    mappings: r.explanation === null ? [] : r.explanation.mappings.map((m) => hexOf(m.proof.signer)),
  };
}
/** Proof input of evaluation authentication i: the Ref it names and its signer. */
export function proofInput(r: Report, i: number): [string, string] {
  const a = evaluationAuthentication(r.items!.evaluation, i);
  return [hexOf(a.ref), hexOf(a.signer)];
}
export function checkSummary(r: Report): CheckSummary {
  const f = r.fresh;
  return {
    status: r.status,
    stage: r.ended?.stage ?? null,
    fresh: {
      kind: f.kind,
      reason: f.kind === "refused" || f.kind === "not-started" ? f.reason : null,
      site: f.kind === "refused" ? f.site.map((s) => [s[0], s[1]] as const) : [],
      result: f.kind === "refused" ? sized(f.bytes) : null,
    },
    explanation: r.explanation === null ? null : explanationSummary(r.explanation),
    signers: signersOf(r),
    intake: { deliveries: r.work.deliveries, octets: r.work.fileOctets, members: r.work.membersInspected },
    lookups: { digests: r.work.check.digests, candidates: r.work.check.candidates, questions: r.work.check.questions },
  };
}
/** checkOne on a fresh copy of the recovered bytes. */
export const checkRecovered = (bytes: Uint8Array, c: Choices = T, context: Context = contextOf()): Report => checkOne([new Uint8Array(bytes)], context, c);

export interface ForkSummary {
  readonly status: number;
  readonly one: CheckSummary;
  readonly two: { readonly kind: string; readonly reason: string | null; readonly site: readonly (readonly [string, number])[]; readonly result: [number, string] | null; readonly answer: [number, string] | null; readonly explanation: ExplanationSummary | null };
  readonly comparison: { readonly bytes: [number, string]; readonly outcome: string; readonly verification: string; readonly checked: boolean; readonly changes: readonly (readonly [string, number])[] } | null;
  readonly oneAnswer: [number, string] | null;
  readonly oneCandidates: [number, string] | null;
  readonly firstDifference: number | null;
}
export function forkSummary(r: ForkReport): ForkSummary {
  const two = r.two;
  const result: PortableResult | null = two.kind === "success" ? two.candidates : two.kind === "refused" ? two.result : null;
  const oneResult = r.one.status === 0 && r.one.items !== null ? projectBasis(r.one.items.basis, "candidates") : null;
  return {
    status: r.status,
    one: checkSummary(r.one),
    two: {
      kind: two.kind,
      reason: two.kind === "refused" || two.kind === "not-started" ? two.reason : null,
      site: two.kind === "refused" ? two.site.map((s) => [s[0], s[1]] as const) : [],
      result: result === null ? null : sized(resultBytes(result)),
      answer: two.kind === "success" ? sized(resultBytes(projectResult(two.candidates))) : null,
      explanation: two.kind === "success" ? explanationSummary(two.explanation) : null,
    },
    comparison: r.comparison === null ? null : {
      bytes: sized(r.comparison.bytes), outcome: r.comparison.outcome, verification: r.comparison.verification, checked: r.comparison.checked,
      changes: r.comparison.changes.map((c) => [c.name, c.rows.length] as const),
    },
    oneAnswer: oneResult === null ? null : sized(resultBytes(projectResult(oneResult))),
    oneCandidates: oneResult === null ? null : sized(resultBytes(oneResult)),
    firstDifference: two.kind === "success" && r.one.explanation !== null ? firstDifference(r.one.explanation.results, two.explanation.results) : null,
  };
}
/** forkCheck on a fresh copy of the recovered bytes with T's own inputs; Start only by request. */
export const forkRecovered = (bytes: Uint8Array, t: TwoChoices = GRANTED, c: Choices = T, context: Context = contextOf()): ForkReport =>
  forkCheck([new Uint8Array(bytes)], context, { two: twoProgram(), start: null }, c, t);
