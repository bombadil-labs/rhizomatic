// Inspection of the discoveries of a calculation: spec/alg2/08-discovery.md §2.

import type { PartsState } from "../discover.ts";
import type { Value } from "../../value.ts";
import type { CheckedLink } from "../program.ts";
import {
  type BasisCalculation, type CalculationState, type DiscoveryRun, position, stateOf, strictAt,
} from "./state.ts";

// ---------------------------------------------------------------------------------------------
// Discoveries (docs/alg2/3-62-echoes.md). Discovery d's uses are first .. first + demands, local
// demand (visit × r + role) × |S| + j at use first + demand. Direct lookups; fresh copies.

/** The discoveries executed, in execution order. */
export function calculationDiscoveries(x: BasisCalculation): number { return stateOf(x).discoveries.length; }

export interface CalculationDiscoveryFields {
  readonly instance: number;
  readonly instruction: number;
  /** K then roles. */
  readonly operands: CheckedLink[];
  /** The local slot S and its projected components in slot order. */
  readonly slot: number;
  readonly components: number[];
  readonly seeds: Value;
  readonly roles: Value;
  /** Set({ref Ref}) of every Ref reached on the received rows, seeds included. */
  readonly reached: Value;
  /** The Set(Pointer) result. */
  readonly value: Value;
  readonly visits: number;
  readonly roleCount: number;
  /** Its uses are first .. first + demands. */
  readonly first: number;
  readonly demands: number;
  readonly rows: number;
  readonly contributions: number;
  /** The pinned mode (docs/alg2/3-63-inside.md) and, for whole-and-parts, its targets over all visits. */
  readonly mode: "whole" | "whole-and-parts";
  readonly targets: number;
}

function discoveryOf(x: BasisCalculation, d: number): DiscoveryRun {
  const s = stateOf(x);
  return s.discoveries[position(d, s.discoveries.length)]!;
}

export function calculationDiscovery(x: BasisCalculation, d: number): CalculationDiscoveryFields {
  const k = discoveryOf(x, d);
  return {
    instance: k.instance, instruction: k.instruction, operands: k.operands.slice(), slot: k.S, components: k.components.slice(), seeds: k.seeds,
    roles: k.roles, reached: k.reached, value: k.union.value, visits: k.visits, roleCount: k.roleCount, first: k.first,
    demands: k.sizes.length, rows: k.union.starts.length - 1, contributions: k.union.demands.length, mode: k.mode,
    targets: k.parts === null ? k.visits : k.parts.positions.length,
  };
}

/** A fresh copy of the Ref of visit v, in visit order (seeds first, in typed order). */
export function calculationDiscoveryVisit(x: BasisCalculation, d: number, v: number): Uint8Array {
  const k = discoveryOf(x, d);
  return new Uint8Array(k.order[position(v, k.visits)]!);
}

export interface CalculationDiscoveryUseFields {
  readonly discovery: number;
  readonly instance: number;
  readonly instruction: number;
  readonly slot: number;
  /** Its local demand, visit, role row, slot position and projected component. */
  readonly demand: number;
  readonly visit: number;
  readonly role: number;
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}
export function calculationDiscoveryUse(x: BasisCalculation, u: number): CalculationDiscoveryUseFields {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 4) throw new TypeError("not a discovery use: use calculationUseKind first");
  const k = s.discoveries[s.useRead[at]!]!;
  if (k.parts !== null) throw new TypeError("a use of a whole-and-parts discovery: use calculationPartsUse");
  const member = s.useMember[at]!;
  return {
    discovery: s.useRead[at]!, instance: k.instance, instruction: k.instruction, slot: k.S, demand: at - k.first, visit: s.useKey[at]!,
    // A whole discovery's union holds every local demand's response in demand order.
    role: s.useRole[at]!, member, component: k.components[member]!, entry: s.useEntry[at]!, rows: k.union.sizes[at - k.first]!,
  };
}

/** The (use, local row) contributors of result row `row` of discovery d, in use order. */
export function calculationDiscoveryContributors(x: BasisCalculation, d: number, row: number): { readonly use: number; readonly row: number }[] {
  const k = discoveryOf(x, d);
  const r = position(row, k.union.starts.length - 1);
  const out: { use: number; row: number }[] = [];
  for (let p = k.union.starts[r]!; p < k.union.starts[r + 1]!; p += 1) out.push(Object.freeze({ use: k.first + k.pairDemands[p]!, row: k.union.rows[p]! }));
  return out;
}

/** Uses with empty responses in ascending order, optionally restricted to one index. */
export function calculationDiscoveryMisses(x: BasisCalculation, d: number, index?: "pointers" | "incoming"): number[] {
  const k = discoveryOf(x, d);
  if (index === undefined) return k.misses.map((p) => k.first + p);
  if (index !== "pointers" && index !== "incoming") throw new TypeError("the index is pointers or incoming");
  if (k.byIndex === null && index === "pointers") return [];
  return (k.byIndex === null ? k.misses : k.byIndex[index]).map((p) => k.first + p);
}

// ---------------------------------------------------------------------------------------------
// Whole-and-parts discoveries (docs/alg2/3-63-inside.md). Local demand n of discovery d is use
// first + n; both batches of each visit count in visit order. Direct lookups over the stored
// ranges; fresh copies. A whole discovery throws TypeError; −0 or another position outside its
// list RangeError.

function partsRun(x: BasisCalculation, d: number): { k: DiscoveryRun; p: PartsState } {
  const s = stateOf(x);
  const k = s.discoveries[strictAt(d, s.discoveries.length)]!;
  if (k.parts === null) throw new TypeError("a whole discovery: use the calculationDiscovery accessors");
  return { k, p: k.parts };
}

export interface CalculationPartsVisitFields {
  readonly visit: number;
  readonly ref: Uint8Array;
  /** The use of its first pointers demand, its demand count and its target count. */
  readonly first: number;
  readonly demands: number;
  readonly targets: number;
}

/** Visit v of whole-and-parts discovery d. */
export function calculationPartsVisit(x: BasisCalculation, d: number, v: number): CalculationPartsVisitFields {
  const { k, p } = partsRun(x, d);
  const at = strictAt(v, k.visits);
  return {
    visit: at, ref: new Uint8Array(k.order[at]!), first: k.first + p.visitStarts[at]!, demands: p.visitStarts[at + 1]! - p.visitStarts[at]!,
    targets: p.targetStarts[at + 1]! - p.targetStarts[at]!,
  };
}

export interface CalculationPartsTargetFields {
  readonly visit: number;
  readonly target: number;
  /** The claimed position, exact; null for the whole Ref. */
  readonly position: bigint | null;
  /** Every exposing (pointers use, local row), in slot then row order. */
  readonly contributors: { readonly use: number; readonly row: number }[];
  /** The use of its first role and first component. */
  readonly first: number;
}

function partsTargetFields(k: DiscoveryRun, p: PartsState, v: number, t: number): CalculationPartsTargetFields {
  const g = p.targetStarts[v]! + t;
  const contributors: { use: number; row: number }[] = [];
  for (let i = p.exposeStarts[g]!; i < p.exposeStarts[g + 1]!; i += 1) contributors.push(Object.freeze({ use: k.first + p.exposeDemands[i]!, row: p.exposeRows[i]! }));
  const w = k.components.length;
  return { visit: v, target: t, position: p.positions[g]!, contributors, first: k.first + p.visitStarts[v]! + w + t * k.roleCount * w };
}

/** Target t of visit v: 0 is the whole Ref, 1 + e the e-th distinct claimed position in increasing order. */
export function calculationPartsTarget(x: BasisCalculation, d: number, v: number, t: number): CalculationPartsTargetFields {
  const { k, p } = partsRun(x, d);
  const at = strictAt(v, k.visits);
  return partsTargetFields(k, p, at, strictAt(t, p.targetStarts[at + 1]! - p.targetStarts[at]!));
}

export interface CalculationPartsUseFields {
  readonly discovery: number;
  readonly use: number;
  readonly demand: number;
  readonly index: "pointers" | "incoming";
  readonly visit: number;
  /** For incoming: the visit's target and its position (null for the whole Ref) and the typed role position. Null for pointers. */
  readonly target: number | null;
  readonly position: bigint | null;
  readonly role: number | null;
  /** The slot position and projected component. */
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}

function partsUseFields(s: CalculationState, dIndex: number, k: DiscoveryRun, p: PartsState, n: number): CalculationPartsUseFields {
  const w = k.components.length;
  const v = p.demandVisit[n]!;
  const offset = n - p.visitStarts[v]!;
  const use = k.first + n;
  const common = { discovery: dIndex, use, demand: n, visit: v, entry: s.useEntry[use]!, rows: k.sizes[n]! };
  if (offset < w) return { ...common, index: "pointers", target: null, position: null, role: null, member: offset, component: k.components[offset]! };
  const o = offset - w;
  const member = o % w;
  const tr = (o - member) / w;
  const role = tr % k.roleCount;
  const target = (tr - role) / k.roleCount;
  return { ...common, index: "incoming", target, position: p.positions[p.targetStarts[v]! + target]!, role, member, component: k.components[member]! };
}

/** Use u of a whole-and-parts discovery. Any other use throws TypeError. */
export function calculationPartsUse(x: BasisCalculation, u: number): CalculationPartsUseFields {
  const s = stateOf(x);
  const at = strictAt(u, s.useEntry.length);
  if (s.useKind[at] !== 4) throw new TypeError("not a discovery use: use calculationUseKind first");
  const dIndex = s.useRead[at]!;
  const k = s.discoveries[dIndex]!;
  if (k.parts === null) throw new TypeError("a use of a whole discovery: use calculationDiscoveryUse");
  return partsUseFields(s, dIndex, k, k.parts, at - k.first);
}

/** The pointers use of visit v at slot position j. */
export function calculationPartsPointers(x: BasisCalculation, d: number, v: number, j: number): CalculationPartsUseFields {
  const { k, p } = partsRun(x, d);
  const at = strictAt(v, k.visits);
  const m = strictAt(j, k.components.length);
  return partsUseFields(stateOf(x), d, k, p, p.visitStarts[at]! + m);
}

/** The incoming use of visit v, target t, typed role position i and slot position j. */
export function calculationPartsIncoming(x: BasisCalculation, d: number, v: number, t: number, i: number, j: number): CalculationPartsUseFields {
  const { k, p } = partsRun(x, d);
  const at = strictAt(v, k.visits);
  const tt = strictAt(t, p.targetStarts[at + 1]! - p.targetStarts[at]!);
  const ii = strictAt(i, k.roleCount);
  const w = k.components.length;
  const m = strictAt(j, w);
  return partsUseFields(stateOf(x), d, k, p, p.visitStarts[at]! + w + (tt * k.roleCount + ii) * w + m);
}

/** The target exposed by row `row` of a pointers use. An incoming use throws RangeError. */
export function calculationPartsExposed(x: BasisCalculation, u: number, row: number): CalculationPartsTargetFields {
  const f = calculationPartsUse(x, u);
  if (f.index !== "pointers") throw new RangeError("an incoming use exposes no position");
  const { k, p } = partsRun(x, f.discovery);
  const kk = f.visit * k.components.length + f.member;
  const r = strictAt(row, p.rowStarts[kk + 1]! - p.rowStarts[kk]!);
  return partsTargetFields(k, p, f.visit, p.rowTargets[p.rowStarts[kk]! + r]! - p.targetStarts[f.visit]!);
}
