// Probe report relations over compared demands: spec/alg2/04-coverage.md §4.

import type { Demands } from "./demands.ts";
import type { IndexName } from "./request.ts";
import type { Value } from "../value.ts";
import { Budget, freshBudget, type Limits } from "./budget.ts";
import { coverageReport } from "./decisions.ts";
import { checkSlot } from "./slot.ts";
import { buildReports, textNames, type TextNames } from "./value/probe-report.ts";

interface State {
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: TextNames;
  readonly demands: Demands;
  readonly value: Value;
  /** The demand position of each result position. */
  readonly links: Uint32Array;
  readonly components: number;
}

/** Fresh copies of the retained inputs and the result. Handles are immutable. */
export interface ReportsFields {
  readonly index: IndexName;
  /** The original key relation K. */
  readonly keys: Value;
  /** The component names in slot order. */
  readonly names: string[];
  readonly demands: Demands;
  /** The checked report Set, usable by relational operations as it is. */
  readonly value: Value;
  /** The number of reports. */
  readonly rows: number;
}

/** The positions behind one report: its input key, its component in slot order and its demand. */
export interface ReportLinks {
  readonly key: number;
  readonly component: number;
  readonly demand: number;
}

const sealed = Symbol("assembled reports");
let construct: (state: State) => ProbeReports;
let open: (reports: unknown) => State;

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
    open = (reports) => {
      if (typeof reports !== "object" || reports === null || !(#state in reports)) {
        throw new TypeError("expected ProbeReports from assembleReports");
      }
      return (reports as ProbeReports).#state;
    };
  }
}

export function isProbeReports(x: unknown): x is ProbeReports {
  try {
    open(x);
    return true;
  } catch {
    return false;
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
    index, keys, names: slot, demands, value: built.value, links: built.demands, components: c,
  }));
}

/** The checked report Set. */
export function reportsValue(reports: ProbeReports): Value {
  return open(reports).value;
}

/** Fresh copies of the retained inputs and the result. No returned array changes the run. */
export function inspectReports(reports: ProbeReports): ReportsFields {
  const s = open(reports);
  return {
    index: s.index,
    keys: s.keys,
    names: textNames(s.names),
    demands: s.demands,
    value: s.value,
    rows: s.links.length,
  };
}

export function reportAt(reports: ProbeReports, position: number): ReportLinks {
  const s = open(reports);
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= s.links.length) {
    throw new RangeError("a report position must be an integer within the result");
  }
  const demand = s.links[position]!;
  return Object.freeze({ key: Math.floor(demand / s.components), component: demand % s.components, demand });
}

export function assembleReports(
  index: IndexName,
  keys: Value,
  names: readonly string[],
  demands: Demands,
  limits?: Limits,
): ProbeReports {
  return assembleReportsIn(index, keys, names, demands, freshBudget(limits));
}
