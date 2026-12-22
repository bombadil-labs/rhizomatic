// Verifying a support report against intended results: spec/alg2/12-result-bytes.md §4.

import { sha256 } from "../assertion.ts";
import { ExecutionLimit } from "../restricted.ts";
import {
  decodeResultWith, isPortableResult, loweredResult, RESULT_LIMITS, resultForm, resultRefusal, type PortableResult, type ResultLimits,
  type ResultSite,
} from "./result.ts";
import {
  compareSupportWith, isSupportReport, loweredSupport, sameReportBytes, sideEquals, SUPPORT_LIMITS,
  type SideObservation, type SideStatus, type SupportLimits, type SupportReport, type SupportSide,
} from "./support.ts";
import { hexOf, sameOctets, suppliedView } from "./octets.ts";
import { lowerLimits } from "./host.ts";

export interface VerifyLimits {
  readonly texts: number;
  readonly views: number;
  readonly view: number;
  readonly supplied: number;
  readonly result: ResultLimits;
  readonly support: SupportLimits;
}

export const VERIFY_LIMITS: VerifyLimits = Object.freeze({
  texts: 16_777_216, views: 64, view: 16_777_216, supplied: 33_554_432, result: RESULT_LIMITS, support: SUPPORT_LIMITS,
});

/** Each supplied limit is no greater than the default; result and support default when omitted. For tests. */
export function loweredVerify(limits: unknown): VerifyLimits {
  const { result: _r, support: _s, ...own } = VERIFY_LIMITS;
  const counts = lowerLimits(own, limits);
  const x = limits as Record<string, unknown>;
  const result = x.result === undefined ? RESULT_LIMITS : loweredResult(x.result);
  const support = x.support === undefined ? SUPPORT_LIMITS : loweredSupport(x.support);
  return Object.freeze({ ...counts, result, support });
}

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

function pinOf(x: unknown, what: string): Uint8Array {
  const e = suppliedView(x, what);
  if (e.length !== 32) throw new TypeError(`${what} has exactly 32 octets`);
  return new Uint8Array(e);
}

/** Well-formed host Text within the remaining Text allowance: UTF-16 length first, then UTF-8. */
function textOf(x: unknown, what: string, budget: Budget): string {
  if (typeof x !== "string") throw new TypeError(`${what} must be a string`);
  // UTF-8 never takes fewer octets than UTF-16 code units.
  if (x.length > budget.texts) throw new ExecutionLimit("the expected Texts exceed their octet allowance");
  if (!x.isWellFormed()) throw new TypeError(`${what} is not well-formed Unicode`);
  const n = Buffer.byteLength(x, "utf8");
  if (n > budget.texts) throw new ExecutionLimit("the expected Texts exceed their octet allowance");
  budget.texts -= n;
  return x;
}

function expectationOf(input: unknown, what: string, budget: Budget, limits: VerifyLimits): Owned {
  if (typeof input !== "object" || input === null) throw new TypeError(`${what} must be an object`);
  const x = input as Record<string, unknown>;
  // Each property is read once, in the order of 12 §3; each pin's octets are taken when read.
  const expectedPin = pinOf(x.expectedPin, `${what}'s expected pin`);
  const verdictLabel = textOf(x.verdictLabel, `${what}'s verdict label`, budget);
  const supportLabel = textOf(x.supportLabel, `${what}'s support label`, budget);
  const unit = textOf(x.unit, `${what}'s unit`, budget);
  const actual: unknown = x.actualPin;
  if (actual === undefined) throw new TypeError(`${what}'s actual pin is a pin or an explicit null`);
  const actualPin = actual === null ? null : pinOf(actual, `${what}'s actual pin`);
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
    const digest = pinOf(s.digest, `${what}'s expected digest`);
    observation = Object.freeze({ form: level, digest });
  } else {
    throw new TypeError(`${what}'s observation is a success, a refusal or a status`);
  }
  return { record: Object.freeze({ expectedPin, verdictLabel, supportLabel, unit, actualPin, observation }), refusal };
}

interface Slot {
  readonly key: string;
  item: Uint8Array | null;
  conflict: boolean;
}

function gather(
  slots: readonly Slot[],
  ask: (i: number) => unknown,
  address: (snapshot: Uint8Array) => string | null,
  budget: Budget,
  limits: VerifyLimits,
): void {
  for (let i = 0; i < slots.length; i += 1) {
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
      const e = suppliedView(v, "a candidate");
      if (e.length > limits.view) throw new ExecutionLimit(`a candidate exceeds ${limits.view} octets`);
      if (e.length > budget.supplied) throw new ExecutionLimit(`the replies exceed ${limits.supplied} octets`);
      budget.supplied -= e.length;
      const snapshot = new Uint8Array(e);
      const key = address(snapshot);
      if (key === null) continue;
      for (const slot of slots) {
        if (slot.key !== key) continue;
        if (slot.item === null) slot.item = snapshot;
        else if (!slot.conflict && !sameOctets(slot.item, snapshot)) slot.conflict = true;
        break;
      }
    }
  }
}

/** A conflict anywhere first, then any absence, else every slot has one exact item. */
function decide(slots: readonly Slot[]): "identity-conflict" | "unverified" | "decode" {
  if (slots.some((s) => s.conflict)) return "identity-conflict";
  if (slots.some((s) => s.item === null)) return "unverified";
  return "decode";
}

export function resolveSymbolically(
  labels: readonly string[], bound: ReadonlyMap<string, string>, lookup: (label: string) => unknown, requested: unknown = VERIFY_LIMITS,
): "identity-conflict" | "unverified" | "decode" {
  const limits = requested === VERIFY_LIMITS ? VERIFY_LIMITS : loweredVerify(requested);
  if (labels.length > 2 || new Set(labels).size !== labels.length) throw new TypeError("at most two distinct labels");
  const slots: Slot[] = labels.map((key) => ({ key, item: null, conflict: false }));
  gather(slots, (i) => lookup(slots[i]!.key), (s) => bound.get(hexOf(s)) ?? null, new Budget(limits), limits);
  return decide(slots);
}

export function verifySupportWith(report: unknown, before: unknown, after: unknown, lookup: unknown, requested: unknown): Verification {
  const limits = requested === VERIFY_LIMITS ? VERIFY_LIMITS : loweredVerify(requested);
  if (!isSupportReport(report)) throw new TypeError("expected a SupportReport");
  if (typeof lookup !== "function") throw new TypeError("the lookup must be a function");
  const budget = new Budget(limits);
  const b = expectationOf(before, "before", budget, limits);
  const a = expectationOf(after, "after", budget, limits);

  // 1. Every side field, before to before and after to after, up to the first difference.
  if (!sideEquals(report, "before", b.record) || !sideEquals(report, "after", a.record)) return "failed";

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
    return Reflect.apply(lookup, undefined, [copy]);
  }, (s) => hexOf(sha256(s)), budget, limits);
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
      const d = decodeResultWith(slots[use.slot]!.item!, use.digest, limits.result);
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
  const recomputed = compareSupportWith(input(b, results[0] ?? null), input(a, results[1] ?? null), limits.support);
  return sameReportBytes(report, recomputed) ? "verified" : "failed";
}
