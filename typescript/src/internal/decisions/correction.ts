// Correction pair traversal and rule judgment: spec/alg2/08-discovery.md §§3–5.

import { type Value } from "../../value.ts";
import { type BoundRule } from "../value/rule.ts";
import { type RuleJudgment } from "../value/judgment.ts";
import { sortPositions } from "../discover.ts";
import { openResponse } from "./response.ts";
import type { Failure, Position } from "./position.ts";

/** One visit: the reached Ref and its r × c checked positions in (role, component) order. */
export interface DiscoveryVisit {
  readonly ref: Uint8Array;
  readonly positions: readonly Position[];
}

/** The constant fallback of a rule with no tests (08 §4). */
export type Fallback = "ignore" | "dispute" | "suppress";

export interface CorrectionPair {
  readonly visit: number;
  readonly source: Uint8Array;
  readonly positions: readonly number[];
  readonly links: readonly (readonly number[])[];
}

export type CorrectionRun =
  | {
    readonly outcome: "passed";
    readonly seeds: Value;
    readonly roles: Value;
    readonly names: readonly string[];
    readonly visits: readonly DiscoveryVisit[];
    /** Pairs in order of first encounter: visit order, then demand order, then local row order. */
    readonly pairs: readonly CorrectionPair[];
    readonly fallback: Fallback;
    /** The rule and per-pair outcomes are null on a constant call. */
    readonly rule: BoundRule | null;
    readonly judgments: readonly RuleJudgment[] | null;
    readonly dispositions: readonly Fallback[] | null;
  }
  | { readonly outcome: Failure };

/** A pair under construction: its positions in order of first encounter and their links. */
export interface OpenPair {
  readonly visit: number;
  readonly source: Uint8Array;
  readonly index: Map<number, number>;
  readonly found: number[];
  readonly links: number[][];
}

export const latin1 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");

/** Group each visit by source, then authored position. Keep every local row in demand order. */
export function groupPairs(
  visit: number, base: number, positions: readonly Position[],
  pairs: OpenPair[], first?: (source: Uint8Array) => void,
): void {
  const index = new Map<string, number>(); // this visit's pairs by source; t is the visit
  for (let d = 0; d < positions.length; d += 1) {
    const p = positions[d]!;
    if (p.response === null || !p.response.ok) continue;
    const state = openResponse(p.response.response);
    const rows = state.rows;
    for (let row = 0; row < rows.length; row += 1) {
      const kept = rows[row]!;
      const at = kept.position;
      if (at === null) throw new Error("an incoming row keeps its verified position");
      const ref = state.bodies[kept.body]!.ref;
      const key = latin1(ref);
      let e = index.get(key);
      if (e === undefined) {
        e = pairs.length;
        index.set(key, e);
        const source = new Uint8Array(ref);
        pairs.push({ visit, source, index: new Map(), found: [], links: [] });
        first?.(source);
      }
      const pair = pairs[e]!;
      let o = pair.index.get(at);
      if (o === undefined) {
        o = pair.found.length;
        pair.index.set(at, o);
        pair.found.push(at);
        pair.links.push([]);
      }
      pair.links[o]!.push(base + d, row);
    }
  }
}

export function orderedPair(p: OpenPair): CorrectionPair {
  const sorted = sortPositions(p.found);
  return Object.freeze({
    visit: p.visit, source: p.source, positions: Object.freeze(sorted),
    links: Object.freeze(sorted.map((at) => Object.freeze(p.links[p.index.get(at)!]!))),
  });
}
