// Reuse and consistency across fixed operations: spec/alg2/04-coverage.md §§3–5 and 06-receipts.md §3.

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

export function sequenceEntry(sequence: Sequence, step: number, demand: number): number {
  const s = stepOf(openSequence(sequence), step);
  if (typeof demand !== "number" || !Number.isInteger(demand) || demand < 0 || demand >= s.entries.length) {
    throw new RangeError("a demand must be an integer within the step");
  }
  return s.entries[demand]!;
}
