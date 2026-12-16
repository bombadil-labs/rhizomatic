// Acquire one fixed read or probe: the questions that leave the reader for one fixed set of keys
// (spec/alg2/04-coverage.md §§1–5 with 06), under the local policy of docs/alg2/3-24-acquire.md.
//
// acquire takes probe or strict, the fixed index, the checked key Set K, the slot's declared
// access, one common clock and an already flattened slot. Each column of the slot supplies its
// name, source, revision, boundary and cutoffs and three plain synchronous functions: the
// caller's pins for q, the evidence lookup by Ref and, for strict only, the answer for q. The
// reader derives every q itself, at position i × c + j for key i in K order and column j in slot
// order, before any function is called. Then three passes, each in demand order: the pins, the
// strict answers, and the evidence through one 3.20 comparison. On success the result is the
// existing sealed 3.22 report relation or 3.23 strict read, with every position traced through to
// its q, pins and evidence.
//
// The caller's responsibilities. It has established the binding, permissions including key
// disclosure and combination, batch authority where needed and immutable routes and trust
// choices. Nothing here validates a program or a policy, discovers keys, retries, pages or scans.
// A missing page must already be represented as a missing response.
//
// Misuse throws TypeError: a forged K or meter, then the mode, access, index and exact key
// schema, the all index on indexed access and the clock shape, then the slot, column by column,
// then duplicate names. A local limit throws ExecutionLimit with no result: more than 1,024
// columns or positions, more than 65,536 cutoffs or 16,777,216 prefix octets across the columns,
// more than 16,777,216 octets of questions, and the 3.20 ceilings over the whole operation. A
// semantic refusal returns only its reason. Exceptions from getters and callbacks propagate
// unchanged; a host stop has no semantic result.

import { compareGathered, DemandsWork } from "./demands.ts";
import { AcquireWork } from "./internal/acquire-work.ts";
import { gather, type Route } from "./internal/acquire.ts";
import type { Lookup, RosterEntry } from "./coverage.ts";
import { ResponseWork } from "./internal/response.ts";
import { LIMITS } from "./internal/totals.ts";
import { assembleReports, type ProbeReports } from "./probe.ts";
import {
  bindKeys, buildQuestion, makePrefix, MAX_REQUEST_OCTETS, PrefixBudget, prefixOctets, questionOctets, RequestWork,
  type ColumnPrefix, type Cutoff, type IndexName, type Request,
} from "./request.ts";
import { ExecutionLimit } from "./restricted.ts";
import { assembleStrict, type StrictRead } from "./strict.ts";
import { isValue, setSize, type Value } from "./value.ts";

export { AcquireWork } from "./internal/acquire-work.ts";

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

export type ProbeAcquisition =
  | { readonly ok: true; readonly reports: ProbeReports }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

export type StrictAcquisition =
  | { readonly ok: true; readonly read: StrictRead }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

const INDEX_NAMES: ReadonlySet<string> = new Set(["body", "pointers", "incoming", "location", "author", "proof", "all"]);
const isWellFormed = String.prototype.isWellFormed;

// A proxy around an array can report a length that no actual array could have.
function arrayLength(array: readonly unknown[]): number {
  const n: unknown = array.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError("invalid array length");
  return n;
}

function fn(value: unknown, what: string): (q: Request) => unknown {
  if (typeof value !== "function") throw new TypeError(`the ${what} must be a function`);
  return value as (q: Request) => unknown;
}

/**
 * Acquires one fixed probe or strict read (see the module comment). All checks, every column and
 * every q come first; then the pin pass, the strict answer pass and one joint comparison, each in
 * demand order; then the 3.22 or 3.23 assembly unchanged. The meter receives every count, and one
 * set of 3.20 totals covers the whole operation, each q included once.
 */
export function acquire(
  mode: "probe", index: IndexName, keys: Value, access: Access, at: bigint | null, slot: readonly Column[], meter?: DemandsWork,
): ProbeAcquisition;
export function acquire(
  mode: "strict", index: IndexName, keys: Value, access: Access, at: bigint | null, slot: readonly Column[], meter?: DemandsWork,
): StrictAcquisition;
export function acquire(
  mode: "probe" | "strict", index: IndexName, keys: Value, access: Access, at: bigint | null, slot: readonly Column[], meter?: DemandsWork,
): ProbeAcquisition | StrictAcquisition;
export function acquire(
  mode: "probe" | "strict",
  index: IndexName,
  keys: Value,
  access: Access,
  at: bigint | null,
  slot: readonly Column[],
  meter: DemandsWork = new DemandsWork(),
): ProbeAcquisition | StrictAcquisition {
  // Handles first: the checked key Set and the meter's private brand.
  if (!isValue(keys)) throw new TypeError("the keys must be a checked Value");
  const aw = DemandsWork.acquireMeter(meter);
  AcquireWork.call(aw);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));

  // The operation: mode, access, index and exact key schema, permitted index and clock shape.
  if (mode !== "probe" && mode !== "strict") throw new TypeError("the mode is probe or strict");
  if (access !== "indexed" && access !== "batch") throw new TypeError("the access is indexed or batch");
  if (typeof index !== "string" || !INDEX_NAMES.has(index)) throw new TypeError("expected one of the seven index names");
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
    if (!Object.hasOwn(slot, j)) throw new TypeError("a column is missing");
    const raw: unknown = slot[j];
    if (typeof raw !== "object" || raw === null) throw new TypeError("each column must be an object");
    const column = raw as Record<string, unknown>;
    const name: unknown = column.name;
    if (typeof name !== "string" || !isWellFormed.call(name)) throw new TypeError("a column name must be well-formed Text");
    const cutoffsBefore = budget.cutoffs;
    const prefix = makePrefix(column, at, budget, requests);
    const pins = fn(column.pins, "pin function");
    const lookup = fn(column.lookup, "lookup") as unknown as Lookup;
    const answer = mode === "strict" ? fn(column.answer, "answer function") : null;
    names.push(name);
    prefixes.push(prefix);
    routes.push(Object.freeze({ pins, lookup, answer }));
    AcquireWork.column(aw, budget.cutoffs - cutoffsBefore, prefixOctets(prefix));
  }
  if (new Set(names).size !== c) throw new TypeError("component names must be distinct");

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

  // The pins, the strict answers and one joint comparison, each in demand order.
  const compared = compareGathered(gather(mode, questions, routes, meter, totals));
  if (!compared.ok) {
    AcquireWork.refuse(aw);
    return { ok: false, reason: compared.reason };
  }
  const slotNames = Object.freeze([...names]);
  if (mode === "probe") return { ok: true, reports: assembleReports(index, keys, slotNames, compared.demands, meter) };
  const result = assembleStrict(index, keys, slotNames, compared.demands, meter);
  if (!result.ok) AcquireWork.refuse(aw);
  return result;
}
