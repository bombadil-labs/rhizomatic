// Discovery step inside a shared run: spec/alg2/08-discovery.md §2 and 09-programs.md §5.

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

export interface DiscoveryPlan {
  readonly seeds: Value;
  readonly roles: Value;
  readonly r: number;
  readonly S: readonly number[];
  readonly dw: DiscoverWork;
}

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
