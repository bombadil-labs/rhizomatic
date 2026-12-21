// A Basis produced from one authorized success: spec/alg2/14-basis.md §§1–2 for the programs this
// witness runs (09 §§3–6, 10 §§1–2, 13 §§1–2, 12 §§1–2), under the local policy of
// docs/alg2/4-10-produce-basis.md. The receiving check is ./basis.ts (4.9).
//
// runBasis is the local entry for a trusted caller. It takes the inputs of runCalls in ./calls.ts:
// the caller's own sealed Selection of ./publication.ts, the arguments, answer labels, candidate
// labels, a requested level, the batch permission, the clock, the table of context columns with
// their routes, the named root assignments, the restrictions and the trusted decision function.
// The level must be "basis" or "replay", checked at its usual preflight position; any other level
// throws TypeError. There is no entry for a bare graph, a previous run or binding, a decoded claim
// or a caller's description of dependencies. The earlier entries are unchanged.
//
// It binds once, exactly as bindRoot does: the meter, the selection and the batch flag
// (TypeError), the context preflight, then the binding walk. The one frozen execution decision is
// 4.7's: pin, both label lists in caller order, the actual level, the batch flag and every selected
// publication. There is no recordCalls and no call trace. Only a strict true grants it; every
// other decision, idle sites included, is asked once, as before. The genuine 4.7 root is built
// from that snapshot with all its checks and limits, even for inputs the Basis omits, before any
// route getter is read, and stays private. Execution continues in the same invocation unchanged:
// demand, reservations, callback order, evidence checks, work and first failures.
//
// The result is { outcome, basis, links }. On success the outcome is the usual run with its
// Candidates observation (the request stays in runDecision(run, 0)); basis is a sealed BasisItem of
// ./basis.ts and links the local BasisLinks below. Both levels produce a Basis; Replay remains a
// request only. No item is marked verified. Neither the observation nor any portable result refers
// to the Basis or the links. The local caller is authorized to see the explanation; publishing or
// disclosing it needs separate authority. On a semantic refusal the outcome is the ordinary 4.1
// refusal alone, with its reason, full site and refusal observation, and basis and links are null:
// no run, root, call, partial result or Basis, and no assembly is attempted. A host exception or
// local stop (ExecutionLimit, Unimplemented) propagates unchanged and returns nothing.
//
// The item (14 §1). The root pin, every selected [import path, Ref] in path order (unused imports
// included) and the clock, from the root. Arguments: each demanded root parameter once, in
// ordinal order, with its whole checked pair: a relation parameter named by a selected output or
// an operand of an executed root instruction (4.1's marks), a value parameter any executed root
// instruction reads by its checked dependencies, even in an unchosen arm, over zero rows, in a
// reducer or in an argument the child ignores. A designation adds no demand. Slots: every root
// slot in its checked flattened order, each component [name, source, boundary, cutoffs] without
// trust. Restrictions: exactly the changed bindings of demanded calls, at their actual paths, in
// 13 §2 order, a child that makes no request included. Request table (14 §2): one entry per
// distinct run entry of the successful comparison, ordinary reads and correction demands alike,
// [name, index, key, issuers, qualification, response] with every accepted issuer in Key order and
// whether it spoke, the common qualification and the whole typed response, even on a miss, for an
// entry with any strict use; an entry used only by probes keeps exactly its digest, or null for an
// unavailable report (docs/alg2/3-64-ready.md), never promoted because a delivery was available; sorted
// by name and index in Text order, then by the complete encoded key pair. Never merged by digest
// or response equality; two run entries with one triple are a defect and throw Error. Outputs and
// candidates: the exact 4.2 record pairs, each in Text order.
//
// Links. linkEntry gives the run entry, numbered by first use as runEntry and sharedEntryFields of
// ./program.ts and ./shared.ts number them, behind table position p; linkPosition the inverse.
// Every use is then reached through runEntry or sharedUses with its step, kind, instance
// (runStepInstance) and site. Each lookup examines one position: no callback, sort, hash or
// decoding. A bad position throws RangeError, a forged handle or meter TypeError.
//
// Work and limits. The root and program limits stay. Only after execution succeeds are the 4.9
// ceilings (BASIS_LIMITS of ./basis.ts) applied to the item: request entries, issuers and issuer
// appearances before entries are prepared, then the whole item, envelope included, is sized in
// item order before its buffer exists: octets, each pair's levels and nodes, the argument and
// request node aggregates, each record as in 4.2, and one fresh fraction allowance of 1,048,576
// units for every pair and record together, Numbers inside Targets included, with the Number guard
// on actual Set neighbours. A Value at several places is walked once and charged at every
// appearance. A crossing throws ExecutionLimit. The bytes are then written once and checked by the
// default reader with a fresh budget, which hashes them once and derives each strict commitment;
// each entry must keep its form and each commitment must equal the agreed coverage digest. A refusal or a different commitment is a
// defect and throws Error. Ordering is a balanced merge sort: at most N + B octets per round over
// ceil(log2 N) rounds, each key pair prepared once.
//
// Counters (ProduceWork): executions and items; parameters examined and arguments kept; changed
// bindings examined and restrictions kept; entries, issuer appearances and key octets; triple
// comparisons and the octets they examined; links sealed, lookups and positions examined; pairs,
// their nodes and fraction units, octets measured (up to a crossing) and written; commitments
// checked. root counts the binding, the root and the whole execution as in 4.8; value the key
// encoding and the sizing; basis the final check, its hash and commitments. Counts only
// accumulate; each execution has fresh allowances, nested or successive ones on one meter
// included. Outside the counters: the root's parameter marks and one first-use demand
// reference per ordinary entry during production, one UTF-8 name per requested column, one
// prepared record per entry (index, key pair, copied issuer keys and borrowed Values), one map
// of measured sizes per distinct Value, the raw pieces, the output buffer and the reader's snapshot of it, two
// Int32Arrays of links, one copy of each selected Ref, and the fresh copies inspection returns.

import { runBasisFor, type RunBasisResult } from "./internal/calls.ts";
import { ProduceWork } from "./internal/produce.ts";
import type { Assignment, Clock, Decision, Restriction } from "./internal/program.ts";
import type { Selection } from "./publication.ts";
import type { RootColumn } from "./root.ts";
import type { ContextColumn } from "./program.ts";
import type { Value } from "./value.ts";

export { BasisLinks, isBasisLinks, linkCount, linkEntry, linkPosition, ProduceWork, type ProduceLimits } from "./internal/produce.ts";
export { BASIS_LIMITS as PRODUCE_LIMITS } from "./internal/basis.ts";
export type { RunBasisResult } from "./internal/calls.ts";

/** One authorized execution that produces a Basis (see the module comment). */
export function runBasis(
  selection: Selection,
  args: readonly (readonly [name: string, value: Value])[],
  answers: readonly string[],
  candidates: readonly string[],
  level: "basis" | "replay",
  batch: boolean,
  clock: Clock,
  table: readonly (RootColumn & ContextColumn)[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  meter: ProduceWork = new ProduceWork(),
): RunBasisResult {
  return runBasisFor(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, meter);
}
