// Reproducing a prior report from recipient choices: spec/alg2/15-replay.md §4.

import { verifyReplayFor, type VerifyResult } from "./internal/calls.ts";
import { VerifyWork } from "./internal/reproduce.ts";
import type { BasisItem } from "./basis.ts";
import type { InvocationIdentity } from "./invocation.ts";
import type { Resolve, Roster } from "./listed.ts";
import type { Assignment, Clock, Decision, Restriction } from "./program.ts";
import type { Selection } from "./publication.ts";
import type { ReplayItem } from "./replay.ts";
import type { RootColumn } from "./root.ts";
import type { StrictAnswer } from "./acquire.ts";
import type { Value } from "./value.ts";

export { VerifyWork, type VerifyLimits } from "./internal/reproduce.ts";
export type { VerifyResult } from "./internal/calls.ts";

export function verifyReplay(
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
  roster: Roster,
  resolve: Resolve,
  answer: (position: number) => StrictAnswer,
  meter: VerifyWork = new VerifyWork(),
): VerifyResult {
  return verifyReplayFor(expected, replay, evaluation, basis, invocation, selection, args, answers, candidates, level, batch, clock, table,
    assignments, restrictions, decide, context, roster, resolve, answer, meter);
}
