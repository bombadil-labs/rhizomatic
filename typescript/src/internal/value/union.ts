// The merge of received rows behind the strict and the pointer union: spec/alg2/04-coverage.md §4
// and 08-discovery.md §2.

import type { P } from "./rep.ts";

/** Every received row of a union as one pair (response, row), and the groups that merges form. */
export interface ReceivedRows {
  /** The payload of one pair. */
  readonly at: (pair: number) => P;
  /** Merge responses `from` up to `to` into groups of equal rows, each named by its lowest pair. */
  readonly merged: (from: number, to: number) => Int32Array;
  /** The contributor pairs of each group, ascending: group r owns starts[r]..starts[r + 1]. */
  readonly links: (groups: ArrayLike<number>) => { starts: Uint32Array; demands: Uint32Array; rows: Uint32Array };
}

/**
 * Pairs are numbered in response order, then row order. Each response is already sorted by
 * `compare`. A balanced merge of adjacent runs links equal rows as it goes: every pair on the left
 * is lower than any on the right, so a group's links ascend without another comparison. The caller
 * bounds the sum of `sizes` first, because arrays of that length are allocated here.
 */
export function receivedRows(
  sizes: Uint32Array,
  rowOf: (response: number, row: number) => P,
  compare: (a: P, b: P) => number,
): ReceivedRows {
  const base = new Uint32Array(sizes.length + 1);
  for (let d = 0; d < sizes.length; d += 1) base[d + 1] = base[d]! + sizes[d]!;
  const s = base[sizes.length]!;
  const pairDemand = new Uint32Array(s);
  const pairRow = new Uint32Array(s);
  // A group is named by its head pair; next links its pairs and tail[head] is its last.
  const next = new Int32Array(s).fill(-1);
  const tail = new Int32Array(s);
  for (let d = 0, p = 0; d < sizes.length; d += 1) {
    for (let r = 0; r < sizes[d]!; r += 1, p += 1) {
      pairDemand[p] = d;
      pairRow[p] = r;
      tail[p] = p;
    }
  }
  const at = (pair: number): P => rowOf(pairDemand[pair]!, pairRow[pair]!);

  const merge = (left: Int32Array, right: Int32Array): Int32Array => {
    if (left.length === 0) return right;
    if (right.length === 0) return left;
    const out = new Int32Array(left.length + right.length);
    let x = 0;
    let y = 0;
    let o = 0;
    while (x < left.length && y < right.length) {
      const a = left[x]!;
      const b = right[y]!;
      const order = compare(at(a), at(b));
      out[o++] = order > 0 ? b : a;
      if (order <= 0) x += 1;
      if (order >= 0) y += 1;
      if (order === 0) {
        next[tail[a]!] = b;
        tail[a] = tail[b]!;
      }
    }
    while (x < left.length) out[o++] = left[x++]!;
    while (y < right.length) out[o++] = right[y++]!;
    return out.subarray(0, o);
  };

  return {
    at,
    merged(from, to) {
      let runs: Int32Array[] = [];
      for (let d = from; d < to; d += 1) runs.push(new Int32Array(sizes[d]!).map((_, r) => base[d]! + r));
      while (runs.length > 1) {
        const half: Int32Array[] = [];
        for (let t = 0; t < runs.length; t += 2) half.push(t + 1 < runs.length ? merge(runs[t]!, runs[t + 1]!) : runs[t]!);
        runs = half;
      }
      return runs[0] ?? new Int32Array(0);
    },
    links(groups) {
      const starts = new Uint32Array(groups.length + 1);
      const demands = new Uint32Array(s);
      const rows = new Uint32Array(s);
      let w = 0;
      for (let r = 0; r < groups.length; r += 1) {
        starts[r] = w;
        for (let p = groups[r]!; p !== -1; p = next[p]!) {
          demands[w] = pairDemand[p]!;
          rows[w] = pairRow[p]!;
          w += 1;
        }
      }
      starts[groups.length] = w;
      if (w !== s) throw new Error("every received row belongs to exactly one group");
      return { starts, demands, rows };
    },
  };
}
