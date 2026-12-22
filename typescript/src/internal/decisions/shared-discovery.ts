// Discovery as one step of a run of reads and corrections: spec/alg2/08-discovery.md §2 and
// 09-programs.md §5.

import { bindKeys } from "../../request.ts";
import { type Value } from "../../value.ts";
import { incomingRefKeys, incomingTargetKeys, pointersKeys, seedRefs } from "../value/discovery.ts";
import { demandsPerRef, Frontier, sortPositions } from "../discover.ts";
import { DiscoverWork } from "../discover-work.ts";
import { ResponseWork } from "../response.ts";
import { openResponse } from "./response.ts";
import { failedAt, type Failure, type Position } from "./position.ts";
import { type DiscoveryVisit, explore } from "./discovery.ts";
import type { Acquirer, BatchPart } from "../decisions.ts";

/** One discovery of a program run (docs/alg2/3-62-echoes.md): its checked operands and slot S of table positions. */
export interface DiscoveryPlan {
  readonly seeds: Value;
  readonly roles: Value;
  readonly r: number;
  readonly S: readonly number[];
  /** The traversal meter of this discovery. */
  readonly dw: DiscoverWork;
}

/**
 * Whole discovery as one step of a run of reads, discoveries and corrections
 * (docs/alg2/3-62-echoes.md, "One program instruction" 3–5). The seeds are queued in typed order,
 * marked on entry; their uses are the caller's, reserved before this call. With zero roles nothing
 * is visited. At each reached t, in visit order, one batch of incoming questions in role order then
 * S order, numbered from visit × r × |S|; each newly encountered citing Ref reserves r × |S| logical
 * uses before it is queued. Each individually valid response in demand order and each of its rows
 * in typed order can reach its citing Ref; a failed component adds nothing and never stops other
 * branches. At the end of a batch a known identity conflict wins; otherwise the walk completes and
 * then any failed request or inventory disagreement refuses incomplete. The implied-row check is
 * the caller's.
 */
export function traverseDiscovery(
  plan: DiscoveryPlan, acq: Acquirer,
): { readonly outcome: "passed"; readonly found: readonly Uint8Array[]; readonly visits: readonly DiscoveryVisit[] } | { readonly outcome: Failure } {
  const { r, S, dw } = plan;
  const xs = acq.x;
  const comparison = xs.comparison;
  const vw = ResponseWork.valueMeter(xs.rw);
  const perVisit = r * S.length;
  const visits: DiscoveryVisit[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds, vw), () => {
    acq.target(perVisit);
    DiscoverWork.reserve(dw, perVisit);
  }, dw);
  let failed = false;
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    DiscoverWork.visit(dw);
    const binding = bindKeys("incoming", incomingRefKeys(plan.roles, t, vw), vw);
    if (binding === null) throw new Error("incoming keys of a Ref have an exact key schema");
    const positions = acq.ask([{ kind: "discovery", first: visits.length * perVisit, binding, keys: r, slot: S, dw }]);
    visits.push(Object.freeze({ ref: t, positions: Object.freeze(positions) }));
    const outcome = comparison.outcome(positions);
    if (outcome === "identity-conflict") {
      DiscoverWork.refuse(dw);
      return { outcome };
    }
    if (positions.some(failedAt)) failed = true;
    explore(xs, positions, frontier);
  }
  if (failed || comparison.disagreement) {
    DiscoverWork.refuse(dw);
    return { outcome: "incomplete" };
  }
  return { outcome: "passed", found: frontier.found, visits: Object.freeze(visits) };
}

/**
 * One visit of a whole-and-parts discovery of a program run (docs/alg2/3-63-inside.md): the
 * reached Ref; its |S| pointers positions in slot order; the distinct exposed positions in
 * increasing numeric order, each with its (slot position, local row) contributors in slot then
 * row order; then its (1 + p) × r × |S| incoming positions in (target, role, component) order.
 */
export interface PartsVisitRun {
  readonly ref: Uint8Array;
  /** The local demand of this visit's first pointers question. */
  readonly first: number;
  readonly pointers: readonly Position[];
  readonly exposed: readonly number[];
  /** Per exposed position: slot position and local row pairs, flat. */
  readonly contributors: readonly (readonly number[])[];
  readonly incoming: readonly Position[];
}

/**
 * Whole-and-parts discovery as one step of a run of reads, discoveries and corrections
 * (docs/alg2/3-63-inside.md, "A second source of questions" 3–6, with 3.27 §§2–6). The seeds are
 * queued in typed order; their (1 + r) × |S| uses each are the caller's, reserved before this call.
 * With zero roles nothing is visited. At each reached t two batches: strict pointers at {ref = t}
 * in S order, then, after reserving p × r × |S| more uses for the p distinct exposed positions,
 * strict incoming at Ref(t) and at Occurrence(t, i) for each exposed i in increasing order, every
 * role in typed order and every component of S at each target. Local demands count both batches
 * from zero in visit order. Only incoming rows of individually valid responses reach their citing
 * Refs; each new one reserves (1 + r) × |S| uses before it is queued. A known identity conflict at
 * the end of either batch wins; otherwise the walk completes and then any failed request or
 * inventory disagreement refuses incomplete. The implied-row check is the caller's.
 */
export function traverseDiscoveryParts(
  plan: DiscoveryPlan, acq: Acquirer,
): { readonly outcome: "passed"; readonly found: readonly Uint8Array[]; readonly visits: readonly PartsVisitRun[] } | { readonly outcome: Failure } {
  const { r, S, dw } = plan;
  const w = S.length;
  const xs = acq.x;
  const comparison = xs.comparison;
  const vw = ResponseWork.valueMeter(xs.rw);
  const perRef = demandsPerRef("whole-and-parts", r, w);
  const visits: PartsVisitRun[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds, vw), () => {
    acq.target(perRef);
    DiscoverWork.reserve(dw, perRef);
  }, dw);
  let failed = false;
  let next = 0;
  const refuse = (outcome: Failure) => {
    DiscoverWork.refuse(dw);
    return { outcome };
  };
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    DiscoverWork.visit(dw);
    const first = next;
    // Batch 1: pointers at {ref = t} in S order.
    const pointersBinding = bindKeys("pointers", pointersKeys(t, vw), vw);
    if (pointersBinding === null) throw new Error("a pointers key has an exact key schema");
    const pointers = acq.ask([{ kind: "discovery", first, binding: pointersBinding, keys: 1, slot: S, dw }]);
    let outcome = comparison.outcome(pointers);
    if (outcome === "identity-conflict") return refuse(outcome);
    if (pointers.some(failedAt)) failed = true;

    // The exposed positions, then p × r × |S| more uses before any incoming question is built.
    const { exposed, contributors } = exposedOf(dw, pointers);
    const more = exposed.length * r * w;
    acq.target(more);
    DiscoverWork.reserve(dw, more);

    // Batch 2: incoming at Ref(t), then at Occurrence(t, i) for each exposed i in increasing order.
    const parts: BatchPart[] = [];
    for (let i = -1; i < exposed.length; i += 1) {
      const keys = incomingTargetKeys(plan.roles, t, i < 0 ? null : exposed[i]!, vw);
      const binding = bindKeys("incoming", keys, vw);
      if (binding === null) throw new Error("incoming keys of a target have an exact key schema");
      parts.push({ kind: "discovery", first: first + w + (i + 1) * r * w, binding, keys: r, slot: S, dw });
    }
    const incoming = acq.ask(parts);
    next = first + w + (1 + exposed.length) * r * w;
    visits.push(Object.freeze({
      ref: t, first, pointers: Object.freeze(pointers), exposed: Object.freeze(exposed),
      contributors: Object.freeze(contributors.map((g) => Object.freeze(g))), incoming: Object.freeze(incoming),
    }));
    outcome = comparison.outcome(incoming);
    if (outcome === "identity-conflict") return refuse(outcome);
    if (incoming.some(failedAt)) failed = true;
    // Only incoming rows of individually valid responses emit citations.
    explore(xs, incoming, frontier);
  }
  if (failed || comparison.disagreement) return refuse("incomplete");
  return { outcome: "passed", found: frontier.found, visits: Object.freeze(visits) };
}

/**
 * The distinct positions of the individually valid pointers responses of one visit, each with its
 * (slot position, local row) contributors in slot then row order (3.27 §3). Only the verified
 * position of each kept 3.19 row is read: one map probe per received row, then one merge sort of
 * the distinct positions.
 */
function exposedOf(dw: DiscoverWork, pointers: readonly Position[]): { exposed: number[]; contributors: number[][] } {
  const index = new Map<number, number>();
  const found: number[] = [];
  const groups: number[][] = [];
  for (let d = 0; d < pointers.length; d += 1) {
    const p = pointers[d]!;
    if (p.response === null || !p.response.ok) continue;
    const rows = openResponse(p.response.response).rows;
    DiscoverWork.pointerRows(dw, rows.length);
    for (let row = 0; row < rows.length; row += 1) {
      const at = rows[row]!.position;
      if (at === null) throw new Error("a pointers row keeps its verified position");
      let g = index.get(at);
      if (g === undefined) {
        g = found.length;
        index.set(at, g);
        found.push(at);
        groups.push([]);
      }
      groups[g]!.push(d, row);
    }
  }
  const exposed = sortPositions(found, dw);
  DiscoverWork.positions(dw, exposed.length);
  return { exposed, contributors: exposed.map((at) => groups[index.get(at)!]!) };
}
