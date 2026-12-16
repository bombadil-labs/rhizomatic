// Individual response evidence: the individual strict-read check of spec/alg2/04-coverage.md §4
// with §§1–3, 05 and 06 §§1, 3–4, under the local policy of docs/alg2/3-19-response.md.
//
// checkResponse takes an expected checked q, a successful Coverage for it, one standalone typed
// response as octets (or an explicit null when none was delivered) and the candidate assertion
// bytes supplied for this demand in this component. It decides whether that one response is
// **individually valid**: identity conflicts first, then coverage agreement, the exact typed
// response and its digest, then every row against its own supporting body. Binding, transport,
// page assembly, probe rows, consistency within and across responses and discovery are not here.
// The caller fixes the authorized component snapshot and any batch permission required for all.
// An individually valid response is not a successful read: a later consistency check over the
// instruction can still refuse it.
//
// A semantic refusal is a returned reason with no partial evidence. Forged handles and malformed
// host inputs throw TypeError. A local limit throws ExecutionLimit. Host errors propagate.

export {
  ResponseWork, MAX_RESPONSE_CANDIDATES, MAX_RESPONSE_CANDIDATE_OCTETS, MAX_RESPONSE_OCTETS,
} from "./internal/response.ts";

export {
  IndividualResponse, checkResponse, inspectResponse, isIndividualResponse, rowEvidence,
  type ResponseFields, type ResponseResult, type RowEvidence,
} from "./internal/decisions.ts";
