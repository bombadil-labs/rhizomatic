// Grouping of rows by key and the ordered result set: spec/alg2/07-relations.md §§3–4.

import { construct, type P, payloadCounts, type Ty, typeNodes, type Value } from "./rep.ts";
import type { ValueWork } from "./work.ts";
import type { RunBudget } from "./budget.ts";
import { element } from "./order.ts";

/** Groups of equal keys for match, join, attach and summarize. */
export interface KeyGroups {
  readonly groupKeys: readonly P[];
  readonly sorted: readonly number[];
  readonly starts: readonly number[];
}

/** One index for keyed operations and summaries. Group g occupies sorted[starts[g]..starts[g+1]). */
export function groupPositions(vm: ValueWork, keyTy: Ty, keys: readonly P[], budget: RunBudget, count?: () => void): KeyGroups {
  // Stable, so each group lists its input positions in ascending order.
  const sorted = mergeSort(keys.map((_, j) => j), (i, j) => {
    count?.();
    return element(vm, keyTy, keys[i]!, keys[j]!, budget);
  });
  const groupKeys: P[] = [];
  const starts: number[] = [];
  for (let s = 0; s < sorted.length; s += 1) {
    const k = keys[sorted[s]!]!;
    const last = groupKeys.length - 1;
    if (last >= 0) count?.();
    if (last >= 0 && element(vm, keyTy, groupKeys[last]!, k, budget) === 0) continue;
    groupKeys.push(k);
    starts.push(s);
  }
  starts.push(sorted.length);
  return {
    groupKeys: Object.freeze(groupKeys),
    sorted: Object.freeze(sorted),
    starts: Object.freeze(starts),
  };
}

/** The index of the group whose key equals the needle, or -1. Binary search of ascending keys. */
export function findGroup(m: ValueWork, of: Ty, keys: readonly P[], needle: P, budget: RunBudget, count?: () => void): number {
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    count?.();
    const c = element(m, of, needle, keys[mid]!, budget);
    if (c === 0) return mid;
    if (c < 0) hi = mid;
    else lo = mid + 1;
  }
  return -1;
}

/** The checked result Set. Its payload count is the counted total less the result type. */
export function resultSet(ty: Ty, output: P[], total: number): { payload: readonly P[]; result: Value } {
  const payload = Object.freeze(output);
  payloadCounts.set(payload, total - typeNodes(ty));
  return { payload, result: construct(ty, payload) };
}

/**
 * A stable top-down merge sort of positions: at most n⌈log2 n⌉ − 2^⌈log2 n⌉ + 1 comparisons.
 * Equal elements keep their input order, so each coalesced group lists its contributors in
 * ascending input position.
 */
export function mergeSort(items: number[], compare: (a: number, b: number) => number): number[] {
  const scratch = new Array<number>(items.length);
  const sort = (lo: number, hi: number): void => {
    if (hi - lo < 2) return;
    const mid = lo + ((hi - lo) >> 1);
    sort(lo, mid);
    sort(mid, hi);
    let i = lo;
    let j = mid;
    let k = lo;
    while (i < mid && j < hi) scratch[k++] = compare(items[i]!, items[j]!) <= 0 ? items[i++]! : items[j++]!;
    while (i < mid) scratch[k++] = items[i++]!;
    while (j < hi) scratch[k++] = items[j++]!;
    for (k = lo; k < hi; k += 1) items[k] = scratch[k]!;
  };
  sort(0, items.length);
  return items;
}
