// Retaining an authorized success as an evaluation and Replay: spec/alg2/15-replay.md §§1–3.

import { runReplayFor, type RunReplayResult } from "./internal/calls.ts";
import { RetainWork } from "./internal/retain.ts";
import type { Assignment, Clock, Decision, Restriction } from "./internal/program.ts";
import type { Selection } from "./publication.ts";
import type { RootColumn } from "./root.ts";
import type { ContextColumn } from "./program.ts";
import type { Value } from "./value.ts";

export {
  isReplayRecord, replayRecordBasis, replayRecordEntry, replayRecordEvaluation, replayRecordLinks, replayRecordOccurrenceCount, replayRecordOccurrences,
  replayRecordProof, replayRecordReplay, replayRecordRoot, ReplayRecord, RetainWork, type ProofRole, type RetainLimits,
} from "./internal/retain.ts";
export { REPLAY_LIMITS as RETAIN_LIMITS } from "./internal/replay.ts";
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
  meter: RetainWork = new RetainWork(),
): RunReplayResult {
  return runReplayFor(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, context, meter);
}
