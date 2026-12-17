// Run a pinned program from its bytes: one checked program item (spec/alg2/09-programs.md,
// 11-program-bytes.md §§1–3 and 6), the resolution of a root pin against a supplied table (11 §6,
// 09 §4) and one authorized run (09 §§4–5), under the local policies of docs/alg2/3-39-policy.md,
// docs/alg2/3-40-computed-reads.md, docs/alg2/3-41-calls.md and docs/alg2/3-42-slots.md.
//
// checkProgram takes one Uint8Array or Buffer, bounds its intrinsic extent and owns a snapshot.
// It frames the whole restricted item and checks the domain (invalid-encoding, no site), then the
// generation and profile (unsupported at the root), then the root: exactly eight items, five
// section arrays and at least one output. Each declaration follows in order, unused ones included:
// parameters, the slot, imports, instructions and outputs. A structural or typing fault gives
// invalid-program at its declaration. The supported part is zero to 64 indexed slots, imports
// with their expected interfaces, and values, where, project, match, strict reads and calls in
// any order. A standalone check uses each declared interface and never needs the child: it checks
// even an unused interface, and a call's arguments, slot mappings and selection against it. A read
// names a local slot, resolved to its ordinal, and takes its keys from a relation parameter or
// from any earlier result, a call's selected port included, at any bounded index other than all.
// A call maps every child slot by name in child declaration order to a declared caller slot; one
// caller slot can supply several. Anything else valid in preview.1, a batch slot or an interface
// with one included, stops locally with Unimplemented at the first such declaration,
// after any fault in an earlier one; a stop makes no validity claim. Expressions use the landed
// compiler of slices 3.3–3.9; a value argument is one expression with no current row. A case
// binder must avoid the whole local namespace, imports and later instructions included. Each
// program has its own namespace. The program pin hashes exactly the accepted octets.
//
// resolveProgram takes a 32-octet root pin and a synchronous lookup. It looks up each reached pin
// once, on a fresh copy, copies every candidate view, collapses equal copies and recomputes the
// pin; unequal copies or a mismatched item give no resolution, and no winner is chosen. It frames
// every uniquely matching reachable item before judging any profile, following imports
// structurally (index 5, the second item of each entry array), then reports the first profile
// fault in depth-first import order, then checks structure in declaration order: a missing,
// nonunique or mismatched pin fails at its import (the root for the root pin), each edge compares
// the expected interface with the child's actual one before descending, a cycle fails at its
// closing import and each body is checked once. Child faults carry their import prefixes. The
// result is a sealed graph; no lookup happens during binding or execution.
//
// runProgramSlots takes a checked plan or a resolved graph, named arguments as [name, Value] pairs,
// a nonempty selection of output labels, one common clock, one table of 3.24 columns with distinct
// names and an array of named root assignments in any order. Each assignment pairs a root slot
// name with an ordered union: a nonempty array of zero-based table positions or further unions.
// Each assignment flattens left to right, depth first, keeping the first occurrence of each column
// within that slot. A plan with imports fails as with every child missing. The caller has matched
// the pin, established the roster, scope, coordinates, trust and routes of each component and
// authorized execution, the closure, every combination and every flow, reuse included, at every
// declared site of every call instance; there are no restrictions at calls and nothing here
// grants authority. Every assignment is snapshotted and shape-checked first. Binding follows 09
// §4: the root (selection, excess argument, unknown assignment name), each parameter in
// declaration order (missing, repeated or mistyped), then each root slot in declaration order,
// unused ones included (missing, repeated, an empty union at any depth, an active cycle or an
// undefined column). Each call passes its immediate caller's flattened binding unchanged to each
// mapped child slot. runProgram keeps the older shorthand: the ordered columns of the sole root
// slot (an empty array for no binding); a root with several slots stops locally with
// Unimplemented after the import check and before binding.
//
// Declared call instances are bounded before any is allocated. Demand marks back per instance from
// the selected outputs, or from a call's selected ports, through every relation operand; a
// demanded call demands every argument producer and all its selected ports. Before any callback
// the table is checked and snapshotted, answer functions read only for columns some demanded read
// uses, and the actual slot widths of all demanded reads of every instance and the logical uses
// of those on keys forwarded unchanged from a root argument are reserved. Each instance runs its
// marked instructions once in declaration order; a call evaluates its value arguments once, in
// order, and runs its child in place. All demanded reads form one 3.25 sequence with one
// comparison, question index and set of budgets across parent, siblings and descendants; a read on
// computed keys, a call's port included, reserves its uses when reached. Each read visits its keys
// in typed order and its slot's components in slot order; reuse is by global column and complete
// question across slots, positions, call sites and returns. A refusal names the original
// instruction with every call prefix, and nothing later is asked. The selected results return in
// declaration order. A run inspects each entered instance's slots, each step's slot and columns
// and each entry's column and uses directly by position.
//
// Misuse throws TypeError: a forged meter, plan, graph or run, a non-Uint8Array program or pin, a
// malformed table answer, clock, argument, selection or column array, holes, inherited entries and
// forged Values, a malformed table or union and duplicate column names. Bad inspection positions
// throw RangeError. Local limits throw ExecutionLimit with
// no result. Host exceptions from getters and callbacks propagate unchanged.

import type { Value } from "./value.ts";
import {
  checkProgramWith, PROGRAM_LIMITS, resolveProgramWith, runProgramWith, runSlotsWith,
  type Assignment, type CheckProgramResult, type ProgramGraph, type ProgramPlan, type ResolveProgramResult, type RunProgramResult,
} from "./internal/program.ts";
import type { Column } from "./internal/acquire.ts";
import { ProgramWork } from "./internal/program-work.ts";

export { ProgramWork } from "./internal/program-work.ts";
export {
  PROGRAM_LIMITS, ProgramGraph, ProgramPlan, ProgramRun,
  programBytes, programPin, programInterface, programCounts, programImport, programImportCount, programInstruction, programOutput,
  graphPrograms, graphProgram, graphImport,
  runPlan, runGraph, runArgument, runSelection, runResults, runResult, runInstruction, runOperand, runSequence, runStepInstruction,
  runStepInstance, runInstances, runInstance, runInstanceAt, runChild, runCall, runInstanceInstruction, runInstanceOperand,
  runSlots, runSlot, runStepSlot, runStepColumn, runColumns, runEntries, runEntry,
  type SlotFields, type Union, type Assignment,
  type ProgramInterface, type ImportFields, type InstructionFields, type CallFieldsView, type RunResult, type InstructionRunFields,
  type CallRunFields, type InstanceFields,
  type CheckProgramResult, type ExpressionSpan, type OperandLink, type Operation, type ResolveProgramResult, type RunProgramResult,
  type Section, type Site,
} from "./internal/program.ts";

/** Checks one program item (see the module comment). */
export function checkProgram(bytes: Uint8Array, meter: ProgramWork = new ProgramWork()): CheckProgramResult {
  return checkProgramWith(bytes, meter, PROGRAM_LIMITS);
}

/**
 * Resolves a root pin against a supplied table and checks the closure (see the module comment).
 * `lookup` takes a fresh copy of a 32-octet pin and returns the candidate views held under it,
 * an empty array for none. It is called once per reached pin, before any binding or execution.
 */
export function resolveProgram(
  rootPin: Uint8Array,
  lookup: (pin: Uint8Array) => readonly Uint8Array[],
  meter: ProgramWork = new ProgramWork(),
): ResolveProgramResult {
  return resolveProgramWith(rootPin, lookup, meter, PROGRAM_LIMITS);
}

/**
 * Runs a checked plan or a resolved graph once with the older shorthand: the ordered columns of
 * the sole root slot (see the module comment). Every host input is checked before any route.
 */
export function runProgram(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  at: bigint | null,
  columns: readonly Column[],
  meter: ProgramWork = new ProgramWork(),
): RunProgramResult {
  return runProgramWith(plan, args, selection, at, columns, meter, PROGRAM_LIMITS);
}

/**
 * Runs a checked plan or a resolved graph once with a table of columns and named root
 * assignments (see the module comment). Every host input is checked before any route.
 */
export function runProgramSlots(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  at: bigint | null,
  table: readonly Column[],
  assignments: readonly Assignment[],
  meter: ProgramWork = new ProgramWork(),
): RunProgramResult {
  return runSlotsWith(plan, args, selection, at, table, assignments, meter, PROGRAM_LIMITS);
}

export function isProgramWork(x: unknown): x is ProgramWork {
  return ProgramWork.isProgramWork(x);
}
