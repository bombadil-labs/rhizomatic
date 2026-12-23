// Checked demand handles built from passed comparisons: spec/alg2/04-coverage.md §§3–5.

import type { IndexName } from "./request.ts";
import type { Value } from "../value.ts";
import type { BoundRule } from "./value/rule.ts";
import type { RuleJudgment } from "./value/judgment.ts";
import {
  constructDemands as construct, type DemandEntry, Demands, openDemands,
} from "./demands.ts";
import type {
  CorrectionPair, CorrectionRun, EndpointRead, EndpointRun, Fallback, Position, SourceRead,
} from "./decisions.ts";
import type { StepRun } from "./sequence.ts";

export { type DemandEntry, Demands, openDemands };

/** One passed step of a sequence: its operation, slot names, Demands and the entry at each demand. */
export interface SealedStep {
  readonly mode: "probe" | "strict";
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: readonly string[];
  readonly demands: Demands;
  readonly entries: readonly number[];
}

export function stepSealer(): (step: StepRun) => SealedStep {
  const probes = new Map<number, DemandEntry>();
  const stricts = new Map<number, DemandEntry>();
  return (step) => {
    const cache = step.mode === "probe" ? probes : stricts;
    const demandEntries = step.uses.map((u) => {
      let e = cache.get(u.entry);
      if (e === undefined) {
        if (step.mode === "probe") e = Object.freeze({ mode: "probe", request: u.request, coverage: u.coverage });
        else if (u.response === null) throw new Error("a strict use holds a response");
        else e = Object.freeze({ mode: "strict", request: u.request, coverage: u.coverage, response: u.response });
        cache.set(u.entry, e);
      }
      return e;
    });
    return Object.freeze({
      mode: step.mode, index: step.index, keys: step.keys, names: step.names,
      demands: construct(Object.freeze(demandEntries)), entries: Object.freeze(step.uses.map((u) => u.entry)),
    });
  };
}

export function sharedSealer() {
  const cache = new Map<number, DemandEntry>();
  const probes = new Map<number, DemandEntry>();
  const entryOf = (number: number, p: Position): DemandEntry => {
    let e = cache.get(number);
    if (e === undefined) {
      e = strictEntry(p);
      cache.set(number, e);
    }
    return e;
  };
  return {
    entry: entryOf,
    probed(number: number): DemandEntry {
      const e = probes.get(number);
      if (e === undefined) throw new Error("an entry without a strict use was probed");
      return e;
    },
    /** One passed read or probe step, its uses in local demand order. A probe use carries only request and coverage. */
    step(step: StepRun): SealedStep {
      const demandEntries = step.uses.map((u) => {
        if (step.mode === "probe") {
          let e = probes.get(u.entry);
          if (e === undefined) {
            e = Object.freeze({ mode: "probe", request: u.request, coverage: u.coverage });
            probes.set(u.entry, e);
          }
          return e;
        }
        let e = cache.get(u.entry);
        if (e === undefined) {
          if (u.response === null) throw new Error("a strict use holds a response");
          e = Object.freeze({ mode: "strict", request: u.request, coverage: u.coverage, response: u.response });
          cache.set(u.entry, e);
        }
        return e;
      });
      return Object.freeze({
        mode: step.mode, index: step.index, keys: step.keys, names: step.names,
        demands: construct(Object.freeze(demandEntries)), entries: Object.freeze(step.uses.map((u) => u.entry)),
      });
    },
    /** One passed correction traversal, every Position numbered by its entry. */
    correction(run: CorrectionRun & { readonly endpoints: EndpointRun }, numberOf: (p: Position) => number): CorrectionComparison {
      return sealCorrection(run, (p) => entryOf(numberOf(p), p));
    },
  };
}

/** A passed correction traversal: its operands, names, visit order, decided pairs and Demands. */
export interface SealedCorrection {
  readonly seeds: Value;
  readonly roles: Value;
  readonly fallback: Fallback;
  readonly names: readonly string[];
  /** The visited Refs in visit order. */
  readonly visits: readonly Uint8Array[];
  /** The decided pairs in order of first encounter, with their occurrences and links. */
  readonly pairs: readonly CorrectionPair[];
  /** Demand (i × r + j) × c + k belongs to visit i, role j and component k. */
  readonly demands: Demands;
  /** Under a bound rule the rule, and by pair its judgment and selected disposition; otherwise null. */
  readonly rule: BoundRule | null;
  readonly judgments: readonly RuleJudgment[] | null;
  readonly dispositions: readonly Fallback[] | null;
  readonly endpoints: SealedEndpoints | null;
}

export interface SealedEndpoints {
  /** Every column name in array order, and the column positions of each slot. */
  readonly columns: readonly string[];
  readonly slots: EndpointRun["slots"];
  /** The endpoint demands in endpoint demand order: read i owns first_i..first_i + width_i. */
  readonly demands: Demands;
  readonly reads: readonly EndpointRead[];
  /** By decided pair in encounter order, four entries: each field's read in name order, or -1. */
  readonly fields: Int32Array;
  readonly sources: SealedSources;
}

export interface SealedSources {
  /** The source demands in source demand order: read i owns first_i..first_i + width_i. */
  readonly demands: Demands;
  readonly reads: readonly SourceRead[];
  /** By decided pair in encounter order, its source read. Empty unless a pointer or correlate site requires it. */
  readonly uses: Int32Array;
}

export type CorrectionComparison =
  | { readonly ok: true; readonly correction: SealedCorrection }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

function sealCorrection(run: (CorrectionRun & { readonly endpoints?: EndpointRun }) | { readonly outcome: "passed" },
  entryOf: (p: Position) => DemandEntry = strictEntry): CorrectionComparison {
  if (run.outcome !== "passed") return { ok: false, reason: run.outcome };
  if (!("visits" in run)) throw new Error("an unlabelled run returns its visits");
  const entries: DemandEntry[] = [];
  for (const v of run.visits) {
    for (const p of v.positions) entries.push(entryOf(p));
  }
  const e = run.endpoints;
  const endpoints: SealedEndpoints | null = e === undefined ? null : Object.freeze({
    columns: e.names, slots: e.slots, demands: construct(Object.freeze(e.positions.map((p) => entryOf(p)))), reads: e.reads, fields: e.fields,
    sources: Object.freeze({
      demands: construct(Object.freeze(e.sources.positions.map((p) => entryOf(p)))), reads: e.sources.reads, uses: e.sources.uses,
    }),
  });
  return { ok: true, correction: Object.freeze({
    seeds: run.seeds, roles: run.roles, fallback: run.fallback, names: run.names,
    visits: Object.freeze(run.visits.map((v) => v.ref)), pairs: run.pairs, demands: construct(Object.freeze(entries)),
    rule: run.rule, judgments: run.judgments, dispositions: run.dispositions, endpoints,
  }) };
}

function strictEntry(p: Position): DemandEntry {
  if (!p.coverage.ok || p.coverage.coverage === null || p.response === null || !p.response.ok) {
    throw new Error("a passed closure holds sealed coverage and checked responses");
  }
  return Object.freeze({ mode: "strict", request: p.request, coverage: p.coverage.coverage, response: p.response.response });
}
