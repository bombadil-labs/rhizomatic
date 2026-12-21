// The inputs a received Basis needs before any calculation: spec/alg2/14-basis.md §3 step 1 under
// the local policy of docs/alg2/4-11-basis-inputs.md.
//
// checkBasisInputs takes a sealed BasisItem of ./basis.ts, a separately resolved ProgramGraph of
// ./program.ts and an optional meter. There is no lookup, callback or host description of a
// dependency, selection, argument default, run, invocation, revision, trust or evidence. The
// trusted recipient has permission to examine these inputs and the exact closure. Local and
// received items get the same checks. The answer is either a sealed BasisInputs description or a
// single negative answer { ok: false } with no partial data, reason or site. This is a private
// check: no wire refusal, verified flag, execution grant or prior-run verdict. A negative answer
// says only that this item and this graph do not fit; both stay usable. A description says only
// that the static prerequisites hold. A claimed success can lie: the actual keys reached, missing
// and extra entries, the response form each use requires, result contents and all evidence wait
// for the calculation and for verification against a run.
//
// Order. Misuse first, TypeError: a forged or proxied meter, item or graph. Then, stopping at the
// first failure: (1) exact root pin equality, then every publication path in wire order from the
// root by import ordinal, idle imports included, each ordinal compared with the body's actual
// import count before it becomes a position; (2) the bound on declared instances below; (3) each
// field of the outputs record, then of the candidates record, by exact label among the root
// outputs and with that output's declared relation type, even when empty; demand from the answers
// alone (09 §5): per instance, every operand of a marked instruction, a call's argument producers
// included, a demanded call creating one child at that instruction with all the ports it selects,
// a correction supplying its three results; then each candidate's own operand must be marked at the
// root (a relation parameter included); (4) the arguments: exactly the demanded root parameters,
// in increasing ordinal order at their original ordinals and with their declared types; a relation
// parameter is demanded when marked, a value parameter when a marked root instruction mentions it
// (an untested arm, a rule, a reducer or an argument the child ignores included); (5) every root
// slot in order, then the restrictions in wire order, each placed through demanded calls only at a
// child slot in range, then the effective slots of every demanded instance in preorder; (6) the
// table entries in order. A local limit throws ExecutionLimit with no answer.
//
// Slots. A root slot is the item's slot at the same position; their counts are equal. A child slot
// takes the effective list of its mapped slot in the immediate parent unchanged, sharing it, unless
// a restriction names it. A restriction keeps strictly increasing in-range parent positions, never
// the entire list unchanged; a narrowing changes the name and the boundary or cutoffs, inherits
// the parent's source and carries its complete new scope. Resulting names are distinct within a
// slot. Every occurrence of one name, root and narrowed, agrees on source, boundary and cutoffs.
// Names are exact Text: empty Text, U+FEFF and scalar differences are kept. No scope permission or
// truth of a narrowing follows from its fields.
//
// Rows. Each entry's name is one of these components and its response carries rows, even for a
// miss. When any demanded instance marks a probe (docs/alg2/3-64-ready.md), a response may instead
// be the digest or null; the calculation then decides each entry's form against its uses, and
// every supplied pair is still checked here, even an unused one. Each row's attached key equals the entry's whole key, then its value matches that key under
// the index: body, pointers and proof by the Header's, containing assertion's or Proof's Ref;
// incoming by the exact Target (variant included) and each role and context the key supplies, an
// omitted field allowing any value and None only None; location by an External target with exact
// scheme and locator, any version; author by the Header's author; all by nothing. Across all
// Header rows of body, author and all, one Ref has at most one distinct complete Header, every
// field and optional time included. A row can match although no authored body could carry it.
// Proof Bytes stay opaque. Whether an instruction asked a key, how often, and which entries are
// missing or extra wait for the calculation.
//
// Inspection. Direct positional access; a bad position throws RangeError and a forged or proxied
// handle TypeError. Lists, records and bytes are fresh copies; the sealed BasisItem and
// ProgramGraph are shared. Nothing here repeats the check, lists every occurrence of a name, or
// reports a read or an entered call. From the description: the item and graph; the destination
// body of each publication; the output ordinal of each field of each record (Text order); the
// parameter of each argument entry; the demanded instances in preorder, each with its body, parent
// and call instruction, path, requested outputs or ports, marked instructions, demanded children
// and parameter uses (operand and argument links come from the checked declarations, see
// programInstruction of ./program.ts); each effective slot with its mapped parent slot and
// restriction; each position with its one component and immediate parent position; each component
// with its fields and first appearance; and the one component an entry names.
//
// Work and limits. Before expanding anything, the declared instances of the graph, root and idle
// sites included, are bounded inclusively by the program runner's 256 (INPUTS_LIMITS; tests may
// lower it): each body's subtree is sized once, saturating at one over, following call edges only.
// Demand marks once per instance; unchanged slots share their parent's list and implicit parent
// links. Output labels, component names, sources
// and Header Refs are indexed by exact octets in compressed radix trees: each octet
// costs at most one branch lookup or one edge comparison. Repeated components and Headers are
// compared with one representative, charged to the incoming occurrence. Equality is canonical,
// field by field: Numbers by their reduced numerators and denominators, no cross products. No
// all-pairs comparison, digest shortcut or scan per lookup. InputsWork counts each step (see its
// getters) and accumulates across checks and failures; allowances are per check.
//
// Outside the counters, all bounded by the item and the graph: the 4.9 accessors' fresh copies
// taken once per field during preparation (charged as copiedOctets where they are octets); one
// UTF-8 encoding per label and name occurrence; one Value wrapper per row, field and key field examined; one
// trie node or two per distinct label, name, source and Header Ref; one mark byte per instruction, one use byte per
// parameter, one child link per instruction and one path per demanded instance (at most the
// instance bound times the depth); one list per root slot and per restriction, shared otherwise;
// and inspection copies proportional to what is returned.

import type { BasisItem } from "./basis.ts";
import type { ProgramGraph } from "./program.ts";
import { checkInputsWith, INPUTS_LIMITS, InputsWork, type CheckInputs } from "./internal/inputs.ts";

export {
  BasisInputs, InputsWork, INPUTS_LIMITS, inputsArgument, inputsBasis, inputsChild, inputsComponent, inputsComponents, inputsEntry, inputsField,
  inputsGraph, inputsInstance, inputsInstances, inputsMember, inputsPublication, inputsSlot, isBasisInputs,
  type CheckInputs, type InputsComponentFields, type InputsInstanceFields, type InputsLimits,
} from "./internal/inputs.ts";

/** Checks the prerequisites of one Basis against one resolved graph (see the module comment). */
export function checkBasisInputs(basis: BasisItem, graph: ProgramGraph, meter: InputsWork = new InputsWork()): CheckInputs {
  return checkInputsWith(basis, graph, meter, INPUTS_LIMITS);
}
