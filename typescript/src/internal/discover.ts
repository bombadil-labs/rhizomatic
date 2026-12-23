// Preflight and queue for whole and whole-and-parts discovery: spec/alg2/08-discovery.md §2.
import type { ValueType } from "../value.ts";
import { Budget } from "./budget.ts";
import { reachedNodes } from "./value/discovery.ts";
import { latin1 } from "./octets.ts";

export const POINTER_SET: ValueType = {
  kind: "set",
  of: {
    kind: "record",
    fields: [
      ["ref", { kind: "ref" }], ["position", { kind: "number" }], ["role", { kind: "text" }],
      ["target", { kind: "target" }], ["context", { kind: "option", of: { kind: "text" } }],
    ],
  },
};

/** The discovery modes of 08 §2. */
type DiscoveryMode = "whole" | "whole-and-parts";

export const demandsPerRef = (mode: DiscoveryMode, r: number, c: number): number =>
  mode === "whole" ? r * c : r === 0 ? 0 : c * (1 + r);

export function sortPositions(positions: readonly number[]): number[] {
  const items = positions.slice();
  const scratch = new Array<number>(items.length);
  const sort = (lo: number, hi: number): void => {
    if (hi - lo < 2) return;
    const mid = lo + ((hi - lo) >> 1);
    sort(lo, mid);
    sort(mid, hi);
    let i = lo;
    let j = mid;
    let k = lo;
    while (i < mid && j < hi) {
      scratch[k++] = items[i]! < items[j]! ? items[i++]! : items[j++]!;
    }
    while (i < mid) scratch[k++] = items[i++]!;
    while (j < hi) scratch[k++] = items[j++]!;
    for (k = lo; k < hi; k += 1) items[k] = scratch[k]!;
  };
  sort(0, items.length);
  return items;
}

export class Frontier {
  readonly #marked = new Set<string>();
  readonly #queue: Uint8Array[] = [];
  readonly #found: Uint8Array[] = [];
  readonly #reserve: () => void;
  readonly #budget: Budget;
  #next = 0;

  constructor(seeds: readonly Uint8Array[], reserve: () => void, budget: Budget = new Budget()) {
    this.#reserve = reserve;
    this.#budget = budget;
    for (const ref of seeds) {
      this.#marked.add(latin1(ref));
      this.#queue.push(ref);
    }
  }

  /** Every Ref marked so far, seeds first. */
  get size(): number { return this.#marked.size; }
  /** The Refs marked after the seeds, in order of first encounter. */
  get found(): readonly Uint8Array[] { return this.#found; }

  /** Mark one encountered Ref. A new one is reserved, then queued. */
  encounter(ref: Uint8Array): boolean {
    const k = latin1(ref);
    if (this.#marked.has(k)) return false;
    this.#budget.checkValueNodes(reachedNodes(this.#marked.size + 1), "reached set");
    this.#reserve();
    this.#marked.add(k);
    this.#queue.push(ref);
    this.#found.push(ref);
    return true;
  }

  /** The next Ref to visit, or null when every reached Ref has had its turn. */
  next(): Uint8Array | null {
    return this.#next < this.#queue.length ? this.#queue[this.#next++]! : null;
  }
}

/** Packed ranges for whole-and-parts discovery: visitStarts gives pointers then incoming demands;
 * targetStarts gives whole Ref (positions[x] = null) then exposed positions; exposeStarts gives exposing (demand, row) pairs. */
export interface PartsRanges {
  readonly visitStarts: Uint32Array;
  readonly targetStarts: Uint32Array;
  readonly positions: readonly (bigint | null)[];
  readonly exposeStarts: Uint32Array;
  readonly exposeDemands: Uint32Array;
  readonly exposeRows: Uint32Array;
}

export interface PartsState extends PartsRanges {
  readonly rowStarts: Uint32Array;
  readonly rowTargets: Uint32Array;
  readonly demandVisit: Uint32Array;
}

/** Inverts exposing links in one pass; each pointers row appears once as a contributor, so no sort is needed. */
export function indexParts(r: PartsRanges, width: number, sizes: Uint32Array): PartsState {
  const visits = r.visitStarts.length - 1;
  const demandVisit = new Uint32Array(sizes.length);
  const rowStarts = new Uint32Array(visits * width + 1);
  const rowTargets = new Uint32Array(r.exposeRows.length);
  let next = 0;
  for (let v = 0; v < visits; v++) {
    const first = r.visitStarts[v]!;
    demandVisit.fill(v, first, r.visitStarts[v + 1]!);
    for (let j = 0; j < width; j++) {
      rowStarts[v * width + j] = next;
      next += sizes[first + j]!;
    }
    for (let t = r.targetStarts[v]!; t < r.targetStarts[v + 1]!; t++) {
      for (let i = r.exposeStarts[t]!; i < r.exposeStarts[t + 1]!; i++) {
        const member = r.exposeDemands[i]! - first;
        rowTargets[rowStarts[v * width + member]! + r.exposeRows[i]!] = t;
      }
    }
  }
  if (next !== rowTargets.length) throw new Error("every pointers row exposes one target");
  rowStarts[visits * width] = next;
  return Object.freeze({ ...r, demandVisit, rowStarts, rowTargets });
}

export function partitionMisses(parts: PartsState | null, width: number, misses: Uint32Array | readonly number[]) {
  if (parts === null) return null;
  const pointers: number[] = [];
  const incoming: number[] = [];
  for (const d of misses) {
    const first = parts.visitStarts[parts.demandVisit[d]!]!;
    (d - first < width ? pointers : incoming).push(d);
  }
  return Object.freeze({ pointers: Object.freeze(pointers), incoming: Object.freeze(incoming) });
}
