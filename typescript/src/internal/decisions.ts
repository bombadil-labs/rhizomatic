// Shared byte-level checking and continuing comparison across operations.

import { type Acquisition, askAnswer, askPins, prepare, type Route } from "./acquire.ts";
import type { Qualification } from "../evidence.ts";
import {
  bindKeys, buildQuestion, type ColumnPrefix, type KeyBinding, MAX_REQUEST_OCTETS, questionOctets,
  type Request, requestInventory, requestSuffix,
} from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { freshFractionBudget, type FractionBudget } from "./fractions.ts";
import {
  type CheckedColumns, DEFAULT_SEQUENCE_LIMITS, MAX_SLOT_ENTRIES, MAX_STEPS, MAX_USE_OCTETS,
  MAX_USES, type Plan, prepareCheckedStepwise, prepareSequence, prepareStepwise, questionIndex,
  type SequenceColumns, type SequenceEntry, type SequenceLimits, type SequenceRun, type Use,
} from "./sequence.ts";
import { MAX_NODES, RULE_LIMITS } from "../value.ts";
import { incomingTargetKeys, pointersKeys, seedRefs } from "./value/discovery.ts";
import { startRule, startSourceRule } from "./value/rule-session.ts";
import { demandsPerRef, Frontier, prepareDiscovery, prepareEndpoints } from "./discover.ts";
import type { State as CoverageState } from "./coverage.ts";
import { type Demand, type Snap, snapshot } from "./demands.ts";
import { Encounters } from "./identity.ts";
import { type Limits, LIMITS, Totals } from "./totals.ts";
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

export interface Traversal {
  readonly position: number;
  readonly label: (ref: Uint8Array) => Uint8Array;
}

export function runJoint(
  demands: readonly Demand[],
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
  traversal: Traversal | null = null,
  fractions: FractionBudget = freshFractionBudget(),
): Joint {
  const bounds = { ...LIMITS };
  for (const k of Object.keys(LIMITS) as (keyof Limits)[]) {
    const n = limits[k];
    if (!Number.isInteger(n) || n < 0 || n > LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    bounds[k] = n;
  }
  const totals = new Totals(bounds);
  const snaps = snapshot(demands, totals);
  return runSnaps(snaps, totals, label, traversal, fractions);
}

export function runAcquisition(input: Acquisition, fractions: FractionBudget = freshFractionBudget()) {
  const { names, snaps, totals } = prepare(input);
  return { names, joint: runSnaps(snaps, totals, null, null, fractions) };
}

export function runListedJoint(
  snaps: readonly Snap[],
  totals: Totals,
  fractions: FractionBudget = freshFractionBudget(),
): { readonly outcome: "passed" | Failure; readonly states: readonly CoverageState[] } {
  const joint = runSnaps(snaps, totals, null, null, fractions);
  if (joint.outcome !== "passed") return { outcome: joint.outcome, states: [] };
  return {
    outcome: "passed",
    states: joint.positions.map((p) => {
      if (!p.coverage.ok || p.coverage.coverage === null) throw new Error("a passed comparison lacks a coverage");
      return openCoverage(p.coverage.coverage);
    }),
  };
}

function runSnaps(
  snaps: readonly Snap[],
  totals: Totals,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  traversal: Traversal | null,
  fractions: FractionBudget,
): Joint {
  const comparison = new Comparison(label);
  const positions: Position[] = [];

  snaps.forEach((snap, i) => {
    const symbolic = traversal !== null && traversal.position === i ? traversal.label : null;
    const decided = decideAt(snap.request, snap.entries, snap.lookup, symbolic, totals, fractions);
    const strict = snap.mode === "strict" ? checkAt(snap.request, decided.coverage, snap.supplied!, fractions) : null;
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

class Comparison {
  readonly #identity: Encounters;
  readonly #inventories = new Map<string, Qualification>();
  #disagreement = false;

  constructor(label: ((ref: Uint8Array) => Uint8Array) | null) {
    this.#identity = new Encounters(label);
  }

  /** Whether two unequal bodies were encountered at one address so far. */
  get conflict(): boolean { return this.#identity.conflict; }
  /** Whether two established decisions disagreed on the qualification of one inventory so far. */
  get disagreement(): boolean { return this.#disagreement; }

  /** Compare accepted bodies at their checked Refs with the representative at each address. */
  encounter(bodies: readonly { readonly ref: Uint8Array; readonly bytes: Uint8Array }[]): void {
    for (const b of bodies) this.#identity.encounter(b.ref, b.bytes);
  }

  /** The inventory qualification of an established decision, probes and unavailable included. */
  inventory(request: Request, coverage: Position["coverage"]): void {
    if (!coverage.ok) return;
    const inventory = requestInventory(request);
    const first = this.#inventories.get(inventory);
    if (first === undefined) {
      this.#inventories.set(inventory, coverage.qualification);
    } else if (first !== coverage.qualification) {
      this.#disagreement = true; // unknown (2) is a qualification like any other
    }
  }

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

class Stepper {
  readonly #columns: SequenceColumns;
  readonly #totals: Totals;
  readonly #fractions: FractionBudget;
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
  private constructor(columns: SequenceColumns, label: ((ref: Uint8Array) => Uint8Array) | null,
    bounds: ReturnType<typeof sequenceBounds>, reserved: number, fractions: FractionBudget) {
    this.#columns = columns;
    this.#totals = new Totals(bounds.joint);
    this.#fractions = fractions;
    this.#comparison = new Comparison(label);
    this.#intern = questionIndex();
    this.#useOctets = bounds.useOctets;
    this.#maxUses = bounds.uses;
    this.#uses = reserved;
  }

  static start(columns: SequenceColumns, label: ((ref: Uint8Array) => Uint8Array) | null,
    bounds: ReturnType<typeof sequenceBounds>, reserved: number, fractions: FractionBudget): Stepper {
    return new Stepper(columns, label, bounds, reserved, fractions);
  }

  /** The distinct (column, q) entries so far. */
  get entries(): number { return this.#tables.byFirstUse.length; }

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

  step(plan: Plan): StepOutcome {
    if (!this.#open) throw new Error("a closed stepper takes no further step");
    this.#open = false; // reopened only when this step passes
    this.#steps += 1;
    const { prefixes, routes } = this.#columns;
    const totals = this.#totals;
    const entries = this.#tables.byFirstUse;
    const comparison = this.#comparison;

    // Every question of this step, sized and built before its first callback: key order, then slot order.
    const uses: SequenceEntry[] = [];
    for (let i = 0; i < plan.k; i += 1) {
      for (const column of plan.slot) {
        const octets = questionOctets(prefixes[column]!, plan.binding, i);
        if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
        this.#logical += octets;
        if (this.#logical > this.#useOctets) throw new ExecutionLimit(`a sequence builds more than ${this.#useOctets} octets of questions`);
        const q = buildQuestion(prefixes[column]!, plan.binding, i);
        const question = requestSuffix(q);
        const number = this.#intern(column, question, entries.length);
        this.#use(plan.mode === "probe" ? "probe" : "read", uses.length, number);
        if (number < entries.length) {
          uses.push(entries[number]!);
          continue;
        }
        totals.demands(1);
        totals.octets(octets); // each distinct q once in delivered octets
        const entry: SequenceEntry = {
          number, column, request: q, roster: null, supplied: null, coverage: null, response: null, position: null,
        };
        entries.push(entry);
        uses.push(entry);
      }
    }

    for (const e of uses) {
      if (e.roster !== null) continue;
      e.roster = askPins(routes[e.column]!.pins, e.request, totals);
    }
    if (plan.mode === "strict") {
      // First strict uses (new or probed so far) must pass the verification gate before the step's first answer.
      const firsts = firstStrict(uses);
      for (const e of firsts) routes[e.column]!.gate?.(e.request);
      for (const e of firsts) {
        const answer = routes[e.column]!.answer;
        if (answer === null) throw new Error("a column of a strict slot has an answer function");
        e.supplied = askAnswer(answer, e.request, totals);
      }
    }
    let added = false;
    for (const e of uses) {
      if (e.coverage === null) {
        // Coverage on first use only, through this column's own lookup.
        const decided = decideAt(e.request, e.roster!, routes[e.column]!.lookup, null, totals, this.#fractions);
        e.coverage = decided.coverage;
        comparison.encounter(decided.encountered);
        comparison.inventory(e.request, decided.coverage);
      }
      if (plan.mode === "strict" && e.response === null) {
        // Candidates and response once, on first strict use, under the entry's original coverage.
        const checked = checkAt(e.request, e.coverage, e.supplied!, this.#fractions);
        e.response = checked.response;
        this.#strictPosition(e);
        comparison.encounter(checked.accepted);
        this.#tables.byFirstStrictUse.push(e);
        added = true;
      }
    }

    // The joint outcome of this step: a reached conflict wins, then any failed use or disagreement.
    const outcome = comparison.outcome(uses.map((e) => ({ coverage: e.coverage!, response: plan.mode === "strict" ? e.response : null })));
    if (outcome !== "passed") return { outcome };
    if (added) {
      const answers = this.#tables.byFirstStrictUse.map((e) => {
        if (e.response === null || !e.response.ok) throw new Error("a passed step holds checked responses");
        return { request: e.request, response: e.response.response };
      });
      if (!runImplied(answers)) return { outcome: "incomplete" };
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

  /** Begin one correction step. Only close reopens the stepper. */
  open(): void {
    if (!this.#open) throw new Error("a closed stepper takes no further step");
    this.#open = false;
    this.#inStep = true;
    this.#added = false;
    this.#steps += 1;
  }

  ask(parts: readonly BatchPart[]): Position[] {
    if (!this.#inStep) throw new Error("a batch belongs to an open correction");
    const { prefixes, routes } = this.#columns;
    const totals = this.#totals;
    const entries = this.#tables.byFirstUse;
    const comparison = this.#comparison;

    const uses: SequenceEntry[] = [];
    const fresh: SequenceEntry[] = [];
    /** The first strict uses of this batch in demand order, new or only probed before. */
    const firsts: SequenceEntry[] = [];
    const upgraded = new Set<SequenceEntry>();
    for (const part of parts) {
      let d = part.first;
      for (let i = 0; i < part.keys; i += 1) {
        for (const column of part.slot) {
          const octets = questionOctets(prefixes[column]!, part.binding, i);
          if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
          this.#logical += octets;
          if (this.#logical > this.#useOctets) throw new ExecutionLimit(`a sequence builds more than ${this.#useOctets} octets of questions`);
          const q = buildQuestion(prefixes[column]!, part.binding, i);
          const number = this.#intern(column, requestSuffix(q), entries.length);
          this.#use(part.kind, d++, number);
          if (number < entries.length) {
            const e = entries[number]!;
            uses.push(e);
            // An entry only probed so far asks its answer once under its original coverage, with no new pin.
            if (e.position === null && e.supplied === null && !upgraded.has(e)) {
              upgraded.add(e);
              firsts.push(e);
            }
            continue;
          }
          totals.demands(1);
          totals.octets(octets);
          const entry: SequenceEntry = {
            number, column, request: q, roster: null, supplied: null, coverage: null, response: null, position: null,
          };
          entries.push(entry);
          uses.push(entry);
          fresh.push(entry);
          upgraded.add(entry);
          firsts.push(entry);
        }
      }
    }

    for (const e of fresh) {
      e.roster = askPins(routes[e.column]!.pins, e.request, totals);
    }
    for (const e of firsts) routes[e.column]!.gate?.(e.request);
    for (const e of firsts) {
      const answer = routes[e.column]!.answer;
      if (answer === null) throw new Error("a column of a correction slot has an answer function");
      e.supplied = askAnswer(answer, e.request, totals);
    }
    // Coverage on first use and the response check on first strict use, under the entry's own
    // original coverage, in demand order.
    const positions: Position[] = [];
    for (const e of uses) {
      if (e.position === null) {
        if (e.coverage === null) {
          const decided = decideAt(e.request, e.roster!, routes[e.column]!.lookup, null, totals, this.#fractions);
          e.coverage = decided.coverage;
          comparison.encounter(decided.encountered);
          comparison.inventory(e.request, decided.coverage);
        }
        const checked = checkAt(e.request, e.coverage, e.supplied!, this.#fractions);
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

  traverse(): Traverse {
    const { prefixes, routes } = this.#columns;
    return {
      c: prefixes.length, prefixes, routes, totals: this.#totals, comparison: this.#comparison, fractions: this.#fractions,
    };
  }

  rows(): boolean {
    if (!this.#inStep) throw new Error("rows are checked inside an open correction");
    if (!this.#added) return true;
    const answers = this.#tables.byFirstStrictUse.map((e) => {
      if (e.response === null || !e.response.ok) throw new Error("a passed step holds checked responses");
      return { request: e.request, response: e.response.response };
    });
    return runImplied(answers);
  }

  /** A semantic refusal of the current correction. The stepper stays closed. */
  refuse(): void {
    this.#inStep = false;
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

export interface BatchPart {
  readonly kind: Exclude<UseKind, "read">;
  /** The local demand number of the part's first question. */
  readonly first: number;
  readonly binding: KeyBinding;
  readonly keys: number;
  readonly slot: readonly number[];
}

export interface CorrectionStepper {
  open(): void;
  ask(parts: readonly BatchPart[]): Position[];
  traverse(): Traverse;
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

export function startSharedStepper(
  columns: SequenceColumns,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  bounds: ReturnType<typeof sequenceBounds>,
  reserved: number,
  fractions: FractionBudget = freshFractionBudget(),
): SharedStepper {
  return Stepper.start(columns, label, bounds, reserved, fractions);
}

export function startSequence(
  at: bigint | null,
  columns: readonly unknown[],
  count: number,
  widths: number,
  answering: ReadonlySet<number>,
  reserved: number,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  limits: SequenceLimits,
  checked: CheckedColumns | null = null,
  fractions: FractionBudget = freshFractionBudget(),
) {
  const bounds = sequenceBounds(limits);
  const prepared = checked === null
    ? prepareStepwise(at, columns, count, widths, answering, reserved, bounds)
    : prepareCheckedStepwise(checked, count, widths, answering, reserved, bounds);
  return { names: prepared.names, stepper: Stepper.start(prepared, label, bounds, reserved, fractions) };
}

export function runSequence(
  at: unknown,
  columns: unknown,
  steps: unknown,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: SequenceLimits = DEFAULT_SEQUENCE_LIMITS,
  fractions: FractionBudget = freshFractionBudget(),
): SequenceRun | { readonly outcome: "passed" } {
  const bounds = sequenceBounds(limits);
  const prepared = prepareSequence(at, columns, steps, bounds.uses);
  const stepper = Stepper.start(prepared, label, bounds, 0, fractions);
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
  readonly totals: Totals;
  readonly comparison: Comparison;
  readonly fractions: FractionBudget;
}

function traverseOf(
  plan: ReturnType<typeof prepareDiscovery>,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  fractions: FractionBudget,
): Traverse {
  return {
    c: plan.c, prefixes: plan.prefixes, routes: plan.routes, totals: plan.totals,
    comparison: new Comparison(label), fractions,
  };
}

export function runDiscover(
  seeds: unknown,
  roles: unknown,
  at: unknown,
  slot: unknown,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
): DiscoveryRun | { readonly outcome: "passed" } {
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, () => new Totals(bounds));
  const x = traverseOf(plan, label, freshFractionBudget());
  const result = walkWhole(plan, x, explore);
  if (label !== null && result.outcome === "passed") return { outcome: "passed" };
  return result;
}

export function runDiscoverParts(
  seeds: unknown,
  roles: unknown,
  at: unknown,
  slot: unknown,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
): PartsRun | { readonly outcome: "passed" } {
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, () => new Totals(bounds), "whole-and-parts");
  const { r, c, totals } = plan;
  const x = traverseOf(plan, label, freshFractionBudget());

  // Zero roles or zero seeds: no visits and no requests. The seeds are the reached set.
  const perRef = demandsPerRef("whole-and-parts", r, c);
  const visits: PartsVisit[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds), () => {
    totals.demands(perRef);
  });
  let failed = false;
  const settle = (positions: readonly Position[]): boolean => {
    const outcome = x.comparison.outcome(positions);
    if (outcome === "incomplete") failed = true;
    return outcome === "identity-conflict";
  };
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    // Batch 1: pointers at {ref = t} in slot order, built and sized before its first callback.
    const pointersBinding = bindKeys("pointers", pointersKeys(t));
    if (pointersBinding === null) throw new Error("a pointers key has an exact key schema");
    const pointersBatch = newBatch();
    buildBatch(x, pointersBinding, 1, pointersBatch);
    const pointers = askBatch(x, pointersBatch);
    if (settle(pointers)) return { outcome: "identity-conflict" };

    // The exposed positions. Reserve p × r × c more demands before building any incoming question.
    const { exposed, contributors } = exposedPositions(pointers);
    const more = exposed.length * r * c;
    totals.demands(more);

    // Batch 2: incoming at Ref(t), then at Occurrence(t, i) for each exposed i in increasing
    // order; at each target every role in Text order, then every column in slot order.
    const incomingBatch = newBatch();
    for (let i = -1; i < exposed.length; i += 1) {
      const keys = incomingTargetKeys(plan.roles, t, i < 0 ? null : exposed[i]!);
      const binding = bindKeys("incoming", keys);
      if (binding === null) throw new Error("incoming keys of a target have an exact key schema");
      buildBatch(x, binding, r, incomingBatch);
    }
    const incoming = askBatch(x, incomingBatch);
    visits.push(Object.freeze({
      ref: t, positions: Object.freeze([...pointers, ...incoming]), exposed: Object.freeze(exposed),
      contributors: Object.freeze(contributors.map((g) => Object.freeze(g))),
    }));
    if (settle(incoming)) return { outcome: "identity-conflict" };

    // Only incoming rows of individually valid responses emit citations.
    explore(incoming, frontier);
  }
  if (failed || x.comparison.disagreement) return { outcome: "incomplete" };

  if (!closureRows(visits.flatMap((v) => v.positions))) return { outcome: "incomplete" };

  if (label !== null) return { outcome: "passed" };
  return { outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, found: frontier.found, visits: Object.freeze(visits) };
}

export function runCorrect(
  seeds: unknown,
  roles: unknown,
  fallback: unknown,
  at: unknown,
  slot: unknown,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
): CorrectionRun | { readonly outcome: "passed" } {
  if (typeof fallback !== "string" || !FALLBACKS.includes(fallback)) {
    throw new TypeError("the fallback is exactly the Text ignore, dispute or suppress");
  }
  const rule = fallback as Fallback;
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, () => new Totals(bounds), "whole");
  const pairs: OpenPair[] = [];
  const x = traverseOf(plan, label, freshFractionBudget());
  const result = walkWhole(plan, x, (positions, frontier, visit) => {
    groupPairs(visit, visit * plan.r * plan.c, positions, pairs, (source) => {
      if (rule !== "ignore") frontier.encounter(source);
    });
  });
  if (result.outcome !== "passed") return result;
  if (label !== null) return { outcome: "passed" };

  // The positions of each pair in increasing order, by one merge sort per pair.
  const done = pairs.map((p) => orderedPair(p));
  return {
    outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, visits: result.visits, pairs: Object.freeze(done),
    fallback: rule, rule: null, judgments: null, dispositions: null,
  };
}

export function runFollow(
  seeds: unknown,
  roles: unknown,
  rule: unknown,
  at: unknown,
  slot: unknown,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
  ruleLimits: unknown = RULE_LIMITS,
): CorrectionRun | { readonly outcome: "passed" } {
  const session = startRule(rule, ruleLimits);
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, () => new Totals(bounds), "whole");
  const rules: Rules = { session, judgments: [], dispositions: [] };
  const pairs: CorrectionPair[] = [];
  const x = traverseOf(plan, label, freshFractionBudget());
  const result = walkWhole(plan, x, (positions, frontier, visit) => {
    followPairs(rules, visit, visit * plan.r * plan.c, positions, frontier, pairs);
  });
  if (result.outcome !== "passed") return result;
  if (label !== null) return { outcome: "passed" };
  return {
    outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, visits: result.visits, pairs: Object.freeze(pairs),
    fallback: session.fallback, rule: session.rule, judgments: Object.freeze(rules.judgments), dispositions: Object.freeze(rules.dispositions),
  };
}

export function runEndpoints(
  seeds: unknown,
  roles: unknown,
  rule: unknown,
  at: unknown,
  columns: unknown,
  slotS: unknown,
  slotH: unknown,
  slotP: unknown,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: EndpointLimits = { joint: LIMITS, rule: RULE_LIMITS, pairNodes: MAX_NODES },
): (CorrectionRun & { readonly endpoints?: EndpointRun }) | { readonly outcome: "passed" } {
  const session = startSourceRule(rule, limits.rule);
  const bounds = boundsOf(limits.joint);
  const pairNodes = limits.pairNodes;
  if (!Number.isSafeInteger(pairNodes) || pairNodes < 0 || pairNodes > MAX_NODES) throw new TypeError("a private limit can only be lowered");
  const plan = prepareEndpoints(seeds, roles, at, columns, slotS, slotH, slotP, () => new Totals(bounds));
  const comparison = new Comparison(label);
  const xs: Traverse = {
    c: plan.c, prefixes: plan.prefixes, routes: plan.routes, totals: plan.totals, comparison,
    fractions: freshFractionBudget(),
  };
  // The standalone acquirer: every demand is new, reserved before its questions are built.
  const acquirer: Acquirer = {
    x: xs,
    target(n) { plan.totals.demands(n); },
    read(width) { plan.totals.demands(width); },
    ask(parts) {
      const batch = newBatch();
      for (const part of parts) slotBatch(xs, part.binding, part.keys, part.slot, batch);
      return askBatch(xs, batch);
    },
  };
  const run = traverseEndpoints({ ...plan, names: plan.names }, session, acquirer, pairNodes);
  if (run.outcome !== "passed") return run;

  const e = run.endpoints;
  const all = [...run.visits.flatMap((v) => v.positions), ...e.positions, ...e.sources.positions];
  if (!closureRows(all)) return { outcome: "incomplete" };
  if (label !== null) return { outcome: "passed" };
  return run;
}

export interface Acquirer {
  /** The columns, totals, fraction budget and the one comparison of the call or run. */
  readonly x: Traverse;
  /** A newly queued target: r × |S| more demands, or logical uses in a run. */
  target(n: number): void;
  /** A new local endpoint or source read: its slot width. */
  read(width: number): void;
  ask(parts: readonly BatchPart[]): Position[];
}
