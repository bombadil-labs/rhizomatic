// Identity and inventory across demands: the comparisons of spec/alg2/04-coverage.md §4 over a
// fixed sequence of already demanded component requests, with 06 §4, under the local policy of
// docs/alg2/3-20-demands.md.
//
// compareDemands takes, for each position, the mode probe or strict, the caller's expected
// checked q, its independently chosen roster with observation pins and the lookup for that
// demand. A strict demand also supplies its own standalone response or an explicit null and its
// candidate assertion bytes. Each position gets the 3.18 decision with its own traversal, and a
// strict position the 3.19 check over its own candidates. Then every encountered body is compared
// across all uses, failed requests included, and the inventory qualifications of all established
// decisions. Nothing here makes a request beyond the 3.18 lookups, resolves a target, follows a
// list across demands or infers a row. Success establishes neither a successful instruction nor
// consistency of the returned rows.
//
// A semantic refusal is a returned reason with no results, partial evidence or position. Forged
// handles and malformed host inputs throw TypeError. A local limit throws ExecutionLimit with no
// result. Provider exceptions and unsupported routes propagate unchanged as host failures.

import type { Coverage } from "./coverage.ts";
import type { Request } from "./request.ts";
import type { IndividualResponse } from "./response.ts";
import { runJoint } from "./internal/decisions.ts";
import { DemandsWork, type Demand } from "./internal/demands.ts";

export {
  DemandsWork, LIMITS as DEMAND_LIMITS,
  type Demand, type ProbeDemand, type StrictDemand, type Limits as DemandLimits,
} from "./internal/demands.ts";

/** The individual results at one position. Handles are immutable and need no recheck. */
export type DemandEntry =
  | { readonly mode: "probe"; readonly request: Request; readonly coverage: Coverage }
  | { readonly mode: "strict"; readonly request: Request; readonly coverage: Coverage; readonly response: IndividualResponse };

export type DemandsResult =
  | { readonly ok: true; readonly demands: Demands }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

const sealed = Symbol("compared demands");
let construct: (entries: readonly DemandEntry[]) => Demands;
let open: (demands: unknown) => readonly DemandEntry[];

/** The individual results of a passed comparison, by position. */
export class Demands {
  readonly #entries: readonly DemandEntry[];
  private constructor(token: typeof sealed, entries: readonly DemandEntry[]) {
    if (token !== sealed) throw new TypeError("only compareDemands produces Demands");
    this.#entries = entries;
    Object.freeze(this);
  }
  static {
    construct = (entries) => new Demands(sealed, entries);
    open = (demands) => {
      if (typeof demands !== "object" || demands === null || !(#entries in demands)) {
        throw new TypeError("expected Demands from compareDemands");
      }
      return (demands as Demands).#entries;
    };
  }
}

export function isDemands(x: unknown): x is Demands {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

/**
 * Compares the demands in input order (see the module comment). Returns only
 * `identity-conflict` if any conflict was encountered, otherwise only `incomplete` for any failed
 * individual demand or inventory disagreement.
 */
export function compareDemands(demands: readonly Demand[], meter: DemandsWork = new DemandsWork()): DemandsResult {
  const joint = runJoint(demands, meter);
  if (joint.outcome !== "passed") return { ok: false, reason: joint.outcome };
  const entries = joint.positions.map((p): DemandEntry => {
    // A passed unlabelled comparison holds a sealed handle for every individual result.
    if (!p.coverage.ok || p.coverage.coverage === null) throw new Error("a passed comparison lacks a coverage");
    if (p.mode === "probe") return Object.freeze({ mode: "probe", request: p.request, coverage: p.coverage.coverage });
    if (p.response === null || !p.response.ok) throw new Error("a passed comparison lacks a response");
    return Object.freeze({ mode: "strict", request: p.request, coverage: p.coverage.coverage, response: p.response.response });
  });
  return { ok: true, demands: construct(Object.freeze(entries)) };
}

/** The number of positions. */
export function demandCount(demands: Demands): number {
  return open(demands).length;
}

/**
 * The individual results at a zero-based position, by direct access: the mode, the checked q,
 * the 3.18 Coverage and for strict the 3.19 IndividualResponse. A position that is not an integer
 * within the sequence throws RangeError.
 */
export function demandAt(demands: Demands, position: number): DemandEntry {
  const entries = open(demands);
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= entries.length) {
    throw new RangeError("a demand position must be an integer within the sequence");
  }
  return entries[position]!;
}
