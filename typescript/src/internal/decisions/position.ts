// Individual decision and response check at one position: spec/alg2/04-coverage.md §4.

import type { Qualification } from "../evidence.ts";
import { type ColumnPrefix, type KeyBinding, type Request, requestInventory } from "../request.ts";
import type { Route } from "../acquire.ts";
import { Budget } from "../budget.ts";
import {
  type Disposition, type Encountered, type Entry, type Lookup, traverse,
} from "../coverage.ts";
import { Encounters } from "../identity.ts";
import {
  type Accepted, check, decodeCandidates, type Supplied,
} from "../response.ts";
import { constructCoverage, type Coverage, inspectCoverage } from "./coverage.ts";
import { constructResponse, type IndividualResponse, openResponse } from "./response.ts";
import { refusalWhy, withWhy } from "../why.ts";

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
  budget: Budget,
): { readonly coverage: Position["coverage"]; readonly encountered: readonly Encountered[] } {
  const decision = traverse(request, entries, lookup, symbolic, budget);
  if (decision.kind !== "decided") return { coverage: withWhy({ ok: false, reason: decision.kind }, refusalWhy(decision)), encountered: decision.encountered };
  const { disposition, qualification } = decision.state;
  const handle = symbolic === null ? constructCoverage(decision.state) : null;
  return { coverage: { ok: true, disposition, qualification, coverage: handle }, encountered: decision.encountered };
}

/** Decode every strict candidate under chapter 02 regardless of coverage; accepted candidates enter the joint comparison either way. */
export function checkAt(
  request: Request,
  coverage: Position["coverage"],
  supplied: Supplied,
  budget: Budget,
): { readonly accepted: readonly Accepted[]; readonly response: NonNullable<Position["response"]> } {
  const accepted = decodeCandidates(supplied.copies, budget);
  if (!coverage.ok || coverage.coverage === null) return { accepted, response: { ok: false, reason: "incomplete" } };
  const checked = check(request, coverage.coverage, inspectCoverage(coverage.coverage), supplied.input, accepted, null, budget);
  if (checked.kind !== "checked") return { accepted, response: { ok: false, reason: checked.kind } };
  return { accepted, response: { ok: true, response: constructResponse(checked.state) } };
}

/** Whether one strict position failed individually: its coverage or its response. */
export const failedAt = (p: Position): boolean => !p.coverage.ok || p.response === null || !p.response.ok;

/** The row count of a checked strict Position's response. */
export function responseRows(p: Position): number {
  if (p.response === null || !p.response.ok) throw new Error("a checked strict Position");
  return openResponse(p.response.response).rows.length;
}

export type UseKind = "read" | "incoming" | "endpoint" | "source" | "discovery" | "probe";

export interface BatchPart {
  readonly kind: Exclude<UseKind, "read">;
  /** The local demand number of the part's first question. */
  readonly first: number;
  readonly binding: KeyBinding;
  readonly keys: number;
  readonly slot: readonly number[];
}

export class Comparison {
  readonly #identity: Encounters;
  readonly #inventories = new Map<string, Qualification>();
  #disagreement = false;

  constructor(label: ((ref: Uint8Array) => Uint8Array) | null) {
    this.#identity = new Encounters(label);
  }

  /** Whether two unequal bodies were encountered at one address so far. */
  get conflict(): boolean { return this.#identity.conflict; }
  /** Whether two established decisions disagreed on the qualification of one inventory so far. */
  get disagreement(): boolean { return this.#disagreement; }

  /** Compare accepted bodies at their checked Refs with the representative at each address. */
  encounter(bodies: readonly { readonly ref: Uint8Array; readonly bytes: Uint8Array }[]): void {
    for (const b of bodies) this.#identity.encounter(b.ref, b.bytes);
  }

  /** The inventory qualification of an established decision, probes and unavailable included. */
  inventory(request: Request, coverage: Position["coverage"]): void {
    if (!coverage.ok) return;
    const inventory = requestInventory(request);
    const first = this.#inventories.get(inventory);
    if (first === undefined) {
      this.#inventories.set(inventory, coverage.qualification);
    } else if (first !== coverage.qualification) {
      this.#disagreement = true; // unknown (2) is a qualification like any other
    }
  }

  outcome(uses: readonly Pick<Position, "coverage" | "response">[]): "passed" | Failure {
    let conflict = this.#identity.conflict;
    let failed = this.#disagreement;
    for (const p of uses) {
      if (!p.coverage.ok) {
        failed = true;
        if (p.coverage.reason === "identity-conflict") conflict = true;
      }
      if (p.response !== null && !p.response.ok) {
        failed = true;
        if (p.response.reason === "identity-conflict") conflict = true;
      }
    }
    return conflict ? "identity-conflict" : failed ? "incomplete" : "passed";
  }
}

/** The checked inputs and shared state of one discovery call. */
export interface Traverse {
  readonly c: number;
  readonly prefixes: readonly ColumnPrefix[];
  readonly routes: readonly Route[];
  readonly budget: Budget;
  readonly comparison: Comparison;
}

export interface Acquirer {
  /** The columns, totals, fraction budget and the one comparison of the call or run. */
  readonly x: Traverse;
  /** A newly queued target: r × |S| more demands, or logical uses in a run. */
  target(n: number): void;
  /** A new local endpoint or source read: its slot width. */
  read(width: number): void;
  ask(parts: readonly BatchPart[]): Position[];
}
