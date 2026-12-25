// Programs, publications, invocations, entered calls and observed execution: spec/alg2/09-programs.md, 11-program-bytes.md and 13-invocations.md.

import { freshBudget, type Limits } from "./internal/budget.ts";
import { compareCallIn, runCallsIn, type CallTrace, type RunCallsResult } from "./internal/calls.ts";
import { decodeInvocationIn, type DecodeInvocation, type IdentityKind, type InvocationIdentity } from "./internal/invocation.ts";
import {
  checkProgramBytes, resolveProgramGraph, runObservedIn,
  type Assignment, type CheckProgramResult, type Clock, type ContextColumn, type Decision, type ObservedResult,
  type ProgramGraph, type ProgramPlan, type ResolveProgramResult, type Restriction,
} from "./internal/program.ts";
import { admitPublicationIn, selectPublicationsIn, type AdmitResult, type SelectResult, type Selection } from "./internal/publication.ts";
import { bindRootIn, compareRootIn, type BindRootResult, type RootBinding, type RootColumn } from "./internal/root.ts";
import type { Value } from "./value.ts";

export {
  graphImport, graphProgram, graphPrograms, ProgramGraph, ProgramPlan, ProgramRun,
  programBytes, programCounts, programImport, programImportCount, programInstruction, programInterface, programOutput, programPin,
  runArgument, runCandidate, runGraph, runObserved, runPlan, runResult, runResults, runSelection,
  type Assignment, type CallFieldsView, type CheckProgramResult, type Clock, type ContextColumn, type CorrectFieldsView,
  type Decision, type DiscoverMode, type ExpressionSpan, type ImportFields, type InstructionFields, type ObservedResult,
  type OperandLink, type Operation, type ProgramInterface, type ResolveProgramResult, type Restriction, type Retained,
  type RunResult, type Section, type Site, type Union,
} from "./internal/program.ts";

export {
  isPublication, isSelection, Publication, publicationAuthor, publicationBytes, publicationContents, publicationLength,
  publicationPin, publicationPointer, publicationRef, Selection, selectionArrivals, selectionBody,
  selectionGraph, selectionLink, selectionLinks, selectionPath, selectionPublication,
  type AdmissionRefusal, type AdmitResult, type SelectionRefusal, type SelectResult,
} from "./internal/publication.ts";

export {
  callInstruction, callParent, identityArgument, identityArguments, identityBytes, identityDigest, identityKind, identityLength,
  invocationAt, invocationBatch, invocationCandidates, invocationComponent, invocationComponents, InvocationIdentity, invocationLevel,
  invocationOutputs, invocationPin, invocationPublication, invocationPublications, invocationRestriction, invocationRestrictions,
  invocationSlots, isInvocationIdentity,
  type Cutoff, type DecodeInvocation, type IdentityKind, type InvocationLevel, type InvocationRefusal, type RestrictionCopy, type ScopeCopy,
} from "./internal/invocation.ts";

export {
  isRootBinding, RootBinding, rootBindingBytes, rootBindingDigest, rootBindingLength, rootBindingSelection,
  type BindRootResult, type RootColumn, type RootLevel,
} from "./internal/root.ts";

export {
  CallTrace, instanceEntry, isCallTrace, traceBytes, traceDigest, traceEntries, traceEntry, traceInstance, traceLength, traceRoot,
  type RunCallsResult,
} from "./internal/calls.ts";

export { formatType, refusalWhy, safeText } from "./internal/why.ts";

/** One selected publication: [importPath, expectedRef, expectedPin, assertionBytes]. */
export type PublicationChoice = readonly [importPath: readonly bigint[], expectedRef: Uint8Array, expectedPin: Uint8Array, assertion: Uint8Array];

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

export function admitPublication(bytes: Uint8Array, expectedRef: Uint8Array, expectedPin: Uint8Array, limits?: Limits): AdmitResult {
  return admitPublicationIn(bytes, expectedRef, expectedPin, freshBudget(limits));
}

export function selectPublications(
  rootPin: Uint8Array,
  lookup: (pin: Uint8Array) => readonly Uint8Array[],
  choices: readonly PublicationChoice[],
  limits?: Limits,
): SelectResult {
  return selectPublicationsIn(rootPin, lookup, choices, freshBudget(limits));
}

export function decodeInvocation(domain: IdentityKind, bytes: Uint8Array, expected?: Uint8Array, limits?: Limits): DecodeInvocation {
  return decodeInvocationIn(domain, bytes, expected, freshBudget(limits));
}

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
  limits?: Limits,
): BindRootResult {
  return bindRootIn(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, freshBudget(limits));
}

export function compareRoot(binding: RootBinding, identity: InvocationIdentity): boolean {
  return compareRootIn(binding, identity);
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

export function runCalls(
  selection: Selection,
  args: readonly (readonly [name: string, value: Value])[],
  answers: readonly string[],
  candidates: readonly string[],
  level: "answer" | "candidates" | "basis" | "replay",
  batch: boolean,
  clock: Clock,
  table: readonly (RootColumn & ContextColumn)[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  limits?: Limits,
): RunCallsResult {
  return runCallsIn(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, freshBudget(limits));
}

export function compareCall(trace: CallTrace, i: number, identity: InvocationIdentity): boolean {
  return compareCallIn(trace, i, identity);
}
