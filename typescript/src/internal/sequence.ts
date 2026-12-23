// Preflight and question lookup for a fixed sequence of operations.
import type { ColumnPrefix, IndexName, KeyBinding, Request } from "./request.ts";
import type { Value } from "../value.ts";
import { distinctNames, readColumn, readRoutes, type Route } from "./acquire.ts";
import { Budget } from "./budget.ts";
import type { Entry as RosterEntry } from "./coverage.ts";
import type { Demands } from "./demands.ts";
import type { Coverage } from "./decisions/coverage.ts";
import type { Position } from "./decisions/position.ts";
import type { IndividualResponse } from "./decisions/response.ts";
import type { Supplied } from "./response.ts";

export interface Plan {
  readonly mode: "probe" | "strict";
  readonly index: IndexName;
  readonly keys: Value;
  readonly binding: KeyBinding;
  readonly k: number;
  readonly slot: readonly number[];
}

export function prepareStepwise(at: unknown, columns: unknown, steps: number, widths: number, answering: ReadonlySet<number>,
  reserved: number, budget: Budget): SequenceColumns {
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");
  if (!Array.isArray(columns)) throw new TypeError("the columns must be an array");
  const c = columns.length;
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
