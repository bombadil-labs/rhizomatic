// The conditional calculation of a Basis (spec/alg2/14-basis.md §3 steps 2–4) under the local
// policies of docs/alg2/4-12-calculation.md and, for a demanded correction whose rule needs the
// pair, value parameters, matching incoming Pointers, endpoint fields and source pointers,
// docs/alg2/4-13-incoming.md, docs/alg2/4-14-endpoints.md and docs/alg2/4-15-source-pointers.md.
// ../calculation.ts holds the public exports and documents the entry, and ./calculation/ the code. The
// sealed description, its constructor and the calculation key never leave src/internal/.
//
// The calculation reads a sealed 4.11 BasisInputs, its BasisItem through the 4.9 accessors and the
// checked bodies of its graph in place. It resolves, marks, binds and decodes nothing again,
// reaches no route, checks no signature or evidence and hashes nothing.

export { requireCalculationKey } from "./keys.ts";
export {
  CALCULATION_LIMITS, type CalculationLimits, CalculationWork, loweredCalculation,
} from "./calculation/work.ts";
export { BasisCalculation } from "./calculation/state.ts";
export { type CalculateBasis, calculateWith } from "./calculation/run.ts";
export {
  calculationArgument, calculationArgumentItems, calculationContributors, calculationEntryUses,
  calculationField, calculationInputs, calculationInstruction, type CalculationInstructionFields,
  calculationProbe, type CalculationProbeFields, calculationProbeReport, calculationProbes,
  calculationProbeUse, type CalculationProbeUseFields, calculationQuestion,
  type CalculationQuestionFields, calculationRange, calculationRead, type CalculationReadFields,
  calculationReads, calculationResult, calculationUse, type CalculationUseFields,
  calculationUseKind, calculationUses, isBasisCalculation,
} from "./calculation/fields.ts";
export {
  calculationCause, type CalculationCauseFields, calculationCorrection,
  type CalculationCorrectionFields, calculationCorrections, calculationCorrelate,
  type CalculationCorrelateFields, calculationCorrelatePointer, calculationCorrelateRow,
  calculationDecision, calculationEndpointContributor, calculationEndpointElement,
  calculationEndpointRead, type CalculationEndpointReadFields, calculationEndpointReads,
  calculationEndpointRow, calculationEndpointUse, type CalculationEndpointUseFields,
  calculationExists, type CalculationExistsFields, calculationExistsRow, calculationHits,
  calculationIncomingRow, calculationIncomingUse, type CalculationIncomingUseFields,
  calculationMember, calculationPair, calculationPairField, type CalculationPairFields,
  calculationSite, calculationSiteItems, calculationSourceContributor, calculationSourceRead,
  type CalculationSourceReadFields, calculationSourceReads, calculationSourceRow,
  calculationSourceUse, type CalculationSourceUseFields, calculationTestItems, calculationVertex,
  type CalculationVertexFields, type EndpointField,
} from "./calculation/correction-fields.ts";
export {
  calculationDiscoveries, calculationDiscovery, calculationDiscoveryContributors,
  type CalculationDiscoveryFields, calculationDiscoveryMisses, calculationDiscoveryUse,
  type CalculationDiscoveryUseFields, calculationDiscoveryVisit, calculationPartsExposed,
  calculationPartsIncoming, calculationPartsPointers, calculationPartsTarget,
  type CalculationPartsTargetFields, calculationPartsUse, type CalculationPartsUseFields,
  calculationPartsVisit, type CalculationPartsVisitFields,
} from "./calculation/discovery-fields.ts";
