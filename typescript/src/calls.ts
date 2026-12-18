// One authorized execution that records the calls it entered: spec/alg2/13-invocations.md §§3–4 on
// the authorized root of §§1–2, run under 09 §§4–5, by the local policy of docs/alg2/4-8-calls.md.
//
// runCalls is the local entry for a trusted caller permitted to inspect the arguments of every
// entered call, including on failure. It takes the caller's own sealed Selection of
// ./publication.ts and the inputs of bindRoot in ./root.ts: arguments, answer labels, candidate
// labels, a requested level ("answer", "candidates", "basis" or "replay"), the batch permission,
// the clock, the table of context columns with their routes, the named root assignments, the
// restrictions and the trusted decision function. There is no entry for a bare graph, a previous
// binding, a supplied identity or a lookup of programs. The earlier entries are unchanged.
//
// It binds once, exactly as bindRoot does: the meter, the selection and the batch flag
// (TypeError), the context preflight, then the binding walk. The one frozen execution decision
// carries 4.1's fields, the batch flag, every selected publication and recordCalls: true, for this
// entry only. A strict true reply grants the request, including retention of the diagnostic on
// refusal; no further decision is asked. A denial gives invalid-binding at the root. After the
// last permission the genuine 4.7 root is built from that snapshot with all its checks and
// limits, before any route getter is read. Execution then continues in the same invocation with
// the existing reservations, route preflight, argument costs, in-place call order, correction
// checks and shared evidence: which routes are required and the order of requests do not change.
//
// Each demanded call is recorded once all its arguments are produced and charged, before the
// child's first instruction, a child with no instructions included; never for an idle site or a
// child whose argument producer refused, and never at binding, marking or reservation. The item is
// the entire 13 §3 array: the immediate caller's invocation digest (the root's at depth one, the
// caller's call item below), the call instruction's ordinal in that caller and every actual
// argument in child parameter order with its full embedded type and payload, ignored arguments,
// empty relations, computed values and forwarded relations included. Nothing is reevaluated,
// reconstructed from the answer or merged by body, import, argument, evidence or digest.
//
// The result is { outcome, diagnostic }. The outcome is the 4.1 ObservedResult: on success the
// local run and its Observation (Answer at "answer"; Candidates at "candidates", "basis" and
// "replay", for the last two only the lower projection: no Basis or Replay is produced and the
// run's observed level says "candidates"); the request itself stays in the root and in
// runDecision(run, 0), which keeps recordCalls, batch, publications, the level and both label
// lists. On a semantic refusal the outcome has only the reason, the full site and its sealed
// refusal observation: no run, partial answer, candidate or decision log. The diagnostic is a
// sealed CallTrace after a successful binding, on success and on refusal alike, a refusal before
// the first call included; it is null after a binding refusal. It is never put in an observation
// or a portable result and nothing grants permission to disclose it. A host exception or local
// stop (ExecutionLimit, Unimplemented) propagates unchanged and returns nothing.
//
// Inspection: traceRoot gives the genuine RootBinding (compare a root claim with compareRoot of
// ./root.ts); traceEntries the number of entered calls; traceEntry, traceBytes, traceLength and
// traceDigest give entry i in entry order: the caller's entry position or null for the root, the
// local instruction, the full call path of instruction ordinals, fresh copies of the exact item
// and its SHA-256. On success traceInstance and instanceEntry link both ways with the run's
// instances; follow the arguments and their producers with runCall and runInstanceInstruction of
// ./program.ts on the caller. An out-of-range entry
// always throws RangeError. After refusal, existing entries have no run link and accessing
// one throws TypeError. Inspection copies mutable data and needs no route, decision, hash,
// execution or re-encoding.
//
// compareCall compares entry i with a received call identity of ./invocation.ts by byte equality:
// lengths first, then octets up to and including the first difference, or to the end. No search,
// digest shortcut or new evaluation. A mismatch returns false and leaves the run and trace intact.
// A bad position throws RangeError, every position of a trace with no entries included. A root
// identity, a forged or proxied trace or identity and a bad meter throw TypeError.
//
// Limits. The program limits and 4.7's root limits stay. Each call item has the 4.5 reader's
// defaults (CALL_LIMITS, inclusive): 16,777,216 octets with the envelope, 64 arguments, 128 type
// levels and 65,536 expanded nodes per pair, 262,144 nodes across its pairs, and one fresh
// fraction allowance of 1,048,576 units shared by its arguments, each appearance charged even for
// the same Value, with the landed Number guard on actual Set neighbours. The sum of the call items
// of one execution, the root excluded, is capped at 16,777,216 octets (total). The declared
// instance limit of 256 already includes the root. Each item is checked at entry, in execution
// order, against the smaller of its own ceiling and the remaining total; nothing is reserved for
// later items and an earlier semantic refusal still decides. A crossing throws ExecutionLimit
// before the item's buffer is allocated, written or hashed and before that child runs, so no later
// instruction or source callback happens; work already incurred stays in the meter. Every emitted
// item passes the default reader of ./invocation.ts.
//
// Work. A CallWork meter shows executions and diagnostics; entry attempts (a sizing stop counts),
// completed items and their call path ordinals; argument pairs, expanded nodes and fraction units;
// octets sized (up to a crossing), written and hashed, and hashes; comparisons, matches and exact
// octets compared. Its root is a RootWork that counts the binding and root as in 4.7, and its
// program counts the binding walk and the whole execution as in ./program.ts. Its value counts
// the typed work of sizing. Counts only accumulate; each execution has fresh allowances, nested
// or successive executions on one meter included. Beyond the existing run the work is bounded by
// the actual paths, expanded arguments and item sizes, subject to the typed comparisons of the
// Number guard; earlier entries are never scanned again: the caller's entry is found by one map
// lookup. Outside the counters: one owned item and digest per entry, a reference to the run's
// frozen path and one map entry per entered instance; one copy of the root digest; on success one
// Int32Array of instance links; the fresh copies inspection returns.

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

/** One authorized execution that records its entered calls (see the module comment). */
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

/** Whether entry i of a trace and a decoded call claim are the same bytes (see the module comment). */
export function compareCall(trace: import("./internal/calls.ts").CallTrace, i: number, identity: InvocationIdentity, meter: CallWork = new CallWork()): boolean {
  return compareCallWith(trace, i, identity, meter);
}
