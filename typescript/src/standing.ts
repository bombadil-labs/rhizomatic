// Standing step over a decided correction graph: spec/alg2/08-discovery.md §§3, 5 and 6.

import { freshBudget, type Limits } from "./internal/budget.ts";
import { standingIn, type StandingResult } from "./internal/standing-handle.ts";
import type { GroupLookup } from "./internal/standing.ts";
import type { Value } from "./value.ts";

export type { DecidedPair, GroupLookup } from "./internal/standing.ts";
export {
  type Disposition, inspectStanding, isStanding, Standing, standingDecision,
  type StandingDecisionFields, type StandingFields, type StandingResult, standingTarget,
  type StandingTargetFields,
} from "./internal/standing-handle.ts";

export function standing(candidates: Value, lookup: GroupLookup, limits?: Limits): StandingResult {
  return standingIn(candidates, lookup, freshBudget(limits));
}
