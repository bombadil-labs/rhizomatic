// Verifying a support report against the recipient's intended results (spec/alg2/12-result-bytes.md
// §4, "To verify a comparison") under the local policy of docs/alg2/4-4-verify-support.md.
// ../verify.ts holds the public exports. The limits a test lowers and the symbolic resolution
// entry for the collision test stay here.
//
// The verifier reuses the 4.2 reader (./result.ts) and the 4.3 calculator (./support.ts). It owns
// two expectations, compares them with the report's side records, asks the caller's lookup for the
// success digests, resolves each digest to one exact item, decodes, recomputes and compares bytes.
// It returns one private answer. Nothing it returns or retains is a result, a report or a flag.

import { sha256 } from "../assertion.ts";
import { ExecutionLimit, Work } from "../restricted.ts";
import { ValueWork } from "../value.ts";
import {
  decodeResultWith, extent, isPortableResult, loweredResult, RESULT_LIMITS, resultForm, resultRefusal, ResultWork,
  type PortableResult, type ResultLimits, type ResultSite,
} from "./result.ts";
import {
  compareSupportWith, isSupportReport, loweredSupport, sameReportBytes, sideEquals, SUPPORT_LIMITS, SupportWork,
  type SideObservation, type SideStatus, type SupportLimits, type SupportReport, type SupportSide,
} from "./support.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/** The private ceilings of one check, inclusive, with the 4.2 and 4.3 ceilings it applies. */
export interface VerifyLimits {
  /** UTF-8 octets of the six host Texts of both expectations together. */
  readonly texts: number;
  /** Candidate views across both replies. */
  readonly views: number;
  /** Octets of one candidate view. */
  readonly view: number;
  /** Octets of all candidate views across both replies. */
  readonly supplied: number;
  /** Each distinct item's fresh 4.2 reader. */
  readonly result: ResultLimits;
  /** The recomputation, and the steps of an expected refusal. */
  readonly support: SupportLimits;
}

export const VERIFY_LIMITS: VerifyLimits = Object.freeze({
  texts: 16_777_216, views: 64, view: 16_777_216, supplied: 33_554_432, result: RESULT_LIMITS, support: SUPPORT_LIMITS,
});

/** Each supplied limit is no greater than the default; result and support default when omitted. For tests. */
export function loweredVerify(limits: unknown): VerifyLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const x = limits as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of ["texts", "views", "view", "supplied"] as const) {
    const n = x[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > VERIFY_LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    out[k] = n;
  }
  out.result = x.result === undefined ? RESULT_LIMITS : loweredResult(x.result);
  out.support = x.support === undefined ? SUPPORT_LIMITS : loweredSupport(x.support);
  return Object.freeze(out as unknown as VerifyLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

type Counts = { [k: string]: number | number[] | Counts };

/** Adds every numeric leaf of `from` into `into`, creating missing branches. */
function addCounts(into: Counts, from: Counts): void {
  for (const [k, v] of Object.entries(from)) {
    if (typeof v === "number") into[k] = ((into[k] as number | undefined) ?? 0) + v;
    else if (Array.isArray(v)) {
      const t = (into[k] as number[] | undefined) ?? v.map(() => 0);
      v.forEach((n, i) => { t[i] = (t[i] ?? 0) + n; });
      into[k] = t;
    } else {
      const t = (into[k] as Counts | undefined) ?? {};
      addCounts(t, v);
      into[k] = t;
    }
  }
}
const copyCounts = (c: Counts): Counts => JSON.parse(JSON.stringify(c)) as Counts;

/**
 * Counts of verifying support reports. It only accumulates: each check gives every distinct item a
 * fresh 4.2 reader and the recomputation a fresh 4.3 meter, and adds their counts here afterwards,
 * even when they stop. No allowance is shared between items, checks or nested calls.
 */
export class VerifyWork {
  #checks = 0;
  #textOctets = 0;
  #copied = 0;
  #fields = 0;
  #siteSteps = 0;
  #lookups = 0;
  #views = 0;
  #supplied = 0;
  #hashes = 0;
  #hashed = 0;
  #equalities = 0;
  #equalOctets = 0;
  #decodes = 0;
  #recomputations = 0;
  #compared = 0;
  readonly #results: Counts = {};
  readonly #support: Counts = {};

  static isVerifyWork(x: unknown): x is VerifyWork {
    return typeof x === "object" && x !== null && #equalities in x;
  }

  /** Checks begun, whatever the answer. */
  get checks() { return this.#checks; }
  /** UTF-8 octets of host Texts measured, each appearance. */
  get textOctets() { return this.#textOctets; }
  /** Octets copied: expected pins and digests, request digests and candidate snapshots. */
  get copiedOctets() { return this.#copied; }
  /** Side fields compared with the report, up to the first difference. */
  get sideFields() { return this.#fields; }
  /** Refusal steps compared with the report. */
  get siteSteps() { return this.#siteSteps; }
  /** Calls of the lookup. */
  get lookups() { return this.#lookups; }
  /** Candidate views snapshot. */
  get views() { return this.#views; }
  /** Octets of the candidate snapshots. */
  get suppliedOctets() { return this.#supplied; }
  /** SHA-256 calls over candidate snapshots, and their octets. */
  get hashes() { return this.#hashes; }
  get hashedOctets() { return this.#hashed; }
  /** Comparisons of a matching snapshot with its address's representative, and the octets compared. */
  get equalities() { return this.#equalities; }
  get equalOctets() { return this.#equalOctets; }
  /** Distinct items given to a fresh 4.2 reader. */
  get decodes() { return this.#decodes; }
  /** 4.3 calculations begun. */
  get recomputations() { return this.#recomputations; }
  /** Octets of the recomputed and supplied reports compared. */
  get comparedOctets() { return this.#compared; }
  /** The summed ResultWork counts of every reader, including their own copies and hashes. */
  get results(): Counts { return copyCounts(this.#results); }
  /** The summed SupportWork counts of every recomputation, including their own copies and hashes. */
  get support(): Counts { return copyCounts(this.#support); }

  toJSON() {
    return {
      checks: this.#checks, textOctets: this.#textOctets, copiedOctets: this.#copied, sideFields: this.#fields, siteSteps: this.#siteSteps,
      lookups: this.#lookups, views: this.#views, suppliedOctets: this.#supplied, hashes: this.#hashes, hashedOctets: this.#hashed,
      equalities: this.#equalities, equalOctets: this.#equalOctets, decodes: this.#decodes, recomputations: this.#recomputations,
      comparedOctets: this.#compared, results: copyCounts(this.#results), support: copyCounts(this.#support),
    };
  }

  static check(m: VerifyWork): void { m.#checks++; }
  static text(m: VerifyWork, n: number): void { m.#textOctets += n; }
  static copy(m: VerifyWork, n: number): void { m.#copied += n; }
  static field(m: VerifyWork): void { m.#fields++; }
  static siteStep(m: VerifyWork): void { m.#siteSteps++; }
  static lookup(m: VerifyWork): void { m.#lookups++; }
  static view(m: VerifyWork, n: number): void { m.#views++; m.#supplied += n; }
  static hash(m: VerifyWork, n: number): void { m.#hashes++; m.#hashed += n; }
  static equality(m: VerifyWork, n: number): void { m.#equalities++; m.#equalOctets += n; }
  static decode(m: VerifyWork): void { m.#decodes++; }
  static recomputation(m: VerifyWork): void { m.#recomputations++; }
  static compared(m: VerifyWork, n: number): void { m.#compared += n; }
  static addResults(m: VerifyWork, r: ResultWork): void { addCounts(m.#results, r.toJSON() as unknown as Counts); }
  static addSupport(m: VerifyWork, s: SupportWork): void { addCounts(m.#support, s.toJSON() as unknown as Counts); }
}

function meterOf(meter: unknown): VerifyWork {
  if (!VerifyWork.isVerifyWork(meter)) throw new TypeError("the meter must be a VerifyWork");
  return meter;
}

// ---------------------------------------------------------------------------------------------
// Expectations

export type Verification = "verified" | "failed" | "unverified" | "identity-conflict";

/** An expected success: the level named and the exact 32-octet result digest. */
export interface ExpectedSuccess {
  readonly level: "answer" | "candidates";
  readonly digest: Uint8Array;
}

/** What the recipient independently establishes for one side. Each property is read once. */
export interface ExpectedSide {
  readonly expectedPin: Uint8Array;
  readonly verdictLabel: string;
  readonly supportLabel: string;
  readonly unit: string;
  /** The accompanying root pin, or an explicit null. */
  readonly actualPin: Uint8Array | null;
  /** A success by level and digest, a sealed 4.2 refusal, or the absence of a semantic outcome. */
  readonly observation: ExpectedSuccess | PortableResult | SideStatus;
}

/** The synchronous lookup: candidate byte views for one requested digest, a dense array, possibly empty. */
export type Lookup = (digest: Uint8Array) => readonly Uint8Array[];

const STATUSES: readonly string[] = ["missing", "withheld", "interrupted"];

/** An owned side: the record to compare and recompute, and its refusal handle if any. */
interface Owned {
  readonly record: SupportSide;
  readonly refusal: PortableResult | null;
}

/** One check's own allowances, fresh per call. */
class Budget {
  texts: number;
  views: number;
  supplied: number;
  constructor(limits: VerifyLimits) {
    this.texts = limits.texts;
    this.views = limits.views;
    this.supplied = limits.supplied;
  }
}

function pinOf(x: unknown, what: string, m: VerifyWork): Uint8Array {
  const e = extent(x, what);
  if (e.length !== 32) throw new TypeError(`${what} has exactly 32 octets`);
  const pin = new Uint8Array(new Uint8Array(e.buffer, e.offset, 32));
  VerifyWork.copy(m, 32);
  return pin;
}

/** Well-formed host Text within the remaining Text allowance: UTF-16 length first, then UTF-8. */
function textOf(x: unknown, what: string, budget: Budget, m: VerifyWork): string {
  if (typeof x !== "string") throw new TypeError(`${what} must be a string`);
  // UTF-8 never takes fewer octets than UTF-16 code units.
  if (x.length > budget.texts) throw new ExecutionLimit("the expected Texts exceed their octet allowance");
  if (!x.isWellFormed()) throw new TypeError(`${what} is not well-formed Unicode`);
  const n = Buffer.byteLength(x, "utf8");
  VerifyWork.text(m, n);
  if (n > budget.texts) throw new ExecutionLimit("the expected Texts exceed their octet allowance");
  budget.texts -= n;
  return x;
}

function expectationOf(input: unknown, what: string, budget: Budget, m: VerifyWork, limits: VerifyLimits): Owned {
  if (typeof input !== "object" || input === null) throw new TypeError(`${what} must be an object`);
  const x = input as Record<string, unknown>;
  // Each property is read once, in the order of 12 §3; each pin's octets are taken when read.
  const expectedPin = pinOf(x.expectedPin, `${what}'s expected pin`, m);
  const verdictLabel = textOf(x.verdictLabel, `${what}'s verdict label`, budget, m);
  const supportLabel = textOf(x.supportLabel, `${what}'s support label`, budget, m);
  const unit = textOf(x.unit, `${what}'s unit`, budget, m);
  const actual: unknown = x.actualPin;
  if (actual === undefined) throw new TypeError(`${what}'s actual pin is a pin or an explicit null`);
  const actualPin = actual === null ? null : pinOf(actual, `${what}'s actual pin`, m);
  const o: unknown = x.observation;
  let observation: SideObservation;
  let refusal: PortableResult | null = null;
  if (typeof o === "string") {
    if (!STATUSES.includes(o)) throw new TypeError(`${what}'s observation is a success, a refusal or a status`);
    observation = Object.freeze({ form: o as SideStatus });
  } else if (isPortableResult(o)) {
    if (resultForm(o) !== "refusal") throw new TypeError(`${what}'s expected success is a level and a digest, not a result`);
    const { reason, site } = resultRefusal(o);
    if (site.length > limits.support.steps) throw new ExecutionLimit(`a refusal site exceeds ${limits.support.steps} steps`);
    const frozen: ResultSite = Object.freeze(site.map((step) => Object.freeze(step)));
    observation = Object.freeze({ form: "refusal", reason, site: frozen });
    refusal = o;
  } else if (typeof o === "object" && o !== null) {
    const s = o as Record<string, unknown>;
    const level: unknown = s.level;
    if (level !== "answer" && level !== "candidates") throw new TypeError(`${what}'s expected success names "answer" or "candidates"`);
    const digest = pinOf(s.digest, `${what}'s expected digest`, m);
    observation = Object.freeze({ form: level, digest });
  } else {
    throw new TypeError(`${what}'s observation is a success, a refusal or a status`);
  }
  return { record: Object.freeze({ expectedPin, verdictLabel, supportLabel, unit, actualPin, observation }), refusal };
}

// ---------------------------------------------------------------------------------------------
// Resolution: the same code decides between conflict, absence and decoding for real and symbolic
// addresses.

/** One requested address: its key, the first matching snapshot and whether an unequal match came. */
interface Slot {
  readonly key: string;
  item: Uint8Array | null;
  conflict: boolean;
}

/**
 * Asks once per slot in order and snapshots each view of each reply at once: the reply must be an
 * Array; its length is read once and checked against the remaining views; each own entry is read
 * once in order, its true extent checked against the per-view and remaining supplied octets, then
 * copied. Each snapshot is addressed (for SHA-256, hashed), matched against every requested key
 * regardless of which reply carried it, and either becomes its address's representative, is
 * compared with it, or is dropped as unrelated. Equal copies collapse; an unequal one marks a
 * conflict, after which further matches there are not compared.
 */
function gather(
  slots: readonly Slot[],
  ask: (i: number) => unknown,
  address: (snapshot: Uint8Array) => string | null,
  budget: Budget,
  limits: VerifyLimits,
  m: VerifyWork,
): void {
  for (let i = 0; i < slots.length; i += 1) {
    VerifyWork.lookup(m);
    const reply = ask(i);
    if (!Array.isArray(reply)) throw new TypeError("a lookup returns an array of byte views");
    const n: unknown = reply.length;
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) throw new TypeError("a lookup's reply has a valid length");
    if (n > budget.views) throw new ExecutionLimit(`the replies exceed ${limits.views} candidate views`);
    budget.views -= n;
    for (let j = 0; j < n; j += 1) {
      const d = Reflect.getOwnPropertyDescriptor(reply, j);
      if (d === undefined) throw new TypeError("a lookup's reply is dense, with own entries");
      const v: unknown = "value" in d ? d.value : d.get === undefined ? undefined : Reflect.apply(d.get, reply, []);
      const e = extent(v, "a candidate");
      if (e.length > limits.view) throw new ExecutionLimit(`a candidate exceeds ${limits.view} octets`);
      if (e.length > budget.supplied) throw new ExecutionLimit(`the replies exceed ${limits.supplied} octets`);
      budget.supplied -= e.length;
      const snapshot = new Uint8Array(new Uint8Array(e.buffer, e.offset, e.length));
      VerifyWork.view(m, e.length);
      VerifyWork.copy(m, e.length);
      const key = address(snapshot);
      if (key === null) continue;
      for (const slot of slots) {
        if (slot.key !== key) continue;
        if (slot.item === null) slot.item = snapshot;
        else if (!slot.conflict && !sameBytes(slot.item, snapshot, m)) slot.conflict = true;
        break;
      }
    }
  }
}

/** Lengths, then octets up to the first difference, counted on the meter. */
function sameBytes(a: Uint8Array, b: Uint8Array, m: VerifyWork): boolean {
  if (a.length !== b.length) {
    VerifyWork.equality(m, 0);
    return false;
  }
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  VerifyWork.equality(m, i === a.length ? i : i + 1);
  return i === a.length;
}

/** A conflict anywhere first, then any absence, else every slot has one exact item. */
function decide(slots: readonly Slot[]): "identity-conflict" | "unverified" | "decode" {
  if (slots.some((s) => s.conflict)) return "identity-conflict";
  if (slots.some((s) => s.item === null)) return "unverified";
  return "decode";
}

const hexOf = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");

/**
 * The collision test's entry: the same gathering and decision with symbolic addresses. `bound` maps
 * the hex of exact byte strings to labels; any other snapshot is unrelated. It asks `lookup` with
 * each requested label and returns only the decision; it never decodes, recomputes or verifies.
 */
export function resolveSymbolically(
  labels: readonly string[], bound: ReadonlyMap<string, string>, lookup: (label: string) => unknown, meter: unknown, requested: unknown = VERIFY_LIMITS,
): "identity-conflict" | "unverified" | "decode" {
  const m = meterOf(meter);
  const limits = requested === VERIFY_LIMITS ? VERIFY_LIMITS : loweredVerify(requested);
  if (labels.length > 2 || new Set(labels).size !== labels.length) throw new TypeError("at most two distinct labels");
  const slots: Slot[] = labels.map((key) => ({ key, item: null, conflict: false }));
  gather(slots, (i) => lookup(slots[i]!.key), (s) => bound.get(hexOf(s)) ?? null, new Budget(limits), limits, m);
  return decide(slots);
}

// ---------------------------------------------------------------------------------------------
// The check

/**
 * One check (docs/alg2/4-4-verify-support.md): validate the meter, the report and the lookup, own
 * both expectations, then in order compare every side field (failed), request each distinct
 * success digest once, resolve (identity-conflict, then unverified), decode and check each use's
 * level (failed), recompute once and compare the canonical bytes (verified or failed).
 */
export function verifySupportWith(report: unknown, before: unknown, after: unknown, lookup: unknown, meter: unknown, requested: unknown): Verification {
  const m = meterOf(meter);
  const limits = requested === VERIFY_LIMITS ? VERIFY_LIMITS : loweredVerify(requested);
  if (!isSupportReport(report)) throw new TypeError("expected a SupportReport");
  if (typeof lookup !== "function") throw new TypeError("the lookup must be a function");
  VerifyWork.check(m);
  const budget = new Budget(limits);
  const b = expectationOf(before, "before", budget, m, limits);
  const a = expectationOf(after, "after", budget, m, limits);

  // 1. Every side field, before to before and after to after, up to the first difference.
  const field = () => VerifyWork.field(m);
  const step = () => VerifyWork.siteStep(m);
  if (!sideEquals(report, "before", b.record, field, step) || !sideEquals(report, "after", a.record, field, step)) return "failed";

  // 2–4. The distinct success digests in first-use order, resolved by their actual SHA-256.
  type Use = { readonly level: "answer" | "candidates"; readonly slot: number; readonly digest: Uint8Array };
  const slots: Slot[] = [];
  const digests: Uint8Array[] = [];
  const uses: (Use | null)[] = [b, a].map((side) => {
    const o = side.record.observation;
    if (o.form !== "answer" && o.form !== "candidates") return null;
    const key = hexOf(o.digest);
    let slot = slots.findIndex((s) => s.key === key);
    if (slot < 0) {
      slot = slots.length;
      slots.push({ key, item: null, conflict: false });
      digests.push(o.digest);
    }
    return { level: o.form, slot, digest: o.digest };
  });
  gather(slots, (i) => {
    const copy = new Uint8Array(digests[i]!);
    VerifyWork.copy(m, 32);
    return Reflect.apply(lookup, undefined, [copy]);
  }, (s) => {
    VerifyWork.hash(m, s.length);
    return hexOf(sha256(s));
  }, budget, limits, m);
  const decision = decide(slots);
  if (decision !== "decode") return decision;

  // 5. Each use in order: decode a new digest with a fresh reader, then require the level named.
  const decoded: (PortableResult | null)[] = slots.map(() => null);
  const results: (PortableResult | null)[] = [];
  for (const use of uses) {
    if (use === null) {
      results.push(null);
      continue;
    }
    let r = decoded[use.slot];
    if (r === null || r === undefined) {
      VerifyWork.decode(m);
      const rw = new ResultWork();
      let d;
      try {
        d = decodeResultWith(slots[use.slot]!.item!, use.digest, rw, limits.result);
      } finally {
        VerifyWork.addResults(m, rw);
      }
      if (!d.ok) return "failed";
      r = d.result;
      decoded[use.slot] = r;
    }
    if (resultForm(r) !== use.level) return "failed";
    results.push(r);
  }

  // 6. Recompute once from the expectations and the resolved results; compare the whole items.
  const input = (side: Owned, result: PortableResult | null) => {
    const r = side.record;
    const o = r.observation;
    return Object.freeze({
      expectedPin: r.expectedPin, verdictLabel: r.verdictLabel, supportLabel: r.supportLabel, unit: r.unit, actualPin: r.actualPin,
      observation: result ?? side.refusal ?? (o.form as SideStatus),
    });
  };
  VerifyWork.recomputation(m);
  const sw = new SupportWork(new ValueWork(new Work()));
  let recomputed: SupportReport;
  try {
    recomputed = compareSupportWith(input(b, results[0] ?? null), input(a, results[1] ?? null), sw, limits.support);
  } finally {
    VerifyWork.addSupport(m, sw);
  }
  return sameReportBytes(report, recomputed, (n) => VerifyWork.compared(m, n)) ? "verified" : "failed";
}
