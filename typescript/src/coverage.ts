// Coverage check for one pinned question: spec/alg2/06-receipts.md §§2–4 and 04-coverage.md §§3–4.

export {
  CoverageWork, MAX_ROSTER, MAX_FOLLOWED, MAX_CANDIDATES, MAX_CANDIDATE_OCTETS,
  type Pin, type RosterEntry, type Candidates, type Lookup, type Disposition,
} from "./internal/coverage.ts";

export {
  Coverage, decideCoverage, inspectCoverage, isCoverage,
  type CoverageFields, type CoverageResult, type BodyEvidence, type IssuerEvidence,
} from "./internal/decisions.ts";
