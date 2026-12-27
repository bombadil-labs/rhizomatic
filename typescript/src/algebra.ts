// Deltas, typed values and observed programs (spec/alg2/01–03, 07–11).
import { freshBudget, type Limits } from "./internal/budget.ts";
import type { Value } from "./value.ts";
import {
  checkProgramBytes, resolveProgramGraph, runObservedIn,
  type Assignment, type CheckProgramResult, type Clock, type ContextColumn, type Decision, type ObservedResult,
  type ProgramGraph, type ProgramPlan, type ResolveProgramResult, type Restriction,
} from "./internal/program.ts";

export {
  decodeAssertion, encodeAssertion, GENERATION, PROFILE, localSigner, signAssertion, verifyProof,
  type AssertionBody, type KeySigner, type Pointer, type Target,
} from "./assertion.ts";
export { E, Op, Red, Rule, T, encodeProgram, importFrom, rel, type Expr, type ProgramSpec } from "./author.ts";
export { inspectValue, makeValue, setElement, setSize, Value, type ValueInput, type ValueType } from "./value.ts";
export { DEFAULT_LIMITS, ExecutionLimit, type Limits } from "./limits.ts";
export {
  programInterface, programPin, runResult, runResults,
  type Assignment, type CheckProgramResult, type Clock, type ContextColumn, type Decision, type ObservedResult,
  type ProgramGraph, type ProgramPlan, type ProgramRun, type ResolveProgramResult, type Restriction, type RunResult,
} from "./internal/program.ts";
export { refusalWhy } from "./internal/why.ts";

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
