// Signed coverage for entries listed in a prior report: spec/alg2/15-replay.md §4 and 06-receipts.md §§1–4.

import { checkListedFor, ListedWork, type ListedResult, type Resolve, type Roster } from "./internal/listed.ts";
import type { ReplayQuestion } from "./question.ts";

export {
  authenticationBody, authenticationOccurrence, authenticationOccurrences, bodyAuthentication, bodyOccurrence, isListedCoverage, LISTED_LIMITS,
  ListedCoverage, listedAuthentications, listedBodies, listedBody, listedEntries, listedEntry, listedIssuer, listedOccurrence, listedQuestion,
  ListedWork, type ListedLimits, type ListedResult, type Resolve, type Roster,
} from "./internal/listed.ts";

export function checkListedCoverage(description: ReplayQuestion, roster: Roster, resolve: Resolve, meter: ListedWork = new ListedWork()): ListedResult {
  return checkListedFor(description, roster, resolve, meter);
}
