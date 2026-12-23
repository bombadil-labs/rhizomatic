// Shared byte-level checking and continuing comparison across operations.

import { askAnswer, askPins } from "./acquire.ts";
import {
  buildQuestion, questionOctets, requestSuffix,
} from "./request.ts";
import { Budget } from "./budget.ts";
import {
  type CheckedColumns, type Plan, prepareCheckedStepwise, prepareStepwise,
  questionIndex, type SequenceColumns, type SequenceEntry, type Use,
} from "./sequence.ts";
import type { State as CoverageState } from "./coverage.ts";
import type { Snap } from "./demands.ts";
import { openCoverage } from "./decisions/coverage.ts";
import { type IndividualResponse, runImplied } from "./decisions/response.ts";
import {
  type BatchPart, checkAt, Comparison, decideAt, type Failure, type Position,
  type Traverse, type UseKind,
} from "./decisions/position.ts";

export {
  type BodyEvidence, Coverage, coverageAuthorities, coverageBodies, type CoverageFields,
  coverageIssuers, coverageReport, type CoverageResult, decideCoverage, inspectCoverage, isCoverage,
  type IssuerEvidence,
} from "./decisions/coverage.ts";
export {
  checkResponse, IndividualResponse, inspectResponse, isIndividualResponse, responseBodies,
  type ResponseFields, type ResponseResult, responseValue, type RowEvidence,
  rowEvidence, runImplied, runResponse,
} from "./decisions/response.ts";
export {
  type Acquirer, type BatchPart, type Failure, type Position, responseRows, type UseKind,
} from "./decisions/position.ts";
export type { CorrectionPair, CorrectionRun, DiscoveryVisit, Fallback } from "./decisions/correction.ts";
export {
  type EndpointPlan, type EndpointRead, type EndpointRun, type SourceRead,
  type SourceRun, traverseEndpoints,
} from "./decisions/endpoints.ts";
export {
  type DiscoveryPlan, type PartsVisitRun, traverseDiscovery, traverseDiscoveryParts,
} from "./decisions/shared-discovery.ts";

export function runListedJoint(
  snaps: readonly Snap[],
  budget: Budget,
): { readonly outcome: "passed" | Failure; readonly states: readonly CoverageState[] } {
  const comparison = new Comparison(null);
  const positions: Position[] = [];
  for (const snap of snaps) {
    const decided = decideAt(snap.request, snap.entries, snap.lookup, null, budget);
    const strict = snap.mode === "strict" ? checkAt(snap.request, decided.coverage, snap.supplied!, budget) : null;
    comparison.encounter(decided.encountered);
    if (strict !== null) comparison.encounter(strict.accepted);
    comparison.inventory(snap.request, decided.coverage);
    positions.push(Object.freeze({ mode: snap.mode, request: snap.request, coverage: decided.coverage, response: strict?.response ?? null }));
  }
  const outcome = comparison.outcome(positions);
  if (outcome !== "passed") return { outcome, states: [] };
  return {
    outcome: "passed",
    states: positions.map((p) => {
      if (!p.coverage.ok || p.coverage.coverage === null) throw new Error("a passed comparison lacks a coverage");
      return openCoverage(p.coverage.coverage);
    }),
  };
}

/** The outcome of one step of a stepper. A passed step carries its uses in local demand order. */
type StepOutcome =
  | { readonly outcome: "passed"; readonly uses: readonly Use[] }
  | { readonly outcome: Failure };

class Stepper {
  readonly #columns: SequenceColumns;
  readonly #budget: Budget;
  readonly #comparison: Comparison;
  readonly #intern: ReturnType<typeof questionIndex>;
  /** Each entry occurs once in the first table, and once in the second if it needs delivery. */
  readonly #tables = Object.freeze({ byFirstUse: [] as SequenceEntry[], byFirstStrictUse: [] as SequenceEntry[] });
  /** Each strict entry's one Position, to its entry number. */
  readonly #positions = new Map<Position, number>();
  /** Every logical use in the order asked: step, kind, local demand and entry. */
  readonly #log: { step: number[]; kind: UseKind[]; demand: number[]; entry: number[] } = Object.freeze({ step: [], kind: [], demand: [], entry: [] });
  #steps = 0;
  #open = true;
  /** Inside one correction of a run of reads and corrections, between open and close. */
  #inStep = false;
  /** Whether the current correction has added an entry. */
  #added = false;

  private constructor(columns: SequenceColumns, label: ((ref: Uint8Array) => Uint8Array) | null, budget: Budget) {
    this.#columns = columns;
    this.#budget = budget;
    this.#comparison = new Comparison(label);
    this.#intern = questionIndex();
  }

  static start(columns: SequenceColumns, label: ((ref: Uint8Array) => Uint8Array) | null, budget: Budget): Stepper {
    return new Stepper(columns, label, budget);
  }

  /** The distinct (column, q) entries so far. */
  get entries(): number { return this.#tables.byFirstUse.length; }

  reserve(uses: number): void {
    if (!this.#open && !this.#inStep) throw new Error("a closed stepper takes no further step");
    try {
      this.#budget.spendKeyColumns(uses);
    } catch (e) {
      this.#open = false;
      this.#inStep = false;
      throw e;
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
    this.#open = false;
    this.#steps += 1;
    const { prefixes, routes } = this.#columns;
    const budget = this.#budget;
    const entries = this.#tables.byFirstUse;
    const comparison = this.#comparison;

    const uses: SequenceEntry[] = [];
    for (let i = 0; i < plan.k; i += 1) {
      for (const column of plan.slot) {
        const octets = questionOctets(prefixes[column]!, plan.binding, i, budget);
        budget.checkItemOctets(octets, "request");
        budget.spendOutputOctets(octets, "sequence questions");
        const q = buildQuestion(prefixes[column]!, plan.binding, i, budget);
        const question = requestSuffix(q);
        const number = this.#intern(column, question, entries.length);
        this.#use(plan.mode === "probe" ? "probe" : "read", uses.length, number);
        if (number < entries.length) {
          uses.push(entries[number]!);
          continue;
        }
        const entry: SequenceEntry = {
          number, column, request: q, roster: null, supplied: null, coverage: null, response: null, position: null,
        };
        entries.push(entry);
        uses.push(entry);
      }
    }

    for (const e of uses) {
      if (e.roster !== null) continue;
      e.roster = askPins(routes[e.column]!.pins, e.request, budget);
    }
    if (plan.mode === "strict") {
      const firsts = firstStrict(uses);
      for (const e of firsts) routes[e.column]!.gate?.(e.request);
      for (const e of firsts) {
        const answer = routes[e.column]!.answer;
        if (answer === null) throw new Error("a column of a strict slot has an answer function");
        e.supplied = askAnswer(answer, e.request, budget);
      }
    }
    let added = false;
    for (const e of uses) {
      if (e.coverage === null) {
        const decided = decideAt(e.request, e.roster!, routes[e.column]!.lookup, null, budget);
        e.coverage = decided.coverage;
        comparison.encounter(decided.encountered);
        comparison.inventory(e.request, decided.coverage);
      }
      if (plan.mode === "strict" && e.response === null) {
        const checked = checkAt(e.request, e.coverage, e.supplied!, budget);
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
      if (!runImplied(answers, budget)) return { outcome: "incomplete" };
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
    const budget = this.#budget;
    const entries = this.#tables.byFirstUse;
    const comparison = this.#comparison;

    const uses: SequenceEntry[] = [];
    const fresh: SequenceEntry[] = [];
    const firsts: SequenceEntry[] = [];
    const upgraded = new Set<SequenceEntry>();
    for (const part of parts) {
      let d = part.first;
      for (let i = 0; i < part.keys; i += 1) {
        for (const column of part.slot) {
          const octets = questionOctets(prefixes[column]!, part.binding, i, budget);
          budget.checkItemOctets(octets, "request");
          budget.spendOutputOctets(octets, "sequence questions");
          const q = buildQuestion(prefixes[column]!, part.binding, i, budget);
          const number = this.#intern(column, requestSuffix(q), entries.length);
          this.#use(part.kind, d++, number);
          if (number < entries.length) {
            const e = entries[number]!;
            uses.push(e);
            if (e.position === null && e.supplied === null && !upgraded.has(e)) {
              upgraded.add(e);
              firsts.push(e);
            }
            continue;
          }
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
      e.roster = askPins(routes[e.column]!.pins, e.request, budget);
    }
    for (const e of firsts) routes[e.column]!.gate?.(e.request);
    for (const e of firsts) {
      const answer = routes[e.column]!.answer;
      if (answer === null) throw new Error("a column of a correction slot has an answer function");
      e.supplied = askAnswer(answer, e.request, budget);
    }
    const positions: Position[] = [];
    for (const e of uses) {
      if (e.position === null) {
        if (e.coverage === null) {
          const decided = decideAt(e.request, e.roster!, routes[e.column]!.lookup, null, budget);
          e.coverage = decided.coverage;
          comparison.encounter(decided.encountered);
          comparison.inventory(e.request, decided.coverage);
        }
        const checked = checkAt(e.request, e.coverage, e.supplied!, budget);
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
      c: prefixes.length, prefixes, routes, budget: this.#budget, comparison: this.#comparison,
    };
  }

  rows(): boolean {
    if (!this.#inStep) throw new Error("rows are checked inside an open correction");
    if (!this.#added) return true;
    const answers = this.#tables.byFirstStrictUse.map((e) => {
      if (e.response === null || !e.response.ok) throw new Error("a passed step holds checked responses");
      return { request: e.request, response: e.response.response };
    });
    return runImplied(answers, this.#budget);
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

interface CorrectionStepper {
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
  budget: Budget = new Budget(),
): SharedStepper {
  return Stepper.start(columns, label, budget);
}

export function startSequence(
  at: bigint | null,
  columns: readonly unknown[],
  count: number,
  widths: number,
  answering: ReadonlySet<number>,
  reserved: number,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  budget: Budget,
  checked: CheckedColumns | null = null,
) {
  const prepared = checked === null
    ? prepareStepwise(at, columns, count, widths, answering, reserved, budget)
    : prepareCheckedStepwise(checked, count, widths, answering, reserved, budget);
  return { names: prepared.names, stepper: Stepper.start(prepared, label, budget) };
}
