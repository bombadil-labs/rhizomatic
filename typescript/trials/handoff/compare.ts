// Compare two rules' disclosed results under chapter 12 (docs/alg2/4-23-fork-two.md), with the
// public compareSupport and verifySupport of ../../src, as in 4.4. The consumer computes a report
// from two sides of actual evidence, then checks it against T's own expectations: each side's
// expected pin, labels, unit, actual pin and success digest, fixed before any run, and a table of
// the actual result bytes held locally. A report is accepted only when verifySupport answers
// verified and its length and digest equal the report T expected. Nothing is learned from the
// report, and no cause is inferred from a set difference.
//
// Work: CompareWork counts reports computed, verifications and their result lookups, and keeps the
// public meters of both operations. Outside the counters: the local result table, one entry per
// distinct digest, and the report handles.

import { compareSupport, type SideStatus, SUPPORT_CHANGES, type SupportChange, supportBytes, supportChange, supportDigest, supportOutcome, type SupportReport,
  type SupportSideInput, SupportWork } from "../../src/support.ts";
import { type PortableResult, resultBytes, resultDigest } from "../../src/result.ts";
import { inspectValue, type ValueInput } from "../../src/value.ts";
import { type ExpectedSide, type Verification, verifySupport, VerifyWork } from "../../src/verify.ts";
import type { ExpectedRule, Pinned, TwoChoices } from "./choices.ts";
import { hexOf, sameBytes } from "./check.ts";

export class CompareWork {
  reports = 0;
  verifications = 0;
  /** Requests to the local result table, and the result views it returned. */
  lookups = 0;
  views = 0;
  readonly support = new SupportWork();
  readonly verify = new VerifyWork();
}

/** Actual result bytes held locally, by the SHA-256 of each result item. One entry per distinct item. */
export class Results {
  readonly #map = new Map<string, Uint8Array[]>();
  add(result: PortableResult): this {
    const key = hexOf(resultDigest(result));
    const bytes = resultBytes(result);
    const list = this.#map.get(key) ?? [];
    if (!list.some((b) => sameBytes(b, bytes))) list.push(bytes);
    this.#map.set(key, list);
    return this;
  }
  lookup(digest: Uint8Array, work: CompareWork): readonly Uint8Array[] {
    work.lookups += 1;
    const list = this.#map.get(hexOf(digest)) ?? [];
    work.views += list.length;
    return list;
  }
}

/** One side as computed from actual evidence: T's alignment and the result it actually has. */
export const sideOf = (t: TwoChoices, rule: ExpectedRule, actualPin: Uint8Array | null, observation: PortableResult | SideStatus): SupportSideInput => ({
  expectedPin: rule.pin, verdictLabel: t.expect.verdictLabel, supportLabel: t.expect.supportLabel, unit: t.expect.unit, actualPin, observation,
});

/** T's expectation of one side: its own pin as both expected and accompanying pin, and the Candidates digest T expects. */
export const expectedOf = (t: TwoChoices, rule: ExpectedRule, candidates: Pinned = rule.candidates): ExpectedSide => ({
  expectedPin: rule.pin, verdictLabel: t.expect.verdictLabel, supportLabel: t.expect.supportLabel, unit: t.expect.unit, actualPin: rule.pin,
  observation: { level: "candidates", digest: candidates.digest },
});

export interface Change {
  readonly name: SupportChange;
  readonly rows: readonly ValueInput[];
}

export interface Compared {
  readonly report: SupportReport;
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  readonly outcome: string;
  /** The six relations of a changes outcome, in 12 §3 order, empty ones included; [] otherwise. */
  readonly changes: readonly Change[];
  readonly verification: Verification;
  /** The report's length and digest equal the report T expected. */
  readonly expected: boolean;
  /** Verified and as expected. */
  readonly checked: boolean;
}

/** Computes the directed report, then checks it against T's expectations and the local results. */
export function compareRules(
  before: SupportSideInput, after: SupportSideInput, expectBefore: ExpectedSide, expectAfter: ExpectedSide, results: Results, expected: Pinned,
  work: CompareWork,
): Compared {
  work.reports += 1;
  const report = compareSupport(before, after, work.support);
  return checkReport(report, expectBefore, expectAfter, results, expected, work);
}

/** Checks a report, computed here or received, against T's expectations only. */
export function checkReport(report: SupportReport, expectBefore: ExpectedSide, expectAfter: ExpectedSide, results: Results, expected: Pinned, work: CompareWork): Compared {
  work.verifications += 1;
  const verification = verifySupport(report, expectBefore, expectAfter, (d) => results.lookup(d, work), work.verify);
  const bytes = supportBytes(report);
  const digest = supportDigest(report);
  const outcome = supportOutcome(report);
  const changes = outcome === "changes" ? SUPPORT_CHANGES.map((name) => ({ name, rows: inspectValue(supportChange(report, name)).value as readonly ValueInput[] })) : [];
  const same = bytes.length === expected.octets && sameBytes(digest, expected.digest);
  return { report, bytes, digest, outcome, changes, verification, expected: same, checked: verification === "verified" && same };
}
