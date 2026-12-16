// Receipt and observation bodies: spec/alg2/06-receipts.md §2, under the local policy of
// docs/alg2/3-17-evidence.md.
//
// makeReceipt and makeObservation build the two ordinary assertions of 06 §2 from a checked
// Request and explicit fields, with the chapter 02 encoder, and return the exact body bytes and
// Ref. decodeEvidence checks supplied bytes as a chapter 02 assertion first, then recognizes the
// structure of either form. Recognition is not authority: nothing here checks a proof, a pin,
// an observer's standing, a member Ref, the truth of a response or any coverage decision. A body
// that fails the additional rules stays an ordinary assertion with its identity.
//
// A semantic refusal is a returned reason. A forged handle or meter is a TypeError. A local limit
// throws ExecutionLimit with no partial result. Unrelated host errors propagate.

import { isUint8Array } from "node:util/types";
import {
  decodeAssertion,
  encodeAssertion,
  GENERATION,
  PROFILE,
  type AssertionBody,
  type DecodeRefusal,
} from "./assertion.ts";
import { decodeRequest, encodeRequest, isRequest, type Request, RequestWork } from "./request.ts";
import { compareBytes, ExecutionLimit, framed, itemEnd, Reader, Work } from "./restricted.ts";

export const RECEIPT_ROLE = "rhizomatic.coverage";
export const OBSERVATION_ROLE = "rhizomatic.observation";
export const EVIDENCE_MEDIA = "application/cbor";

/**
 * The local ceiling on one whole receipt or observation body, inclusive, on input and on
 * construction. A private execution policy, not a wire rule. Chapter 02 and 3.16 keep theirs.
 */
export const MAX_EVIDENCE_OCTETS = 16_777_216;

/** The local ceiling on the members of one observation, inclusive. Not a wire rule. */
export const MAX_MEMBERS = 65_536;

/** 0 other-profiles-observed, 1 none-observed, 2 unknown. */
export type Qualification = 0 | 1 | 2;

export interface ReceiptInput {
  readonly request: Request;
  /** The claimed author: issuer K. */
  readonly author: Uint8Array;
  /** A small integer number. Host −0 is 0. */
  readonly qualification: number;
  /** A 32-octet response digest for complete, or null for unavailable. */
  readonly answer: Uint8Array | null;
}

export interface ObservationInput {
  readonly request: Request;
  /** The claimed author: observer J. */
  readonly author: Uint8Array;
  /** The 32-octet Key of the observed issuer K. J = K is allowed. */
  readonly issuer: Uint8Array;
  /** A nonempty observation token. Never generated here. */
  readonly token: Uint8Array;
  /** 32-octet member Refs in strictly increasing octet order. Empty claims silence. */
  readonly members: readonly Uint8Array[];
}

export type MakeEvidenceResult =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly ref: Uint8Array }
  | { readonly ok: false; readonly reason: "invalid-fields" };

export interface Receipt {
  readonly request: Request;
  readonly author: Uint8Array;
  readonly qualification: Qualification;
  readonly answer: Uint8Array | null;
}

export interface Observation {
  readonly request: Request;
  readonly author: Uint8Array;
  readonly issuer: Uint8Array;
  readonly token: Uint8Array;
  readonly members: Uint8Array[];
}

/**
 * What one accepted body claims to be. Every array is a fresh copy: none shares storage with
 * the input, another field or a later call. An ordinary assertion carries no coverage fields.
 */
export type DecodeEvidenceResult =
  | { readonly ok: true; readonly kind: "receipt"; readonly bytes: Uint8Array; readonly ref: Uint8Array; readonly receipt: Receipt }
  | {
      readonly ok: true;
      readonly kind: "observation";
      readonly bytes: Uint8Array;
      readonly ref: Uint8Array;
      readonly observation: Observation;
    }
  | { readonly ok: true; readonly kind: "assertion"; readonly bytes: Uint8Array; readonly ref: Uint8Array }
  | { readonly ok: false; readonly reason: DecodeRefusal };

/**
 * Counts for receipt and observation bodies. Framing, copies, hashing, octet comparison and the
 * fraction budget stay on Work; request counts on RequestWork; key work on ValueWork. One meter
 * shares one budget across the assertion, the embedded request and its key.
 */
export class EvidenceWork {
  readonly #request: RequestWork;
  #supplied = 0;
  #emitted = 0;
  #members = 0;
  #comparisons = 0;

  constructor(request: RequestWork = new RequestWork()) {
    RequestWork.valueMeter(request); // TypeError for anything but a RequestWork.
    this.#request = request;
  }

  get request() { return this.#request; }
  get work() { return RequestWork.budget(this.#request); }
  /** Octets accepted for processing: a whole decoded input, or each supplied caller field. */
  get supplied() { return this.#supplied; }
  /** Octets of evidence produced on construction: the inner array and the whole body. */
  get emitted() { return this.#emitted; }
  /** Member entries visited. */
  get members() { return this.#members; }
  /** Adjacent member comparisons. */
  get comparisons() { return this.#comparisons; }

  toJSON() {
    return {
      supplied: this.#supplied,
      emitted: this.#emitted,
      members: this.#members,
      comparisons: this.#comparisons,
      request: this.#request.toJSON(),
    };
  }

  // Private fields throughout: a caller can shadow the public getters.
  static requestMeter(m: EvidenceWork): RequestWork { return m.#request; }
  static budget(m: EvidenceWork): Work { return RequestWork.budget(m.#request); }
  static supply(m: EvidenceWork, n: number): void { m.#supplied += n; }
  static emit(m: EvidenceWork, n: number): void { m.#emitted += n; }
  static member(m: EvidenceWork): void { m.#members++; }
  static comparison(m: EvidenceWork): void { m.#comparisons++; }
}

function meterOf(meter: EvidenceWork): EvidenceWork {
  EvidenceWork.requestMeter(meter); // Check the private brand before reading caller fields.
  return meter;
}

// ---------------------------------------------------------------------------------------------
// Sizes

const ascii = (s: string) => s.length; // every fixed Text here is ASCII
function headSize(argument: number): number {
  return argument < 24 ? 1 : argument < 0x100 ? 2 : argument < 0x10000 ? 3 : argument < 0x100000000 ? 5 : 9;
}
const textSize = (s: string) => headSize(ascii(s)) + ascii(s);

/**
 * Everything in the body but the contents byte string and its head: the array head, domain,
 * binding, 32-octet author, three absent times, the one-pointer list, the pointer head, its role,
 * the Bytes target head, variant and media, and the absent context.
 */
function fixedOuter(role: string): number {
  return 1 + textSize("rhizomatic.assertion") + 1 + textSize(PROFILE) + 34 + 3 + 1 + 1 + textSize(role) + 1 + 1 + textSize(EVIDENCE_MEDIA) + 1;
}

/** A running total of the whole body, stopping before the next field expands past the ceiling. */
class Size {
  readonly #fixed: number;
  inner = 0;
  constructor(role: string) {
    this.#fixed = fixedOuter(role);
  }
  get total(): number {
    return this.#fixed + headSize(this.inner) + this.inner;
  }
  add(octets: number): void {
    this.inner += octets;
    if (this.total > MAX_EVIDENCE_OCTETS) {
      throw new ExecutionLimit(`an evidence body exceeds ${MAX_EVIDENCE_OCTETS} octets`);
    }
  }
}

/** Writes the inner array into storage of the exact measured size. */
class Out {
  at = 0;
  readonly bytes: Uint8Array;
  constructor(size: number) {
    this.bytes = new Uint8Array(size);
  }
  raw(b: Uint8Array): void {
    this.bytes.set(b, this.at);
    this.at += b.length;
  }
  head(major: number, argument: number): void {
    const top = major << 5;
    if (argument < 24) {
      this.bytes[this.at++] = top | argument;
      return;
    }
    const w = argument < 0x100 ? 1 : argument < 0x10000 ? 2 : 4;
    this.bytes[this.at++] = top | (24 + Math.log2(w));
    for (let i = w - 1, a = argument; i >= 0; i -= 1, a = Math.floor(a / 256)) this.bytes[this.at + i] = a & 0xff;
    this.at += w;
  }
  bstr(b: Uint8Array): void {
    this.head(2, b.length);
    this.raw(b);
  }
}

// ---------------------------------------------------------------------------------------------
// Construction

const INVALID = Object.freeze({ ok: false, reason: "invalid-fields" } as const);

/** The real view extent of a caller Uint8Array, read once, or null for another kind of value. */
function extent(value: unknown): number | null {
  if (!isUint8Array(value)) return null;
  return Reflect.get(Uint8Array.prototype, "length", value) as number;
}

/** A private copy of exactly length octets from the real view, charged as supplied and copied. */
function own(m: EvidenceWork, value: Uint8Array, length: number): Uint8Array {
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", value);
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", value);
  EvidenceWork.supply(m, length);
  Work.copy(EvidenceWork.budget(m), length);
  return new Uint8Array(new Uint8Array(buffer, offset, length));
}

/** A private copy of a 32-octet Key, Ref or digest, or null. */
function fixed32(m: EvidenceWork, value: unknown): Uint8Array | null {
  return extent(value) === 32 ? own(m, value as Uint8Array, 32) : null;
}

/** Handles first: the meter, the input object, then the checked Request. */
function begin(input: unknown, meter: EvidenceWork, what: string): { m: EvidenceWork; fields: Record<string, unknown>; request: Request } {
  const m = meterOf(meter);
  if (typeof input !== "object" || input === null) throw new TypeError(`${what} needs an object of fields`);
  const fields = input as Record<string, unknown>;
  const request: unknown = fields.request;
  if (!isRequest(request)) throw new TypeError("the request must be a checked Request from makeRequest or decodeRequest");
  return { m, fields, request };
}

/** One bounded copy of q, counted before the fields that follow it. */
function embed(m: EvidenceWork, size: Size, request: Request): Uint8Array {
  const q = encodeRequest(request, EvidenceWork.requestMeter(m));
  Work.copy(EvidenceWork.budget(m), q.length);
  size.add(1 + q.length); // the inner array head and q
  return q;
}

/** The chapter 02 encoder around the inner array, then the size the counts promised. */
function finish(m: EvidenceWork, size: Size, author: Uint8Array, role: string, inner: Uint8Array): MakeEvidenceResult {
  if (inner.length !== size.inner) throw new Error("evidence size disagrees with its inner encoding");
  EvidenceWork.emit(m, inner.length);
  const body: AssertionBody = {
    generation: GENERATION,
    profile: PROFILE,
    author,
    authored: null,
    lower: null,
    upper: null,
    pointers: [{ role, target: { kind: "bytes", media: EVIDENCE_MEDIA, contents: inner }, context: null }],
  };
  const work = EvidenceWork.budget(m);
  const encoded = encodeAssertion(body, work);
  if (!encoded.ok || encoded.bytes.length !== size.total) throw new Error("the evidence body disagrees with its counts");
  // The chapter 02 writer copies the author and the contents once each, then assembles the body.
  Work.copy(work, 32 + inner.length + encoded.bytes.length);
  Work.hash(work, encoded.bytes.length);
  EvidenceWork.emit(m, encoded.bytes.length);
  return { ok: true, bytes: encoded.bytes, ref: encoded.ref };
}

/**
 * Builds the receipt [q, qualification, answer] claimed by issuer K (06 §2). Each caller field is
 * read once. A forged meter or request throws TypeError before the author is read.
 * Invalid author, qualification or answer fields give `invalid-fields`. Even 32 zero octets claim a
 * complete response; null reports unavailability. No receipt encodes silence.
 */
export function makeReceipt(input: ReceiptInput, meter: EvidenceWork = new EvidenceWork()): MakeEvidenceResult {
  const { m, fields, request } = begin(input, meter, "makeReceipt");
  const author = fixed32(m, fields.author);
  if (author === null) return INVALID;
  const size = new Size(RECEIPT_ROLE);
  const q = embed(m, size, request);

  const qualification: unknown = fields.qualification;
  if (qualification !== 0 && qualification !== 1 && qualification !== 2) return INVALID; // −0 === 0
  const qual = qualification === 0 ? 0 : qualification;
  size.add(1);

  const supplied: unknown = fields.answer;
  let answer: Uint8Array | null = null;
  if (supplied !== null) {
    answer = fixed32(m, supplied);
    if (answer === null) return INVALID;
  }
  size.add(answer === null ? 1 : 34);

  const out = new Out(size.inner);
  out.head(4, 3);
  out.raw(q);
  out.head(0, qual);
  if (answer === null) out.bytes[out.at++] = 0xf6;
  else out.bstr(answer);
  return finish(m, size, author, RECEIPT_ROLE, out.bytes);
}

/**
 * Builds the observation [q, K, token, members] claimed by observer J (06 §2). Each caller field
 * and member entry is read once. Handles first, then the author, issuer, token and members in
 * wire order. The token size counts before it is copied. The member count is bounded, and room
 * for every fixed member encoding counted, before any entry is visited. Adjacent members are
 * compared once each, stopping at the first that is not strictly greater. Nothing is sorted,
 * deduplicated, generated or looked up. An empty list claims silence.
 */
export function makeObservation(input: ObservationInput, meter: EvidenceWork = new EvidenceWork()): MakeEvidenceResult {
  const { m, fields, request } = begin(input, meter, "makeObservation");
  const author = fixed32(m, fields.author);
  if (author === null) return INVALID;
  const size = new Size(OBSERVATION_ROLE);
  const q = embed(m, size, request);

  const issuer = fixed32(m, fields.issuer);
  if (issuer === null) return INVALID;
  size.add(34);

  const suppliedToken: unknown = fields.token;
  const tokenLength = extent(suppliedToken);
  if (tokenLength === null || tokenLength === 0) return INVALID;
  // Even an empty list needs a one-octet array head. Reserve it before copying the token.
  size.add(headSize(tokenLength) + tokenLength + 1);
  const token = own(m, suppliedToken as Uint8Array, tokenLength);

  const members: unknown = fields.members;
  if (!Array.isArray(members)) return INVALID;
  const count: number = members.length;
  if (!Number.isSafeInteger(count) || count < 0) return INVALID;
  if (count > MAX_MEMBERS) throw new ExecutionLimit(`an observation exceeds ${MAX_MEMBERS} members`);
  size.add(headSize(count) - 1 + 34 * count);

  const out = new Out(size.inner);
  out.head(4, 4);
  out.raw(q);
  out.bstr(issuer);
  out.bstr(token);
  out.head(4, count);
  const work = EvidenceWork.budget(m);
  let previous: Uint8Array | null = null;
  for (let i = 0; i < count; i += 1) {
    const entry: unknown = members[i];
    EvidenceWork.member(m);
    const ref = fixed32(m, entry);
    if (ref === null) return INVALID;
    if (previous !== null) {
      EvidenceWork.comparison(m);
      if (compareBytes(previous, ref, work) >= 0) return INVALID;
    }
    out.bstr(ref);
    previous = ref;
  }
  return finish(m, size, author, OBSERVATION_ROLE, out.bytes);
}

// ---------------------------------------------------------------------------------------------
// Decoding

/**
 * Checks supplied bytes as a chapter 02 assertion, then recognizes a receipt or observation.
 *
 * The real input extent is bounded before any copy or framing, then copied once to a private
 * snapshot; everything after reads, hashes and returns from that snapshot. 02 §4 runs through the
 * address check, so its refusals return with no body or address. For an accepted body: every
 * outer requirement of 06 §2 (no times, one pointer, a known role, a Bytes target with media
 * application/cbor, no context), then one fully framed restricted item consuming the contents,
 * the exact inner arity, q isolated by its item framing and checked by the 3.16 decoder, and the
 * remaining fields in wire order. The member count is bounded after full framing and before any
 * entry is read. A failure of any of these additional rules leaves an ordinary assertion. A host
 * stop throws ExecutionLimit with no result.
 */
export function decodeEvidence(
  bytes: Uint8Array,
  expectedRef?: Uint8Array,
  meter: EvidenceWork = new EvidenceWork(),
): DecodeEvidenceResult {
  const m = meterOf(meter);
  const length = extent(bytes);
  if (length === null) throw new TypeError("the input must be a Uint8Array");
  if (expectedRef !== undefined && extent(expectedRef) !== 32) throw new TypeError("an expected Ref must be 32 octets");
  if (length > MAX_EVIDENCE_OCTETS) throw new ExecutionLimit(`an evidence body exceeds ${MAX_EVIDENCE_OCTETS} octets`);
  const work = EvidenceWork.budget(m);
  // One private snapshot, shared storage or not: everything below reads, hashes and returns it.
  const snapshot = own(m, bytes, length);
  let pin: Uint8Array | undefined;
  if (expectedRef !== undefined) {
    const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", expectedRef);
    const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", expectedRef);
    Work.copy(work, 32);
    pin = new Uint8Array(new Uint8Array(buffer, offset, 32));
  }

  const accepted = decodeAssertion(snapshot, pin, work);
  if (!accepted.ok) return accepted;
  chargeBodyCopies(work, accepted.body);
  const ordinary = { ok: true, kind: "assertion", bytes: snapshot, ref: accepted.ref } as const;

  const body = accepted.body;
  if (body.authored !== null || body.lower !== null || body.upper !== null) return ordinary;
  if (body.pointers.length !== 1) return ordinary;
  const pointer = body.pointers[0]!;
  if (pointer.context !== null) return ordinary;
  const role = pointer.role;
  if (role !== RECEIPT_ROLE && role !== OBSERVATION_ROLE) return ordinary;
  const target = pointer.target;
  if (target.kind !== "bytes" || target.media !== EVIDENCE_MEDIA) return ordinary;

  // The contents are the decoder's private copy of a span of the snapshot.
  const contents = target.contents;
  if (!framed(contents, work)) return ordinary;
  const r = new Reader(contents);
  const arity = r.arrayHead();
  if (arity !== (role === RECEIPT_ROLE ? 3 : 4)) return ordinary;
  const qStart = r.position;
  const qEnd = itemEnd(contents, qStart, work)!; // the contents are framed, so q is complete
  const decoded = decodeRequest(contents.subarray(qStart, qEnd), EvidenceWork.requestMeter(m));
  if (!decoded.ok) return ordinary;
  const request = decoded.request;
  const rest = new Reader(contents.subarray(qEnd));

  if (role === RECEIPT_ROLE) {
    const qualification = rest.smallUint();
    if (qualification !== 0 && qualification !== 1 && qualification !== 2) return ordinary;
    let answer: Uint8Array | null = null;
    if (!rest.peekNull()) {
      answer = rest.fixed();
      if (answer === null) return ordinary;
      Work.copy(work, 32);
    }
    return {
      ok: true,
      kind: "receipt",
      bytes: snapshot,
      ref: accepted.ref,
      receipt: { request, author: body.author, qualification, answer },
    };
  }

  const issuer = rest.fixed();
  if (issuer === null) return ordinary;
  Work.copy(work, 32);
  const token = rest.bstr();
  if (token === null || token.length === 0) return ordinary;
  Work.copy(work, token.length);
  const count = rest.arrayHead();
  if (count === null) return ordinary;
  if (count > MAX_MEMBERS) throw new ExecutionLimit(`an observation exceeds ${MAX_MEMBERS} members`);
  const members: Uint8Array[] = [];
  for (let i = 0; i < count; i += 1) {
    EvidenceWork.member(m);
    const ref = rest.fixed();
    if (ref === null) return ordinary;
    Work.copy(work, 32);
    if (i > 0) {
      EvidenceWork.comparison(m);
      if (compareBytes(members[i - 1]!, ref, work) >= 0) return ordinary;
    }
    members.push(ref);
  }
  return {
    ok: true,
    kind: "observation",
    bytes: snapshot,
    ref: accepted.ref,
    observation: { request, author: body.author, issuer, token, members },
  };
}

/** The chapter 02 decoder copies the author and every byte payload of its pointers once. */
function chargeBodyCopies(work: Work, body: AssertionBody): void {
  let octets = body.author.length;
  for (const { target } of body.pointers) {
    switch (target.kind) {
      case "bytes":
        octets += target.contents.length;
        break;
      case "entity":
        octets += target.name.length;
        break;
      case "ref":
      case "key":
      case "occurrence":
        octets += 32;
        break;
      default:
        break;
    }
  }
  Work.copy(work, octets);
}
