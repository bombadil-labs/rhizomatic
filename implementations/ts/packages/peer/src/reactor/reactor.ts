// The reactor core (SPEC-4 §2-3, ERRATA-4): ingest -> validate -> persist -> index. The log is
// the truth; the four core indexes are derived and reconstructible. Materializations arrive in
// M2.2; this layer guarantees idempotence and order-convergence.

import { evalTerm, type EvalResult, type Term } from "rhizomatic-algebra";
import { termContainsInView } from "rhizomatic-algebra/internal";
import { array, encode } from "rhizomatic-algebra";
import { compareUtf8 } from "rhizomatic-algebra/internal";
import { bytesToHex } from "rhizomatic-algebra/internal";
import { hvEntryToCbor } from "rhizomatic-algebra/internal";
import { hviewCanonicalHex, type HView } from "rhizomatic-algebra";
import { collectRefs } from "rhizomatic-algebra";
import { comparePrimitives, type Pred, type ValMatch } from "rhizomatic-algebra";
import { type Bindings } from "rhizomatic-algebra/internal";
import {
  anchorAnalysis,
  evalAnchored,
  type Admits,
  type AnchoredRead,
  type ScopeReads,
} from "rhizomatic-algebra";
import { viewCanonicalHex } from "rhizomatic-algebra";
import type { SchemaRegistry } from "rhizomatic-algebra";
import { negationWitnesses as witnessesOver, type Suppression } from "rhizomatic-algebra";
export type { Suppression } from "rhizomatic-algebra";
import { DeltaSet } from "rhizomatic-algebra";
import { holdChecked } from "rhizomatic-algebra/internal";
import type { DeltaSource } from "rhizomatic-algebra";
import { VOCAB_PREFIX } from "rhizomatic-algebra";
import { memberIdsOf } from "rhizomatic-algebra/internal";
export { manifestMemberIds } from "rhizomatic-algebra";
import { idOfOwn } from "rhizomatic-algebra/internal";
import { ownDelta, ownField } from "rhizomatic-algebra/internal";
import { verifyOwnCanonicalDelta, verifyOwnDelta } from "rhizomatic-algebra/internal";
import type { Delta, Primitive } from "rhizomatic-algebra";

// A change event carries: root, affected property paths, responsible delta ids, new content
// hash (SPEC-4 §5).
export interface MaterializationChange {
  readonly materialization: string;
  readonly root: string;
  readonly changedProps: readonly string[];
  readonly responsibleDeltaIds: readonly string[];
  readonly newHex: string;
}

interface Materialization {
  readonly name: string;
  readonly term: Term;
  readonly roots: readonly string[];
  readonly registry: SchemaRegistry | undefined;
  readonly rootAnchored: boolean;
  readonly lowerTerm:
    | ((term: Term, input: DeltaSet, now: number, registry?: SchemaRegistry) => LoweredProgram)
    | undefined;
  now: number;
  readonly views: Map<string, HView>;
  readonly hexes: Map<string, string>;
  readonly propHexes: Map<string, Map<string, string>>;
  // Per root: the anchored scope of its last refresh, or BROAD when that program was unanchored.
  readonly supportEntities: Map<string, Set<string> | typeof BROAD>;
  evalCount: number;
}

const BROAD = Symbol("broad dispatch");

/**
 * What a host's lowering returns. `deps` names every entity whose deltas can change the lowering
 * (SPEC-17 §6). With it, an anchored program dispatches by its scope plus those entities; without
 * it, the reactor cannot see what the lowering read, and the program dispatches broadly.
 */
export interface LoweredProgram {
  readonly term: Term;
  readonly registry?: SchemaRegistry;
  readonly deps?: readonly string[];
}

/** What `Reactor.legacyHoldings` reads. Each listing is O(surface). */
export interface LegacyHoldings {
  /** A copy of every held delta. */
  set(): DeltaSet;
  /** Every held delta in arrival order. */
  arrivals(): readonly Delta[];
  /** The digest of the held set. */
  digest(): string;
}

export type IngestResult =
  | { readonly status: "accepted" }
  | { readonly status: "duplicate" }
  | { readonly status: "rejected"; readonly reason: string };

interface BoundaryNode {
  readonly at: number;
  readonly left?: BoundaryNode;
  readonly right?: BoundaryNode;
  readonly height: number;
}

const height = (node: BoundaryNode | undefined): number => node?.height ?? 0;
const boundaryNode = (at: number, left?: BoundaryNode, right?: BoundaryNode): BoundaryNode => ({
  at,
  ...(left === undefined ? {} : { left }),
  ...(right === undefined ? {} : { right }),
  height: 1 + Math.max(height(left), height(right)),
});
function rotateRight(node: BoundaryNode): BoundaryNode {
  const left = node.left!;
  return boundaryNode(left.at, left.left, boundaryNode(node.at, left.right, node.right));
}
function rotateLeft(node: BoundaryNode): BoundaryNode {
  const right = node.right!;
  return boundaryNode(right.at, boundaryNode(node.at, node.left, right.left), right.right);
}
function insertBoundary(node: BoundaryNode | undefined, at: number): BoundaryNode {
  if (node === undefined) return boundaryNode(at);
  if (at === node.at) return node;
  const updated =
    at < node.at
      ? boundaryNode(node.at, insertBoundary(node.left, at), node.right)
      : boundaryNode(node.at, node.left, insertBoundary(node.right, at));
  const balance = height(updated.left) - height(updated.right);
  if (balance > 1) {
    return rotateRight(
      at > updated.left!.at
        ? boundaryNode(updated.at, rotateLeft(updated.left!), updated.right)
        : updated,
    );
  }
  if (balance < -1) {
    return rotateLeft(
      at < updated.right!.at
        ? boundaryNode(updated.at, updated.left, rotateRight(updated.right!))
        : updated,
    );
  }
  return updated;
}
function boundaryAfter(node: BoundaryNode | undefined, now: number): number | undefined {
  let next: number | undefined;
  while (node !== undefined) {
    if (node.at > now) {
      next = node.at;
      node = node.left;
    } else {
      node = node.right;
    }
  }
  return next;
}

const reasonOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// Why the reactor refuses an own copy (`ownDelta`), or undefined: its claims must be valid, a
// present signature must verify, and its id must recompute (P6). It makes no second copy. Unsigned
// deltas remain legal at L1 (D9).
//
// An offered delta needs the whole rule of SPEC-1 §5: a `sig` or an author key in upper-case hex
// does not verify (ERRATA D19). Anyone can write such a copy of a signed delta, with the same id.
// If it took the id, the true delta would be a duplicate, and the arrival order would decide what
// the reactor holds (SPEC-4 §2).
function refusal(own: Delta, verify: typeof verifyOwnDelta): string | undefined {
  let id: string;
  try {
    id = idOfOwn(own.claims);
  } catch (e) {
    return reasonOf(e);
  }
  if (ownField(own, "sig") !== undefined && verify(own, id) !== "verified")
    return "signature does not verify";
  if (id !== own.id) return `delta id ${own.id} does not match its claims (content addressing, P6)`;
  return undefined;
}

// Set by the class below: installs rows that the host already holds.
let install: (reactor: Reactor, rows: Iterable<Delta>) => IngestResult;

/**
 * Installs rows that the host already holds, such as the members of an opened journal's set. It
 * checks them as `ingestBatch` does, with one difference: it takes a `sig` or an author key in
 * upper-case hex, because an old journal can hold one and must still open (SPEC-1 ERRATA D19). The
 * package root does not export it. An offered delta never comes this way.
 */
export function holdRows(reactor: Reactor, rows: Iterable<Delta>): IngestResult {
  return install(reactor, rows);
}

export class Reactor implements DeltaSource {
  static {
    install = (reactor, rows) => reactor.installAll(rows, verifyOwnDelta);
  }

  // The append-only log in arrival order (v0: in-memory; the log is still the truth — V2).
  private readonly log: Delta[] = [];
  private readonly set = new DeltaSet();
  // target index: EntityId -> delta ids whose pointers target that entity (SPEC-4 §3)
  private readonly targetIndex = new Map<string, Set<string>>();
  // negation index: delta id -> ids of negations targeting it (SPEC-4 §3)
  private readonly negationIndex = new Map<string, Set<string>>();
  private readonly materializations = new Map<string, Materialization>();
  private validityBoundaries: BoundaryNode | undefined;
  private membershipRevision = 0;
  // value index: role -> canonical primitive key -> { value, ids } (V1: keyed by role)
  private readonly valueIndex = new Map<
    string,
    Map<string, { value: Primitive; ids: Set<string> }>
  >();

  // Validate -> persist -> index. Idempotent by id; rejected deltas leave no trace (V3). A delta
  // is checked before its id is looked up, so only a valid copy of a held delta is a duplicate.
  // The reactor reads only the own copy of the delta (`ownDelta`), which the set holds.
  ingest(given: Delta): IngestResult {
    let delta: Delta;
    try {
      delta = ownDelta(given);
    } catch (e) {
      return { status: "rejected", reason: reasonOf(e) };
    }
    const reason = refusal(delta, verifyOwnCanonicalDelta);
    if (reason !== undefined) return { status: "rejected", reason };
    if (this.set.has(delta.id)) return { status: "duplicate" };
    holdChecked(this.set, delta);
    this.log.push(delta);
    this.index(delta);
    this.membershipRevision += 1;
    for (const cb of this.rawSubscribers) cb(delta);
    this.lastChanges = this.dispatchAndUpdate([delta]);
    return { status: "accepted" };
  }

  private index(delta: Delta): void {
    this.validityBoundaries = insertBoundary(this.validityBoundaries, delta.claims.validFrom);
    const validUntil = ownField(delta.claims, "validUntil");
    if (validUntil !== undefined) {
      this.validityBoundaries = insertBoundary(this.validityBoundaries, validUntil);
    }
    for (const ptr of delta.claims.pointers) {
      switch (ptr.target.kind) {
        case "entity": {
          const id = ptr.target.entity.id;
          let bucket = this.targetIndex.get(id);
          if (bucket === undefined) {
            bucket = new Set();
            this.targetIndex.set(id, bucket);
          }
          bucket.add(delta.id);
          break;
        }
        case "delta": {
          if (ptr.role === "negates") {
            const target = ptr.target.deltaRef.delta;
            let bucket = this.negationIndex.get(target);
            if (bucket === undefined) {
              bucket = new Set();
              this.negationIndex.set(target, bucket);
            }
            bucket.add(delta.id);
          }
          break;
        }
        case "primitive": {
          let roleBucket = this.valueIndex.get(ptr.role);
          if (roleBucket === undefined) {
            roleBucket = new Map();
            this.valueIndex.set(ptr.role, roleBucket);
          }
          const key = viewCanonicalHex(ptr.target.value);
          let entry = roleBucket.get(key);
          if (entry === undefined) {
            entry = { value: ptr.target.value, ids: new Set() };
            roleBucket.set(key, entry);
          }
          entry.ids.add(delta.id);
          break;
        }
        case "bytes":
          break; // bytes are invisible to value predicates (SPEC-2 §3) — not value-indexed
      }
    }
  }

  // --- queries over the core indexes (sorted ids — canonical enumeration order) ---

  byTarget(entityId: string): string[] {
    return [...(this.targetIndex.get(entityId) ?? [])].sort();
  }

  negationsOf(deltaId: string): string[] {
    return [...(this.negationIndex.get(deltaId) ?? [])].sort();
  }

  /**
   * Effective direct negations of each target at a caller-supplied time. The returned reader
   * memoizes chain walks and clears its memo after an accepted ingest. Build a new reader if the
   * caller's suppression policy changes. A target must be held, but its own validity is a
   * separate question: history readers can ask about an expired target. The suppression
   * callback must not invoke this reader recursively; compute a trust set in a prior pass.
   */
  negationWitnesses(now: number, suppression: Suppression): (id: string) => readonly Delta[] {
    // The membership revision is the reader's epoch: it drops its memo at any step of a walk
    // that finds the revision moved, also when a suppression callback ingested.
    return witnessesOver(this, now, suppression, () => this.membershipRevision);
  }

  /** A memoized yes/no form of negationWitnesses for repeated checks in one read. */
  negationPredicate(now: number, suppression: Suppression): (id: string) => boolean {
    const witnesses = this.negationWitnesses(now, suppression);
    return (id) => witnesses(id).length > 0;
  }

  // Range/equality queries over primitive payloads filed under a role (V1; ValMatch per SPEC-2 §3).
  byValue(role: string, match: (v: Primitive) => boolean): string[] {
    const bucket = this.valueIndex.get(role);
    if (bucket === undefined) return [];
    const out: string[] = [];
    for (const { value, ids } of bucket.values()) {
      if (match(value)) out.push(...ids);
    }
    return out.sort();
  }

  byValueBetween(role: string, lo: Primitive, hi: Primitive): string[] {
    return this.byValue(
      role,
      (v) => comparePrimitives(v, lo) >= 0 && comparePrimitives(v, hi) <= 0,
    );
  }

  // --- the log and the set ---

  get size(): number {
    return this.set.size;
  }

  /**
   * The membership counter. Equal values from one reactor mean the same membership. It starts
   * at 0 and rises by exactly one for each `ingest`, `ingestBatch` or `ingestBundle` call that
   * adds at least one member, whatever the number of deltas the call added. Nothing else moves
   * it: not a call that adds no member (`duplicate`, `rejected`), not time, not a refresh, not a
   * registration. Inside a call it rises after every new member is indexed and before any
   * subscriber runs. A subscriber that throws makes the call throw and not answer `accepted`;
   * the members are held by then and the counter has risen.
   *
   * The value is comparable only within one reactor object: two reactors that hold the same
   * deltas can report different values. It is not a store `Revision` (SPEC-18).
   */
  get revision(): number {
    return this.membershipRevision;
  }

  has(id: string): boolean {
    return this.set.has(id);
  }

  get(id: string): Delta | undefined {
    return this.set.get(id);
  }

  // --- the delta source (SPEC-17 §3): index reads, never a scan of the set ---

  // Each id once, ascending by UTF-8 bytes: the source's order contract. The indexes keep
  // arrival order, so each call sorts its own answer.

  targets(entityId: string): readonly string[] {
    return [...(this.targetIndex.get(entityId) ?? [])].sort(compareUtf8);
  }

  negators(deltaId: string): readonly string[] {
    return [...(this.negationIndex.get(deltaId) ?? [])].sort(compareUtf8);
  }

  subset(ids: Iterable<string>): DeltaSet {
    return this.set.subset(ids);
  }

  // Scope computation sorts its own answer, so the reactor's anchored reads take the index
  // buckets as they are and skip the sort above. Nothing else may read this.
  private readonly unsorted: ScopeReads = {
    get: (id) => this.set.get(id),
    targets: (entityId) => this.targetIndex.get(entityId) ?? [],
    negators: (deltaId) => this.negationIndex.get(deltaId) ?? [],
    subset: (ids) => this.set.subset(ids),
  };

  // An anchored read (SPEC-17 §6): the same answer as `eval`, at the cost of the read's scope.
  evalAnchored(
    term: Term,
    now: number,
    root: string,
    registry?: SchemaRegistry,
    bindings?: Bindings,
    admits?: Admits,
  ): AnchoredRead {
    return evalAnchored(term, this.unsorted, now, root, registry, bindings, admits);
  }

  // Arrival order — a transport artifact, never consulted by evaluation (SPEC-4 §2).
  /**
   * @deprecated A whole-set listing. A store keeps one arrival record per held delta: read them
   * with `Snapshot.arrivals`, or list the peer with `PeerExporter.ids` (SPEC-18 §4.7.6). Stays on
   * the memory reactor until Loam moves to a store (slice 5).
   */
  arrivalLog(): readonly Delta[] {
    return this.log;
  }

  /**
   * @deprecated A digest of the whole set. A store has no digest yet (SPEC-18 §4.7.6, a later
   * slice); until then use `collectDeltaSet(peerExporter).digest()`, which says it is O(surface).
   */
  digest(): string {
    return this.set.digest();
  }

  /**
   * @deprecated A copy of the whole set. Read a scope with `readAnchored` or `fetchScope` over a
   * store snapshot; list everything with `collectDeltaSet(peerExporter)` (SPEC-18 §4.7.6).
   */
  snapshot(): DeltaSet {
    return DeltaSet.from(this.set);
  }

  // Batch evaluation over the current set — the oracle hookup (SPEC-4 §1). Read-your-writes
  // holds trivially: ingest is synchronous, so an accepted delta is visible immediately (§6).
  /**
   * @deprecated A whole-set evaluation with no flag to say so. Use `evalAnchored` for an anchored
   * term, or `readAnchored` over a store; use `readFullSurface`, the explicit full-surface read
   * of SPEC-18 §6.6, when a term has no anchor.
   */
  eval(term: Term, now: number, root?: string, registry?: SchemaRegistry): EvalResult {
    return evalTerm(term, this.set, now, root, registry);
  }

  /**
   * The whole held set. Each call reads the reactor as it is then.
   *
   * @deprecated Whole-set access, kept only for the legacy in-memory `Peer` of
   * `federation/peer.ts` and its HTTP binding, which sync by listing everything. It goes when they
   * move to a store (slice 5). New callers use the store path: list with `PeerExporter.ids` or
   * `collectDeltaSet(peerExporter)`, and read a scope with `readAnchored` (SPEC-18 §4.7.6).
   */
  legacyHoldings(): LegacyHoldings {
    return {
      set: () => DeltaSet.from(this.set),
      arrivals: () => this.log,
      digest: () => this.set.digest(),
    };
  }

  // --- materializations (SPEC-4 §4, ERRATA-4 V5) ---

  private lastChanges: MaterializationChange[] = [];

  // Register a live materialization: an HView-sort term (a function of $root) kept
  // incrementally equal to batch evaluation at each root (SPEC-4 §1).
  register(
    name: string,
    term: Term,
    roots: readonly string[],
    now: number,
    registry?: SchemaRegistry,
    lowerTerm?: (
      term: Term,
      input: DeltaSet,
      now: number,
      registry?: SchemaRegistry,
    ) => LoweredProgram,
  ): void {
    if (!Number.isFinite(now)) throw new Error("now must be a finite number");
    if (this.materializations.has(name)) throw new Error(`duplicate materialization: ${name}`);
    const mat: Materialization = {
      name,
      term,
      roots: [...roots],
      registry,
      // A lowered program's support also needs the lowering's own dependencies; each refresh
      // learns them from the hook, or falls back to broad dispatch.
      rootAnchored: anchorAnalysis(term, registry).anchored,
      lowerTerm,
      now,
      views: new Map(),
      hexes: new Map(),
      propHexes: new Map(),
      supportEntities: new Map(),
      evalCount: 0,
    };
    for (const root of mat.roots) void this.refresh(mat, root);
    this.materializations.set(name, mat);
  }

  materializedHex(name: string, root: string): string | undefined {
    return this.materializations.get(name)?.hexes.get(root);
  }

  materializedView(name: string, root: string): HView | undefined {
    return this.materializations.get(name)?.views.get(root);
  }

  evalCountOf(name: string): number {
    return this.materializations.get(name)?.evalCount ?? 0;
  }

  changesFromLastIngest(): readonly MaterializationChange[] {
    return this.lastChanges;
  }

  // Advance maintained views using a caller-supplied instant. The host schedules this at the
  // next boundary; no clock is read inside the reactor. Empty responsible ids mean time alone
  // changed the surface.
  advanceTime(now: number): readonly MaterializationChange[] {
    if (!Number.isFinite(now)) throw new Error("now must be a finite number");
    const changes: MaterializationChange[] = [];
    for (const mat of this.materializations.values()) {
      if (mat.now === now) continue;
      // Between boundaries the effective set is identical; keep the clock current for ingest.
      const nextBoundary = boundaryAfter(this.validityBoundaries, Math.min(mat.now, now));
      const crossedBoundary = nextBoundary !== undefined && nextBoundary <= Math.max(mat.now, now);
      mat.now = now;
      if (!crossedBoundary) continue;
      for (const root of mat.roots) {
        const changedProps = this.refresh(mat, root);
        if (changedProps !== undefined) {
          changes.push({
            materialization: mat.name,
            root,
            changedProps,
            responsibleDeltaIds: [],
            newHex: mat.hexes.get(root)!,
          });
        }
      }
    }
    this.lastChanges = changes;
    for (const c of changes) {
      for (const cb of this.matSubscribers.get(c.materialization) ?? []) cb(c);
    }
    return changes;
  }

  /**
   * Re-evaluate every current materialization when a caller-supplied lowering dependency changes
   * outside this reactor. Unlike advanceTime, this also runs at the same time and without a local
   * validity boundary. Changed views notify existing subscribers; unchanged views stay silent.
   * Empty responsibleDeltaIds means no delta in this reactor caused the refresh.
   */
  refreshAll(now: number): readonly MaterializationChange[] {
    if (!Number.isFinite(now)) throw new Error("now must be a finite number");
    const changes: MaterializationChange[] = [];
    for (const mat of this.materializations.values()) {
      mat.now = now;
      for (const root of mat.roots) {
        const changedProps = this.refresh(mat, root);
        if (changedProps !== undefined) {
          changes.push({
            materialization: mat.name,
            root,
            changedProps,
            responsibleDeltaIds: [],
            newHex: mat.hexes.get(root)!,
          });
        }
      }
    }
    this.lastChanges = changes;
    for (const c of changes) {
      for (const cb of this.matSubscribers.get(c.materialization) ?? []) cb(c);
    }
    return changes;
  }

  nextValidityBoundary(now: number): number | undefined {
    if (!Number.isFinite(now)) throw new Error("now must be a finite number");
    return boundaryAfter(this.validityBoundaries, now);
  }

  private refresh(mat: Materialization, root: string): string[] | undefined {
    const lowered = mat.lowerTerm?.(mat.term, this.set, mat.now, mat.registry);
    const program = lowered ?? { term: mat.term, registry: mat.registry };
    // An anchored program refreshes over its own scope, and that scope is exactly what a later
    // delta must touch to change this root (SPEC-17 §6). Anything else reads the whole set and
    // dispatches broadly.
    let result: EvalResult;
    let support: Set<string> | typeof BROAD;
    if (anchorAnalysis(program.term, program.registry).anchored) {
      const read = evalAnchored(program.term, this.unsorted, mat.now, root, program.registry);
      result = read.result;
      support =
        lowered === undefined
          ? new Set(read.scope)
          : lowered.deps === undefined
            ? BROAD
            : new Set([...read.scope, ...lowered.deps]);
    } else {
      result = evalTerm(program.term, this.set, mat.now, root, program.registry);
      support = BROAD;
    }
    if (result.sort !== "hview") throw new Error("materialized terms must be HView-sort");
    mat.evalCount += 1;
    const hex = hviewCanonicalHex(result.hview);
    const changed = mat.hexes.get(root) !== hex;
    const newPropHexes = propHexesOf(result.hview);
    const changedProps = changed
      ? diffProps(mat.propHexes.get(root) ?? new Map(), newPropHexes)
      : undefined;
    mat.views.set(root, result.hview);
    mat.hexes.set(root, hex);
    mat.propHexes.set(root, newPropHexes);
    mat.supportEntities.set(root, support);
    return changedProps;
  }

  // Sound dispatch (V5): over-match allowed, under-match forbidden.
  private dispatchAndUpdate(deltas: readonly Delta[]): MaterializationChange[] {
    const responsible = deltas.map((d) => d.id);
    const changes: MaterializationChange[] = [];
    for (const mat of this.materializations.values()) {
      for (const root of mat.roots) {
        if (!deltas.some((d) => this.affects(d, mat, root))) continue;
        const changedProps = this.refresh(mat, root);
        if (changedProps !== undefined) {
          changes.push({
            materialization: mat.name,
            root,
            changedProps,
            responsibleDeltaIds: responsible,
            newHex: mat.hexes.get(root)!,
          });
        }
      }
    }
    for (const c of changes) {
      for (const cb of this.matSubscribers.get(c.materialization) ?? []) cb(c);
    }
    return changes;
  }

  private affects(delta: Delta, mat: Materialization, root: string): boolean {
    if (!mat.rootAnchored) return true; // broad dispatch for non-anchored terms (V5)
    const support = mat.supportEntities.get(root) ?? new Set([root]);
    if (support === BROAD) return true;
    if (this.targetsSupport(delta, support)) return true;
    // negation chains: walk each negates target downward toward base data (V5). One memo serves
    // the one question of this walk, so a delta that many paths share costs one visit per depth.
    const cleared = new Map<string, number>();
    for (const ptr of delta.claims.pointers) {
      if (ptr.role !== "negates" || ptr.target.kind !== "delta") continue;
      if (this.chainTouchesSupport(ptr.target.deltaRef.delta, support, 0, cleared)) return true;
    }
    return false;
  }

  private targetsSupport(delta: Delta, support: ReadonlySet<string>): boolean {
    return delta.claims.pointers.some(
      (p) => p.target.kind === "entity" && support.has(p.target.entity.id),
    );
  }

  // `cleared` maps a delta to the greatest depth at which its chain was found clear of the support.
  // The answer can only turn from false to true as the depth grows (the guard below), so a clear
  // delta stays clear at that depth or less. A deeper visit walks it again. So each delta is
  // walked at most 65 times, and the answer is the one that a walk with no memo gives.
  private chainTouchesSupport(
    id: string,
    support: ReadonlySet<string>,
    depth: number,
    cleared: Map<string, number>,
  ): boolean {
    if (depth > 64) return true; // adversarial-depth guard: over-match rather than recurse forever
    const clearAt = cleared.get(id);
    if (clearAt !== undefined && clearAt >= depth) return false;
    const target = this.set.get(id);
    if (target === undefined) return false; // unknown target: nothing materialized depends on it
    if (this.targetsSupport(target, support)) return true;
    for (const ptr of target.claims.pointers) {
      if (ptr.role !== "negates" || ptr.target.kind !== "delta") continue;
      if (this.chainTouchesSupport(ptr.target.deltaRef.delta, support, depth + 1, cleared)) {
        return true;
      }
    }
    cleared.set(id, depth);
    return false;
  }

  // --- subscriptions (SPEC-4 §5) ---

  private readonly rawSubscribers: Array<(d: Delta) => void> = [];
  private readonly matSubscribers = new Map<string, Array<(c: MaterializationChange) => void>>();

  // The raw stream: every accepted delta (federation relays, audit, mirrors).
  subscribeRaw(cb: (delta: Delta) => void): void {
    this.rawSubscribers.push(cb);
  }

  // Change events on a registered materialization's HyperViews.
  subscribe(materialization: string, cb: (change: MaterializationChange) => void): void {
    const list = this.matSubscribers.get(materialization);
    if (list === undefined) this.matSubscribers.set(materialization, [cb]);
    else list.push(cb);
  }

  // --- atomic batch ingestion (SPEC-1 §9, SPEC-4 §6) ---

  /**
   * Install a peer admission decision as one reactor update (SPEC-6 vNext §2 step 6).
   * The peer must choose its final set and coordinate this in-memory update with its
   * durable admission transaction. This method still verifies every offered delta, including
   * duplicates. It does not make a signed bundle; the peer enforces unsigned-member coverage.
   */
  ingestBatch(deltas: readonly Delta[]): IngestResult {
    return this.installAll(deltas, verifyOwnCanonicalDelta);
  }

  private installAll(deltas: Iterable<Delta>, verify: typeof verifyOwnDelta): IngestResult {
    const fresh: Delta[] = [];
    const seen = new Set<string>();
    let owned: Delta[];
    try {
      owned = Array.from(deltas, (d) => ownDelta(d));
    } catch (e) {
      return { status: "rejected", reason: `batch member: ${reasonOf(e)}` };
    }
    for (const d of owned) {
      const reason = refusal(d, verify);
      if (reason !== undefined)
        return { status: "rejected", reason: `batch member ${d.id}: ${reason}` };
      if (this.set.has(d.id) || seen.has(d.id)) continue;
      seen.add(d.id);
      fresh.push(d);
    }
    if (fresh.length === 0) return { status: "duplicate" };
    for (const d of fresh) {
      holdChecked(this.set, d);
      this.log.push(d);
      this.index(d);
    }
    this.membershipRevision += 1;
    for (const d of fresh) for (const cb of this.rawSubscribers) cb(d);
    this.lastChanges = this.dispatchAndUpdate(fresh);
    return { status: "accepted" };
  }

  // Manifest-keyed atomic ingestion: validate everything first; all members become visible to
  // dispatch in one step, or none do. The transaction vocabulary supplies the batch boundary;
  // the reactor supplies the courtesy.
  ingestBundle(givenManifest: Delta, givenMembers: readonly Delta[]): IngestResult {
    let manifest: Delta;
    let members: Delta[];
    try {
      members = Array.from(givenMembers, (d) => ownDelta(d));
      manifest = ownDelta(givenManifest);
    } catch (e) {
      return { status: "rejected", reason: `bundle member: ${reasonOf(e)}` };
    }
    // Validate all before admitting any (atomic acceptance), and before any id is looked up.
    for (const d of [...members, manifest]) {
      const reason = refusal(d, verifyOwnCanonicalDelta);
      if (reason !== undefined)
        return { status: "rejected", reason: `bundle member ${d.id}: ${reason}` };
    }
    // The manifest must commit to every supplied member by content address (SPEC-1 §9).
    const committed = new Set(memberIdsOf(manifest));
    for (const m of members) {
      if (!committed.has(m.id)) {
        return { status: "rejected", reason: `member ${m.id} is not claimed by the manifest` };
      }
    }
    const fresh = [...members, manifest].filter((d) => !this.set.has(d.id));
    if (fresh.length === 0) return { status: "duplicate" };
    for (const d of fresh) {
      holdChecked(this.set, d);
      this.log.push(d);
      this.index(d);
    }
    // Existing negation readers memoize membership; one accepted bundle is one revision.
    this.membershipRevision += 1;
    // Publish only after every member is indexed, so a subscriber sees the atomic bundle.
    for (const d of fresh) for (const cb of this.rawSubscribers) cb(d);
    this.lastChanges = this.dispatchAndUpdate(fresh);
    return { status: "accepted" };
  }

  // Completeness is verifiable, not enforced (SPEC-1 §9): a hash check.
  holdsAllMembers(manifestId: string): boolean {
    const manifest = this.set.get(manifestId);
    if (manifest === undefined) return false;
    return memberIdsOf(manifest).every((id) => this.set.has(id));
  }
}

// --- the rdb.txn vocabulary (SPEC-1 §9) ---

export function makeManifestClaims(
  author: string,
  timestamp: number,
  memberIds: readonly string[],
  options?: { readonly prior?: string; readonly intent?: string },
): import("rhizomatic-algebra").Claims {
  const pointers: import("rhizomatic-algebra").Pointer[] = memberIds.map((id) => ({
    role: `${VOCAB_PREFIX}.txn.member`,
    target: { kind: "delta", deltaRef: { delta: id } },
  }));
  if (options?.prior !== undefined) {
    pointers.push({
      role: `${VOCAB_PREFIX}.txn.prior`,
      target: { kind: "delta", deltaRef: { delta: options.prior } },
    });
  }
  if (options?.intent !== undefined) {
    pointers.push({
      role: `${VOCAB_PREFIX}.txn.intent`,
      target: { kind: "primitive", value: options.intent },
    });
  }
  return { timestamp, validFrom: timestamp, author, pointers };
}

// Per-property canonical hexes, for change-path diffing (SPEC-4 §5).
function propHexesOf(h: HView): Map<string, string> {
  const out = new Map<string, string>();
  for (const [prop, entries] of h.props) {
    out.set(prop, bytesToHex(encode(array(entries.map(hvEntryToCbor)))));
  }
  return out;
}

function diffProps(before: Map<string, string>, after: Map<string, string>): string[] {
  const changed = new Set<string>();
  for (const [prop, hex] of after) if (before.get(prop) !== hex) changed.add(prop);
  for (const prop of before.keys()) if (!after.has(prop)) changed.add(prop);
  return [...changed].sort();
}

// Does this predicate conjunctively REQUIRE a pointer at $root? (V5 anchoring analyzer)
function predRequiresRoot(pred: Pred): boolean {
  switch (pred.kind) {
    case "hasPointer":
      return pred.ppred.targetEntity?.kind === "root";
    case "and":
      return predRequiresRoot(pred.left) || predRequiresRoot(pred.right);
    case "or":
      return predRequiresRoot(pred.left) && predRequiresRoot(pred.right);
    default:
      return false;
  }
}

// Does every group in this pipeline sit above a root-requiring select?
function pipelineAnchored(t: Term): boolean {
  switch (t.kind) {
    case "input":
      return false;
    case "select":
      return predRequiresRoot(t.pred) || pipelineAnchored(t.of);
    case "mask":
      return pipelineAnchored(t.of);
    case "union":
      return pipelineAnchored(t.left) && pipelineAnchored(t.right);
    default:
      return false;
  }
}

function termAnchored(t: Term): boolean {
  switch (t.kind) {
    case "group":
      return pipelineAnchored(t.of);
    case "prune":
    case "expand":
    case "resolve":
      return termAnchored(t.of);
    case "fix":
      return true; // anchoring of the referenced schema is checked via the registry walk below
    default:
      return false;
  }
}

// Root anchoring across the term and every transitively referenced schema body (V5). Dispatch now
// uses `anchorAnalysis` (SPEC-17), which is sound and more precise; this analyzer stays exported.
// A reflective term (SPEC-2 §3.1) is never root-anchored: its reflected set may change with any
// ingest, so it takes the broad-dispatch path (SPEC-4 §4.1, correctness first).
export function isRootAnchored(term: Term, registry: SchemaRegistry | undefined): boolean {
  if (!termAnchored(term) || termContainsInView(term)) return false;
  const seen = new Set<string>();
  const queue = [...collectRefs(term)];
  while (queue.length > 0) {
    const ref = queue.pop()!;
    const key = ref.kind === "name" ? `n:${ref.name}` : `h:${ref.hash}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const schema = registry?.resolve(ref);
    if (schema === undefined) return false; // unresolvable: be conservative, dispatch broadly
    if (!termAnchored(schema.body) || termContainsInView(schema.body)) return false;
    queue.push(...collectRefs(schema.body));
  }
  return true;
}

// Re-export for tests that need a ValMatch-shaped probe without re-deriving it.
export type { ValMatch };
