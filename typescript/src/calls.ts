// Authorized execution recording entered calls: spec/alg2/13-invocations.md §§1–4 and 09-programs.md §§4–5.

import { freshBudget, type Limits } from "./internal/budget.ts";
import { compareCallIn, runCallsIn, type RunCallsResult } from "./internal/calls.ts";
import type { Assignment, Clock, Decision, Restriction } from "./internal/program.ts";
import type { InvocationIdentity } from "./invocation.ts";
import type { Selection } from "./publication.ts";
import type { RootColumn } from "./root.ts";
import type { ContextColumn } from "./program.ts";
import type { Value } from "./value.ts";

export {
  CallTrace, instanceEntry, isCallTrace, traceBytes, traceDigest, traceEntries, traceEntry, traceInstance, traceLength, traceRoot,
  type RunCallsResult,
} from "./internal/calls.ts";

export function runCalls(
  selection: Selection,
  args: readonly (readonly [name: string, value: Value])[],
  answers: readonly string[],
  candidates: readonly string[],
  level: "answer" | "candidates" | "basis" | "replay",
  batch: boolean,
  clock: Clock,
  table: readonly (RootColumn & ContextColumn)[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  limits?: Limits,
): RunCallsResult {
  return runCallsIn(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, freshBudget(limits));
}

export function compareCall(trace: import("./internal/calls.ts").CallTrace, i: number, identity: InvocationIdentity): boolean {
  return compareCallIn(trace, i, identity);
}
