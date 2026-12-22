// Producing a Basis from one authorized success: spec/alg2/14-basis.md §§1–2.

import { runBasisFor, type RunBasisResult } from "./internal/calls.ts";
import { ProduceWork } from "./internal/produce.ts";
import type { Assignment, Clock, Decision, Restriction } from "./internal/program.ts";
import type { Selection } from "./publication.ts";
import type { RootColumn } from "./root.ts";
import type { ContextColumn } from "./program.ts";
import type { Value } from "./value.ts";

export { BasisLinks, isBasisLinks, linkCount, linkEntry, linkPosition, ProduceWork, type ProduceLimits } from "./internal/produce.ts";
export { BASIS_LIMITS as PRODUCE_LIMITS } from "./internal/basis.ts";
export type { RunBasisResult } from "./internal/calls.ts";

export function runBasis(
  selection: Selection,
  args: readonly (readonly [name: string, value: Value])[],
  answers: readonly string[],
  candidates: readonly string[],
  level: "basis" | "replay",
  batch: boolean,
  clock: Clock,
  table: readonly (RootColumn & ContextColumn)[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  meter: ProduceWork = new ProduceWork(),
): RunBasisResult {
  return runBasisFor(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, meter);
}
