// Identity and inventory across demands: the comparisons of spec/alg2/04-coverage.md §4 over a
// fixed sequence of already demanded component requests, with 06 §4, under the local policy of
// docs/alg2/3-20-demands.md.
//
// compareDemands takes, for each position, the mode probe or strict, the caller's expected
// checked q, its independently chosen roster with observation pins and the lookup for that
// demand. A strict demand also supplies its own standalone response or an explicit null and its
// candidate assertion bytes. Each position gets the 3.18 decision with its own traversal, and a
// strict position the 3.19 check over its own candidates. Then every encountered body is compared
// across all uses, failed requests included, and the inventory qualifications of all established
// decisions. Nothing here makes a request beyond the 3.18 lookups, resolves a target, follows a
// list across demands or infers a row. Success establishes neither a successful instruction nor
// consistency of the returned rows.
//
// checkImplied (3.21, docs/alg2/3-21-implied.md) then takes one genuine passed Demands and checks
// the returned rows against each other within each scope: every row implied by a supporting body
// or a verified proof must be present. It returns the same Demands handle on success, so the type
// of a handle never shows whether that check ran.
//
// A semantic refusal is a returned reason with no results, partial evidence or position. Forged
// handles and malformed host inputs throw TypeError. A local limit throws ExecutionLimit with no
// result. Provider exceptions and unsupported routes propagate unchanged as host failures.

import type { Coverage } from "./coverage.ts";
import type { Request } from "./request.ts";
import type { IndividualResponse } from "./response.ts";
import type { Acquisition } from "./internal/acquire.ts";
import {
  runAcquisition, runCorrect, runDiscover, runDiscoverParts, runEndpoints, runFollow, runImplied, runJoint, runSequence,
  type CorrectionPair, type CorrectionRun, type EndpointRead, type EndpointRun, type Fallback, type Joint, type Position,
  type SourceRead,
} from "./internal/decisions.ts";
import { DemandsWork, type Demand } from "./internal/demands.ts";
import { requireProgramKey } from "./internal/program.ts";
import { requireSharedKey } from "./internal/shared.ts";
import type { StepRun } from "./internal/sequence.ts";
import type { IndexName } from "./request.ts";
import type { BoundRule, RuleJudgment, Value } from "./value.ts";

export { ImpliedWork } from "./internal/implied.ts";
export {
  DemandsWork, LIMITS as DEMAND_LIMITS,
  type Demand, type ProbeDemand, type StrictDemand, type Limits as DemandLimits,
} from "./internal/demands.ts";

/** The individual results at one position. Handles are immutable and need no recheck. */
export type DemandEntry =
  | { readonly mode: "probe"; readonly request: Request; readonly coverage: Coverage }
  | { readonly mode: "strict"; readonly request: Request; readonly coverage: Coverage; readonly response: IndividualResponse };

export type DemandsResult =
  | { readonly ok: true; readonly demands: Demands }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

const sealed = Symbol("compared demands");
let construct: (entries: readonly DemandEntry[]) => Demands;
let open: (demands: unknown) => readonly DemandEntry[];

/** The individual results of a passed comparison, by position. */
export class Demands {
  readonly #entries: readonly DemandEntry[];
  private constructor(token: typeof sealed, entries: readonly DemandEntry[]) {
    if (token !== sealed) throw new TypeError("only compareDemands produces Demands");
    this.#entries = entries;
    Object.freeze(this);
  }
  static {
    construct = (entries) => new Demands(sealed, entries);
    open = (demands) => {
      if (typeof demands !== "object" || demands === null || !(#entries in demands)) {
        throw new TypeError("expected Demands from compareDemands");
      }
      return (demands as Demands).#entries;
    };
  }
}

export function isDemands(x: unknown): x is Demands {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

/**
 * Compares the demands in input order (see the module comment). Returns only
 * `identity-conflict` if any conflict was encountered, otherwise only `incomplete` for any failed
 * individual demand or inventory disagreement.
 */
export function compareDemands(demands: readonly Demand[], meter: DemandsWork = new DemandsWork()): DemandsResult {
  return seal(runJoint(demands, meter));
}

/** Acquire and compare under one set of limits. Only a successful comparison keeps names. */
export function compareAcquisition(input: Acquisition, meter: DemandsWork) {
  const { names, joint } = runAcquisition(input, meter);
  const result = seal(joint);
  return result.ok ? { ...result, names } : result;
}

/** One passed step of a sequence: its operation, slot names, Demands and the entry at each demand. */
export interface SealedStep {
  readonly mode: "probe" | "strict";
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: readonly string[];
  readonly demands: Demands;
  readonly entries: readonly number[];
}

/**
 * Seals passed steps of one call into genuine Demands. A probe use carries only the request and
 * coverage of its entry, even after a strict use; a strict use also its response. Entries used
 * again share one DemandEntry across steps.
 */
function stepSealer(): (step: StepRun) => SealedStep {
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

/** Only the program runner can seal steps incrementally. */
export function programStepSealer(key: unknown): (step: StepRun) => SealedStep {
  requireProgramKey(key);
  return stepSealer();
}

/**
 * The sealer of one run of supplied reads and corrections (docs/alg2/3-45-shared-evidence.md). Each
 * distinct entry gets one DemandEntry, shared by every read and correction demand that uses it.
 * Only that runner holds the key.
 */
export function sharedSealer(key: unknown) {
  requireSharedKey(key);
  const cache = new Map<number, DemandEntry>();
  /** The probe DemandEntry of each entry with a probe use (docs/alg2/3-64-ready.md): request and coverage only. */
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
    /** The one DemandEntry of an entry, from its checked Position on first sealing. */
    entry: entryOf,
    /** The probe DemandEntry of an entry that some probe step sealed. */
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
      return sealCorrection(run, (p) => entryOf(numberOf(p), p), true);
    },
  };
}

export type SequenceComparison =
  | { readonly ok: true; readonly entries: number; readonly steps: readonly SealedStep[] }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete"; readonly step: number };

/**
 * Acquire and compare a fixed sequence under one set of limits (docs/alg2/3-25-reuse.md). Each
 * passed step becomes a genuine Demands in its own demand order. A probe use carries only the
 * request and coverage of its entry, even after a strict use; a strict use also its response.
 */
export function compareSequence(at: bigint | null, columns: unknown, steps: unknown, meter: DemandsWork): SequenceComparison {
  const run = runSequence(at, columns, steps, meter);
  if (run.outcome !== "passed") return { ok: false, reason: run.outcome, step: run.step };
  if (!("steps" in run)) throw new Error("an unlabelled run returns its steps");
  return { ok: true, entries: run.entries, steps: Object.freeze(run.steps.map(stepSealer())) };
}

/** A passed whole discovery: its operands, names, visit order and Demands in visit order. */
export interface SealedDiscovery {
  readonly seeds: Value;
  readonly roles: Value;
  readonly names: readonly string[];
  /** The Refs reached beyond the seeds, in order of first encounter. */
  readonly found: readonly Uint8Array[];
  /** The visited Refs in visit order. */
  readonly visits: readonly Uint8Array[];
  /** Demand (i × r + j) × c + k belongs to visit i, role j and component k. */
  readonly demands: Demands;
}

export type DiscoveryComparison =
  | { readonly ok: true; readonly discovery: SealedDiscovery }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

/**
 * Acquire and compare one whole discovery under one set of limits (docs/alg2/3-26-whole.md).
 * Only a passed closure becomes a genuine Demands, every position a strict demand.
 */
export function compareDiscovery(seeds: unknown, roles: unknown, at: unknown, slot: unknown, meter: DemandsWork): DiscoveryComparison {
  const run = runDiscover(seeds, roles, at, slot, meter);
  if (run.outcome !== "passed") return { ok: false, reason: run.outcome };
  if (!("visits" in run)) throw new Error("an unlabelled run returns its visits");
  const entries: DemandEntry[] = [];
  for (const v of run.visits) {
    for (const p of v.positions) entries.push(strictEntry(p));
  }
  return {
    ok: true,
    discovery: Object.freeze({
      seeds: run.seeds, roles: run.roles, names: run.names, found: run.found,
      visits: Object.freeze(run.visits.map((v) => v.ref)), demands: construct(Object.freeze(entries)),
    }),
  };
}

/** A passed whole-and-parts discovery: its operands, names, visit order, visits and Demands. */
export interface SealedPartsDiscovery {
  readonly seeds: Value;
  readonly roles: Value;
  readonly names: readonly string[];
  /** The Refs reached beyond the seeds, in order of first encounter. */
  readonly found: readonly Uint8Array[];
  /**
   * Each visit in visit order: its Ref, its first demand, its demand count, its exposed positions
   * in increasing order and the pointers contributors of each, as (demand, local row) pairs
   * flattened, numbered among all demands of the run.
   */
  readonly visits: readonly {
    readonly ref: Uint8Array;
    readonly first: number;
    readonly count: number;
    readonly exposed: readonly number[];
    readonly contributors: readonly (readonly number[])[];
  }[];
  /** The checked strict demands of both batches in visit order. */
  readonly demands: Demands;
}

export type PartsComparison =
  | { readonly ok: true; readonly discovery: SealedPartsDiscovery }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

/**
 * Acquire and compare one whole-and-parts discovery under one set of limits
 * (docs/alg2/3-27-parts.md). Only a passed closure becomes a genuine Demands, every position a
 * strict demand, the pointers and incoming batches of each visit in that order.
 */
export function compareDiscoveryParts(seeds: unknown, roles: unknown, at: unknown, slot: unknown, meter: DemandsWork): PartsComparison {
  const run = runDiscoverParts(seeds, roles, at, slot, meter);
  if (run.outcome !== "passed") return { ok: false, reason: run.outcome };
  if (!("visits" in run)) throw new Error("an unlabelled run returns its visits");
  const entries: DemandEntry[] = [];
  const visits: SealedPartsDiscovery["visits"][number][] = [];
  for (const v of run.visits) {
    const first = entries.length;
    for (const p of v.positions) entries.push(strictEntry(p));
    visits.push(Object.freeze({
      ref: v.ref, first, count: v.positions.length, exposed: v.exposed,
      contributors: Object.freeze(v.contributors.map((g) => Object.freeze(g.map((x, i) => (i % 2 === 0 ? first + x : x))))),
    }));
  }
  return {
    ok: true,
    discovery: Object.freeze({
      seeds: run.seeds, roles: run.roles, names: run.names, found: run.found, visits: Object.freeze(visits),
      demands: construct(Object.freeze(entries)),
    }),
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
  /** Under H and P routes (3.34): the endpoint Demands, reads and field reads by pair; otherwise null. */
  readonly endpoints: SealedEndpoints | null;
}

/** The endpoint part of a passed correction with endpoints (docs/alg2/3-34-acquire-endpoints.md). */
export interface SealedEndpoints {
  /** Every column name in array order, and the column positions of each slot. */
  readonly columns: readonly string[];
  readonly slots: EndpointRun["slots"];
  /** The endpoint demands in endpoint demand order: read i owns first_i..first_i + width_i. */
  readonly demands: Demands;
  readonly reads: readonly EndpointRead[];
  /** By decided pair in encounter order, four entries: each field's read in name order, or -1. */
  readonly fields: Int32Array;
  /** The pointers(n) reads in S of 3.36, empty unless a pointer or correlate site requires it. */
  readonly sources: SealedSources;
}

/** The source part of a passed correction with endpoints (docs/alg2/3-36-acquire-pointers.md). */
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

/**
 * Acquire, decide and compare the traversal of one correction under a constant rule
 * (docs/alg2/3-29-constant.md). Only a passed closure becomes a genuine Demands, every position a
 * strict demand. Standing is judged by the caller.
 */
export function compareCorrection(seeds: unknown, roles: unknown, fallback: unknown, at: unknown, slot: unknown, meter: DemandsWork): CorrectionComparison {
  return sealCorrection(runCorrect(seeds, roles, fallback, at, slot, meter));
}

/**
 * The same under a bound 3.30 rule (docs/alg2/3-31-follow.md). The fallback field is the rule's
 * declared fallback; each pair carries its retained judgment and selected disposition.
 */
export function compareFollow(seeds: unknown, roles: unknown, rule: unknown, at: unknown, slot: unknown, meter: DemandsWork): CorrectionComparison {
  const run = runFollow(seeds, roles, rule, at, slot, meter); // TypeError first for anything but a BoundRule
  return sealCorrection(run);
}

/**
 * The same with explicit columns and the slots S, H and P (docs/alg2/3-34-acquire-endpoints.md).
 * The rule handle first; then the endpoint reads and, under a rule with a pointer or correlate site, the
 * pointers(n) reads in S of every witnessed pair (docs/alg2/3-36-acquire-pointers.md) share one
 * comparison with the incoming demands. Only a passed run seals its three Demands, incoming,
 * endpoint and source.
 */
export function compareEndpoints(
  seeds: unknown, roles: unknown, rule: unknown, at: unknown, columns: unknown, S: unknown, H: unknown, P: unknown, meter: DemandsWork,
): CorrectionComparison {
  return sealCorrection(runEndpoints(seeds, roles, rule, at, columns, S, H, P, meter));
}

/** The SealedCorrection values of one run of supplied reads and corrections, for ../correct.ts. */
const shared = new WeakSet<SealedCorrection>();

/** Whether a SealedCorrection came from the sealer of a run of supplied reads and corrections. */
export function isSharedCorrection(x: unknown): boolean {
  return typeof x === "object" && x !== null && shared.has(x as SealedCorrection);
}

function sealCorrection(run: (CorrectionRun & { readonly endpoints?: EndpointRun }) | { readonly outcome: "passed" },
  entryOf: (p: Position) => DemandEntry = strictEntry, mark = false): CorrectionComparison {
  if (run.outcome !== "passed") return { ok: false, reason: run.outcome };
  if (!("visits" in run)) throw new Error("an unlabelled run returns its visits");
  const entries: DemandEntry[] = [];
  for (const v of run.visits) {
    for (const p of v.positions) entries.push(entryOf(p));
  }
  const e = Object.hasOwn(run, "endpoints") ? run.endpoints : undefined;
  const endpoints: SealedEndpoints | null = e === undefined ? null : Object.freeze({
    columns: e.names, slots: e.slots, demands: construct(Object.freeze(e.positions.map((p) => entryOf(p)))), reads: e.reads, fields: e.fields,
    sources: Object.freeze({
      demands: construct(Object.freeze(e.sources.positions.map((p) => entryOf(p)))), reads: e.sources.reads, uses: e.sources.uses,
    }),
  });
  const correction: SealedCorrection = Object.freeze({
    seeds: run.seeds, roles: run.roles, fallback: run.fallback, names: run.names,
    visits: Object.freeze(run.visits.map((v) => v.ref)), pairs: run.pairs, demands: construct(Object.freeze(entries)),
    rule: run.rule, judgments: run.judgments, dispositions: run.dispositions, endpoints,
  });
  if (mark) shared.add(correction);
  return { ok: true, correction };
}

function strictEntry(p: Position): DemandEntry {
  if (!p.coverage.ok || p.coverage.coverage === null || p.response === null || !p.response.ok) {
    throw new Error("a passed closure holds sealed coverage and checked responses");
  }
  return Object.freeze({ mode: "strict", request: p.request, coverage: p.coverage.coverage, response: p.response.response });
}

function seal(joint: Joint): DemandsResult {
  if (joint.outcome !== "passed") return { ok: false, reason: joint.outcome };
  const entries = joint.positions.map((p): DemandEntry => {
    // A passed unlabelled comparison holds a sealed handle for every individual result.
    if (!p.coverage.ok || p.coverage.coverage === null) throw new Error("a passed comparison lacks a coverage");
    if (p.mode === "probe") return Object.freeze({ mode: "probe", request: p.request, coverage: p.coverage.coverage });
    if (p.response === null || !p.response.ok) throw new Error("a passed comparison lacks a response");
    return Object.freeze({ mode: "strict", request: p.request, coverage: p.coverage.coverage, response: p.response.response });
  });
  return { ok: true, demands: construct(Object.freeze(entries)) };
}

/**
 * The result of the implied-row test. Success carries the very Demands handle that was checked,
 * unchanged: no new handle and no new type. A caller holding a Demands therefore cannot infer from
 * its type, or from any field of it, that this test ran. Keep the result where that matters.
 */
export type ImpliedResult =
  | { readonly ok: true; readonly demands: Demands }
  | { readonly ok: false; readonly reason: "incomplete" };

const INCOMPLETE = Object.freeze({ ok: false, reason: "incomplete" } as const);

/**
 * The implied-row test of 04 §4 over one genuine passed comparison (docs/alg2/3-21-implied.md).
 * It takes no raw demands, pins, provider or evidence: only the sealed results. The caller has
 * fixed the authorized requests, the common clock and every permission, batch access included.
 *
 * Strict positions are grouped by the canonical prefix of q through the effective time. Within
 * each group every body supporting a returned row, and every verified proof of a Proof row,
 * implies rows at each strict question of the group, an answer against itself included. Every
 * strict answer must hold all of them. Probes, coverage evidence, unused candidates and pointer
 * targets imply nothing. Nothing is decoded, hashed, verified or looked up again.
 *
 * Success returns `{ ok: true, demands }` with the original handle: the same object passed in,
 * never a new seal. An omission returns only `{ ok: false, reason: "incomplete" }`, with no
 * missing row, key, position or partial result. A forged Demands or meter throws TypeError.
 * The decision depends only on the sealed results: repeated calls, inspection copies and a
 * reused meter cannot change it. An earlier joint refusal already decided its set and never
 * reaches this test.
 */
export function checkImplied(demands: Demands, meter: DemandsWork = new DemandsWork()): ImpliedResult {
  const entries = open(demands);
  const m = DemandsWork.impliedMeter(meter);
  const positions = entries.map((e) => ({ request: e.request, response: e.mode === "strict" ? e.response : null }));
  return runImplied(positions, m) ? { ok: true, demands } : INCOMPLETE;
}

/** The number of positions. */
export function demandCount(demands: Demands): number {
  return open(demands).length;
}

/**
 * The individual results at a zero-based position, by direct access: the mode, the checked q,
 * the 3.18 Coverage and for strict the 3.19 IndividualResponse. A position that is not an integer
 * within the sequence throws RangeError.
 */
export function demandAt(demands: Demands, position: number): DemandEntry {
  const entries = open(demands);
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= entries.length) {
    throw new RangeError("a demand position must be an integer within the sequence");
  }
  return entries[position]!;
}
