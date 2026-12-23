// Verifying a support report against intended results: spec/alg2/12-result-bytes.md §4.

import { freshBudget, type Limits } from "./internal/budget.ts";
import { verifySupportIn, type ExpectedSide, type Lookup, type Verification } from "./internal/verify.ts";
import type { SupportReport } from "./support.ts";

export { type ExpectedSide, type ExpectedSuccess, type Lookup, type Verification } from "./internal/verify.ts";

export function verifySupport(
  report: SupportReport, before: ExpectedSide, after: ExpectedSide, lookup: Lookup, limits?: Limits,
): Verification {
  return verifySupportIn(report, before, after, lookup, freshBudget(limits));
}
