// Decided probe of one request and its coverage: spec/alg2/04-coverage.md §§3–4.

import type { Qualification } from "../evidence.ts";
import type { Request } from "../request.ts";
import { freshBudget, type Limits } from "../budget.ts";
import { refusalWhy, withWhy } from "../why.ts";
import {
  type Disposition, type Kept, type Lookup, type RosterEntry, run as runCoverage,
  type State as CoverageState,
} from "../coverage.ts";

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

const sealedCoverage = Symbol("decided coverage");
export let constructCoverage: (state: CoverageState) => Coverage;
export let openCoverage: (coverage: unknown) => CoverageState;

/** One decided probe. Its evidence is private; inspectCoverage returns fresh copies. */
export class Coverage {
  readonly #state: CoverageState;
  private constructor(token: typeof sealedCoverage, state: CoverageState) {
    if (token !== sealedCoverage) throw new TypeError("expected a checked coverage decision");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructCoverage = (state) => new Coverage(sealedCoverage, state);
    openCoverage = (coverage) => {
      if (typeof coverage !== "object" || coverage === null || !(#state in coverage)) {
        throw new TypeError("expected a Coverage from decideCoverage");
      }
      return (coverage as Coverage).#state;
    };
  }
}

export function isCoverage(x: unknown): x is Coverage {
  try {
    openCoverage(x);
    return true;
  } catch {
    return false;
  }
}

export function coverageReport(coverage: Coverage): {
  readonly request: Request;
  readonly disposition: Disposition;
  readonly qualification: Qualification;
} {
  const s = openCoverage(coverage);
  return { request: s.request, disposition: s.disposition, qualification: s.qualification };
}

export function coverageIssuers(coverage: Coverage): {
  readonly issuers: { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: Qualification;
  readonly disposition: Disposition;
  readonly digest: Uint8Array | null;
} {
  const s = openCoverage(coverage);
  return {
    issuers: s.issuers.map((i) => ({ key: new Uint8Array(i.issuer), spoke: i.receipt !== null })),
    qualification: s.qualification,
    disposition: s.disposition,
    digest: s.digest === null ? null : new Uint8Array(s.digest),
  };
}

export function coverageAuthorities(coverage: Coverage): readonly {
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
  readonly observation: Uint8Array;
  readonly observationProofs: readonly Uint8Array[];
  readonly receiptProofs: readonly Uint8Array[] | null;
}[] {
  return openCoverage(coverage).issuers.map((i) => ({
    issuer: i.issuer, observer: i.observer, observation: i.observation.ref,
    observationProofs: i.observation.proofs, receiptProofs: i.receipt === null ? null : i.receipt.proofs,
  }));
}

export function coverageBodies(coverage: unknown): readonly {
  readonly observation: { readonly bytes: Uint8Array };
  readonly receipt: { readonly bytes: Uint8Array } | null;
}[] {
  return openCoverage(coverage).issuers;
}

/** Fresh copies of every field. No returned array changes the result or a later inspection. */
export function inspectCoverage(coverage: Coverage): CoverageFields {
  const s = openCoverage(coverage);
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

export function decideCoverage(
  request: Request,
  roster: readonly RosterEntry[],
  lookup: Lookup,
  limits?: Limits,
): CoverageResult {
  const outcome = runCoverage(request, roster, lookup, null, freshBudget(limits));
  if (outcome.kind !== "decided") return withWhy({ ok: false, reason: outcome.kind }, refusalWhy(outcome));
  return { ok: true, coverage: constructCoverage(outcome.state) };
}
