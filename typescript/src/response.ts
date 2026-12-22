// Individual strict-read response check: spec/alg2/04-coverage.md §§1–4 and 06-receipts.md §§1, 3–4.

export {
  ResponseWork, MAX_RESPONSE_CANDIDATES, MAX_RESPONSE_CANDIDATE_OCTETS, MAX_RESPONSE_OCTETS,
} from "./internal/response.ts";

export {
  IndividualResponse, checkResponse, inspectResponse, isIndividualResponse, rowEvidence,
  type ResponseFields, type ResponseResult, type RowEvidence,
} from "./internal/decisions.ts";
