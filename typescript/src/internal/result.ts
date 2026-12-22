// Portable results (spec/alg2/12-result-bytes.md §§1, 2 and 4) under the local policy of
// docs/alg2/4-2-result-bytes.md. ../result.ts holds the public exports. The sealed state, its
// constructor and the private limits never leave this module, except the limits a test lowers.
//
// A PortableResult is one checked §1 item: its form, its exact canonical bytes and their SHA-256,
// and either the two records in wire order or the refusal's reason and full site. Only four
// paths make one: encoding a sealed Observation at its own level, encoding a refusal with a site
// that a selection returned (docs/alg2/4-32-selection-refusals.md), decoding supplied bytes, and
// projecting a Candidates result to Answer. Nothing leads back to a local run or an Observation.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { sha256 } from "../assertion.ts";
import { equal, ExecutionLimit, framed, Reader, Work, Writer } from "../restricted.ts";
import { labelOrder, MAX_RESULT_FIELDS, readResultRecord, ValueWork, writeResultRecords, type RecordField, type Value } from "../value.ts";
import { isObservation, observationField, observationFields, observationForm, observationRefusal, type Observation } from "./observation.ts";
import type { Section, Site } from "./program.ts";
import { isSelectionRefusal } from "./publication.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceilings of one encoding, decoding or projection, inclusive. Type levels (128) and
 * expanded nodes (65,536) per embedded pair are the construction limits of ../value.ts.
 */
export interface ResultLimits {
  /** Octets of the whole item, envelope included, in either direction. */
  readonly octets: number;
  /** Fields of both records together. */
  readonly fields: number;
  /** Steps of one refusal site. */
  readonly steps: number;
}

export const RESULT_LIMITS: ResultLimits = Object.freeze({ octets: 16_777_216, fields: MAX_RESULT_FIELDS, steps: 1_024 });

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredResult(limits: unknown): ResultLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(RESULT_LIMITS) as (keyof ResultLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > RESULT_LIMITS[k]) {
      throw new TypeError("a private limit can only be lowered");
    }
    out[k] = n;
  }
  return Object.freeze(out as unknown as ResultLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

/**
 * Counts of encoding, decoding and projecting results. Framing, copies and hashing are on the
 * Work of the ValueWork, typed decoding and writing on the ValueWork. The meter only
 * accumulates. The Work's fraction budget is shared by every operation given this meter, as
 * for any reused Work; the other allowances start fresh per operation.
 */
export class ResultWork {
  readonly #value: ValueWork;
  #encodings = 0;
  #decodings = 0;
  #projections = 0;
  #input = 0;
  #output = 0;
  #fields = 0;
  #siteSteps = 0;
  #labelComparisons = 0;

  constructor(value: ValueWork = new ValueWork()) {
    if (!Work.isWork(ValueWork.budget(value))) throw new TypeError("a ResultWork needs a ValueWork");
    this.#value = value;
  }

  static isResultWork(x: unknown): x is ResultWork {
    return typeof x === "object" && x !== null && #fields in x;
  }

  /** Typed work, and through its Work the octets framed, copied and hashed. */
  get value() { return this.#value; }
  /** Observations and selection refusals encoded, inputs decoded and results projected, each counted once begun. */
  get encodings() { return this.#encodings; }
  get decodings() { return this.#decodings; }
  get projections() { return this.#projections; }
  /** The true extent of each decoded input within the octet ceiling. */
  get inputOctets() { return this.#input; }
  /** Octets of each item produced by encoding or projection. */
  get outputOctets() { return this.#output; }
  /** Fields read or written, both records. */
  get fields() { return this.#fields; }
  /** Refusal site steps read or written. */
  get siteSteps() { return this.#siteSteps; }
  /** Label order comparisons: sorting, adjacent wire order and the disjointness of the two records. */
  get labelComparisons() { return this.#labelComparisons; }

  toJSON() {
    return {
      encodings: this.#encodings,
      decodings: this.#decodings,
      projections: this.#projections,
      inputOctets: this.#input,
      outputOctets: this.#output,
      fields: this.#fields,
      siteSteps: this.#siteSteps,
      labelComparisons: this.#labelComparisons,
      value: this.#value.toJSON(),
      work: ValueWork.budget(this.#value).toJSON(),
    };
  }

  static valueMeter(m: ResultWork) { return m.#value; }
  static encoding(m: ResultWork): void { m.#encodings++; }
  static decoding(m: ResultWork): void { m.#decodings++; }
  static projection(m: ResultWork): void { m.#projections++; }
  static input(m: ResultWork, n: number): void { m.#input += n; }
  static output(m: ResultWork, n: number): void { m.#output += n; }
  static field(m: ResultWork, n: number): void { m.#fields += n; }
  static siteStep(m: ResultWork): void { m.#siteSteps++; }
  static labelComparison(m: ResultWork, n = 1): void { m.#labelComparisons += n; }
}

function meterOf(meter: unknown): ResultWork {
  if (!ResultWork.isResultWork(meter)) throw new TypeError("the meter must be a ResultWork");
  return meter;
}

// ---------------------------------------------------------------------------------------------
// The sealed result

export type ResultForm = "answer" | "candidates" | "refusal";
/** The reasons of 12 §1, including those the current runner never produces. */
export type ResultReason =
  | "unsupported" | "invalid-program" | "invalid-binding" | "identity-conflict" | "incomplete" | "ambiguous" | "cycle";
/** A received site: section and exact nonnegative ordinal pairs. The outer root is the empty path. */
export type ResultSite = readonly (readonly [section: Section, ordinal: bigint])[];
export type ResultDecodeRefusal = "invalid-encoding" | "unsupported" | "invalid-result" | "address-mismatch";
export type DecodeResult =
  | { readonly ok: true; readonly result: PortableResult }
  | { readonly ok: false; readonly reason: ResultDecodeRefusal };

interface ResultState {
  readonly form: ResultForm;
  /** The owned canonical item, never handed out. */
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  /** Successes: the records in wire order. Candidates only for the Candidates form. */
  readonly answer: readonly RecordField[] | null;
  readonly candidates: readonly RecordField[] | null;
  /** Successes: the span of the outputs pair in bytes. */
  readonly outputs: readonly [number, number] | null;
  readonly reason: ResultReason | null;
  readonly site: ResultSite | null;
}

const sealedResult = Symbol("portable result");
let constructResult: (state: ResultState) => PortableResult;
let openResult: (x: unknown) => ResultState | null;

/**
 * One checked portable result (12 §1): the exact item, its digest and its contents. It holds no
 * program, pin, selection, store, receipt or claim of execution. Immutable.
 */
export class PortableResult {
  readonly #state: ResultState;
  private constructor(token: typeof sealedResult, state: ResultState) {
    if (token !== sealedResult) throw new TypeError("only encoding, decoding or projection produces a PortableResult");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructResult = (state) => new PortableResult(sealedResult, state);
    openResult = (x) => (typeof x === "object" && x !== null && #state in x ? (x as PortableResult).#state : null);
  }
}

function stateOf(x: unknown): ResultState {
  const s = openResult(x);
  if (s === null) throw new TypeError("expected a PortableResult");
  return s;
}

/** Whether x is a genuine portable result. Reads no caller-defined property. */
export function isPortableResult(x: unknown): x is PortableResult {
  return openResult(x) !== null;
}

export function resultForm(result: PortableResult): ResultForm {
  return stateOf(result).form;
}

/** A fresh copy of the exact item. */
export function resultBytes(result: PortableResult): Uint8Array {
  return new Uint8Array(stateOf(result).bytes);
}

/** The item's length in octets. */
export function resultLength(result: PortableResult): number {
  return stateOf(result).bytes.length;
}

/** A fresh copy of the 32 raw SHA-256 octets of the whole item (12 §2). */
export function resultDigest(result: PortableResult): Uint8Array {
  return new Uint8Array(stateOf(result).digest);
}

/** A refusal's reason and a fresh copy of its full site. A success throws TypeError. */
export function resultRefusal(result: PortableResult): { readonly reason: ResultReason; readonly site: ResultSite } {
  const s = stateOf(result);
  if (s.form !== "refusal") throw new TypeError("a successful result has no refusal");
  return { reason: s.reason!, site: s.site!.map(([section, ordinal]) => [section, ordinal] as const) };
}

function recordOf(result: PortableResult, record: unknown): readonly RecordField[] {
  const s = stateOf(result);
  if (s.form === "refusal") throw new TypeError("a refusal has no fields");
  if (record === "answer") return s.answer!;
  if (record === "candidates") {
    if (s.candidates === null) throw new TypeError("an Answer result has no candidates");
    return s.candidates;
  }
  throw new TypeError("a record is \"answer\" or \"candidates\"");
}

/** The number of fields of one record. */
export function resultFields(result: PortableResult, record: "answer" | "candidates"): number {
  return recordOf(result, record).length;
}

/** Field i of one record in wire order: its label and its checked Value. Bad positions throw RangeError. */
export function resultField(result: PortableResult, record: "answer" | "candidates", i: number): { readonly label: string; readonly value: Value } {
  const fields = recordOf(result, record);
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= fields.length) throw new RangeError("a field position is within the record");
  const f = fields[i]!;
  return { label: f.label, value: f.value };
}

/** The labels of one record in wire order, a fresh array. */
export function resultLabels(result: PortableResult, record: "answer" | "candidates"): string[] {
  return recordOf(result, record).map((f) => f.label);
}

// ---------------------------------------------------------------------------------------------
// The envelope

const DOMAIN = "rhizomatic.result";
const PROFILE = "preview.1";
const SECTIONS: readonly Section[] = ["parameters", "slots", "imports", "instructions", "outputs"];
const REASONS: readonly ResultReason[] = [
  "unsupported", "invalid-program", "invalid-binding", "identity-conflict", "incomplete", "ambiguous", "cycle",
];

/** [domain, 2, profile, form, followed by the records: the envelope up to and including the form. */
function envelope(items: number, form: ResultForm): Uint8Array {
  return new Writer().head(4, items).text(DOMAIN).head(0, 2).text(PROFILE).text(form).finish();
}
const ANSWER_HEAD = envelope(5, "answer");
const CANDIDATES_HEAD = envelope(6, "candidates");

/**
 * The site table of 12 §1, checked step by step: each step's section against its position (the
 * prefix or the final step), the root's eligibility and nonnegative ordinals. Counts each step.
 */
export function siteFits(reason: ResultReason, site: ResultSite, countStep: () => void): boolean {
  const n = site.length;
  if (n === 0) return reason === "unsupported" || reason === "invalid-program" || reason === "invalid-binding";
  for (let i = 0; i < n; i += 1) {
    countStep();
    const [section, ordinal] = site[i]!;
    if (typeof ordinal !== "bigint" || ordinal < 0n || !SECTIONS.includes(section)) return false;
    const last = i === n - 1;
    switch (reason) {
      case "unsupported":
        if (section !== "imports") return false;
        break;
      case "invalid-program":
        if (!last && section !== "imports") return false;
        break;
      case "invalid-binding":
        if (last ? section === "imports" || section === "outputs" : section !== "instructions") return false;
        break;
      default:
        if (section !== "instructions") return false;
    }
  }
  return true;
}

function textSize(s: string): number {
  const n = Buffer.byteLength(s, "utf8");
  return headSize(n) + n;
}
export function headSize(a: number | bigint): number {
  return a < 24 ? 1 : a < 0x100 ? 2 : a < 0x10000 ? 3 : a < 0x100000000 ? 5 : 9;
}
export function ordinalSize(z: bigint): number {
  if (z < 1n << 64n) return headSize(z);
  let hex = z.toString(16);
  if (hex.length % 2 === 1) hex = `0${hex}`;
  return 1 + headSize(hex.length / 2) + hex.length / 2;
}

/** Both lists are in strict Text order. Check overlap with one merge. */
function disjoint(answer: readonly RecordField[], candidates: readonly RecordField[], m: ResultWork): boolean {
  const vm = ResultWork.valueMeter(m);
  for (let i = 0, j = 0; i < answer.length && j < candidates.length;) {
    ResultWork.labelComparison(m);
    const s = labelOrder(answer[i]!.label, candidates[j]!.label, vm);
    if (s === 0) return false;
    if (s < 0) i += 1;
    else j += 1;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// Encoding

/**
 * Encodes a sealed observation at its own level (12 §1). A success: both records sorted by the
 * Text order of their labels, each payload moving with its label, then sized, bounded and written
 * once. A refusal: its reason and full site, checked against the site table first.
 */
export function encodeObservationWith(observation: unknown, meter: unknown, requested: ResultLimits): PortableResult {
  const m = meterOf(meter);
  const limits = requested === RESULT_LIMITS ? requested : loweredResult(requested);
  if (!isObservation(observation)) throw new TypeError("expected an Observation from an observed run");
  const o = observation as Observation;
  const vm = ResultWork.valueMeter(m);
  ResultWork.encoding(m);
  const form = observationForm(o);
  if (form === "refusal") {
    const { reason, site } = observationRefusal(o);
    return encodeRefusal(reason, site, m, limits);
  }
  const answers = observationFields(o, "answer");
  const designated = form === "candidates" ? observationFields(o, "candidates") : 0;
  if (answers + designated > limits.fields) throw new ExecutionLimit(`a result exceeds ${limits.fields} fields`);
  const take = (record: "answer" | "candidates", n: number): RecordField[] => {
    const out: RecordField[] = [];
    for (let i = 0; i < n; i += 1) {
      const f = observationField(o, record, i);
      if (f.label === "") throw new Error("an observed label is empty");
      out.push({ label: f.label, value: f.value });
    }
    out.sort((a, b) => {
      ResultWork.labelComparison(m);
      return labelOrder(a.label, b.label, vm);
    });
    for (let i = 1; i < out.length; i += 1) {
      ResultWork.labelComparison(m);
      if (labelOrder(out[i - 1]!.label, out[i]!.label, vm) === 0) throw new Error("an observed record repeats a label");
    }
    return out;
  };
  const answer = take("answer", answers);
  if (answer.length === 0) throw new Error("an observed Answer has no field");
  const records: RecordField[][] = [answer];
  if (form === "candidates") {
    const candidates = take("candidates", designated);
    if (!disjoint(answer, candidates, m)) throw new Error("an observed label is in both records");
    records.push(candidates);
  }
  const { bytes, spans } = writeResultRecords(form === "answer" ? ANSWER_HEAD : CANDIDATES_HEAD, records, limits.octets, vm);
  ResultWork.field(m, answers + designated);
  return sealed(m, form, bytes, records, spans[0]!);
}

/**
 * Encodes the refusal with a site that a selection returned (docs/alg2/4-32-selection-refusals.md).
 * The meter first, then the refusal by identity, before anything is charged or any property read.
 */
export function encodeSelectionRefusalWith(failure: unknown, meter: unknown, requested: ResultLimits): PortableResult {
  const m = meterOf(meter);
  const limits = requested === RESULT_LIMITS ? requested : loweredResult(requested);
  if (!isSelectionRefusal(failure)) throw new TypeError("expected a refusal with a site returned by selectPublications");
  ResultWork.encoding(m);
  return encodeRefusal(failure.reason, failure.site, m, limits);
}

/** The one refusal writer: the step ceiling, the site table, then the octet ceiling, before any output. */
function encodeRefusal(reason: ResultReason, local: Site, m: ResultWork, limits: ResultLimits): PortableResult {
  if (local.length > limits.steps) throw new ExecutionLimit(`a refusal site exceeds ${limits.steps} steps`);
  const site: ResultSite = Object.freeze(local.map(([section, ordinal]) => {
    if (!Number.isSafeInteger(ordinal) || ordinal < 0) throw new Error("a local site ordinal is not a nonnegative integer");
    return Object.freeze([section, BigInt(ordinal)] as const);
  }));
  if (!REASONS.includes(reason) || !siteFits(reason, site, () => ResultWork.siteStep(m))) throw new Error(`a local ${reason} refusal has a site outside 12 §1`);
  let size = 1 + textSize(DOMAIN) + 1 + textSize(PROFILE) + textSize("refusal") + textSize(reason) + headSize(site.length);
  for (const [section, ordinal] of site) size += 1 + textSize(section) + ordinalSize(ordinal);
  if (size > limits.octets) throw new ExecutionLimit(`a result exceeds ${limits.octets} octets`);
  const w = new Writer().head(4, 6).text(DOMAIN).head(0, 2).text(PROFILE).text("refusal").text(reason).head(4, site.length);
  for (const [section, ordinal] of site) w.head(4, 2).text(section).integer(ordinal);
  const bytes = w.finish();
  if (bytes.length !== size) throw new Error("a refusal's size disagrees with its encoding");
  const work = ValueWork.budget(ResultWork.valueMeter(m));
  Work.hash(work, bytes.length);
  ResultWork.output(m, bytes.length);
  return constructResult(Object.freeze({
    form: "refusal", bytes, digest: sha256(bytes), answer: null, candidates: null, outputs: null, reason, site,
  }));
}

/** Seal a success over owned bytes, hashing them once. */
function sealed(m: ResultWork, form: "answer" | "candidates", bytes: Uint8Array, records: readonly (readonly RecordField[])[], outputs: readonly [number, number]): PortableResult {
  Work.hash(ValueWork.budget(ResultWork.valueMeter(m)), bytes.length);
  ResultWork.output(m, bytes.length);
  const freeze = (fields: readonly RecordField[]) => Object.freeze(fields.map((f) => Object.freeze({ label: f.label, value: f.value })));
  return constructResult(Object.freeze({
    form, bytes, digest: sha256(bytes), answer: freeze(records[0]!), candidates: form === "candidates" ? freeze(records[1]!) : null,
    outputs: Object.freeze([outputs[0], outputs[1]] as const), reason: null, site: null,
  }));
}

// ---------------------------------------------------------------------------------------------
// Projection

/**
 * The Answer of a Candidates result: the exact outputs pair under the Answer envelope, copied into
 * fresh storage and hashed anew. Answer and refusal project to themselves. Nothing of the
 * candidates, their bytes included, is reachable from the projection.
 */
export function projectResultWith(result: unknown, meter: unknown): PortableResult {
  const m = meterOf(meter);
  const s = stateOf(result);
  ResultWork.projection(m);
  if (s.form !== "candidates") return result as PortableResult;
  const [start, end] = s.outputs!;
  const bytes = new Uint8Array(ANSWER_HEAD.length + end - start);
  bytes.set(ANSWER_HEAD, 0);
  bytes.set(s.bytes.subarray(start, end), ANSWER_HEAD.length);
  Work.copy(ValueWork.budget(ResultWork.valueMeter(m)), end - start);
  ResultWork.field(m, s.answer!.length);
  return sealed(m, "answer", bytes, [s.answer!], [ANSWER_HEAD.length, bytes.length]);
}

// ---------------------------------------------------------------------------------------------
// Decoding

/** The true extent of a Uint8Array or Buffer, read through the intrinsic accessors. */
export function extent(x: unknown, what: string): { buffer: ArrayBufferLike; offset: number; length: number } {
  if (!isUint8Array(x)) throw new TypeError(`${what} must be a Uint8Array`);
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", x);
  if (!isSharedArrayBuffer(buffer) && Reflect.get(ArrayBuffer.prototype, "detached", buffer) === true) {
    throw new TypeError(`${what} is detached`);
  }
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", x);
  const length: number = Reflect.get(Uint8Array.prototype, "length", x);
  return { buffer, offset, length };
}

/**
 * Decodes one supplied item with an optional expected SHA-256 (12 §4). Host arguments first: the
 * meter, the input and a 32-octet expected digest (TypeError), then the input's true extent
 * against the octet ceiling (ExecutionLimit) before both are copied once. The snapshot is framed,
 * read, hashed and retained. Then in order: one restricted item with the result domain
 * (invalid-encoding), generation and profile (unsupported), the exact form, records or refusal
 * (invalid-result, with the field, step, level and node ceilings applied only here), and the
 * expected digest (address-mismatch). The item is hashed once, only after its representation
 * has passed.
 */
export function decodeResultWith(bytes: unknown, expected: unknown, meter: unknown, requested: ResultLimits): DecodeResult {
  const m = meterOf(meter);
  const limits = requested === RESULT_LIMITS ? requested : loweredResult(requested);
  const input = extent(bytes, "the input");
  const want = expected === undefined ? null : extent(expected, "an expected digest");
  if (want !== null && want.length !== 32) throw new TypeError("an expected digest has exactly 32 octets");
  ResultWork.decoding(m);
  if (input.length > limits.octets) throw new ExecutionLimit(`a result exceeds ${limits.octets} octets`);
  const vm = ResultWork.valueMeter(m);
  const work = ValueWork.budget(vm);
  const item = new Uint8Array(new Uint8Array(input.buffer, input.offset, input.length));
  Work.copy(work, item.length);
  ResultWork.input(m, item.length);
  const digestWanted = want === null ? null : new Uint8Array(new Uint8Array(want.buffer, want.offset, 32));
  if (digestWanted !== null) Work.copy(work, 32);
  const read = readItem(item, m, vm, limits);
  if (read.ok === false) return read;
  Work.hash(work, item.length);
  const digest = sha256(item);
  if (digestWanted !== null && !equal(digest, digestWanted)) return { ok: false, reason: "address-mismatch" };
  return { ok: true, result: constructResult(Object.freeze({ ...read.state, bytes: item, digest })) };
}

type Read =
  | { readonly ok: true; readonly state: Omit<ResultState, "bytes" | "digest"> }
  | { readonly ok: false; readonly reason: Exclude<ResultDecodeRefusal, "address-mismatch"> };

const ENCODING: Read = Object.freeze({ ok: false, reason: "invalid-encoding" });
const UNSUPPORTED: Read = Object.freeze({ ok: false, reason: "unsupported" });
const INVALID: Read = Object.freeze({ ok: false, reason: "invalid-result" });

function readItem(item: Uint8Array, m: ResultWork, vm: ValueWork, limits: ResultLimits): Read {
  if (item.length === 0 || !framed(item, ValueWork.budget(vm))) return ENCODING;
  const r = new Reader(item);
  const count = r.arrayHead();
  if (count === null || count === 0 || r.textOrNull() !== DOMAIN) return ENCODING;
  if (count < 3 || r.smallUint() !== 2 || r.textOrNull() !== PROFILE) return UNSUPPORTED;
  if (count < 4) return INVALID;
  const form = r.textOrNull();
  if (form === "answer" || form === "candidates") {
    if (count !== (form === "answer" ? 5 : 6)) return INVALID;
    const compared = (n: number) => ResultWork.labelComparison(m, n);
    const answer = readResultRecord(item, r.position, limits.fields, 1, vm, compared);
    if (answer === null) return INVALID;
    ResultWork.field(m, answer.fields.length);
    let candidates: readonly RecordField[] | null = null;
    let end = answer.end;
    if (form === "candidates") {
      const c = readResultRecord(item, answer.end, limits.fields - answer.fields.length, 0, vm, compared);
      if (c === null || !disjoint(answer.fields, c.fields, m)) return INVALID;
      ResultWork.field(m, c.fields.length);
      candidates = c.fields;
      end = c.end;
    }
    if (end !== item.length) throw new Error("a framed result was not fully consumed");
    return {
      ok: true,
      state: { form, answer: answer.fields, candidates, outputs: Object.freeze([r.position, answer.end] as const), reason: null, site: null },
    };
  }
  if (form !== "refusal" || count !== 6) return INVALID;
  const refusal = readRefusal(r, limits.steps, () => ResultWork.siteStep(m));
  if (refusal === null) return INVALID;
  if (r.position !== item.length) throw new Error("a framed refusal was not fully consumed");
  return { ok: true, state: { form, answer: null, candidates: null, outputs: null, ...refusal } };
}

/** The reason and site follow the refusal tag in both a standalone result and a report side.
 * The caller has checked the framing, arity and tag and owns the reader. */
export function readRefusal(r: Reader, limit: number, countStep: () => void): { reason: ResultReason; site: ResultSite } | null {
  const reason = r.textOrNull();
  if (reason === null || !(REASONS as readonly string[]).includes(reason)) return null;
  const steps = r.arrayHead();
  if (steps === null) return null;
  if (steps > limit) throw new ExecutionLimit(`a refusal site exceeds ${limit} steps`);
  const site: (readonly [Section, bigint])[] = [];
  for (let i = 0; i < steps; i += 1) {
    if (r.arrayHead() !== 2) return null;
    const section = r.textOrNull();
    if (section === null || !(SECTIONS as readonly string[]).includes(section)) return null;
    const ordinal = r.integer();
    if (ordinal === null || ordinal < 0n) return null;
    site.push(Object.freeze([section as Section, ordinal] as const));
  }
  const frozen = Object.freeze(site);
  if (!siteFits(reason as ResultReason, frozen, countStep)) return null;
  return { reason: reason as ResultReason, site: frozen };
}
