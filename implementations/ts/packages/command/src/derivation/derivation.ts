// The derivation layer (SPEC-7, ERRATA-7): everything that computes is an author. Derived
// authors read materializations and write signed claims back through the ordinary ingest path.

import { computeId, contentAddress } from "rhizomatic-algebra";
import {
  bytesToHex,
  compareUtf8,
  hexToBytes,
  hviewToCbor,
  ownDelta,
  ownField,
} from "rhizomatic-algebra/internal";
import { encode, type HView } from "rhizomatic-algebra";
import { Reactor, type IngestResult, type MaterializationChange } from "rhizomatic-peer";
import { VOCAB_PREFIX } from "rhizomatic-algebra";
import { makeNegationClaims } from "rhizomatic-algebra";
import { authorForSeed, signClaims, verifyDelta } from "rhizomatic-algebra";
import type { Claims, Delta, Pointer } from "rhizomatic-algebra";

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

// The subject key of an emission under keyed(contextSet): the (entity id, context) pairs of the
// substantive entity pointers whose context is in the set; "" when none match (G4). Two emissions
// share a key exactly when they hold the same pairs, each the same number of times. The pairs
// sort by code point, id first, as in Rust. Each part carries its length in code points, so two
// different lists of pairs never give one key (#189).
function emissionKey(substantive: readonly Pointer[], contexts: readonly string[]): string {
  const pairs: [string, string][] = [];
  for (const p of substantive) {
    if (p.target.kind !== "entity") continue;
    const ctx = ownField(p.target.entity, "context");
    if (ctx !== undefined && contexts.includes(ctx)) {
      pairs.push([p.target.entity.id, ctx]);
    }
  }
  pairs.sort((x, y) => compareUtf8(x[0], y[0]) || compareUtf8(x[1], y[1]));
  return pairs.map(([id, ctx]) => `${keyPart(id)}${keyPart(ctx)}`).join("");
}

// One part of an emission key: its length in code points, a colon, then the part.
function keyPart(s: string): string {
  return `${[...s].length}:${s}`;
}

// The key of an emission from its signed claims: the pointers before the three provenance
// pointers. The running host and a reinstall both use it, so they key the same bytes.
function keyOf(claims: Claims, keyed: readonly string[] | undefined): string {
  return keyed === undefined ? "" : emissionKey(claims.pointers.slice(0, -3), keyed);
}

// The rhizomatic.* role families that a function output may use (SPEC-7 §9). A family joins
// only by a recorded decision; rhizomatic.derived.* never joins.
// The largest magnitude of a date in ms: 100,000,000 days (SPEC-7 §6).
const MAX_TIME = 8.64e15;

const FUNCTION_ROLE_FAMILIES: readonly string[] = ["alias"];

// The first role in a function output that the host refuses (SPEC-7 §9), or undefined.
function refusedRole(output: readonly (readonly Pointer[])[]): string | undefined {
  const reserved = `${VOCAB_PREFIX}.`;
  for (const p of output.flat()) {
    if (!p.role.startsWith(reserved)) continue;
    const family = p.role.slice(reserved.length).split(".")[0]!;
    if (!FUNCTION_ROLE_FAMILIES.includes(family)) return p.role;
  }
  return undefined;
}

// The host's own copy of a function output: plain arrays, each list read once through its
// iterator, each role read once, an empty slot of the outer list skipped. The host checks and
// signs this copy; the verifier replays it.
function ownOutput(output: readonly (readonly Pointer[])[]): Pointer[][] {
  const own: Pointer[][] = [];
  for (const pointers of output) {
    if (pointers === undefined) continue;
    own.push(Array.from(pointers, (p): Pointer => ({ role: p.role, target: p.target })));
  }
  return own;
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

  // The clock gives the time of a suspension, in ms since the Unix epoch (SPEC-7 §6).
  constructor(
    readonly reactor: Reactor,
    private readonly clock: () => number,
  ) {}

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
      liveEmissions: this.liveInStore(spec, author),
      triggerCount: 0,
      suspended: this.annotations(spec, author).some((a) => this.stands(author, a.id)),
    });
    return author;
  }

  // The record of live emissions, rebuilt from the store (SPEC-7 §5). A live emission of the
  // binding is signed by its author, ends with its derived.under pointer, and has no policy
  // negation by that author. Ids come in the index's sorted order.
  private liveInStore(spec: BindingSpec, author: string): Map<string, string[]> {
    const under = `${VOCAB_PREFIX}.derived.under`;
    const keyed = typeof spec.emit === "object" ? spec.emit.keyed : undefined;
    const policyNegation = (id: string): boolean => {
      const d = this.reactor.get(id)!;
      return (
        d.claims.author === author &&
        d.claims.pointers.at(-1)?.role === "negates" &&
        verifyDelta(d) === "verified"
      );
    };
    const live = new Map<string, string[]>();
    for (const id of this.reactor.byTarget(spec.name)) {
      const { claims } = this.reactor.get(id)!;
      const last = claims.pointers.at(-1);
      if (claims.author !== author || last?.role !== under) continue;
      if (last.target.kind !== "entity" || last.target.entity.id !== spec.name) continue;
      if (verifyDelta(this.reactor.get(id)!) !== "verified") continue;
      if (this.reactor.negationsOf(id).some(policyNegation)) continue;
      const key = keyOf(claims, keyed);
      live.set(key, [...(live.get(key) ?? []), id]);
    }
    return live;
  }

  // A delta counts for a binding when its signature verifies for the derived author (SPEC-7 §6).
  private counts(author: string, id: string): boolean {
    const d = this.reactor.get(id);
    return d !== undefined && d.claims.author === author && verifyDelta(d) === "verified";
  }

  // An annotation stands while no counting negation of it exists. The host reads one level.
  private stands(author: string, id: string): boolean {
    return !this.reactor.negationsOf(id).some((n) => this.counts(author, n));
  }

  // The counting suspension annotations of a binding, from the target index (SPEC-7 §6).
  private annotations(spec: BindingSpec, author: string): Delta[] {
    const role = `${VOCAB_PREFIX}.derived.suspended`;
    return this.reactor
      .byTarget(spec.name)
      .filter((id) => this.counts(author, id))
      .map((id) => this.reactor.get(id)!)
      .filter((d) =>
        d.claims.pointers.some(
          (p) => p.role === role && p.target.kind === "entity" && p.target.entity.id === spec.name,
        ),
      );
  }

  // A suspension is testimony, so it carries a time: the clock value, but later than every
  // earlier annotation of the binding, so its id is new. A clock value counts only when it is a
  // date in ms; any other value counts as 0. The guard gives a later time while times stay below 2^53.
  private static suspensionTime(now: number, earlier: readonly number[]): number {
    let at = Math.abs(now) <= MAX_TIME ? now : 0;
    for (const t of earlier) at = Math.max(at, t + 1);
    return at;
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

  // Suspend the binding with a signed rhizomatic.derived.suspended annotation; a refusal also
  // names the refused role (SPEC-7 §6, §9).
  private suspend(b: Installed, refused?: string): MaterializationChange[] {
    b.suspended = true;
    const pointers: Pointer[] = [
      {
        role: `${VOCAB_PREFIX}.derived.suspended`,
        target: { kind: "entity", entity: { id: b.spec.name, context: "suspensions" } },
      },
    ];
    if (refused !== undefined) {
      pointers.push({
        role: `${VOCAB_PREFIX}.derived.refused`,
        target: { kind: "primitive", value: refused },
      });
    }
    const earlier = this.annotations(b.spec, b.author).map((a) => a.claims.timestamp);
    const at = DerivationHost.suspensionTime(this.clock(), earlier);
    return this.emitSigned(b, { timestamp: at, validFrom: at, author: b.author, pointers });
  }

  private trigger(b: Installed, change: MaterializationChange): MaterializationChange[] {
    if (b.suspended) {
      if (this.annotations(b.spec, b.author).some((a) => this.stands(b.author, a.id))) return [];
      b.suspended = false;
      b.triggerCount = 0;
    }
    // The default non-reentrancy guard (SPEC-7 §6): skip when the trigger is entirely our own.
    const own = change.responsibleDeltaIds.every(
      (id) => this.reactor.get(id)?.claims.author === b.author,
    );
    if (own) return [];
    // Divergence becomes an observable event, not a melted reactor (G2).
    if (b.triggerCount >= b.spec.budget) return this.suspend(b);
    b.triggerCount += 1;
    const view = this.reactor.materializedView(change.materialization, change.root);
    if (view === undefined) return [];
    // derived.from names the view as the host gives it to the function, not the queued change's
    // snapshot. The host checks and signs its own copy of each output pointer.
    const from = contentAddress(encode(hviewToCbor(view)));
    const output = ownOutput(b.fn(view, change.root));
    const refused = refusedRole(output);
    if (refused !== undefined) return this.suspend(b, refused);
    const out: MaterializationChange[] = [];
    // A policy negation puts the provenance pointers before `negates`, so it never equals a
    // function emission (SPEC-7 §5).
    const negate = (prior: string): MaterializationChange[] => {
      const claims = claimsFrom(b.spec, b.author, [], from);
      const pointers = [...claims.pointers, ...makeNegationClaims(b.author, 0, prior).pointers];
      return this.emitSigned(b, { ...claims, pointers });
    };
    // The record drops a prior just before the host writes its negation. A nested ingest during
    // that write can then negate the priors that still wait, and none is negated twice.
    const negateLive = (key: string, priors: readonly string[]): void => {
      for (const prior of priors) {
        const bucket = b.liveEmissions.get(key);
        const at = bucket?.indexOf(prior) ?? -1;
        if (at < 0) continue;
        bucket!.splice(at, 1);
        out.push(...negate(prior));
      }
    };
    if (b.spec.emit === "supersede") {
      // Wholesale supersession: negate every live emission before emitting anew (G4).
      for (const [key, priors] of [...b.liveEmissions].map(([k, v]) => [k, [...v]] as const)) {
        negateLive(key, priors);
      }
    }
    const keyed = typeof b.spec.emit === "object" ? b.spec.emit.keyed : undefined;
    for (const substantive of output) {
      const claims = claimsFrom(b.spec, b.author, substantive, from);
      const signed = signClaims(claims, b.seedHex);
      const key = keyOf(signed.claims, keyed);
      // Per-subject supersession: negate only the same-key priors; an empty key appends (G4).
      if (keyed !== undefined && key !== "") {
        negateLive(key, [...(b.liveEmissions.get(key) ?? [])]);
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
  // Exactly one rhizomatic.derived.from pointer (SPEC-7 §4).
  const fromPtrs = emitted.claims.pointers.filter((p) => p.role === `${VOCAB_PREFIX}.derived.from`);
  if (fromPtrs.length !== 1) return false;
  const fromPtr = fromPtrs[0]!;
  let bytes: Uint8Array;
  try {
    bytes = encode(hviewToCbor(view));
  } catch {
    return false;
  }
  if (viewHex !== bytesToHex(bytes)) return false;
  const from = contentAddress(bytes);
  if (fromPtr.target.kind !== "primitive" || fromPtr.target.value !== from) return false;
  // Re-derive ids: the replayed claims must content-address to the emitted delta's id.
  const ids = ownOutput(fn(view, root)).map((substantive) =>
    computeId(claimsFrom(spec, emitted.claims.author, substantive, from)),
  );
  return ids.includes(emitted.id);
}
