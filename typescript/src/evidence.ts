// Receipt and observation bodies: spec/alg2/06-receipts.md §2.

import { decodeAssertion, encodeAssertion, GENERATION, PROFILE, type AssertionBody, type DecodeRefusal } from "./assertion.ts";
import { decodeRequest, encodeRequest, isRequest, type Request, RequestWork } from "./request.ts";
import { compareBytes, ExecutionLimit, framed, itemEnd, Reader, Work } from "./restricted.ts";
import { headSize, ItemWriter, stringSize, textSize } from "./internal/wire.ts";
import { extent, owned } from "./internal/octets.ts";

export const RECEIPT_ROLE = "rhizomatic.coverage";
export const OBSERVATION_ROLE = "rhizomatic.observation";
export const EVIDENCE_MEDIA = "application/cbor";

export const MAX_EVIDENCE_OCTETS = 16_777_216;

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

export class EvidenceWork {
  readonly #request: RequestWork;
  #supplied = 0;
  #emitted = 0;
  #members = 0;
  #comparisons = 0;

  constructor(request: RequestWork = new RequestWork()) {
    RequestWork.valueMeter(request);
    this.#request = request;
  }

  get request() { return this.#request; }
  get work() { return RequestWork.budget(this.#request); }
  get supplied() { return this.#supplied; }
  get emitted() { return this.#emitted; }
  get members() { return this.#members; }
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

  static requestMeter(m: EvidenceWork): RequestWork { return m.#request; }
  static budget(m: EvidenceWork): Work { return RequestWork.budget(m.#request); }
  static supply(m: EvidenceWork, n: number): void { m.#supplied += n; }
  static emit(m: EvidenceWork, n: number): void { m.#emitted += n; }
  static member(m: EvidenceWork): void { m.#members++; }
  static comparison(m: EvidenceWork): void { m.#comparisons++; }
}

function meterOf(meter: EvidenceWork): EvidenceWork {
  EvidenceWork.requestMeter(meter);
  return meter;
}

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
    return this.#fixed + stringSize(this.inner);
  }
  add(octets: number): void {
    this.inner += octets;
    if (this.total > MAX_EVIDENCE_OCTETS) {
      throw new ExecutionLimit(`an evidence body exceeds ${MAX_EVIDENCE_OCTETS} octets`);
    }
  }
}

const INVALID = Object.freeze({ ok: false, reason: "invalid-fields" } as const);

function own(m: EvidenceWork, value: unknown, length: number): Uint8Array {
  EvidenceWork.supply(m, length);
  return owned(EvidenceWork.budget(m), value, length);
}

/** A private copy of a 32-octet Key, Ref or digest, or null. */
function fixed32(m: EvidenceWork, value: unknown): Uint8Array | null {
  return extent(value) === 32 ? own(m, value, 32) : null;
}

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

/** Builds a receipt (spec/alg2/06-receipts.md §2). Even 32 zero octets claim a complete response; null reports unavailability; no receipt encodes silence. */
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

  const out = new ItemWriter(new Uint8Array(size.inner));
  out.head(4, 3);
  out.raw(q);
  out.head(0, qual);
  if (answer === null) out.head(7, 22);
  else out.bstr(answer);
  return finish(m, size, author, RECEIPT_ROLE, out.bytes);
}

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
  size.add(stringSize(tokenLength) + 1);
  const token = own(m, suppliedToken, tokenLength);

  const members: unknown = fields.members;
  if (!Array.isArray(members)) return INVALID;
  const count: number = members.length;
  if (!Number.isSafeInteger(count) || count < 0) return INVALID;
  if (count > MAX_MEMBERS) throw new ExecutionLimit(`an observation exceeds ${MAX_MEMBERS} members`);
  size.add(headSize(count) - 1 + 34 * count);

  const out = new ItemWriter(new Uint8Array(size.inner));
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
  const snapshot = own(m, bytes, length);
  const pin = expectedRef === undefined ? undefined : owned(work, expectedRef, 32);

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
