// Identity and inventory comparisons across demanded requests: spec/alg2/04-coverage.md §4 and 06-receipts.md §4.

import { type DemandEntry, type Demands, type DemandsResult, openDemands, sealJoint } from "./internal/comparison.ts";
import { runImplied, runJoint } from "./internal/decisions.ts";
import { DemandsWork, type Demand } from "./internal/demands.ts";

export { type DemandEntry, Demands, type DemandsResult } from "./internal/comparison.ts";
export { ImpliedWork } from "./internal/implied.ts";
export {
  DemandsWork, LIMITS as DEMAND_LIMITS,
  type Demand, type ProbeDemand, type StrictDemand, type Limits as DemandLimits,
} from "./internal/demands.ts";

export function isDemands(x: unknown): x is Demands {
  try {
    openDemands(x);
    return true;
  } catch {
    return false;
  }
}

export function compareDemands(demands: readonly Demand[], meter: DemandsWork = new DemandsWork()): DemandsResult {
  return sealJoint(runJoint(demands, meter));
}

/** Returns the same Demands handle unchanged; holding a Demands does not prove the implied-row check ran. */
export type ImpliedResult =
  | { readonly ok: true; readonly demands: Demands }
  | { readonly ok: false; readonly reason: "incomplete" };

const INCOMPLETE = Object.freeze({ ok: false, reason: "incomplete" } as const);

export function checkImplied(demands: Demands, meter: DemandsWork = new DemandsWork()): ImpliedResult {
  const entries = openDemands(demands);
  const m = DemandsWork.impliedMeter(meter);
  const positions = entries.map((e) => ({ request: e.request, response: e.mode === "strict" ? e.response : null }));
  return runImplied(positions, m) ? { ok: true, demands } : INCOMPLETE;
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
