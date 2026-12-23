// Basis production, calculation, Replay retention and offline verification: spec/alg2/14-basis.md and 15-replay.md.

import type { StrictAnswer } from "./internal/acquire.ts";
import { decodeBasisIn, projectBasisIn, sameBasisIn, type BasisItem, type DecodeBasis } from "./internal/basis.ts";
import { freshBudget, type Limits } from "./internal/budget.ts";
import { calculateIn, type CalculateBasis } from "./internal/calculation.ts";
import { runBasisIn, runReplayIn, verifyReplayIn, type RunBasisResult, type RunReplayResult, type VerifyResult } from "./internal/calls.ts";
import { checkInputsIn, type BasisInputs, type CheckInputs } from "./internal/inputs.ts";
import type { InvocationIdentity } from "./internal/invocation.ts";
import type { Resolve, Roster } from "./internal/listed.ts";
import type { Assignment, Clock, ContextColumn, Decision, ProgramGraph, Restriction } from "./internal/program.ts";
import type { Selection } from "./internal/publication.ts";
import { decodeReplayIn, sameReplayItemIn, type DecodeReplayItem, type ReplayItem, type ReplayKind } from "./internal/replay.ts";
import type { PortableResult } from "./internal/result.ts";
import type { RootColumn } from "./internal/root.ts";
import type { Value } from "./value.ts";

export {
  basisArgument, basisArguments, basisAt, basisBytes, basisComponent, basisComponents, basisDigest, basisField, basisFields, BasisItem,
  basisLength, basisPin, basisPublication, basisPublications, basisRequest, basisRequests, basisRestriction, basisRestrictions,
  basisSlots, isBasis,
  type BasisRefusal, type BasisResponse, type DecodeBasis, type Qualification,
} from "./internal/basis.ts";

export { BasisLinks, isBasisLinks, linkCount, linkEntry, linkPosition } from "./internal/produce.ts";
export type { RunBasisResult, RunReplayResult, VerifyResult } from "./internal/calls.ts";

export {
  BasisInputs, inputsArgument, inputsBasis, inputsChild, inputsComponent, inputsComponents, inputsEntry, inputsField,
  inputsGraph, inputsInstance, inputsInstances, inputsMember, inputsPublication, inputsSlot, isBasisInputs,
  type CheckInputs, type InputsComponentFields, type InputsInstanceFields,
} from "./internal/inputs.ts";

export {
  BasisCalculation, calculationArgument, calculationArgumentItems, calculationContributors, calculationEntryUses, calculationField,
  calculationInputs, calculationInstruction, calculationQuestion, calculationRange, calculationRead, calculationReads, calculationResult,
  calculationUse, calculationUses, isBasisCalculation,
  calculationCause, calculationCorrection, calculationCorrections, calculationDecision, calculationHits, calculationIncomingRow,
  calculationIncomingUse, calculationMember, calculationPair, calculationUseKind, calculationVertex,
  calculationEndpointContributor, calculationEndpointElement, calculationEndpointRead, calculationEndpointReads, calculationEndpointRow, calculationEndpointUse, calculationPairField,
  calculationExists, calculationExistsRow, type CalculationExistsFields,
  calculationCorrelate, calculationCorrelatePointer, calculationCorrelateRow, type CalculationCorrelateFields,
  calculationSite, calculationSiteItems, calculationTestItems, calculationSourceContributor, calculationSourceRead, calculationSourceReads, calculationSourceRow, calculationSourceUse,
  type CalculationEndpointReadFields, type CalculationEndpointUseFields, type EndpointField,
  type CalculationSourceReadFields, type CalculationSourceUseFields,
  type CalculateBasis, type CalculationInstructionFields, type CalculationQuestionFields, type CalculationReadFields,
  type CalculationUseFields, type CalculationCauseFields, type CalculationCorrectionFields, type CalculationIncomingUseFields,
  type CalculationPairFields, type CalculationVertexFields,
  calculationDiscoveries, calculationDiscovery, calculationDiscoveryContributors, calculationDiscoveryMisses, calculationDiscoveryUse,
  calculationDiscoveryVisit, type CalculationDiscoveryFields, type CalculationDiscoveryUseFields,
  calculationPartsExposed, calculationPartsIncoming, calculationPartsPointers, calculationPartsTarget, calculationPartsUse, calculationPartsVisit,
  type CalculationPartsTargetFields, type CalculationPartsUseFields, type CalculationPartsVisitFields,
  calculationProbes, calculationProbe, calculationProbeReport, calculationProbeUse, type CalculationProbeFields, type CalculationProbeUseFields,
} from "./internal/calculation.ts";

export {
  evaluationAuthentication, evaluationAuthentications, evaluationContext, evaluationInvocation, evaluationRequest, evaluationRequests,
  evaluationRevision, evaluationRevisions, isReplayItem, replayBasis, replayEvaluation, ReplayItem, replayItemBytes, replayItemDigest,
  replayItemKind, replayItemLength,
  type DecodeReplayItem, type ReplayKind, type ReplayRefusal,
} from "./internal/replay.ts";

export {
  isReplayRecord, replayRecordBasis, replayRecordEntry, replayRecordEvaluation, replayRecordLinks, replayRecordOccurrenceCount, replayRecordOccurrences,
  replayRecordProof, replayRecordReplay, replayRecordRoot, ReplayRecord, type ProofRole,
} from "./internal/retain.ts";

export type { Resolve, Roster } from "./internal/listed.ts";
export type { RestrictionCopy, ScopeCopy } from "./internal/invocation.ts";
export type { CheckedLink as Link } from "./internal/program.ts";

export function decodeBasis(bytes: Uint8Array, expected?: Uint8Array, limits?: Limits): DecodeBasis {
  return decodeBasisIn(bytes, expected, freshBudget(limits));
}

export function projectBasis(basis: BasisItem, level: "candidates" | "answer", limits?: Limits): PortableResult {
  return projectBasisIn(basis, level, freshBudget(limits));
}

/** Whether two items are byte-equal: lengths, then octets through the first difference. No digest shortcut. */
export function sameBasis(a: BasisItem, b: BasisItem): boolean {
  return sameBasisIn(a, b);
}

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
  limits?: Limits,
): RunBasisResult {
  return runBasisIn(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, freshBudget(limits));
}

export function checkBasisInputs(basis: BasisItem, graph: ProgramGraph, limits?: Limits): CheckInputs {
  return checkInputsIn(basis, graph, freshBudget(limits));
}

export function calculateBasis(inputs: BasisInputs, limits?: Limits): CalculateBasis {
  return calculateIn(inputs, freshBudget(limits));
}

export function decodeReplayItem(domain: ReplayKind, bytes: Uint8Array, expected?: Uint8Array, limits?: Limits): DecodeReplayItem {
  return decodeReplayIn(domain, bytes, expected, freshBudget(limits));
}

/** Whether two items of the same kind are byte-equal: lengths, then octets through the first difference. */
export function sameReplayItem(a: ReplayItem, b: ReplayItem): boolean {
  return sameReplayItemIn(a, b);
}

export function runReplay(
  selection: Selection,
  args: readonly (readonly [name: string, value: Value])[],
  answers: readonly string[],
  candidates: readonly string[],
  level: "replay",
  batch: boolean,
  clock: Clock,
  table: readonly (RootColumn & ContextColumn)[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  context: Value,
  limits?: Limits,
): RunReplayResult {
  return runReplayIn(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, context, freshBudget(limits));
}

export function verifyReplay(
  expected: Uint8Array,
  replay: ReplayItem,
  evaluation: ReplayItem,
  basis: BasisItem,
  invocation: InvocationIdentity,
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
  context: Value,
  roster: Roster,
  resolve: Resolve,
  answer: (position: number) => StrictAnswer,
  limits?: Limits,
): VerifyResult {
  return verifyReplayIn(expected, replay, evaluation, basis, invocation, selection, args, answers, candidates, level, batch, clock, table,
    assignments, restrictions, decide, context, roster, resolve, answer, freshBudget(limits));
}
