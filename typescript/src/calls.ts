// Authorized execution recording entered calls: spec/alg2/13-invocations.md §§1–4 and 09-programs.md §§4–5.

import { CALL_LIMITS, CallWork, compareCallWith, runCallsFor, type RunCallsResult } from "./internal/calls.ts";
import type { Assignment, Clock, Decision, Restriction } from "./internal/program.ts";
import type { InvocationIdentity } from "./invocation.ts";
import type { Selection } from "./publication.ts";
import type { RootColumn } from "./root.ts";
import type { ContextColumn } from "./program.ts";
import type { Value } from "./value.ts";

export {
  CALL_LIMITS, CallTrace, CallWork, instanceEntry, isCallTrace, traceBytes, traceDigest, traceEntries, traceEntry, traceInstance, traceLength, traceRoot,
  type CallLimits, type RunCallsResult,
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
  meter: CallWork = new CallWork(),
): RunCallsResult {
  return runCallsFor(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, meter, CALL_LIMITS);
}

export function compareCall(trace: import("./internal/calls.ts").CallTrace, i: number, identity: InvocationIdentity, meter: CallWork = new CallWork()): boolean {
  return compareCallWith(trace, i, identity, meter);
}
