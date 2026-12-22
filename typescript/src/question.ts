// Checking whether the recipient authorized the same question as a prior report: spec/alg2/15-replay.md §4 steps 1–2.

import { matchQuestionFor } from "./internal/calls.ts";
import type { MatchQuestionResult, QuestionWork as Meter } from "./internal/question.ts";
import { QuestionWork } from "./internal/question.ts";
import type { BasisItem } from "./basis.ts";
import type { InvocationIdentity } from "./invocation.ts";
import type { Assignment, Clock, Decision, Restriction } from "./program.ts";
import type { Selection } from "./publication.ts";
import type { ReplayItem } from "./replay.ts";
import type { RootColumn } from "./root.ts";
import type { Value } from "./value.ts";

export {
  isReplayQuestion, QUESTION_LIMITS, questionBasis, questionEvaluation, questionInvocation, questionReplay, questionRequest, questionRequests,
  questionRevisionColumn, questionRevisions, questionRoot, QuestionWork, ReplayQuestion, type MatchQuestionResult, type QuestionLimits,
} from "./internal/question.ts";

export function matchReplayQuestion(
  expected: Uint8Array,
  replay: ReplayItem,
  evaluation: ReplayItem,
  basis: BasisItem,
  invocation: InvocationIdentity,
  selection: Selection,
  args: readonly (readonly [name: string, value: Value])[],
  answers: readonly string[],
  candidates: readonly string[],
  level: "answer" | "candidates" | "basis" | "replay",
  batch: boolean,
  clock: Clock,
  table: readonly RootColumn[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  context: Value,
  meter: Meter = new QuestionWork(),
): MatchQuestionResult {
  return matchQuestionFor(expected, replay, evaluation, basis, invocation, selection, args, answers, candidates, level, batch, clock, table,
    assignments, restrictions, decide, context, meter);
}
