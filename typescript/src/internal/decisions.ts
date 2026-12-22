// Only these entry points and those in ./decisions/ convert private traversal results into trusted
// handles. A caller cannot supply decoded state, a candidate index or a constructor. The standalone and
// joint checks share the same lower-level rules. Symbolic experiments never return handles.
// The continuing comparison and every entry point that starts one are here.

import { type Acquisition, askAnswer, askPins, prepare, type Route } from "./acquire.ts";
import type { Qualification } from "../evidence.ts";
import {
  bindKeys, buildQuestion, type ColumnPrefix, type KeyBinding, MAX_REQUEST_OCTETS, questionOctets,
  type Request, requestInventory, requestSuffix, RequestWork,
} from "../request.ts";
import { ExecutionLimit, type Work } from "../restricted.ts";
import {
  type CheckedColumns, DEFAULT_SEQUENCE_LIMITS, MAX_SLOT_ENTRIES, MAX_STEPS, MAX_USE_OCTETS,
  MAX_USES, type Plan, prepareCheckedStepwise, prepareSequence, prepareStepwise, questionIndex,
  type SequenceColumns, type SequenceEntry, type SequenceLimits, type SequenceRun, type Use,
} from "./sequence.ts";
import { requireProgramKey } from "./program.ts";
import { requireListedKey } from "./listed.ts";
import { requireSharedKey } from "./shared.ts";
import { SequenceWork } from "./sequence-work.ts";
import {
  incomingTargetKeys, MAX_NODES, pointersKeys, RULE_LIMITS, seedRefs, startRule, startSourceRule,
  ValueWork,
} from "../value.ts";
import { demandsPerRef, Frontier, prepareDiscovery, prepareEndpoints } from "./discover.ts";
import { DiscoverWork } from "./discover-work.ts";
import { CorrectWork } from "./correct-work.ts";
import type { CoverageWork, State as CoverageState } from "./coverage.ts";
import { type Demand, DemandsWork, type Snap, snapshot } from "./demands.ts";
import { Encounters } from "./identity.ts";
import { ResponseWork } from "./response.ts";
import { type Limits, LIMITS, type Totals } from "./totals.ts";
import { openCoverage } from "./decisions/coverage.ts";
import { type IndividualResponse, runImplied } from "./decisions/response.ts";
import { checkAt, decideAt, type Failure, type Position } from "./decisions/position.ts";
import {
  askBatch, boundsOf, buildBatch, closureRows, type DiscoveryRun, explore, exposedPositions,
  newBatch, type PartsRun, type PartsVisit, walkWhole,
} from "./decisions/discovery.ts";
import {
  type CorrectionPair, type CorrectionRun, type Fallback, FALLBACKS, followPairs, groupPairs,
  type OpenPair, orderedPair, type Rules,
} from "./decisions/correction.ts";
import {
  type EndpointLimits, type EndpointRun, slotBatch, traverseEndpoints,
} from "./decisions/endpoints.ts";

export {
  type BodyEvidence, Coverage, coverageAuthorities, coverageBodies, type CoverageFields,
  coverageIssuers, coverageReport, type CoverageResult, decideCoverage, inspectCoverage, isCoverage,
  type IssuerEvidence,
} from "./decisions/coverage.ts";
export {
  checkResponse, IndividualResponse, inspectResponse, isIndividualResponse, responseBodies,
  type ResponseFields, type ResponseResult, responseRows, responseValue, type RowEvidence,
  rowEvidence, runImplied, runResponse,
} from "./decisions/response.ts";
export type { Failure, Position } from "./decisions/position.ts";
export type { DiscoveryRun, DiscoveryVisit, PartsRun, PartsVisit } from "./decisions/discovery.ts";
export type { CorrectionPair, CorrectionRun, Fallback } from "./decisions/correction.ts";
export {
  type EndpointLimits, type EndpointPlan, type EndpointRead, type EndpointRun, type SourceRead,
  type SourceRun, traverseEndpoints,
} from "./decisions/endpoints.ts";
export {
  type DiscoveryPlan, type PartsVisitRun, traverseDiscovery, traverseDiscoveryParts,
} from "./decisions/shared-discovery.ts";

// The joint comparison over a fixed sequence of demands.
export interface Joint {
  readonly outcome: "passed" | Failure;
  /** In real runs one entry per position in input order, kept on refusal as on success. */
  readonly positions: readonly Position[];
}

/** A test seam: the 3.18 symbolic traversal at one position. Its decision is never sealed. */
export interface Traversal {
  readonly position: number;
  readonly label: (ref: Uint8Array) => Uint8Array;
}

/**
 * The joint step. Only the collision tests supply a compare label, which files encountered
 * bodies at a symbolic address in the joint comparison only, or a traversal seam. Only the
 * reset tests supply smaller limits; a limit can never be enlarged.
 */
export function runJoint(
  demands: readonly Demand[],
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
  traversal: Traversal | null = null,
): Joint {
  DemandsWork.coverageMeter(meter); // the private brand before reading caller fields
  const bounds = { ...LIMITS };
  for (const k of Object.keys(LIMITS) as (keyof Limits)[]) {
    const n = limits[k];
    if (!Number.isInteger(n) || n < 0 || n > LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    bounds[k] = n;
  }
  const totals = DemandsWork.totals(meter, bounds);
  const snaps = snapshot(demands, meter, totals);
  return runSnaps(snaps, meter, totals, label, traversal);
}

/** Only this module supplies snapshots to runSnaps. Preparation owns the inputs and the totals. */
export function runAcquisition(input: Acquisition, meter: DemandsWork) {
  const { names, snaps, totals } = prepare(input, meter);
  return { names, joint: runSnaps(snaps, meter, totals, null, null) };
}

/**
 * The joint step for the listed coverage check of ./listed.ts alone, which holds the key
 * (docs/alg2/4-19-replay-coverage.md): its own probe snapshots, already charged to these totals.
 * On a pass it returns each position's decided coverage state, borrowed; otherwise no state.
 */
export function runListedJoint(key: unknown, snaps: readonly Snap[], meter: DemandsWork, totals: Totals): {
  readonly outcome: "passed" | Failure; readonly states: readonly CoverageState[];
} {
  requireListedKey(key);
  const joint = runSnaps(snaps, meter, totals, null, null);
  if (joint.outcome !== "passed") return { outcome: joint.outcome, states: [] };
  return {
    outcome: "passed",
    states: joint.positions.map((p) => {
      if (!p.coverage.ok || p.coverage.coverage === null) throw new Error("a passed comparison lacks a coverage");
      return openCoverage(p.coverage.coverage);
    }),
  };
}

/**
 * The joint step over snapshots already taken and charged to the totals of this call: by
 * snapshot above, or by the acquisition passes of 3.24 (./acquire.ts). Each position in order.
 */
function runSnaps(
  snaps: readonly Snap[],
  meter: DemandsWork,
  totals: Totals,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  traversal: Traversal | null,
): Joint {
  const cw = DemandsWork.coverageMeter(meter);
  const rw = DemandsWork.responseMeter(meter);
  const comparison = new Comparison(meter, label);
  const positions: Position[] = [];

  snaps.forEach((snap, i) => {
    const symbolic = traversal !== null && traversal.position === i ? traversal.label : null;
    // 3.18 at this position: its own call, cache and evidence; the joint totals.
    const decided = decideAt(snap.request, snap.entries, snap.lookup, cw, symbolic, totals);
    // 3.19 at a strict position, whatever happened to coverage.
    const strict = snap.mode === "strict" ? checkAt(snap.request, decided.coverage, snap.supplied!, rw) : null;
    // Encountered identity across all uses: the reached coverage bodies, then the accepted candidates.
    comparison.encounter(decided.encountered);
    if (strict !== null) comparison.encounter(strict.accepted);
    comparison.inventory(snap.request, decided.coverage);
    positions.push(Object.freeze({ mode: snap.mode, request: snap.request, coverage: decided.coverage, response: strict?.response ?? null }));
  });

  const outcome = comparison.outcome(positions);
  // Never return handles from a symbolic experiment, including real ones at other positions.
  return { outcome, positions: label === null && traversal === null ? positions : [] };
}

/**
 * The joint comparison of 3.20 (04 §4): one identity index over every accepted body encountered
 * and one inventory table over every established decision. One comparison may continue across
 * several operations of one call; it never outlives the call.
 */
class Comparison {
  readonly #meter: DemandsWork;
  readonly #identity: Encounters;
  readonly #inventories = new Map<string, Qualification>();
  readonly #requests: RequestWork;
  #disagreement = false;

  constructor(meter: DemandsWork, label: ((ref: Uint8Array) => Uint8Array) | null) {
    const rw = DemandsWork.responseMeter(meter);
    this.#meter = meter;
    this.#identity = new Encounters(ValueWork.budget(ResponseWork.valueMeter(rw)), label);
    this.#requests = new RequestWork(ResponseWork.valueMeter(rw));
  }

  /** Whether two unequal bodies were encountered at one address so far. */
  get conflict(): boolean { return this.#identity.conflict; }
  /** Whether two established decisions disagreed on the qualification of one inventory so far. */
  get disagreement(): boolean { return this.#disagreement; }

  /** Compare accepted bodies at their checked Refs with the representative at each address. */
  encounter(bodies: readonly { readonly ref: Uint8Array; readonly bytes: Uint8Array }[]): void {
    for (const b of bodies) {
      const seen = this.#identity.encounter(b.ref, b.bytes);
      if (seen === "new") DemandsWork.address(this.#meter);
      else if (seen === "repeat") DemandsWork.repeat(this.#meter);
    }
  }

  /** The inventory qualification of an established decision, probes and unavailable included. */
  inventory(request: Request, coverage: Position["coverage"]): void {
    if (!coverage.ok) return;
    const inventory = requestInventory(request, this.#requests);
    const first = this.#inventories.get(inventory);
    if (first === undefined) {
      this.#inventories.set(inventory, coverage.qualification);
      DemandsWork.inventory(this.#meter);
    } else if (first !== coverage.qualification) {
      this.#disagreement = true; // unknown (2) is a qualification like any other
    }
  }

  /**
   * The outcome over the given uses: identity-conflict when any conflict was reached, otherwise
   * incomplete for any failed use or inventory disagreement, otherwise passed.
   */
  outcome(uses: readonly Pick<Position, "coverage" | "response">[]): "passed" | Failure {
    let conflict = this.#identity.conflict;
    let failed = this.#disagreement;
    for (const p of uses) {
      if (!p.coverage.ok) {
        failed = true;
        if (p.coverage.reason === "identity-conflict") conflict = true;
      }
      if (p.response !== null && !p.response.ok) {
        failed = true;
        if (p.response.reason === "identity-conflict") conflict = true;
      }
    }
    return conflict ? "identity-conflict" : failed ? "incomplete" : "passed";
  }
}

/** The private limits of one sequence call, checked; none can be raised. */
export function sequenceBounds(limits: SequenceLimits): {
  readonly joint: Limits; readonly useOctets: number; readonly uses: number; readonly steps: number; readonly widths: number;
} {
  const bounds = { ...LIMITS };
  for (const k of Object.keys(LIMITS) as (keyof Limits)[]) {
    const n = limits.joint[k];
    if (!Number.isInteger(n) || n < 0 || n > LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    bounds[k] = n;
  }
  const useOctets = limits.useOctets;
  if (!Number.isInteger(useOctets) || useOctets < 0 || useOctets > MAX_USE_OCTETS) throw new TypeError("a private limit can only be lowered");
  const uses = limits.uses ?? MAX_USES;
  if (!Number.isInteger(uses) || uses < 0 || uses > MAX_USES) throw new TypeError("a private limit can only be lowered");
  const steps = limits.steps ?? MAX_STEPS;
  if (!Number.isInteger(steps) || steps < 0 || steps > MAX_STEPS) throw new TypeError("a private limit can only be lowered");
  const widths = limits.widths ?? MAX_SLOT_ENTRIES;
  if (!Number.isInteger(widths) || widths < 0 || widths > MAX_SLOT_ENTRIES) throw new TypeError("a private limit can only be lowered");
  return { joint: bounds, useOctets, uses, steps, widths };
}

/** The outcome of one step of a stepper. A passed step carries its uses in local demand order. */
export type StepOutcome =
  | { readonly outcome: "passed"; readonly uses: readonly Use[] }
  | { readonly outcome: Failure };

/**
 * One continuing 3.25 comparison whose steps can arrive one at a time: one question index, one
 * identity and inventory comparison, one set of joint totals, one logical octet and use allowance
 * and the cumulative implied-row test, all private and alive for one call only. Each step uses
 * entries numbered by first use across the whole call. After a refusal, a local stop or a host
 * exception the stepper takes no further step.
 */
class Stepper {
  readonly #columns: SequenceColumns;
  readonly #meter: DemandsWork;
  readonly #sw: SequenceWork;
  readonly #totals: Totals;
  readonly #comparison: Comparison;
  readonly #intern: ReturnType<typeof questionIndex>;
  /** Each entry occurs once in the first table, and once in the second if it needs delivery. */
  readonly #tables = Object.freeze({ byFirstUse: [] as SequenceEntry[], byFirstStrictUse: [] as SequenceEntry[] });
  readonly #useOctets: number;
  readonly #maxUses: number;
  /** Each strict entry's one Position, to its entry number. */
  readonly #positions = new Map<Position, number>();
  /** Every logical use in the order asked: step, kind, local demand and entry. */
  readonly #log: { step: number[]; kind: UseKind[]; demand: number[]; entry: number[] } = Object.freeze({ step: [], kind: [], demand: [], entry: [] });
  #logical = 0;
  #uses: number;
  #steps = 0;
  #open = true;
  /** Inside one correction of a run of reads and corrections, between open and close. */
  #inStep = false;
  /** Whether the current correction has added an entry. */
  #added = false;

  /** Only startSequence makes one. */
  private constructor(columns: SequenceColumns, meter: DemandsWork, label: ((ref: Uint8Array) => Uint8Array) | null,
    bounds: ReturnType<typeof sequenceBounds>, reserved: number) {
    this.#columns = columns;
    this.#meter = meter;
    this.#sw = DemandsWork.sequenceMeter(meter);
    this.#totals = DemandsWork.totals(meter, bounds.joint);
    this.#comparison = new Comparison(meter, label);
    this.#intern = questionIndex(this.#sw);
    this.#useOctets = bounds.useOctets;
    this.#maxUses = bounds.uses;
    this.#uses = reserved;
  }

  static start(columns: SequenceColumns, meter: DemandsWork, label: ((ref: Uint8Array) => Uint8Array) | null,
    bounds: ReturnType<typeof sequenceBounds>, reserved: number): Stepper {
    return new Stepper(columns, meter, label, bounds, reserved);
  }

  /** The distinct (column, q) entries so far. */
  get entries(): number { return this.#tables.byFirstUse.length; }

  /**
   * Reserve the logical uses of a step whose keys only became known now, before any callback
   * for that step. A reservation that exceeds the use limit throws ExecutionLimit.
   */
  reserve(uses: number): void {
    if (!this.#open && !this.#inStep) throw new Error("a closed stepper takes no further step");
    this.#uses += uses;
    if (this.#uses > this.#maxUses) {
      this.#open = false;
      this.#inStep = false;
      throw new ExecutionLimit(`a sequence has more than ${this.#maxUses} uses`);
    }
  }

  /** Record one logical use of the current step. */
  #use(kind: UseKind, demand: number, entry: number): void {
    SequenceWork.kind(this.#sw, kind);
    this.#log.step.push(this.#steps - 1);
    this.#log.kind.push(kind);
    this.#log.demand.push(demand);
    this.#log.entry.push(entry);
  }

  /** The checked Position of one strict entry: one per entry, shared by every later use. */
  #strictPosition(e: SequenceEntry): Position {
    if (e.coverage === null || e.response === null) throw new Error("a strict entry has coverage and a response");
    const position: Position = Object.freeze({ mode: "strict", request: e.request, coverage: e.coverage, response: e.response });
    e.position = position;
    this.#positions.set(position, e.number);
    return position;
  }

  /** One step of the continuing comparison (3.25 §§3–6). */
  step(plan: Plan): StepOutcome {
    if (!this.#open) throw new Error("a closed stepper takes no further step");
    this.#open = false; // reopened only when this step passes
    this.#steps += 1;
    const { prefixes, routes, requests } = this.#columns;
    const sw = this.#sw;
    const totals = this.#totals;
    const entries = this.#tables.byFirstUse;
    const comparison = this.#comparison;
    const cw = DemandsWork.coverageMeter(this.#meter);
    const rw = DemandsWork.responseMeter(this.#meter);
    const work = ValueWork.budget(ResponseWork.valueMeter(rw));
    SequenceWork.step(sw);

    // Every question of this step, sized and built before its first callback: key order, then slot order.
    const uses: SequenceEntry[] = [];
    for (let i = 0; i < plan.k; i += 1) {
      for (const column of plan.slot) {
        const octets = questionOctets(prefixes[column]!, plan.binding, i, requests);
        if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
        this.#logical += octets;
        if (this.#logical > this.#useOctets) throw new ExecutionLimit(`a sequence builds more than ${this.#useOctets} octets of questions`);
        SequenceWork.use(sw, octets);
        const q = buildQuestion(prefixes[column]!, plan.binding, i, requests);
        const question = requestSuffix(q, requests);
        const number = this.#intern(column, question, entries.length);
        this.#use(plan.mode === "probe" ? "probe" : "read", uses.length, number);
        if (number < entries.length) {
          SequenceWork.hit(sw);
          uses.push(entries[number]!);
          continue;
        }
        totals.demands(1);
        totals.octets(octets); // each distinct q once in delivered octets
        const entry: SequenceEntry = {
          number, column, request: q, roster: null, supplied: null, coverage: null, response: null, position: null,
        };
        entries.push(entry);
        SequenceWork.entry(sw);
        uses.push(entry);
      }
    }

    // The three passes of 3.24 in demand order, skipping work already done.
    for (const e of uses) {
      if (e.roster !== null) continue;
      SequenceWork.pin(sw);
      e.roster = askPins(routes[e.column]!.pins, e.request, work, totals);
    }
    if (plan.mode === "strict") {
      // The first strict uses of this step, once each in demand order: new entries and entries only
      // probed so far (docs/alg2/3-64-ready.md, item 4). The 4.20 supply checks every one of them
      // before the step's first delivery; then one answer each, under the pins already asked.
      const firsts = firstStrict(uses);
      for (const e of firsts) routes[e.column]!.gate?.(e.request);
      for (const e of firsts) {
        const answer = routes[e.column]!.answer;
        if (answer === null) throw new Error("a column of a strict slot has an answer function");
        SequenceWork.answer(sw);
        e.supplied = askAnswer(answer, e.request, work, rw, totals);
      }
    }
    let added = false;
    for (const e of uses) {
      if (e.coverage === null) {
        // Coverage on first use only, through this column's own lookup.
        const decided = decideAt(e.request, e.roster!, routes[e.column]!.lookup, cw, null, totals);
        e.coverage = decided.coverage;
        comparison.encounter(decided.encountered);
        comparison.inventory(e.request, decided.coverage);
      }
      if (plan.mode === "strict" && e.response === null) {
        // Candidates and response once, on first strict use, under the entry's original coverage.
        const checked = checkAt(e.request, e.coverage, e.supplied!, rw);
        e.response = checked.response;
        this.#strictPosition(e);
        comparison.encounter(checked.accepted);
        this.#tables.byFirstStrictUse.push(e);
        added = true;
      }
    }

    // The joint outcome of this step: a reached conflict wins, then any failed use or disagreement.
    const outcome = comparison.outcome(uses.map((e) => ({ coverage: e.coverage!, response: plan.mode === "strict" ? e.response : null })));
    if (outcome !== "passed") {
      SequenceWork.refuse(sw);
      return { outcome };
    }
    // 3.21 over every distinct strict entry so far, once per step that adds a strict answer.
    if (added) {
      SequenceWork.rowCheck(sw, this.#tables.byFirstStrictUse.length);
      const answers = this.#tables.byFirstStrictUse.map((e) => {
        if (e.response === null || !e.response.ok) throw new Error("a passed step holds checked responses");
        return { request: e.request, response: e.response.response };
      });
      if (!runImplied(answers, SequenceWork.impliedMeter(sw))) {
        SequenceWork.refuse(sw);
        return { outcome: "incomplete" };
      }
    }
    this.#open = true;
    return {
      outcome: "passed",
      uses: Object.freeze(uses.map((e): Use => {
        if (e.coverage === null || !e.coverage.ok || e.coverage.coverage === null) throw new Error("a passed step holds sealed coverage");
        let response: IndividualResponse | null = null;
        if (plan.mode === "strict") {
          if (e.response === null || !e.response.ok) throw new Error("a passed strict step holds checked responses");
          response = e.response.response;
        }
        return Object.freeze({ entry: e.number, request: e.request, coverage: e.coverage.coverage, response });
      })),
    };
  }

  // One correction of a run of reads and corrections (docs/alg2/3-45-shared-evidence.md).

  /** Begin one correction step. Only close reopens the stepper. */
  open(): void {
    if (!this.#open) throw new Error("a closed stepper takes no further step");
    this.#open = false;
    this.#inStep = true;
    this.#added = false;
    this.#steps += 1;
    SequenceWork.step(this.#sw);
  }

  /**
   * One batch of strict questions in part order, each part's keys in key order then its slot in
   * slot order. Every question is sized, charged and built before the first pin. A new entry is
   * charged as a demand and its q as delivered octets; a hit costs only its logical use. Then all
   * pins, all answers, then coverage and the response check of each new entry in demand order. A
   * hit returns the entry's original Position, its failures included. Returns one Position per use.
   */
  ask(parts: readonly BatchPart[]): Position[] {
    if (!this.#inStep) throw new Error("a batch belongs to an open correction");
    const { prefixes, routes, requests } = this.#columns;
    const sw = this.#sw;
    const totals = this.#totals;
    const entries = this.#tables.byFirstUse;
    const comparison = this.#comparison;
    const cw = DemandsWork.coverageMeter(this.#meter);
    const rw = DemandsWork.responseMeter(this.#meter);
    const work = ValueWork.budget(ResponseWork.valueMeter(rw));

    const uses: SequenceEntry[] = [];
    const fresh: SequenceEntry[] = [];
    const meters: DiscoverWork[] = [];
    /** The first strict uses of this batch in demand order, new or only probed before, and their part meters. */
    const firsts: SequenceEntry[] = [];
    const firstMeters: DiscoverWork[] = [];
    const upgraded = new Set<SequenceEntry>();
    for (const part of parts) {
      let d = part.first;
      for (let i = 0; i < part.keys; i += 1) {
        for (const column of part.slot) {
          const octets = questionOctets(prefixes[column]!, part.binding, i, requests);
          if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
          this.#logical += octets;
          if (this.#logical > this.#useOctets) throw new ExecutionLimit(`a sequence builds more than ${this.#useOctets} octets of questions`);
          SequenceWork.use(sw, octets);
          DiscoverWork.question(part.dw, octets);
          const q = buildQuestion(prefixes[column]!, part.binding, i, requests);
          const number = this.#intern(column, requestSuffix(q, requests), entries.length);
          this.#use(part.kind, d++, number);
          if (number < entries.length) {
            SequenceWork.hit(sw);
            const e = entries[number]!;
            uses.push(e);
            // An entry only probed so far is strict for the first time here (docs/alg2/3-64-ready.md,
            // item 4): no new pin, one answer under its original coverage, once per batch.
            if (e.position === null && e.supplied === null && !upgraded.has(e)) {
              upgraded.add(e);
              firsts.push(e);
              firstMeters.push(part.dw);
            }
            continue;
          }
          totals.demands(1);
          totals.octets(octets);
          const entry: SequenceEntry = {
            number, column, request: q, roster: null, supplied: null, coverage: null, response: null, position: null,
          };
          entries.push(entry);
          SequenceWork.entry(sw);
          uses.push(entry);
          fresh.push(entry);
          meters.push(part.dw);
          upgraded.add(entry);
          firsts.push(entry);
          firstMeters.push(part.dw);
        }
      }
    }

    // Pins for the new entries only, in demand order; then the 4.20 check of every first strict use
    // of the batch; then one answer for each, in demand order.
    for (let x = 0; x < fresh.length; x += 1) {
      const e = fresh[x]!;
      SequenceWork.pin(sw);
      DiscoverWork.pin(meters[x]!);
      e.roster = askPins(routes[e.column]!.pins, e.request, work, totals);
    }
    for (const e of firsts) routes[e.column]!.gate?.(e.request);
    for (let x = 0; x < firsts.length; x += 1) {
      const e = firsts[x]!;
      const answer = routes[e.column]!.answer;
      if (answer === null) throw new Error("a column of a correction slot has an answer function");
      SequenceWork.answer(sw);
      DiscoverWork.answer(firstMeters[x]!);
      e.supplied = askAnswer(answer, e.request, work, rw, totals);
    }
    // Coverage on first use and the response check on first strict use, under the entry's own
    // original coverage, in demand order.
    const positions: Position[] = [];
    for (const e of uses) {
      if (e.position === null) {
        if (e.coverage === null) {
          const decided = decideAt(e.request, e.roster!, routes[e.column]!.lookup, cw, null, totals);
          e.coverage = decided.coverage;
          comparison.encounter(decided.encountered);
          comparison.inventory(e.request, decided.coverage);
        }
        const checked = checkAt(e.request, e.coverage, e.supplied!, rw);
        e.response = checked.response;
        comparison.encounter(checked.accepted);
        this.#tables.byFirstStrictUse.push(e);
        this.#added = true;
        this.#strictPosition(e);
      }
      positions.push(e.position!);
    }
    return positions;
  }

  /** The checked inputs of this run's columns and totals for one traversal meter. */
  traverse(dw: DiscoverWork): Traverse {
    const { prefixes, routes, requests } = this.#columns;
    const rw = DemandsWork.responseMeter(this.#meter);
    return {
      c: prefixes.length, prefixes, routes, requests, totals: this.#totals, dw, cw: DemandsWork.coverageMeter(this.#meter), rw,
      work: ValueWork.budget(ResponseWork.valueMeter(rw)), comparison: this.#comparison,
    };
  }

  /**
   * After a correction's exploration passed: when it added an entry, 3.21 over every distinct
   * strict entry so far, aliases included. No check for a correction of hits only.
   */
  rows(): boolean {
    if (!this.#inStep) throw new Error("rows are checked inside an open correction");
    if (!this.#added) return true;
    const sw = this.#sw;
    SequenceWork.rowCheck(sw, this.#tables.byFirstStrictUse.length);
    const answers = this.#tables.byFirstStrictUse.map((e) => {
      if (e.response === null || !e.response.ok) throw new Error("a passed step holds checked responses");
      return { request: e.request, response: e.response.response };
    });
    return runImplied(answers, SequenceWork.impliedMeter(sw));
  }

  /** A semantic refusal of the current correction. The stepper stays closed. */
  refuse(): void {
    this.#inStep = false;
    SequenceWork.refuse(this.#sw);
  }

  /** A passed correction; the next step may begin. */
  close(): void {
    if (!this.#inStep) throw new Error("only an open correction closes");
    this.#inStep = false;
    this.#open = true;
  }

  /** The entry of one strict Position of this run. */
  entryOf(p: Position): number {
    const n = this.#positions.get(p);
    if (n === undefined) throw new Error("a Position of this run");
    return n;
  }

  /** The entries so far, each with its column, request and checked results. Private to the run. */
  get table(): readonly SequenceEntry[] { return this.#tables.byFirstUse; }

  /** Every logical use in order. Private to the run. */
  get log(): { readonly step: readonly number[]; readonly kind: readonly UseKind[]; readonly demand: readonly number[]; readonly entry: readonly number[] } {
    return this.#log;
  }
}

/**
 * The kind of one logical use: an ordinary read, an incoming, endpoint or source demand of a
 * correction, an incoming demand of a discovery (docs/alg2/3-62-echoes.md) or a probe
 * (docs/alg2/3-64-ready.md).
 */
export type UseKind = "read" | "incoming" | "endpoint" | "source" | "discovery" | "probe";

/** The entries of one strict step without an answer yet, once each in demand order. */
function firstStrict(uses: readonly SequenceEntry[]): SequenceEntry[] {
  const out: SequenceEntry[] = [];
  const seen = new Set<SequenceEntry>();
  for (const e of uses) {
    if (e.supplied !== null || seen.has(e)) continue;
    seen.add(e);
    out.push(e);
  }
  return out;
}

/** One part of a correction batch: its keys in key order, then its slot in slot order (3.45). */
export interface BatchPart {
  readonly kind: Exclude<UseKind, "read">;
  /** The local demand number of the part's first question. */
  readonly first: number;
  readonly binding: KeyBinding;
  readonly keys: number;
  readonly slot: readonly number[];
  readonly dw: DiscoverWork;
}

/**
 * The correction methods of a stepper (docs/alg2/3-45-shared-evidence.md). A correction is one
 * step that asks several batches. Each batch is sized, charged and built before its first pin,
 * numbered by first use with the same question index as the reads, and asks pins, answers and
 * evidence for its new entries only, in demand order. A hit reuses the entry's one Position.
 */
export interface CorrectionStepper {
  open(): void;
  ask(parts: readonly BatchPart[]): Position[];
  traverse(dw: DiscoverWork): Traverse;
  rows(): boolean;
  refuse(): void;
  close(): void;
  entryOf(p: Position): number;
}

/** The stepper of one run of supplied reads and corrections, as its runner uses it. */
export interface SharedStepper extends CorrectionStepper {
  reserve(uses: number): void;
  step(plan: Plan): StepOutcome;
  readonly entries: number;
  readonly table: readonly SequenceEntry[];
  readonly log: { readonly step: readonly number[]; readonly kind: readonly UseKind[]; readonly demand: readonly number[]; readonly entry: readonly number[] };
}

/**
 * Start the stepper of one run of supplied reads and corrections (docs/alg2/3-45-shared-evidence.md)
 * over columns already read and checked, with the fixed uses already reserved. Only that runner
 * holds the key; it never lets the stepper escape.
 */
export function startSharedStepper(key: unknown, columns: SequenceColumns, meter: DemandsWork, label: ((ref: Uint8Array) => Uint8Array) | null,
  bounds: ReturnType<typeof sequenceBounds>, reserved: number): SharedStepper {
  requireSharedKey(key);
  return Stepper.start(columns, meter, label, bounds, reserved);
}

/**
 * Snapshot the limits and the whole slot before the first program request. Only the program
 * runner may continue a comparison across steps. It discards all handles on symbolic runs.
 */
export function startSequence(
  key: unknown,
  at: bigint | null,
  columns: readonly unknown[],
  count: number,
  widths: number,
  answering: ReadonlySet<number>,
  reserved: number,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  limits: SequenceLimits,
  checked: CheckedColumns | null = null,
) {
  requireProgramKey(key);
  const bounds = sequenceBounds(limits);
  const prepared = checked === null
    ? prepareStepwise(at, columns, count, widths, answering, reserved, meter, bounds)
    : prepareCheckedStepwise(checked, count, widths, answering, reserved, meter, bounds);
  return { names: prepared.names, stepper: Stepper.start(prepared, meter, label, bounds, reserved) };
}

/**
 * The run (3.25 §§3–6). Only the collision tests supply a label, which files encountered bodies
 * at a symbolic address in the continuing identity comparison only; such a run returns only its
 * outcome. Only the limit tests supply lower limits.
 */
export function runSequence(
  at: unknown,
  columns: unknown,
  steps: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: SequenceLimits = DEFAULT_SEQUENCE_LIMITS,
): SequenceRun | { readonly outcome: "passed" } {
  DemandsWork.sequenceMeter(meter);
  const bounds = sequenceBounds(limits);
  const prepared = prepareSequence(at, columns, steps, meter, bounds.uses);
  const stepper = Stepper.start(prepared, meter, label, bounds, 0);
  const done: { readonly plan: Plan; readonly uses: readonly Use[] }[] = [];
  for (let s = 0; s < prepared.plans.length; s += 1) {
    const plan = prepared.plans[s]!;
    const stepped = stepper.step(plan);
    if (stepped.outcome !== "passed") return { outcome: stepped.outcome, step: s };
    done.push({ plan, uses: stepped.uses });
  }

  // Never return handles from a symbolic experiment.
  if (label !== null) return { outcome: "passed" };
  return {
    outcome: "passed",
    entries: stepper.entries,
    steps: done.map(({ plan, uses }) => Object.freeze({
      mode: plan.mode,
      index: plan.index,
      keys: plan.keys,
      names: Object.freeze(plan.slot.map((column) => prepared.names[column]!)),
      uses,
    })),
  };
}

/** The checked inputs and shared state of one discovery call. */
interface Traverse {
  readonly c: number;
  readonly prefixes: readonly ColumnPrefix[];
  readonly routes: readonly Route[];
  readonly requests: RequestWork;
  readonly totals: Totals;
  readonly dw: DiscoverWork;
  readonly cw: CoverageWork;
  readonly rw: ResponseWork;
  readonly work: Work;
  readonly comparison: Comparison;
}

function traverseOf(plan: ReturnType<typeof prepareDiscovery>, meter: DemandsWork, label: ((ref: Uint8Array) => Uint8Array) | null): Traverse {
  const rw = DemandsWork.responseMeter(meter);
  return {
    c: plan.c, prefixes: plan.prefixes, routes: plan.routes, requests: plan.requests, totals: plan.totals,
    dw: plan.dw, cw: DemandsWork.coverageMeter(meter), rw,
    work: ValueWork.budget(ResponseWork.valueMeter(rw)), comparison: new Comparison(meter, label),
  };
}

/**
 * The run (3.26 §§3–5). Only the collision tests supply a label, which files encountered bodies at
 * a symbolic address in the continuing identity comparison only; such a run returns only its
 * outcome. Only the limit tests supply lower limits; a limit can never be enlarged.
 */
export function runDiscover(
  seeds: unknown,
  roles: unknown,
  at: unknown,
  slot: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
): DiscoveryRun | { readonly outcome: "passed" } {
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, meter, (m) => DemandsWork.totals(m, bounds));
  const x = traverseOf(plan, meter, label);
  const result = walkWhole(plan, x, explore);
  if (label !== null && result.outcome === "passed") return { outcome: "passed" };
  return result;
}

/**
 * The run (3.27 §§1–6). At each reached Ref two batches: strict pointers at {ref = t} on every
 * column, then strict incoming at the whole Ref and at each exposed position, every role in Text
 * order and every column in slot order. Labels and lower limits as in runDiscover.
 */
export function runDiscoverParts(
  seeds: unknown,
  roles: unknown,
  at: unknown,
  slot: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
): PartsRun | { readonly outcome: "passed" } {
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, meter, (m) => DemandsWork.totals(m, bounds), "whole-and-parts");
  const { r, c, totals } = plan;
  const x = traverseOf(plan, meter, label);
  const { dw } = x;
  const vw = ResponseWork.valueMeter(x.rw);
  const refuse = (outcome: Failure) => {
    DiscoverWork.refuse(dw);
    return { outcome };
  };

  // Zero roles or zero seeds: no visits and no requests. The seeds are the reached set.
  const perRef = demandsPerRef("whole-and-parts", r, c);
  const visits: PartsVisit[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds, vw), () => {
    totals.demands(perRef);
    DiscoverWork.reserve(dw, perRef);
  }, dw);
  let failed = false;
  const settle = (positions: readonly Position[]): boolean => {
    const outcome = x.comparison.outcome(positions);
    if (outcome === "incomplete") failed = true;
    return outcome === "identity-conflict";
  };
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    DiscoverWork.visit(dw);

    // Batch 1: pointers at {ref = t} in slot order, built and sized before its first callback.
    const pointersBinding = bindKeys("pointers", pointersKeys(t, vw), vw);
    if (pointersBinding === null) throw new Error("a pointers key has an exact key schema");
    const pointersBatch = newBatch();
    buildBatch(x, pointersBinding, 1, pointersBatch);
    const pointers = askBatch(x, pointersBatch);
    if (settle(pointers)) return refuse("identity-conflict");

    // The exposed positions. Reserve p × r × c more demands before building any incoming question.
    const { exposed, contributors } = exposedPositions(x, pointers);
    const more = exposed.length * r * c;
    totals.demands(more);
    DiscoverWork.reserve(dw, more);

    // Batch 2: incoming at Ref(t), then at Occurrence(t, i) for each exposed i in increasing
    // order; at each target every role in Text order, then every column in slot order.
    const incomingBatch = newBatch();
    for (let i = -1; i < exposed.length; i += 1) {
      const keys = incomingTargetKeys(plan.roles, t, i < 0 ? null : exposed[i]!, vw);
      const binding = bindKeys("incoming", keys, vw);
      if (binding === null) throw new Error("incoming keys of a target have an exact key schema");
      buildBatch(x, binding, r, incomingBatch);
    }
    const incoming = askBatch(x, incomingBatch);
    visits.push(Object.freeze({
      ref: t, positions: Object.freeze([...pointers, ...incoming]), exposed: Object.freeze(exposed),
      contributors: Object.freeze(contributors.map((g) => Object.freeze(g))),
    }));
    if (settle(incoming)) return refuse("identity-conflict");

    // Only incoming rows of individually valid responses emit citations.
    explore(x, incoming, frontier);
  }
  if (failed || x.comparison.disagreement) return refuse("incomplete");

  // 3.21 once over every strict demand of both indexes and all visits, before any assembly.
  if (!closureRows(x, visits.flatMap((v) => v.positions))) return refuse("incomplete");

  if (label !== null) return { outcome: "passed" };
  return { outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, found: frontier.found, visits: Object.freeze(visits) };
}

/**
 * The run (3.29 §§1–5): correct with no tests and a constant fallback over one strict slot. The
 * fallback is checked before anything else, then the preflight of discover. Only the collision
 * tests supply a label, and such a run returns only its outcome. Only the limit tests supply
 * lower limits; a limit can never be enlarged. Standing is not judged here.
 */
export function runCorrect(
  seeds: unknown,
  roles: unknown,
  fallback: unknown,
  at: unknown,
  slot: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
): CorrectionRun | { readonly outcome: "passed" } {
  if (typeof fallback !== "string" || !FALLBACKS.includes(fallback)) {
    throw new TypeError("the fallback is exactly the Text ignore, dispute or suppress");
  }
  const rule = fallback as Fallback;
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, meter, (m) => DemandsWork.totals(m, bounds), "whole",
    (m) => CorrectWork.traversalMeter(DemandsWork.correctMeter(m)));
  const cw = DemandsWork.correctMeter(meter);
  CorrectWork.call(cw);
  const pairs: OpenPair[] = [];
  const x = traverseOf(plan, meter, label);
  const result = walkWhole(plan, x, (step, positions, frontier, visit) => {
    groupPairs(step, cw, visit, visit * plan.r * plan.c, positions, pairs, (source) => {
      const follow = rule !== "ignore";
      CorrectWork.pair(cw, follow);
      if (follow) frontier.encounter(source);
    });
  });
  if (result.outcome !== "passed") {
    CorrectWork.refuse(cw);
    return result;
  }
  if (label !== null) return { outcome: "passed" };

  // The positions of each pair in increasing order, by one counted merge sort per pair.
  const done = pairs.map((p) => orderedPair(p, x.dw));
  return {
    outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, visits: result.visits, pairs: Object.freeze(done),
    fallback: rule, rule: null, judgments: null, dispositions: null,
  };
}

/**
 * The run (3.31 §§1–5): correct under a bound 3.30 rule over one strict slot. The rule handle is
 * checked before anything else, then the preflight of discover. Labels and lower limits as in
 * runCorrect; only private tests lower the rule allowance. Standing is not judged here.
 */
export function runFollow(
  seeds: unknown,
  roles: unknown,
  rule: unknown,
  at: unknown,
  slot: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
  ruleLimits: unknown = RULE_LIMITS,
): CorrectionRun | { readonly outcome: "passed" } {
  const session = startRule(rule, ruleLimits);
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, meter, (m) => DemandsWork.totals(m, bounds), "whole",
    (m) => CorrectWork.traversalMeter(DemandsWork.correctMeter(m)));
  const cw = DemandsWork.correctMeter(meter);
  CorrectWork.call(cw);
  CorrectWork.ruleCall(cw);
  const rules: Rules = { session, judgments: [], dispositions: [] };
  const pairs: CorrectionPair[] = [];
  const x = traverseOf(plan, meter, label);
  const result = walkWhole(plan, x, (step, positions, frontier, visit) => {
    followPairs(step, cw, rules, visit, visit * plan.r * plan.c, positions, frontier, pairs);
  });
  if (result.outcome !== "passed") {
    CorrectWork.refuse(cw);
    return result;
  }
  if (label !== null) return { outcome: "passed" };
  return {
    outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, visits: result.visits, pairs: Object.freeze(pairs),
    fallback: session.fallback, rule: session.rule, judgments: Object.freeze(rules.judgments), dispositions: Object.freeze(rules.dispositions),
  };
}

/**
 * The run (3.34 §§1–6 with 3.36): correct(D, S, roles, H, P, rule) with an explicit column array
 * and three slots of column positions. The rule handle is checked first, then the preflight of
 * prepareEndpoints. At each reached t, in visit order:
 *
 * 1. the incoming batch in S (role order, then S order), three passes; a known identity
 *    conflict refuses here;
 * 2. the rows of every individually valid response grouped by source in first encounter order,
 *    even when a failed sibling blocks matching;
 * 3. for each witnessed pair, each selected field in name order finds or reserves the read of its
 *    exact (index, Ref), reserving the slot width once per new read; then, under a rule with a
 *    pointer or correlate site, the pair finds or reserves the one pointers(n) read in S of its exact source n,
 *    one use per pair whatever its sites, roles or prospects;
 * 4. one batch of the new endpoint reads' demands, in first use then slot order, followed by the
 *    new source reads' demands, in first pair encounter then S order, all built and charged before
 *    its first callback, three passes; a known identity conflict refuses here;
 * 5. each new endpoint read with every component response individually valid gets its one-key
 *    union and projection once, each such source read its one-key union and prepared input once;
 *    any failed component fails the read for good;
 * 6. each pair in encounter order is judged on its exact resolved pair, sorted group and prepared
 *    source input unless a read it uses failed or, under a rule with matching, an incoming request
 *    at t failed.
 *
 * Then any failed demand or inventory disagreement refuses incomplete, then one implied-row check
 * over all incoming, endpoint and source demands. Standing is the caller's. Labels and lower limits
 * as in runFollow.
 */
export function runEndpoints(
  seeds: unknown,
  roles: unknown,
  rule: unknown,
  at: unknown,
  columns: unknown,
  slotS: unknown,
  slotH: unknown,
  slotP: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: EndpointLimits = { joint: LIMITS, rule: RULE_LIMITS, pairNodes: MAX_NODES },
): (CorrectionRun & { readonly endpoints?: EndpointRun }) | { readonly outcome: "passed" } {
  const session = startSourceRule(rule, limits.rule);
  const bounds = boundsOf(limits.joint);
  const pairNodes = limits.pairNodes;
  if (!Number.isSafeInteger(pairNodes) || pairNodes < 0 || pairNodes > MAX_NODES) throw new TypeError("a private limit can only be lowered");
  const plan = prepareEndpoints(seeds, roles, at, columns, slotS, slotH, slotP, meter, (m) => DemandsWork.totals(m, bounds),
    (m) => CorrectWork.traversalMeter(DemandsWork.correctMeter(m)));
  const cw = DemandsWork.correctMeter(meter);
  const rw = DemandsWork.responseMeter(meter);
  const vw = ResponseWork.valueMeter(rw);
  const comparison = new Comparison(meter, label);
  const xs: Traverse = {
    c: plan.c, prefixes: plan.prefixes, routes: plan.routes, requests: plan.requests, totals: plan.totals, dw: plan.dw,
    cw: DemandsWork.coverageMeter(meter), rw, work: ValueWork.budget(vw), comparison,
  };
  // The standalone acquirer: every demand is new, reserved before its questions are built.
  const acquirer: Acquirer = {
    x: xs,
    target(n) { plan.totals.demands(n); },
    read(width) { plan.totals.demands(width); },
    ask(parts) {
      const batch = newBatch();
      for (const part of parts) slotBatch(xs, part.binding, part.keys, part.slot, part.dw, batch);
      return askBatch(xs, batch);
    },
  };
  const run = traverseEndpoints({ ...plan, names: plan.names }, session, acquirer, pairNodes, meter);
  if (run.outcome !== "passed") return run;

  // 3.21 once over every distinct incoming, endpoint and source demand together, skipped for none.
  const e = run.endpoints;
  const all = [...run.visits.flatMap((v) => v.positions), ...e.positions, ...e.sources.positions];
  if (!closureRows(xs, all)) {
    DiscoverWork.refuse(plan.dw);
    CorrectWork.refuse(cw);
    return { outcome: "incomplete" };
  }
  if (label !== null) return { outcome: "passed" };
  return run;
}

/**
 * How one correction obtains its answers: alone, every demand new and reserved as a demand; or as
 * one step of a run of reads and corrections, every question numbered by first use across the run
 * and only new entries charged (docs/alg2/3-45-shared-evidence.md).
 */
export interface Acquirer {
  /** The columns, totals, meters and the one comparison of the call or run. */
  readonly x: Traverse;
  /** A newly queued target: r × |S| more demands, or logical uses in a run. */
  target(n: number): void;
  /** A new local endpoint or source read: its slot width. */
  read(width: number): void;
  /** One batch, built and charged before its first callback; one Position per demand in order. */
  ask(parts: readonly BatchPart[]): Position[];
}
