// Checking, resolving and running pinned programs: spec/alg2/09-programs.md and 11-program-bytes.md §§1–3, 6.

import type { Value } from "./value.ts";
import { freshBudget, type Limits } from "./internal/budget.ts";
import {
  checkProgramBytes, resolveProgramGraph, runContextIn, runObservedIn, runProgramIn, runSlotsIn,
  type Assignment, type Clock, type Decision, type Restriction, type CheckProgramResult, type ObservedResult, type ProgramGraph, type ProgramPlan,
  type ResolveProgramResult, type RunProgramResult,
} from "./internal/program.ts";
import type { Column } from "./internal/acquire.ts";

export {
  ProgramGraph, ProgramPlan, ProgramRun,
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

export function checkProgram(bytes: Uint8Array, limits?: Limits): CheckProgramResult {
  return checkProgramBytes(bytes, freshBudget(limits));
}

export function resolveProgram(
  rootPin: Uint8Array,
  lookup: (pin: Uint8Array) => readonly Uint8Array[],
  limits?: Limits,
): ResolveProgramResult {
  return resolveProgramGraph(rootPin, lookup, freshBudget(limits));
}

export function runProgram(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  at: bigint | null,
  columns: readonly Column[],
  limits?: Limits,
): RunProgramResult {
  return runProgramIn(plan, args, selection, at, columns, freshBudget(limits));
}

export function runProgramSlots(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  at: bigint | null,
  table: readonly Column[],
  assignments: readonly Assignment[],
  limits?: Limits,
): RunProgramResult {
  return runSlotsIn(plan, args, selection, at, table, assignments, freshBudget(limits));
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
  limits?: Limits,
): RunProgramResult {
  return runContextIn(plan, args, selection, clock, table, assignments, restrictions, decide, freshBudget(limits));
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
  limits?: Limits,
): ObservedResult {
  return runObservedIn(plan, args, selection, candidates, level, clock, table, assignments, restrictions, decide, freshBudget(limits));
}

export interface ContextColumn extends Column {
  readonly generation: number;
  readonly profile: string;
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
}
