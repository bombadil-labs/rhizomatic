// Identity and inventory comparisons across demanded requests: spec/alg2/04-coverage.md §4 and 06-receipts.md §4.

import { type DemandEntry, type Demands, type DemandsResult, openDemands, sealJoint } from "./internal/comparison.ts";
import { freshBudget, type Limits } from "./internal/budget.ts";
import { runImplied, runJoint } from "./internal/decisions.ts";
import type { Demand } from "./internal/demands.ts";

export { type DemandEntry, Demands, type DemandsResult } from "./internal/comparison.ts";
export {
  type Demand, type ProbeDemand, type StrictDemand,
} from "./internal/demands.ts";

export function isDemands(x: unknown): x is Demands {
  try {
    openDemands(x);
    return true;
  } catch {
    return false;
  }
}

export function compareDemands(demands: readonly Demand[], limits?: Limits): DemandsResult {
  return sealJoint(runJoint(demands, null, freshBudget(limits)));
}

/** Returns the same Demands handle unchanged; holding a Demands does not prove the implied-row check ran. */
export type ImpliedResult =
  | { readonly ok: true; readonly demands: Demands }
  | { readonly ok: false; readonly reason: "incomplete" };

const INCOMPLETE = Object.freeze({ ok: false, reason: "incomplete" } as const);

export function checkImplied(demands: Demands): ImpliedResult {
  const entries = openDemands(demands);
  const positions = entries.map((e) => ({ request: e.request, response: e.mode === "strict" ? e.response : null }));
  return runImplied(positions) ? { ok: true, demands } : INCOMPLETE;
}

/** The number of positions. */
export function demandCount(demands: Demands): number {
  return openDemands(demands).length;
}

export function demandAt(demands: Demands, position: number): DemandEntry {
  const entries = openDemands(demands);
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= entries.length) {
    throw new RangeError("a demand position must be an integer within the sequence");
  }
  return entries[position]!;
}
