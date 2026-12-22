// The visits of discovery over a queue of reached Refs: spec/alg2/08-discovery.md §2.

import { askAnswer, askPins } from "../acquire.ts";
import {
  bindKeys, buildQuestion, type KeyBinding, MAX_REQUEST_OCTETS, questionOctets, type Request,
} from "../../request.ts";
import { ExecutionLimit } from "../../restricted.ts";
import { type Value } from "../../value.ts";
import { citingRefs, incomingRefKeys, seedRefs } from "../value/discovery.ts";
import { Frontier, type prepareDiscovery, sortPositions } from "../discover.ts";
import { DiscoverWork } from "../discover-work.ts";
import type { Entry } from "../coverage.ts";
import { ResponseWork, type Supplied } from "../response.ts";
import { type Limits, LIMITS } from "../totals.ts";
import { type IndividualResponse, openResponse, runImplied } from "./response.ts";
import { checkAt, decideAt, type Failure, type Position } from "./position.ts";
import type { Acquirer } from "../decisions.ts";

type Traverse = Acquirer["x"];

// Discovery (3.26 whole, 3.27 whole-and-parts): one instruction over a queue of reached Refs.

/** One visit: the reached Ref and its r × c checked positions in (role, component) order. */
export interface DiscoveryVisit {
  readonly ref: Uint8Array;
  readonly positions: readonly Position[];
}

export type DiscoveryRun =
  | {
    readonly outcome: "passed";
    readonly seeds: Value;
    readonly roles: Value;
    readonly names: readonly string[];
    readonly found: readonly Uint8Array[];
    readonly visits: readonly DiscoveryVisit[];
  }
  | { readonly outcome: Failure };

export function boundsOf(limits: Limits): Limits {
  const bounds = { ...LIMITS };
  for (const k of Object.keys(LIMITS) as (keyof Limits)[]) {
    const n = limits[k];
    if (!Number.isInteger(n) || n < 0 || n > LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    bounds[k] = n;
  }
  return bounds;
}

/**
 * The questions of one batch in demand order, with the slot column of each and the meter that
 * counts its pin and answer calls: one batch of 3.36 mixes endpoint and source questions.
 */
export interface Batch {
  readonly questions: Request[];
  readonly columns: number[];
  readonly meters: DiscoverWork[];
}
export const newBatch = (): Batch => ({ questions: [], columns: [], meters: [] });

/**
 * Size, charge and build q for every key of the binding in key order, then every column in slot
 * order, appending to the batch. No callback runs here.
 */
export function buildBatch(x: Traverse, binding: KeyBinding, keys: number, out: Batch): void {
  for (let j = 0; j < keys; j += 1) {
    for (let k = 0; k < x.c; k += 1) {
      const octets = questionOctets(x.prefixes[k]!, binding, j, x.requests);
      if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
      x.totals.octets(octets);
      out.questions.push(buildQuestion(x.prefixes[k]!, binding, j, x.requests));
      out.columns.push(k);
      out.meters.push(x.dw);
      DiscoverWork.question(x.dw, octets);
    }
  }
}

/**
 * The three passes of 3.24 over one batch of already built questions: all pins, then all
 * answers, then evidence and the 3.19 check in demand order, each use entering the comparison.
 */
export function askBatch(x: Traverse, batch: Batch): Position[] {
  const { questions, columns } = batch;
  const rosters: Entry[][] = [];
  for (let d = 0; d < questions.length; d += 1) {
    DiscoverWork.pin(batch.meters[d]!);
    rosters.push(askPins(x.routes[columns[d]!]!.pins, questions[d]!, x.work, x.totals));
  }
  const supplied: Supplied[] = [];
  for (let d = 0; d < questions.length; d += 1) {
    const answer = x.routes[columns[d]!]!.answer;
    if (answer === null) throw new Error("a discovery column has an answer function");
    DiscoverWork.answer(batch.meters[d]!);
    supplied.push(askAnswer(answer, questions[d]!, x.work, x.rw, x.totals));
  }
  const positions: Position[] = [];
  for (let d = 0; d < questions.length; d += 1) {
    const decided = decideAt(questions[d]!, rosters[d]!, x.routes[columns[d]!]!.lookup, x.cw, null, x.totals);
    const strict = checkAt(questions[d]!, decided.coverage, supplied[d]!, x.rw);
    x.comparison.encounter(decided.encountered);
    x.comparison.encounter(strict.accepted);
    x.comparison.inventory(questions[d]!, decided.coverage);
    positions.push(Object.freeze({ mode: "strict", request: questions[d]!, coverage: decided.coverage, response: strict.response }));
  }
  return positions;
}

/** Feed the citing Ref of each row of each individually valid incoming response, in order. */
export function explore(x: Traverse, positions: readonly Position[], frontier: Frontier): void {
  const vw = ResponseWork.valueMeter(x.rw);
  for (const p of positions) {
    if (p.response === null || !p.response.ok) continue;
    const refs = citingRefs(openResponse(p.response.response).value, vw);
    DiscoverWork.receive(x.dw, refs.length);
    for (const ref of refs) frontier.encounter(ref);
  }
}

/** 3.21 once over every strict demand of the closure, skipped for none. */
export function closureRows(x: Traverse, positions: readonly Position[]): boolean {
  const strict: { request: Request; response: IndividualResponse }[] = [];
  for (const p of positions) {
    if (p.response === null || !p.response.ok) throw new Error("a passed closure holds checked responses");
    strict.push({ request: p.request, response: p.response.response });
  }
  if (strict.length === 0) return true;
  DiscoverWork.rowCheck(x.dw, strict.length);
  return runImplied(strict, DiscoverWork.impliedMeter(x.dw));
}

/**
 * Whole discovery and constant corrections ask the same incoming questions at each visit.
 * Only the treatment of individually valid rows differs. Keep the comparison, reservations
 * and single implied-row check together. This private step never seals its visits.
 */
export function walkWhole(
  plan: ReturnType<typeof prepareDiscovery>,
  x: Traverse,
  onRows: (x: Traverse, positions: readonly Position[], frontier: Frontier, visit: number) => void,
): DiscoveryRun {
  const { r, c, totals } = plan;
  const { dw } = x;
  const vw = ResponseWork.valueMeter(x.rw);
  const refuse = (outcome: Failure) => {
    DiscoverWork.refuse(dw);
    return { outcome };
  };

  // Zero roles or zero seeds: no visits and no requests. The seeds are the reached set.
  const visits: DiscoveryVisit[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds, vw), () => {
    totals.demands(r * c);
    DiscoverWork.reserve(dw, r * c);
  }, dw);
  let failed = false;
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    DiscoverWork.visit(dw);
    // Every q of this Ref, sized and built before its first callback: role order, then slot order.
    const binding = bindKeys("incoming", incomingRefKeys(plan.roles, t, vw), vw);
    if (binding === null) throw new Error("incoming keys of a Ref have an exact key schema");
    const batch = newBatch();
    buildBatch(x, binding, r, batch);
    // The three passes of 3.24 for this Ref, each in demand order.
    const positions = askBatch(x, batch);
    visits.push(Object.freeze({ ref: t, positions: Object.freeze(positions) }));

    // A known identity conflict refuses at once. Any other failure waits for the whole closure.
    const outcome = x.comparison.outcome(positions);
    if (outcome === "identity-conflict") return refuse(outcome);
    if (outcome === "incomplete") failed = true;

    // Each individually valid response in demand order, each row in typed order.
    onRows(x, positions, frontier, visits.length - 1);
  }
  if (failed || x.comparison.disagreement) return refuse("incomplete");

  // 3.21 once over the whole closure, before any result is assembled.
  if (!closureRows(x, visits.flatMap((v) => v.positions))) return refuse("incomplete");

  return { outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, found: frontier.found, visits: Object.freeze(visits) };
}

/**
 * One visit in whole-and-parts mode (3.27): the reached Ref; its c pointers positions, then its
 * (1 + p) × r × c incoming positions in (target, role, component) order; the distinct exposed
 * positions in increasing numeric order; and for each the pointers contributors (demand within
 * this visit, local row) in demand then row order.
 */
export interface PartsVisit {
  readonly ref: Uint8Array;
  readonly positions: readonly Position[];
  readonly exposed: readonly number[];
  readonly contributors: readonly (readonly number[])[];
}

export type PartsRun =
  | {
    readonly outcome: "passed";
    readonly seeds: Value;
    readonly roles: Value;
    readonly names: readonly string[];
    readonly found: readonly Uint8Array[];
    readonly visits: readonly PartsVisit[];
  }
  | { readonly outcome: Failure };

/**
 * The distinct positions of the individually valid pointers responses of one visit, each with all
 * its (demand, local row) contributors in demand then row order (3.27 §3). Only the verified
 * position of each kept 3.19 row is read: no body is inspected, copied or decoded again.
 */
export function exposedPositions(x: Traverse, pointers: readonly Position[]): { exposed: number[]; contributors: number[][] } {
  const index = new Map<number, number>();
  const found: number[] = [];
  const groups: number[][] = [];
  for (let d = 0; d < pointers.length; d += 1) {
    const p = pointers[d]!;
    if (p.response === null || !p.response.ok) continue;
    const rows = openResponse(p.response.response).rows;
    DiscoverWork.pointerRows(x.dw, rows.length);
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
  const exposed = sortPositions(found, x.dw);
  DiscoverWork.positions(x.dw, exposed.length);
  return { exposed, contributors: exposed.map((at) => groups[index.get(at)!]!) };
}
