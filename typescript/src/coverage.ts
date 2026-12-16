// Coverage for one pinned question: spec/alg2/06-receipts.md §§2–4 with 04 §§3–4, under the local
// policy of docs/alg2/3-18-coverage.md.
//
// decideCoverage takes an expected checked Request q, the caller's finite roster of accepted
// issuers with their independently chosen observation pins, and a synchronous lookup by Ref over a
// fixed authorized snapshot. It asks only for the pinned observations and the members it reaches
// through them, and decides the probe: complete, unavailable, incomplete or identity-conflict.
// Program and source binding checks are premises here. Nothing is read from the delivery to choose
// an issuer, an observer or a pin. A probe never fetches or inspects result rows.
//
// A semantic refusal is a returned reason with no partial evidence. Forged handles, malformed host
// inputs and duplicate issuers throw TypeError. A local limit throws ExecutionLimit with no result.
// Provider exceptions and unsupported routes propagate unchanged as host failures.

import type { Request } from "./request.ts";
import type { Qualification } from "./evidence.ts";
import { CoverageWork, installSeal, run, seal, type Disposition, type Kept, type Lookup, type RosterEntry, type State } from "./internal/coverage.ts";

export {
  CoverageWork, MAX_ROSTER, MAX_FOLLOWED, MAX_CANDIDATES, MAX_CANDIDATE_OCTETS,
  type Pin, type RosterEntry, type Candidates, type Lookup, type Disposition,
} from "./internal/coverage.ts";

/** One accepted body: its exact bytes, its Ref and all distinct valid author proofs, ascending. */
export interface BodyEvidence {
  readonly ref: Uint8Array;
  readonly bytes: Uint8Array;
  readonly proofs: Uint8Array[];
}

/** One accepted issuer: its pin, the pinned observation and its receipt, or null for silence. */
export interface IssuerEvidence {
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
  readonly observation: BodyEvidence;
  readonly receipt: BodyEvidence | null;
}

/** Fresh copies of a decided probe. Issuers in unsigned Key order. */
export interface CoverageFields {
  readonly request: Request;
  readonly disposition: Disposition;
  readonly qualification: Qualification;
  /** The agreed response digest for complete, or null for unavailable. */
  readonly digest: Uint8Array | null;
  readonly issuers: IssuerEvidence[];
}

export type CoverageResult =
  | { readonly ok: true; readonly coverage: Coverage }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

const sealed = Symbol("decided coverage");
let construct: (state: State) => Coverage;
let open: (coverage: unknown) => State;

/** One decided probe. Its evidence is private; inspectCoverage returns fresh copies. */
export class Coverage {
  readonly #state: State;
  private constructor(token: typeof sealed, state: State) {
    if (token !== sealed) throw new TypeError("only decideCoverage produces a Coverage");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new Coverage(sealed, state);
    open = (coverage) => {
      if (typeof coverage !== "object" || coverage === null || !(#state in coverage)) {
        throw new TypeError("expected a Coverage from decideCoverage");
      }
      return (coverage as Coverage).#state;
    };
  }
}

// Only a fresh state decided by an unlabelled traversal reaches this constructor (internal seal).
installSeal((state) => construct(state));

export function isCoverage(x: unknown): x is Coverage {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

/** Fresh copies of every field. No returned array changes the result or a later inspection. */
export function inspectCoverage(coverage: Coverage): CoverageFields {
  const s = open(coverage);
  const copy = (k: Kept): BodyEvidence => ({
    ref: new Uint8Array(k.ref),
    bytes: new Uint8Array(k.bytes),
    proofs: k.proofs.map((p) => new Uint8Array(p)),
  });
  return {
    request: s.request,
    disposition: s.disposition,
    qualification: s.qualification,
    digest: s.digest === null ? null : new Uint8Array(s.digest),
    issuers: s.issuers.map((i) => ({
      issuer: new Uint8Array(i.issuer),
      observer: new Uint8Array(i.observer),
      observation: copy(i.observation),
      receipt: i.receipt === null ? null : copy(i.receipt),
    })),
  };
}

/**
 * Decides the probe for one expected q (06 §4, 04 §4). See the module comment. On success the
 * result reports complete with the agreed digest or unavailable with null, the common
 * qualification, the exact q and, for each issuer in Key order, its pin, the pinned observation
 * and its receipt or silence, with the exact accepted bytes, Refs and all distinct author proofs.
 */
export function decideCoverage(
  request: Request,
  roster: readonly RosterEntry[],
  lookup: Lookup,
  meter: CoverageWork = new CoverageWork(),
): CoverageResult {
  const outcome = run(request, roster, lookup, meter, null);
  if (outcome.kind !== "decided") return { ok: false, reason: outcome.kind };
  return { ok: true, coverage: seal(outcome, meter) as Coverage };
}
