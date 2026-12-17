// Run a pinned program from its bytes: one checked program item (spec/alg2/09-programs.md,
// 11-program-bytes.md §§1–3 and 6), the resolution of a root pin against a supplied table (11 §6,
// 09 §4) and one authorized run (09 §§4–5), under the local policies of docs/alg2/3-39-policy.md,
// docs/alg2/3-40-computed-reads.md and docs/alg2/3-41-calls.md.
//
// checkProgram takes one Uint8Array or Buffer, bounds its intrinsic extent and owns a snapshot.
// It frames the whole restricted item and checks the domain (invalid-encoding, no site), then the
// generation and profile (unsupported at the root), then the root: exactly eight items, five
// section arrays and at least one output. Each declaration follows in order, unused ones included:
// parameters, the slot, imports, instructions and outputs. A structural or typing fault gives
// invalid-program at its declaration. The supported part is zero or one indexed slot, imports
// with their expected interfaces, and values, where, project, match, strict reads and calls in
// any order. A standalone check uses each declared interface and never needs the child: it checks
// even an unused interface, and a call's arguments, slot mappings and selection against it. A read
// takes its keys from a relation parameter or from any earlier result, a call's selected port
// included, at any bounded index. Anything else valid in preview.1, an interface with a batch slot
// or more than one slot included, stops locally with Unimplemented at the first such declaration,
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
// runProgram takes a checked plan or a resolved graph, named arguments as [name, Value] pairs, a
// nonempty selection of output labels, one common clock and the ordered 3.24 columns of the sole
// root slot (an empty array for no binding). A plan with imports fails as with every child
// missing. The caller has matched the pin, established the roster and authorized execution and
// every flow, reuse included, at every declared site of every call instance; nothing here grants
// authority. Binding follows 09 §4: the root (selection, excess argument, columns with no slot),
// each parameter in declaration order (missing, repeated or mistyped), then the slot. Declared
// call instances are bounded before any is allocated. Demand marks back per instance from the
// selected outputs, or from a call's selected ports, through every relation operand; a demanded
// call demands every argument producer and all its selected ports. Before any callback the columns
// are snapshotted and the slot widths of all demanded reads of every instance and the logical uses
// of those on keys forwarded unchanged from a root argument are reserved. Each instance runs its
// marked instructions once in declaration order; a call evaluates its value arguments once, in
// order, and runs its child in place. All demanded reads form one 3.25 sequence with one
// comparison, question index and set of budgets across parent, siblings and descendants; a read on
// computed keys, a call's port included, reserves its uses when reached. A refusal names the
// original instruction with every call prefix, and nothing later is asked. The selected results
// return in declaration order.
//
// Misuse throws TypeError: a forged meter, plan, graph or run, a non-Uint8Array program or pin, a
// malformed table answer, clock, argument, selection or column array, holes, inherited entries and
// forged Values. Bad inspection positions throw RangeError. Local limits throw ExecutionLimit with
// no result. Host exceptions from getters and callbacks propagate unchanged.

import type { Value } from "./value.ts";
import {
  checkProgramWith, PROGRAM_LIMITS, resolveProgramWith, runProgramWith,
  type CheckProgramResult, type ProgramGraph, type ProgramPlan, type ResolveProgramResult, type RunProgramResult,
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

/** Runs a checked plan or a resolved graph once (see the module comment). Every host input is checked before any route. */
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

export function isProgramWork(x: unknown): x is ProgramWork {
  return ProgramWork.isProgramWork(x);
}
