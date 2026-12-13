// The delta set and its algebra (SPEC-1 §8): a mathematical set of deltas, deduplicated by id.
// merge is union (grow-only set CRDT), fork is filter, federate is merge of a filtered fork.
// There is no conflict at this layer — contradiction lives in superposition until evaluation.

import { array, encode, tstr } from "./cbor.js";
import { claimsWithId, idOfOwn } from "./delta.js";
import { contentAddress } from "./hash.js";
import { ownDelta } from "./own.js";
import type { Claims, Delta, Pointer } from "./types.js";

// Build a complete delta from claims (id computed, optional detached sig attached). The delta
// holds the own copy of the claims (`ownClaims`), not the caller's object.
export function makeDelta(claims: Claims, sig?: string): Delta {
  if (sig !== undefined && typeof sig !== "string") throw new Error("sig must be a string");
  const { own, id } = claimsWithId(claims);
  return sig === undefined ? { id, claims: own } : { id, claims: own, sig };
}

// The negation vocabulary convention (SPEC-1 §7): an ordinary delta whose pointer targets the
// negated delta by content address under role "negates". Meaning is given at evaluation (mask).
export function makeNegationClaims(
  author: string,
  timestamp: number,
  targetDeltaId: string,
  reason?: string,
): Claims {
  const pointers: Pointer[] = [
    { role: "negates", target: { kind: "delta", deltaRef: { delta: targetDeltaId } } },
  ];
  if (reason !== undefined) {
    pointers.push({ role: "reason", target: { kind: "primitive", value: reason } });
  }
  return { timestamp, validFrom: timestamp, author, pointers };
}

// Set by the class below: puts a member into a set without a copy.
let put: (set: DeltaSet, own: Delta) => void;

/**
 * Holds an own copy (`ownDelta`) whose claims are valid and hash to its id, with no second copy.
 * The package root does not export it; only code that has made and checked such a copy calls it.
 */
export function holdChecked(set: DeltaSet, own: Delta): void {
  put(set, own);
}

export class DeltaSet implements Iterable<Delta> {
  private readonly byId = new Map<string, Delta>();

  static {
    put = (set, own) => {
      if (!set.byId.has(own.id)) set.byId.set(own.id, own);
    };
  }

  static from(deltas: Iterable<Delta>): DeltaSet {
    if (deltas instanceof DeltaSet) return deltas.copy();
    const s = new DeltaSet();
    for (const d of deltas) s.add(d);
    return s;
  }

  // A set has already checked every member at insertion. Copies between sets may carry those
  // members directly; only insertion from an arbitrary iterable crosses the validation boundary.
  // Delta values are immutable by contract (readonly types); mutating one after insertion also
  // invalidates the original set and the reactor indexes, independent of this copy path.
  copy(): DeltaSet {
    const s = new DeltaSet();
    for (const [id, delta] of this.byId) s.byId.set(id, delta);
    return s;
  }

  filtered(p: (d: Delta) => boolean): DeltaSet {
    const s = new DeltaSet();
    for (const [id, delta] of this.byId) if (p(delta)) s.byId.set(id, delta);
    return s;
  }

  // The members with these ids, carried without re-verification; absent ids are skipped. Cost is
  // the number of ids, not the size of this set (SPEC-17 §3).
  subset(ids: Iterable<string>): DeltaSet {
    const s = new DeltaSet();
    for (const id of ids) {
      const delta = this.byId.get(id);
      if (delta !== undefined) s.byId.set(id, delta);
    }
    return s;
  }

  union(other: DeltaSet): DeltaSet {
    const s = this.copy();
    for (const [id, delta] of other.byId) if (!s.byId.has(id)) s.byId.set(id, delta);
    return s;
  }

  // Idempotent insert; returns false for a second valid copy of a held delta, and the held copy
  // stays. Verifies content addressing on the way in (P6): a delta whose id does not recompute is
  // rejected, never repaired (SPEC-4 §2) — set semantics depend on true ids. The id check comes
  // before the lookup, so a forged object with a held id is refused, not called a duplicate
  // (SPEC-2 §4.3, issue #276). The set holds the own copy of the delta (`ownDelta`), not the
  // caller's object; `get` answers that copy.
  add(delta: Delta): boolean {
    const own = ownDelta(delta);
    if (idOfOwn(own.claims) !== own.id) {
      throw new Error(`delta id ${own.id} does not match its claims (content addressing, P6)`);
    }
    if (this.byId.has(own.id)) return false;
    this.byId.set(own.id, own);
    return true;
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  get(id: string): Delta | undefined {
    return this.byId.get(id);
  }

  get size(): number {
    return this.byId.size;
  }

  [Symbol.iterator](): Iterator<Delta> {
    return this.byId.values();
  }

  // Sorted lexicographically — the canonical enumeration order.
  ids(): string[] {
    return [...this.byId.keys()].sort();
  }

  // Canonical membership fingerprint (ERRATA D10, provisional helper — not the SPEC-6 digest).
  digest(): string {
    return contentAddress(encode(array(this.ids().map(tstr))));
  }
}

// merge(A, B) = A ∪ B — commutative, associative, idempotent (SPEC-1 §8).
export function merge(a: DeltaSet, b: DeltaSet): DeltaSet {
  return a.union(b);
}

// fork(A, p) = { d ∈ A : p(d) } — any filter yields a valid delta set (SPEC-1 §8).
export function fork(a: DeltaSet, p: (d: Delta) => boolean): DeltaSet {
  return a.filtered(p);
}

// federate(A, B, p) = A ∪ fork(B, p) — merge of a filtered fork (SPEC-1 §8).
export function federate(a: DeltaSet, b: DeltaSet, p: (d: Delta) => boolean): DeltaSet {
  return merge(a, fork(b, p));
}
