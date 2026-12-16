// Who cited this assertion? One authorized whole discovery (spec/alg2/08-discovery.md §§1–2, 5 and
// 7 with 04 and 06), under the local policy of docs/alg2/3-26-whole.md.
//
// discover takes a checked seed relation Set({ref Ref}), a checked role relation Set({role Text}),
// one common clock, one ordered flattened slot of 3.24 columns and an optional DemandsWork. The
// caller has checked the instruction, established every binding and authorized the incoming
// lookups, including the recursive disclosure of keys. No prior observation enters the call.
//
// The seeds are queued in typed order and marked on entry. At each reached Ref t, in role order
// then slot order, the reader strictly asks incoming at {role, target = Ref(t)}, omitting the
// context. All r × c questions of one Ref are built and sized before its first callback; then the
// three 3.24 passes run for that Ref: all pins, all answers, then evidence and the 3.19 check in
// demand order. Each individually valid response, in that order, and each of its rows in typed
// order, can reach its citing Ref (Pointer.ref), queued at its first encounter only. Nothing else
// is followed: not a pointer found only in a witness body, the target of a row, a candidate of a
// failed request or any part of an invalid response. Leaves are visited too.
//
// One 3.20 comparison continues across all visits: every reached coverage body, every accepted
// strict candidate, failures included, and the inventory qualifications. A known identity
// conflict refuses at once. Otherwise exploration finishes, then any failed request or
// disagreement gives incomplete. If none, 3.21 runs once over the whole closure before any result
// is assembled. No failure on one branch can cut off a valid path on another.
//
// On success the result is the checked Set(Pointer), ordered and distinct by the five chapter 04
// fields. The run retains the seeds, roles, the reached Set({ref Ref}), the visit order, the names
// in slot order and the checked strict Demands in visit order. Demand (i × r + j) × c + k belongs
// to visit i, role j and component k. Each output position lists all its (demand, local row)
// contributors in demand order: follow one with demandAt to q and its evidence, and rowEvidence to
// the exact pointer. Completed misses are listed directly. No path is ever enumerated.
//
// Misuse throws TypeError: forged seeds, roles or meter, then the exact schemas, the clock, the
// slot, each column as in 3.24 and duplicate names. A local limit throws ExecutionLimit with no
// result: more than 1,024 columns, the 3.24 prefix and cutoff ceilings, and the 3.20 ceilings over
// the whole instruction (1,024 demands, reserved r × c per reached Ref; 4,096 roster entries;
// 65,536 members; 4,096 candidates; 16,777,216 delivered octets including every q), and a result
// or reached Set above 65,536 nodes. A semantic refusal returns only its reason. Exceptions from
// getters and callbacks propagate unchanged; a host stop has no semantic result.

import { compareDiscovery, DemandsWork, type Demands, demandAt, demandCount } from "./demands.ts";
import type { Column } from "./internal/acquire.ts";
import { responseValue } from "./internal/decisions.ts";
import { DiscoverWork } from "./internal/discover-work.ts";
import { ResponseWork } from "./internal/response.ts";
import { buildPointerUnion, makeValue, reachedRefs, setSize, type Value, type ValueType } from "./value.ts";

export { DiscoverWork } from "./internal/discover-work.ts";
export { MAX_DISCOVERY_COLUMNS } from "./internal/discover.ts";

const POINTER_SET: ValueType = {
  kind: "set",
  of: {
    kind: "record",
    fields: [
      ["ref", { kind: "ref" }], ["position", { kind: "number" }], ["role", { kind: "text" }],
      ["target", { kind: "target" }], ["context", { kind: "option", of: { kind: "text" } }],
    ],
  },
};

interface State {
  readonly seeds: Value;
  readonly roles: Value;
  readonly reached: Value;
  readonly names: readonly string[];
  readonly visits: readonly Uint8Array[];
  readonly roleCount: number;
  readonly components: number;
  readonly demands: Demands;
  readonly value: Value;
  /** Result row u's contributors are pairs starts[u]..starts[u + 1]. */
  readonly starts: Uint32Array;
  readonly pairDemands: Uint32Array;
  readonly pairRows: Uint32Array;
  /** The response size at each demand. */
  readonly sizes: Uint32Array;
  /** The demands with an empty response, ascending. */
  readonly misses: Uint32Array;
}

/** Fresh copies of the retained inputs and the result. Handles are immutable. */
export interface DiscoveryFields {
  readonly seeds: Value;
  readonly roles: Value;
  /** Set({ref Ref}) of every reached Ref, seeds included. */
  readonly reached: Value;
  /** The component names in slot order. */
  readonly names: string[];
  /** The checked strict demands in visit order: follow a demand with demandAt. */
  readonly demands: Demands;
  /** The checked Set(Pointer), usable by relational operations as it is. */
  readonly value: Value;
  readonly visits: number;
  readonly roleCount: number;
  readonly components: number;
  /** The number of distinct result Pointers. */
  readonly rows: number;
  /** The number of contributor pairs: every received row exactly once. */
  readonly contributions: number;
}

/** The demand of one visit, role and component, and the size of its own response. */
export interface DiscoveryDemandLink {
  readonly demand: number;
  readonly rows: number;
}

/** One contribution: a demand and a row position within that demand's own response. */
export interface Contribution {
  readonly demand: number;
  readonly row: number;
}

export type DiscoveryResult =
  | { readonly ok: true; readonly run: Discovery }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

const sealed = Symbol("whole discovery");
let construct: (state: State) => Discovery;
let open: (run: unknown) => State;

/** One passed whole discovery with its inputs, visits, demands, misses and contributor links. */
export class Discovery {
  readonly #state: State;
  private constructor(token: typeof sealed, state: State) {
    if (token !== sealed) throw new TypeError("only discover produces a Discovery");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new Discovery(sealed, state);
    open = (run) => {
      if (typeof run !== "object" || run === null || !(#state in run)) throw new TypeError("expected a Discovery from discover");
      return (run as Discovery).#state;
    };
  }
}

export function isDiscovery(x: unknown): x is Discovery {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

/**
 * Discovers every whole citation reachable from the seeds (see the module comment). Every check
 * and column snapshot comes before the first callback; the meter receives every count.
 */
export function discover(
  seeds: Value,
  roles: Value,
  at: bigint | null,
  slot: readonly Column[],
  meter: DemandsWork = new DemandsWork(),
): DiscoveryResult {
  const compared = compareDiscovery(seeds, roles, at, slot, meter);
  if (!compared.ok) return compared;
  const d = compared.discovery;
  const dw = DemandsWork.discoverMeter(meter);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));

  // The union of every valid response's value fields, sized before each row is admitted.
  const empty = makeValue(POINTER_SET, [], vw);
  if (!empty.ok) throw new Error("Set(Pointer) is a legal type");
  const count = demandCount(d.demands);
  const responses: Value[] = new Array(count);
  for (let p = 0; p < count; p += 1) {
    const entry = demandAt(d.demands, p);
    if (entry.mode !== "strict") throw new Error("checked strict demands");
    responses[p] = responseValue(entry.response).value;
  }
  const built = buildPointerUnion(empty.value, responses, vw, dw);
  const reached = reachedRefs(d.seeds, d.found, vw, dw);

  let missCount = 0;
  for (let p = 0; p < count; p += 1) if (built.sizes[p] === 0) missCount += 1;
  const misses = new Uint32Array(missCount);
  for (let p = 0, t = 0; p < count; p += 1) if (built.sizes[p] === 0) misses[t++] = p;
  const u = built.starts.length - 1;
  const s = built.demands.length;
  const c = d.names.length;
  DiscoverWork.retain(dw, missCount, d.visits.length + c + count + missCount + (u + 1) + 2 * s);
  const roleCount = setSize(d.roles);
  return {
    ok: true,
    run: construct(Object.freeze({
      seeds: d.seeds, roles: d.roles, reached, names: d.names, visits: d.visits, roleCount, components: c,
      demands: d.demands, value: built.value, starts: built.starts, pairDemands: built.demands, pairRows: built.rows,
      sizes: built.sizes, misses,
    })),
  };
}

/** The checked Set(Pointer). */
export function discoveryValue(run: Discovery): Value {
  return open(run).value;
}

/** Fresh copies of the retained inputs and the result. No returned array changes the run. */
export function inspectDiscovery(run: Discovery): DiscoveryFields {
  const s = open(run);
  return {
    seeds: s.seeds,
    roles: s.roles,
    reached: s.reached,
    names: s.names.slice(),
    demands: s.demands,
    value: s.value,
    visits: s.visits.length,
    roleCount: s.roleCount,
    components: s.components,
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

/** A fresh copy of the Ref of the visit at a zero-based position, in visit order. */
export function discoveryVisit(run: Discovery, visit: number): Uint8Array {
  const s = open(run);
  return new Uint8Array(s.visits[position(visit, s.visits.length, "a visit")]!);
}

/**
 * The demand of visit i, role j and component k, (i × r + j) × c + k, with the size of its own
 * response, zero for a completed miss. Follow the demand with demandAt on the retained Demands.
 */
export function discoveryDemand(run: Discovery, visit: number, role: number, component: number): DiscoveryDemandLink {
  const s = open(run);
  const i = position(visit, s.visits.length, "a visit");
  const j = position(role, s.roleCount, "a role position");
  const k = position(component, s.components, "a component position");
  const d = (i * s.roleCount + j) * s.components + k;
  return Object.freeze({ demand: d, rows: s.sizes[d]! });
}

/** The completed misses: every demand with an explicit empty response, ascending. */
export function discoveryMisses(run: Discovery): number[] {
  return Array.from(open(run).misses);
}

/**
 * The contributors of the result Pointer at a zero-based position, in ascending demand order.
 * Copying is proportional to the group.
 */
export function discoveryContributors(run: Discovery, row: number): Contribution[] {
  const s = open(run);
  const r = position(row, s.starts.length - 1, "a result position");
  const out: Contribution[] = [];
  for (let p = s.starts[r]!; p < s.starts[r + 1]!; p += 1) out.push(Object.freeze({ demand: s.pairDemands[p]!, row: s.pairRows[p]! }));
  return out;
}
