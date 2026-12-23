// Preflight and initial passes for fixed read/probe acquisition.

import {
  bindKeys, buildQuestion, makePrefixIn, questionOctets,
  type ColumnPrefix, type Cutoff, type IndexName, type Request,
} from "./request.ts";
import { Budget } from "./budget.ts";
import { isValue, setSize, type Value } from "../value.ts";
import { snapshotRoster, type Lookup, type RosterEntry } from "./coverage.ts";
import type { Snap } from "./demands.ts";
import { snapshotResponse, type Supplied } from "./response.ts";
import { arrayLength } from "./host.ts";

/** The slot's declared access. Batch access permits all seven indexes; indexed access excludes all. */
export type Access = "indexed" | "batch";

/** A strict reply: a standalone typed response or an explicit null, and the candidate bodies. */
export interface StrictAnswer {
  readonly response: Uint8Array | null;
  readonly candidates: readonly Uint8Array[];
}

/** One column of an already flattened slot. */
export interface Column {
  readonly name: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly Cutoff[];
  readonly pins: (q: Request) => readonly RosterEntry[];
  readonly lookup: Lookup;
  /** Strict only: the reply for q. A probe never reads this property. */
  readonly answer?: (q: Request) => StrictAnswer;
}

/** The functions of one column, each read once from the slot. A probe has no answer function. */
export interface Route {
  readonly pins: (q: Request) => unknown;
  readonly lookup: Lookup;
  readonly answer: ((q: Request) => unknown) | null;
  /** Verification gate called with each first strict q of a group, after pins and before the group's first answer. */
  readonly gate?: ((q: Request) => void) | null;
}

const gates = new WeakMap<object, (q: Request) => void>();
export function registerGate(object: object, gate: (q: Request) => void): void {
  gates.set(object, gate);
}

const isWellFormed = String.prototype.isWellFormed;

function fn(value: unknown, what: string): (q: Request) => unknown {
  if (typeof value !== "function") throw new TypeError(`the ${what} must be a function`);
  return value as (q: Request) => unknown;
}

export function readColumn(columns: readonly unknown[], j: number, at: bigint | null, budget: Budget,
  answers: boolean): { readonly name: string; readonly prefix: ColumnPrefix; readonly route: Route } {
  if (!Object.hasOwn(columns, j)) throw new TypeError("a column is missing");
  const raw: unknown = columns[j];
  if (typeof raw !== "object" || raw === null) throw new TypeError("each column must be an object");
  const column = raw as Record<string, unknown>;
  const name: unknown = column.name;
  if (typeof name !== "string" || !isWellFormed.call(name)) throw new TypeError("a column name must be well-formed Text");
  const prefix = makePrefixIn(column, at, budget);
  const pins = fn(column.pins, "pin function");
  const lookup = fn(column.lookup, "lookup") as unknown as Lookup;
  const answer = answers ? fn(column.answer, "answer function") : null;
  return { name, prefix, route: Object.freeze({ pins, lookup, answer }) };
}

export function readRoutes(object: object, answers: boolean): Route {
  const column = object as Record<string, unknown>;
  const pins = fn(column.pins, "pin function");
  const lookup = fn(column.lookup, "lookup") as unknown as Lookup;
  const answer = answers ? fn(column.answer, "answer function") : null;
  return Object.freeze({ pins, lookup, answer, gate: gates.get(object) ?? null });
}

/** Equality on a sorted copy. The original order determines the routes. */
export function distinctNames(names: readonly string[]): void {
  const sorted = names.slice().sort();
  for (let j = 1; j < sorted.length; j += 1) {
    if (sorted[j] === sorted[j - 1]) throw new TypeError("component names must be distinct");
  }
}

export function askPins(pins: (q: Request) => unknown, q: Request, budget: Budget) {
  const roster: unknown = pins(q);
  return snapshotRoster(roster, budget);
}

export function askAnswer(answer: (q: Request) => unknown, q: Request, budget: Budget): Supplied {
  const reply: unknown = answer(q);
  if (typeof reply !== "object" || reply === null) throw new TypeError("a strict answer is an object with response and candidates");
  const fields = reply as Record<string, unknown>;
  return snapshotResponse(fields.response, () => fields.candidates, budget);
}

export interface Acquisition {
  readonly mode: "probe" | "strict";
  readonly index: IndexName;
  readonly keys: Value;
  readonly access: Access;
  readonly at: bigint | null;
  readonly slot: readonly Column[];
}

export function prepare({ mode, index, keys, access, at, slot }: Acquisition, budget: Budget) {
  if (!isValue(keys)) throw new TypeError("the keys must be a checked Value");

  if (mode !== "probe" && mode !== "strict") throw new TypeError("the mode is probe or strict");
  if (access !== "indexed" && access !== "batch") throw new TypeError("the access is indexed or batch");
  const binding = bindKeys(index, keys);
  if (binding === null) throw new TypeError("the keys must be a Set of an exact key schema of the index");
  if (index === "all" && access !== "batch") throw new TypeError("the all index needs batch access");
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");

  if (!Array.isArray(slot)) throw new TypeError("the slot must be an array of columns");
  const c = arrayLength(slot);
  const k = setSize(keys);
  budget.spendKeyColumns(Math.max(c, k * c));
  if (c === 0) throw new TypeError("a slot names at least one column");

  const names: string[] = [];
  const prefixes: ColumnPrefix[] = [];
  const routes: Route[] = [];
  for (let j = 0; j < c; j += 1) {
    const read = readColumn(slot, j, at, budget, mode === "strict");
    names.push(read.name);
    prefixes.push(read.prefix);
    routes.push(read.route);
  }
  distinctNames(names);

  const questions: Request[] = [];
  for (let i = 0; i < k; i += 1) {
    for (let j = 0; j < c; j += 1) {
      const octets = questionOctets(prefixes[j]!, binding, i, budget);
      budget.checkItemOctets(octets, "request");
      budget.spendOutputOctets(octets, "acquisition questions");
      questions.push(buildQuestion(prefixes[j]!, binding, i, budget));
    }
  }

  return { names: Object.freeze(names), snaps: gather(mode, questions, routes, budget) };
}

function gather(
  mode: "probe" | "strict",
  requests: readonly Request[],
  routes: readonly Route[],
  budget: Budget,
): readonly Snap[] {
  const c = routes.length;
  const count = requests.length;
  const rosters = new Array<ReturnType<typeof snapshotRoster>>(count);
  for (let d = 0; d < count; d += 1) {
    rosters[d] = askPins(routes[d % c]!.pins, requests[d]!, budget);
  }

  const supplied = new Array<Supplied | null>(count).fill(null);
  if (mode === "strict") {
    for (let d = 0; d < count; d += 1) {
      const answer = routes[d % c]!.answer;
      if (answer === null) throw new TypeError("a strict column needs an answer function");
      supplied[d] = askAnswer(answer, requests[d]!, budget);
    }
  }

  const snaps: Snap[] = [];
  for (let d = 0; d < count; d += 1) {
    snaps.push({ mode, request: requests[d]!, entries: rosters[d]!, lookup: routes[d % c]!.lookup, supplied: supplied[d]! });
  }
  return snaps;
}
