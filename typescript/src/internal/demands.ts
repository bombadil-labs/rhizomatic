// Shared input state across positions of one demand comparison.
import { isRequest, requestOctets, type Request } from "../request.ts";
import { Budget } from "./budget.ts";
import { snapshotRoster, type Entry, type Lookup, type RosterEntry } from "./coverage.ts";
import { snapshotResponse, type Supplied } from "./response.ts";
import type { Coverage } from "./decisions/coverage.ts";
import type { IndividualResponse } from "./decisions/response.ts";

/** The individual results at one position. Handles are immutable and need no recheck. */
export type DemandEntry =
  | { readonly mode: "probe"; readonly request: Request; readonly coverage: Coverage }
  | { readonly mode: "strict"; readonly request: Request; readonly coverage: Coverage; readonly response: IndividualResponse };

export type DemandsResult =
  | { readonly ok: true; readonly demands: Demands }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

const sealed = Symbol("compared demands");
export let constructDemands: (entries: readonly DemandEntry[]) => Demands;
export let openDemands: (demands: unknown) => readonly DemandEntry[];

/** The individual results of a passed comparison, by position. */
export class Demands {
  readonly #entries: readonly DemandEntry[];
  private constructor(token: typeof sealed, entries: readonly DemandEntry[]) {
    if (token !== sealed) throw new TypeError("only compareDemands produces Demands");
    this.#entries = entries;
    Object.freeze(this);
  }
  static {
    constructDemands = (entries) => new Demands(sealed, entries);
    openDemands = (demands) => {
      if (typeof demands !== "object" || demands === null || !(#entries in demands)) {
        throw new TypeError("expected Demands from compareDemands");
      }
      return (demands as Demands).#entries;
    };
  }
}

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

export function snapshot(demands: unknown, budget: Budget): Snap[] {
  if (!Array.isArray(demands)) throw new TypeError("the demands must be an array");
  const count = demands.length;
  budget.spendKeyColumns(count);
  const snaps: Snap[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw: unknown = demands[i];
    if (typeof raw !== "object" || raw === null) throw new TypeError("each demand must be an object");
    const fields = raw as Record<string, unknown>;
    const mode: unknown = fields.mode;
    if (mode !== "probe" && mode !== "strict") throw new TypeError("a demand mode is probe or strict");
    const request: unknown = fields.request;
    if (!isRequest(request)) throw new TypeError("the request must be a checked Request");
    budget.spendOutputOctets(requestOctets(request), "demands");
    const entries = snapshotRoster(fields.roster, budget);
    const lookup: unknown = fields.lookup;
    if (typeof lookup !== "function") throw new TypeError("the lookup must be a function");
    const supplied = mode === "strict" ? snapshotResponse(fields.response, fields.candidates, budget) : null;
    snaps.push({ mode, request, entries, lookup: lookup as Lookup, supplied });
  }
  return snaps;
}
