// The sealed observation of one observed run (docs/alg2/4-1-observed-outputs.md, 10 §1, 12 §§1–2):
// the first two levels, Answer and Candidates, and a semantic refusal. ../observation.ts holds the
// public exports. The state and its mutable Map indexes never leave this module.
// Each seal checks the private program key at run time, so a caller cannot construct one, and an
// imitation of a result object is never accepted where an observation is expected.

import { ExecutionLimit, Unimplemented, Work } from "../restricted.ts";
import { compareValues, ValueWork, type Value } from "../value.ts";
import { requireProgramKey } from "./keys.ts";
import type { Site } from "./program.ts";

/** One exposed field: an exact root output label and its full checked value, type included. Borrowed, never copied. */
interface ObservedField {
  readonly label: string;
  readonly value: Value;
}

/** One record in root declaration order, with its labels indexed once at sealing. */
interface ObservedRecord {
  readonly fields: readonly ObservedField[];
  readonly index: ReadonlyMap<string, number>;
}

export type ObservationForm = "answer" | "candidates" | "refusal";
export type RefusalReason = "invalid-program" | "invalid-binding" | "identity-conflict" | "incomplete" | "ambiguous" | "cycle";

interface ObservationState {
  readonly form: ObservationForm;
  /** Successes only. */
  readonly answer: ObservedRecord | null;
  /** The Candidates form only; the empty record when no labels were designated. */
  readonly candidates: ObservedRecord | null;
  /** Refusals only: the exact reason and the full site, owned and frozen. */
  readonly reason: RefusalReason | null;
  readonly site: Site | null;
}

const sealedObservation = Symbol("observation");
let constructObservation: (state: ObservationState) => Observation;
let openObservation: (x: unknown) => ObservationState | null;

/**
 * One sealed observation (10 §1): an Answer, a Candidates observation or a semantic refusal. It
 * holds only the disclosed labels and values, never the local run, its pins, arguments or
 * decisions. Immutable.
 */
export class Observation {
  readonly #state: ObservationState;
  private constructor(token: typeof sealedObservation, state: ObservationState) {
    if (token !== sealedObservation) throw new TypeError("only an observed run produces an Observation");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructObservation = (state) => new Observation(sealedObservation, state);
    openObservation = (x) => (typeof x === "object" && x !== null && #state in x ? (x as Observation).#state : null);
  }
}

/** The state of a genuine observation; anything else throws TypeError. */
function observationState(x: unknown): ObservationState {
  const s = openObservation(x);
  if (s === null) throw new TypeError("expected an Observation from an observed run");
  return s;
}

/** Whether x is a genuine observation. Reads no caller-defined property. */
export function isObservation(x: unknown): x is Observation {
  return openObservation(x) !== null;
}

/** A record of the given fields, in the order given (root declaration order), labels indexed once. */
function observedRecord(fields: readonly ObservedField[]): ObservedRecord {
  const index = new Map<string, number>();
  fields.forEach((f, i) => index.set(f.label, i));
  return Object.freeze({ fields: Object.freeze(fields.map((f) => Object.freeze({ label: f.label, value: f.value }))), index });
}

/** Seal a success at Answer or Candidates. Program execution only. */
export function sealSuccess(key: unknown, answer: readonly ObservedField[], candidates: readonly ObservedField[] | null): Observation {
  requireProgramKey(key);
  return constructObservation(Object.freeze({
    form: candidates === null ? "answer" : "candidates", answer: observedRecord(answer),
    candidates: candidates === null ? null : observedRecord(candidates), reason: null, site: null,
  }));
}

/** Seal a semantic refusal with its exact reason and an owned copy of its full site. Program execution only. */
export function sealRefusal(key: unknown, reason: RefusalReason, site: Site): Observation {
  requireProgramKey(key);
  return constructObservation(Object.freeze({
    form: "refusal", answer: null, candidates: null, reason, site: copySite(site),
  }));
}

/** The form of an observation: "answer", "candidates" or "refusal". */
export function observationForm(observation: Observation): ObservationForm {
  return observationState(observation).form;
}

/** A refusal's exact reason and a fresh copy of its full site. A success throws TypeError. */
export function observationRefusal(observation: Observation): { readonly reason: RefusalReason; readonly site: Site } {
  const s = observationState(observation);
  if (s.form !== "refusal") throw new TypeError("a successful observation has no refusal");
  return { reason: s.reason!, site: s.site!.map(([section, ordinal]) => [section, ordinal] as const) };
}

function recordOf(observation: Observation, record: unknown) {
  const s = observationState(observation);
  if (s.form === "refusal") throw new TypeError("a refusal has no fields");
  if (record === "answer") return s.answer!;
  if (record === "candidates") {
    if (s.candidates === null) throw new TypeError("an Answer observation exposes no candidates");
    return s.candidates;
  }
  throw new TypeError("a record is \"answer\" or \"candidates\"");
}

/** The number of fields in one record of a success. */
export function observationFields(observation: Observation, record: "answer" | "candidates"): number {
  return recordOf(observation, record).fields.length;
}

/** Field i of one record in root declaration order: its label and its checked Value. Bad positions throw RangeError. */
export function observationField(observation: Observation, record: "answer" | "candidates", i: number): { readonly label: string; readonly value: Value } {
  const r = recordOf(observation, record);
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= r.fields.length) throw new RangeError("a field position is within the record");
  const f = r.fields[i]!;
  return { label: f.label, value: f.value };
}

/** The labels of one record, a fresh array in root declaration order. */
export function observationLabels(observation: Observation, record: "answer" | "candidates"): string[] {
  return recordOf(observation, record).fields.map((f) => f.label);
}

/** The projection of a success to Answer, or the refusal itself. The original is unchanged. */
export function projectObservation(x: Observation): Observation {
  const s = observationState(x);
  if (s.form !== "candidates") return x;
  return constructObservation(Object.freeze({ form: "answer", answer: s.answer, candidates: null, reason: null, site: null }));
}

function copySite(site: Site): Site {
  return Object.freeze(site.map(([section, ordinal]) => Object.freeze([section, ordinal] as const)));
}

// ---------------------------------------------------------------------------------------------
// Comparison

/** The local ceiling of field pairs compared by one comparison, both records together. */
export const MAX_FIELD_PAIRS = 64;

/**
 * Counts of comparing observations. Typed work (type checks, comparisons, components, octets and
 * width products) is on the ValueWork. The meter only accumulates: no limit or index lives here,
 * so one meter can serve successive and nested comparisons.
 */
export class ObservationWork {
  readonly #value: ValueWork;
  #comparisons = 0;
  #unavailable = 0;
  #labels = 0;
  #fieldPairs = 0;
  #siteSteps = 0;

  constructor(value: ValueWork = new ValueWork()) {
    if (!Work.isWork(ValueWork.budget(value))) throw new TypeError("an ObservationWork needs a ValueWork");
    this.#value = value;
  }

  static isObservationWork(x: unknown): x is ObservationWork {
    return typeof x === "object" && x !== null && #comparisons in x;
  }

  /** Typed work of the field comparisons. */
  get value() { return this.#value; }
  /** Comparisons with a genuine meter and a known level. */
  get comparisons() { return this.#comparisons; }
  /** Comparisons that found a side unavailable. */
  get unavailable() { return this.#unavailable; }
  /** Labels looked up while checking the label sets, one per left label of each included record. */
  get labels() { return this.#labels; }
  /** Matched field pairs compared, each once, even when several labels share one value. */
  get fieldPairs() { return this.#fieldPairs; }
  /** Site steps compared between two refusals. */
  get siteSteps() { return this.#siteSteps; }

  toJSON() {
    return {
      comparisons: this.#comparisons,
      unavailable: this.#unavailable,
      labels: this.#labels,
      fieldPairs: this.#fieldPairs,
      siteSteps: this.#siteSteps,
      value: this.#value.toJSON(),
    };
  }

  static valueMeter(m: ObservationWork) { return m.#value; }
  static comparison(m: ObservationWork): void { m.#comparisons++; }
  static unavailable(m: ObservationWork): void { m.#unavailable++; }
  static label(m: ObservationWork): void { m.#labels++; }
  static fieldPair(m: ObservationWork): void { m.#fieldPairs++; }
  static siteStep(m: ObservationWork): void { m.#siteSteps++; }
}

export type ObservationLevel = "answer" | "candidates";

/** A level of the first two; basis and replay stop locally; anything else throws TypeError. */
export function checkedLevel(level: unknown): ObservationLevel {
  if (level === "answer" || level === "candidates") return level;
  if (level === "basis" || level === "replay") throw new Unimplemented(`the ${level} level is not implemented`);
  throw new TypeError("a level is \"answer\" or \"candidates\"");
}

export type Comparison = "equal" | "different" | "unavailable";

/**
 * Compare two observations at an explicit level (10 §1, docs/alg2/4-1-observed-outputs.md "Separate
 * the observation from the local run" 4). Null or undefined is a missing observation. Availability
 * on both sides first; then refusals by exact reason and full site; then the label sets of every
 * included record; then answers before candidates, each in the left record's declaration order,
 * the type of each field before its value, stopping at the first difference.
 */
export function compareObservations(
  a: Observation | null | undefined,
  b: Observation | null | undefined,
  level: ObservationLevel,
  meter: ObservationWork = new ObservationWork(),
): Comparison {
  if (!ObservationWork.isObservationWork(meter)) throw new TypeError("the meter must be an ObservationWork");
  const want = checkedLevel(level);
  const left = a === null || a === undefined ? null : observationState(a);
  const right = b === null || b === undefined ? null : observationState(b);
  ObservationWork.comparison(meter);
  const available = (s: ObservationState | null) => s !== null && !(want === "candidates" && s.form === "answer");
  if (!available(left) || !available(right)) {
    ObservationWork.unavailable(meter);
    return "unavailable";
  }
  const x = left!;
  const y = right!;
  if (x.form === "refusal" || y.form === "refusal") {
    if (x.form !== y.form) return "different";
    if (x.reason !== y.reason) return "different";
    const p = x.site!;
    const q = y.site!;
    if (p.length !== q.length) return "different";
    for (let i = 0; i < p.length; i += 1) {
      ObservationWork.siteStep(meter);
      if (p[i]![0] !== q[i]![0] || p[i]![1] !== q[i]![1]) return "different";
    }
    return "equal";
  }
  const records: [ObservedRecord, ObservedRecord][] = [[x.answer!, y.answer!]];
  if (want === "candidates") records.push([x.candidates!, y.candidates!]);
  // Label sets of every included record first.
  for (const [l, r] of records) {
    if (l.fields.length !== r.fields.length) return "different";
    for (const f of l.fields) {
      ObservationWork.label(meter);
      if (!r.index.has(f.label)) return "different";
    }
  }
  let pairs = 0;
  for (const [l] of records) pairs += l.fields.length;
  if (pairs > MAX_FIELD_PAIRS) throw new ExecutionLimit(`a comparison exceeds ${MAX_FIELD_PAIRS} field pairs`);
  const vm = ObservationWork.valueMeter(meter);
  for (const [l, r] of records) {
    for (const f of l.fields) {
      const g = r.fields[r.index.get(f.label)!]!;
      ObservationWork.fieldPair(meter);
      // compareValues checks the exact type before any element.
      const c = compareValues(f.value, g.value, vm);
      if (!c.ok || c.order !== "equal") return "different";
    }
  }
  return "equal";
}
