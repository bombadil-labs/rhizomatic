// Individual strict-read response check: spec/alg2/04-coverage.md §§1–4 and 06-receipts.md §§1, 3–4.

export {
  IndividualResponse, checkResponse, inspectResponse, isIndividualResponse, rowEvidence,
  type ResponseFields, type ResponseResult, type RowEvidence,
} from "./internal/decisions.ts";
