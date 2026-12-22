// Preflight and exact question lookup for a fixed sequence of already authorized operations.
// ./decisions.ts runs the steps, and the sealed Sequence of a finished run is here.
import { MAX_USE_OCTETS, DEFAULT_SEQUENCE_LIMITS } from "./limits.ts";
import {
  bindKeys, isIndexName, PrefixBudget, prefixOctets, RequestWork,
  type ColumnPrefix, type IndexName, type KeyBinding, type Request,
} from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { setSize, type Value } from "../value.ts";
import { distinctNames, readColumn, readRoutes, type Access, type Route } from "./acquire.ts";
import type { Entry as RosterEntry } from "./coverage.ts";
import type { Demands } from "./comparison.ts";
import type { Coverage, Failure, IndividualResponse, Position } from "./decisions.ts";
import { DemandsWork } from "./demands.ts";
import { ResponseWork, type Supplied } from "./response.ts";
import { SequenceWork } from "./sequence-work.ts";
import type { Limits } from "./totals.ts";
import { arrayLength } from "./host.ts";

/** The local ceilings of one sequence, inclusive. A private execution policy, not a wire rule. */
export const MAX_STEPS = 16;
export const MAX_SEQUENCE_COLUMNS = 1_024;
/** Slot entries summed over steps. */
export const MAX_SLOT_ENTRIES = 1_024;
/** Logical uses summed over steps: each step's key count times its slot width. */
export const MAX_USES = 1_024;
/** Octets of every logical q, repeats included. */
export { MAX_USE_OCTETS };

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
  /** Logical uses summed over steps; MAX_USES when absent. */
  readonly uses?: number;
  /** Strict steps of a program run; MAX_STEPS when absent. */
  readonly steps?: number;
  /** Actual slot widths summed over the steps of a program run; MAX_SLOT_ENTRIES when absent. */
  readonly widths?: number;
}

export { DEFAULT_SEQUENCE_LIMITS };

export interface Plan {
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
export function prepareSequence(at: unknown, columns: unknown, steps: unknown, meter: DemandsWork, maxUses = MAX_USES) {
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
    if (!isIndexName(index)) throw new TypeError("expected one of the seven index names");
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
    if (uses > maxUses) throw new ExecutionLimit(`a sequence has more than ${maxUses} uses`);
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
    plans.push(Object.freeze({ mode, index, keys: keys as Value, binding, k, slot: Object.freeze(positions) }));
  }

  return { plans, ...readColumns(at as bigint | null, columns, c, answering, meter) };
}

/**
 * A stepwise sequence whose later keys are not yet known (docs/alg2/3-40-computed-reads.md and
 * 3-42-slots.md): the number of strict steps the caller will run, the sum of their actual slot
 * widths, the column positions some step's slot uses and the logical uses already known. The
 * steps, widths and known uses are reserved here, before any column is read or route called.
 * Every column is read and checked in array order; only a column in `answering` is asked for its
 * answer function. With no step this is the preflight of an empty sequence.
 */
export function prepareStepwise(at: unknown, columns: unknown, steps: number, widths: number, answering: ReadonlySet<number>,
  reserved: number, meter: DemandsWork, bounds: { readonly steps: number; readonly widths: number; readonly uses: number }): SequenceColumns {
  const sw = DemandsWork.sequenceMeter(meter);
  SequenceWork.call(sw);
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");
  if (!Array.isArray(columns)) throw new TypeError("the columns must be an array");
  const c = arrayLength(columns);
  if (c > MAX_SEQUENCE_COLUMNS) throw new ExecutionLimit(`a sequence has more than ${MAX_SEQUENCE_COLUMNS} columns`);
  if (steps > bounds.steps) throw new ExecutionLimit(`a sequence has more than ${bounds.steps} steps`);
  if (widths > bounds.widths) throw new ExecutionLimit(`a sequence has more than ${bounds.widths} slot entries`);
  if (reserved > bounds.uses) throw new ExecutionLimit(`a sequence has more than ${bounds.uses} uses`);
  for (const j of answering) if (!Number.isInteger(j) || j < 0 || j >= c) throw new Error("an answering column lies in the table");
  return readColumns(at as bigint | null, columns, c, answering, meter);
}

/**
 * Columns whose names and prefixes the program runner already read, checked and owned before
 * binding (docs/alg2/3-43-restrictions.md), with the column objects it kept and the request meter
 * that built the prefixes. Only the routes remain to be read.
 */
export interface CheckedColumns {
  readonly names: readonly string[];
  readonly prefixes: readonly ColumnPrefix[];
  readonly objects: readonly object[];
  readonly requests: RequestWork;
}

/**
 * As prepareStepwise, over columns checked before binding: the same reservations, then the routes
 * of each kept column object once, in table order. The table is never read again.
 */
export function prepareCheckedStepwise(checked: CheckedColumns, steps: number, widths: number, answering: ReadonlySet<number>,
  reserved: number, meter: DemandsWork, bounds: { readonly steps: number; readonly widths: number; readonly uses: number }): SequenceColumns {
  const sw = DemandsWork.sequenceMeter(meter);
  SequenceWork.call(sw);
  const c = checked.objects.length;
  if (steps > bounds.steps) throw new ExecutionLimit(`a sequence has more than ${bounds.steps} steps`);
  if (widths > bounds.widths) throw new ExecutionLimit(`a sequence has more than ${bounds.widths} slot entries`);
  if (reserved > bounds.uses) throw new ExecutionLimit(`a sequence has more than ${bounds.uses} uses`);
  for (const j of answering) if (!Number.isInteger(j) || j < 0 || j >= c) throw new Error("an answering column lies in the table");
  const routes: Route[] = [];
  for (let j = 0; j < c; j += 1) routes.push(readRoutes(checked.objects[j]!, answering.has(j)));
  return { names: checked.names, prefixes: checked.prefixes, routes, requests: checked.requests };
}

/** The checked columns of one sequence: names, canonical prefixes and snapshotted routes. */
export interface SequenceColumns {
  readonly names: readonly string[];
  readonly prefixes: readonly ColumnPrefix[];
  readonly routes: readonly Route[];
  readonly requests: RequestWork;
}

/**
 * Every column in array order as in 3.24, each length, field and own entry read once. Only a
 * column in `answering` is asked for its answer function. Then the names must be distinct.
 */
export function readColumns(at: bigint | null, columns: readonly unknown[], c: number, answering: ReadonlySet<number>, meter: DemandsWork): SequenceColumns {
  const sw = DemandsWork.sequenceMeter(meter);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  const requests = new RequestWork(vw);
  const budget = new PrefixBudget();
  const names: string[] = [];
  const prefixes: ColumnPrefix[] = [];
  const routes: Route[] = [];
  for (let j = 0; j < c; j += 1) {
    const cutoffsBefore = budget.cutoffs;
    const read = readColumn(columns, j, at, budget, requests, answering.has(j));
    names.push(read.name);
    prefixes.push(read.prefix);
    routes.push(read.route);
    SequenceWork.column(sw, budget.cutoffs - cutoffsBefore, prefixOctets(read.prefix));
  }
  distinctNames(names);
  return { names: Object.freeze(names), prefixes, routes, requests };
}

/** One distinct (column, q), numbered by first use. Its facts are fixed once obtained. */
export interface SequenceEntry {
  readonly number: number;
  readonly column: number;
  readonly request: Request;
  roster: RosterEntry[] | null;
  supplied: Supplied | null;
  coverage: Position["coverage"] | null;
  response: Position["response"];
  /** The one Position of a strict entry once its response is checked, shared by every later use. */
  position: Position | null;
}

// A compressed prefix tree per column. Each edge compares a span of one question,
// starting after the span already checked. Children are indexed by a single octet.
// Each new question adds one leaf and at most one fork. No long string is a Map key.
interface Node {
  readonly sample: string;
  readonly end: number;
  readonly next: Map<number, Node> | null;
  readonly entry: number;
}

export function questionIndex(meter: SequenceWork) {
  const roots = new Map<number, Node>();

  /** The first entry number, or fresh on insertion. The two canonical CBOR items
   * (index and key pair) are self-delimiting, so no question is a proper prefix. */
  return function intern(column: number, question: string, fresh: number): number {
    SequenceWork.index(meter, question.length);
    let table = roots;
    let key = column;
    let start = 0;
    for (;;) {
      const node = table.get(key);
      if (node === undefined) break;
      let i = start;
      while (i < node.end && question.charCodeAt(i) === node.sample.charCodeAt(i)) i++;
      SequenceWork.compare(meter, i - start + (i < node.end ? 1 : 0));
      if (i < node.end) {
        const next = new Map<number, Node>();
        next.set(node.sample.charCodeAt(i), node);
        table.set(key, { sample: node.sample, end: i, next, entry: -1 });
        table = next;
        key = question.charCodeAt(i);
        break;
      }
      if (node.next === null) return node.entry;
      table = node.next;
      key = question.charCodeAt(i);
      start = i;
    }
    table.set(key, { sample: question, end: question.length, next: null, entry: fresh });
    return fresh;
  };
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

/** What a passed sequence holds. */
export interface SequenceState {
  readonly entries: number;
  readonly steps: readonly {
    readonly mode: "probe" | "strict";
    readonly index: IndexName;
    readonly keys: Value;
    readonly names: readonly string[];
    readonly demands: Demands;
    readonly entries: readonly number[];
  }[];
}

const sealed = Symbol("acquired sequence");
export let sealSequence: (state: SequenceState) => Sequence;
export let openSequence: (sequence: unknown) => SequenceState;

/** A passed sequence: each step's checked demands and the shared entry at each use. */
export class Sequence {
  readonly #state: SequenceState;
  private constructor(token: typeof sealed, state: SequenceState) {
    if (token !== sealed) throw new TypeError("only acquireSequence produces a Sequence");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    sealSequence = (state) => new Sequence(sealed, state);
    openSequence = (sequence) => {
      if (typeof sequence !== "object" || sequence === null || !(#state in sequence)) {
        throw new TypeError("expected a Sequence from acquireSequence");
      }
      return (sequence as Sequence).#state;
    };
  }
}
