// Shared input state across positions of one demand comparison.
import { isRequest, requestOctets, type Request } from "../request.ts";
import { snapshotRoster, type Entry, type Lookup, type RosterEntry } from "./coverage.ts";
import { snapshotResponse, type Supplied } from "./response.ts";
import { Totals } from "./totals.ts";
import { arrayLength } from "./host.ts";

export { LIMITS, type Limits } from "./totals.ts";

/** A probe demand: the caller's expected checked q, its independently chosen roster and lookup. */
export interface ProbeDemand {
  readonly mode: "probe";
  readonly request: Request;
  readonly roster: readonly RosterEntry[];
  readonly lookup: Lookup;
}

/** A strict demand also supplies its own standalone response or an explicit null, and its candidates. */
export interface StrictDemand {
  readonly mode: "strict";
  readonly request: Request;
  readonly roster: readonly RosterEntry[];
  readonly lookup: Lookup;
  readonly response: Uint8Array | null;
  readonly candidates: readonly Uint8Array[];
}

export type Demand = ProbeDemand | StrictDemand;

export interface Snap {
  readonly mode: "probe" | "strict";
  readonly request: Request;
  readonly entries: readonly Entry[];
  readonly lookup: Lookup;
  readonly supplied: Supplied | null;
}

export function snapshot(demands: unknown, totals: Totals): Snap[] {
  if (!Array.isArray(demands)) throw new TypeError("the demands must be an array");
  const count = arrayLength(demands);
  totals.demands(count);
  const snaps: Snap[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw: unknown = demands[i];
    if (typeof raw !== "object" || raw === null) throw new TypeError("each demand must be an object");
    const fields = raw as Record<string, unknown>;
    const mode: unknown = fields.mode;
    if (mode !== "probe" && mode !== "strict") throw new TypeError("a demand mode is probe or strict");
    const request: unknown = fields.request;
    if (!isRequest(request)) throw new TypeError("the request must be a checked Request");
    totals.octets(requestOctets(request)); // by length, never copied
    const entries = snapshotRoster(fields.roster, totals);
    const lookup: unknown = fields.lookup;
    if (typeof lookup !== "function") throw new TypeError("the lookup must be a function");
    // A probe's response and candidate fields are never read.
    const supplied = mode === "strict" ? snapshotResponse(fields.response, () => fields.candidates, totals) : null;
    snaps.push({ mode, request, entries, lookup: lookup as Lookup, supplied });
  }
  return snaps;
}
