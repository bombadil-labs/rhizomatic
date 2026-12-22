// Verifying a support report against intended results: spec/alg2/12-result-bytes.md §4.

import { VERIFY_LIMITS, verifySupportWith, type ExpectedSide, type Lookup, type Verification } from "./internal/verify.ts";
import type { SupportReport } from "./support.ts";

export { type ExpectedSide, type ExpectedSuccess, type Lookup, type Verification } from "./internal/verify.ts";

export function verifySupport(report: SupportReport, before: ExpectedSide, after: ExpectedSide, lookup: Lookup): Verification {
  return verifySupportWith(report, before, after, lookup, VERIFY_LIMITS);
}
