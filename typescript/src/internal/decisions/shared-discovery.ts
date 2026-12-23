// Discovery step inside a shared run: spec/alg2/08-discovery.md §2 and 09-programs.md §5.

import { bindKeys } from "../request.ts";
import { type Value } from "../../value.ts";
import { citingRefs, incomingRefKeys, incomingTargetKeys, pointersKeys, seedRefs } from "../value/discovery.ts";
import { demandsPerRef, Frontier, sortPositions } from "../discover.ts";
import { openResponse } from "./response.ts";
import { type Acquirer, type BatchPart, failedAt, type Failure, type Position } from "./position.ts";
import type { DiscoveryVisit } from "./correction.ts";

/** Feed the citing Ref of each row of each individually valid incoming response, in order. */
function explore(positions: readonly Position[], frontier: Frontier): void {
  for (const p of positions) {
    if (p.response === null || !p.response.ok) continue;
    const refs = citingRefs(openResponse(p.response.response).value);
    for (const ref of refs) frontier.encounter(ref);
  }
}

export interface DiscoveryPlan {
  readonly seeds: Value;
  readonly roles: Value;
  readonly r: number;
  readonly S: readonly number[];
}

export function traverseDiscovery(
  plan: DiscoveryPlan, acq: Acquirer,
): { readonly outcome: "passed"; readonly found: readonly Uint8Array[]; readonly visits: readonly DiscoveryVisit[] } | { readonly outcome: Failure } {
  const { r, S } = plan;
  const xs = acq.x;
  const comparison = xs.comparison;
  const perVisit = r * S.length;
  const visits: DiscoveryVisit[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds), () => {
    acq.target(perVisit);
  }, xs.budget);
  let failed = false;
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    const binding = bindKeys("incoming", incomingRefKeys(plan.roles, t, xs.budget));
    if (binding === null) throw new Error("incoming keys of a Ref have an exact key schema");
    const positions = acq.ask([{ kind: "discovery", first: visits.length * perVisit, binding, keys: r, slot: S }]);
    visits.push(Object.freeze({ ref: t, positions: Object.freeze(positions) }));
    const outcome = comparison.outcome(positions);
    if (outcome === "identity-conflict") return { outcome };
    if (positions.some(failedAt)) failed = true;
    explore(positions, frontier);
  }
  if (failed || comparison.disagreement) return { outcome: "incomplete" };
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
  const { r, S } = plan;
  const w = S.length;
  const xs = acq.x;
  const comparison = xs.comparison;
  const perRef = demandsPerRef("whole-and-parts", r, w);
  const visits: PartsVisitRun[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds), () => {
    acq.target(perRef);
  }, xs.budget);
  let failed = false;
  let next = 0;
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    const first = next;
    // Batch 1: pointers at {ref = t} in S order.
    const pointersBinding = bindKeys("pointers", pointersKeys(t));
    if (pointersBinding === null) throw new Error("a pointers key has an exact key schema");
    const pointers = acq.ask([{ kind: "discovery", first, binding: pointersBinding, keys: 1, slot: S }]);
    let outcome = comparison.outcome(pointers);
    if (outcome === "identity-conflict") return { outcome };
    if (pointers.some(failedAt)) failed = true;

    // The exposed positions, then p × r × |S| more uses before any incoming question is built.
    const { exposed, contributors } = exposedOf(pointers);
    const more = exposed.length * r * w;
    acq.target(more);

    // Batch 2: incoming at Ref(t), then at Occurrence(t, i) for each exposed i in increasing order.
    const parts: BatchPart[] = [];
    for (let i = -1; i < exposed.length; i += 1) {
      const keys = incomingTargetKeys(plan.roles, t, i < 0 ? null : exposed[i]!, xs.budget);
      const binding = bindKeys("incoming", keys);
      if (binding === null) throw new Error("incoming keys of a target have an exact key schema");
      parts.push({ kind: "discovery", first: first + w + (i + 1) * r * w, binding, keys: r, slot: S });
    }
    const incoming = acq.ask(parts);
    next = first + w + (1 + exposed.length) * r * w;
    visits.push(Object.freeze({
      ref: t, first, pointers: Object.freeze(pointers), exposed: Object.freeze(exposed),
      contributors: Object.freeze(contributors.map((g) => Object.freeze(g))), incoming: Object.freeze(incoming),
    }));
    outcome = comparison.outcome(incoming);
    if (outcome === "identity-conflict") return { outcome };
    if (incoming.some(failedAt)) failed = true;
    // Only incoming rows of individually valid responses emit citations.
    explore(incoming, frontier);
  }
  if (failed || comparison.disagreement) return { outcome: "incomplete" };
  return { outcome: "passed", found: frontier.found, visits: Object.freeze(visits) };
}

function exposedOf(pointers: readonly Position[]): { exposed: number[]; contributors: number[][] } {
  const index = new Map<number, number>();
  const found: number[] = [];
  const groups: number[][] = [];
  for (let d = 0; d < pointers.length; d += 1) {
    const p = pointers[d]!;
    if (p.response === null || !p.response.ok) continue;
    const rows = openResponse(p.response.response).rows;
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
  const exposed = sortPositions(found);
  return { exposed, contributors: exposed.map((at) => groups[index.get(at)!]!) };
}
