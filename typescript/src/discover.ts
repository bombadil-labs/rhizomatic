// Who cited this assertion? One authorized whole discovery (spec/alg2/08-discovery.md §§1–2, 5 and
// 7 with 04 and 06), under the local policy of docs/alg2/3-26-whole.md. Whole-and-parts discovery
// (docs/alg2/3-27-parts.md) is a separate call; see its section below.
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

import { compareDiscovery, compareDiscoveryParts, DemandsWork, type Demands, demandAt, demandCount } from "./demands.ts";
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

// ---------------------------------------------------------------------------------------------
// Who cited this inference? Whole-and-parts discovery (spec/alg2/08-discovery.md §2 in mode
// whole-and-parts, under docs/alg2/3-27-parts.md).
//
// discoverParts takes the same operands as discover. The caller has also authorized strict
// pointers reads and the recursive disclosure of positions to every component. The preflight and
// ownership rules are those of discover. With r roles and c columns, c × (1 + r) demands are
// reserved for each Ref before it is queued, the seed product checked together; zero roles reserve
// nothing and visit nothing.
//
// At each reached Ref t, leaves included, two batches in order, each with the three passes of 3.24
// and all its questions built and sized before its first callback. First strict pointers at
// {ref = t} on every column in slot order. The distinct position values of the rows of individually
// valid pointers responses are the exposed positions, each with all its (demand, local row)
// contributors; the same position from two stores is one target. Nothing else exposes a position:
// not a witness body, a row ordinal, a role, a context or the pointer's own target. Then p × r × c
// more demands are reserved for p exposed positions, and strict incoming is asked at Ref(t), then
// at Occurrence(t, i) for each exposed i in increasing numeric order; at each target every role in
// Text order, then every column in slot order, with exactly {role, target} and no context. A
// failed or empty pointers answer exposes nothing but never removes the whole target or a
// position exposed elsewhere. Only rows of individually valid incoming responses emit citations;
// each citing Ref joins the same queue as in discover.
//
// One 3.20 comparison runs across both indexes and all visits. A known identity conflict refuses at
// once. Otherwise exploration finishes, then any failed request or disagreement gives incomplete.
// If none, 3.21 runs once over every strict demand of both indexes before any result is assembled.
//
// Visit i has c pointers demands from its first demand f_i, then demand
// f_i + c + (target × r + role) × c + component for target 0, the whole Ref, and target 1 + x for
// the exposed position at zero-based rank x in increasing numeric order. Demand numbers count both batches from zero. The
// result is the checked Set(Pointer) of the incoming hits alone, each row leading to all its
// (demand, local row) contributors in demand order. Each target leads to its pointers
// contributors, each demand back to its visit, index, target, role and component, all by direct
// access. Misuse throws TypeError, a bad inspection position RangeError, a local limit
// ExecutionLimit with no result. Host exceptions propagate unchanged.

interface PartsState {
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
  /** The response size at each demand, both indexes. */
  readonly sizes: Uint32Array;
  /** The demands with an empty response, ascending, both indexes. */
  readonly misses: Uint32Array;
  /** Visit i's demands are visitFirst[i]..visitFirst[i + 1]. */
  readonly visitFirst: Uint32Array;
  /** Visit i's targets are visitTargets[i]..visitTargets[i + 1]; the first is its whole Ref. */
  readonly visitTargets: Uint32Array;
  /** The position of each target, −1 for a whole Ref. */
  readonly targetPositions: Float64Array;
  /** Target x's pointers contributors are links targetStarts[x]..targetStarts[x + 1]. */
  readonly targetStarts: Uint32Array;
  readonly linkDemands: Uint32Array;
  readonly linkRows: Uint32Array;
  /** The visit of each demand. */
  readonly demandVisit: Uint32Array;
}

/** Fresh copies of the retained inputs and the result of a whole-and-parts discovery. */
export interface PartsFields {
  readonly seeds: Value;
  readonly roles: Value;
  /** Set({ref Ref}) of every reached Ref, seeds included. */
  readonly reached: Value;
  /** The component names in slot order. */
  readonly names: string[];
  /** The checked strict demands of both indexes in visit order: follow a demand with demandAt. */
  readonly demands: Demands;
  /** The checked Set(Pointer) of the incoming hits, usable by relational operations as it is. */
  readonly value: Value;
  readonly visits: number;
  readonly roleCount: number;
  readonly components: number;
  /** Targets over all visits: one whole Ref per visit and each exposed position. */
  readonly targets: number;
  /** The number of distinct result Pointers. */
  readonly rows: number;
  /** Incoming contributor pairs: every received incoming row exactly once. */
  readonly contributions: number;
  /** Pointers contributor pairs: every row of a valid pointers response exactly once. */
  readonly positionLinks: number;
}

/** One visit: its Ref, its first demand, its demand count and its number of targets. */
export interface PartsVisitFields {
  readonly ref: Uint8Array;
  readonly first: number;
  readonly demands: number;
  readonly targets: number;
}

/** One target of a visit: the containing Ref, null for the whole Ref or a position, and its pointers contributors. */
export interface PartsTargetFields {
  readonly ref: Uint8Array;
  readonly position: number | null;
  readonly contributors: Contribution[];
}

/** What one demand asked: its visit, index, component, and for incoming its target and role. */
export interface PartsDemandFields {
  readonly visit: number;
  readonly index: "pointers" | "incoming";
  readonly component: number;
  readonly target: number | null;
  readonly role: number | null;
  readonly rows: number;
}

export type PartsDiscoveryResult =
  | { readonly ok: true; readonly run: PartsDiscovery }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

const sealedParts = Symbol("whole-and-parts discovery");
let constructParts: (state: PartsState) => PartsDiscovery;
let openParts: (run: unknown) => PartsState;

/** One passed whole-and-parts discovery with its inputs, visits, targets, demands and links. */
export class PartsDiscovery {
  readonly #state: PartsState;
  private constructor(token: typeof sealedParts, state: PartsState) {
    if (token !== sealedParts) throw new TypeError("only discoverParts produces a PartsDiscovery");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructParts = (state) => new PartsDiscovery(sealedParts, state);
    openParts = (run) => {
      if (typeof run !== "object" || run === null || !(#state in run)) throw new TypeError("expected a PartsDiscovery from discoverParts");
      return (run as PartsDiscovery).#state;
    };
  }
}

export function isPartsDiscovery(x: unknown): x is PartsDiscovery {
  try {
    openParts(x);
    return true;
  } catch {
    return false;
  }
}

/**
 * Discovers every citation of a reached Ref or of a position exposed by a pointers answer (see the
 * section comment). Every check and column snapshot comes before the first callback.
 */
export function discoverParts(
  seeds: Value,
  roles: Value,
  at: bigint | null,
  slot: readonly Column[],
  meter: DemandsWork = new DemandsWork(),
): PartsDiscoveryResult {
  const compared = compareDiscoveryParts(seeds, roles, at, slot, meter);
  if (!compared.ok) return compared;
  const d = compared.discovery;
  const dw = DemandsWork.discoverMeter(meter);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  const r = setSize(d.roles);
  const c = d.names.length;

  // Sizes of both indexes; the incoming responses alone, by their original demand numbers.
  const count = demandCount(d.demands);
  const sizes = new Uint32Array(count);
  const demandVisit = new Uint32Array(count);
  const incoming: Value[] = [];
  const numbers: number[] = [];
  const v = d.visits.length;
  const visitFirst = new Uint32Array(v + 1);
  const visitTargets = new Uint32Array(v + 1);
  let targets = 0;
  let links = 0;
  for (let i = 0; i < v; i += 1) {
    const visit = d.visits[i]!;
    visitFirst[i] = visit.first;
    visitTargets[i] = targets;
    targets += 1 + visit.exposed.length;
    for (const g of visit.contributors) links += g.length / 2;
    for (let p = visit.first; p < visit.first + visit.count; p += 1) {
      const entry = demandAt(d.demands, p);
      if (entry.mode !== "strict") throw new Error("checked strict demands");
      const value = responseValue(entry.response).value;
      sizes[p] = setSize(value);
      demandVisit[p] = i;
      if (p >= visit.first + c) {
        incoming.push(value);
        numbers.push(p);
      }
    }
  }
  visitFirst[v] = count;
  visitTargets[v] = targets;

  const targetPositions = new Float64Array(targets);
  const targetStarts = new Uint32Array(targets + 1);
  const linkDemands = new Uint32Array(links);
  const linkRows = new Uint32Array(links);
  let x = 0;
  let w = 0;
  for (let i = 0; i < v; i += 1) {
    const visit = d.visits[i]!;
    targetPositions[x] = -1; // the whole Ref has no pointers contributors
    targetStarts[x++] = w;
    for (let e = 0; e < visit.exposed.length; e += 1) {
      targetPositions[x] = visit.exposed[e]!;
      targetStarts[x++] = w;
      const g = visit.contributors[e]!;
      for (let t = 0; t < g.length; t += 2, w += 1) {
        linkDemands[w] = g[t]!;
        linkRows[w] = g[t + 1]!;
      }
    }
  }
  targetStarts[x] = w;

  const empty = makeValue(POINTER_SET, [], vw);
  if (!empty.ok) throw new Error("Set(Pointer) is a legal type");
  const built = buildPointerUnion(empty.value, incoming, vw, dw);
  const pairDemands = built.demands;
  for (let w = 0; w < pairDemands.length; w += 1) pairDemands[w] = numbers[pairDemands[w]!]!;
  const reached = reachedRefs(d.seeds, d.found, vw, dw);

  let missCount = 0;
  for (let p = 0; p < count; p += 1) if (sizes[p] === 0) missCount += 1;
  const misses = new Uint32Array(missCount);
  for (let p = 0, t = 0; p < count; p += 1) if (sizes[p] === 0) misses[t++] = p;
  const u = built.starts.length - 1;
  const s = pairDemands.length;
  DiscoverWork.positionLinks(dw, links);
  DiscoverWork.retain(dw, missCount,
    v + c + count + missCount + (u + 1) + 2 * s + 2 * (v + 1) + targets + (targets + 1) + 2 * links + count);
  return {
    ok: true,
    run: constructParts(Object.freeze({
      seeds: d.seeds, roles: d.roles, reached, names: d.names, visits: Object.freeze(d.visits.map((x) => x.ref)), roleCount: r,
      components: c, demands: d.demands, value: built.value, starts: built.starts, pairDemands, pairRows: built.rows, sizes, misses,
      visitFirst, visitTargets, targetPositions, targetStarts, linkDemands, linkRows, demandVisit,
    })),
  };
}

/** The checked Set(Pointer) of the incoming hits. */
export function partsValue(run: PartsDiscovery): Value {
  return openParts(run).value;
}

/** Fresh copies of the retained inputs and the result. No returned array changes the run. */
export function inspectParts(run: PartsDiscovery): PartsFields {
  const s = openParts(run);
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
    targets: s.targetPositions.length,
    rows: s.starts.length - 1,
    contributions: s.pairDemands.length,
    positionLinks: s.linkDemands.length,
  };
}

/** One visit at a zero-based position in visit order: a fresh copy of its Ref, its demands and targets. */
export function partsVisit(run: PartsDiscovery, visit: number): PartsVisitFields {
  const s = openParts(run);
  const i = position(visit, s.visits.length, "a visit");
  return Object.freeze({
    ref: new Uint8Array(s.visits[i]!),
    first: s.visitFirst[i]!,
    demands: s.visitFirst[i + 1]! - s.visitFirst[i]!,
    targets: s.visitTargets[i + 1]! - s.visitTargets[i]!,
  });
}

/**
 * Target x of a visit: 0 is the whole Ref, 1 + e the e-th exposed position in increasing order.
 * A fresh copy of the containing Ref, the position and its pointers contributors in demand order.
 */
export function partsTarget(run: PartsDiscovery, visit: number, target: number): PartsTargetFields {
  const s = openParts(run);
  const i = position(visit, s.visits.length, "a visit");
  const x = s.visitTargets[i]! + position(target, s.visitTargets[i + 1]! - s.visitTargets[i]!, "a target position");
  const at = s.targetPositions[x]!;
  const contributors: Contribution[] = [];
  for (let w = s.targetStarts[x]!; w < s.targetStarts[x + 1]!; w += 1) {
    contributors.push(Object.freeze({ demand: s.linkDemands[w]!, row: s.linkRows[w]! }));
  }
  return { ref: new Uint8Array(s.visits[i]!), position: at < 0 ? null : at, contributors };
}

/** The pointers demand of a visit and component, with the size of its own response. */
export function partsPointersDemand(run: PartsDiscovery, visit: number, component: number): DiscoveryDemandLink {
  const s = openParts(run);
  const i = position(visit, s.visits.length, "a visit");
  const d = s.visitFirst[i]! + position(component, s.components, "a component position");
  return Object.freeze({ demand: d, rows: s.sizes[d]! });
}

/** The incoming demand of a visit, target, role and component, with the size of its own response. */
export function partsIncomingDemand(run: PartsDiscovery, visit: number, target: number, role: number, component: number): DiscoveryDemandLink {
  const s = openParts(run);
  const i = position(visit, s.visits.length, "a visit");
  const x = position(target, s.visitTargets[i + 1]! - s.visitTargets[i]!, "a target position");
  const j = position(role, s.roleCount, "a role position");
  const k = position(component, s.components, "a component position");
  const d = s.visitFirst[i]! + s.components + (x * s.roleCount + j) * s.components + k;
  return Object.freeze({ demand: d, rows: s.sizes[d]! });
}

/** What a demand asked, by direct access: its visit, index, component, and for incoming its target and role. */
export function partsDemand(run: PartsDiscovery, demand: number): PartsDemandFields {
  const s = openParts(run);
  const d = position(demand, s.sizes.length, "a demand");
  const i = s.demandVisit[d]!;
  const o = d - s.visitFirst[i]!;
  const c = s.components;
  if (o < c) return Object.freeze({ visit: i, index: "pointers", component: o, target: null, role: null, rows: s.sizes[d]! });
  const q = o - c;
  return Object.freeze({
    visit: i, index: "incoming", component: q % c, target: Math.floor(q / (s.roleCount * c)), role: Math.floor(q / c) % s.roleCount,
    rows: s.sizes[d]!,
  });
}

/** The completed misses of both indexes: every demand with an explicit empty response, ascending. */
export function partsMisses(run: PartsDiscovery): number[] {
  return Array.from(openParts(run).misses);
}

/** The incoming contributors of the result Pointer at a zero-based position, in ascending demand order. */
export function partsContributors(run: PartsDiscovery, row: number): Contribution[] {
  const s = openParts(run);
  const r = position(row, s.starts.length - 1, "a result position");
  const out: Contribution[] = [];
  for (let p = s.starts[r]!; p < s.starts[r + 1]!; p += 1) out.push(Object.freeze({ demand: s.pairDemands[p]!, row: s.pairRows[p]! }));
  return out;
}
