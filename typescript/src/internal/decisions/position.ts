// The individual decision and response check at one position: spec/alg2/04-coverage.md §4.

import type { Qualification } from "../../evidence.ts";
import type { Request } from "../../request.ts";
import {
  CoverageWork, type Disposition, type Encountered, type Entry, type Lookup, traverse,
} from "../coverage.ts";
import {
  type Accepted, check, decodeCandidates, ResponseWork, type Supplied,
} from "../response.ts";
import type { Totals } from "../totals.ts";
import { constructCoverage, type Coverage, inspectCoverage } from "./coverage.ts";
import { constructResponse, type IndividualResponse } from "./response.ts";

export type Failure = "identity-conflict" | "incomplete";

/** The individual outcomes at one position. */
export interface Position {
  readonly mode: "probe" | "strict";
  readonly request: Request;
  /** The 3.18 decision. The handle is null only at a position traversed under a symbolic label. */
  readonly coverage:
    | { readonly ok: true; readonly disposition: Disposition; readonly qualification: Qualification; readonly coverage: Coverage | null }
    | { readonly ok: false; readonly reason: Failure };
  /**
   * The 3.19 check of a strict position, otherwise null. Without successful unlabelled coverage
   * the individual check cannot run and the response fails as incomplete; the strict candidates
   * still enter the joint comparison.
   */
  readonly response:
    | { readonly ok: true; readonly response: IndividualResponse }
    | { readonly ok: false; readonly reason: Failure }
    | null;
}

/**
 * The 3.18 decision at one position over an already snapshotted roster, with the bodies the
 * traversal reached. A decision under a symbolic traversal label is never sealed.
 */
export function decideAt(
  request: Request,
  entries: readonly Entry[],
  lookup: Lookup,
  cw: CoverageWork,
  symbolic: ((ref: Uint8Array) => Uint8Array) | null,
  totals: Totals,
): { readonly coverage: Position["coverage"]; readonly encountered: readonly Encountered[] } {
  const decision = traverse(request, entries, lookup, cw, symbolic, totals);
  if (decision.kind !== "decided") return { coverage: { ok: false, reason: decision.kind }, encountered: decision.encountered };
  const { disposition, qualification } = decision.state;
  let handle: Coverage | null = null;
  if (symbolic === null) {
    CoverageWork.retain(cw, decision.retained);
    handle = constructCoverage(decision.state);
  }
  return { coverage: { ok: true, disposition, qualification, coverage: handle }, encountered: decision.encountered };
}

/**
 * The 3.19 check of one strict position: every supplied candidate is decoded once under chapter
 * 02, whatever happened to coverage; the response is checked only with sealed coverage, and is
 * otherwise incomplete. The accepted candidates enter the joint comparison either way.
 */
export function checkAt(
  request: Request,
  coverage: Position["coverage"],
  supplied: Supplied,
  rw: ResponseWork,
): { readonly accepted: readonly Accepted[]; readonly response: NonNullable<Position["response"]> } {
  const accepted = decodeCandidates(supplied.copies, rw);
  if (!coverage.ok || coverage.coverage === null) return { accepted, response: { ok: false, reason: "incomplete" } };
  const checked = check(request, coverage.coverage, inspectCoverage(coverage.coverage), supplied.input, accepted, rw, null);
  if (checked.kind !== "checked") return { accepted, response: { ok: false, reason: checked.kind } };
  ResponseWork.retain(rw, checked.state.bodies.length, checked.retained, checked.pointers);
  return { accepted, response: { ok: true, response: constructResponse(checked.state) } };
}

/** Whether one strict position failed individually: its coverage or its response. */
export const failedAt = (p: Position): boolean => !p.coverage.ok || p.response === null || !p.response.ok;
