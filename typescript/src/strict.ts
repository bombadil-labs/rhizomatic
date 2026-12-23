// Strict reads over compared demands: spec/alg2/04-coverage.md §4.

import type { Demands } from "./demands.ts";
import { freshBudget, type Limits } from "./internal/budget.ts";
import {
  assembleStrictIn, type StrictResult,
} from "./internal/strict.ts";
import type { IndexName } from "./request.ts";
import type { Value } from "./value.ts";

export type { Contribution } from "./internal/links.ts";
export {
  contributorsAt, inspectStrict, isStrictRead, strictDemand, type StrictDemandLink,
  type StrictFields, strictMisses, strictRange, type StrictRange, StrictRead, type StrictResult,
  strictValue,
} from "./internal/strict.ts";

export function assembleStrict(
  index: IndexName,
  keys: Value,
  names: readonly string[],
  demands: Demands,
  limits?: Limits,
): StrictResult {
  return assembleStrictIn(index, keys, names, demands, freshBudget(limits));
}
