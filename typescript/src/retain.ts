// Retaining an authorized success as an evaluation and Replay: spec/alg2/15-replay.md §§1–3.

import { freshBudget, type Limits } from "./internal/budget.ts";
import { runReplayIn, type RunReplayResult } from "./internal/calls.ts";
import type { Assignment, Clock, Decision, Restriction } from "./internal/program.ts";
import type { Selection } from "./publication.ts";
import type { RootColumn } from "./root.ts";
import type { ContextColumn } from "./program.ts";
import type { Value } from "./value.ts";

export {
  isReplayRecord, replayRecordBasis, replayRecordEntry, replayRecordEvaluation, replayRecordLinks, replayRecordOccurrenceCount, replayRecordOccurrences,
  replayRecordProof, replayRecordReplay, replayRecordRoot, ReplayRecord, type ProofRole,
} from "./internal/retain.ts";
export type { RunReplayResult } from "./internal/calls.ts";

export function runReplay(
  selection: Selection,
  args: readonly (readonly [name: string, value: Value])[],
  answers: readonly string[],
  candidates: readonly string[],
  level: "replay",
  batch: boolean,
  clock: Clock,
  table: readonly (RootColumn & ContextColumn)[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  context: Value,
  limits?: Limits,
): RunReplayResult {
  return runReplayIn(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, context, freshBudget(limits));
}
