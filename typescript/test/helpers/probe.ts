// Test inspection helpers over live ProbeReports handles via openReports.

import type { Value } from "../../src/value.ts";
import type { Demands } from "../../src/internal/demands.ts";
import { openReports, type ProbeReports } from "../../src/internal/probe.ts";
import type { IndexName } from "../../src/internal/request.ts";

export interface ReportsFields {
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: string[];
  readonly demands: Demands;
  readonly value: Value;
  readonly rows: number;
}

export interface ReportLinks {
  readonly key: number;
  readonly component: number;
  readonly demand: number;
}

export function inspectReports(reports: ProbeReports): ReportsFields {
  const s = openReports(reports);
  return {
    index: s.index,
    keys: s.keys,
    names: s.names.slice(),
    demands: s.demands,
    value: s.value,
    rows: s.links.length,
  };
}

export function reportAt(reports: ProbeReports, position: number): ReportLinks {
  const s = openReports(reports);
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= s.links.length) {
    throw new RangeError("a report position must be an integer within the result");
  }
  const demand = s.links[position]!;
  return Object.freeze({ key: Math.floor(demand / s.components), component: demand % s.components, demand });
}
