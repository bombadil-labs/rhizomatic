// Whether the recipient authorized the same question as a prior report: spec/alg2/15-replay.md §4
// steps 1–2 for the programs this witness binds, under the local policy of
// docs/alg2/4-18-replay-question.md. It stops before deciding issuer sets and pins, proving
// coverage or executing: a match leaves the prior claim unverified.
//
// matchReplayQuestion takes two independent inputs. The first identifies the prior report: an
// independently supplied expected Replay digest (32 octets, required even for a single candidate)
// and four items already decoded by their own readers, the Replay and evaluation of ./replay.ts
// (4.16), the Basis of ./basis.ts (4.9) and the root invocation of ./invocation.ts (4.5). There is
// no search, substitute or decoding here; an unavailable item prevents the check. The second is the
// recipient's own: every input of bindRoot in ./root.ts (4.7), the caller's genuine Selection of
// ./publication.ts (also for direct supply) with its resolved closure and every publication choice,
// unused paths included, the recipient's arguments, answer and candidate labels, original requested
// level (any of the four; it is never promoted to Replay), batch permission, clock, table,
// assignments, restrictions and decision function, plus one checked Value of a named record of
// independently accepted context. The trusted caller must first establish the meaning and
// acceptability of the exact premises and coordinates, with fresh permission for this recipient:
// the empty record only for direct choices with no further premises. No previous binding, producer
// record, earlier grant, calculation or received item stands in for either input, and nothing here
// derives the recipient's choices from what it received.
//
// The check, in this order (private policy). 1. Host misuse throws TypeError: the meter and any
// private limits, the expected digest (a Uint8Array whose true extent is exactly 32 octets, copied
// once, so later changes to the caller's view change nothing), the Replay, evaluation, Basis and
// root invocation handles in that order (a wrong kind, an item of the other domain or a call
// identity included), then the context handle and its named record constructor. The other 4.7
// inputs are checked only when binding is reached. 2. The expected digest against Replay's sealed
// digest, then Replay's evaluation address against the evaluation's digest, Replay's Basis address
// against the Basis digest and the evaluation's invocation address against the invocation's digest:
// exact octets through the first difference, no new hash and no Basis inspection beyond its
// identity. 3. The received context against the recipient's, by full type (every field name and
// declared type, Bytes media types included) and canonical payload (Bytes contents compared
// verbatim, never parsed; Numbers by reduced numerator and denominator, no cross product), a walk
// bounded by the received tree; nothing is defaulted, normalized or expanded into bytes. A mismatch
// stops before any binding input or callback is read. 4. One binding by the unchanged 4.7 path:
// its preflight and owned snapshot, the execution decision and every other decision, idle flows
// and restrictions included, denial and the first failure; no recordCalls or new decision field, no
// route getter, issuer lookup, answer, proof check, operation or call entry. On success the genuine
// root is emitted once and compared with the received root by length, then octets through the first
// difference, even when the digests agree. 5. From that same snapshot, exactly the distinct bound
// names as in 4.17: every flattened root slot member and every narrowing of every changed list, idle
// sites included; a retained parent and an unused table column add none, and distinct names at equal
// coordinates stay distinct. They are ordered by unsigned UTF-8 octets, a proper prefix first, and
// compared with the received list by count, then each name and complete revision in order. Each
// position keeps its original table column; inheritance is the binding walk's own check, never
// inferred from equal scopes. 6. In wire order, each request's revision position leads directly to
// its matched column, whose checked prefix (coordinates, scope after narrowing and the clock) with
// the entry's index and whole typed key gives the 3.16 q, one per entry even when equal. All ten key
// schemas apply; strict true and false both have a q. No Basis table, strictness inference, pin test,
// proof, prediction of demand or rejection of extras happens here; a recorded entry Relay never
// asks still gets its q, which is never a reason to send that question.
//
// The result. On a mismatch or a binding refusal it is { ok: false } alone: no reason, site, partial
// link, refusal observation or fresh outcome. A local stop (ExecutionLimit) or a host exception
// propagates unchanged with no result; earlier checks keep their own outcomes. On success it is
// { ok: true, description }, a sealed ReplayQuestion. From it questionReplay, questionEvaluation,
// questionBasis and questionInvocation reach the four supplied items, questionRoot the reconstructed
// root binding, questionRevisionColumn a revision's original table position and questionRequest a
// request's revision position, table position and complete sealed q (./request.ts). The strict flag
// and authority triples stay in the received evaluation. All of these are still claims: there is no
// verified flag, reusable grant, authority to disclose or new wire form. Inspection by position is
// constant work and returns fresh records around shared sealed handles, with no scan, decoding,
// hashing, binding or callback. A forged, proxied or wrong-kind handle or meter throws TypeError; a
// bad position throws RangeError. The emitter, the binding snapshot and every constructor stay
// private, also against direct imports of the internal modules.
//
// Work and limits. Every earlier limit stays: the reader limits already bound the items (1,024
// requests per evaluation), and binding and the root keep the 4.7 ceilings. One fresh aggregate
// allowance per check of 16,777,216 octets inclusive (QUESTION_LIMITS) covers every reconstructed
// q, each entry's q charged once in full, repeats included; each whole q is fitted against what
// remains before it is allocated or its prefix copied, and the first crossing throws ExecutionLimit
// with earlier work counted and no result. Each q is written from its column's shared checked prefix
// by the request writer of ./request.ts; the encoded key pair is temporary, and no revision is copied
// per request. Beyond binding and the landed typed checks, ordering N bound names of B UTF-8 octets
// costs O((N + B) log(N + 1)), and the rest is linear in the items, the table, the emitted questions
// and the links; storage is linear.
//
// Counters (QuestionWork). Its own: checks begun, matches and negatives; digest comparisons and the
// octets examined; contexts compared; bindings begun and refused; bound appearances, distinct names,
// their UTF-8 octets, ordering comparisons and octets; revision list comparisons (the count, each name
// and each revision) and octets examined; questions sized and built and the octets charged; positions
// sealed, inspections and positions examined. root counts the 4.7 work exactly as bindRoot and
// compareRoot on one RootWork would (preflight, binding walk and decisions on root.program, sizing,
// writing and hashing the root, the byte comparison); value the context comparison; request each key
// schema check, temporary key pair and q written. A count is charged when its step begins, so a stop
// leaves it counted; a reused meter accumulates through stops, and allowances belong to one check,
// nested ones on the same meter included. Outside the counters: the expected digest copy, the copies
// of the four sealed digests, one mark per table column, the UTF-8 name of each distinct bound name,
// the received names encoded once, one revision copy per bound name, the root item and its digest,
// the temporary key pairs, the q bytes themselves, three Int32Arrays of positions and the fresh
// records inspection returns.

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

/** Whether the recipient authorized the same question as an identified prior report (see the module comment). */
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
