// Receipt and observation bodies: spec/alg2/06-receipts.md §2.

import { decodeAssertionIn, encodeAssertion, GENERATION, PROFILE, type AssertionBody, type DecodeRefusal } from "./assertion.ts";
import { decodeRequestIn, encodeRequest, isRequest, type Request } from "./request.ts";
import { compareBytes, ExecutionLimit, framed, itemEnd, Reader } from "./restricted.ts";
import { freshFractionBudget, type FractionBudget } from "./internal/fractions.ts";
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

/** A private copy of a 32-octet Key, Ref or digest, or null. */
function fixed32(value: unknown): Uint8Array | null {
  return extent(value) === 32 ? owned(value, 32) : null;
}

function begin(input: unknown, what: string): { fields: Record<string, unknown>; request: Request } {
  if (typeof input !== "object" || input === null) throw new TypeError(`${what} needs an object of fields`);
  const fields = input as Record<string, unknown>;
  const request: unknown = fields.request;
  if (!isRequest(request)) throw new TypeError("the request must be a checked Request from makeRequest or decodeRequest");
  return { fields, request };
}

/** One bounded copy of q, counted before the fields that follow it. */
function embed(size: Size, request: Request): Uint8Array {
  const q = encodeRequest(request);
  size.add(1 + q.length); // the inner array head and q
  return q;
}

/** The chapter 02 encoder around the inner array, then the size the counts promised. */
function finish(size: Size, author: Uint8Array, role: string, inner: Uint8Array): MakeEvidenceResult {
  if (inner.length !== size.inner) throw new Error("evidence size disagrees with its inner encoding");
  const body: AssertionBody = {
    generation: GENERATION,
    profile: PROFILE,
    author,
    authored: null,
    lower: null,
    upper: null,
    pointers: [{ role, target: { kind: "bytes", media: EVIDENCE_MEDIA, contents: inner }, context: null }],
  };
  const encoded = encodeAssertion(body);
  if (!encoded.ok || encoded.bytes.length !== size.total) throw new Error("the evidence body disagrees with its counts");
  return { ok: true, bytes: encoded.bytes, ref: encoded.ref };
}

/** Builds a receipt (spec/alg2/06-receipts.md §2). Even 32 zero octets claim a complete response; null reports unavailability; no receipt encodes silence. */
export function makeReceipt(input: ReceiptInput): MakeEvidenceResult {
  const { fields, request } = begin(input, "makeReceipt");
  const author = fixed32(fields.author);
  if (author === null) return INVALID;
  const size = new Size(RECEIPT_ROLE);
  const q = embed(size, request);

  const qualification: unknown = fields.qualification;
  if (qualification !== 0 && qualification !== 1 && qualification !== 2) return INVALID; // −0 === 0
  const qual = qualification === 0 ? 0 : qualification;
  size.add(1);

  const supplied: unknown = fields.answer;
  let answer: Uint8Array | null = null;
  if (supplied !== null) {
    answer = fixed32(supplied);
    if (answer === null) return INVALID;
  }
  size.add(answer === null ? 1 : 34);

  const out = new ItemWriter(new Uint8Array(size.inner));
  out.head(4, 3);
  out.raw(q);
  out.head(0, qual);
  if (answer === null) out.head(7, 22);
  else out.bstr(answer);
  return finish(size, author, RECEIPT_ROLE, out.bytes);
}

export function makeObservation(input: ObservationInput): MakeEvidenceResult {
  const { fields, request } = begin(input, "makeObservation");
  const author = fixed32(fields.author);
  if (author === null) return INVALID;
  const size = new Size(OBSERVATION_ROLE);
  const q = embed(size, request);

  const issuer = fixed32(fields.issuer);
  if (issuer === null) return INVALID;
  size.add(34);

  const suppliedToken: unknown = fields.token;
  const tokenLength = extent(suppliedToken);
  if (tokenLength === null || tokenLength === 0) return INVALID;
  // Even an empty list needs a one-octet array head. Reserve it before copying the token.
  size.add(stringSize(tokenLength) + 1);
  const token = owned(suppliedToken, tokenLength);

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
  let previous: Uint8Array | null = null;
  for (let i = 0; i < count; i += 1) {
    const entry: unknown = members[i];
    const ref = fixed32(entry);
    if (ref === null) return INVALID;
    if (previous !== null && compareBytes(previous, ref) >= 0) return INVALID;
    out.bstr(ref);
    previous = ref;
  }
  return finish(size, author, OBSERVATION_ROLE, out.bytes);
}

export function decodeEvidence(bytes: Uint8Array, expectedRef?: Uint8Array): DecodeEvidenceResult {
  return decodeEvidenceIn(bytes, expectedRef, freshFractionBudget());
}

export function decodeEvidenceIn(
  bytes: Uint8Array,
  expectedRef: Uint8Array | undefined,
  fractions: FractionBudget,
): DecodeEvidenceResult {
  const length = extent(bytes);
  if (length === null) throw new TypeError("the input must be a Uint8Array");
  if (expectedRef !== undefined && extent(expectedRef) !== 32) throw new TypeError("an expected Ref must be 32 octets");
  if (length > MAX_EVIDENCE_OCTETS) throw new ExecutionLimit(`an evidence body exceeds ${MAX_EVIDENCE_OCTETS} octets`);
  const snapshot = owned(bytes, length);
  const pin = expectedRef === undefined ? undefined : owned(expectedRef, 32);

  const accepted = decodeAssertionIn(snapshot, pin, fractions);
  if (!accepted.ok) return accepted;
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
  if (!framed(contents)) return ordinary;
  const r = new Reader(contents);
  const arity = r.arrayHead();
  if (arity !== (role === RECEIPT_ROLE ? 3 : 4)) return ordinary;
  const qStart = r.position;
  const qEnd = itemEnd(contents, qStart)!; // the contents are framed, so q is complete
  const decoded = decodeRequestIn(contents.subarray(qStart, qEnd), fractions);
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
  const token = rest.bstr();
  if (token === null || token.length === 0) return ordinary;
  const count = rest.arrayHead();
  if (count === null) return ordinary;
  if (count > MAX_MEMBERS) throw new ExecutionLimit(`an observation exceeds ${MAX_MEMBERS} members`);
  const members: Uint8Array[] = [];
  for (let i = 0; i < count; i += 1) {
    const ref = rest.fixed();
    if (ref === null) return ordinary;
    if (i > 0 && compareBytes(members[i - 1]!, ref) >= 0) return ordinary;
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
