// Whether the recipient can reproduce a prior report: spec/alg2/15-replay.md §4 for the programs
// this witness runs, under the local policy of docs/alg2/4-20-verify-replay.md. Starting from the
// recipient's independent choices it repeats the invocation once on fixed local evidence and
// compares all four items. The program checker and its stops are the current ones; program probes
// (docs/alg2/3-64-ready.md) are repeated too. Transport, export and the policy fork are later slices.
//
// verifyReplay is the single local entry for a trusted caller. It takes, together:
// - The 4.18 inputs (./question.ts): the independently supplied expected Replay digest, the four
//   decoded items (Replay and evaluation of ./replay.ts, Basis of ./basis.ts, root invocation of
//   ./invocation.ts) and the recipient's own selection, arguments, labels, original requested
//   level (any of the four; the holder may have retained the whole record), batch flag, clock,
//   table (no route is ever read from it, even on an unused column), assignments, restrictions,
//   decision function and context.
// - The 4.19 roster and resolver (./listed.ts) over one fixed local collection. Both are required.
// - One synchronous free function of the zero-based evaluation position only, returning a 3.24
//   strict answer for that position: { response, candidates }, a standalone response view or an
//   explicit null and an array of candidate row bodies. It is required even with no requests. The
//   caller knows the evaluation table and fixes these holdings independently of any output. A
//   response reconstructed from an embedded pair (files §2) is acceptable; an empty Set needs its
//   typed bytes. A missing response or body at one position is never taken from another position
//   or filled in from the claim.
// No previous match, coverage description, producer record, calculation or recorded grant is an
// input. There is no online lookup, ambient collection, alternative proof or store scan.
//
// The caller's obligations. The trusted caller independently identifies the report and
// establishes the trust coordinates, pins and exact premises. It needs permission to repeat the
// invocation at the original level and separate permission to inspect all the evidence and all
// four claimed items, the Basis graph and its designated candidates included: a pass confirms
// those candidates even at Answer, so permission to see the Answer alone is insufficient. The
// decision function and these meters stay within that trust boundary. This check cannot establish
// who issued the report, when, or whether its observers were honest, and it gives no permission to
// disclose any part of the record.
//
// The check, in this private order.
// 1. The meter and any private limits, then the roster, resolver and answer functions, each a
//    function (TypeError). Then 4.18 from its first input check: the expected digest, the four
//    handles and the context handle (TypeError), the four addresses and the complete context (a
//    mismatch ends the check before any binding input is read). Then one binding through 4.7 at
//    the original requested level, with no recordCalls and every permission, idle flows included.
//    On that same snapshot the root is emitted and compared by bytes, the revisions checked and
//    every listed q recovered. No evidence or context reaches the decision function.
// 2. Before execution, the full 4.19 check of that match, in its own order and limits. The roster
//    and resolver are never called again. Its checked evidence stays private to this call. An
//    extra listed entry can require pins and coverage there; it never causes a row request.
// 3. The authorized invocation continues from the same binding, without another snapshot, decision
//    walk or root emission, through the existing program runner with its reservations, calls,
//    computed keys, corrections, cycles, reuse and order of acquisition. Only the evidence supply
//    changes. Nothing is taken from the claimed Basis.
// 4. In the runner's pin pass for a new entry, its original recipient column and its entire actual
//    q must match a listed entry by exact bytes; a miss ends the check at once. Either strict flag
//    serves a probe (docs/alg2/3-64-ready.md). Before the answer pass of each step or batch, every
//    first strict use of the group (its new entries and the entries only probed so far) must have
//    strict true; a false flag ends the check before the group's first delivery. No roster call
//    fills a gap and no entry is pinned twice.
// 5. In the answer pass the answer function is asked once for each first strict position, in
//    execution order, through 3.24's single reads, real view extents, copies and bounds. A probe asks
//    no answer. Every later use in that column reuses the entry. All of 04 §4 applies, as in any
//    run; a refusal ends the repetition.
// 6. Success is required, every listed position used and every strict flag equal to the run's own
//    use of that entry (extras and a surplus true fail before assembly). From this
//    run the Basis (4.10), then the evaluation and Replay (4.17) are rebuilt with the emitted root,
//    the actual entries and issuer decisions, the recipient's context and the full accepted proof
//    set, both result records even at Answer (the designated values stay private). The evaluation,
//    Basis and Replay are compared with the received items by length and exact octets in that
//    order, through the first difference. With the root comparison this checks all four. No digest
//    replaces a byte comparison, and no level is promoted.
//
// How the proofs are supplied. Each lookup of the run is answered privately from the bodies the
// 4.19 check reached, with that check's issuers and pins. For a body with d listed occurrences and
// k checked author proofs, counted across the whole execution in actual order: the first lookup
// delivers the body with the first max(1, k − d + 1) proofs in evaluation order, each later lookup
// the body with the next unused proof, or its first if none remain. A success thus uses d body
// deliveries and max(d, k) proof deliveries. The schedule is fresh per check, says nothing about the
// sender's routes, and none of it escapes.
//
// The result is a frozen { ok: true } only on full agreement, otherwise a frozen { ok: false }
// alone: no site, reason, refusal, partial record, run handle or reusable grant. Neither changes the
// four items. A semantic refusal during repetition leaves the report unverified. A host exception or
// a local stop (ExecutionLimit, Unimplemented) propagates unchanged with no result; nothing is caught
// by its message, and no other thrown value is treated as a mismatch.
//
// Work and limits. Every earlier stage keeps its own inclusive limits with fresh allowances per
// check, reentry included: the 4.18 question allowance, the whole 4.19 comparison, the root and
// program limits of the one binding and run, the run's sequence and joint totals (every internal
// delivery, standalone response and row candidate included, with the per-request bounds), the Basis
// and the two retained items. Only private lowerings exist, for tests. A crossing throws
// ExecutionLimit before the crossing work. Beyond the earlier work: one map per column keyed by
// complete q, one map of reached bodies by Ref and two Int32Arrays of schedule state, so linear
// storage and O(N + B) work on N entries, proofs and occurrences and B question and evidence octets;
// no product of proofs and occurrences and no scan per lookup.
//
// Counters (VerifyWork). Its own, each charged when its step begins: checks, verified and unverified
// results; stage starts (questions, listings, executions, assemblies); final comparisons and their
// octets; listed entries indexed and their q octets, the octets of each pinned q; pin calls, distinct
// positions matched and misses; answer calls; internal lookups, absent Refs, body and proof
// deliveries. question, listed and retain count the stages exactly as the 4.18, 4.19 and 4.17 meters
// would: the binding, root, run (logical uses, reuse, both comparisons' candidates and octets, hashes
// and signatures) and Basis on retain.produce, the two items on retain; items and bases count the
// final comparisons; request the q octets read for keys. Counts accumulate through stops. Outside the
// counters: the expected digest copy, the per-column maps and their Latin-1 keys, the copied proofs
// (167 octets each), the Ref map, the schedule arrays, one frozen roster per matched position, one
// frozen route object per column and the rebuilt items.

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

/** Whether the recipient can reproduce an identified prior report (see the module comment). */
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
