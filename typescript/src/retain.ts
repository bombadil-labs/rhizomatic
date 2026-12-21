// The inputs of one authorized success, retained as its evaluation and Replay: spec/alg2/15-replay.md
// §§1–3 for the programs this witness runs, under the local policy of
// docs/alg2/4-17-retain-replay.md. The receiving check of each new item is ./replay.ts (4.16); the
// Basis is ./produce.ts's (4.10), unchanged.
//
// runReplay is the local entry for a trusted caller. It takes the inputs of runBasis in
// ./produce.ts at Replay only, plus one checked Value for context, explicitly supplied even when
// the record is empty. The level must be "replay", checked at its usual preflight position; any
// other level throws TypeError. In order: the meter and any private limits (TypeError), then, as in
// 4.10, the selection and the batch flag (TypeError), then the context, which must be a checked
// Value of a named record, its type constructor alone tested (TypeError), before any argument or
// table entry is read, then the unchanged 4.10 preflight. The caller fixes every premise, its
// declaration and its evidence independently before the run, accepts the exact program and
// authority choices and may retain this evidence (15 §1). No context comes from labels, routes,
// ambient state or delivered files, and each Bytes payload stays opaque. There is no entry from a
// previous result, a bare graph, a decoded claim or a caller's list of dependencies; runBasis
// never issues a Replay.
//
// The run is 4.10's, shared exactly: one binding walk, one execution decision with the actual Replay
// request and no recordCalls, only a strict true granting it, every other permission check
// including idle flows as before, the genuine root built after binding and before route preflight,
// and one execution with every reservation, request, reuse, correction, comparison and first
// failure preserved. The context stays with the caller: no decision or route receives it. The
// Basis and its links are produced once, then the evaluation, then the Replay. No rerun and no
// second reading of any host input.
//
// The result is { outcome, basis, links, record }. On success the outcome is the usual run with its
// Candidates observation (the Replay request stays in runDecision(run, 0)), basis and links those
// of 4.10, and record a sealed ReplayRecord. The record does not travel inside any result, gives no
// permission to disclose anything and marks nothing verified: the recipient must still establish
// the original claim (15 §4). On a semantic refusal the outcome is the earlier refusal alone, with
// its unchanged observation, reason and site, and basis, links and record are null: no run, root,
// Basis, evaluation, evidence or diagnostic, and no assembly is attempted. A host exception or local
// stop (ExecutionLimit, Unimplemented) propagates unchanged and returns nothing.
//
// The evaluation (15 §§1–2). The invocation is the digest of the genuine root binding, which the
// record keeps; from it a caller reaches the selection, every standalone program of the closure and
// every selected publication with its path and exact body, idle imports included. Revisions: one
// [name, revision] per distinct bound component name, from every root slot member and every
// narrowing of every changed binding of the root, idle sites included (a retained parent adds no
// name; unbound table columns, unions and slots add none), ordered by unsigned UTF-8 octets, a
// proper prefix first. Different names at equal coordinates are separate entries. The context is
// the caller's complete embedded pair. Requests: exactly the Basis table, in its order, each
// [name, index, key, true, authorities] with [issuer, observer, observation Ref] for every
// accepted issuer of that entry's decided coverage in issuer Key order, established silence
// included. Authentications: the set of all accepted author proofs of those observations and their
// listed receipts, ordered and deduplicated on the complete 167 octets; distinct signatures for one
// signer and Ref are kept, a proof used several times appears once, and nothing enters merely
// because it arrived, appears in context or is a proof row. The established decisions are reused:
// no signature, row, coverage or consistency check is repeated. Replay is [evaluation digest,
// Basis digest] in that order. Both items are written once and sealed by the default 4.16 reader.
//
// Inspection. replayRecordRoot, replayRecordBasis, replayRecordLinks, replayRecordEvaluation and
// replayRecordReplay give the shared sealed handles of the four items and the links; each item's
// own functions give its exact bytes and digest. replayRecordEntry(record, p) gives, for evaluation
// request position p, the run entry and the original strict DemandEntry with its q, coverage and
// response (for an entry used only by probes, docs/alg2/3-64-ready.md, the probe DemandEntry with its
// q and coverage, and the evaluation's strict flag false); inspectCoverage, inspectResponse and rowEvidence of ./demands.ts recover every pinned
// observation and receipt body with this entry's own accepted proofs, or the observation of
// silence, the standalone response, even an empty one, and each row's supporting body, position or
// proof. The component and every logical use follow through the Basis links and the run.
// replayRecordProof(record, p, i, role, k) gives the authentication position of proof k of issuer
// i's observation or receipt at request p; replayRecordOccurrences(record, a) every occurrence of
// authentication a in request, issuer, role (observation first) and proof order. These links
// describe local delivery and add no byte or equality condition to either item. Inspection makes
// no callback, decoding, search or hash; it selects by position and returns fresh records and
// arrays around shared sealed handles. A bad position throws RangeError; a forged, proxied or
// wrong-kind handle or meter, or a role other than "observation" and "receipt", throws TypeError.
//
// Work and limits. Every earlier ceiling stays, and the Basis assembly keeps its own. The two new
// items use the inclusive 4.16 limits (REPLAY_LIMITS of ./replay.ts), checked in order: distinct
// revisions, requests, authorities per request and in total, distinct authentications after
// deduplication (each appearance already cost a delivered candidate under 3.20 and its joint 4,096
// bound), then the whole evaluation sized in item order before its buffer exists: octets, each
// pair's 128 levels and 65,536 nodes, 262,144 key nodes across keys only, and one fresh fraction
// budget of 1,048,576 units for the context and every key together, Numbers inside Targets
// included, with the Number guard on actual neighbours; then the 98-octet Replay against the octet
// ceiling. A crossing throws ExecutionLimit: nothing later is written or hashed, no earlier item is
// returned and the record is never trimmed. Revisions and proofs are ordered by a stable balanced
// merge sort with adjacent equality checks over complete bytes, never digests: at most
// O((N + B) log(N + 1)) work and O(N + B) extra storage for N appearances of B octets.
//
// Counters (RetainWork). produce counts the earlier work exactly as a 4.10 meter (binding, root,
// execution, Basis); value the typed sizing of the evaluation; reader the default reader's checks
// of both items, one hash each. Its own counts: executions and records; assemblies begun and items
// written; bound name appearances examined, distinct names, their prepared UTF-8 octets and
// copied revision octets, name comparisons and octets examined; entries and authority
// appearances; proof appearances and distinct proofs, proof comparisons and octets examined;
// occurrence links, lookups and positions examined; pairs, their nodes and fraction units; octets
// sized (up to a crossing) and written. Counts accumulate through stops; each execution has fresh
// allowances, nested or successive ones on one meter included. Outside the counters: one mark per
// table column, one UTF-8 name per bound name, one revision copy per name, the borrowed lists of
// each decided coverage, one array of proof references and Int32Arrays of N appearances for the
// order and the links, the raw pieces and output buffer of each item, the reader's snapshot of it
// and the fresh copies inspection returns.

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

/** One authorized execution that retains its Replay (see the module comment). */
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
