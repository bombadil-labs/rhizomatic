// Test inspection helpers over Sequence handles via openSequence.

import type { Value } from "../../src/value.ts";
import type { Demands } from "../../src/internal/demands.ts";
import type { IndexName } from "../../src/internal/request.ts";
import { openSequence, type Sequence } from "../../src/internal/sequence.ts";
type SequenceState = ReturnType<typeof openSequence>;

export interface StepFields {
  readonly mode: "probe" | "strict";
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: string[];
  readonly demands: Demands;
}

export function sequenceSteps(sequence: Sequence): number {
  return openSequence(sequence).steps.length;
}

export function sequenceEntries(sequence: Sequence): number {
  return openSequence(sequence).entries;
}

function stepOf(state: SequenceState, step: number) {
  if (typeof step !== "number" || !Number.isInteger(step) || step < 0 || step >= state.steps.length) {
    throw new RangeError("a step must be an integer within the sequence");
  }
  return state.steps[step]!;
}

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
