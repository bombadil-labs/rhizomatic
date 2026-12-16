// Coverage for one pinned question: spec/alg2/06-receipts.md §§2–4 with 04 §§3–4, under the local
// policy of docs/alg2/3-18-coverage.md.
//
// decideCoverage takes an expected checked Request q, the caller's finite roster of accepted
// issuers with their independently chosen observation pins, and a synchronous lookup by Ref over a
// fixed authorized snapshot. It asks only for the pinned observations and the members it reaches
// through them, and decides the probe: complete, unavailable, incomplete or identity-conflict.
// Program and source binding checks are premises here. Nothing is read from the delivery to choose
// an issuer, an observer or a pin. A probe never fetches or inspects result rows.
//
// A semantic refusal is a returned reason with no partial evidence. Forged handles, malformed host
// inputs and duplicate issuers throw TypeError. A local limit throws ExecutionLimit with no result.
// Provider exceptions and unsupported routes propagate unchanged as host failures.

export {
  CoverageWork, MAX_ROSTER, MAX_FOLLOWED, MAX_CANDIDATES, MAX_CANDIDATE_OCTETS,
  type Pin, type RosterEntry, type Candidates, type Lookup, type Disposition,
} from "./internal/coverage.ts";

export {
  Coverage, decideCoverage, inspectCoverage, isCoverage,
  type CoverageFields, type CoverageResult, type BodyEvidence, type IssuerEvidence,
} from "./internal/decisions.ts";
