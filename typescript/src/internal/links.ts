// The received rows behind one row of a union: spec/alg2/08-discovery.md §§1–2.

/** One contribution: a demand and a row position within that demand's own response. */
export interface Contribution {
  readonly demand: number;
  readonly row: number;
}

/** Union row r of each table owns the pairs starts[r]..starts[r + 1], in demand order. `first` is the number of pair demand 0. */
export function contributionsOf(starts: Uint32Array | Int32Array, demands: ArrayLike<number>, rows: ArrayLike<number>, r: number, first = 0): Contribution[] {
  const out: Contribution[] = [];
  for (let p = starts[r]!; p < starts[r + 1]!; p += 1) out.push(Object.freeze({ demand: first + demands[p]!, row: rows[p]! }));
  return out;
}
