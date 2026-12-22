// Strict reads over compared demands: spec/alg2/04-coverage.md §4.

import { checkImplied, DemandsWork, type Demands } from "./demands.ts";
import { responseValue } from "./internal/decisions.ts";
import { checkSlot } from "./internal/slot.ts";
import { StrictWork } from "./internal/strict.ts";
import type { IndexName } from "./request.ts";
import { makeValue, type Value } from "./value.ts";
import { textNames, type TextNames } from "./internal/value/probe-report.ts";
import { buildUnion } from "./internal/value/strict-union.ts";
import { namedPosition } from "./internal/host.ts";
import { type Contribution, contributionsOf } from "./internal/links.ts";

export { StrictWork } from "./internal/strict.ts";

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
export interface StrictFields {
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
export interface StrictRange {
  readonly start: number;
  readonly end: number;
}

/** The demand of one key and component, and the size of its own response. */
export interface StrictDemandLink {
  readonly demand: number;
  readonly rows: number;
}

export type { Contribution } from "./internal/links.ts";

export type StrictResult =
  | { readonly ok: true; readonly read: StrictRead }
  | { readonly ok: false; readonly reason: "incomplete" };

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

export function isStrictRead(x: unknown): x is StrictRead {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

const INCOMPLETE = Object.freeze({ ok: false, reason: "incomplete" } as const);

export function assembleStrict(
  index: IndexName,
  keys: Value,
  names: readonly string[],
  demands: Demands,
  meter: DemandsWork = new DemandsWork(),
): StrictResult {
  const { names: slot, keys: k, components: c, entries, value: vw, responseType } =
    checkSlot("strict", index, keys, names, demands, meter);
  const sw = DemandsWork.strictMeter(meter);

  // Must run implied-row consistency before union assembly; a Demands handle does not record whether it ran.
  if (!checkImplied(demands, meter).ok) {
    StrictWork.refuse(sw);
    return INCOMPLETE;
  }

  // The exact result type, even for empty K: the index's response schema for this key type.
  const empty = makeValue(responseType, [], vw);
  if (!empty.ok) throw new Error("the response schema of a checked key type is a legal type");
  const responses: Value[] = new Array(k * c);
  for (let d = 0; d < k * c; d += 1) {
    const entry = entries[d]!;
    if (entry.mode !== "strict") throw new Error("checked strict positions");
    responses[d] = responseValue(entry.response).value;
  }
  const built = buildUnion(keys, empty.value, responses, c, vw, sw);

  let missCount = 0;
  for (let d = 0; d < k * c; d += 1) if (built.sizes[d] === 0) missCount += 1;
  const misses = new Uint32Array(missCount);
  for (let d = 0, t = 0; d < k * c; d += 1) if (built.sizes[d] === 0) misses[t++] = d;
  const u = built.starts.length - 1;
  const s = built.demands.length;
  StrictWork.retain(sw, missCount, c + (k + 1) + k * c + missCount + (u + 1) + 2 * s);
  return {
    ok: true,
    read: construct(Object.freeze({
      index, keys, names: slot, demands, value: built.value, components: c,
      ranges: built.ranges, starts: built.starts, pairDemands: built.demands, pairRows: built.rows,
      sizes: built.sizes, misses,
    })),
  };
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

export function contributorsAt(read: StrictRead, row: number): Contribution[] {
  const s = open(read);
  const r = namedPosition(row, s.starts.length - 1, "a result position");
  return contributionsOf(s.starts, s.pairDemands, s.pairRows, r);
}
