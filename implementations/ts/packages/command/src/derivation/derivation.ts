// The derivation layer (SPEC-7, ERRATA-7): everything that computes is an author. Derived
// authors read materializations and write signed claims back through the ordinary ingest path.

import { computeId, contentAddress } from "@bombadil/rhizomatic-algebra";
import {
  bytesToHex,
  hexToBytes,
  hviewToCbor,
  ownDelta,
  ownField,
} from "@bombadil/rhizomatic-algebra/internal";
import { encode, type HView } from "@bombadil/rhizomatic-algebra";
import { Reactor, type IngestResult, type MaterializationChange } from "@bombadil/rhizomatic-peer";
import { VOCAB_PREFIX } from "@bombadil/rhizomatic-algebra";
import { makeNegationClaims } from "@bombadil/rhizomatic-algebra";
import { authorForSeed, signClaims, verifyDelta } from "@bombadil/rhizomatic-algebra";
import type { Claims, Delta, Pointer } from "@bombadil/rhizomatic-algebra";

// A v0 derived function: substantive pointer lists, one per claim to emit (G1).
export type DerivedFn = (view: HView, root: string) => Pointer[][];

export interface BindingSpec {
  readonly name: string; // binding entity id
  readonly fnId: string; // fn entity id (declared identity; WASM hash later, G1)
  readonly materialization: string;
  readonly pure: boolean;
  readonly budget: number; // lifetime emission-trigger cap (G2)
  readonly emit: "append" | "supersede" | { readonly keyed: readonly string[] };
}

interface Installed {
  readonly spec: BindingSpec;
  readonly fn: DerivedFn;
  readonly seedHex: string;
  readonly author: string;
  // Live (un-superseded) emission ids, bucketed by subject key (G4). append/supersede use the
  // single bucket ""; keyed buckets by emissionKey.
  liveEmissions: Map<string, string[]>;
  triggerCount: number;
  suspended: boolean;
}

// The subject key of an emission under keyed(contextSet): sorted (entity id, context) pairs of
// the substantive entity pointers whose context is in the set; "" when none match (G4).
function emissionKey(substantive: readonly Pointer[], contexts: readonly string[]): string {
  const pairs: string[] = [];
  for (const p of substantive) {
    if (p.target.kind !== "entity") continue;
    const ctx = ownField(p.target.entity, "context");
    if (ctx !== undefined && contexts.includes(ctx)) {
      pairs.push(`${p.target.entity.id}${ctx}`);
    }
  }
  return pairs.sort().join("");
}

function provenancePointers(spec: BindingSpec, inputHash: string): Pointer[] {
  return [
    {
      role: `${VOCAB_PREFIX}.derived.by`,
      target: { kind: "entity", entity: { id: spec.fnId } },
    },
    { role: `${VOCAB_PREFIX}.derived.from`, target: { kind: "primitive", value: inputHash } },
    {
      role: `${VOCAB_PREFIX}.derived.under`,
      target: { kind: "entity", entity: { id: spec.name } },
    },
  ];
}

// The full claims for one emission, given the input hash. The host and the verifier use this
// path; it cannot fail.
function claimsFrom(
  spec: BindingSpec,
  author: string,
  substantive: readonly Pointer[],
  inputHash: string,
): Claims {
  // timestamp 0: pure output must be a function of (fn, input hash) only (G3).
  return {
    timestamp: 0,
    validFrom: 0,
    author,
    pointers: [...substantive, ...provenancePointers(spec, inputHash)],
  };
}

// Build the full claims for one emission — the exact recipe replay verification re-runs (G5).
// inputHex is the canonical hex of the view the function read (hviewCanonicalHex). The
// derived.from pointer carries contentAddress of those bytes (SPEC-7 §4). Precondition: inputHex
// is valid hex; malformed hex throws.
export function derivedClaims(
  spec: BindingSpec,
  author: string,
  substantive: readonly Pointer[],
  inputHex: string,
): Claims {
  return claimsFrom(spec, author, substantive, contentAddress(hexToBytes(inputHex)));
}

export class DerivationHost {
  private readonly bindings = new Map<string, Installed>();

  constructor(readonly reactor: Reactor) {}

  // Installation is an assertion: a signed rdb.derived.binds delta (SPEC-7 §3).
  install(spec: BindingSpec, fn: DerivedFn, seedHex: string): string {
    if (this.bindings.has(spec.name)) throw new Error(`duplicate binding: ${spec.name}`);
    const author = authorForSeed(seedHex);
    const binds = signClaims(
      {
        timestamp: 0,
        validFrom: 0,
        author,
        pointers: [
          {
            role: `${VOCAB_PREFIX}.derived.binds`,
            target: { kind: "entity", entity: { id: spec.fnId, context: "bindings" } },
          },
          { role: `${VOCAB_PREFIX}.derived.author`, target: { kind: "primitive", value: author } },
        ],
      },
      seedHex,
    );
    this.reactor.ingest(binds);
    this.bindings.set(spec.name, {
      spec,
      fn,
      seedHex,
      author,
      liveEmissions: new Map(),
      triggerCount: 0,
      suspended: false,
    });
    return author;
  }

  isSuspended(name: string): boolean {
    return this.bindings.get(name)?.suspended ?? false;
  }

  authorOf(name: string): string | undefined {
    return this.bindings.get(name)?.author;
  }

  // The write-back loop (G2): ingest, then drain triggers until quiescent.
  ingest(delta: Delta): IngestResult {
    const result = this.reactor.ingest(delta);
    if (result.status !== "accepted") return result;
    this.drain([...this.reactor.changesFromLastIngest()]);
    return result;
  }

  private drain(pending: MaterializationChange[]): void {
    let depth = 0;
    while (pending.length > 0 && depth < 32) {
      depth += 1;
      const next: MaterializationChange[] = [];
      for (const change of pending) {
        for (const b of this.bindings.values()) {
          if (b.spec.materialization !== change.materialization) continue;
          next.push(...this.trigger(b, change));
        }
      }
      pending = next;
    }
  }

  private emitSigned(b: Installed, claims: Claims): MaterializationChange[] {
    const signed = signClaims(claims, b.seedHex);
    const result = this.reactor.ingest(signed);
    if (result.status === "rejected") throw new Error("derived emission rejected");
    return result.status === "accepted" ? [...this.reactor.changesFromLastIngest()] : [];
  }

  private trigger(b: Installed, change: MaterializationChange): MaterializationChange[] {
    if (b.suspended) return [];
    // The default non-reentrancy guard (SPEC-7 §6): skip when the trigger is entirely our own.
    const own = change.responsibleDeltaIds.every(
      (id) => this.reactor.get(id)?.claims.author === b.author,
    );
    if (own) return [];
    if (b.triggerCount >= b.spec.budget) {
      b.suspended = true;
      // Divergence becomes an observable event, not a melted reactor (G2).
      return this.emitSigned(b, {
        timestamp: 0,
        validFrom: 0,
        author: b.author,
        pointers: [
          {
            role: `${VOCAB_PREFIX}.derived.suspended`,
            target: { kind: "entity", entity: { id: b.spec.name, context: "suspensions" } },
          },
        ],
      });
    }
    b.triggerCount += 1;
    const view = this.reactor.materializedView(change.materialization, change.root);
    if (view === undefined) return [];
    const out: MaterializationChange[] = [];
    if (b.spec.emit === "supersede") {
      // Wholesale supersession: negate every live emission before emitting anew (G4).
      for (const prior of [...b.liveEmissions.values()].flat()) {
        out.push(...this.emitSigned(b, makeNegationClaims(b.author, 0, prior)));
      }
      b.liveEmissions.clear();
    }
    const keyed = typeof b.spec.emit === "object" ? b.spec.emit.keyed : undefined;
    // derived.from names the view the function reads, not the queued change's snapshot.
    const from = contentAddress(encode(hviewToCbor(view)));
    for (const substantive of b.fn(view, change.root)) {
      const claims = claimsFrom(b.spec, b.author, substantive, from);
      const signed = signClaims(claims, b.seedHex);
      const key = keyed === undefined ? "" : emissionKey(substantive, keyed);
      // Per-subject supersession: negate only the same-key priors; an empty key appends (G4).
      if (keyed !== undefined && key !== "") {
        for (const prior of b.liveEmissions.get(key) ?? []) {
          out.push(...this.emitSigned(b, makeNegationClaims(b.author, 0, prior)));
        }
        b.liveEmissions.set(key, []);
      }
      const result = this.reactor.ingest(signed);
      if (result.status === "accepted") {
        const bucket = b.liveEmissions.get(key);
        if (bucket === undefined) b.liveEmissions.set(key, [signed.id]);
        else bucket.push(signed.id);
        out.push(...this.reactor.changesFromLastIngest());
      }
    }
    return out;
  }
}

// Pure-replay verification (SPEC-7 §4, G5): viewHex must be the canonical hex of view; derived.from
// must be the content hash of those bytes; recompute the emission from (fn, view) and compare
// content addresses; the signature must also verify. It reads the own copy of the
// emitted delta (`ownDelta`), once; a delta of the wrong shape or with invalid claims does not
// verify. It answers false for a view that it cannot render.
export function verifyPureDerivation(
  given: Delta,
  spec: BindingSpec,
  fn: DerivedFn,
  view: HView,
  root: string,
  viewHex: string,
): boolean {
  let emitted: Delta;
  try {
    emitted = ownDelta(given);
    if (verifyDelta(emitted) !== "verified") return false;
  } catch {
    return false;
  }
  const fromPtr = emitted.claims.pointers.find(
    (p) => p.role === `${VOCAB_PREFIX}.derived.from` && p.target.kind === "primitive",
  );
  let bytes: Uint8Array;
  try {
    bytes = encode(hviewToCbor(view));
  } catch {
    return false;
  }
  if (viewHex !== bytesToHex(bytes)) return false;
  const from = contentAddress(bytes);
  if (fromPtr?.target.kind !== "primitive" || fromPtr.target.value !== from) return false;
  // Re-derive ids: the replayed claims must content-address to the emitted delta's id.
  const ids = fn(view, root).map((substantive) =>
    computeId(claimsFrom(spec, emitted.claims.author, substantive, from)),
  );
  return ids.includes(emitted.id);
}
