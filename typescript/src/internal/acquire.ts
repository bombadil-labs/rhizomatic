// Preflight and the first two acquisition passes (docs/alg2/3-24-acquire.md).
// Only the joint step in decisions.ts can turn these snapshots into checked results.

import {
  bindKeys, buildQuestion, makePrefix, MAX_REQUEST_OCTETS, PrefixBudget, prefixOctets, questionOctets, RequestWork,
  type ColumnPrefix, type Cutoff, type IndexName, type Request,
} from "../request.ts";
import { ExecutionLimit, type Work } from "../restricted.ts";
import { isValue, setSize, ValueWork, type Value } from "../value.ts";
import { AcquireWork } from "./acquire-work.ts";
import { snapshotRoster, type Lookup, type RosterEntry } from "./coverage.ts";
import { DemandsWork, type Snap } from "./demands.ts";
import { ResponseWork, snapshotResponse, type Supplied } from "./response.ts";
import { LIMITS, type Totals } from "./totals.ts";
import { requireCallsKey } from "./calls.ts";

/** The local ceilings of one acquisition, inclusive. A private execution policy, not a wire rule. */
export const MAX_COLUMNS = LIMITS.demands;
export const MAX_POSITIONS = LIMITS.demands;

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
  /** The caller's 3.18 roster and pins for this binding and q. */
  readonly pins: (q: Request) => readonly RosterEntry[];
  /** The evidence lookup by Ref: one 3.18 reply or null. */
  readonly lookup: Lookup;
  /** Strict only: the reply for q. A probe never reads this property. */
  readonly answer?: (q: Request) => StrictAnswer;
}

/** The functions of one column, each read once from the slot. A probe has no answer function. */
export interface Route {
  readonly pins: (q: Request) => unknown;
  readonly lookup: Lookup;
  readonly answer: ((q: Request) => unknown) | null;
  /**
   * The private check of the 4.20 evidence supply (docs/alg2/3-64-ready.md, "Three response forms",
   * third item): called with each first strict q of a group, after its pins and before the group's
   * first answer. Null on every other route: no caller column can supply one.
   */
  readonly gate?: ((q: Request) => void) | null;
}

/**
 * The gates of 4.20 supply objects, by object identity. Only ./reproduce.ts registers one, for each
 * frozen route object it creates; readRoutes looks the object up without reading any property of a
 * host column, so a caller's proxy observes nothing new.
 */
const gates = new WeakMap<object, (q: Request) => void>();
export function registerGate(key: unknown, object: object, gate: (q: Request) => void): void {
  requireCallsKey(key);
  gates.set(object, gate);
}

const isWellFormed = String.prototype.isWellFormed;

// A proxy around an array can report a length that no actual array could have.
export function arrayLength(array: readonly unknown[]): number {
  const n: unknown = array.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError("invalid array length");
  return n;
}

function fn(value: unknown, what: string): (q: Request) => unknown {
  if (typeof value !== "function") throw new TypeError(`the ${what} must be a function`);
  return value as (q: Request) => unknown;
}

/**
 * One own column entry, read once, in the order of 3.24: the name as Text, the coordinates,
 * cutoffs and clock through makePrefix, then the pin function, the lookup and, only when the
 * column must answer, the answer function. A column that never answers is never asked for it.
 */
export function readColumn(columns: readonly unknown[], j: number, at: bigint | null, budget: PrefixBudget, requests: RequestWork,
  answers: boolean): { readonly name: string; readonly prefix: ColumnPrefix; readonly route: Route } {
  if (!Object.hasOwn(columns, j)) throw new TypeError("a column is missing");
  const raw: unknown = columns[j];
  if (typeof raw !== "object" || raw === null) throw new TypeError("each column must be an object");
  const column = raw as Record<string, unknown>;
  const name: unknown = column.name;
  if (typeof name !== "string" || !isWellFormed.call(name)) throw new TypeError("a column name must be well-formed Text");
  const prefix = makePrefix(column, at, budget, requests);
  const pins = fn(column.pins, "pin function");
  const lookup = fn(column.lookup, "lookup") as unknown as Lookup;
  const answer = answers ? fn(column.answer, "answer function") : null;
  return { name, prefix, route: Object.freeze({ pins, lookup, answer }) };
}

/**
 * The route fields of a column object whose name and coordinates were already read and owned
 * (docs/alg2/3-43-restrictions.md): the pin function, the lookup and, only when the column must
 * answer, the answer function, each read once in that order. The object is the one snapshotted
 * from the table; nothing is fetched from the table again.
 */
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

/** One pin call as a plain function with exactly q. The roster is owned and charged at once. */
export function askPins(pins: (q: Request) => unknown, q: Request, work: Work, totals: Totals) {
  const roster: unknown = pins(q);
  return snapshotRoster(work, roster, totals);
}

/**
 * One answer call as a plain function with exactly q. The response is copied before the
 * candidates are read; the whole reply is owned before the next call. Nothing else is read.
 */
export function askAnswer(answer: (q: Request) => unknown, q: Request, work: Work, rw: ResponseWork, totals: Totals): Supplied {
  const reply: unknown = answer(q);
  if (typeof reply !== "object" || reply === null) throw new TypeError("a strict answer is an object with response and candidates");
  const fields = reply as Record<string, unknown>;
  return snapshotResponse(work, fields.response, () => fields.candidates, rw, totals);
}

export interface Acquisition {
  readonly mode: "probe" | "strict";
  readonly index: IndexName;
  readonly keys: Value;
  readonly access: Access;
  readonly at: bigint | null;
  readonly slot: readonly Column[];
}

/** Make all questions locally and charge them before the first callback. */
export function prepare({ mode, index, keys, access, at, slot }: Acquisition, meter: DemandsWork) {
  // Handles first: the checked key Set and the meter's private brand.
  if (!isValue(keys)) throw new TypeError("the keys must be a checked Value");
  const aw = DemandsWork.acquireMeter(meter);
  AcquireWork.call(aw);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));

  // The operation: mode, access, index and exact key schema, permitted index and clock shape.
  if (mode !== "probe" && mode !== "strict") throw new TypeError("the mode is probe or strict");
  if (access !== "indexed" && access !== "batch") throw new TypeError("the access is indexed or batch");
  const binding = bindKeys(index, keys, vw);
  if (binding === null) throw new TypeError("the keys must be a Set of an exact key schema of the index");
  if (index === "all" && access !== "batch") throw new TypeError("the all index needs batch access");
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");

  // The slot: its length, then the product, before any entry.
  if (!Array.isArray(slot)) throw new TypeError("the slot must be an array of columns");
  const c = arrayLength(slot);
  if (c > MAX_COLUMNS) throw new ExecutionLimit(`a slot has more than ${MAX_COLUMNS} columns`);
  const k = setSize(keys);
  if (k * c > MAX_POSITIONS) throw new ExecutionLimit(`an acquisition has more than ${MAX_POSITIONS} positions`);
  if (c === 0) throw new TypeError("a slot names at least one column");
  const totals = DemandsWork.totals(meter, LIMITS);
  totals.demands(k * c);

  // Each own entry once, in slot order: name, coordinates, cutoffs and clock, then the functions.
  const requests = new RequestWork(vw);
  const budget = new PrefixBudget();
  const names: string[] = [];
  const prefixes: ColumnPrefix[] = [];
  const routes: Route[] = [];
  for (let j = 0; j < c; j += 1) {
    const cutoffsBefore = budget.cutoffs;
    const read = readColumn(slot, j, at, budget, requests, mode === "strict");
    names.push(read.name);
    prefixes.push(read.prefix);
    routes.push(read.route);
    AcquireWork.column(aw, budget.cutoffs - cutoffsBefore, prefixOctets(read.prefix));
  }
  distinctNames(names);

  // Every q before any call out, at i × c + j. Each length is checked, then charged once.
  const questions: Request[] = [];
  for (let i = 0; i < k; i += 1) {
    for (let j = 0; j < c; j += 1) {
      const octets = questionOctets(prefixes[j]!, binding, i, requests);
      if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
      totals.octets(octets);
      questions.push(buildQuestion(prefixes[j]!, binding, i, requests));
      AcquireWork.question(aw, octets);
    }
  }

  return { names: Object.freeze(names), snaps: gather(mode, questions, routes, meter, totals), totals };
}

/**
 * The pin pass, then for strict the answer pass, each in demand order. Position d uses the route
 * of column d mod c. Each function is called as a plain function with exactly the checked q and no
 * receiver. A roster is snapshotted and charged to the totals as soon as it returns; a strict
 * reply's response is copied before its candidates are read, and the whole reply is owned before
 * the next call. Nothing is read from a reply but these fields. Host exceptions propagate.
 */
function gather(
  mode: "probe" | "strict",
  requests: readonly Request[],
  routes: readonly Route[],
  meter: DemandsWork,
  totals: Totals,
): readonly Snap[] {
  const aw = DemandsWork.acquireMeter(meter);
  const rw = DemandsWork.responseMeter(meter);
  const work = ValueWork.budget(ResponseWork.valueMeter(rw));
  const c = routes.length;
  const count = requests.length;
  // Pass 1: the caller's pins, once per position.
  const rosters = new Array<ReturnType<typeof snapshotRoster>>(count);
  for (let d = 0; d < count; d += 1) {
    AcquireWork.pin(aw);
    rosters[d] = askPins(routes[d % c]!.pins, requests[d]!, work, totals);
  }

  // Pass 2: a strict answer once per position. A probe never reaches an answer function.
  const supplied = new Array<Supplied | null>(count).fill(null);
  if (mode === "strict") {
    for (let d = 0; d < count; d += 1) {
      const answer = routes[d % c]!.answer;
      if (answer === null) throw new TypeError("a strict column needs an answer function");
      AcquireWork.answer(aw);
      supplied[d] = askAnswer(answer, requests[d]!, work, rw, totals);
    }
  }

  const snaps: Snap[] = [];
  for (let d = 0; d < count; d += 1) {
    snaps.push({ mode, request: requests[d]!, entries: rosters[d]!, lookup: routes[d % c]!.lookup, supplied: supplied[d]! });
  }
  return snaps;
}
