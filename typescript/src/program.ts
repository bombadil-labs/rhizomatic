// Run a pinned program from its bytes: one checked program item (spec/alg2/09-programs.md,
// 11-program-bytes.md §§1–3 and 6) and one authorized run (09 §§4–5), under the local policies of
// docs/alg2/3-39-policy.md and docs/alg2/3-40-computed-reads.md.
//
// checkProgram takes one Uint8Array or Buffer, bounds its intrinsic extent and owns a snapshot.
// It frames the whole restricted item and checks the domain (invalid-encoding, no site), then the
// generation and profile (unsupported at the root), then the root: exactly eight items, five
// section arrays and at least one output. Each declaration follows in order, unused ones included:
// parameters, the slot, imports, instructions and outputs. A structural or typing fault gives
// invalid-program at its declaration. The supported part is no imports, zero or one indexed slot
// and values, where, project, match and strict reads in any order. A read takes its keys from a
// relation parameter or from the rows of any earlier instruction, at any bounded index; its exact
// key schema and response type are checked against the operand's checked type, used or not.
// Anything else valid in preview.1 stops locally with Unimplemented at the first such declaration,
// after any fault in an earlier one; a stop makes no validity claim. Expressions use the landed
// compiler of slices 3.3–3.9: literals and type items are read from the program octets under the
// landed codecs when the compiler reaches them, and a case binder must avoid the whole local
// namespace, later instructions included. The program pin hashes exactly the accepted octets.
//
// runProgram takes a checked plan, named arguments as [name, Value] pairs, a nonempty selection
// of output labels, one common clock and the ordered 3.24 columns of the sole slot (an empty array
// for no binding). The caller has matched the pin, established the roster and authorized execution
// and every flow, reuse included, at every declared site; nothing here grants authority. Binding
// follows 09 §4: the root (selection, excess argument, columns with no slot), each parameter in
// declaration order (missing, repeated or mistyped), then the slot. Demand marks back from the
// selected outputs through every relation operand. Before any callback the columns are
// snapshotted and the slot widths of all demanded reads and the logical uses of those on parameter
// keys are reserved. The marked instructions then run once each in declaration order on the actual
// checked results. All demanded reads form one 3.25 sequence of strict steps, each over the whole
// slot in order, with one comparison, question index and set of budgets; a read on computed keys
// reserves its uses when reached, before its first callback. Each passed step is assembled with
// the 3.23 strict assembler before any later instruction runs. A refusal names the original
// instruction and nothing later is asked. The selected results return in declaration order.
//
// Misuse throws TypeError: a forged meter, plan or run, a non-Uint8Array program, a malformed clock,
// argument, selection or column array, holes, inherited entries and forged Values. Bad inspection
// positions throw RangeError. Local limits throw ExecutionLimit with no result. Host exceptions
// from getters and callbacks propagate unchanged.

import type { Value } from "./value.ts";
import {
  checkProgramWith, PROGRAM_LIMITS, runProgramWith,
  type CheckProgramResult, type ProgramPlan, type RunProgramResult,
} from "./internal/program.ts";
import type { Column } from "./internal/acquire.ts";
import { ProgramWork } from "./internal/program-work.ts";

export { ProgramWork } from "./internal/program-work.ts";
export {
  PROGRAM_LIMITS, ProgramPlan, ProgramRun,
  programBytes, programPin, programInterface, programCounts, programInstruction, programOutput,
  runPlan, runArgument, runSelection, runResults, runResult, runInstruction, runOperand, runSequence, runStepInstruction,
  type ProgramInterface, type InstructionFields, type RunResult, type InstructionRunFields,
  type CheckProgramResult, type ExpressionSpan, type OperandLink, type Operation, type RunProgramResult, type Section, type Site,
} from "./internal/program.ts";

/** Checks one program item (see the module comment). */
export function checkProgram(bytes: Uint8Array, meter: ProgramWork = new ProgramWork()): CheckProgramResult {
  return checkProgramWith(bytes, meter, PROGRAM_LIMITS);
}

/** Runs a checked plan once (see the module comment). Every host input is checked before any route. */
export function runProgram(
  plan: ProgramPlan,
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
