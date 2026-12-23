// Shared entry access across supplied reads, discoveries, probes and corrections: spec/alg2/04-coverage.md and 08-discovery.md.

import type { DemandEntry } from "./demands.ts";
import { openSharedRun, type SharedRun } from "./shared.ts";
import type { Request } from "./request.ts";
import { namedPosition } from "./host.ts";

export { SharedRun } from "./shared.ts";

interface SharedEntryFields {
  readonly column: number;
  readonly name: string;
  readonly request: Request;
  readonly demand: DemandEntry;
}

const position = (x: unknown, length: number, what: string): number => namedPosition(x, length, what) + 0;

/** The number of distinct (column, q) entries. */
export function sharedEntries(run: SharedRun): number {
  return openSharedRun(run).entries.length;
}

/** One entry's column, name, question and checked results. A bad entry throws RangeError. */
export function sharedEntryFields(run: SharedRun, entry: number): SharedEntryFields {
  const s = openSharedRun(run);
  const e = s.entries[position(entry, s.entries.length, "an entry")]!;
  return { column: e.column, name: s.names[e.column]!, request: e.entry.request, demand: e.entry };
}
