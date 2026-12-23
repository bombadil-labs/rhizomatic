// Strict reads over compared demands: spec/alg2/04-coverage.md §4.

import type { IndexName } from "./request.ts";
import type { Value } from "../value.ts";
import { Budget } from "./budget.ts";
import type { Demands } from "./comparison.ts";
import { responseValue } from "./decisions.ts";
import { namedPosition } from "./host.ts";
import { checkSlot } from "./slot.ts";
import { makeValueIn } from "./value/construct.ts";
import { textNames, type TextNames } from "./value/probe-report.ts";
import { buildUnion } from "./value/strict-union.ts";

interface State {
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: TextNames;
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

/** Fresh copies of the retained inputs and the result. Handles are immutable. */
interface StrictFields {
  readonly index: IndexName;
  /** The original key relation K. */
  readonly keys: Value;
  /** The component names in slot order. */
  readonly names: string[];
  readonly demands: Demands;
  /** The checked union, usable by relational operations as it is. */
  readonly value: Value;
  /** The number of distinct result rows. */
  readonly rows: number;
  /** The number of contributor pairs: every received row exactly once. */
  readonly contributions: number;
}

/** One key's half-open result range. Empty at the insertion position for a key with no rows. */
interface StrictRange {
  readonly start: number;
  readonly end: number;
}

/** The demand of one key and component, and the size of its own response. */
interface StrictDemandLink {
  readonly demand: number;
  readonly rows: number;
}

const sealed = Symbol("assembled strict read");
let construct: (state: State) => StrictRead;
let open: (read: unknown) => State;

/** One assembled strict read with its inputs, ranges, misses and contributor links. */
export class StrictRead {
  readonly #state: State;
  private constructor(token: typeof sealed, state: State) {
    if (token !== sealed) throw new TypeError("only assembleStrict produces a StrictRead");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new StrictRead(sealed, state);
    open = (read) => {
      if (typeof read !== "object" || read === null || !(#state in read)) {
        throw new TypeError("expected a StrictRead from assembleStrict");
      }
      return (read as StrictRead).#state;
    };
  }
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
  return construct(Object.freeze({
    index, keys, names: slot, demands, value: built.value, components: c,
    ranges: built.ranges, starts: built.starts, pairDemands: built.demands, pairRows: built.rows,
    sizes: built.sizes, misses,
  }));
}

/** The checked union. */
export function strictValue(read: StrictRead): Value {
  return open(read).value;
}

/** Fresh copies of the retained inputs and the result. No returned array changes the run. */
export function inspectStrict(read: StrictRead): StrictFields {
  const s = open(read);
  return {
    index: s.index,
    keys: s.keys,
    names: textNames(s.names),
    demands: s.demands,
    value: s.value,
    rows: s.starts.length - 1,
    contributions: s.pairDemands.length,
  };
}

/** The half-open result range of the key at a zero-based position of K, by direct access. */
export function strictRange(read: StrictRead, key: number): StrictRange {
  const s = open(read);
  const i = namedPosition(key, s.ranges.length - 1, "a key position");
  return Object.freeze({ start: s.ranges[i]!, end: s.ranges[i + 1]! });
}

export function strictDemand(read: StrictRead, key: number, component: number): StrictDemandLink {
  const s = open(read);
  const i = namedPosition(key, s.ranges.length - 1, "a key position");
  const j = namedPosition(component, s.components, "a component position");
  const d = i * s.components + j;
  return Object.freeze({ demand: d, rows: s.sizes[d]! });
}

/** The completed misses: every demand position with an explicit empty response, ascending. */
export function strictMisses(read: StrictRead): number[] {
  return Array.from(open(read).misses);
}

export function contributorsAt(read: StrictRead, row: number): { readonly demand: number; readonly row: number }[] {
  const s = open(read);
  const r = namedPosition(row, s.starts.length - 1, "a result position");
  const out: { readonly demand: number; readonly row: number }[] = [];
  for (let p = s.starts[r]!; p < s.starts[r + 1]!; p += 1) {
    out.push(Object.freeze({ demand: s.pairDemands[p]!, row: s.pairRows[p]! }));
  }
  return out;
}
