// Checking, resolving and running pinned programs: spec/alg2/09-programs.md and 11-program-bytes.md §§1–3, 6.

import type { Value } from "./value.ts";
import {
  checkProgramWith, PROGRAM_LIMITS, resolveProgramWith, runContextWith, runObservedWith, runProgramWith, runSlotsWith,
  type Assignment, type Clock, type Decision, type Restriction, type CheckProgramResult, type ObservedResult, type ProgramGraph, type ProgramPlan,
  type ResolveProgramResult, type RunProgramResult,
} from "./internal/program.ts";
import type { Column } from "./internal/acquire.ts";
import { ProgramWork } from "./internal/program-work.ts";

export { ProgramWork } from "./internal/program-work.ts";
export {
  PROGRAM_LIMITS, ProgramGraph, ProgramPlan, ProgramRun,
  programBytes, programPin, programInterface, programCounts, programImport, programImportCount, programInstruction, programOutput,
  graphPrograms, graphProgram, graphImport,
  runPlan, runGraph, runArgument, runSelection, runResults, runResult, runInstruction, runOperand, runSequence, runStepInstruction,
  runStepInstance, runInstances, runInstance, runInstanceAt, runChild, runCall, runArgumentItems, runInstanceInstruction, runInstanceOperand, runExistsOperand, runCorrelateOperand,
  runSlots, runSlot, runStepSlot, runStepColumn, runColumns, runEntries, runEntry,
  runDecisions, runDecision, runDeclaredInstances, runDeclared, runDeclaredChild, runDeclaredAt, runInstanceDeclared, runBinding,
  runComponent, runDerivation, runStepPosition, runRestrictions, runRestriction,
  runShared, runStepKind, runStepSlots, runDemandSlot, runCorrection, runDiscovery, runProbe, runObserved, runCandidate,
  type ObservedResult,
  type DemandSlotFields, type CorrectionRunFields, type CorrectFieldsView, type DiscoveryRunFields,
  type SlotFields, type Union, type Assignment, type Clock, type Retained, type Restriction, type Decision,
  type DeclaredFields, type BindingFields, type ComponentFields,
  type ProgramInterface, type ImportFields, type InstructionFields, type CallFieldsView, type RunResult, type InstructionRunFields,
  type CallRunFields, type InstanceFields,
  type CheckProgramResult, type ExpressionSpan, type OperandLink, type Operation, type ResolveProgramResult, type RunProgramResult,
  type Section, type Site,
} from "./internal/program.ts";

export function checkProgram(bytes: Uint8Array, meter: ProgramWork = new ProgramWork()): CheckProgramResult {
  return checkProgramWith(bytes, meter, PROGRAM_LIMITS);
}

export function resolveProgram(
  rootPin: Uint8Array,
  lookup: (pin: Uint8Array) => readonly Uint8Array[],
  meter: ProgramWork = new ProgramWork(),
): ResolveProgramResult {
  return resolveProgramWith(rootPin, lookup, meter, PROGRAM_LIMITS);
}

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

export function runProgramContext(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  clock: Clock,
  table: readonly ContextColumn[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  meter: ProgramWork = new ProgramWork(),
): RunProgramResult {
  return runContextWith(plan, args, selection, clock, table, assignments, restrictions, decide, meter, PROGRAM_LIMITS);
}

export function runProgramObserved(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  level: "answer" | "candidates",
  clock: Clock,
  table: readonly ContextColumn[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  candidates: readonly string[] = [],
  meter: ProgramWork = new ProgramWork(),
): ObservedResult {
  return runObservedWith(plan, args, selection, candidates, level, clock, table, assignments, restrictions, decide, meter, PROGRAM_LIMITS);
}

export interface ContextColumn extends Column {
  readonly generation: number;
  readonly profile: string;
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
}

export function isProgramWork(x: unknown): x is ProgramWork {
  return ProgramWork.isProgramWork(x);
}
