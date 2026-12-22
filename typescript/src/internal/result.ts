// Portable result encoding and decoding: spec/alg2/12-result-bytes.md §§1, 2 and 4.

import { sha256 } from "../assertion.ts";
import { ExecutionLimit, Reader, Work, Writer } from "../restricted.ts";
import { ValueWork, type Value } from "../value.ts";
import { labelOrder, MAX_RESULT_FIELDS, readResultRecord, writeResultRecords, type RecordField } from "./value/bytes.ts";
import { isObservation, observationField, observationFields, observationForm, observationRefusal, type Observation } from "./observation.ts";
import type { Section, Site } from "./program.ts";
import { isSelectionRefusal } from "./publication.ts";
import { envelope, headSize, integerSize, textSize } from "./wire.ts";
import { checkedDigest, itemInput, openDomain, refusals, snapshotItem } from "./items.ts";
import { lowerLimits } from "./host.ts";

export interface ResultLimits {
  readonly octets: number;
  readonly fields: number;
  readonly steps: number;
}

export const RESULT_LIMITS: ResultLimits = Object.freeze({ octets: 16_777_216, fields: MAX_RESULT_FIELDS, steps: 1_024 });

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredResult(limits: unknown): ResultLimits {
  return lowerLimits(RESULT_LIMITS, limits);
}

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

  get value() { return this.#value; }
  get encodings() { return this.#encodings; }
  get decodings() { return this.#decodings; }
  get projections() { return this.#projections; }
  get inputOctets() { return this.#input; }
  get outputOctets() { return this.#output; }
  get fields() { return this.#fields; }
  get siteSteps() { return this.#siteSteps; }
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

const DOMAIN = "rhizomatic.result";
const PROFILE = "preview.1";
const SECTIONS: readonly Section[] = ["parameters", "slots", "imports", "instructions", "outputs"];
const REASONS: readonly ResultReason[] = [
  "unsupported", "invalid-program", "invalid-binding", "identity-conflict", "incomplete", "ambiguous", "cycle",
];

const ANSWER_HEAD = envelope(5, DOMAIN, "answer");
const CANDIDATES_HEAD = envelope(6, DOMAIN, "candidates");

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

export function encodeObservationWith(observation: unknown, meter: unknown, requested: ResultLimits): PortableResult {
  const m = meterOf(meter);
  const limits = loweredResult(requested);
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

export function encodeSelectionRefusalWith(failure: unknown, meter: unknown, requested: ResultLimits): PortableResult {
  const m = meterOf(meter);
  const limits = loweredResult(requested);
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
  for (const [section, ordinal] of site) size += 1 + textSize(section) + integerSize(ordinal);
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

export function decodeResultWith(bytes: unknown, expected: unknown, meter: unknown, requested: ResultLimits): DecodeResult {
  const m = meterOf(meter);
  const limits = loweredResult(requested);
  const input = itemInput(bytes, expected);
  ResultWork.decoding(m);
  if (input.item.length > limits.octets) throw new ExecutionLimit(`a result exceeds ${limits.octets} octets`);
  const vm = ResultWork.valueMeter(m);
  const work = ValueWork.budget(vm);
  const owned = snapshotItem(input, work);
  const item = owned.item;
  ResultWork.input(m, item.length);
  const read = readItem(item, m, vm, limits);
  if (read.ok === false) return read;
  const digest = checkedDigest(owned, work);
  if (digest === null) return { ok: false, reason: "address-mismatch" };
  return { ok: true, result: constructResult(Object.freeze({ ...read.state, bytes: item, digest })) };
}

type Read =
  | { readonly ok: true; readonly state: Omit<ResultState, "bytes" | "digest"> }
  | { readonly ok: false; readonly reason: Exclude<ResultDecodeRefusal, "address-mismatch"> };

const REFUSED = refusals("invalid-result");
const INVALID = REFUSED.invalid;

function readItem(item: Uint8Array, m: ResultWork, vm: ValueWork, limits: ResultLimits): Read {
  const opened = openDomain(item, DOMAIN, ValueWork.budget(vm), REFUSED);
  if (!opened.ok) return opened;
  const { count, reader: r } = opened;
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
