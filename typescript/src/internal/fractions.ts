// Shared fraction reduction allowance: spec/alg2/02-assertion-bytes.md §2.

import { ExecutionLimit } from "../restricted.ts";

export const FRACTION_BUDGET = 1_048_576;

/** Remaining width-product units for fraction reduction checks in one call or run. */
export interface FractionBudget {
  remaining: number;
}

export function freshFractionBudget(): FractionBudget {
  return { remaining: FRACTION_BUDGET };
}

export function chargeFraction(budget: FractionBudget, a: number, b: number): void {
  if (!Number.isSafeInteger(a) || a < 1 || !Number.isSafeInteger(b) || b < 1) {
    throw new TypeError("fraction widths must be positive safe integers");
  }
  const remaining = budget.remaining;
  if (a > remaining || b > remaining || a * b > remaining) {
    throw new ExecutionLimit(`a fraction check exceeds the budget of ${FRACTION_BUDGET} units`);
  }
  budget.remaining -= a * b;
}
