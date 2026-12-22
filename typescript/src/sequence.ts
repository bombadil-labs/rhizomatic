// Reuse and consistency across fixed operations (spec/alg2/04-coverage.md §§3–5 with 06 §3 and
// 14 §2), under the local policy of docs/alg2/3-25-reuse.md. This is the part up to assembly.
//
// acquireSequence takes one common clock, an array of 3.24 columns, an ordered array of steps and
// an optional DemandsWork. Each step supplies its mode, access, index, checked key Set and a slot
// of distinct zero-based column positions. The caller already knows the keys and the order and
// has established every use: the binding, permission to send each key, to combine results and to
// reuse the binding. Nothing here depends on a computed result, recurses or runs a program.
//
// The identity for reuse is the column and the complete q. Distinct entries are numbered by first
// use. Each step builds and sizes its questions before its first callback, in key order then slot
// order, then runs the three 3.24 passes in demand order, skipping work already done: pins once
// on first use, an answer once on first strict use, coverage once on first use through the
// column's own lookup, and the candidates and response once on first strict use under the
// entry's original coverage. One identity and one inventory comparison continue across the call.
// After each step that adds a strict answer, the implied-row test of 3.21 runs over every
// distinct strict entry so far. The first refusal ends the call; a later step is never built.
//
// On success the result gives, by step, the mode, index, keys, slot names and a genuine Demands
// in local demand order, the shared entry number at each (step, demand) and the distinct count.
// No assembly happens here: the caller can use assembleReports (3.22) or assembleStrict (3.23)
// on each step, whose links still address that step alone. No state survives the call.
//
// Misuse throws TypeError: a forged meter, then the clock, the column and step arrays, each step
// in order (mode, access, index and exact key schema, the all index on indexed access, the slot
// and its entries), then each column as in 3.24 and duplicate names. A local limit throws
// ExecutionLimit with no result: more than 16 steps, 1,024 columns, 1,024 slot entries or 1,024
// logical uses summed over steps, 16,777,216 octets of logical questions, and the 3.24 prefix and
// 3.20 joint ceilings across the call. A semantic refusal returns only its reason and step.
// Exceptions from getters and callbacks propagate unchanged; a host stop has no semantic result.

import { type Demands, DemandsWork } from "./demands.ts";
import type { Column } from "./internal/acquire.ts";
import { compareSequence } from "./internal/comparison.ts";
import {
  openSequence, sealSequence, type Sequence, type SequenceState, type SequenceStep,
} from "./internal/sequence.ts";
import type { IndexName } from "./request.ts";
import type { Value } from "./value.ts";

export { SequenceWork } from "./internal/sequence-work.ts";
export {
  MAX_SEQUENCE_COLUMNS, MAX_SLOT_ENTRIES, MAX_STEPS, MAX_USE_OCTETS, MAX_USES, Sequence,
  type SequenceStep,
} from "./internal/sequence.ts";

/** One step of a passed sequence. Handles are immutable; names is a fresh copy. */
export interface StepFields {
  readonly mode: "probe" | "strict";
  readonly index: IndexName;
  readonly keys: Value;
  /** The slot's component names in declared order. */
  readonly names: string[];
  /** The step's demands in local order: position i × c + j for key i and slot column j. */
  readonly demands: Demands;
}

export type SequenceResult =
  | { readonly ok: true; readonly sequence: Sequence }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete"; readonly step: number };

export function isSequence(x: unknown): x is Sequence {
  try {
    openSequence(x);
    return true;
  } catch {
    return false;
  }
}

/**
 * Acquires and compares a fixed sequence (see the module comment). Every check and snapshot comes
 * before the first callback; the meter receives every count.
 */
export function acquireSequence(
  at: bigint | null,
  columns: readonly Column[],
  steps: readonly SequenceStep[],
  meter: DemandsWork = new DemandsWork(),
): SequenceResult {
  const run = compareSequence(at, columns, steps, meter);
  if (!run.ok) return run;
  return { ok: true, sequence: sealSequence(Object.freeze({ entries: run.entries, steps: run.steps })) };
}

/** The number of steps, empty steps included. */
export function sequenceSteps(sequence: Sequence): number {
  return openSequence(sequence).steps.length;
}

/** The number of distinct (column, q) entries. */
export function sequenceEntries(sequence: Sequence): number {
  return openSequence(sequence).entries;
}

function stepOf(state: SequenceState, step: number) {
  if (typeof step !== "number" || !Number.isInteger(step) || step < 0 || step >= state.steps.length) {
    throw new RangeError("a step must be an integer within the sequence");
  }
  return state.steps[step]!;
}

/** The fields of one zero-based step by direct access. A bad step throws RangeError. */
export function sequenceStep(sequence: Sequence, step: number): StepFields {
  const s = stepOf(openSequence(sequence), step);
  return { mode: s.mode, index: s.index, keys: s.keys, names: s.names.slice(), demands: s.demands };
}

/**
 * The shared entry number at one (step, demand), numbered by first use across the sequence.
 * A step or demand outside the sequence throws RangeError.
 */
export function sequenceEntry(sequence: Sequence, step: number, demand: number): number {
  const s = stepOf(openSequence(sequence), step);
  if (typeof demand !== "number" || !Number.isInteger(demand) || demand < 0 || demand >= s.entries.length) {
    throw new RangeError("a demand must be an integer within the step");
  }
  return s.entries[demand]!;
}
