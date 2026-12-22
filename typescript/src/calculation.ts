// Conditional calculation of a Basis: spec/alg2/14-basis.md §3 steps 2–4.

import { calculateWith, CALCULATION_LIMITS, CalculationWork, type CalculateBasis } from "./internal/calculation.ts";
import type { BasisInputs } from "./inputs.ts";

export {
  BasisCalculation, CalculationWork, CALCULATION_LIMITS, calculationArgument, calculationArgumentItems, calculationContributors, calculationEntryUses, calculationField,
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
  type CalculateBasis, type CalculationInstructionFields, type CalculationLimits, type CalculationQuestionFields, type CalculationReadFields,
  type CalculationUseFields, type CalculationCauseFields, type CalculationCorrectionFields, type CalculationIncomingUseFields,
  type CalculationPairFields, type CalculationVertexFields,
  calculationDiscoveries, calculationDiscovery, calculationDiscoveryContributors, calculationDiscoveryMisses, calculationDiscoveryUse,
  calculationDiscoveryVisit, type CalculationDiscoveryFields, type CalculationDiscoveryUseFields,
  calculationPartsExposed, calculationPartsIncoming, calculationPartsPointers, calculationPartsTarget, calculationPartsUse, calculationPartsVisit,
  type CalculationPartsTargetFields, type CalculationPartsUseFields, type CalculationPartsVisitFields,
  calculationProbes, calculationProbe, calculationProbeReport, calculationProbeUse, type CalculationProbeFields, type CalculationProbeUseFields,
} from "./internal/calculation.ts";

export function calculateBasis(inputs: BasisInputs, meter: CalculationWork = new CalculationWork()): CalculateBasis {
  return calculateWith(inputs, meter, CALCULATION_LIMITS);
}
