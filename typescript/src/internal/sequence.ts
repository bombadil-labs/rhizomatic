// Preflight and question lookup for a fixed sequence of operations.
import {
  bindKeys, isIndexName,
  type ColumnPrefix, type IndexName, type KeyBinding, type Request,
} from "../request.ts";
import { setSize, type Value } from "../value.ts";
import { distinctNames, readColumn, readRoutes, type Access, type Route } from "./acquire.ts";
import { Budget } from "./budget.ts";
import type { Entry as RosterEntry } from "./coverage.ts";
import type { Demands } from "./comparison.ts";
import type { Coverage, Failure, IndividualResponse, Position } from "./decisions.ts";
import type { Supplied } from "./response.ts";
import { arrayLength } from "./host.ts";

/** One operation of the sequence: its mode, access, index, checked key Set and slot of column positions. */
export interface SequenceStep {
  readonly mode: "probe" | "strict";
  readonly access: Access;
  readonly index: IndexName;
  readonly keys: Value;
  /** Distinct zero-based positions in the column array, in declared order. */
  readonly slot: readonly number[];
}

export interface Plan {
  readonly mode: "probe" | "strict";
  readonly index: IndexName;
  readonly keys: Value;
  readonly binding: KeyBinding;
  readonly k: number;
  readonly slot: readonly number[];
}

export function prepareSequence(at: unknown, columns: unknown, steps: unknown, budget: Budget) {
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");
  if (!Array.isArray(columns)) throw new TypeError("the columns must be an array");
  const c = arrayLength(columns);
  budget.checkKeyColumns(c);
  if (!Array.isArray(steps)) throw new TypeError("the steps must be an array");
  const n = arrayLength(steps);
  budget.step(n);

  const plans: Plan[] = [];
  const answering = new Set<number>();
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
    const binding = bindKeys(index, keys as Value);
    if (binding === null) throw new TypeError("the keys must be a Set of an exact key schema of the index");
    if (index === "all" && access !== "batch") throw new TypeError("the all index needs batch access");
    const slot: unknown = step.slot;
    if (!Array.isArray(slot)) throw new TypeError("a slot must be an array of column positions");
    const w = arrayLength(slot);
    const k = setSize(keys as Value);
    budget.spendKeyColumns(Math.max(w, k * w));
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

  return { plans, ...readColumns(at as bigint | null, columns, c, answering, budget) };
}

export function prepareStepwise(at: unknown, columns: unknown, steps: number, widths: number, answering: ReadonlySet<number>,
  reserved: number, budget: Budget): SequenceColumns {
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");
  if (!Array.isArray(columns)) throw new TypeError("the columns must be an array");
  const c = arrayLength(columns);
  budget.checkKeyColumns(c);
  budget.step(steps + widths);
  budget.spendKeyColumns(reserved);
  for (const j of answering) if (!Number.isInteger(j) || j < 0 || j >= c) throw new Error("an answering column lies in the table");
  return readColumns(at as bigint | null, columns, c, answering, budget);
}

export interface CheckedColumns {
  readonly names: readonly string[];
  readonly prefixes: readonly ColumnPrefix[];
  readonly objects: readonly object[];
}

export function prepareCheckedStepwise(checked: CheckedColumns, steps: number, widths: number, answering: ReadonlySet<number>,
  reserved: number, budget: Budget): SequenceColumns {
  const c = checked.objects.length;
  budget.step(steps + widths);
  budget.spendKeyColumns(reserved);
  for (const j of answering) if (!Number.isInteger(j) || j < 0 || j >= c) throw new Error("an answering column lies in the table");
  const routes: Route[] = [];
  for (let j = 0; j < c; j += 1) routes.push(readRoutes(checked.objects[j]!, answering.has(j)));
  return { names: checked.names, prefixes: checked.prefixes, routes };
}

export interface SequenceColumns {
  readonly names: readonly string[];
  readonly prefixes: readonly ColumnPrefix[];
  readonly routes: readonly Route[];
}

export function readColumns(at: bigint | null, columns: readonly unknown[], c: number, answering: ReadonlySet<number>, budget: Budget): SequenceColumns {
  const names: string[] = [];
  const prefixes: ColumnPrefix[] = [];
  const routes: Route[] = [];
  for (let j = 0; j < c; j += 1) {
    const read = readColumn(columns, j, at, budget, answering.has(j));
    names.push(read.name);
    prefixes.push(read.prefix);
    routes.push(read.route);
  }
  distinctNames(names);
  return { names: Object.freeze(names), prefixes, routes };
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

export function questionIndex() {
  const roots = new Map<number, Node>();

  /** The first entry number, or fresh on insertion. The two canonical CBOR items
   * (index and key pair) are self-delimiting, so no question is a proper prefix. */
  return function intern(column: number, question: string, fresh: number): number {
    let table = roots;
    let key = column;
    let start = 0;
    for (;;) {
      const node = table.get(key);
      if (node === undefined) break;
      let i = start;
      while (i < node.end && question.charCodeAt(i) === node.sample.charCodeAt(i)) i++;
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
