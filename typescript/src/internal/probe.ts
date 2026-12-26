// Probe report relations over compared demands: spec/alg2/04-coverage.md §4.

import type { Demands } from "./demands.ts";
import type { IndexName } from "./request.ts";
import type { Value } from "../value.ts";
import { Budget } from "./budget.ts";
import { coverageReport } from "./decisions.ts";
import { checkSlot } from "./slot.ts";
import { buildReports } from "./value/probe-report.ts";

/** One assembled report relation with its inputs and positional links. */
export interface ProbeReports {
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: readonly string[];
  readonly demands: Demands;
  readonly value: Value;
  /** The demand position of each result position. */
  readonly links: Uint32Array;
  readonly components: number;
}

const CODES = { complete: 0, unavailable: 4 } as const;

export function assembleReportsIn(
  index: IndexName,
  keys: Value,
  names: readonly string[],
  demands: Demands,
  budget: Budget,
): ProbeReports {
  const { names: slot, keys: k, components: c, entries } =
    checkSlot("probe", index, keys, names, demands, budget);
  const codes = new Uint8Array(k * c);
  for (let d = 0; d < k * c; d += 1) {
    const report = coverageReport(entries[d]!.coverage);
    codes[d] = CODES[report.disposition] + report.qualification;
  }

  const built = buildReports(keys, slot, codes, budget);
  return {
    index, keys, names: [...slot.names], demands, value: built.value, links: built.demands, components: c,
  };
}
