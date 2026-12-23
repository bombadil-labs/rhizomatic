// Signed coverage verification for listed replay entries: spec/alg2/15-replay.md §4 and 06-receipts.md §§1–4.

import { evaluationAuthentication, evaluationAuthentications, evaluationRequest, evaluationRequests, type ReplayItem } from "./replay.ts";
import { isReplayQuestion, questionEvaluation, questionRequest, type ReplayQuestion } from "./question.ts";
import { snapshotRoster, type Candidates, type Disposition, type Entry, type Kept, type Lookup, type RosterEntry } from "./coverage.ts";
import { Budget } from "./budget.ts";
import { runListedJoint } from "./decisions.ts";
import type { Snap } from "./demands.ts";
import type { Qualification } from "./evidence.ts";
import { checkProof } from "./proof.ts";
import { requestOctets, type Request } from "./request.ts";
import { equal } from "./restricted.ts";
import { latin1, sameOctets } from "./octets.ts";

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

interface ListedEvidence {
  readonly entries: readonly { readonly first: number; readonly count: number }[];
  readonly issuers: readonly { readonly issuer: Uint8Array; readonly observer: Uint8Array; readonly observation: number; readonly receipt: number }[];
  readonly bodies: readonly { readonly ref: Uint8Array; readonly bytes: Uint8Array; readonly authentications: Int32Array; readonly occurrences: Int32Array }[];
}
/** The checked entries, issuers and bodies of a genuine description, for ./reproduce.ts. */
export function listedEvidence(x: unknown): ListedEvidence {
  return descriptionOf(x);
}

export type ListedResult =
  | { readonly ok: true; readonly description: ListedCoverage }
  | { readonly ok: false };

export const NEGATIVE: ListedResult = Object.freeze({ ok: false });

export type Roster = (column: number, question: Request) => readonly RosterEntry[] | null;
/** A free function of one copied Ref: candidate body views, or null for absence. */
export type Resolve = (ref: Uint8Array) => readonly Uint8Array[] | null;

/** The recorded proofs of one Ref: their positions and complete bytes in wire order. Only the first is ever delivered. */
interface Group {
  readonly positions: number[];
  readonly proofs: Uint8Array[];
}

export function checkListedIn(
  description: unknown,
  roster: unknown,
  resolve: unknown,
  budget: Budget = new Budget(),
): ListedResult {
  // Step 1: preflight.
  if (!isReplayQuestion(description)) throw new TypeError("expected a ReplayQuestion");
  if (typeof roster !== "function") throw new TypeError("the roster must be a function");
  if (typeof resolve !== "function") throw new TypeError("the resolver must be a function");
  const rosterOf = roster as Roster;
  const resolver = resolve as Resolve;
  const ev: ReplayItem = questionEvaluation(description);
  const m = evaluationRequests(ev);

  // Step 2: each roster once, in evaluation order, compared with the recorded issuers and pins.
  budget.spendKeyColumns(m);
  const questions: Request[] = [];
  const stricts: boolean[] = [];
  const rosters: Entry[][] = [];
  for (let p = 0; p < m; p += 1) {
    const { column, question } = questionRequest(description, p);
    const reply: unknown = rosterOf(column, question);
    if (reply === null) return NEGATIVE; // no established roster
    const entries = snapshotRoster(reply, budget); // count first, single reads, copies, order, duplicates
    const recorded = evaluationRequest(ev, p);
    const authorities = recorded.authorities;
    if (entries.length === 0 || entries.length !== authorities.length) return NEGATIVE;
    for (let i = 0; i < entries.length; i += 1) {
      const e = entries[i]!;
      const a = authorities[i]!;
      if (e.pin === null) return NEGATIVE; // a missing pin
      if (!sameOctets(e.issuer, a.issuer) || !sameOctets(e.pin.observer, a.observer) || !sameOctets(e.pin.observation, a.observation)) return NEGATIVE;
    }
    questions.push(question);
    stricts.push(recorded.strict);
    rosters.push(entries);
  }

  // Step 3: the recorded authentications, fitted, then indexed once by exact Ref in wire order.
  const n = evaluationAuthentications(ev);
  budget.step(n);
  const index = new Map<string, Group>();
  const refs: Uint8Array[] = [];
  const proofs: Uint8Array[] = [];
  for (let a = 0; a < n; a += 1) {
    const { proof, ref } = evaluationAuthentication(ev, a);
    refs.push(ref);
    proofs.push(proof);
    const k = latin1(ref);
    let g = index.get(k);
    if (g === undefined) {
      g = { positions: [], proofs: [] };
      index.set(k, g);
    }
    g.positions.push(a);
    g.proofs.push(proof);
  }

  for (const question of questions) budget.spendOutputOctets(requestOctets(question), "listed questions"); // repeats included
  const lookup: Lookup = (ref) => {
    const g = index.get(latin1(ref));
    const selected: readonly Uint8Array[] = g === undefined ? [] : [g.proofs[0]!];
    const f = resolver;
    const bodies: unknown = f(new Uint8Array(ref));
    if (bodies === null) return null;
    if (!Array.isArray(bodies)) throw new TypeError("a resolver returns an array of candidate bodies or null");
    return { bodies, proofs: selected } as Candidates;
  };
  const snaps: Snap[] = questions.map((request, p) => ({ mode: "probe", request, entries: rosters[p]!, lookup, supplied: null }));
  const joint = runListedJoint(snaps, budget);

  // Step 5: identity, inventory and every individual decision; then strict entries need complete.
  if (joint.outcome !== "passed") return NEGATIVE;
  const states = joint.states;
  for (let p = 0; p < m; p += 1) if (stricts[p] === true && states[p]!.disposition !== "complete") return NEGATIVE;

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
    }
    bodies[b]!.occurrences.push(p, i, role);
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
    if (b === undefined) return NEGATIVE; // an unused authentication
    const body = bodies[b]!;
    const g = index.get(k)!;
    if (g.positions[0] === a) {
      // The comparison accepted this very proof, the only one it was given for this Ref.
      if (body.kept.proofs.length !== 1 || !equal(body.kept.proofs[0]!, proofs[a]!)) throw new Error("a reached body rests on its first recorded proof");
    } else {
      // An additional proof: once, under chapter 03, with the established Ref and claimed author.
      const proof = proofs[a]!;
      // A proof whose signer slot differs from the claimed author never reaches Ed25519: a co-signature cannot support authorship.
      if (!slot(proof, SIGNER_AT, body.author)) return NEGATIVE;
      const r = checkProof(body.ref, body.author, proof);
      if (!r.ok || !r.supportsAuthor) return NEGATIVE;
    }
    authentications[a] = b;
  }

  // Seal: each body's two lists, shared by its occurrences and its proofs.
  const sealed: BodyState[] = bodies.map((body) => {
    const g = index.get(latin1(body.ref));
    // Invariant: a reached body without a recorded proof would already have failed coverage.
    if (g === undefined) throw new Error("a reached body has a recorded proof");
    return Object.freeze({
      ref: body.ref, bytes: body.bytes, author: body.author, authentications: Int32Array.from(g.positions), occurrences: Int32Array.from(body.occurrences),
    });
  });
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
