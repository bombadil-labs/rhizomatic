// Probe report relations over compared demands: spec/alg2/04-coverage.md §4.

import type { Demands } from "./demands.ts";
import { freshBudget, type Limits } from "./internal/budget.ts";
import { assembleReportsIn, type ProbeReports } from "./internal/probe.ts";
import type { IndexName } from "./request.ts";
import type { Value } from "./value.ts";

export {
  inspectReports, isProbeReports, ProbeReports, reportAt, type ReportLinks, type ReportsFields,
  reportsValue,
} from "./internal/probe.ts";

export function assembleReports(
  index: IndexName,
  keys: Value,
  names: readonly string[],
  demands: Demands,
  limits?: Limits,
): ProbeReports {
  return assembleReportsIn(index, keys, names, demands, freshBudget(limits));
}
