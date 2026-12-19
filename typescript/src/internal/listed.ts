// The signed coverage of the entries a prior report lists (spec/alg2/15-replay.md §4 with 06 §§1–4)
// under the local policy of docs/alg2/4-19-replay-coverage.md. ../listed.ts holds the public export
// and documents the entry. The sealed description, its constructor, the private limits a test lowers
// and every checked intermediate never leave this module; the key that lets the 3.20 comparison
// hand back decided coverage states stays here too.

import { evaluationAuthentication, evaluationAuthentications, evaluationRequest, evaluationRequests, type ReplayItem } from "./replay.ts";
import { isReplayQuestion, questionEvaluation, questionRequest, QuestionWork, type ReplayQuestion } from "./question.ts";
import { snapshotRoster, type Candidates, type Disposition, type Entry, type Kept, type Lookup, type RosterEntry } from "./coverage.ts";
import { ResponseWork } from "./response.ts";
import { runListedJoint } from "./decisions.ts";
import { DemandsWork, type Snap } from "./demands.ts";
import { LIMITS as JOINT_LIMITS, type Limits as JointLimits } from "./totals.ts";
import type { Qualification } from "../evidence.ts";
import { requireCallsKey } from "./calls.ts";
import { checkProof } from "../proof.ts";
import { requestOctets, type Request } from "../request.ts";
import { equal, ExecutionLimit, type Work } from "../restricted.ts";
import { ValueWork } from "../value.ts";

const listedKey = Symbol("listed coverage");
/** Only this module may take decided coverage states out of the 3.20 comparison. */
export function requireListedKey(key: unknown): void {
  if (key !== listedKey) throw new TypeError("only the listed coverage check reads decided states");
}

// ---------------------------------------------------------------------------------------------
// Limits

/** The private ceilings of one check, inclusive. They bound work here and add no wire rule. */
export interface ListedLimits {
  /** Listed entries, fitted before the first roster call. */
  readonly entries: number;
  /** Roster entries across all rosters, fitted as each roster arrives before its entries are read. */
  readonly rosters: number;
  /** Member references followed across eligible lists in the comparison. */
  readonly members: number;
  /** Body and proof candidates delivered to the comparison, first proofs and rejected bodies included. */
  readonly candidates: number;
  /** Octets of every q (each charged once in full, repeats included) and every delivered candidate. */
  readonly octets: number;
  /** Distinct recorded authentications, fitted before the proof index is built. */
  readonly authentications: number;
}

export const LISTED_LIMITS: ListedLimits = Object.freeze({
  entries: JOINT_LIMITS.demands,
  rosters: JOINT_LIMITS.rosters,
  members: JOINT_LIMITS.members,
  candidates: JOINT_LIMITS.candidates,
  octets: JOINT_LIMITS.octets,
  authentications: 4_096,
});

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredListed(limits: unknown): ListedLimits {
  if (limits === LISTED_LIMITS) return LISTED_LIMITS;
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(LISTED_LIMITS) as (keyof ListedLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > LISTED_LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    out[k] = n;
  }
  return Object.freeze(out as unknown as ListedLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    checks: 0, passes: 0, negatives: 0,
    rosterCalls: 0, rosters: 0, rosterComparisons: 0, triples: 0, rosterOctets: 0,
    indexed: 0, groups: 0,
    lookups: 0, absent: 0,
    additional: 0, supported: 0,
    bodies: 0, occurrences: 0, links: 0,
    inspections: 0, positions: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;
let demandsOfMeter: (meter: ListedWork) => DemandsWork;

/**
 * Counts of checks of the signed coverage of listed entries. It only accumulates; every allowance
 * and index belongs to one check, nested ones on the same meter included. The 3.20 comparison
 * (roster appearances, q and candidate octets, lookups, deliveries, members, body hashes, the
 * identity and inventory work and every Ed25519 verification, the additional proofs included)
 * counts on demands exactly as a 3.20 meter would.
 */
export class ListedWork {
  readonly #counts = counters();
  readonly #demands = new DemandsWork();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a ListedWork");
      return (meter as ListedWork).#counts;
    };
    demandsOfMeter = (meter) => meter.#demands;
  }

  /** The 3.20 comparison: totals, coverage lookups, deliveries, hashes and verifications. */
  get demands() { return this.#demands; }
  /** Checks begun after every host argument passed; passes; negative answers. */
  get checks() { return this.#counts.checks; }
  get passes() { return this.#counts.passes; }
  get negatives() { return this.#counts.negatives; }
  /** Roster callbacks begun; rosters snapshotted; roster comparisons begun, triples compared and octets examined. */
  get rosterCalls() { return this.#counts.rosterCalls; }
  get rosters() { return this.#counts.rosters; }
  get rosterComparisons() { return this.#counts.rosterComparisons; }
  get triples() { return this.#counts.triples; }
  get rosterOctets() { return this.#counts.rosterOctets; }
  /** Recorded authentications indexed and the distinct Refs among them. */
  get indexed() { return this.#counts.indexed; }
  get groups() { return this.#counts.groups; }
  /** Resolver calls and those answered with null. */
  get lookups() { return this.#counts.lookups; }
  get absent() { return this.#counts.absent; }
  /** Additional proofs checked once each under chapter 03, and those supporting the claimed author. */
  get additional() { return this.#counts.additional; }
  get supported() { return this.#counts.supported; }
  /** Distinct reached bodies, their occurrences and the links sealed into a description. */
  get bodies() { return this.#counts.bodies; }
  get occurrences() { return this.#counts.occurrences; }
  get links() { return this.#counts.links; }
  /** Inspections by position and the positions they examined. */
  get inspections() { return this.#counts.inspections; }
  get positions() { return this.#counts.positions; }

  /** An independent snapshot of this meter's own counts; demands gives the comparison's. */
  toJSON() {
    return { ...this.#counts };
  }
}

// ---------------------------------------------------------------------------------------------
// The sealed description

type Role = "observation" | "receipt";

interface EntryState {
  readonly disposition: Disposition;
  readonly qualification: Qualification;
  readonly digest: Uint8Array | null;
  /** The first issuer position of this entry in the flat issuer arrays, and its count. */
  readonly first: number;
  readonly count: number;
}
interface IssuerState {
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
  /** Body positions; receipt -1 for established silence. */
  readonly observation: number;
  readonly receipt: number;
}
interface BodyState {
  readonly ref: Uint8Array;
  readonly bytes: Uint8Array;
  readonly author: Uint8Array;
  /** Every authentication position of this Ref in wire order, shared by its occurrences and proofs. */
  readonly authentications: Int32Array;
  /** Every occurrence as (entry, issuer within the entry, 0 observation or 1 receipt), entry then issuer order. */
  readonly occurrences: Int32Array;
}
interface DescriptionState {
  readonly question: ReplayQuestion;
  readonly entries: readonly EntryState[];
  readonly issuers: readonly IssuerState[];
  readonly bodies: readonly BodyState[];
  /** The body position of each authentication position. */
  readonly authentications: Int32Array;
}

const sealedDescription = Symbol("listed coverage");
let constructDescription: (state: DescriptionState) => ListedCoverage;
let openDescription: (x: unknown) => DescriptionState | null;

/**
 * The authenticated statements behind each listed entry of one matched report
 * (docs/alg2/4-19-replay-coverage.md). It establishes no execution: the program may never demand an
 * entry, and rows, actual demand, strictness from use and the prior claim stay unchecked. No
 * verified flag, permission or wire form. Immutable.
 */
export class ListedCoverage {
  readonly #state: DescriptionState;
  private constructor(token: typeof sealedDescription, state: DescriptionState) {
    if (token !== sealedDescription) throw new TypeError("only a passing check describes listed coverage");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructDescription = (state) => new ListedCoverage(sealedDescription, state);
    openDescription = (x) => (typeof x === "object" && x !== null && #state in x ? (x as ListedCoverage).#state : null);
  }
}

function descriptionOf(x: unknown): DescriptionState {
  const s = openDescription(x);
  if (s === null) throw new TypeError("expected a ListedCoverage");
  return s;
}

/** What a verification reads of one passing check (docs/alg2/4-20-verify-replay.md), borrowed and never handed out. */
export interface ListedEvidence {
  readonly entries: readonly { readonly first: number; readonly count: number }[];
  readonly issuers: readonly { readonly issuer: Uint8Array; readonly observer: Uint8Array; readonly observation: number; readonly receipt: number }[];
  readonly bodies: readonly { readonly ref: Uint8Array; readonly bytes: Uint8Array; readonly authentications: Int32Array; readonly occurrences: Int32Array }[];
}
/** The checked entries, issuers and bodies of a genuine description, for the verifier in ./calls.ts alone. */
export function listedEvidence(key: unknown, x: unknown): ListedEvidence {
  requireCallsKey(key);
  return descriptionOf(x);
}
function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the description");
  return i;
}
const copy = (b: Uint8Array) => new Uint8Array(b);
const ROLES: readonly Role[] = Object.freeze(["observation", "receipt"]);

/** Whether x is a genuine description. Reads no caller-defined property. */
export function isListedCoverage(x: unknown): x is ListedCoverage { return openDescription(x) !== null; }
/** The original 4.18 match, a shared sealed handle. */
export function listedQuestion(x: ListedCoverage): ReplayQuestion { return descriptionOf(x).question; }
/** Counts: entries (the evaluation's requests), distinct reached bodies and authentications (the evaluation's). */
export function listedEntries(x: ListedCoverage): number { return descriptionOf(x).entries.length; }
export function listedBodies(x: ListedCoverage): number { return descriptionOf(x).bodies.length; }
export function listedAuthentications(x: ListedCoverage): number { return descriptionOf(x).authentications.length; }

/** Entry p: its disposition, qualification, a fresh copy of its digest or null, and its issuer count. */
export function listedEntry(x: ListedCoverage, p: number, meter: ListedWork = new ListedWork()): {
  readonly disposition: Disposition; readonly qualification: Qualification; readonly digest: Uint8Array | null; readonly issuers: number;
} {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const e = s.entries[position(p, s.entries.length)]!;
  c.inspections++;
  c.positions++;
  return { disposition: e.disposition, qualification: e.qualification, digest: e.digest === null ? null : copy(e.digest), issuers: e.count };
}

function issuerAt(s: DescriptionState, p: unknown, i: unknown): IssuerState {
  const e = s.entries[position(p, s.entries.length)]!;
  return s.issuers[e.first + position(i, e.count)]!;
}

/**
 * Issuer i of entry p, in evaluation order: fresh copies of its Key and pinned observer, its
 * observation's body position and its receipt's, or null for established silence.
 */
export function listedIssuer(x: ListedCoverage, p: number, i: number, meter: ListedWork = new ListedWork()): {
  readonly issuer: Uint8Array; readonly observer: Uint8Array; readonly observation: number; readonly receipt: number | null;
} {
  const c = countsOf(meter);
  const r = issuerAt(descriptionOf(x), p, i);
  c.inspections++;
  c.positions++;
  return { issuer: copy(r.issuer), observer: copy(r.observer), observation: r.observation, receipt: r.receipt < 0 ? null : r.receipt };
}

/** The body position behind issuer i of entry p in one role. A receipt on silence throws RangeError. */
export function listedOccurrence(x: ListedCoverage, p: number, i: number, role: Role, meter: ListedWork = new ListedWork()): number {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  if (role !== "observation" && role !== "receipt") throw new TypeError("a role is observation or receipt");
  const r = issuerAt(s, p, i);
  const b = role === "observation" ? r.observation : r.receipt;
  if (b < 0) throw new RangeError("a silent issuer has no receipt");
  c.inspections++;
  c.positions++;
  return b;
}

/** Body b: fresh copies of its Ref, its exact bytes and its claimed author, and the counts of its two lists. */
export function listedBody(x: ListedCoverage, b: number, meter: ListedWork = new ListedWork()): {
  readonly ref: Uint8Array; readonly bytes: Uint8Array; readonly author: Uint8Array; readonly authentications: number; readonly occurrences: number;
} {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const body = s.bodies[position(b, s.bodies.length)]!;
  c.inspections++;
  c.positions++;
  return {
    ref: copy(body.ref), bytes: copy(body.bytes), author: copy(body.author),
    authentications: body.authentications.length, occurrences: body.occurrences.length / 3,
  };
}

/** The k-th authentication position of body b, in wire order. */
export function bodyAuthentication(x: ListedCoverage, b: number, k: number, meter: ListedWork = new ListedWork()): number {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const list = s.bodies[position(b, s.bodies.length)]!.authentications;
  const a = list[position(k, list.length)]!;
  c.inspections++;
  c.positions++;
  return a;
}

function occurrenceOf(list: Int32Array, k: unknown): { readonly entry: number; readonly issuer: number; readonly role: Role } {
  const j = position(k, list.length / 3) * 3;
  return { entry: list[j]!, issuer: list[j + 1]!, role: ROLES[list[j + 2]!]! };
}

/** The k-th occurrence of body b: its (entry, issuer, role), entry then issuer order. */
export function bodyOccurrence(x: ListedCoverage, b: number, k: number, meter: ListedWork = new ListedWork()): {
  readonly entry: number; readonly issuer: number; readonly role: Role;
} {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const o = occurrenceOf(s.bodies[position(b, s.bodies.length)]!.occurrences, k);
  c.inspections++;
  c.positions++;
  return o;
}

/** The body position behind authentication a. The proof itself stays in the evaluation. */
export function authenticationBody(x: ListedCoverage, a: number, meter: ListedWork = new ListedWork()): number {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const b = s.authentications[position(a, s.authentications.length)]!;
  c.inspections++;
  c.positions++;
  return b;
}

/** The number of occurrences authentication a supports: those of its body. */
export function authenticationOccurrences(x: ListedCoverage, a: number, meter: ListedWork = new ListedWork()): number {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const b = s.authentications[position(a, s.authentications.length)]!;
  c.inspections++;
  c.positions++;
  return s.bodies[b]!.occurrences.length / 3;
}

/** The k-th (entry, issuer, role) that authentication a supports, through its body's shared list. */
export function authenticationOccurrence(x: ListedCoverage, a: number, k: number, meter: ListedWork = new ListedWork()): {
  readonly entry: number; readonly issuer: number; readonly role: Role;
} {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const b = s.authentications[position(a, s.authentications.length)]!;
  const o = occurrenceOf(s.bodies[b]!.occurrences, k);
  c.inspections++;
  c.positions++;
  return o;
}

// ---------------------------------------------------------------------------------------------
// The check

export type ListedResult =
  | { readonly ok: true; readonly description: ListedCoverage }
  | { readonly ok: false };

export const NEGATIVE: ListedResult = Object.freeze({ ok: false });

/** A free function of (recipient column position, q): the accepted 3.18 roster, or null for none. */
export type Roster = (column: number, question: Request) => readonly RosterEntry[] | null;
/** A free function of one copied Ref: candidate body views, or null for absence. */
export type Resolve = (ref: Uint8Array) => readonly Uint8Array[] | null;

const latin1 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");

/** The recorded proofs of one Ref: their positions and complete bytes in wire order. Only the first is ever delivered. */
interface Group {
  readonly positions: number[];
  readonly proofs: Uint8Array[];
}

/**
 * One check (docs/alg2/4-19-replay-coverage.md, "One check"). Host misuse throws TypeError: the
 * meter, the private limits, the description, then the roster and resolver functions. A local stop
 * throws ExecutionLimit and a host exception propagates, each with no result.
 */
export function checkListedFor(description: unknown, roster: unknown, resolve: unknown, meter: unknown, requested: unknown = LISTED_LIMITS): ListedResult {
  // Step 1: preflight.
  const c = countsOf(meter);
  const limits = loweredListed(requested);
  if (!isReplayQuestion(description)) throw new TypeError("expected a ReplayQuestion from matchReplayQuestion");
  if (typeof roster !== "function") throw new TypeError("the roster must be a function");
  if (typeof resolve !== "function") throw new TypeError("the resolver must be a function");
  const rosterOf = roster as Roster;
  const resolver = resolve as Resolve;
  c.checks++;
  const negative = (): ListedResult => {
    c.negatives++;
    return NEGATIVE;
  };
  const dm = demandsOfMeter(meter as ListedWork);
  const work: Work = ValueWork.budget(ResponseWork.valueMeter(DemandsWork.responseMeter(dm)));
  const totals = DemandsWork.totals(dm, {
    demands: limits.entries, rosters: limits.rosters, members: limits.members, candidates: limits.candidates, octets: limits.octets,
  } satisfies JointLimits);
  const qm = new QuestionWork();
  const ev: ReplayItem = questionEvaluation(description);
  const m = evaluationRequests(ev);

  // Step 2: each roster once, in evaluation order, compared with the recorded issuers and pins.
  totals.demands(m);
  const questions: Request[] = [];
  const stricts: boolean[] = [];
  const rosters: Entry[][] = [];
  for (let p = 0; p < m; p += 1) {
    const { column, question } = questionRequest(description, p, qm);
    c.rosterCalls++;
    const reply: unknown = rosterOf(column, question);
    if (reply === null) return negative(); // no established roster
    const entries = snapshotRoster(work, reply, totals); // count first, single reads, copies, order, duplicates
    c.rosters++;
    const recorded = evaluationRequest(ev, p);
    const authorities = recorded.authorities;
    c.rosterComparisons++;
    if (entries.length === 0 || entries.length !== authorities.length) return negative();
    for (let i = 0; i < entries.length; i += 1) {
      const e = entries[i]!;
      const a = authorities[i]!;
      c.triples++;
      if (e.pin === null) return negative(); // a missing pin
      if (!same(c, e.issuer, a.issuer) || !same(c, e.pin.observer, a.observer) || !same(c, e.pin.observation, a.observation)) return negative();
    }
    questions.push(question);
    stricts.push(recorded.strict);
    rosters.push(entries);
  }

  // Step 3: the recorded authentications, fitted, then indexed once by exact Ref in wire order.
  const n = evaluationAuthentications(ev);
  if (n > limits.authentications) throw new ExecutionLimit(`an evaluation records more than ${limits.authentications} authentications`);
  const index = new Map<string, Group>();
  const refs: Uint8Array[] = [];
  const proofs: Uint8Array[] = [];
  for (let a = 0; a < n; a += 1) {
    const { proof, ref } = evaluationAuthentication(ev, a);
    c.indexed++;
    refs.push(ref);
    proofs.push(proof);
    const k = latin1(ref);
    let g = index.get(k);
    if (g === undefined) {
      g = { positions: [], proofs: [] };
      index.set(k, g);
      c.groups++;
    }
    g.positions.push(a);
    g.proofs.push(proof);
  }

  // Step 4: one 3.20 comparison of the entries as probes. Each lookup selects only the first
  // recorded proof for its Ref, by the address 3.18 gave, before the resolver sees a copy.
  for (const question of questions) totals.octets(requestOctets(question)); // repeats included
  const lookup: Lookup = (ref) => {
    const g = index.get(latin1(ref));
    const selected: readonly Uint8Array[] = g === undefined ? [] : [g.proofs[0]!];
    const f = resolver;
    c.lookups++;
    const bodies: unknown = f(new Uint8Array(ref));
    if (bodies === null) {
      c.absent++;
      return null;
    }
    if (!Array.isArray(bodies)) throw new TypeError("a resolver returns an array of candidate bodies or null");
    return { bodies, proofs: selected } as Candidates;
  };
  const snaps: Snap[] = questions.map((request, p) => ({ mode: "probe", request, entries: rosters[p]!, lookup, supplied: null }));
  const joint = runListedJoint(listedKey, snaps, dm, totals);

  // Step 5: identity, inventory and every individual decision; then strict entries need complete.
  if (joint.outcome !== "passed") return negative();
  const states = joint.states;
  for (let p = 0; p < m; p += 1) if (stricts[p] === true && states[p]!.disposition !== "complete") return negative();

  // Step 6: group the established occurrences by exact Ref, then account for every authentication.
  const bodyOf = new Map<string, number>();
  const bodies: { ref: Uint8Array; bytes: Uint8Array; author: Uint8Array; kept: Kept; occurrences: number[] }[] = [];
  const entries: EntryState[] = [];
  const issuers: IssuerState[] = [];
  const occur = (kept: Kept, author: Uint8Array, p: number, i: number, role: number): number => {
    const k = latin1(kept.ref);
    let b = bodyOf.get(k);
    if (b === undefined) {
      b = bodies.length;
      bodyOf.set(k, b);
      bodies.push({ ref: kept.ref, bytes: kept.bytes, author, kept, occurrences: [] });
      c.bodies++;
    }
    bodies[b]!.occurrences.push(p, i, role);
    c.occurrences++;
    return b;
  };
  for (let p = 0; p < m; p += 1) {
    const s = states[p]!;
    const first = issuers.length;
    s.issuers.forEach((x, i) => {
      const observation = occur(x.observation, x.observer, p, i, 0);
      const receipt = x.receipt === null ? -1 : occur(x.receipt, x.issuer, p, i, 1);
      issuers.push(Object.freeze({ issuer: x.issuer, observer: x.observer, observation, receipt }));
    });
    entries.push(Object.freeze({ disposition: s.disposition, qualification: s.qualification, digest: s.digest, first, count: s.issuers.length }));
  }
  const authentications = new Int32Array(n);
  for (let a = 0; a < n; a += 1) {
    const k = latin1(refs[a]!);
    const b = bodyOf.get(k);
    if (b === undefined) return negative(); // an unused authentication
    const body = bodies[b]!;
    const g = index.get(k)!;
    if (g.positions[0] === a) {
      // The comparison accepted this very proof, the only one it was given for this Ref.
      if (body.kept.proofs.length !== 1 || !equal(body.kept.proofs[0]!, proofs[a]!)) throw new Error("a reached body rests on its first recorded proof");
    } else {
      // An additional proof: once, under chapter 03, with the established Ref and claimed author.
      c.additional++;
      const proof = proofs[a]!;
      // As in 3.18, a proof whose signer slot is not the claimed author never reaches the Ed25519
      // predicate: a co-signature cannot support authorship, valid or not.
      if (!slot(proof, SIGNER_AT, body.author)) return negative();
      const r = checkProof(body.ref, body.author, proof, work);
      if (!r.ok || !r.supportsAuthor) return negative();
      c.supported++;
    }
    authentications[a] = b;
  }

  // Seal: each body's two lists, shared by its occurrences and its proofs.
  const sealed: BodyState[] = bodies.map((body) => {
    const g = index.get(latin1(body.ref));
    // A reached body without any recorded proof would have failed its 3.18 decision.
    if (g === undefined) throw new Error("a reached body has a recorded proof");
    return Object.freeze({
      ref: body.ref, bytes: body.bytes, author: body.author, authentications: Int32Array.from(g.positions), occurrences: Int32Array.from(body.occurrences),
    });
  });
  // One link per occurrence and one per authentication.
  c.links += bodies.reduce((sum, body) => sum + body.occurrences.length / 3, 0) + n;
  c.passes++;
  return Object.freeze({
    ok: true,
    description: constructDescription(Object.freeze({
      question: description, entries: Object.freeze(entries), issuers: Object.freeze(issuers), bodies: Object.freeze(sealed), authentications,
    })),
  });
}

/** Offset of the signer Key inside a 167-octet chapter 03 proof (03 §1). */
const SIGNER_AT = 35;
function slot(proof: Uint8Array, at: number, expected: Uint8Array): boolean {
  if (proof.length !== 167) return false;
  for (let i = 0; i < 32; i += 1) if (proof[at + i] !== expected[i]) return false;
  return true;
}

/** Exact octets of two 32-octet fields through the first difference. */
function same(c: Counters, a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      c.rosterOctets += i + 1;
      return false;
    }
  }
  c.rosterOctets += a.length;
  return true;
}
