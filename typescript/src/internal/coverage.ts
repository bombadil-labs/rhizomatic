// Coverage traversal for one pinned question: spec/alg2/06-receipts.md §§2–4.
import { decodeEvidenceIn, type DecodeEvidenceResult, type Qualification } from "./evidence.ts";
import { checkProof } from "./proof.ts";
import { isRequest, sameRequest, type Request } from "./request.ts";
import { compareBytes, equal } from "./restricted.ts";
import { Budget } from "./budget.ts";
import { hexOf, latin1 } from "./octets.ts";
import { refusalWhy, withWhy } from "./why.ts";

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

export type Lookup = (ref: Uint8Array) => Candidates | null;

const selfSignedLookups = new WeakMap<Lookup, (ref: Uint8Array, proof: Uint8Array) => boolean>();
export const registerSelfSignedLookup = (lookup: Lookup, check: (ref: Uint8Array, proof: Uint8Array) => boolean): void => {
  selfSignedLookups.set(lookup, check);
};

export type Disposition = "complete" | "unavailable";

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

function key32(value: unknown, what: string): Uint8Array {
  if (!(value instanceof Uint8Array) || value.length !== 32) throw new TypeError(`${what} must be a 32-octet Uint8Array`);
  return new Uint8Array(value);
}

export interface Entry {
  readonly issuer: Uint8Array;
  readonly pin: { readonly observer: Uint8Array; readonly observation: Uint8Array } | null;
}

export function snapshotRoster(roster: unknown, budget: Budget): Entry[] {
  if (!Array.isArray(roster)) throw new TypeError("the roster must be an array");
  const count = roster.length;
  budget.step(count);
  const entries: Entry[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw: unknown = roster[i];
    if (typeof raw !== "object" || raw === null) throw new TypeError("each roster entry must be an object");
    const fields = raw as Record<string, unknown>;
    const issuer = key32(fields.issuer, "an issuer");
    const pin: unknown = fields.pin;
    if (pin === null) {
      entries.push({ issuer, pin: null });
      continue;
    }
    if (typeof pin !== "object") throw new TypeError("a pin must be an object or an explicit null");
    const p = pin as Record<string, unknown>;
    const observer = key32(p.observer, "an observer");
    const observation = key32(p.observation, "an observation Ref");
    entries.push({ issuer, pin: { observer, observation } });
  }
  entries.sort((a, b) => compareBytes(a.issuer, b.issuer));
  for (let i = 1; i < entries.length; i += 1) {
    if (equal(entries[i - 1]!.issuer, entries[i]!.issuer)) throw new TypeError("a roster names each issuer once");
  }
  return entries;
}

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

class Call {
  readonly #budget: Budget;
  readonly #expected: Request;
  readonly #lookup: Lookup;
  readonly #label: ((ref: Uint8Array) => Uint8Array) | null;
  readonly #cache = new Map<string, Bucket>();
  /** Every accepted body at a demanded address, in order of resolution, eligible or not. */
  readonly encountered: Found[] = [];

  constructor(
    budget: Budget,
    expected: Request,
    lookup: Lookup,
    label: ((ref: Uint8Array) => Uint8Array) | null,
  ) {
    this.#budget = budget;
    this.#expected = expected;
    this.#lookup = lookup;
    this.#label = label;
  }

  follow(count: number): void {
    this.#budget.step(count);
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
    const lookup = this.#lookup;
    const reply: unknown = lookup(new Uint8Array(ref));
    if (reply === null) return ABSENT;
    if (typeof reply !== "object") throw new TypeError("a lookup returns candidates or null");
    const fields = reply as Record<string, unknown>;
    const bodies: unknown = fields.bodies;
    const proofs: unknown = fields.proofs;
    if (!Array.isArray(bodies) || !Array.isArray(proofs)) throw new TypeError("a lookup returns arrays of bodies and proofs");
    const nb = bodies.length;
    const np = proofs.length;
    this.#budget.spendCandidates(nb + np);

    let found: Found | null = null;
    let conflict = false;
    for (let i = 0; i < nb; i += 1) {
      const entry = this.#charge(bodies[i]);
      const copy = new Uint8Array(entry);
      if (conflict) continue;
      if (found !== null && found.bytes.length === copy.length && compareBytes(found.bytes, copy) === 0) continue;
      const decoded = this.#label === null
        ? decodeEvidenceIn(copy, ref, this.#budget)
        : decodeEvidenceIn(copy, undefined, this.#budget);
      if (!decoded.ok || (this.#label !== null && !equal(this.#label(decoded.ref), ref))) {
        continue;
      }
      if (found === null) {
        found = { kind: "found", bytes: decoded.bytes, decoded, candidates: new Map(), sameQ: undefined, authors: undefined };
      } else {
        conflict = true;
      }
    }
    for (let i = 0; i < np; i += 1) {
      const entry = this.#charge(proofs[i]);
      if (found === null || conflict || entry.length !== PROOF_OCTETS) continue;
      const copy = new Uint8Array(entry);
      const k = latin1(copy);
      if (!found.candidates.has(k)) found.candidates.set(k, copy);
    }
    if (conflict) return CONFLICT;
    if (found === null || (this.#label !== null && !equal(found.decoded.ref, ref))) return ABSENT;
    return found;
  }

  #charge(entry: unknown): Uint8Array {
    if (!(entry instanceof Uint8Array)) throw new TypeError("each candidate must be a Uint8Array");
    this.#budget.spendSuppliedOctets(entry.length);
    return entry;
  }

  /** Whether the body's embedded q is the entire expected q. Compared once per address. */
  sameQ(b: Found): boolean {
    if (b.sameQ === undefined) {
      const d = b.decoded;
      const q = d.kind === "receipt" ? d.receipt.request : d.kind === "observation" ? d.observation.request : null;
      b.sameQ = q !== null && sameRequest(q, this.#expected);
    }
    return b.sameQ;
  }

  /** Distinct valid author proofs in increasing byte order; only proofs matching claimed author and body Ref reach Ed25519. */
  authors(b: Found): Uint8Array[] {
    if (b.authors !== undefined) return b.authors;
    const d = b.decoded;
    const author = d.kind === "receipt" ? d.receipt.author : d.kind === "observation" ? d.observation.author : null;
    const kept: Uint8Array[] = [];
    if (author !== null) {
      const selfSigned = selfSignedLookups.get(this.#lookup);
      for (const proof of b.candidates.values()) {
        if (!slot(proof, SIGNER_AT, author) || !slot(proof, REF_AT, d.ref)) continue;
        if (selfSigned?.(d.ref, proof)) { kept.push(proof); continue; }
        const check = checkProof(d.ref, author, proof);
        if (check.ok && check.supportsAuthor) kept.push(proof);
      }
    }
    kept.sort((x, y) => compareBytes(x, y));
    b.authors = kept;
    return kept;
  }
}

function slot(proof: Uint8Array, at: number, expected: Uint8Array): boolean {
  for (let i = 0; i < 32; i += 1) if (proof[at + i] !== expected[i]) return false;
  return true;
}

/** An accepted body at a demanded address: its checked Ref and exact bytes. */
export interface Encountered {
  readonly ref: Uint8Array;
  readonly bytes: Uint8Array;
}

type Outcome = (
  | { readonly kind: "decided"; readonly state: State }
  | { readonly kind: "identity-conflict" }
  | { readonly kind: "incomplete" }
) & { readonly encountered: readonly Encountered[] };

/** Internal traversal. Only the collision tests supply a label function. */
export function run(
  request: Request,
  roster: readonly RosterEntry[],
  lookup: Lookup,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  budget: Budget = new Budget(),
): Outcome {
  if (!isRequest(request)) throw new TypeError("the request must be a checked Request");
  if (typeof lookup !== "function") throw new TypeError("the lookup must be a function");
  const entries = snapshotRoster(roster, budget);
  return traverse(request, entries, lookup, label, budget);
}

export function traverse(
  request: Request,
  entries: readonly Entry[],
  lookup: Lookup,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  budget: Budget = new Budget(),
): Outcome {
  const call = new Call(budget, request, lookup, label);
  const decision = decide(call, request, entries);
  const reached: Encountered[] = call.encountered.map((b) => ({ ref: b.decoded.ref, bytes: b.bytes }));
  return withWhy({ ...decision, encountered: reached }, refusalWhy(decision));
}

type Decision =
  | { readonly kind: "decided"; readonly state: State }
  | { readonly kind: "identity-conflict" }
  | { readonly kind: "incomplete" };

function decide(call: Call, request: Request, entries: readonly Entry[]): Decision {
  let conflict = false;
  let failed = false;
  const missingIssuers: string[] = [];
  const established: { entry: Entry; observation: Found; receipts: Found[] }[] = [];

  for (const entry of entries) {
    const pin = entry.pin;
    if (pin === null) {
      failed = true; // a missing pin establishes nothing; keep checking the other pins
      missingIssuers.push(hexOf(entry.issuer));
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
  if (failed) {
    const why = missingIssuers.length === 0
      ? undefined
      : `accepted issuer(s) ${missingIssuers.join(", ")} gave no observation (every accepted pair in trust.accepted must vouch)`;
    return withWhy({ kind: "incomplete" }, why);
  }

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

  const keep = (b: Found): Kept => ({ ref: b.decoded.ref, bytes: b.bytes, proofs: call.authors(b) });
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
