// Standalone Basis items: spec/alg2/14-basis.md §§1, 2 and 4.

import { createHash } from "node:crypto";
import { isIndexName, keyResponseType, type IndexName } from "../request.ts";
import { ExecutionLimit, Reader } from "../restricted.ts";
import { type FractionBudget, freshFractionBudget } from "./fractions.ts";
import { hasType, type Value } from "../value.ts";
import { labelOrder, readResultRecord, type RecordField } from "./value/bytes.ts";
import {
  basisShape, INVOCATION_LIMITS, type ComponentState, type InvocationLimits, type RestrictionState, publicationAt,
  type ScopeCopy, scopeCopy, componentAt, type RestrictionCopy, restrictionAt,
} from "./invocation.ts";
import { decodeResultWith, projectResultWith, RESULT_LIMITS, type PortableResult } from "./result.ts";
import { envelope } from "./wire.ts";
import { compareOctets, copy, sameOctets } from "./octets.ts";
import {
  checkedDigest, compareSpans, fault, itemInput, readPair, readShape, readText, refusals, snapshotItem, type Span,
} from "./items.ts";
import { lowerLimits, position } from "./host.ts";

export interface BasisLimits extends Omit<InvocationLimits, "selections"> {
  readonly fields: number;
  readonly requests: number;
  readonly issuers: number;
  readonly issuerAppearances: number;
  readonly requestNodes: number;
}

const { selections, ...sharedLimits } = INVOCATION_LIMITS;
export const BASIS_LIMITS: BasisLimits = Object.freeze({
  ...sharedLimits,
  fields: selections,
  requests: 1_024,
  issuers: 1_024,
  issuerAppearances: 65_536,
  requestNodes: 262_144,
});

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredBasis(limits: unknown): BasisLimits {
  return lowerLimits(BASIS_LIMITS, limits);
}

export type BasisRefusal = "invalid-encoding" | "unsupported" | "invalid-basis" | "address-mismatch";
export type DecodeBasis =
  | { readonly ok: true; readonly basis: BasisItem }
  | { readonly ok: false; readonly reason: BasisRefusal };
export type Qualification = 0 | 1 | 2;

/** One response as received: null, a 32-octet commitment, or the embedded pair of a strict use. */
type ResponseState =
  | { readonly form: "unavailable" }
  | { readonly form: "commitment"; readonly commitment: Uint8Array }
  | { readonly form: "rows"; readonly rows: Value; readonly span: readonly [number, number] };

interface RequestState {
  readonly name: string;
  readonly index: IndexName;
  readonly key: Value;
  readonly issuers: readonly { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: Qualification;
  readonly response: ResponseState;
}

interface BasisState {
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  readonly pin: Uint8Array;
  readonly publications: readonly { readonly importPath: readonly bigint[]; readonly ref: Uint8Array }[];
  readonly at: bigint | null;
  readonly args: readonly { readonly ordinal: bigint; readonly value: Value }[];
  readonly slots: readonly (readonly ComponentState[])[];
  readonly restrictions: readonly RestrictionState[];
  readonly requests: readonly RequestState[];
  /** One commitment per request: the derived digest of a strict response, else null. */
  readonly commitments: readonly (Uint8Array | null)[];
  readonly outputs: readonly RecordField[];
  readonly candidates: readonly RecordField[];
  /** The offset of the outputs pair. The candidates pair follows it and ends the item. */
  readonly records: number;
}

const sealedBasis = Symbol("basis item");
let constructBasis: (state: BasisState) => BasisItem;
let openBasis: (x: unknown) => BasisState | null;

export class BasisItem {
  readonly #state: BasisState;
  private constructor(token: typeof sealedBasis, state: BasisState) {
    if (token !== sealedBasis) throw new TypeError("only decoding produces a BasisItem");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructBasis = (state) => new BasisItem(sealedBasis, state);
    openBasis = (x) => (typeof x === "object" && x !== null && #state in x ? (x as BasisItem).#state : null);
  }
}

function stateOf(x: unknown): BasisState {
  const s = openBasis(x);
  if (s === null) throw new TypeError("expected a BasisItem");
  return s;
}

export function isBasis(x: unknown): x is BasisItem {
  return openBasis(x) !== null;
}
/** A fresh copy of the exact item. */
export function basisBytes(b: BasisItem): Uint8Array { return copy(stateOf(b).bytes); }
/** The exact owned item, borrowed for the Replay sender of ./export.ts. */
export function basisBorrowed(b: unknown): Uint8Array {
  return stateOf(b).bytes;
}
export function basisLength(b: BasisItem): number { return stateOf(b).bytes.length; }
/** A fresh copy of the 32 raw SHA-256 octets of the whole item. */
export function basisDigest(b: BasisItem): Uint8Array { return copy(stateOf(b).digest); }
/** The root program pin, fresh. */
export function basisPin(b: BasisItem): Uint8Array { return copy(stateOf(b).pin); }
export function basisPublications(b: BasisItem): number { return stateOf(b).publications.length; }
/** Publication i in wire order: a fresh import path of exact ordinals and a fresh Ref. */
export function basisPublication(b: BasisItem, i: number): { readonly importPath: bigint[]; readonly ref: Uint8Array } {
  return publicationAt(stateOf(b).publications, i);
}
/** null for history, or the exact effective time. */
export function basisAt(b: BasisItem): bigint | null { return stateOf(b).at; }
export function basisArguments(b: BasisItem): number { return stateOf(b).args.length; }
/** Argument entry i in wire order: its exact parameter ordinal and its checked Value. */
export function basisArgument(b: BasisItem, i: number): { readonly ordinal: bigint; readonly value: Value } {
  const as = stateOf(b).args;
  const a = as[position(i, as.length)]!;
  return { ordinal: a.ordinal, value: a.value };
}
export function basisSlots(b: BasisItem): number { return stateOf(b).slots.length; }
export function basisComponents(b: BasisItem, slot: number): number {
  const slots = stateOf(b).slots;
  return slots[position(slot, slots.length)]!.length;
}
/** Component j of root slot i, every field fresh. A Basis component has no trust. */
export function basisComponent(b: BasisItem, slot: number, j: number): ScopeCopy {
  return scopeCopy(componentAt(stateOf(b).slots, slot, j));
}
export function basisRestrictions(b: BasisItem): number { return stateOf(b).restrictions.length; }
/** Restriction i in wire order: a fresh call path of instruction ordinals, the child slot and each retained entry. */
export function basisRestriction(b: BasisItem, i: number): RestrictionCopy {
  return restrictionAt(stateOf(b).restrictions, i);
}
export function basisRequests(b: BasisItem): number { return stateOf(b).requests.length; }

/** A response as inspected: unavailable, a commitment only, or the strict rows with their derived commitment. */
export type BasisResponse =
  | { readonly form: "unavailable" }
  | { readonly form: "commitment"; readonly commitment: Uint8Array }
  | { readonly form: "rows"; readonly rows: Value; readonly commitment: Uint8Array };

/** Request entry i in wire order: name, index, checked key, every issuer, qualification and response, all fresh. */
export function basisRequest(b: BasisItem, i: number): {
  readonly name: string; readonly index: IndexName; readonly key: Value;
  readonly issuers: { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: Qualification; readonly response: BasisResponse;
} {
  const s = stateOf(b);
  const at = position(i, s.requests.length);
  const q = s.requests[at]!;
  const r = q.response;
  const response: BasisResponse = r.form === "unavailable" ? { form: "unavailable" }
    : r.form === "commitment" ? { form: "commitment", commitment: copy(r.commitment) }
      : { form: "rows", rows: r.rows, commitment: copy(s.commitments[at]!) };
  return {
    name: q.name, index: q.index, key: q.key, issuers: q.issuers.map((x) => ({ key: copy(x.key), spoke: x.spoke })),
    qualification: q.qualification, response,
  };
}

function recordOf(b: BasisItem, record: unknown): readonly RecordField[] {
  const s = stateOf(b);
  if (record === "outputs") return s.outputs;
  if (record === "candidates") return s.candidates;
  throw new TypeError("a record is \"outputs\" or \"candidates\"");
}
/** The number of fields of one result record. */
export function basisFields(b: BasisItem, record: "outputs" | "candidates"): number { return recordOf(b, record).length; }
/** Field i of one record in wire order: its label and its checked relation. */
export function basisField(b: BasisItem, record: "outputs" | "candidates", i: number): { readonly label: string; readonly value: Value } {
  const fields = recordOf(b, record);
  const f = fields[position(i, fields.length)]!;
  return { label: f.label, value: f.value };
}

export function sameBasisWith(a: unknown, b: unknown): boolean {
  return sameOctets(stateOf(a).bytes, stateOf(b).bytes);
}

/** ["rhizomatic.result", 2, "preview.1", "candidates", then the two record pairs. */
const CANDIDATES_HEAD = envelope(6, "rhizomatic.result", "candidates");

export function projectBasisWith(b: unknown, level: unknown): PortableResult {
  const s = stateOf(b);
  if (level !== "candidates" && level !== "answer") throw new TypeError("a projection level is \"candidates\" or \"answer\"");
  const pairs = s.bytes.subarray(s.records);
  const assembled = new Uint8Array(CANDIDATES_HEAD.length + pairs.length);
  assembled.set(CANDIDATES_HEAD, 0);
  assembled.set(pairs, CANDIDATES_HEAD.length);
  let decoded;
  try {
    decoded = decodeResultWith(assembled, undefined, RESULT_LIMITS);
  } catch (error) {
    if (error instanceof ExecutionLimit) throw new Error("a checked Basis exceeded the result reader's limits");
    throw error;
  }
  if (!decoded.ok) throw new Error(`a checked Basis gave a ${decoded.reason} Candidates result`);
  return level === "candidates" ? decoded.result : projectResultWith(decoded.result);
}

const DOMAIN = "rhizomatic.basis";
const REFUSED = refusals("invalid-basis");
/** ["rhizomatic.value", 2, "preview.1" before a standalone type and payload (05 §1): 29 octets. */
const VALUE_PREFIX = envelope(5, "rhizomatic.value");

export function decodeBasisWith(
  bytes: unknown, expected: unknown, requested: BasisLimits, fractions: FractionBudget = freshFractionBudget(),
): DecodeBasis {
  const limits = loweredBasis(requested);
  const input = itemInput(bytes, expected);
  if (input.item.length > limits.octets) throw new ExecutionLimit(`a Basis item exceeds ${limits.octets} octets`);
  const owned = snapshotItem(input);
  const item = owned.item;
  const read = readShape(item, DOMAIN, REFUSED, (r, count) => new BasisReader(item, r, limits, fractions).read(count));
  if (read.ok === false) return read;
  const digest = checkedDigest(owned);
  if (digest === null) return { ok: false, reason: "address-mismatch" };
  const commitments = read.fields.requests.map((q) => (q.response.form === "rows" ? commitment(item, q.response.span) : null));
  return { ok: true, basis: constructBasis(Object.freeze({ ...read.fields, bytes: item, digest, commitments: Object.freeze(commitments) })) };
}

/** 05 §3: SHA-256 of the standalone value, its prefix then the pair's unchanged type and payload. */
function commitment(item: Uint8Array, [start, end]: readonly [number, number]): Uint8Array {
  // Skip the embedded pair's one-octet head (0x82). The type and payload follow it unchanged.
  const body = item.subarray(start + 1, end);
  return new Uint8Array(createHash("sha256").update(VALUE_PREFIX).update(body).digest());
}

type Fields = Omit<BasisState, "bytes" | "digest" | "commitments">;
/** The spans of one triple: the UTF-8 of the name and the index, and the complete key pair. */
interface Triple {
  readonly name: Span;
  readonly index: Span;
  readonly key: Span;
}

class BasisReader {
  readonly #item: Uint8Array;
  readonly #r: Reader;
  readonly #limits: BasisLimits;
  readonly #fractions: FractionBudget;
  readonly #shape: ReturnType<typeof basisShape>;
  #requestNodes = 0;
  #issuers = 0;

  constructor(item: Uint8Array, r: Reader, limits: BasisLimits, fractions: FractionBudget) {
    this.#item = item;
    this.#r = r;
    this.#limits = limits;
    this.#fractions = fractions;
    this.#shape = basisShape(item, r, limits, fractions);
  }

  read(count: number): Fields {
    if (count !== 12) fault();
    const shape = this.#shape;
    const pin = shape.ref();
    const publications = shape.publications();
    const at = this.#r.peekNull() ? null : shape.integer();
    const args = this.#arguments();
    const slots = shape.slots();
    const restrictions = shape.restrictions();
    const requests = this.#requests();
    const records = this.#r.position;
    const { outputs, candidates } = this.#records();
    return { pin, publications, at, args, slots, restrictions, requests, outputs, candidates, records };
  }

  /** [ordinal, pair] entries in strictly increasing parameter order, each pair complete before its nodes join the aggregate. */
  #arguments(): Fields["args"] {
    const n = this.#shape.sequence(this.#limits.arguments, "arguments");
    const out: { readonly ordinal: bigint; readonly value: Value }[] = [];
    let nodes = 0;
    for (let i = 0; i < n; i += 1) {
      if (this.#r.arrayHead() !== 2) fault();
      const ordinal = this.#shape.ordinal();
      if (i > 0 && !this.#shape.less(out[i - 1]!.ordinal, ordinal)) fault();
      const pair = readPair(this.#item, this.#r, this.#fractions);
      if (pair.nodes > this.#limits.argumentNodes - nodes) throw new ExecutionLimit(`Basis arguments exceed ${this.#limits.argumentNodes} expanded nodes`);
      nodes += pair.nodes;
      out.push(Object.freeze({ ordinal, value: pair.value }));
      this.#r.seek(pair.end);
    }
    return Object.freeze(out);
  }

  /** Adds checked nodes to the request aggregate, stopping on the crossing pair. */
  #requestCharge(nodes: number): void {
    if (nodes > this.#limits.requestNodes - this.#requestNodes) {
      throw new ExecutionLimit(`Basis request keys and responses exceed ${this.#limits.requestNodes} expanded nodes`);
    }
    this.#requestNodes += nodes;
  }

  /** Strict order by name, then index (Text order), then the complete encoded key pair (unsigned octets). */
  #after(prev: Triple, next: Triple): boolean {
    for (const field of ["name", "index", "key"] as const) {
      const order = compareSpans(this.#item, prev[field], next[field]);
      if (order !== 0) return order < 0;
    }
    return false;
  }

  #requests(): Fields["requests"] {
    const n = this.#shape.sequence(this.#limits.requests, "request entries");
    const out: RequestState[] = [];
    let prev: Triple | null = null;
    for (let i = 0; i < n; i += 1) {
      if (this.#r.arrayHead() !== 6) fault();
      const name = readText(this.#item, this.#r);
      const index = readText(this.#item, this.#r);
      if (!isIndexName(index.text)) fault();
      // The key: a complete canonical pair with one of the index's key schemas, even on a probe.
      const keyStart = this.#r.position;
      const key = readPair(this.#item, this.#r, this.#fractions);
      const type = keyResponseType(index.text, key.value);
      if (type === null) fault();
      const triple: Triple = { name: name.span, index: index.span, key: [keyStart, key.end] };
      // Order before the key's nodes join the aggregate: a repeat at the crossing key is a fault.
      if (prev !== null && !this.#after(prev, triple)) fault();
      prev = triple;
      this.#requestCharge(key.nodes);
      this.#r.seek(key.end);
      const issuers = this.#issuerList();
      const qualification = this.#r.smallUint();
      if (qualification === null || qualification > 2) fault();
      const response = this.#response(type!);
      out.push(Object.freeze({
        name: name.text, index: index.text as IndexName, key: key.value, issuers, qualification: qualification as Qualification, response,
      }));
    }
    return Object.freeze(out);
  }

  /** Strictly increasing 32-octet keys with Boolean spokes, at least one true; every false kept. */
  #issuerList(): RequestState["issuers"] {
    const n = this.#shape.sequence(this.#limits.issuers, "issuers");
    if (n > this.#limits.issuerAppearances - this.#issuers) throw new ExecutionLimit(`a Basis table exceeds ${this.#limits.issuerAppearances} issuer appearances`);
    this.#issuers += n;
    const out: { readonly key: Uint8Array; readonly spoke: boolean }[] = [];
    let spoke = false;
    for (let j = 0; j < n; j += 1) {
      if (this.#r.arrayHead() !== 2) fault();
      const key = this.#r.bstrView();
      if (key === null || key.length !== 32) fault();
      if (j > 0 && compareOctets(out[j - 1]!.key, key!) >= 0) fault();
      const flag = this.#r.bool();
      if (flag === null) fault();
      spoke ||= flag!;
      out.push(Object.freeze({ key: key!, spoke: flag! }));
    }
    if (!spoke) fault();
    return Object.freeze(out);
  }

  /** null, a 32-octet commitment, or the pair of the exact response type for the index and key schema. */
  #response(type: NonNullable<ReturnType<typeof keyResponseType>>): ResponseState {
    if (this.#r.peekNull()) return Object.freeze({ form: "unavailable" });
    const head = this.#item[this.#r.position]! >> 5;
    if (head === 2) {
      const d = this.#r.bstrView();
      if (d === null || d.length !== 32) fault();
      return Object.freeze({ form: "commitment", commitment: d! });
    }
    if (head !== 4) fault();
    const start = this.#r.position;
    const pair = readPair(this.#item, this.#r, this.#fractions);
    if (!hasType(pair.value, type)) fault();
    this.#requestCharge(pair.nodes);
    this.#r.seek(pair.end);
    return Object.freeze({ form: "rows", rows: pair.value, span: Object.freeze([start, pair.end] as const) });
  }

  /** The outputs and candidates record pairs under the result reader's rules, with disjoint labels. */
  #records(): { outputs: readonly RecordField[]; candidates: readonly RecordField[] } {
    const outputs = readResultRecord(this.#item, this.#r.position, this.#limits.fields, 1, this.#fractions);
    if (outputs === null) fault();
    this.#r.seek(outputs!.end);
    const candidates = readResultRecord(this.#item, this.#r.position, this.#limits.fields - outputs!.fields.length, 0, this.#fractions);
    if (candidates === null) fault();
    this.#r.seek(candidates!.end);
    // Both label lists are in strict Text order. One merge finds a shared label.
    const a = outputs!.fields;
    const b = candidates!.fields;
    for (let i = 0, j = 0; i < a.length && j < b.length;) {
      const s = labelOrder(a[i]!.label, b[j]!.label);
      if (s === 0) fault();
      if (s < 0) i += 1;
      else j += 1;
    }
    return { outputs: a, candidates: b };
  }
}
