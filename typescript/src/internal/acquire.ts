// Preflight and initial passes for fixed read/probe acquisition.

import type { Cutoff, Request } from "./request.ts";
import { Budget } from "./budget.ts";
import { snapshotRoster, type Lookup, type RosterEntry } from "./coverage.ts";
import { snapshotResponse, type Supplied } from "./response.ts";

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

function fn(value: unknown, what: string): (q: Request) => unknown {
  if (typeof value !== "function") throw new TypeError(`the ${what} must be a function`);
  return value as (q: Request) => unknown;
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
  return snapshotResponse(fields.response, fields.candidates, budget);
}
