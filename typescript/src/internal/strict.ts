// Strict reads over compared demands: spec/alg2/04-coverage.md §4.

import type { IndexName } from "./request.ts";
import type { Value } from "../value.ts";
import { Budget } from "./budget.ts";
import type { Demands } from "./comparison.ts";
import { responseValue } from "./decisions.ts";
import { checkSlot } from "./slot.ts";
import { makeValueIn } from "./value/construct.ts";
import { buildUnion } from "./value/strict-union.ts";

/** One assembled strict read with its inputs, ranges, misses and contributor links. */
export interface StrictRead {
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: readonly string[];
  readonly demands: Demands;
  readonly value: Value;
  readonly components: number;
  /** Key i's result range is ranges[i]..ranges[i + 1]. */
  readonly ranges: Uint32Array;
  /** Result row r's contributors are pairs starts[r]..starts[r + 1]. */
  readonly starts: Uint32Array;
  readonly pairDemands: Uint32Array;
  readonly pairRows: Uint32Array;
  /** The response size at each demand position. */
  readonly sizes: Uint32Array;
  /** The demand positions with an empty response, ascending. */
  readonly misses: Uint32Array;
}

export function assembleStrictIn(
  index: IndexName,
  keys: Value,
  names: readonly string[],
  demands: Demands,
  budget: Budget,
): StrictRead {
  const { names: slot, keys: k, components: c, entries, responseType } =
    checkSlot("strict", index, keys, names, demands, budget);

  // The exact result type, even for empty K: the index's response schema for this key type.
  const empty = makeValueIn(responseType, [], budget);
  if (!empty.ok) throw new Error("the response schema of a checked key type is a legal type");
  const responses: Value[] = new Array(k * c);
  for (let d = 0; d < k * c; d += 1) {
    const entry = entries[d]!;
    if (entry.mode !== "strict") throw new Error("checked strict positions");
    responses[d] = responseValue(entry.response).value;
  }
  const built = buildUnion(keys, empty.value, responses, c, budget);

  let missCount = 0;
  for (let d = 0; d < k * c; d += 1) if (built.sizes[d] === 0) missCount += 1;
  const misses = new Uint32Array(missCount);
  for (let d = 0, t = 0; d < k * c; d += 1) if (built.sizes[d] === 0) misses[t++] = d;
  return {
    index, keys, names: [...slot.names], demands, value: built.value, components: c,
    ranges: built.ranges, starts: built.starts, pairDemands: built.demands, pairRows: built.rows,
    sizes: built.sizes, misses,
  };
}
