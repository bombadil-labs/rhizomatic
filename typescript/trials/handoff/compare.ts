// Support comparison of two rules' disclosed results under spec/alg2/12-result-bytes.md.

import { extractChanges, Results, sameBytes, type Change } from "../../src/cli/offline.ts";
import {
  compareSupport, type ExpectedSide, type PortableResult, type SideStatus, supportBytes, supportDigest, supportOutcome,
  type SupportReport, type SupportSideInput, type Verification, verifySupport,
} from "../../src/result.ts";
import type { ExpectedRule, Pinned, TwoChoices } from "./choices.ts";

export { Results, type Change };

export class CompareWork {
  reports = 0;
  verifications = 0;
  /** Requests to the local result table, and the result views it returned. */
  lookups = 0;
  views = 0;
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
  const report = compareSupport(before, after);
  return checkReport(report, expectBefore, expectAfter, results, expected, work);
}

/** Checks a report, computed here or received, against T's expectations only. */
export function checkReport(report: SupportReport, expectBefore: ExpectedSide, expectAfter: ExpectedSide, results: Results, expected: Pinned, work: CompareWork): Compared {
  work.verifications += 1;
  const verification = verifySupport(report, expectBefore, expectAfter, (d) => results.lookup(d, work));
  const bytes = supportBytes(report);
  const digest = supportDigest(report);
  const outcome = supportOutcome(report);
  const changes = extractChanges(report);
  const same = bytes.length === expected.octets && sameBytes(digest, expected.digest);
  return { report, bytes, digest, outcome, changes, verification, expected: same, checked: verification === "verified" && same };
}
