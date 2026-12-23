// Identity and inventory comparisons across demanded requests: spec/alg2/04-coverage.md §4 and 06-receipts.md §4.

import { type DemandEntry, type Demands, openDemands } from "./comparison.ts";

export { type DemandEntry, Demands } from "./comparison.ts";

export function isDemands(x: unknown): x is Demands {
  try {
    openDemands(x);
    return true;
  } catch {
    return false;
  }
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
