// Preflight and execution of a fixed sequence of already authorized operations
// (docs/alg2/3-25-reuse.md). Only ../demands.ts seals a passed run into Demands; this module
// returns the checked handles of each step to it and nothing to any other caller.
import { createHash } from "node:crypto";
import {
  bindKeys, buildQuestion, MAX_REQUEST_OCTETS, PrefixBudget, prefixOctets, questionOctets, requestScope, RequestWork,
  type ColumnPrefix, type IndexName, type KeyBinding, type Request,
} from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { setSize, ValueWork, type Value } from "../value.ts";
import { arrayLength, askAnswer, askPins, distinctNames, readColumn, type Access, type Route } from "./acquire.ts";
import type { Entry as RosterEntry } from "./coverage.ts";
import {
  checkAt, Comparison, decideAt, runImplied,
  type Coverage, type Failure, type IndividualResponse, type Position,
} from "./decisions.ts";
import { DemandsWork } from "./demands.ts";
import { ResponseWork, type Supplied } from "./response.ts";
import { SequenceWork } from "./sequence-work.ts";
import { LIMITS, type Limits } from "./totals.ts";

/** The local ceilings of one sequence, inclusive. A private execution policy, not a wire rule. */
export const MAX_STEPS = 16;
export const MAX_SEQUENCE_COLUMNS = 1_024;
/** Slot entries summed over steps. */
export const MAX_SLOT_ENTRIES = 1_024;
/** Logical uses summed over steps: each step's key count times its slot width. */
export const MAX_USES = 1_024;
/** Octets of every logical q, repeats included. */
export const MAX_USE_OCTETS = 16_777_216;

/** One operation of the sequence: its mode, access, index, checked key Set and slot of column positions. */
export interface SequenceStep {
  readonly mode: "probe" | "strict";
  readonly access: Access;
  readonly index: IndexName;
  readonly keys: Value;
  /** Distinct zero-based positions in the column array, in declared order. */
  readonly slot: readonly number[];
}

/** The private limits of one run. Only tests lower them; none can be raised. */
export interface SequenceLimits {
  readonly joint: Limits;
  readonly useOctets: number;
}

const DEFAULT_LIMITS: SequenceLimits = Object.freeze({ joint: LIMITS, useOctets: MAX_USE_OCTETS });

interface Plan {
  readonly mode: "probe" | "strict";
  readonly index: IndexName;
  readonly keys: Value;
  readonly binding: KeyBinding;
  readonly k: number;
  readonly slot: readonly number[];
}

/**
 * The whole input before any call out (3.25 §2): the meter, the clock, the column and step array
 * lengths, each step in order, then each column in array order and the distinct names. Every
 * field, length and own entry is read once and snapshotted, future steps included.
 */
function prepare(at: unknown, columns: unknown, steps: unknown, meter: DemandsWork) {
  const sw = DemandsWork.sequenceMeter(meter); // the private brand before reading caller fields
  SequenceWork.call(sw);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");
  if (!Array.isArray(columns)) throw new TypeError("the columns must be an array");
  const c = arrayLength(columns);
  if (c > MAX_SEQUENCE_COLUMNS) throw new ExecutionLimit(`a sequence has more than ${MAX_SEQUENCE_COLUMNS} columns`);
  if (!Array.isArray(steps)) throw new TypeError("the steps must be an array");
  const n = arrayLength(steps);
  if (n > MAX_STEPS) throw new ExecutionLimit(`a sequence has more than ${MAX_STEPS} steps`);

  const plans: Plan[] = [];
  const answering = new Set<number>();
  let entries = 0;
  let uses = 0;
  for (let s = 0; s < n; s += 1) {
    if (!Object.hasOwn(steps, s)) throw new TypeError("a step is missing");
    const raw: unknown = steps[s];
    if (typeof raw !== "object" || raw === null) throw new TypeError("each step must be an object");
    const step = raw as Record<string, unknown>;
    const mode: unknown = step.mode;
    if (mode !== "probe" && mode !== "strict") throw new TypeError("the mode is probe or strict");
    const access: unknown = step.access;
    if (access !== "indexed" && access !== "batch") throw new TypeError("the access is indexed or batch");
    const index: unknown = step.index;
    const keys: unknown = step.keys;
    // The index name, then the genuine key Set, then its exact key schema.
    const binding = bindKeys(index, keys as Value, vw);
    if (binding === null) throw new TypeError("the keys must be a Set of an exact key schema of the index");
    if (index === "all" && access !== "batch") throw new TypeError("the all index needs batch access");
    const slot: unknown = step.slot;
    if (!Array.isArray(slot)) throw new TypeError("a slot must be an array of column positions");
    const w = arrayLength(slot);
    entries += w;
    if (entries > MAX_SLOT_ENTRIES) throw new ExecutionLimit(`a sequence has more than ${MAX_SLOT_ENTRIES} slot entries`);
    const k = setSize(keys as Value);
    uses += k * w;
    if (uses > MAX_USES) throw new ExecutionLimit(`a sequence has more than ${MAX_USES} uses`);
    if (w === 0) throw new TypeError("a slot names at least one column");
    const positions: number[] = [];
    const seen = new Set<number>();
    for (let x = 0; x < w; x += 1) {
      if (!Object.hasOwn(slot, x)) throw new TypeError("a slot entry is missing");
      const v: unknown = slot[x];
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v >= c) {
        throw new TypeError("a slot entry must be a position in the column array");
      }
      if (seen.has(v)) throw new TypeError("a slot names each column once");
      seen.add(v);
      positions.push(v);
      if (mode === "strict") answering.add(v);
    }
    plans.push(Object.freeze({ mode, index: index as IndexName, keys: keys as Value, binding, k, slot: Object.freeze(positions) }));
  }

  // Every column in array order as in 3.24. Only a column of a strict slot is asked for answer.
  const requests = new RequestWork(vw);
  const budget = new PrefixBudget();
  const names: string[] = [];
  const prefixes: ColumnPrefix[] = [];
  const routes: Route[] = [];
  for (let j = 0; j < c; j += 1) {
    const cutoffsBefore = budget.cutoffs;
    const read = readColumn(columns, j, at as bigint | null, budget, requests, answering.has(j));
    names.push(read.name);
    prefixes.push(read.prefix);
    routes.push(read.route);
    SequenceWork.column(sw, budget.cutoffs - cutoffsBefore, prefixOctets(read.prefix));
  }
  distinctNames(names);
  return { plans, names: Object.freeze(names), prefixes, routes, requests };
}

/** One distinct (column, q), numbered by first use. Its facts are fixed once obtained. */
interface Entry {
  readonly number: number;
  readonly column: number;
  readonly request: Request;
  /** The index and full key pair of q: with the column, its identity. */
  readonly question: string;
  roster: RosterEntry[] | null;
  supplied: Supplied | null;
  coverage: Position["coverage"] | null;
  response: Position["response"];
}

/**
 * Entries by column and question. Each use hashes its question once and compares the whole
 * question only with an entry of the same digest: never a digest alone and never all pairs.
 */
class Index {
  readonly #meter: SequenceWork;
  readonly #entries = new Map<string, Entry[]>();
  constructor(meter: SequenceWork) { this.#meter = meter; }

  find(column: number, question: string): { readonly key: string; readonly entry: Entry | null } {
    SequenceWork.index(this.#meter, question.length);
    const key = `${column}:${createHash("sha256").update(question, "latin1").digest("base64")}`;
    for (const e of this.#entries.get(key) ?? []) {
      SequenceWork.compare(this.#meter, question.length);
      if (e.question === question) return { key, entry: e };
    }
    return { key, entry: null };
  }

  add(key: string, entry: Entry): void {
    const bucket = this.#entries.get(key);
    if (bucket === undefined) this.#entries.set(key, [entry]);
    else bucket.push(entry);
  }
}

/** The checked handles of one use. A probe use never carries a response. */
export interface Use {
  readonly entry: number;
  readonly request: Request;
  readonly coverage: Coverage;
  readonly response: IndividualResponse | null;
}

export interface StepRun {
  readonly mode: "probe" | "strict";
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: readonly string[];
  readonly uses: readonly Use[];
}

export type SequenceRun =
  | { readonly outcome: "passed"; readonly entries: number; readonly steps: readonly StepRun[] }
  | { readonly outcome: Failure; readonly step: number };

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
  limits: SequenceLimits = DEFAULT_LIMITS,
): SequenceRun | { readonly outcome: "passed" } {
  const sw = DemandsWork.sequenceMeter(meter);
  const bounds = { ...LIMITS };
  for (const k of Object.keys(LIMITS) as (keyof Limits)[]) {
    const n = limits.joint[k];
    if (!Number.isInteger(n) || n < 0 || n > LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    bounds[k] = n;
  }
  const useOctets = limits.useOctets;
  if (!Number.isInteger(useOctets) || useOctets < 0 || useOctets > MAX_USE_OCTETS) throw new TypeError("a private limit can only be lowered");

  const { plans, names, prefixes, routes, requests } = prepare(at, columns, steps, meter);
  const totals = DemandsWork.totals(meter, bounds);
  const cw = DemandsWork.coverageMeter(meter);
  const rw = DemandsWork.responseMeter(meter);
  const work = ValueWork.budget(ResponseWork.valueMeter(rw));
  const comparison = new Comparison(meter, label);
  const scratch = new RequestWork(); // the index's question copies charge only their own Work
  const index = new Index(sw);
  const entries: Entry[] = [];
  const strict: Entry[] = []; // in order of first strict use
  const done: { readonly plan: Plan; readonly uses: readonly Entry[] }[] = [];
  let logical = 0;

  for (let s = 0; s < plans.length; s += 1) {
    const plan = plans[s]!;
    SequenceWork.step(sw);

    // Every question of this step, sized and built before its first callback: key order, then slot order.
    const uses: Entry[] = [];
    for (let i = 0; i < plan.k; i += 1) {
      for (const column of plan.slot) {
        const octets = questionOctets(prefixes[column]!, plan.binding, i, requests);
        if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
        logical += octets;
        if (logical > useOctets) throw new ExecutionLimit(`a sequence builds more than ${useOctets} octets of questions`);
        SequenceWork.use(sw, octets);
        const q = buildQuestion(prefixes[column]!, plan.binding, i, requests);
        const question = requestScope(q, scratch).question;
        const found = index.find(column, question);
        if (found.entry !== null) {
          SequenceWork.hit(sw);
          uses.push(found.entry);
          continue;
        }
        totals.demands(1);
        totals.octets(octets); // each distinct q once in delivered octets
        const entry: Entry = {
          number: entries.length, column, request: q, question, roster: null, supplied: null, coverage: null, response: null,
        };
        index.add(found.key, entry);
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
      for (const e of uses) {
        if (e.supplied !== null) continue;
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
        comparison.encounter(checked.accepted);
        strict.push(e);
        added = true;
      }
    }

    // The joint outcome of this step: a reached conflict wins, then any failed use or disagreement.
    const outcome = comparison.outcome(uses.map((e) => ({ coverage: e.coverage!, response: plan.mode === "strict" ? e.response : null })));
    if (outcome !== "passed") {
      SequenceWork.refuse(sw);
      return { outcome, step: s };
    }
    // 3.21 over every distinct strict entry so far, once per step that adds a strict answer.
    if (added) {
      SequenceWork.rowCheck(sw, strict.length);
      const answers = strict.map((e) => {
        if (e.response === null || !e.response.ok) throw new Error("a passed step holds checked responses");
        return { request: e.request, response: e.response.response };
      });
      if (!runImplied(answers, SequenceWork.impliedMeter(sw))) {
        SequenceWork.refuse(sw);
        return { outcome: "incomplete", step: s };
      }
    }
    done.push({ plan, uses });
  }

  // Never return handles from a symbolic experiment.
  if (label !== null) return { outcome: "passed" };
  return {
    outcome: "passed",
    entries: entries.length,
    steps: done.map(({ plan, uses }) => Object.freeze({
      mode: plan.mode,
      index: plan.index,
      keys: plan.keys,
      names: Object.freeze(plan.slot.map((column) => names[column]!)),
      uses: Object.freeze(uses.map((e): Use => {
        if (e.coverage === null || !e.coverage.ok || e.coverage.coverage === null) throw new Error("a passed step holds sealed coverage");
        let response: IndividualResponse | null = null;
        if (plan.mode === "strict") {
          if (e.response === null || !e.response.ok) throw new Error("a passed strict step holds checked responses");
          response = e.response.response;
        }
        return Object.freeze({ entry: e.number, request: e.request, coverage: e.coverage.coverage, response });
      })),
    })),
  };
}
