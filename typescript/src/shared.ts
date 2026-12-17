// One comparison across supplied reads and corrections (spec/alg2/04-coverage.md §§1–5, 05 §§2–3,
// 06 §§1–4, 08 §§3–7, 09 §§4–5, 10 §2, 11 §4 and 14 §2), under the local policy of
// docs/alg2/3-45-shared-evidence.md.
//
// acquireShared takes one common clock, an ordered table of 3.24 columns, an ordered array of steps
// and an optional DemandsWork. The caller has authorized every use, including recursive key
// disclosure, combination and reuse. A step is either an indexed strict read { kind "read", index,
// keys, slot } or a correction { kind "correct", candidates, roles, rule, S, H, P } with a genuine
// bound rule of the 3.38 set. Each slot is a nonempty array of distinct table positions; slots may
// overlap, differ in width or repeat in full. Every operand is supplied: no step depends on an
// earlier output.
//
// Preflight follows 3.25: the meter, the clock, the column and step array lengths, then every step
// in order (the index and exact keys, all refused on an indexed read; or the rule handle and the
// exact D and role types; then each slot, S then H then P), then each column once in table order,
// its answer function exactly when some slot names it, then distinct names. Every check precedes
// the first callback. Before any column entry the run reserves each read's key count times its
// width and each correction's seed count times role count times |S|; a correction later reserves
// r × |S| per newly queued target and the width of each new local endpoint or source read.
//
// One question index numbers every (global column, complete q) by first use across all steps, so
// equal coordinates under distinct names stay separate entries. A read is one batch in key then
// slot order, then strict assembly (3.23). A correction is one step of several batches in the order
// of 3.34 and 3.36; it starts its own frontier, endpoint and source read indexes and rule session.
// Each batch is sized, charged and built before its first pin. Only new entries ask pins, then
// answers, then check evidence in demand order; a hit reuses the original checked response and
// coverage, a miss included, with no further callback. One identity and inventory comparison
// continues across the run. At the end of a batch a known identity conflict wins; otherwise the step
// finishes its exploration, then refuses incomplete for any failed request or inventory
// disagreement. A step that added entries then checks implied rows over every distinct entry so
// far. A correction then judges standing, refusing a cycle. The first refusing step ends the run:
// only its reason and zero-based step return, and no later question is built or asked.
//
// One allowance of 1,048,576 executed rule steps, comparison components and arithmetic units covers
// every correction of the run. Delivered octets, candidates, rosters, members and demands are the
// 3.20 totals of the run, charged only for new entries; logical uses and logical q octets are
// charged for every use. Misuse throws TypeError, a local limit ExecutionLimit with no result, and a
// host exception propagates. No state survives the call.
//
// Work outside the counters: per use one entry of four logged arrays; per entry one Position and
// one DemandEntry shared by all its uses; per correction step the incoming, endpoint and source
// entry arrays and the temporary lists of positions given to its traversal and sealing; and, while
// sealing, one counting pass over the uses. Payloads are borrowed from the checked responses.

import type { Correction } from "./correct.ts";
import type { DemandEntry, Demands, DemandsWork } from "./demands.ts";
import { DemandsWork as Meter } from "./demands.ts";
import type { Column } from "./internal/acquire.ts";
import { requireProgramKey } from "./internal/program.ts";
import { KINDS, runShared, type SharedState, type SharedStep } from "./internal/shared.ts";
import type { IndexName, Request } from "./request.ts";
import type { StrictRead } from "./strict.ts";
import type { Value } from "./value.ts";

export type { SharedCorrection, SharedRead, SharedStep } from "./internal/shared.ts";

export type SharedResult =
  | { readonly ok: true; readonly run: SharedRun }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" | "cycle"; readonly step: number };

/** The kind of one local demand: an ordinary read, or the incoming, endpoint or source demand of a correction. */
export type SharedKind = "read" | "incoming" | "endpoint" | "source";

/** One passed step. Arrays are fresh copies; handles are immutable. */
export type SharedStepFields =
  | {
    readonly kind: "read";
    readonly index: IndexName;
    readonly keys: Value;
    /** The slot's global table positions and component names in slot order. */
    readonly slot: number[];
    readonly names: string[];
    /** The step's local demands, i × c + j for key i and slot column j. */
    readonly demands: Demands;
    readonly read: StrictRead;
  }
  | {
    readonly kind: "correct";
    readonly correction: Correction;
    readonly S: number[];
    readonly H: number[];
    readonly P: number[];
  };

/** One distinct entry: its global column, component name, exact question and checked results. */
export interface SharedEntryFields {
  readonly column: number;
  readonly name: string;
  readonly request: Request;
  /** The strict DemandEntry: request, Coverage and IndividualResponse, shared by all its uses. */
  readonly demand: DemandEntry;
}

/** One logical use: its step, kind and local demand number. */
export interface SharedUse {
  readonly step: number;
  readonly kind: SharedKind;
  readonly demand: number;
}

const sealed = Symbol("shared run");
let construct: (state: SharedState) => SharedRun;
let open: (run: unknown) => SharedState;

/** A passed run of supplied reads and corrections. */
export class SharedRun {
  readonly #state: SharedState;
  private constructor(token: typeof sealed, state: SharedState) {
    if (token !== sealed) throw new TypeError("only acquireShared produces a SharedRun");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new SharedRun(sealed, state);
    open = (run) => {
      if (typeof run !== "object" || run === null || !(#state in run)) throw new TypeError("expected a SharedRun from acquireShared");
      return (run as SharedRun).#state;
    };
  }
}

/**
 * A program run with a correction (docs/alg2/3-46-handoff.md) seals its steps here, once every
 * demanded instruction has passed. Only the program runner holds the key.
 */
export function sealProgramShared(key: unknown, state: SharedState): SharedRun {
  requireProgramKey(key);
  return construct(state);
}

export function isSharedRun(x: unknown): x is SharedRun {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

/** Runs the steps in order over one comparison (see the module comment). */
export function acquireShared(
  at: bigint | null,
  columns: readonly Column[],
  steps: readonly SharedStep[],
  meter: DemandsWork = new Meter(),
): SharedResult {
  const r = runShared(at, columns, steps, meter);
  if (!r.ok) return { ok: false, reason: r.reason, step: r.step };
  if (r.state === null) throw new Error("a run without a label returns its state");
  return { ok: true, run: construct(r.state) };
}

function position(x: unknown, length: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) throw new RangeError(`${what} must be an integer within the run`);
  return x === 0 ? 0 : x;
}

/** The number of steps. */
export function sharedSteps(run: SharedRun): number {
  return open(run).steps.length;
}

/** The number of distinct (column, q) entries. */
export function sharedEntries(run: SharedRun): number {
  return open(run).entries.length;
}

/** The number of logical uses. */
export function sharedUseCount(run: SharedRun): number {
  return open(run).useEntry.length;
}

/** Every column name in table order. */
export function sharedNames(run: SharedRun): string[] {
  return open(run).names.slice();
}

/** One step by direct access. A bad step throws RangeError. */
export function sharedStep(run: SharedRun, step: number): SharedStepFields {
  const s = open(run);
  const x = s.steps[position(step, s.steps.length, "a step")]!;
  if (x.kind === "read") {
    return { kind: "read", index: x.index, keys: x.keys, slot: x.slot.slice(), names: x.names.slice(), demands: x.demands, read: x.read };
  }
  return { kind: "correct", correction: x.correction, S: x.S.slice(), H: x.H.slice(), P: x.P.slice() };
}

/**
 * The entry at one (step, kind, demand), by direct access. A kind that is not one of the four
 * throws TypeError; a step, a kind the step lacks or a demand outside it throws RangeError.
 */
export function sharedEntry(run: SharedRun, step: number, kind: SharedKind, demand: number): number {
  const s = open(run);
  if (typeof kind !== "string" || !KINDS.includes(kind)) throw new TypeError("the kind is read, incoming, endpoint or source");
  const x = s.steps[position(step, s.steps.length, "a step")]!;
  let entries: Uint32Array;
  if (x.kind === "read") {
    if (kind !== "read") throw new RangeError("a read step has only read demands");
    entries = x.entries;
  } else {
    if (kind === "read") throw new RangeError("a correction has incoming, endpoint and source demands");
    entries = x[kind];
  }
  return entries[position(demand, entries.length, "a demand")]!;
}

/** The local demand count of one (step, kind), zero for a kind the step lacks. */
export function sharedDemands(run: SharedRun, step: number, kind: SharedKind): number {
  const s = open(run);
  if (typeof kind !== "string" || !KINDS.includes(kind)) throw new TypeError("the kind is read, incoming, endpoint or source");
  const x = s.steps[position(step, s.steps.length, "a step")]!;
  if (x.kind === "read") return kind === "read" ? x.entries.length : 0;
  return kind === "read" ? 0 : x[kind].length;
}

/** One entry's column, name, question and checked results. A bad entry throws RangeError. */
export function sharedEntryFields(run: SharedRun, entry: number): SharedEntryFields {
  const s = open(run);
  const e = s.entries[position(entry, s.entries.length, "an entry")]!;
  return { column: e.column, name: s.names[e.column]!, request: e.entry.request, demand: e.entry };
}

/** Every use of one entry in the order asked: batch order across the run. A fresh array. */
export function sharedUses(run: SharedRun, entry: number): SharedUse[] {
  const s = open(run);
  const e = position(entry, s.entries.length, "an entry");
  const out: SharedUse[] = [];
  for (let x = s.entryStart[e]!; x < s.entryStart[e + 1]!; x += 1) {
    const u = s.entryUses[x]!;
    out.push({ step: s.useStep[u]!, kind: KINDS[s.useKind[u]!]!, demand: s.useDemand[u]! });
  }
  return out;
}

/** Use u of the run in the order asked, with its entry. A bad position throws RangeError. */
export function sharedUse(run: SharedRun, use: number): SharedUse & { readonly entry: number } {
  const s = open(run);
  const u = position(use, s.useEntry.length, "a use");
  return { step: s.useStep[u]!, kind: KINDS[s.useKind[u]!]!, demand: s.useDemand[u]!, entry: s.useEntry[u]! };
}
