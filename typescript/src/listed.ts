// Signed coverage for entries listed in a prior report: spec/alg2/15-replay.md §4 and 06-receipts.md §§1–4.

import { freshBudget, type Limits } from "./internal/budget.ts";
import { checkListedIn, type ListedResult, type Resolve, type Roster } from "./internal/listed.ts";
import type { ReplayQuestion } from "./question.ts";

export {
  authenticationBody, authenticationOccurrence, authenticationOccurrences, bodyAuthentication, bodyOccurrence, isListedCoverage,
  ListedCoverage, listedAuthentications, listedBodies, listedBody, listedEntries, listedEntry, listedIssuer, listedOccurrence, listedQuestion,
  type ListedResult, type Resolve, type Roster,
} from "./internal/listed.ts";

export function checkListedCoverage(description: ReplayQuestion, roster: Roster, resolve: Resolve, limits?: Limits): ListedResult {
  return checkListedIn(description, roster, resolve, freshBudget(limits));
}
