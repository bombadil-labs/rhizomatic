// Verifying a support report against intended results: spec/alg2/12-result-bytes.md §4.

import { VERIFY_LIMITS, verifySupportWith, VerifyWork, type ExpectedSide, type Lookup, type Verification } from "./internal/verify.ts";
import type { SupportReport } from "./support.ts";

export { VerifyWork, type ExpectedSide, type ExpectedSuccess, type Lookup, type Verification } from "./internal/verify.ts";

export function verifySupport(report: SupportReport, before: ExpectedSide, after: ExpectedSide, lookup: Lookup, meter: VerifyWork = new VerifyWork()): Verification {
  return verifySupportWith(report, before, after, lookup, meter, VERIFY_LIMITS);
}
