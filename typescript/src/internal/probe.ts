// Probe report relations over compared demands: spec/alg2/04-coverage.md §4.

import type { Demands } from "./demands.ts";
import type { IndexName } from "./request.ts";
import type { Value } from "../value.ts";
import { Budget } from "./budget.ts";
import { coverageReport } from "./decisions.ts";
import { checkSlot } from "./slot.ts";
import { buildReports, textNames } from "./value/probe-report.ts";

interface State {
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: readonly string[];
  readonly demands: Demands;
  readonly value: Value;
  /** The demand position of each result position. */
  readonly links: Uint32Array;
  readonly components: number;
}

const sealed = Symbol("assembled reports");
let construct: (state: State) => ProbeReports;
export let openReports: (reports: unknown) => State;

/** One assembled report relation with its inputs and positional links. */
export class ProbeReports {
  readonly #state: State;
  private constructor(token: typeof sealed, state: State) {
    if (token !== sealed) throw new TypeError("only assembleReports produces ProbeReports");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new ProbeReports(sealed, state);
    openReports = (reports) => {
      if (typeof reports !== "object" || reports === null || !(#state in reports)) {
        throw new TypeError("expected ProbeReports from assembleReports");
      }
      return (reports as ProbeReports).#state;
    };
  }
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
  return construct(Object.freeze({
    index, keys, names: Object.freeze(textNames(slot)), demands, value: built.value, links: built.demands, components: c,
  }));
}

/** The checked report Set. */
export function reportsValue(reports: ProbeReports): Value {
  return openReports(reports).value;
}
