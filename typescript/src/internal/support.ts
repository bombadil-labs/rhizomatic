// Portable comparisons of declared support (spec/alg2/10-observations.md §4, 12-result-bytes.md
// §§3–4) under the local policy of docs/alg2/4-3-support.md. ../support.ts holds the public
// exports. The sealed state, its constructor and the private limits never leave this module,
// except the limits a test lowers.
//
// A SupportReport is one checked §3 item: its exact canonical bytes and their SHA-256, the two
// side records in direction order and the outcome, with the six checked relations of a changes
// outcome. Only two paths make one: computing a report from two supplied sides, and decoding
// supplied bytes. A decoded report states a claim; neither path verifies a run, an alignment or
// the authorship of evidence.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { sha256 } from "../assertion.ts";
import { equal, ExecutionLimit, framed, Reader, Work } from "../restricted.ts";
import {
  computeSupportDelta, labelOrder, readSupportChanges, setSize, supportDeltaSet, supportDeltaTypes, ValueWork, writeSupportChanges,
  type SupportDelta, type Value, type ValueType,
} from "../value.ts";
import {
  isPortableResult, resultDigest, resultField, resultFields, resultForm, resultRefusal,
  type PortableResult, type ResultReason, type ResultSite,
} from "./result.ts";
import type { Section } from "./program.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceilings of one calculation or decoding, inclusive. Type levels (128) and expanded
 * nodes (65,536) per implied relation are the construction limits of ../value.ts.
 */
export interface SupportLimits {
  /** Octets of the whole report, in either direction. */
  readonly octets: number;
  /** Steps of one refusal site. */
  readonly steps: number;
}

export const SUPPORT_LIMITS: SupportLimits = Object.freeze({ octets: 16_777_216, steps: 1_024 });

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredSupport(limits: unknown): SupportLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(SUPPORT_LIMITS) as (keyof SupportLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > SUPPORT_LIMITS[k]) {
      throw new TypeError("a private limit can only be lowered");
    }
    out[k] = n;
  }
  return Object.freeze(out as unknown as SupportLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

/** The six change relations in wire order. */
export const SUPPORT_CHANGES = Object.freeze([
  "addedVerdicts", "removedVerdicts", "addedSupport", "removedSupport", "unmatchedBefore", "unmatchedAfter",
] as const);
export type SupportChange = (typeof SUPPORT_CHANGES)[number];

/**
 * Counts of computing and decoding support reports. Framing, copies and hashing are on the Work of
 * the ValueWork; typed reading, writing, type checks and row comparisons on the ValueWork. The
 * meter only accumulates. The Work's fraction budget is shared by every operation given this
 * meter, as for any reused Work; the other allowances start fresh per operation.
 */
export class SupportWork {
  readonly #value: ValueWork;
  #comparisons = 0;
  #decodings = 0;
  #fields = 0;
  #rows = 0;
  #pairs = 0;
  #witnesses = 0;
  readonly #outputs = [0, 0, 0, 0, 0, 0];
  #siteSteps = 0;
  #input = 0;
  #output = 0;

  constructor(value: ValueWork = new ValueWork()) {
    if (!Work.isWork(ValueWork.budget(value))) throw new TypeError("a SupportWork needs a ValueWork");
    this.#value = value;
  }

  static isSupportWork(x: unknown): x is SupportWork {
    return typeof x === "object" && x !== null && #pairs in x;
  }

  /** Typed work, and through its Work the octets framed, copied and hashed. */
  get value() { return this.#value; }
  /** Side pairs compared, each counted once begun, whatever the outcome. */
  get comparisons() { return this.#comparisons; }
  /** Inputs decoded, each counted once begun. */
  get decodings() { return this.#decodings; }
  /** Result fields examined while looking up the four requested labels. */
  get fields() { return this.#fields; }
  /** Supplied rows read by a calculation, each row once even when a pass visits it twice. */
  get rows() { return this.#rows; }
  /** Comparisons of two (question, verdict) pairs. */
  get pairComparisons() { return this.#pairs; }
  /** Comparisons of two witnesses within one continuing pair. */
  get witnessComparisons() { return this.#witnesses; }
  /** Rows in each of the six relations computed or received, in wire order. */
  get outputRows(): number[] { return this.#outputs.slice(); }
  /** Refusal site steps read or written. */
  get siteSteps() { return this.#siteSteps; }
  /** The true extent of each decoded input within the octet ceiling. */
  get inputOctets() { return this.#input; }
  /** Octets of each report produced. */
  get outputOctets() { return this.#output; }

  toJSON() {
    return {
      comparisons: this.#comparisons,
      decodings: this.#decodings,
      fields: this.#fields,
      rows: this.#rows,
      pairComparisons: this.#pairs,
      witnessComparisons: this.#witnesses,
      outputRows: this.#outputs.slice(),
      siteSteps: this.#siteSteps,
      inputOctets: this.#input,
      outputOctets: this.#output,
      value: this.#value.toJSON(),
      work: ValueWork.budget(this.#value).toJSON(),
    };
  }

  static valueMeter(m: SupportWork) { return m.#value; }
  static comparison(m: SupportWork): void { m.#comparisons++; }
  static decoding(m: SupportWork): void { m.#decodings++; }
  static field(m: SupportWork): void { m.#fields++; }
  static rows(m: SupportWork, n: number): void { m.#rows += n; }
  static pairs(m: SupportWork, n: number): void { m.#pairs += n; }
  static witnesses(m: SupportWork, n: number): void { m.#witnesses += n; }
  static outputs(m: SupportWork, delta: SupportDelta): void {
    for (let i = 0; i < 6; i += 1) m.#outputs[i]! += setSize(supportDeltaSet(delta, i));
  }
  static siteStep(m: SupportWork): void { m.#siteSteps++; }
  static input(m: SupportWork, n: number): void { m.#input += n; }
  static output(m: SupportWork, n: number): void { m.#output += n; }
}

function meterOf(meter: unknown): SupportWork {
  if (!SupportWork.isSupportWork(meter)) throw new TypeError("the meter must be a SupportWork");
  return meter;
}

// ---------------------------------------------------------------------------------------------
// Sides and the sealed report

export type SideStatus = "missing" | "withheld" | "interrupted";
const STATUSES: readonly SideStatus[] = ["missing", "withheld", "interrupted"];

/** What a caller supplies for one side. Each property is read once. */
export interface SupportSideInput {
  /** The 32-octet program pin of the proposed alignment. */
  readonly expectedPin: Uint8Array;
  readonly verdictLabel: string;
  readonly supportLabel: string;
  /** The declared witness unit. */
  readonly unit: string;
  /** The 32-octet root pin that accompanies the observation, or null if unavailable. Never inferred. */
  readonly actualPin: Uint8Array | null;
  /** A portable result of 4.2, or the absence of a semantic outcome. */
  readonly observation: PortableResult | SideStatus;
}

/** How a side's observation travels in the report (12 §3). */
export type SideObservation =
  | { readonly form: "answer" | "candidates"; readonly digest: Uint8Array }
  | { readonly form: "refusal"; readonly reason: ResultReason; readonly site: ResultSite }
  | { readonly form: SideStatus };

/** One side record of a report. Inspection gives fresh copies of the octet strings and site. */
export interface SupportSide {
  readonly expectedPin: Uint8Array;
  readonly verdictLabel: string;
  readonly supportLabel: string;
  readonly unit: string;
  readonly actualPin: Uint8Array | null;
  readonly observation: SideObservation;
}

export type SupportOutcome = "status" | "insufficient-observation" | "incompatible-comparison" | "changes";
export type SupportDecodeRefusal = "invalid-encoding" | "unsupported" | "invalid-comparison" | "address-mismatch";
export type DecodeSupport =
  | { readonly ok: true; readonly report: SupportReport }
  | { readonly ok: false; readonly reason: SupportDecodeRefusal };

interface ReportState {
  /** The owned canonical item, never handed out. */
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  readonly before: SupportSide;
  readonly after: SupportSide;
  readonly outcome: SupportOutcome;
  readonly delta: SupportDelta | null;
}

const sealedReport = Symbol("support report");
let constructReport: (state: ReportState) => SupportReport;
let openReport: (x: unknown) => ReportState | null;

/**
 * One checked support report (12 §3): the exact item, its digest, both side records and the
 * outcome. It holds no input result, observation, route, authority or run. Immutable.
 */
export class SupportReport {
  readonly #state: ReportState;
  private constructor(token: typeof sealedReport, state: ReportState) {
    if (token !== sealedReport) throw new TypeError("only a calculation or decoding produces a SupportReport");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructReport = (state) => new SupportReport(sealedReport, state);
    openReport = (x) => (typeof x === "object" && x !== null && #state in x ? (x as SupportReport).#state : null);
  }
}

function stateOf(x: unknown): ReportState {
  const s = openReport(x);
  if (s === null) throw new TypeError("expected a SupportReport");
  return s;
}

/** Whether x is a genuine support report. Reads no caller-defined property. */
export function isSupportReport(x: unknown): x is SupportReport {
  return openReport(x) !== null;
}

/** A fresh copy of the exact item. */
export function supportBytes(report: SupportReport): Uint8Array {
  return new Uint8Array(stateOf(report).bytes);
}

/** The item's length in octets. */
export function supportLength(report: SupportReport): number {
  return stateOf(report).bytes.length;
}

/** A fresh copy of the 32 raw SHA-256 octets of the whole item (12 §3). */
export function supportDigest(report: SupportReport): Uint8Array {
  return new Uint8Array(stateOf(report).digest);
}

export function supportOutcome(report: SupportReport): SupportOutcome {
  return stateOf(report).outcome;
}

/** One side record with fresh copies of its pins, digest and site. */
export function supportSide(report: SupportReport, side: "before" | "after"): SupportSide {
  const s = stateOf(report);
  if (side !== "before" && side !== "after") throw new TypeError("a side is \"before\" or \"after\"");
  const r = side === "before" ? s.before : s.after;
  const o = r.observation;
  const observation: SideObservation = o.form === "answer" || o.form === "candidates"
    ? { form: o.form, digest: new Uint8Array(o.digest) }
    : o.form === "refusal"
      ? { form: "refusal", reason: o.reason, site: o.site.map(([section, ordinal]) => [section, ordinal] as const) }
      : { form: o.form };
  return {
    expectedPin: new Uint8Array(r.expectedPin), verdictLabel: r.verdictLabel, supportLabel: r.supportLabel, unit: r.unit,
    actualPin: r.actualPin === null ? null : new Uint8Array(r.actualPin), observation,
  };
}

function deltaOf(report: SupportReport): SupportDelta {
  const s = stateOf(report);
  if (s.delta === null) throw new TypeError("only a changes outcome has change relations");
  return s.delta;
}

/** Fresh copies of the exact question, verdict and witness types of a changes outcome. */
export function supportTypes(report: SupportReport): { readonly question: ValueType; readonly verdict: ValueType; readonly witness: ValueType } {
  return supportDeltaTypes(deltaOf(report));
}

/** One of the six checked relations of a changes outcome, immutable. */
export function supportChange(report: SupportReport, name: SupportChange): Value {
  const delta = deltaOf(report);
  const i = SUPPORT_CHANGES.indexOf(name);
  if (i < 0) throw new TypeError("not a change relation");
  return supportDeltaSet(delta, i);
}

// ---------------------------------------------------------------------------------------------
// The envelope

const DOMAIN = "rhizomatic.support";
const PROFILE = "preview.1";
const SECTIONS: readonly Section[] = ["parameters", "slots", "imports", "instructions", "outputs"];
const REASONS: readonly ResultReason[] = [
  "unsupported", "invalid-program", "invalid-binding", "identity-conflict", "incomplete", "ambiguous", "cycle",
];

/** The site table of 12 §1, as for results. Counts each step examined. */
function siteFits(reason: ResultReason, site: ResultSite, m: SupportWork): boolean {
  const n = site.length;
  if (n === 0) return reason === "unsupported" || reason === "invalid-program" || reason === "invalid-binding";
  for (let i = 0; i < n; i += 1) {
    SupportWork.siteStep(m);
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

function headSize(a: number | bigint): number {
  return a < 24 ? 1 : a < 0x100 ? 2 : a < 0x10000 ? 3 : a < 0x100000000 ? 5 : 9;
}
/** Octets of an already measured UTF-8 length as a text item. */
function textItem(n: number): number {
  return headSize(n) + n;
}
function ordinalSize(z: bigint): number {
  if (z < 1n << 64n) return headSize(z);
  let hex = z.toString(16);
  if (hex.length % 2 === 1) hex = `0${hex}`;
  return 1 + headSize(hex.length / 2) + hex.length / 2;
}
const utf8 = new TextEncoder();

/** Writes into storage of the exact size measured. */
class Out {
  at = 0;
  readonly bytes: Uint8Array;
  constructor(size: number) {
    this.bytes = new Uint8Array(size);
  }
  head(major: number, argument: number | bigint): void {
    const top = major << 5;
    if (argument < 24) {
      this.bytes[this.at++] = top | Number(argument);
      return;
    }
    const w = argument < 0x100 ? 1 : argument < 0x10000 ? 2 : argument < 0x100000000 ? 4 : 8;
    this.bytes[this.at++] = top | (24 + Math.log2(w));
    let a = BigInt(argument);
    for (let i = w - 1; i >= 0; i -= 1, a >>= 8n) this.bytes[this.at + i] = Number(a & 0xffn);
    this.at += w;
  }
  text(s: string, n: number): void {
    this.head(3, n);
    const { written } = utf8.encodeInto(s, this.bytes.subarray(this.at, this.at + n));
    if (written !== n) throw new Error("text encoding disagrees with its measured size");
    this.at += n;
  }
  bstr(b: Uint8Array): void {
    this.head(2, b.length);
    this.bytes.set(b, this.at);
    this.at += b.length;
  }
  integer(z: bigint): void {
    if (z < 1n << 64n) return this.head(0, z);
    this.bytes[this.at++] = 0xc2;
    let hex = z.toString(16);
    if (hex.length % 2 === 1) hex = `0${hex}`;
    this.head(2, hex.length / 2);
    this.at += Buffer.from(this.bytes.buffer, this.bytes.byteOffset + this.at, hex.length / 2).write(hex, "hex");
  }
}

// ---------------------------------------------------------------------------------------------
// Reading one side

/** The true extent of a Uint8Array or Buffer, read through the intrinsic accessors. */
function extent(x: unknown, what: string): { buffer: ArrayBufferLike; offset: number; length: number } {
  if (!isUint8Array(x)) throw new TypeError(`${what} must be a Uint8Array`);
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", x);
  if (!isSharedArrayBuffer(buffer) && Reflect.get(ArrayBuffer.prototype, "detached", buffer) === true) {
    throw new TypeError(`${what} is detached`);
  }
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", x);
  const length: number = Reflect.get(Uint8Array.prototype, "length", x);
  return { buffer, offset, length };
}

/** An owned copy of a 32-octet pin, taken when read. */
function pinOf(x: unknown, what: string, work: Work): Uint8Array {
  const e = extent(x, what);
  if (e.length !== 32) throw new TypeError(`${what} has exactly 32 octets`);
  const pin = new Uint8Array(new Uint8Array(e.buffer, e.offset, 32));
  Work.copy(work, 32);
  return pin;
}

/** Well-formed host Text: its UTF-8 length, bounded by its UTF-16 length before it is measured. */
function textOf(x: unknown, what: string, limit: number): number {
  if (typeof x !== "string") throw new TypeError(`${what} must be a string`);
  // UTF-8 never takes fewer octets than UTF-16 code units.
  if (x.length > limit) throw new ExecutionLimit(`a support report exceeds ${limit} octets`);
  if (!x.isWellFormed()) throw new TypeError(`${what} is not well-formed Unicode`);
  return Buffer.byteLength(x, "utf8");
}

/** An owned side, with the result it names kept only for the calculation. */
interface Side {
  readonly record: SupportSide;
  readonly result: PortableResult | null;
  /** UTF-8 lengths of the three Text fields, measured once. */
  readonly octets: readonly [number, number, number];
}

function sideOf(input: unknown, what: string, m: SupportWork, limits: SupportLimits): Side {
  if (typeof input !== "object" || input === null) throw new TypeError(`${what} must be an object`);
  const work = ValueWork.budget(SupportWork.valueMeter(m));
  const x = input as Record<string, unknown>;
  // Each property is read once, in this order; each pin's octets are taken when read.
  const expectedPin = pinOf(x.expectedPin, `${what}'s expected pin`, work);
  const verdictLabel: unknown = x.verdictLabel;
  const nv = textOf(verdictLabel, `${what}'s verdict label`, limits.octets);
  const supportLabel: unknown = x.supportLabel;
  const ns = textOf(supportLabel, `${what}'s support label`, limits.octets);
  const unit: unknown = x.unit;
  const nu = textOf(unit, `${what}'s unit`, limits.octets);
  const actual: unknown = x.actualPin;
  const actualPin = actual === null ? null : pinOf(actual, `${what}'s actual pin`, work);
  const o: unknown = x.observation;
  let observation: SideObservation;
  let result: PortableResult | null = null;
  if (typeof o === "string") {
    if (!(STATUSES as readonly string[]).includes(o)) throw new TypeError(`${what}'s observation is a PortableResult or a status`);
    observation = Object.freeze({ form: o as SideStatus });
  } else if (isPortableResult(o)) {
    const form = resultForm(o);
    if (form === "refusal") {
      const { reason, site } = resultRefusal(o);
      if (site.length > limits.steps) throw new ExecutionLimit(`a refusal site exceeds ${limits.steps} steps`);
      const frozen: ResultSite = Object.freeze(site.map((step) => Object.freeze(step)));
      if (!siteFits(reason, frozen, m)) throw new Error("a portable refusal has a site outside 12 §1");
      observation = Object.freeze({ form, reason, site: frozen });
    } else {
      observation = Object.freeze({ form, digest: resultDigest(o) });
      Work.copy(work, 32);
      result = o;
    }
  } else {
    throw new TypeError(`${what}'s observation is a PortableResult or a status`);
  }
  const record: SupportSide = Object.freeze({
    expectedPin, verdictLabel: verdictLabel as string, supportLabel: supportLabel as string, unit: unit as string, actualPin, observation,
  });
  return { record, result, octets: [nv, ns, nu] };
}

// ---------------------------------------------------------------------------------------------
// Computing a report

/** Field label of one result, searched by Text order in the outputs record and, at Candidates, the candidates. */
function lookup(result: PortableResult, label: string, m: SupportWork): Value | null {
  const vm = SupportWork.valueMeter(m);
  const records: readonly ("answer" | "candidates")[] = resultForm(result) === "candidates" ? ["answer", "candidates"] : ["answer"];
  for (const record of records) {
    let lo = 0;
    let hi = resultFields(result, record);
    while (lo < hi) {
      const mid = lo + ((hi - lo) >> 1);
      SupportWork.field(m);
      const f = resultField(result, record, mid);
      const c = labelOrder(label, f.label, vm);
      if (c === 0) return f.value;
      if (c < 0) hi = mid;
      else lo = mid + 1;
    }
  }
  return null;
}

/**
 * One report in the stated direction (12 §3): validate and own both sides, then status,
 * insufficient-observation, incompatible-comparison or changes, in that order, then the canonical
 * item, sized before its output is allocated and hashed once.
 */
export function compareSupportWith(before: unknown, after: unknown, meter: unknown, requested: SupportLimits): SupportReport {
  const m = meterOf(meter);
  const limits = requested === SUPPORT_LIMITS ? requested : loweredSupport(requested);
  SupportWork.comparison(m);
  const b = sideOf(before, "before", m, limits);
  const a = sideOf(after, "after", m, limits);
  const vm = SupportWork.valueMeter(m);
  let outcome: SupportOutcome;
  let delta: SupportDelta | null = null;
  if (b.result === null || a.result === null) {
    outcome = "status";
  } else {
    const fields = [
      lookup(b.result, b.record.verdictLabel, m), lookup(b.result, b.record.supportLabel, m),
      lookup(a.result, a.record.verdictLabel, m), lookup(a.result, a.record.supportLabel, m),
    ];
    if (b.record.actualPin === null || a.record.actualPin === null || fields.includes(null)) {
      outcome = "insufficient-observation";
    } else if (b.record.verdictLabel === b.record.supportLabel || a.record.verdictLabel === a.record.supportLabel ||
      !equal(b.record.actualPin, b.record.expectedPin) || !equal(a.record.actualPin, a.record.expectedPin) ||
      b.record.unit === "" || b.record.unit !== a.record.unit) {
      outcome = "incompatible-comparison";
    } else {
      const computed = computeSupportDelta(fields[0]!, fields[1]!, fields[2]!, fields[3]!, vm);
      if (computed === null) {
        outcome = "incompatible-comparison";
      } else {
        outcome = "changes";
        delta = computed.delta;
        SupportWork.rows(m, computed.rows);
        SupportWork.pairs(m, computed.pairComparisons);
        SupportWork.witnesses(m, computed.witnessComparisons);
        SupportWork.outputs(m, delta);
      }
    }
  }
  // Size the envelope and both sides, then the outcome, before any output is allocated.
  const sideSize = (s: Side): number => {
    const r = s.record;
    let n = 1 + 34 + textItem(s.octets[0]) + textItem(s.octets[1]) + textItem(s.octets[2]) + (r.actualPin === null ? 1 : 34);
    const o = r.observation;
    if (o.form === "answer" || o.form === "candidates") n += 1 + textItem(o.form.length) + 34;
    else if (o.form === "refusal") {
      n += 1 + textItem(7) + textItem(o.reason.length) + headSize(o.site.length);
      for (const [section, ordinal] of o.site) n += 1 + textItem(section.length) + ordinalSize(ordinal);
    } else n += 1 + textItem(o.form.length);
    return n;
  };
  let size = 1 + textItem(DOMAIN.length) + 1 + textItem(PROFILE.length);
  for (const s of [b, a]) {
    size += sideSize(s);
    if (size > limits.octets) throw new ExecutionLimit(`a support report exceeds ${limits.octets} octets`);
  }
  const prefixSize = size;
  if (outcome !== "changes") size += 1 + textItem(outcome.length);
  if (size > limits.octets) throw new ExecutionLimit(`a support report exceeds ${limits.octets} octets`);
  const out = new Out(outcome === "changes" ? prefixSize : size);
  out.head(4, 6);
  out.text(DOMAIN, DOMAIN.length);
  out.head(0, 2);
  out.text(PROFILE, PROFILE.length);
  for (const s of [b, a]) {
    const r = s.record;
    out.head(4, 6);
    out.bstr(r.expectedPin);
    out.text(r.verdictLabel, s.octets[0]);
    out.text(r.supportLabel, s.octets[1]);
    out.text(r.unit, s.octets[2]);
    if (r.actualPin === null) out.bytes[out.at++] = 0xf6;
    else out.bstr(r.actualPin);
    const o = r.observation;
    if (o.form === "answer" || o.form === "candidates") {
      out.head(4, 2);
      out.text(o.form, o.form.length);
      out.bstr(o.digest);
    } else if (o.form === "refusal") {
      out.head(4, 3);
      out.text("refusal", 7);
      out.text(o.reason, o.reason.length);
      out.head(4, o.site.length);
      for (const [section, ordinal] of o.site) {
        out.head(4, 2);
        out.text(section, section.length);
        out.integer(ordinal);
      }
    } else {
      out.head(4, 1);
      out.text(o.form, o.form.length);
    }
  }
  let bytes: Uint8Array;
  if (outcome === "changes") {
    if (out.at !== prefixSize) throw new Error("a support report's prefix disagrees with its size");
    bytes = writeSupportChanges(out.bytes, delta!, limits.octets, vm);
  } else {
    out.head(4, 1);
    out.text(outcome, outcome.length);
    if (out.at !== size) throw new Error("a support report's size disagrees with its encoding");
    bytes = out.bytes;
  }
  return seal(m, bytes, b.record, a.record, outcome, delta);
}

/** Seal a report over owned bytes, hashing them once. */
function seal(m: SupportWork, bytes: Uint8Array, before: SupportSide, after: SupportSide, outcome: SupportOutcome, delta: SupportDelta | null): SupportReport {
  Work.hash(ValueWork.budget(SupportWork.valueMeter(m)), bytes.length);
  SupportWork.output(m, bytes.length);
  return constructReport(Object.freeze({ bytes, digest: sha256(bytes), before, after, outcome, delta }));
}

// ---------------------------------------------------------------------------------------------
// Decoding

/**
 * Decodes one supplied item with an optional expected SHA-256 (12 §4). Host arguments first, then
 * the input's true extent against the octet ceiling before it and the digest are copied once. The
 * snapshot is framed, read, hashed and retained. In order: one restricted item with the support
 * domain (invalid-encoding), generation and profile (unsupported), the exact sides, the outcome
 * form against the side records and then any set payloads (invalid-comparison, with the step,
 * level and node ceilings applied only here), and the expected digest (address-mismatch). The item
 * is hashed once, only after its representation has passed.
 */
export function decodeSupportWith(bytes: unknown, expected: unknown, meter: unknown, requested: SupportLimits): DecodeSupport {
  const m = meterOf(meter);
  const limits = requested === SUPPORT_LIMITS ? requested : loweredSupport(requested);
  const input = extent(bytes, "the input");
  const want = expected === undefined ? null : extent(expected, "an expected digest");
  if (want !== null && want.length !== 32) throw new TypeError("an expected digest has exactly 32 octets");
  SupportWork.decoding(m);
  if (input.length > limits.octets) throw new ExecutionLimit(`a support report exceeds ${limits.octets} octets`);
  const vm = SupportWork.valueMeter(m);
  const work = ValueWork.budget(vm);
  const item = new Uint8Array(new Uint8Array(input.buffer, input.offset, input.length));
  Work.copy(work, item.length);
  SupportWork.input(m, item.length);
  const digestWanted = want === null ? null : new Uint8Array(new Uint8Array(want.buffer, want.offset, 32));
  if (digestWanted !== null) Work.copy(work, 32);
  const read = readReport(item, m, vm, limits);
  if (read.ok === false) return read;
  Work.hash(work, item.length);
  const digest = sha256(item);
  if (digestWanted !== null && !equal(digest, digestWanted)) return { ok: false, reason: "address-mismatch" };
  if (read.delta !== null) SupportWork.outputs(m, read.delta);
  return { ok: true, report: constructReport(Object.freeze({ bytes: item, digest, before: read.before, after: read.after, outcome: read.outcome, delta: read.delta })) };
}

type Read =
  | { readonly ok: true; readonly before: SupportSide; readonly after: SupportSide; readonly outcome: SupportOutcome; readonly delta: SupportDelta | null }
  | { readonly ok: false; readonly reason: Exclude<SupportDecodeRefusal, "address-mismatch"> };

const ENCODING: Read = Object.freeze({ ok: false, reason: "invalid-encoding" });
const UNSUPPORTED: Read = Object.freeze({ ok: false, reason: "unsupported" });
const INVALID: Read = Object.freeze({ ok: false, reason: "invalid-comparison" });

/** One side record, or null on any violation of 12 §3. Each pin and digest read is a 32-octet copy. */
function readSide(r: Reader, m: SupportWork, limits: SupportLimits, work: Work): SupportSide | null {
  const fixed = () => {
    const x = r.fixed();
    if (x !== null) Work.copy(work, 32);
    return x;
  };
  if (r.arrayHead() !== 6) return null;
  const expectedPin = fixed();
  if (expectedPin === null) return null;
  const verdictLabel = r.textOrNull();
  if (verdictLabel === null) return null;
  const supportLabel = r.textOrNull();
  if (supportLabel === null) return null;
  const unit = r.textOrNull();
  if (unit === null) return null;
  let actualPin: Uint8Array | null = null;
  if (!r.peekNull()) {
    actualPin = fixed();
    if (actualPin === null) return null;
  }
  const arity = r.arrayHead();
  if (arity === null || arity === 0) return null;
  const form = r.textOrNull();
  let observation: SideObservation;
  if (form === "answer" || form === "candidates") {
    if (arity !== 2) return null;
    const digest = fixed();
    if (digest === null) return null;
    observation = Object.freeze({ form, digest });
  } else if (form === "refusal") {
    if (arity !== 3) return null;
    const reason = r.textOrNull();
    if (reason === null || !(REASONS as readonly string[]).includes(reason)) return null;
    const steps = r.arrayHead();
    if (steps === null) return null;
    if (steps > limits.steps) throw new ExecutionLimit(`a refusal site exceeds ${limits.steps} steps`);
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
    if (!siteFits(reason as ResultReason, frozen, m)) return null;
    observation = Object.freeze({ form, reason: reason as ResultReason, site: frozen });
  } else if (form !== null && (STATUSES as readonly string[]).includes(form)) {
    if (arity !== 1) return null;
    observation = Object.freeze({ form: form as SideStatus });
  } else {
    return null;
  }
  return Object.freeze({ expectedPin, verdictLabel, supportLabel, unit, actualPin, observation });
}

const success = (s: SupportSide) => s.observation.form === "answer" || s.observation.form === "candidates";

function readReport(item: Uint8Array, m: SupportWork, vm: ValueWork, limits: SupportLimits): Read {
  if (item.length === 0 || !framed(item, ValueWork.budget(vm))) return ENCODING;
  const r = new Reader(item);
  const count = r.arrayHead();
  if (count === null || count === 0 || r.textOrNull() !== DOMAIN) return ENCODING;
  if (count < 3 || r.smallUint() !== 2 || r.textOrNull() !== PROFILE) return UNSUPPORTED;
  if (count !== 6) return INVALID;
  const before = readSide(r, m, limits, ValueWork.budget(vm));
  if (before === null) return INVALID;
  const after = readSide(r, m, limits, ValueWork.budget(vm));
  if (after === null) return INVALID;
  // The outcome form against the two side records, before any set payload.
  const at = r.position;
  const arity = r.arrayHead();
  if (arity === null || arity === 0) return INVALID;
  const tag = r.textOrNull();
  const successes = success(before) && success(after);
  const pins = before.actualPin !== null && after.actualPin !== null;
  let outcome: SupportOutcome;
  if (tag === "status" && arity === 1 && !successes) outcome = "status";
  else if (tag === "insufficient-observation" && arity === 1 && successes) outcome = "insufficient-observation";
  else if (tag === "incompatible-comparison" && arity === 1 && successes && pins) outcome = "incompatible-comparison";
  else if (tag === "changes" && arity === 10 && successes && pins) outcome = "changes";
  else return INVALID;
  let delta: SupportDelta | null = null;
  if (outcome === "changes") {
    const changes = readSupportChanges(item, at, vm);
    if (changes === null) return INVALID;
    if (changes.end !== item.length) throw new Error("a framed report was not fully consumed");
    delta = changes.delta;
  } else if (r.position !== item.length) {
    throw new Error("a framed report was not fully consumed");
  }
  return { ok: true, before, after, outcome, delta };
}
