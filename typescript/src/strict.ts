// Strict reads over compared demands: the result of one strict read (spec/alg2/04-coverage.md §4)
// over already compared demands, under the local policy of docs/alg2/3-23-strict.md.
//
// assembleStrict takes the fixed index, the original key relation K as a checked Value, the
// distinct component names of one already flattened slot in declaration order and one genuine
// passed 3.20 comparison for exactly this read. Demand position i × c + j must be a strict demand
// at that index for exactly key i (in chapter 01 order) and component j. It runs the implied-row
// test of 3.21 once over the whole comparison, then forms the union of the c individually valid
// responses at each key. The result is an ordinary checked Set of {key, value} rows of the
// index's response schema for the exact key type, ordered and distinct by whole typed row.
//
// The run keeps every contribution and every completed miss. Each result row lists all its
// contributors as (demand position, row position within that demand's own response) in ascending
// demand order, so equal rows from two components, or from one response named twice, stay
// separate links. Each key has a half-open result range, and each demand its response size, zero
// for a completed miss. Follow a contributor through demandAt to its q, coverage and rowEvidence.
//
// The caller's responsibilities, as in 3.22. It has established authorization, binding, pins,
// the common clock across columns and any batch permission, and it assigns each demand to its
// name. Two columns at equal coordinates are indistinguishable here: a swap of responses between
// them can go undetected. Nothing here acquires, decodes, hashes, verifies or looks up anything.
//
// This is one fixed read. Success here does not settle the instruction: a later demanded
// instruction can still expose a contradiction with these responses under chapter 04 §4, and
// that contradiction then belongs to the instruction that exposes it. A refusal here concerns the
// whole read; discovery must still explore the individual successes on other branches.
//
// Misuse throws TypeError: forged handles or meter first, then the index and key schema, then the
// names, then the product limit, the count and the positions, in that order. More than 1,024
// names or demands throws ExecutionLimit with no run, and so does a result above 65,536 nodes.
// An omission proved by 3.21 returns only { ok: false, reason: "incomplete" }. A bad position
// throws RangeError. Host exceptions propagate unchanged.

import { checkImplied, DemandsWork, type Demands } from "./demands.ts";
import { responseValue } from "./internal/decisions.ts";
import { checkSlot } from "./internal/slot.ts";
import { StrictWork } from "./internal/strict.ts";
import { keySetResponseType, type IndexName } from "./request.ts";
import { buildUnion, makeValue, textNames, type TextNames, type Value, type ValueType, ValueWork } from "./value.ts";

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
  /** The passed 3.20 comparison: follow a demand position with demandAt. */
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

/** One contribution: a demand position and a row position within that demand's own response. */
export interface Contribution {
  readonly demand: number;
  readonly row: number;
}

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

/**
 * Assembles one strict read (see the module comment). The shared checks of 3.22 run first, with
 * strict demands in place of probes. Then the implied-row test once over the whole comparison: an
 * omission returns only `{ ok: false, reason: "incomplete" }` before any result row is merged or
 * sized. Then the union, key by key in K order (buildUnion in ./value.ts).
 */
export function assembleStrict(
  index: IndexName,
  keys: Value,
  names: readonly string[],
  demands: Demands,
  meter: DemandsWork = new DemandsWork(),
): StrictResult {
  const exact: { type: ValueType | null } = { type: null };
  const schema = (i: IndexName, k: Value, vw: ValueWork) => (exact.type = keySetResponseType(i, k, vw)) !== null;
  const { names: slot, keys: k, components: c, entries, value: vw } = checkSlot("strict", index, keys, names, demands, meter, schema);
  const sw = DemandsWork.strictMeter(meter);

  // 3.21 once over the whole comparison. A Demands handle alone cannot show that it ran.
  if (!checkImplied(demands, meter).ok) {
    StrictWork.refuse(sw);
    return INCOMPLETE;
  }

  // The exact result type, even for empty K: the index's response schema for this key type.
  const empty = makeValue(exact.type, [], vw);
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

function position(x: unknown, length: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) {
    throw new RangeError(`${what} must be an integer within the run`);
  }
  return x;
}

/** The half-open result range of the key at a zero-based position of K, by direct access. */
export function strictRange(read: StrictRead, key: number): StrictRange {
  const s = open(read);
  const i = position(key, s.ranges.length - 1, "a key position");
  return Object.freeze({ start: s.ranges[i]!, end: s.ranges[i + 1]! });
}

/**
 * The demand of a key position and a slot position, i × c + j, with the size of its own
 * response, zero for a completed miss. Follow the demand with demandAt on the retained comparison.
 */
export function strictDemand(read: StrictRead, key: number, component: number): StrictDemandLink {
  const s = open(read);
  const i = position(key, s.ranges.length - 1, "a key position");
  const j = position(component, s.components, "a component position");
  const d = i * s.components + j;
  return Object.freeze({ demand: d, rows: s.sizes[d]! });
}

/** The completed misses: every demand position with an explicit empty response, ascending. */
export function strictMisses(read: StrictRead): number[] {
  return Array.from(open(read).misses);
}

/**
 * The contributors of the result row at a zero-based position, in ascending demand position. Each
 * pair names a demand and the row position within that demand's own response: follow it with
 * demandAt and rowEvidence. Copying is proportional to the group.
 */
export function contributorsAt(read: StrictRead, row: number): Contribution[] {
  const s = open(read);
  const r = position(row, s.starts.length - 1, "a result position");
  const out: Contribution[] = [];
  for (let p = s.starts[r]!; p < s.starts[r + 1]!; p += 1) {
    out.push(Object.freeze({ demand: s.pairDemands[p]!, row: s.pairRows[p]! }));
  }
  return out;
}
