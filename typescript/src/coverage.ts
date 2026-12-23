// Requests, portable coverage evidence and coverage checks: spec/alg2/04-coverage.md and 06-receipts.md.

export {
  decodeRequest,
  encodeRequest,
  inspectRequest,
  isIndexName,
  isRequest,
  makeRequest,
  Request,
  REQUEST_DOMAIN,
  responseType,
  sameRequest,
  sameScope,
  type Cutoff,
  type DecodeRequestResult,
  type IndexName,
  type MakeRequestResult,
  type RequestFields,
  type RequestInput,
} from "./internal/request.ts";

export {
  decodeEvidence,
  EVIDENCE_MEDIA,
  makeObservation,
  makeReceipt,
  OBSERVATION_ROLE,
  RECEIPT_ROLE,
  type DecodeEvidenceResult,
  type MakeEvidenceResult,
  type Observation,
  type ObservationInput,
  type Qualification,
  type Receipt,
  type ReceiptInput,
} from "./internal/evidence.ts";

export {
  type Candidates,
  type Disposition,
  type Lookup,
  type Pin,
  type RosterEntry,
} from "./internal/coverage.ts";

export {
  checkResponse,
  Coverage,
  decideCoverage,
  IndividualResponse,
  inspectCoverage,
  inspectResponse,
  isCoverage,
  isIndividualResponse,
  rowEvidence,
  type BodyEvidence,
  type CoverageFields,
  type CoverageResult,
  type IssuerEvidence,
  type ResponseFields,
  type ResponseResult,
  type RowEvidence,
} from "./internal/decisions.ts";

export { type StrictAnswer } from "./internal/acquire.ts";
