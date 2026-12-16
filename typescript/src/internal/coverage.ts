// Internal traversal for 3.18. Only ../coverage.ts can seal a successful decision.
import { isUint8Array } from "node:util/types";
import { decodeEvidence, EvidenceWork, type DecodeEvidenceResult, type Qualification } from "../evidence.ts";
import { checkProof } from "../proof.ts";
import { isRequest, sameRequest, type Request } from "../request.ts";
import { compareBytes, equal, ExecutionLimit, Work } from "../restricted.ts";
import type { Totals } from "./totals.ts";

/** Local ceilings of one call, inclusive. A private execution policy, not a wire rule. */
export const MAX_ROSTER = 1_024;
export const MAX_FOLLOWED = 65_536;
export const MAX_CANDIDATES = 4_096;
export const MAX_CANDIDATE_OCTETS = 16_777_216;

/** Every chapter 03 proof has exactly this length. Any other length cannot authenticate. */
const PROOF_OCTETS = 167;
/** Offsets of the signer Key and the Ref payloads inside a well-formed proof (03 §1). */
const SIGNER_AT = 35;
const REF_AT = 69;

/** A trusted observer Key J and the exact Ref of its observation of one issuer. */
export interface Pin {
  readonly observer: Uint8Array;
  readonly observation: Uint8Array;
}

/** One accepted issuer K with its pin, or an explicit null for a missing pin. */
export interface RosterEntry {
  readonly issuer: Uint8Array;
  readonly pin: Pin | null;
}

/** Candidate body and proof octets held at one address. Either array may be empty. */
export interface Candidates {
  readonly bodies: readonly Uint8Array[];
  readonly proofs: readonly Uint8Array[];
}

/** A synchronous lookup by Ref over a fixed authorized snapshot. null is a missing result. */
export type Lookup = (ref: Uint8Array) => Candidates | null;

export type Disposition = "complete" | "unavailable";

/**
 * Counts for one or more coverage calls. Body framing, copies, hashing, comparisons,
 * verifications and the fraction budget stay on Work; evidence recognition on EvidenceWork.
 * The meter only accumulates counts. Per-call limits and caches never live here, so a callback
 * that holds the meter cannot change a running call.
 */
export class CoverageWork {
  readonly #evidence: EvidenceWork;
  #issuers = 0;
  #lookups = 0;
  #misses = 0;
  #members = 0;
  #candidates = 0;
  #octets = 0;
  #repeats = 0;
  #ignored = 0;
  #proofs = 0;
  #retained = 0;

  constructor(evidence: EvidenceWork = new EvidenceWork()) {
    EvidenceWork.requestMeter(evidence); // TypeError for anything but an EvidenceWork.
    this.#evidence = evidence;
  }

  get evidence() { return this.#evidence; }
  get work() { return EvidenceWork.budget(this.#evidence); }
  /** Roster entries visited in Key order. */
  get issuers() { return this.#issuers; }
  /** Distinct addresses given to the lookup, misses included. */
  get lookups() { return this.#lookups; }
  /** Lookups that returned a missing result. */
  get misses() { return this.#misses; }
  /** Member references followed from eligible lists. */
  get members() { return this.#members; }
  /** Body and proof candidates delivered, repeats and refused inputs included. */
  get candidates() { return this.#candidates; }
  /** Octets of those candidates. */
  get octets() { return this.#octets; }
  /** SHA-256 calls on the shared Work meter. During coverage only accepted assertions are hashed. */
  get hashes() { return Work.hashCount(EvidenceWork.budget(this.#evidence)); }
  /** Candidate bodies equal to the representative at their address, never hashed. */
  get repeats() { return this.#repeats; }
  /** Candidate bodies refused or at another address. */
  get ignored() { return this.#ignored; }
  /** Distinct 167-octet proof candidates examined for authorship. */
  get proofs() { return this.#proofs; }
  /** Octets of body Refs, bytes and author proofs kept in a decided result. */
  get retained() { return this.#retained; }

  toJSON() {
    return {
      issuers: this.#issuers,
      lookups: this.#lookups,
      misses: this.#misses,
      members: this.#members,
      candidates: this.#candidates,
      octets: this.#octets,
      hashes: Work.hashCount(EvidenceWork.budget(this.#evidence)),
      repeats: this.#repeats,
      ignored: this.#ignored,
      proofs: this.#proofs,
      retained: this.#retained,
      evidence: this.#evidence.toJSON(),
      work: EvidenceWork.budget(this.#evidence).toJSON(),
    };
  }

  // Private fields throughout: a caller can shadow the public getters.
  static evidenceMeter(m: CoverageWork): EvidenceWork { return m.#evidence; }
  static issuer(m: CoverageWork): void { m.#issuers++; }
  static lookup(m: CoverageWork): void { m.#lookups++; }
  static miss(m: CoverageWork): void { m.#misses++; }
  static member(m: CoverageWork): void { m.#members++; }
  static candidates(m: CoverageWork, n: number): void { m.#candidates += n; }
  static octets(m: CoverageWork, n: number): void { m.#octets += n; }
  static repeat(m: CoverageWork): void { m.#repeats++; }
  static ignore(m: CoverageWork): void { m.#ignored++; }
  static proof(m: CoverageWork): void { m.#proofs++; }
  static retain(m: CoverageWork, n: number): void { m.#retained += n; }
}

// ---------------------------------------------------------------------------------------------
// The decided result

export interface Kept {
  readonly ref: Uint8Array;
  readonly bytes: Uint8Array;
  readonly proofs: readonly Uint8Array[];
}
interface KeptIssuer {
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
  readonly observation: Kept;
  readonly receipt: Kept | null;
}
export interface State {
  readonly request: Request;
  readonly disposition: Disposition;
  readonly qualification: Qualification;
  readonly digest: Uint8Array | null;
  readonly issuers: readonly KeptIssuer[];
}

// ---------------------------------------------------------------------------------------------
// Host inputs

/** The real view extent of a caller Uint8Array, read once, or null for another kind of value. */
function extent(value: unknown): number | null {
  if (!isUint8Array(value)) return null;
  return Reflect.get(Uint8Array.prototype, "length", value) as number;
}

/** A private copy of exactly length octets from the real view. */
function own(work: Work, value: Uint8Array, length: number): Uint8Array {
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", value);
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", value);
  Work.copy(work, length);
  return new Uint8Array(new Uint8Array(buffer, offset, length));
}

function key32(work: Work, value: unknown, what: string): Uint8Array {
  if (extent(value) !== 32) throw new TypeError(`${what} must be a 32-octet Uint8Array`);
  return own(work, value as Uint8Array, 32);
}

// A proxy around an array can report a length that no actual array could have.
function arrayLength(array: readonly unknown[]): number {
  const n = array.length;
  if (!Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError("invalid array length");
  return n;
}

export interface Entry {
  readonly issuer: Uint8Array;
  readonly pin: { readonly observer: Uint8Array; readonly observation: Uint8Array } | null;
}

/**
 * Snapshot the entire roster before any lookup: bound the count before reading entries, read
 * each field once, copy each Key and Ref, then order by unsigned Key and refuse duplicates.
 * A comparison over several demands also charges the count to its joint total.
 */
export function snapshotRoster(work: Work, roster: unknown, totals: Totals | null): Entry[] {
  if (!Array.isArray(roster)) throw new TypeError("the roster must be an array");
  const count = arrayLength(roster);
  if (count > MAX_ROSTER) throw new ExecutionLimit(`a roster exceeds ${MAX_ROSTER} entries`);
  totals?.rosters(count);
  const entries: Entry[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw: unknown = roster[i];
    if (typeof raw !== "object" || raw === null) throw new TypeError("each roster entry must be an object");
    const fields = raw as Record<string, unknown>;
    const issuer = key32(work, fields.issuer, "an issuer");
    const pin: unknown = fields.pin;
    if (pin === null) {
      entries.push({ issuer, pin: null });
      continue;
    }
    if (typeof pin !== "object") throw new TypeError("a pin must be an object or an explicit null");
    const p = pin as Record<string, unknown>;
    const observer = key32(work, p.observer, "an observer");
    const observation = key32(work, p.observation, "an observation Ref");
    entries.push({ issuer, pin: { observer, observation } });
  }
  entries.sort((a, b) => compareBytes(a.issuer, b.issuer, work));
  for (let i = 1; i < entries.length; i += 1) {
    if (equal(entries[i - 1]!.issuer, entries[i]!.issuer)) throw new TypeError("a roster names each issuer once");
  }
  return entries;
}

// ---------------------------------------------------------------------------------------------
// Resolution by address

type Accepted = DecodeEvidenceResult & { readonly ok: true };

interface Found {
  readonly kind: "found";
  readonly bytes: Uint8Array;
  readonly decoded: Accepted;
  /** Distinct 167-octet proof candidates at this address, keyed by their whole octets. */
  readonly candidates: Map<string, Uint8Array>;
  /** Cached properties of this body, never of a use: equality of its q and its author proofs. */
  sameQ: boolean | undefined;
  authors: Uint8Array[] | undefined;
}
type Bucket = { readonly kind: "absent" } | { readonly kind: "conflict" } | Found;

const ABSENT = Object.freeze({ kind: "absent" } as const);
const CONFLICT = Object.freeze({ kind: "conflict" } as const);
const latin1 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");

/** Per-call state: fresh for every call, never on the meter and never shared with a nested call. */
class Call {
  readonly #m: CoverageWork;
  readonly #ev: EvidenceWork;
  readonly #work: Work;
  readonly #expected: Request;
  readonly #lookup: Lookup;
  readonly #label: ((ref: Uint8Array) => Uint8Array) | null;
  readonly #totals: Totals | null;
  readonly #cache = new Map<string, Bucket>();
  /** Every accepted body at a demanded address, in order of resolution, eligible or not. */
  readonly encountered: Found[] = [];
  #followed = 0;
  #candidates = 0;
  #octets = 0;

  constructor(
    m: CoverageWork,
    expected: Request,
    lookup: Lookup,
    label: ((ref: Uint8Array) => Uint8Array) | null,
    totals: Totals | null,
  ) {
    this.#m = m;
    this.#ev = CoverageWork.evidenceMeter(m);
    this.#work = EvidenceWork.budget(this.#ev);
    this.#expected = expected;
    this.#lookup = lookup;
    this.#label = label;
    this.#totals = totals;
  }

  get work(): Work { return this.#work; }

  /** Charge a list of member references before following any of them. */
  follow(count: number): void {
    this.#followed += count;
    if (this.#followed > MAX_FOLLOWED) throw new ExecutionLimit(`a call follows more than ${MAX_FOLLOWED} members`);
    this.#totals?.members(count);
  }

  /** Each distinct address is resolved at most once per call, misses included. */
  resolve(ref: Uint8Array): Bucket {
    const k = latin1(ref);
    const cached = this.#cache.get(k);
    if (cached !== undefined) return cached;
    const bucket = this.#fetch(ref);
    this.#cache.set(k, bucket);
    if (bucket.kind === "found") this.encountered.push(bucket);
    return bucket;
  }

  #fetch(ref: Uint8Array): Bucket {
    const m = this.#m;
    const work = this.#work;
    CoverageWork.lookup(m);
    // Pass only the copied address. A method call would give the provider this Call as its receiver.
    const lookup = this.#lookup;
    const reply: unknown = lookup(new Uint8Array(ref));
    if (reply === null) {
      CoverageWork.miss(m);
      return ABSENT;
    }
    if (typeof reply !== "object") throw new TypeError("a lookup returns candidates or null");
    const fields = reply as Record<string, unknown>;
    const bodies: unknown = fields.bodies;
    const proofs: unknown = fields.proofs;
    if (!Array.isArray(bodies) || !Array.isArray(proofs)) throw new TypeError("a lookup returns arrays of bodies and proofs");
    const nb = arrayLength(bodies);
    const np = arrayLength(proofs);
    // Bound the whole pair before reading any entry.
    this.#candidates += nb + np;
    if (this.#candidates > MAX_CANDIDATES) throw new ExecutionLimit(`a call reads more than ${MAX_CANDIDATES} candidates`);
    this.#totals?.candidates(nb + np);
    CoverageWork.candidates(m, nb + np);

    let found: Found | null = null;
    let conflict = false;
    for (let i = 0; i < nb; i += 1) {
      const entry: unknown = bodies[i];
      const length = this.#charge(entry);
      const copy = own(work, entry as Uint8Array, length);
      if (conflict) continue;
      // A repeat is compared to the one representative, never hashed or decoded again.
      if (found !== null && found.bytes.length === length && compareBytes(found.bytes, copy, work) === 0) {
        CoverageWork.repeat(m);
        continue;
      }
      const decoded = this.#label === null
        ? decodeEvidence(copy, ref, this.#ev)
        : decodeEvidence(copy, undefined, this.#ev);
      if (!decoded.ok || (this.#label !== null && !equal(this.#label(decoded.ref), ref))) {
        CoverageWork.ignore(m); // refused, or at another address
        continue;
      }
      if (found === null) {
        found = { kind: "found", bytes: decoded.bytes, decoded, candidates: new Map(), sameQ: undefined, authors: undefined };
      } else {
        conflict = true; // unequal accepted bytes at one address, in either arrival order
      }
    }
    for (let i = 0; i < np; i += 1) {
      const entry: unknown = proofs[i];
      const length = this.#charge(entry);
      // Proofs need a unique body. Any length but 167 cannot authenticate and is never copied.
      if (found === null || conflict || length !== PROOF_OCTETS) continue;
      const copy = own(work, entry as Uint8Array, length);
      const k = latin1(copy);
      if (!found.candidates.has(k)) found.candidates.set(k, copy);
    }
    if (conflict) return CONFLICT;
    // Symbolic labels can exercise a conflict, never supply a body at a false address.
    if (found === null || (this.#label !== null && !equal(found.decoded.ref, ref))) return ABSENT;
    return found;
  }

  /** Read one candidate's real extent and charge its octets before copying it. */
  #charge(entry: unknown): number {
    const length = extent(entry);
    if (length === null) throw new TypeError("each candidate must be a Uint8Array");
    this.#octets += length;
    if (this.#octets > MAX_CANDIDATE_OCTETS) {
      throw new ExecutionLimit(`a call reads more than ${MAX_CANDIDATE_OCTETS} candidate octets`);
    }
    this.#totals?.octets(length);
    CoverageWork.octets(this.#m, length);
    return length;
  }

  /** Whether the body's embedded q is the entire expected q. Compared once per address. */
  sameQ(b: Found): boolean {
    if (b.sameQ === undefined) {
      const d = b.decoded;
      const q = d.kind === "receipt" ? d.receipt.request : d.kind === "observation" ? d.observation.request : null;
      b.sameQ = q !== null && sameRequest(q, this.#expected, EvidenceWork.requestMeter(this.#ev));
    }
    return b.sameQ;
  }

  /**
   * All distinct valid author proofs of the body, in increasing whole-byte order. Each distinct
   * candidate is examined once per call. Only a proof whose signer slot is the claimed author and
   * whose Ref slot is this body's Ref reaches the Ed25519 predicate: a co-signature or a proof of
   * another body can never authenticate authorship, so it is not verified. The body is never
   * decoded or hashed again per proof.
   */
  authors(b: Found): Uint8Array[] {
    if (b.authors !== undefined) return b.authors;
    const d = b.decoded;
    const author = d.kind === "receipt" ? d.receipt.author : d.kind === "observation" ? d.observation.author : null;
    const kept: Uint8Array[] = [];
    if (author !== null) {
      for (const proof of b.candidates.values()) {
        CoverageWork.proof(this.#m);
        if (!slot(proof, SIGNER_AT, author) || !slot(proof, REF_AT, d.ref)) continue;
        const check = checkProof(d.ref, author, proof, this.#work);
        if (check.ok && check.supportsAuthor) kept.push(proof);
      }
    }
    kept.sort((x, y) => compareBytes(x, y, this.#work));
    b.authors = kept;
    return kept;
  }
}

function slot(proof: Uint8Array, at: number, expected: Uint8Array): boolean {
  for (let i = 0; i < 32; i += 1) if (proof[at + i] !== expected[i]) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// The decision

/** An accepted body at a demanded address: its checked Ref and exact bytes. */
export interface Encountered {
  readonly ref: Uint8Array;
  readonly bytes: Uint8Array;
}

/**
 * The decision with, on every semantic outcome, the accepted bodies the traversal reached at
 * demanded addresses (eligible or not). Only the joint comparison of 3.20 reads them.
 */
export type Outcome = (
  | { readonly kind: "decided"; readonly state: State; readonly retained: number }
  | { readonly kind: "identity-conflict" }
  | { readonly kind: "incomplete" }
) & { readonly encountered: readonly Encountered[] };

// Sealing. Only a state decided by an unlabelled traversal can be sealed, and only once. The
// public module installs its private constructor here when it loads.
const unsealed = new WeakSet<State>();
let sealer: ((state: State) => object) | null = null;

/** Called once by ../coverage.ts. */
export function installSeal(f: (state: State) => object): void {
  if (sealer !== null) throw new TypeError("the coverage seal is already installed");
  sealer = f;
}

/** Seals a decided, unlabelled outcome once and charges its retained evidence to the meter. */
export function seal(outcome: Outcome, meter: CoverageWork): object {
  if (outcome.kind !== "decided" || !unsealed.has(outcome.state) || sealer === null) {
    throw new TypeError("only a fresh unlabelled decision can be sealed");
  }
  unsealed.delete(outcome.state);
  CoverageWork.retain(meter, outcome.retained);
  return sealer(outcome.state);
}

/** Internal traversal. Only the collision tests supply a label function. */
export function run(
  request: Request,
  roster: readonly RosterEntry[],
  lookup: Lookup,
  meter: CoverageWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
): Outcome {
  CoverageWork.evidenceMeter(meter); // the private brand before reading caller fields
  if (!isRequest(request)) throw new TypeError("the request must be a checked Request");
  if (typeof lookup !== "function") throw new TypeError("the lookup must be a function");
  const entries = snapshotRoster(EvidenceWork.budget(CoverageWork.evidenceMeter(meter)), roster, null);
  return traverse(request, entries, lookup, meter, label, null);
}

/**
 * The traversal over an already snapshotted roster. A comparison over several demands gives
 * every position its own call with the joint totals of the comparison.
 */
export function traverse(
  request: Request,
  entries: readonly Entry[],
  lookup: Lookup,
  meter: CoverageWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  totals: Totals | null,
): Outcome {
  const call = new Call(meter, request, lookup, label, totals);
  const decision = decide(call, request, entries, meter);
  const reached: Encountered[] = call.encountered.map((b) => ({ ref: b.decoded.ref, bytes: b.bytes }));
  if (decision.kind === "decided" && label === null) unsealed.add(decision.state);
  return { ...decision, encountered: reached };
}

type Decision =
  | { readonly kind: "decided"; readonly state: State; readonly retained: number }
  | { readonly kind: "identity-conflict" }
  | { readonly kind: "incomplete" };

function decide(call: Call, request: Request, entries: readonly Entry[], meter: CoverageWork): Decision {
  let conflict = false;
  let failed = false;
  const established: { entry: Entry; observation: Found; receipts: Found[] }[] = [];

  for (const entry of entries) {
    CoverageWork.issuer(meter);
    const pin = entry.pin;
    if (pin === null) {
      failed = true; // a missing pin establishes nothing; keep checking the other pins
      continue;
    }
    const o = call.resolve(pin.observation);
    if (o.kind === "conflict") {
      conflict = true;
      continue;
    }
    if (o.kind === "absent") {
      failed = true;
      continue;
    }
    const d = o.decoded;
    if (
      d.kind !== "observation" ||
      !equal(d.observation.author, pin.observer) ||
      !equal(d.observation.issuer, entry.issuer) ||
      !call.sameQ(o) ||
      call.authors(o).length === 0
    ) {
      failed = true; // never follow a list from an ineligible observation
      continue;
    }
    const members = d.observation.members;
    call.follow(members.length);
    let ok = true;
    const receipts: Found[] = [];
    // Follow every listed Ref, even after a failure here or elsewhere.
    for (const ref of members) {
      CoverageWork.member(meter);
      const r = call.resolve(ref);
      if (r.kind === "conflict") {
        conflict = true;
        ok = false;
        continue;
      }
      if (
        r.kind === "absent" ||
        r.decoded.kind !== "receipt" ||
        !equal(r.decoded.receipt.author, entry.issuer) ||
        !call.sameQ(r) ||
        call.authors(r).length === 0
      ) {
        ok = false;
        continue;
      }
      receipts.push(r);
    }
    if (ok) established.push({ entry, observation: o, receipts });
    else failed = true;
  }

  if (conflict) return { kind: "identity-conflict" };
  if (failed) return { kind: "incomplete" };

  // The union of established sets. A receipt names its issuer as claimed author and issuers are
  // distinct, so no receipt belongs to two sets. All must agree on disposition, qualification
  // and digest; an all-silent roster supplies none.
  let first: { qualification: Qualification; answer: Uint8Array | null } | null = null;
  for (const { receipts } of established) {
    for (const r of receipts) {
      const receipt = r.decoded.kind === "receipt" ? r.decoded.receipt : unreachable();
      if (first === null) {
        first = { qualification: receipt.qualification, answer: receipt.answer };
        continue;
      }
      if ((first.answer === null) !== (receipt.answer === null)) return { kind: "incomplete" };
      if (first.qualification !== receipt.qualification) return { kind: "incomplete" };
      if (first.answer !== null && !equal(first.answer, receipt.answer!)) return { kind: "incomplete" };
    }
  }
  if (first === null) return { kind: "incomplete" };

  let retained = 0;
  const keep = (b: Found): Kept => {
    const proofs = call.authors(b);
    retained += b.bytes.length + proofs.length * PROOF_OCTETS + 32;
    return { ref: b.decoded.ref, bytes: b.bytes, proofs };
  };
  const issuers: KeptIssuer[] = established.map(({ entry, observation, receipts }) => {
    // Two distinct receipts of one issuer for one q differ in disposition, qualification or
    // digest, so agreement leaves at most one.
    if (receipts.length > 1) unreachable();
    return {
      issuer: entry.issuer,
      observer: entry.pin!.observer,
      observation: keep(observation),
      receipt: receipts.length === 0 ? null : keep(receipts[0]!),
    };
  });
  return {
    kind: "decided",
    retained,
    state: {
      request,
      disposition: first.answer === null ? "unavailable" : "complete",
      qualification: first.qualification,
      digest: first.answer,
      issuers,
    },
  };
}

function unreachable(): never {
  throw new Error("coverage reached a state its checks exclude");
}
