// The read-only view of a program trace.
import { sharedEntry, sharedStep, type SharedRun } from "./shared.ts";

export { sharedSteps as sequenceSteps, sharedEntries as sequenceEntries } from "./shared.ts";

export function sequenceStep(sequence: SharedRun, step: number) {
  const s = sharedStep(sequence, step);
  if (s.kind !== "read") throw new TypeError("expected a read");
  return { mode: "strict" as const, index: s.index, keys: s.keys, names: s.names, demands: s.demands };
}

export function sequenceEntry(sequence: SharedRun, step: number, demand: number): number {
  return sharedEntry(sequence, step, "read", demand);
}
