// The authorized root of one bound question: the root part of spec/alg2/13-invocations.md §§1–2
// and 4 under 09 §4, by the local policy of docs/alg2/4-7-root.md.
//
// bindRoot binds once and stops before execution. It takes the caller's own sealed Selection of
// ./publication.ts (selectPublications, also for direct supply with no publications), which fixes
// the checked graph and every publication choice. There is no entry for a bare plan or graph, a
// received identity, a second program table or a search for publications; admission, resolution
// and path failures stay at selectPublications and give no Selection. The other inputs are those
// of runProgramObserved in ./program.ts: arguments, the answer labels, the candidate labels, a
// requested level, the clock, the table of context columns, the named root assignments, the
// restrictions and the trusted decision function, plus an explicit Boolean batch permission.
// The level may be "answer", "candidates", "basis" or "replay"; it records a request only.
//
// In order: the meter, the selection handle and the batch flag (TypeError); then the existing
// context preflight of runProgramObserved, unchanged: the clock, arguments, answer labels,
// candidate labels, level (any other value throws TypeError), table length, assignments,
// restrictions, decision function and each column's metadata (name, generation, profile, trust,
// coordinates and cutoffs). No route getter is read: not pins, lookup or answer. A caller may
// omit all routes. Host exceptions propagate unchanged.
//
// Binding is the 3.43 walk with the 3.46 correction permissions and 4.1's one root demand walk,
// the same implementation as execution: the execution decision first, then a missing clock, an
// unknown restriction path or another root fault (a bad designation included, at any level),
// then parameters and slots in declaration order and every declared site in 3.43 order,
// descending at each call, skipped instructions and unused calls included. The execution
// decision carries 4.1's fields (pin, both label lists in caller order, the level), the batch
// flag and every selected publication in path order, each as { path: bigint ordinals, ref:
// lowercase hex }; it is deeply frozen and holds no assertion contents. Every other decision and
// reply is as before. A root slot of mode batch needs that flag true (docs/alg2/3-65-census.md):
// otherwise binding refuses invalid-binding at that slot, after the execution decision, root faults
// and parameters, before the slot's own decision; the flag grants no flow by itself. False or absent permission denies. The first binding failure returns only
// invalid-binding with its full site ([] for the root): no identity, observation or decision
// prefix. Success stops at the end of binding (09 §4 phase 3): no reservation, route, operation
// or call entry, no dry run and no second binding.
//
// The root item is built from that very snapshot: the root pin, every selected [import path, Ref]
// (unused paths and two paths to one program included), one argument pair per parameter in
// parameter order with its full type, the outputs and the candidates as increasing output
// ordinals (designations kept even at Answer), the level, null or the exact signed time, the
// batch flag, each root slot's components [name, source, boundary, cutoffs, [authority, choice]]
// in the checked flattened order, and each changed binding [call path, child slot, retained] in
// lexicographic call path order, proper prefix first, then child slot: [i] for an unchanged
// member and [i, name, boundary, cutoffs] with the entire resulting scope for a narrowing.
// Revisions, unbound table entries, routes and evidence stay out.
//
// Success gives a sealed RootBinding: the original selection and fresh copies of the root bytes
// and its SHA-256. Only a successful binding issues one; there is no constructor from host data or
// from a parsed claim. A local caller inspects the item by giving its bytes to decodeInvocation of
// ./invocation.ts. A binding grants no reusable right to run, disclose or publish.
//
// compareRoot compares a binding with a sealed root InvocationIdentity of ./invocation.ts: true
// exactly when the bytes are equal. Lengths first, then octets up to and including the first
// difference, or to the end. No digest shortcut, lookup, decision, re-encoding or run. A forged or
// proxied handle, the two arguments reversed or a call identity throws TypeError. A mismatch
// leaves the claim unverified and the binding intact. Equality establishes the same bound question
// under the supplied decisions; it proves no execution, revision, evaluation, result or access.
//
// runCalls of ./calls.ts (docs/alg2/4-8-calls.md) shares this binding start and emitter, counting
// on the RootWork of its CallWork, and continues into execution after the root.
//
// Work and limits. The per-entry program and binding ceilings of ./program.ts stay. After binding
// the 4.5 item ceilings apply to the emitted form (ROOT_LIMITS, inclusive): 16,777,216 octets,
// 64 arguments, 128 type levels and 65,536 nodes per pair, 262,144 nodes across arguments, 64
// outputs and candidates together, 1,024 publications, 64 slots, 1,024 component appearances,
// 1,024 restrictions, 16,384 path ordinals of both kinds together, 16,384 retained entries and
// 65,536 cutoffs across component appearances and narrowings. Every appearance counts: arguments
// sharing one Value, components shared across slots and cutoffs repeated in narrowings. The item
// is measured in item order before its buffer is allocated, each count against what remains
// before its entries are measured, each pair's levels and nodes before its payload is walked, and
// each name's UTF-16 length before its UTF-8 length is measured. The first crossing throws
// ExecutionLimit with no root, nothing written and nothing hashed. A Value or a column is measured
// once per binding and charged per appearance. One fresh fraction budget of 1,048,576 units
// covers the whole item, as a fresh 4.5 reader spends it, and the landed Number guard checks the
// actual neighbours within each Set. Then the item is written once and hashed once. Every
// emitted item passes the default reader of ./invocation.ts. The 256-bit ordinal ceiling of
// selectPublications stays local to selection.
//
// A RootWork meter counts the binding walk on its ProgramWork (program: preflight, binding visits,
// decisions, marks and edges, and zero execution work), the typed work of sizing on its ValueWork
// (value), and here: entries and refusals, roots, selected paths and import and call ordinals,
// argument pairs, expanded nodes and fraction units, outputs and candidates, slots, component
// appearances and distinct columns measured, restrictions, retained entries, narrowings, cutoffs,
// octets sized (up to a crossing), written and hashed, hashes, comparisons, matches and the exact
// octets compared. Work is counted on stops. Each call has fresh allowances, nested or
// successive calls on one meter included; the meter only accumulates and no global cache exists.
// Beyond preflight and binding the work is linear in the selected paths, the checked data and the
// output, subject to the typed comparisons of the Number guard. Outside the counters: one frozen
// decision record and Ref copy per selected publication, a pin copy, one measured record per
// distinct column (with copies of source and scope) and per distinct argument Value, the output
// buffer, its digest and the fresh copies inspection returns.

import { bindRootFor, compareRootWith, ROOT_LIMITS, RootWork, type BindRootResult, type RootBinding } from "./internal/root.ts";
import type { Assignment, Clock, Decision, Restriction } from "./internal/program.ts";
import type { Cutoff } from "./request.ts";
import type { Selection } from "./publication.ts";
import type { InvocationIdentity } from "./invocation.ts";
import type { Value } from "./value.ts";

export {
  isRootBinding, RootBinding, rootBindingBytes, rootBindingDigest, rootBindingLength, rootBindingSelection, ROOT_LIMITS, RootWork,
  type BindRootResult, type RootLevel, type RootLimits,
} from "./internal/root.ts";

/** Binds one authorized root under the caller's selection and stops before execution (see the module comment). */
export function bindRoot(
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
  meter: RootWork = new RootWork(),
): BindRootResult {
  return bindRootFor(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, meter, ROOT_LIMITS);
}

/** Whether an authorized root and a decoded root claim are the same bytes (see the module comment). */
export function compareRoot(binding: RootBinding, identity: InvocationIdentity, meter: RootWork = new RootWork()): boolean {
  return compareRootWith(binding, identity, meter);
}

/**
 * One column of a root's table: the metadata of a context column of ./program.ts. Routes may be
 * present; bindRoot never reads them.
 */
export interface RootColumn {
  readonly name: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly Cutoff[];
  readonly generation: number;
  readonly profile: string;
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
}
