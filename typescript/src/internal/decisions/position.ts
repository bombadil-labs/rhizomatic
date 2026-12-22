// Individual decision and response check at one position: spec/alg2/04-coverage.md §4.

import type { Qualification } from "../../evidence.ts";
import type { Request } from "../../request.ts";
import {
  type Disposition, type Encountered, type Entry, type Lookup, traverse,
} from "../coverage.ts";
import type { FractionBudget } from "../fractions.ts";
import {
  type Accepted, check, decodeCandidates, type Supplied,
} from "../response.ts";
import type { Totals } from "../totals.ts";
import { constructCoverage, type Coverage, inspectCoverage } from "./coverage.ts";
import { constructResponse, type IndividualResponse } from "./response.ts";

export type Failure = "identity-conflict" | "incomplete";

/** The individual outcomes at one position. */
export interface Position {
  readonly mode: "probe" | "strict";
  readonly request: Request;
  readonly coverage:
    | { readonly ok: true; readonly disposition: Disposition; readonly qualification: Qualification; readonly coverage: Coverage | null }
    | { readonly ok: false; readonly reason: Failure };
  readonly response:
    | { readonly ok: true; readonly response: IndividualResponse }
    | { readonly ok: false; readonly reason: Failure }
    | null;
}

export function decideAt(
  request: Request,
  entries: readonly Entry[],
  lookup: Lookup,
  symbolic: ((ref: Uint8Array) => Uint8Array) | null,
  totals: Totals,
  fractions: FractionBudget,
): { readonly coverage: Position["coverage"]; readonly encountered: readonly Encountered[] } {
  const decision = traverse(request, entries, lookup, symbolic, totals, fractions);
  if (decision.kind !== "decided") return { coverage: { ok: false, reason: decision.kind }, encountered: decision.encountered };
  const { disposition, qualification } = decision.state;
  const handle = symbolic === null ? constructCoverage(decision.state) : null;
  return { coverage: { ok: true, disposition, qualification, coverage: handle }, encountered: decision.encountered };
}

/** Decode every strict candidate under chapter 02 regardless of coverage; accepted candidates enter the joint comparison either way. */
export function checkAt(
  request: Request,
  coverage: Position["coverage"],
  supplied: Supplied,
  fractions: FractionBudget,
): { readonly accepted: readonly Accepted[]; readonly response: NonNullable<Position["response"]> } {
  const accepted = decodeCandidates(supplied.copies, fractions);
  if (!coverage.ok || coverage.coverage === null) return { accepted, response: { ok: false, reason: "incomplete" } };
  const checked = check(request, coverage.coverage, inspectCoverage(coverage.coverage), supplied.input, accepted, null, fractions);
  if (checked.kind !== "checked") return { accepted, response: { ok: false, reason: checked.kind } };
  return { accepted, response: { ok: true, response: constructResponse(checked.state) } };
}

/** Whether one strict position failed individually: its coverage or its response. */
export const failedAt = (p: Position): boolean => !p.coverage.ok || p.response === null || !p.response.ok;
