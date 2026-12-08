# SPEC-18 proposal: the store

**Status:** Proposal. Drafted 2026-10-15 (issue #75). Myk settled every open design question on
2026-11-09; §12 records each answer. This document is the working contract until its parts are
promoted into `spec/04-reactor.md`, `spec/06-peer-admission.PROPOSAL.md` and a store chapter
with shared vectors. **Order:** all six slices in §10 land before step 7 begins.

**Depends on:** SPEC-1 (content addressing), SPEC-2 (predicates, `ValMatch`), SPEC-4 (reactor),
SPEC-6 vNext (peers, journal, arrival, erasure), SPEC-8 (packs), SPEC-9 (aliases), SPEC-17 (P7,
delta source, scope of a read).

---

## 1. Why

SPEC-4 §3 says "the log *is* the database." Both witnesses keep the log and every index in
memory instead. A durable store is only a backup that is read whole at open.

- Opening a peer costs O(store): every row or journal frame is read and replayed.
- Memory grows with the store, so RAM is the limit on store size.
- Another process's writes are invisible until reopen.
- Erasure recovery, catch-up and federation sync read whole sets.

SPEC-17 made one read cost its footprint, but only because the in-memory indexes exist. P7 also
applies to a peer's whole delta set: **no operation, including open, may cost O(store).**

This proposal does not choose one database. It defines what any store must answer, what it may
optionally answer, and how a host finds out which it is talking to. Implementations specialize.

## 2. What a store serves

Each requirement comes from a rule rhizomatic already has.

| # | Requirement | Source |
|---|---|---|
| R1 | Content-addressed, idempotent union: appending a held id is a no-op; any order converges | SPEC-1, SPEC-4 §2 |
| R2 | The delta source: `get`, `targets(entity)`, `negators(id)` in O(log N + result) | SPEC-17 §3 |
| R3 | The scope of a read, S(E), in a few round trips, not one per delta | SPEC-17 §4, §6 |
| R4 | Value ranges over `(role, primitive)`, ordered, for `ValMatch` | SPEC-2 §3, SPEC-4 §3 |
| R5 | Three time axes. Signed time and validity are fields of the delta (no index needed). Arrival is per-peer testimony and needs an index | SPEC-6 vNext §3 |
| R6 | Peers: one membership set per peer over shared bytes; one writer per peer; head compare-and-set | SPEC-6 vNext §1, §2 |
| R7 | Erasure: physical removal with a proof per storage surface, or an honest `unproven`, declared before data is written | SPEC-6 vNext §1, §2; §4.7.2 |
| R8 | Change: a revision, and the changes between two revisions in O(changes) | SPEC-4 §5 |
| R9 | Maintained views and derived indexes, found by what they depend on | SPEC-4 §4, SPEC-17 §6 |
| R10 | Federation: set reconciliation without a whole-set scan | SPEC-6, step 7 |
| R11 | Platforms: server, browser, embedded, object storage, memory | portability (README) |

**Surface.** Every read runs inside one peer, under one authorization. Its **surface** is the
deltas that peer holds and this reader may see. A peer may be a whole host or a pool many levels
down; each has its own surface. "Full-surface" below means the reader's surface, never the
physical store.

## 3. Design rules

1. **The contract is logical; the layout is free.** As in SPEC-8, the content address is the
   contract. Two stores that answer every operation with the same ids are equivalent, whatever
   their tables, keys or files.
2. **A small required core, plus declared capabilities.** Every store implements the core
   (§4.1–§4.6). Other operations are capabilities (§4.7). A store declares its capabilities in a
   profile (§4.8). A host checks the profile and refuses to start when a capability it needs is
   absent. It never falls back to a scan.
3. **Whole-store operations live on a separate object.** Listing every id, exporting, repacking,
   backup and `fsck` are on an `Exporter` that `openAdmin()` returns. The serving path never
   receives one, except for a declared full-surface read (§6.6).
4. **The boundary is batch-shaped and asynchronous; evaluation stays synchronous.** Handles
   (a peer's store, a snapshot) are owned values: they stay usable after later writes and after
   the peer is opened again, so `snapshot-moved` and `snapshot-released` are run-time refusals in
   every witness. A read
   fetches its scope one round at a time and evaluates in memory between rounds (§4.4). The
   scope is footprint-bounded, so holding it in memory is allowed. The Rust witness uses
   synchronous store traits; the batch shape fits both.
5. **Composition follows from union.** The delta set is a grow-only set, so the union of two
   stores is a store. Tiers, caches, replicas, delegated indexes and multi-peer views are
   compositions (§5.6), not special cases.

## 4. The interface

The shapes below are written in TypeScript. The Rust witness mirrors them as synchronous traits
in its own idiom. Results are sets of delta ids unless stated. "Exact" means the conformance
vectors compare the result byte for byte with the memory reference store (§5.1).

### 4.1 Open and peers

```ts
interface Store {
  readonly profile: StoreProfile;          // §4.8
  createPeer(id: PeerId, options: { erasure: "proven" | "unproven"; appFormat?: string }): Promise<PeerStore>;
  peer(id: PeerId): Promise<PeerStore>;    // opens an existing peer's logical store
  deletePeer(id: PeerId): Promise<DeleteReport>;   // §4.13 reading 144
  openAdmin(): Exporter;                   // whole-store operations, §4.7.6
  close(): Promise<void>;
}
function openStore(url: string, options?: OpenOptions): Promise<Store>;   // §4.10
```

- `createPeer` makes a peer with no holdings. Its erasure posture is a required argument, so it
  is fixed before the first write (§4.7.2). It refuses `posture-refused` when the posture is
  `proven` and the store's erasure class is not, and `peer-exists` when the id is taken.
- `peer` opens an existing peer and refuses `peer-absent`. It never creates one: a peer without a
  declared posture cannot exist.
- `deletePeer` deletes a peer and everything it holds, and keeps the bytes another peer holds
  (§4.13 reading 144).
- **A store owns what it holds; no caller holds a reference into it.** It keeps its own copy of
  every delta, signature and arrival record, holding only the canonical fields of the claims. A
  caller that changes a value after appending it, or a value a read returned, changes nothing in
  the store, for any peer.
- A `PeerStore` exposes `erasure: { posture, storeClass }`, the posture and the store's class
  recorded at creation, and `appFormat`, the application format string given at creation or
  null (§4.13 reading 134).

A store holds the bytes of every delta once. Each peer has its own membership, indexes,
arrivals, journal, revision and change feed (R6). A peer's operations never return another
peer's ids. Opening a peer costs O(1) plus the journal checkpoint and tail (§4.7.3), never
O(holdings).

### 4.2 Snapshots and revisions

```ts
interface PeerStore {
  readonly history: History;               // the identity of this peer's revision history (§4.6)
  readonly appFormat: string | null;       // fixed at creation (§4.13 reading 134)
  read(): Promise<Snapshot>;               // a consistent, repeatable view at one revision
  append(batch: Admission): Promise<AppendResult>;               // §4.5
  purge(ids: readonly Id[]): Promise<PurgeReport>;               // §4.7.2
  changes(from: Revision, to?: Revision): Promise<ChangePage>;   // §4.6: records in (from, to]
}
interface Snapshot {
  readonly revision: Revision;
  readonly history: History;               // the history `revision` belongs to, read with it
  readonly head: Head | null;              // the journal head at this revision
  readonly count: number;                  // how many deltas the peer holds, O(1)
  get(ids: readonly Id[]): Promise<readonly Delta[]>;            // exact, held ids only
  arrivals(ids: readonly Id[]): Promise<readonly ArrivalRecord[]>; // exact, held ids only
  targets(entities: readonly Entity[]): Promise<readonly Id[]>;  // exact, union over entities
  negators(ids: readonly Id[]): Promise<readonly Id[]>;          // exact, direct negators only
  scope(request: ScopeRequest): Promise<ScopeResult>;            // §4.3
  release(): void;
}
```

- A revision is a peer-local value that increases with each committed append or purge that
  changes what a snapshot can observe: the holdings or the head. Two snapshots at the same
  revision answer every operation identically.
- Every list a store returns is ascending by the UTF-8 bytes of the id, with no id twice.
- **Probes.** "Does this peer hold x" and "which of these does it hold" are `get` or `arrivals`
  with those ids. "Does it hold anything" is `count`.
- Every operation on one snapshot sees the same revision. An implementation without native
  read transactions meets this with a check of the peer in each call. After an append it may
  answer as at the snapshot's revision, or fail with `snapshot-moved`. Once the peer has
  released a holding since the snapshot, or has a new history, every call fails with
  `snapshot-moved` (§4.13 reading 130).
- A synchronous implementation MAY also expose the SPEC-17 `DeltaSource` directly.
- `scopeSource(members)` builds a synchronous `DeltaSource` over the members one read has
  fetched (`ScopeResult.deltas`, from one or several rounds). It answers `get`, `targets` and
  `negators` restricted to the fetched set, and each member's arrival record. Code that must
  evaluate synchronously fetches once, then reads this.

**Cost.** `get`, `targets` and `negators` cost O(k × log N + result), where k is the number of
keys asked. No core operation may cost O(N).

### 4.3 The scope query

```ts
type ScopeRequest = {
  anchors: readonly Anchor[];   // §4.7.1: entities, value lookups, derived indexes
  pushdown?: Pushdown;
  exclude?: readonly Id[];      // ids the read already holds (§4.4)
};
```

- Let H be the peer's held set, and Hp the members of H that pass the pushdown selection p.
- Let S(A over D) be SPEC-17's scope generalized to anchors: every delta in D an anchor yields,
  closed under negators in D.
- Let q be the part of p the store reports applied (`ScopeResult.applied`), and Hq the members
  of H that pass q.
- The result R MUST satisfy `S(A over Hp) \ exclude ⊆ R ⊆ S(A over Hq)`. It carries the delta
  bytes and this peer's arrival record for each member of R, so the host needs no second round
  trip.

```ts
type ScopeResult = {
  deltas: readonly VerifiedDelta[];   // R: each delta with this peer's arrival record
  applied: { timestampAtMost: boolean; arrivalAtMost: boolean; excludeIds: boolean };
};
```

**Trim lemma.** S is monotone in the delta set: if D′ ⊆ D then `S(A over D′) ⊆ S(A over D)`.
So a host with a residual selection `a` (anything it did not push down) computes the exact scope
as `S(A over R ∩ a)` in memory, from R and what it already holds. Every negation chain it needs
is already there. Conformance vectors pin this against the memory reference.

A store MAY return more than `S(A over Hp)`. It MUST NOT return less, and it MUST NOT return ids
outside `S(A over Hq)`. That upper bound keeps the cost footprint-bounded, and it is what makes
the trim lemma exact: the host re-applies only what the store did not, so a store that reports a
field applied MUST NOT return a member that fails it. A field is reported applied only when it
was requested.

`exclude` and `Pushdown.excludeIds` differ. `exclude` only lets the store leave ids out of R;
negation chains still run through them. `excludeIds` is a selection: a chain stops at a dropped
id. The host applies its whole selection to the deltas it already holds before it trims.

The lemma needs the deltas the host "already holds" to come from the **same snapshot** as R:
earlier rounds of the same read. Deltas kept from another snapshot can name negations that are no
longer held, or miss ones that arrived since.

**Pushdown.** A selection the store can apply itself:

```ts
type Pushdown = {
  timestampAtMost?: number;     // signed creation time ≤ t (as-of on signed time)
  arrivalAtMost?: ArrivalSeq;   // arrived at or before this sequence (as-of on arrival)
  excludeIds?: readonly Id[];   // a small explicit set, e.g. a read closure
};
```

A store that cannot apply a field ignores it and reports so in `ScopeResult.applied`. The host
applies the rest as a residual selection. Pushdown is an optimization, never a correctness
dependency.

### 4.4 A read: rounds and in-read caches

A read evaluates in rounds (SPEC-17 §6). All rounds of one read run on **one snapshot**, so
nothing a read caches can go stale during the read.

1. **Fetch.** One `scope` call for the anchors not yet fetched, with `exclude` set to the ids
   already held. The fetched set only grows.
2. **Evaluate** synchronously over the fetched set. Expansion that reaches an entity not yet
   fetched adds it to the next round's anchors.
3. Stop when a round adds no anchor. Rounds are at most the expansion depth plus one.

**Evaluation memo.** Each child evaluation is memoized by (program, schema, root). A child is
**final** once every anchor of its whole subtree has been fetched: by the SPEC-17 closure lemma,
its result over the fetched set equals its result over the surface. Only final children enter
the memo. A later round re-assembles the top level and evaluates the children it has not
finished.

**Across reads,** cached results are keyed by revision and invalidated through the change feed
(§4.6). Held views (§4.6, "Held views") are this mechanism in memory; stored views (§4.7.4) keep
it on disk.

**Later, optional:** an *expansion pushdown* capability lets a store follow `expand` roles
itself, so a SQL store can answer a two-level read in one round. It is added only if a benchmark
shows the need.

### 4.5 Write

```ts
type Admission = {
  expectedHead: Head | null;        // journal compare-and-set, SPEC-6 vNext §2
  nextHead: Head;
  frame: Uint8Array | null;         // the canonical journal frame (§4.7.3)
  added: readonly VerifiedDelta[];  // admitted deltas with their arrival records
};
type VerifiedDelta = { delta: Delta; arrival: ArrivalRecord };
type AppendResult =
  | { status: "committed"; revision: Revision; added: readonly Id[] }   // ids newly held
  | { status: "conflict" }
  | { status: "uncertain"; fault: string };
```

**One path for removal.** `purge` (§4.7.2) is the only operation that removes a delta from a
peer that stays. `deletePeer` removes every delta of a peer with the peer, through the purge's
own release (§4.13 reading 144). An earlier draft also carried `erased` on `Admission`; it is not offered. An erasure is two
calls: `append` admits the order, then `purge` removes its targets. Slice 4 decides whether the
journal needs both in one commit, and adds that then.

- An append is atomic per peer. The new head, frame, membership, indexes (including every active
  derived index, §4.7.5), arrivals, holdings digest and one change record become visible
  together, or none of them do.
- It is idempotent by id: an id the peer already holds adds nothing, and keeps its first arrival
  record. A second appearance of an id inside one batch is ignored the same way.
- The store checks that each delta's id recomputes from its claims, and refuses
  `invalid-admission` otherwise. Claims are shared across peers by id, so an unchecked id would
  let one peer's append change what another peer reads. It does not check signatures.
- The store checks each new arrival record: it names its delta, and its sequence is greater than
  every sequence the peer has committed. A refused batch commits nothing.
- A store without the `journal` capability refuses a non-null `frame` with `capability-absent`.
  It still keeps the head and runs the compare-and-set.
- One writer per peer. A head mismatch returns `conflict`. An uncertain commit returns
  `uncertain`. The caller reopens and replans (SPEC-6 vNext §2).
- The store receives deltas that admission has already verified. It stores canonical bytes and
  never re-signs or repairs them.
- The journal peer builds `frame` and `nextHead`; the store only commits them. A host with no
  journal builds an admission from a snapshot with `admissionOf(snapshot, deltas, {at, sender,
  nextHead})` (§4.13 reading 133). The store keeps the peer's last transfer ordinal, and a new
  holding's transfer must pass it (reading 135).

**Cost.** O(Σ|delta| × log N + active derived indexes) for the batch. Nothing in an append may
read the whole set.

### 4.6 Change feed

```ts
type ChangeRecord = {
  revision: Revision;      // the peer's revision after this commit
  head: Head | null;       // the journal head after this commit
  added: readonly Id[];    // ids this peer newly holds at this commit; ascending, unique
  removed: readonly Id[];  // ids this peer stopped holding at this commit; ascending, unique
};
type ChangePage =
  | { status: "ok"; records: readonly ChangeRecord[]; through: Revision }
  | { status: "resync-required"; current: Revision };
```

**Records.**

- Each revision advance of a peer writes exactly one record, and nothing else writes one. A
  head-only append (no new id, the head moves) writes a record with empty `added` and `removed`.
  An append that adds no id and keeps the head, and a purge that releases no held id, write no
  record and advance no revision.
- `removed` lists only the ids that leave this peer's holdings at that commit. A debt that settles
  later (the bytes go after the peer already stopped holding the id) is not a change to this peer
  and is in no record.
- A record carries ids only, never bytes or claims. So a record may name an id the peer has since
  purged (§4.7.2).
- A record never changes once written. One id can be in `removed` of one record and in `added` of
  a later one.
- The record is part of the atomic commit (§4.5): it becomes visible together with the holdings
  and the head. A refused append and a `conflict` write no record.
- Each peer has its own feed. A peer's feed never names an id that peer did not hold. A new peer
  starts with an empty feed whose floor is its first revision.
- **Shape.** A record has exactly the keys `revision`, `head`, `added` and `removed`. An `ok` page
  has exactly `status`, `records` and `through`. A `resync-required` answer has exactly `status`
  and `current`. A store adds no other key: a record never carries bytes.
- **Ownership.** What `changes` returns belongs to the caller. A caller may change the page, its
  list of records, a record, or a record's `added` or `removed` list. No such change alters any
  later answer of the store. This binds every store (§4.1).

**`changes(from, to?)`** answers the records with `from < revision ≤ to`, ascending by revision.

- **The order of the answers.** In this order:
  1. A closed store refuses `store-closed`.
  2. A store whose `changeRetention` is `none` refuses `capability-absent`.
  3. A `from` or `to` that is not an integer from 0 to 2^53 − 1 is refused `invalid-request`.
  4. An explicit `to` below `from` is refused `invalid-request`.
  5. The answer is `resync-required` exactly when `from` is below the floor or above the current
     revision.
  6. Otherwise the answer is `ok`.

  `peer-absent` cannot occur: `changes` is called on a peer handle, and a handle stays valid
  while the store is open (§4.11 reading 23).
- `to` defaults to the current revision. A `to` beyond the current revision is clamped to it. A
  defaulted `to` is never compared with `from`.
- `from` equal to the current revision answers `ok` with no records and `through = from`.
- **Pages.** The store may return a prefix of the range. `through` is the revision the page is
  complete up to: every record in `(from, through]` is in `records`, and `through ≤ to` (clamped).
  When the page holds the whole range, `through` is the clamped `to`. Otherwise `through` is the
  revision of the last record returned, and that is greater than `from`: a page with a record
  pending makes progress. A caller with `through` below the clamped `to` calls again from
  `through`.
- **One answer, one revision.** The clamp of `to` and the records of one answer are read at one
  revision of the peer. A commit between them does not show in that answer.
- **Records appear in revision order.** A record at revision r is visible only when every record
  at or below r is visible. A store open to several writing processes enforces this at commit.
  A sequential runner cannot test it; slice 4 owns its rail.
- **`resync-required`** is a result, not a thrown error, like `conflict`. It carries the current
  revision. A store answers it exactly when `from` is below the floor or above the current
  revision (a cursor from the future), after the checks of the bounds.
- **Retention.** A store MAY drop the oldest records. Its **floor** is the revision of the newest
  record it dropped, or the peer's first revision when it dropped none. A store keeps this one
  number. A `from` below the floor answers `resync-required`. A `from` at or above the floor
  never does, unless it is above the current revision. Where revisions advance by one, the floor
  is also the revision just before the oldest kept record. Where they skip values, a `from`
  between the newest dropped revision and the oldest kept one is above the floor and answers
  `ok`. The caller of a `resync-required` rebuilds only what it derived (views, derived indexes,
  caches), not the store. The profile declares the retention (§4.8).
- **Cost.** `changes` costs O(records returned + ids returned). It never costs O(holdings) or
  O(earlier records): finding `from` must not walk the feed from its start. Dropping a record
  costs O(1) amortized per append: an append costs the same with 0 or N kept records.
- The feed replaces the reactor's in-memory dispatch log, `deltasSince(knownIds)` catch-up and
  Loam's `data_version` detection of other writers. A reader in another process follows the feed.

**Freshness check.** A **capture** records what one anchored read depended on in the store. It
holds ids, never bytes:

```ts
type Capture = {
  history: History;              // the peer's history at the snapshot the read ran on
  revision: Revision;            // the revision of that snapshot
  anchors: readonly Anchor[];    // the read's whole scope E*: static and dynamic anchors; ascending, unique
  members: readonly Id[];        // the raw scope S(anchors over H) at that revision; ascending, unique
  since: number | null;          // the window of the read's operand at its `now`
  expiresAt: number | null;
};
```

- Both lists are strictly ascending by the UTF-8 bytes of the entity or the id. A capture is
  built only by `makeCapture`, from a snapshot, or by `parseCapture`, for one that was stored and
  read back. Both refuse `invalid-request` for a list out of order or with a repeat, an empty
  history, a revision that is not an integer from 0 to 2^53 − 1, a bound that is not null or
  finite, or a window with `since ≥ expiresAt`; `parseCapture` also refuses another shape and a
  history local to a process (below). Neither sorts. Each capture is frozen, lists included.
  They check in one order: the keys (`parseCapture` only), the history (non-empty, then not
  local to a process), the revision, the anchors, the members, then the window. The first defect
  in that order decides the code (§4.13 reading 54).
- `makeCapture(snapshot, anchors, members, window)` builds a capture from a live snapshot and
  reads `history` and `revision` from it. It is not a way to reload a stored capture. A stored
  capture comes back only through `parseCapture`, which refuses a process-local history. A host
  that fabricates a snapshot to feed stored values to the maker defeats that refusal and can get
  a false `current`.
- **The capture JSON** is one shape in every witness: an object with exactly the keys
  `history`, `revision`, `anchors`, `members`, `since` and `expiresAt`; an open bound is `null`;
  each anchor has exactly the keys `kind` and `entity`. Key order and number spelling are free.
  JSON has one number type, so a `revision` written `1.0` is the integer 1, and `1.5` is refused.
- `touching` and `checkFresh` answer only for a capture one of the two constructors built in this
  module, and refuse any other object `invalid-request`, in O(1): a copy, a cast object or a
  parsed value has not been checked, and `touching` searches the lists by binary search.
  (TypeScript keeps the built captures in a module-level `WeakSet`. A typed witness whose capture
  type has private fields and two constructors meets this by construction.)
- `parseCapture` checks shape, not truth: a stored capture is believed as its maker wrote it. A
  host that stores captures on a medium it does not trust (§4.9) protects their integrity
  itself.
- `history` and `revision` come from one snapshot (`Snapshot.history`, `Snapshot.revision`).
- `members` is the **raw** scope: every held delta an anchor yields, closed under held negators,
  with no selection and no pushdown. It is computed from ids alone, with `targets` and `negators`
  on the read's own snapshot, in O(|members| × log N). A read that pushed no selection down
  already holds it: each answer lies inside S(its anchors over H), and the rounds together hold
  all of S(E* over H). A read that pushed a selection down makes its own id-only calls. A capture
  never takes its members from a pushed-down fetch.
- Anchors are entity anchors. Slices 1 and 2 built no other kind; value and derived-index anchors
  join a capture when their indexes exist. Until then, `parseCapture` refuses an anchor whose
  `kind` is `value` or `derived-index` with `capability-absent`, whatever its other keys: it is a
  kind of §4.7.1 that the witness cannot hold yet. Any other anchor that is not exactly
  `{kind: "entity", entity: <string>}` (wrong keys, wrong types, an unknown kind) is malformed and
  refused `invalid-request`.

**The window.** Take the read's operand: the deltas of its exact trimmed scope, what remains
after the read's whole selection (the trim lemma, §4.3). Its validity boundaries are the
`validFrom` and `validUntil` of those deltas, negators included. `since` is the greatest boundary
at or before the read's `now`; `expiresAt` is the least boundary strictly after it. Each is null
when there is none, and a null bound is open. Evaluation keeps exactly the deltas valid at its
time (`validFrom ≤ t < validUntil`, SPEC-2, `evalTerm`), so no delta of the operand changes
validity at any t with `since ≤ t < expiresAt`. **The claim:** with no touch, the read answers the
same at every such t. At `since` itself a delta has already started or stopped, so `since` is
inside the window; just below it, and at `expiresAt`, some delta of the operand has another
validity. The window is per read, never per peer, and it is never taken over what a store
returned: a store may return more than the scope, and two stores must agree.

`touching(capture, records, added)` is pure. `records` are the change records with
`capture.revision < revision ≤ r′`, ascending. `added` holds, by id, the delta of every id in some
record's `added` that the peer still holds at r′. It answers the first touch
`{revision, id, reason}`, or null. The rule is defined by the state at r′. The capture is
touched when:

1. some record's `removed` names a member (`removed-member`), also when the id is added again
   later: its arrival record changed; or
2. an added id that the peer still holds at r′ has a pointer whose target is an anchor entity
   (`targets-anchor`), or a `negates` pointer at a member (`negates-member`).

An added id that the peer no longer holds at r′ is ignored, unless rule 1 applies to it. No
closure over added negators is needed: an added delta that negates a delta which is neither a
member nor a toucher cannot enter the scope. The first touch is in record order. Within one
record, `removed` comes before `added`, and each list is read in its own ascending order. A delta
that both points at an anchor and negates a member reports `targets-anchor`.

**The claim of the feed.** With no touch, `S(anchors over H at r′)` equals `members`, id for id,
with the same arrival records. With a touch, the id set or an arrival record differs at r′, or a
member left and came back. So without a selection the check is **exact**. With a selection it is
**sound**: a touch by a delta the selection rejects gives a false "stale", never a false
"current". With no touch the raw scope is unchanged, so its trim under an unchanged selection is
unchanged too, and so is the window.

**History.** A revision means something only within one history of one peer. `PeerStore.history`
and `Snapshot.history` are an opaque identity of that history, compared for equality only. It
stays the same while the peer's revisions only advance from that history. A peer created anew,
also under a name that existed before, and a store restored to an earlier state, MUST carry
another value. The memory store's default history is `memory:local:<n>`, from one counter for
the module: unique within the process and marked as local to it. With a process-local history, a
capture that outlives its process could be judged against another history and answer `current`
falsely, which is why `parseCapture` refuses it. A host that keeps captures across a
serialization boundary passes `mintHistory(peer)`, a mint unique across processes. It takes
the peer's id and runs after every other check of `createPeer`, `peer-exists` included. A
minted history that is empty, starts with `memory:local:`, or repeats a history this store has
issued to any peer, now or before, is refused `invalid-request` when the peer is created, and
the peer is not created. The store keeps every history it issued. A caller that keeps a revision
across calls (a capture, a feed cursor) keeps the history with it and compares it. `changes` takes no history. This history is the "history epoch"
of decision O3 (§12).

`checkFresh(peer, capture, now)` answers `current`, `stale` with the touch, `not-yet` with
`since`, `expired` with `expiresAt`, or `resync-required` with the current revision. `now` is
required: a result is current only relative to a time. A `now` that is not finite (NaN or
±Infinity) is refused `invalid-request`, here and in the capture-from-scope function. It makes one `read()`. When the snapshot's
history is not the capture's, it answers `resync-required` at once, with no feed call. When the
snapshot's revision r′ equals the capture's, it reads no feed. When r′ is below it, it answers
`resync-required`. Otherwise it reads `changes(capture.revision, r′)` page by page, with that
explicit `to`. For each page that names an added id, it makes one `get` of those ids on the
snapshot, and then judges the page. It stops at the first touch. A page that makes no progress
short of r′ (`through ≤ from`), or that claims records past r′ (`through > r′`), is a store
fault, not a verdict. So is a `get` whose answer names an id the check did not ask for, names
one twice, or is not ascending, and a snapshot whose revision is not an integer from 0 to
2^53 − 1. The call fails with a **store fault**, an error value that names the broken rule
(`no-progress`, `past-the-bound`, `unasked-ids`, `revision-out-of-range`), before the page is
judged (§4.13 readings 46, 73, 74 and 97). **The order of the answers:**
`resync-required`, then `stale`, then the window (`not-yet` when `now < since`, `expired` when
`now ≥ expiresAt`), else `current`. Its calls and cost depend on the records and ids since the
capture, never on what the peer holds and never on records before the capture. It replaces
SPEC-16's recomputation of the whole scope (SPEC-16 MR-10b).

**What the check does not cover.** The feed check sees the store only. A host whose selection or
authority reads state outside the capture's scope (trust, grants, a clock other than the window)
keeps its own epoch for that state and compares it itself. A selection that depends on time is
such state.

**Following the feed.** A follower keeps what it read from a peer and brings it up to date from
the feed with a pull cursor. There is no push (decision O5, §12).

```ts
type Position = { history: History; revision: Revision };   // what a follower saves between runs
positionOf(snapshot: Snapshot): Position                      // where a read stands
followFeed(peer: PeerStore, from: Position): FeedCursor       // no store call
parsePosition(value: unknown): Position                       // a stored position, checked
interface FeedCursor {
  readonly position: Position;                                // only an ok pull moves it
  pull(): Promise<Pull>;
}
type Pull =
  | { status: "ok"; position: Position; records: readonly ChangeRecord[]; deltas: readonly VerifiedDelta[] }
  | { status: "resync-required"; current: Position };
```

- **A follower starts from a position and a read.** It takes `positionOf(snapshot)` and fills
  its mirror of the peer's state, on that snapshot or from an export after it ("How a full mirror
  starts", below), and follows from the position. There is no mode that starts at the beginning
  of the feed: a bounded feed has no beginning to give. `StoreReactor` reads and fetched scopes
  carry the position of their snapshot, and `StoreReactor.follow(from)` makes a cursor.
- **One pull.** A pull takes one snapshot s. When s has another history than the position, or a
  revision below the position's, it answers `resync-required` with no feed call. When the
  revisions are equal it answers `ok` with no records, the same position and no feed call.
  Otherwise it makes one call `changes(position.revision, s.revision)`, with that explicit `to`,
  and reads one page. A `resync-required` from the store (below the floor) is passed on. On an
  ok page that adds ids, it calls `get` and then `arrivals` on s, each once, with the page's added
  ids, distinct and ascending; a page that adds nothing gets neither call. Then it releases s.
- **What `ok` carries.** `records` is the page. `deltas` holds, for each id in some record's
  `added` that the peer holds at s, the delta with this peer's arrival record at s: ascending by
  id, each id once. An id the peer no longer holds at s has no delta. A pull never hands out the
  bytes of a purged delta, also while another peer still holds them (decision O6, §12). The
  removal arrives in the record that made it. `position` is `{history, revision: through}`, and
  the cursor moves there.
- **`resync-required`** carries the position of s. It does not move the cursor. Every later pull
  on that cursor answers the same, with no store call. The position no longer names a revision
  of this feed; asking again cannot help, and a later answer could come from another history.
  The caller reads its state again and follows from the new read.
- **Moves and faults.** When s moves under the pull (`snapshot-moved`, from `read()` itself or a
  later call), the pull starts again on a new snapshot, at most four in all, as `checkFresh` does.
  A page with no progress (`no-progress`), a page whose `through` is past s's revision
  (`past-the-bound`), a `get` or `arrivals` whose answer names an id the pull did not ask for,
  names one twice, or is not ascending (`unasked-ids`), and a `get` and `arrivals` that name
  other ids on one snapshot (`mismatched-answers`) are store faults, and so is a snapshot whose
  revision is not an integer from 0 to 2^53 − 1 (`revision-out-of-range`). The pull fails with a store
  fault, an error value that names the rule, not a store refusal; it delivers none of the
  answer. Every snapshot is released, also on an error. A pull that fails does not move the
  cursor, and the cursor stays usable. Pulls on one cursor run one at a time, in call order.
- **Cost.** A pull costs O(page: records, ids and delivered bytes). It never costs O(holdings)
  or O(records before the position).
- **Positions across a process.** A position kept across a process needs a history from
  `mintHistory`. `parsePosition` refuses one local to a process, another shape, an empty history
  and a revision that is not an integer from 0 to 2^53 − 1, as `parseCapture` does.

**The follower's guarantee.** A follower holds a **full mirror** of the peer: id → delta with
arrival record. It starts as below ("How a full mirror starts") at a first position p0. It applies
each ok pull in order: for each record in order, it deletes each id of `removed`, then for each id
of `added` it sets the mirror to the delivered delta, or deletes the id when no delta was
delivered. **The claim:** whenever the cursor stands at the peer's current revision (a pull then
returns no records), the mirror equals the peer's holdings, id for id, with the same arrival
records. Between such points, after a pull to position p on a snapshot at r′, the mirror equals
the holdings at p for every id that no record in (p, r′] names; a later pull settles the others.

Why it holds. Take any id, and the last record at or before the cursor's position p that names
it. If that record removes the id, the rule deleted it. If it adds the id, the pull that applied
it read a snapshot at some r′ ≥ p. When no record in (p, r′] names the id, the id kept that
arrival record until r′, so the pull delivered it and the rule set it. If no record after p0 names
the id at all, its state has not changed since p0, and the start put it in the mirror correctly.
Inside one page an id may be added, removed and added again: it is delivered once, with its
current arrival record, and the rule leaves it as the last record says. An id delivered in one
page and removed by a later record of the same page is held at the snapshot only because a record
after the page adds it again. The generator of `follow.json` and a fuzz prove the claim by brute
force (§4.13 readings 55 to 72).

**How a full mirror starts.** A `Snapshot` cannot list what the peer holds, and the `Exporter`
(§4.7.6) is not tied to a snapshot. A full mirror starts in three steps:

1. Take the position first: `p0 = positionOf(snapshot)` from any snapshot, then release it.
2. Then fill the mirror from an export of the peer: the full-surface read through the
   `Exporter`. The export may run while commits land. It need not be atomic.
3. Then pull from p0 and apply every page by the rule.

**The claim:** at the first quiet point, and at every later one, the mirror equals the holdings.
Between quiet points the property above holds too. Why: an id that no record after p0 names was
held, or not held, at p0 and at every moment since; an export that runs after p0 sees it as it is.
An id that the export saw too early or too late is named by a record in (p0, now]: the export ran
after p0, so whatever changed the id is a record after p0. That record is pulled before the next
quiet point, and applying it corrects the id: the last such record decides it, as above. A fuzz
starts mirrors from exports that read each id at its own moment, with appends, purges and re-adds
landing during the export, and checks both claims (§4.13 reading 69).

**Arrival records in a started mirror.** The `Exporter` lists ids and deltas, not arrival
records. A follower that needs them asks `arrivals` for the exported ids on any snapshot taken
after p0, in as many calls as it likes. An id with no answer there (the peer no longer held it) is
one a record after p0 removes, so the mirror's entry for it is corrected before the next quiet
point. A follower that does not ask holds ids and bytes only: the guarantee then speaks for ids
and bytes, and the arrival record of an id stays unknown until a record after p0 adds it.

**A scope is not a mirror.** A follower that keeps only a scope (an anchored read and its
capture) does not apply pages. The feed carries every change of the peer, and `touching` needs
records that start at the capture's revision. It calls `checkFresh` on its capture and reads again
when the capture is stale. `StoreRead.position` and `FetchedScope.position` are where a full
mirror, or a later comparison of revisions, starts.

**A follower's copies lie outside erasure.** A follower's mirror is a copy outside the store. It
holds a purged delta's bytes until it pulls the record that removes the delta, and for as long as
it stops pulling. Erasing that copy is the host's duty, not the store's (§4.7.2, "The boundary of
'absent'"). After `resync-required` the follower REPLACES its mirror with a new start (above). It
never merges the old mirror into the new one: it will not receive the removals it missed, so a
merge would keep purged bytes forever.

**Held views.** A host that serves the same reads again and again holds them in memory and keeps
them current through the feed. A `StoreViews` does this for one peer. A **view** is the result of
one anchored read `(program, root)` together with its capture. It is the store-backed counterpart
of the memory `Reactor`'s materializations; the memory `Reactor` does not change (§12, slice 3
decision e).

```ts
class StoreViews {
  constructor(peer: PeerStore, options?: { maxViews?: number; rounds?: RoundPolicy });
  register(name: string, program: { term: Term; registry?: SchemaRegistry;
                                    selection?: StoreSelection; epoch?: string }): void;
  setEpoch(name: string, epoch: string): Promise<void>;
  hold(name: string, root: Entity, now: number): Promise<ViewRead>;
  refresh(now: number): Promise<Refresh>;
  drop(name: string, root: Entity): Promise<void>;
  readonly nextBoundary: number | null;   // the least expiresAt over the held views
}
type ViewRead = { name; root; bytes: string; position: Position; expiresAt: number | null;
                  from: "held" | "read" | "new"; capture: Capture };
type Refresh = { position: Position; changed: readonly ViewChange[];
                 reread: readonly ViewKey[]; evicted: readonly ViewKey[]; resynced: boolean };
type ViewChange = { name; root; before: string | null; after: string };   // bytes as hex
type ViewKey = { name; root };
```

- `bytes` is the canonical encoding of the read's result, as lowercase hex: the HView, or the
  View of a `resolve` program. Two witnesses give the same bytes.
- `register` refuses a name given twice `invalid-request`, before it reads the term. Then it
  refuses a term that is not anchored, with the refusal of an anchored read (the SPEC-17 §5
  reason). A full-surface program cannot be held. It makes no store call.
- `epoch` names the host's state that the program's selection or authority reads outside the
  store (default `""`). `setEpoch` gives the program a new value. A view read under one epoch is
  read again by the next pass once its program's epoch is another. Epochs compare by value.
- `hold`, `refresh`, `drop` and `setEpoch` run one at a time, in call order. A call that fails
  changes nothing in the held state: no view, no baseline, no index entry, not the list of
  evicted views, not the order of use and not the processed position. Everything that can
  refuse runs before the pass is applied. The queue goes on. A witness's count of reads
  (TypeScript `evalCountOf`, Rust `eval_count_of`) counts a read when it starts: every read the
  holder started, a read that then failed and the reads of a pass that failed or started again
  included (reading 95). It is a diagnostic, not part of the held state.
- `hold`, `setEpoch` and `drop` refuse a name not registered, and `hold` and `refresh` a `now`
  that is not finite, `invalid-request`, before any store call. `hold` checks the name first,
  then `now` (reading 98). `maxViews` is an integer of 1 or more (default 1024); another value is
  refused when the holder is made.
- A read in a pass can fail with an error that is not a store refusal: the evaluator's. The call
  then fails with that error, unchanged, and applies nothing (TypeScript rethrows it; Rust returns
  `FeedError::Read` with its message; reading 99).

**The pass.** `StoreViews` keeps one processed position: every held view stands there. `hold` and
`refresh` each make one **pass**, in this order:

1. Take one snapshot s.
2. **The feed.** When views are held, and s has the processed position's history and a revision
   r′ above it, read `changes(processed, r′)` page by page, with that explicit `to`. For each page
   that names an added id, make one `get` of those ids on s, distinct and ascending; a page that
   adds nothing gets no `get`. The answer of `get` names only ids it was asked for, each once,
   ascending; else the store broke `unasked-ids` (reading 74). A view is **touched** by the rule of `touching`: a record's
   `removed` names one of its members, or an added id still held at r′ points at one of its
   anchors or negates one of its members. The holder finds the touched views through an inverted
   index (anchor entity → views, member id → views). It never asks each view per record. A
   record's `removed` also **releases** the baseline (below) of every view whose baseline was
   read from a raw scope that holds the removed id.
3. **Resync.** When s has another history, or a revision below the processed one, or the store
   answers `resync-required`, every held view is read again, every baseline is released, and the
   pass has `resynced`. It reads no more of the feed: the records it missed may remove anything. With no view held, the pass reads no feed.
4. **Time.** Unless the pass resynced: every held view whose window `[since, expiresAt)` does not
   hold `now` is read again. The holder keeps its views ordered by `expiresAt` and by `since`, so
   this costs O(log + views found).
5. **Epochs.** Unless the pass resynced: every view whose program's epoch changed since the view
   was read is read again.
6. **Reads.** Every view to read again, and for `hold` the view asked for when it is not held, is
   read with `readAnchored` (capture asked for) **on s**. A view not read keeps its bytes. The
   order of the reads is not part of the contract. When a `hold` asks for a new view and
   `maxViews` views are held, the least recently held view will be forgotten: the pass does not
   read it, even when the feed touched it.
7. Release s. Then apply the pass: released baselines, new bytes and captures, index entries,
   the processed position s. For `hold`, the least recently held view is forgotten first when
   the view asked for is new and the set is full, and its key joins the evicted list; then the
   view asked for becomes the most recent, and its key leaves the evicted list. Only `hold`
   counts as a use: a `refresh` that reads a view does not make it recent.

When a snapshot moves under the pass (`snapshot-moved`, from `read()` itself or from a later
call), the pass starts again on a new snapshot, at most four in all, as `checkFresh` does. A
store that breaks its contract is a **store fault** (readings 46, 73, 74 and 97): a snapshot whose
revision is not an integer from 0 to 2^53 − 1 (`revision-out-of-range`), a feed page with no
progress (`no-progress`), a page past r′ (`past-the-bound`), or a `get` answer with an id it was
not asked for, a repeat or an id out of order (`unasked-ids`). The pass fails with the fault
value (TypeScript `StoreFaultError`, with `rule` and `values`; Rust `FeedError::Fault`) before it
judges that page, and nothing is applied.

**What each call answers.**

- `hold` answers the view: its bytes, the pass's position, its `expiresAt`, its capture at that
  position, and `from`. `from` is `new` when the view was not held when the call began: its
  first hold, or a hold after a `drop` or an eviction. It is `read` when the view was held and
  the pass read it again, and `held` when the view was held and the pass kept its bytes. A `new`
  answer is the view's baseline.
- `refresh` answers the pass's position, `resynced`, `reread` (the views this pass read again,
  ascending by name, then root, UTF-8 bytes) and `changed`, ordered as `reread`. Each held view
  has a **baseline**: its bytes at the previous refresh, or, for a view first held since then,
  its first answer. `changed` lists every held view whose bytes differ from its baseline, with
  `before` (the baseline) and `after` (its bytes now), and every view whose baseline was
  released, with `before: null`, whatever its bytes now are. A view is not in `changed` merely
  because it is new: one first held since the previous refresh is there when its bytes changed
  after that first read. A view that a `hold` read again since the previous refresh is there
  when its bytes differ from its baseline. A view forgotten is not there. The refresh then makes
  every held view's bytes its baseline.
- `refresh` also answers `evicted`: the key of every view that an eviction forgot since the
  previous refresh and that no `hold` and no `drop` has named since its last eviction. It is
  ascending as `reread`. So `evicted` names exactly the views that a host following the rule
  below believes held, and that are not held at this refresh because of an eviction. A view evicted and then held again is held, and is not there; a view
  evicted and then dropped is one the host let go, and is not there. The holder keeps only these
  keys, and empties the list at each refresh that succeeds.
- `drop` forgets one view; a view not held is no error. Forgetting, by `drop` or by eviction,
  leaves nothing in any index.
- **The baseline index.** A view's baseline-index entries (member id → view) exist only while
  its baseline was read from another capture than its current one. They are added when a pass
  reads the view again while its baseline comes from its current capture. They are removed when a refresh
  makes the current bytes the baseline, when a pass releases the baseline, and when the view is
  forgotten.

**The host rule.** A host copies a view's bytes from a `hold` answer whose `from` is `new`, and
afterwards only from `refresh(now).changed[].after`. A key in `refresh(now).evicted` is no longer
maintained: the host holds it again (the answer is `new`, and the host copies it) or tells that
view's subscribers that it stopped. A host that follows this rule holds, after every refresh,
exactly the held views, each equal to a fresh read. A `held` or `read` answer goes to the caller
of `hold` only; its bytes reach the host's copy through `changed`.

**The claim** (SPEC-4 §1 through a store). After a pass at position p and time `now`, every held
view's bytes equal a fresh `readAnchored` of its program and root on the snapshot at p, at `now`.
Why it holds:

- A view read in the pass was read on s, at `now`.
- A view not read was current at the processed position q, at some time t inside its window. By
  the feed claim (above), no touch in (q, p] means its raw scope is the same at p, id for id,
  with the same arrival records. Its selection reads only its deltas, their arrival records and
  host state; the host state has not changed, because its epoch has not. So its trimmed scope
  is the same, and so is its window. By the window claim, the read answers the same at every time
  in the window, and `now` is in the window.
- Every held view stands at the processed position. The first read of a view, on s, puts it
  there. Each later pass moves every view to its own s: the views it reads by reading them, the
  others by the claim.

**Exact without a selection; sound with one.** With no selection a view is read again by
`refresh` exactly when it is touched, or `now` is outside its window, or its epoch changed, or
the pass resynced. Each condition is exact: `touching` is exact for the raw scope (above), and a
window's bounds are boundaries of the operand. With a selection a holder may read a view more
often (a touch the selection rejects), never less.

**Captures move without a write.** Every held view stands at the processed position, so a view
the feed proved untouched has, in meaning, a capture at that position. The holder does not
rewrite those captures: that would cost O(held views) per pass. It builds the moved capture only
when `hold` answers one, with `advanceCapture(capture, history, revision)`. That function is in
`storage/freshness.ts` and is not part of the package surface. It assumes what it cannot check:
the caller read the feed over `(capture.revision, revision]` of that history and no record touched
the capture. Called on anything else, it states a falsehood that `checkFresh` later believes.
`makeCapture` and `parseCapture` are unchanged.

**Cost.** A pass costs O(records and ids since the processed position + the reads of the
touched, expired and re-epoched views + log(held views) per touched id). It never costs O(held
views × records) and never O(holdings). `hold` of a held view that nothing touched costs one pass
with no read. The cost of a read is its own (§4.4).

**No push.** `refresh` answers what changed; a host dispatches it. There is no `subscribe` on
`StoreViews`. A host that wants a subscriber per view keeps its own list and calls it from the
answer of `refresh`.

**What a held view does not cover.** It sees the store only. A host whose selection or authority
reads other state (trust, grants outside the store, a clock other than the window) names that
state with the program's epoch and calls `setEpoch` when it changes, as for `checkFresh`.

**A held view lies outside erasure.** A `StoreViews` is a copy outside the store, like a
follower's mirror (§4.7.2). A held view's bytes, and its baseline, can carry the payload of a
delta. They leave the holder exactly here:

- The first pass that succeeds after the purge (`refresh`, or any `hold`) reads the record that
  removes the delta. It reads again every view whose current raw scope holds that delta, and
  releases the baseline of every view whose baseline was read from a raw scope that holds it.
  The holder keeps no byte of a released baseline; the next `refresh` reports the view with
  `before: null`. After that pass the holder keeps none of the delta's payload: not in bytes,
  baselines, captures, indexes or the order of its views. A capture keeps ids of members only,
  and the purged id is no longer a member.
- A pass that fails applies nothing, even when it read the record that removes the delta. The
  holder then keeps the bytes and the baselines. The next pass that succeeds reads the record
  again from the processed position, and releases them.
- A pass that resyncs releases every baseline, because the records it missed may remove anything.
- A baseline that the purge did not touch stays as it was. Its bytes come from the raw scope of
  its read, and that raw scope does not hold the purged delta, so they cannot carry it.
- `drop` and eviction forget a view at once. `drop` is not a pass: it makes no store call, and
  it forgets.

Until a pass succeeds after the purge, the holder keeps the bytes. What the holder already
answered is the host's copy: the bytes of a `hold`, and a `before` or `after` that a `refresh`
returned before that pass. A host that erases, before it reports, runs a `refresh` that
succeeds on every holder, or forgets the views with `drop`; and it erases the copies it took
itself. When that `refresh` throws, the host does not report erasure of the views of that
holder: it runs the pass again, or drops the views. A held view may carry another delta's
reference to the purged id (a negation names its target): that is the negation's payload, not
the purged delta's.

### 4.7 Capabilities

#### 4.7.1 Anchors and the value index

An **anchor** is anything the store can turn into delta ids from an index. There are three kinds:

| Anchor | Index | Example |
|---|---|---|
| Entity | target index | the root, a constant, an expanded child |
| Value lookup | value index on (role, primitive) | `releaseYear between 1990 and 1999` |
| Derived index | a registered hyperschema's selection (§4.7.5) | "authors in any group" |

`anchorAnalysis` (SPEC-17 §5) is extended to accept all three. A selection whose only unindexed
part is a value comparison on an indexed role becomes anchored.

```ts
values(role: string, range: ValRange, page: PageToken): Promise<ValuePage>;
```

Ordered by the SPEC-5 §4 canonical type order, then id. O(log N + page).

**Lazy value indexes.** A store keeps a value index for a role only while some active
hyperschema uses a value comparison on that role (the SPEC-4 §3 rule). The profile lists the
indexed roles. A value comparison on an unindexed role is not an anchor.

**`aliased` is anchored.** An `aliased` matcher (SPEC-9 §4) resolves in two indexed hops: a value
lookup on the role `rhizomatic.alias.fragment` finds the mappings for the name and their slots,
then `targets(slot)` finds every mapping to those slots. `via` adds entity lookups at the concept;
`trust` is a per-delta selection. The fragment role's value index is active whenever an active
hyperschema uses `aliased`.

#### 4.7.2 Erasure

```ts
purge(ids: readonly Id[]): Promise<PurgeReport>;   // on PeerStore
type PurgeReport = {
  claim: "proven" | "unproven" | "nothing-removed";
  boundary: "store-controlled-surfaces";
  revision: Revision;
  targets: readonly { id: Id; outcome: "removed" | "held-by-other-peer" | "not-held" }[];
  surfaces: readonly { surface: string; state: "absent" | "owed" | "unprovable" }[];
  retains: readonly { surface: "change-feed" | "purge-debt" | "surface-debt"; holds: "id" }[];
};
```

- Removes the target bytes from this peer. Bytes another peer still holds stay. The report says
  `held-by-other-peer` for those, without naming the other peer.
- A peer that purged an id while another peer held the bytes **owes** that id. A later purge of
  the same id reports `removed` once the bytes are gone, and `held-by-other-peer` until then. An
  append that makes the peer hold the id again ends the debt.
- A peer that never held an id gets `not-held`, whoever else holds it. A purge never tells a
  peer about holdings it did not have.
- **What a purge reveals, by design.** `held-by-other-peer` tells a peer that some other peer
  holds an id this peer itself admitted, and, by asking again, when that holder lets go. It never
  tells who. A report may not say bytes are gone while they remain, so the peer must learn that
  they remain. This is the price of an honest report.
- **The claim covers only the targets a report marks `removed`.** With no such target the claim
  is `nothing-removed` and asserts nothing about bytes. `proven` needs the store's class to be
  `proven`, at least one declared surface, and every surface `absent`. A store may always claim
  less (`unproven` for `proven`), never more. Surface states speak for the removed targets; a
  target another peer holds is told by its outcome.
- A store whose erasure class is `none` refuses `purge` with `capability-absent`.
- Removes the target's index entries, derived-index entries and arrival rows for this peer,
  updates the holdings digest, and writes one change record (`removed`).
- `PurgeReport` lists each declared storage surface (rows, index entries, journal frames,
  checkpoints, freed pages, write-ahead logs, segment files, caches) with `absent`, `owed` or
  `unprovable`.
- `retains` names the store-controlled surfaces that may still hold the **id**, never the bytes,
  of a target the peer released or owes (decision S4-5, step 4b; §4.13 reading 108). The list may
  name a surface that no longer holds the id. It never omits one that does. The claim does not
  cover ids.

**Erasure class.** The profile declares one:

- **`proven`**: every surface can prove absence.
- **`unprovable`**: some surface cannot. The store still removes the delta from every index and
  attempts physical removal, but every erasure report says `unproven`. Reports fail closed.

**Declared before data is written.** A peer declares its erasure posture when it is created.

- A peer that promises proven erasure **refuses to be created or opened** on a store whose class
  is not `proven`.
- A peer with a weaker posture records, at creation, that its store is `unprovable`. Its operator
  acknowledges this before the first write, not at the first erasure.
- Step 7 adds the peer's erasure class to its published peer description, so a sender can refuse
  to share data with a peer that cannot erase it.

**The boundary of "absent".** Absence covers the files and objects the store controls. Every
erasure report states this boundary. It does not cover:

- filesystem or SSD remanence after a file is unlinked;
- backups made outside the store;
- **the process memory of a store that keeps its data in files** (decision S4-14; Myk's ruling,
  2026-11-15). A durable store's page cache and statement memory hold bytes until the process
  frees them. A store whose only medium is memory (the memory store) declares `process-memory` as
  a surface, `unprovable`, and never claims `proven`. Without this limit no durable store could
  claim `proven`;
- swap, hibernation and crash dumps, which can write process memory to disk. They are the host's
  concern;
- a log file beside another name of the database file (reading 119). The store reads the one log
  beside the engine's path. A removed hard link, a rename of the file without its log, and a bind
  mount of the file each leave or make a log that the store cannot see. SQLite names multiple
  links to one file, and a file moved without its log, as ways to corrupt a database. A bind
  mount of one file has the same effect: a second name with a log of its own. They are the
  operator's concern.

**Ids in the change feed lie outside "absent"** (decision O4, 2026-11-12). The change feed (§4.6)
is a store-controlled surface. It keeps the id of a purged delta. It never keeps the bytes or
the claims of that delta. A record never changes once written, so a purge does not rewrite it.

- An id is a hash of the claims. A reader who holds a kept id can confirm a guess of the delta:
  it hashes the guessed claims and compares.
- Under `unbounded` retention, the id stays in the feed for as long as the store lives.
- A host that needs ids to leave uses a bounded retention, `{revisions: n}`. The id then leaves
  when the store drops the record that names it.
- The purge report's `retains` names the feed whenever the store keeps one (step 4b).

**A follower's mirror lies outside "absent".** A follower of the feed (§4.6, "Following the
feed") keeps a copy of the bytes outside the store. A purge removes nothing from it. The follower
drops a purged delta when it pulls the record that removes it, and not before; while it stops
pulling, it keeps the bytes. Erasing a follower's copy is the host's duty. After
`resync-required` a follower replaces its mirror with a new read and never merges, because it
will not receive the removals it missed.

**A held view lies outside "absent".** A `StoreViews` (§4.6, "Held views") keeps a view's bytes
and its baseline in memory. A purge removes nothing from them. The first pass that succeeds after
the purge reads the purge's record, reads the affected views again and releases their baselines;
from then on the holder keeps none of the payload. Until then it remains: a pass that reads the
record and then fails applies nothing. What a holder already answered is the host's copy. A host
that erases, before it reports, runs a `refresh` that succeeds on each holder or forgets the
views with `drop` (which forgets, and makes no store call), and erases its own copies. When the
`refresh` throws, the host does not report erasure of those views: it runs the pass again or
drops the views.

**Later extensions, not in scope now:**

- `attested`: an operator signs a declaration of out-of-band conditions (no WAL archive, no
  replicas). Reports would say "attested by X", never "proven".
- Erasure by key destruction: payloads encrypted at rest, keys held in a provable key store.
  Known open problem: indexes repeat payload (values, entity ids), and their remnants in an
  unprovable engine still leak unless index keys are protected, which breaks range queries.

#### 4.7.3 Journal

The SPEC-6 vNext durable journal (`DurableOrdinaryJournalStore`) is this capability, changed as
follows (decided 2026-11-09; greenfield, no migration):

- **The journal stays small.** It keeps the head chain, refusals, purge obligations and counters.
  Today the checkpoint image (`encodeDurablePeerState`) carries the whole admitted delta set and
  every arrival record; that ends.
- **Holdings and arrivals live in the store's indexed tables,** written in the same atomic append
  as the frame.
- **Each frame commits a Merkle root over the peer's holdings,** maintained incrementally at
  O(log N) per change (the digest capability, §4.7.6). The head chain therefore still commits to
  the exact admitted set.
- **Open reads the head, the checkpoint and the frames after it.** Its cost is the tail.
- **Verification moves from boot to use.** A missing or altered row is found when a read touches
  it (the read fails visibly; nothing is served silently) or by `fsck`, an explicit whole-surface
  admin operation on the `Exporter`. A lost index row is the exception: it hides its delta from
  an indexed read without a failure, and only `fsck` finds it (§4.13 reading 138). A read MAY
  verify a row's Merkle proof in O(log N). A read-only background scrub is a later option; it
  writes nothing on a quiet cycle.
- **A format-version marker** in the store replaces any boot-time scan for old record formats.
  Open checks it in O(1) and refuses an older format.
- **A consumer keeps its own marker beside it.** Each peer holds one application format string,
  set at creation and returned by open in O(1). A consumer that retires one of its own record
  formats changes the string it creates new peers with, and refuses a peer with the old one. It
  needs no scan (§4.13 reading 134).

#### 4.7.4 Stored views

```ts
interface ViewStore {
  get(key: ViewKey): Promise<StoredView | undefined>;
  put(key: ViewKey, view: StoredView): Promise<void>;
  affected(anchors: readonly Anchor[], ids: readonly Id[]): Promise<readonly ViewKey[]>;
  drop(key: ViewKey): Promise<void>;
}
type StoredView = {
  hview: Uint8Array;           // canonical HView bytes
  anchors: readonly Anchor[];  // the read's final anchor set
  members: Digest;             // scope membership digest
  revision: Revision;          // the snapshot it was evaluated at
  expiresAt?: number;          // next validFrom/validUntil boundary inside the scope
};
```

`ViewKey` is (term hash, root, pin set, schema hash). `affected` answers "which stored views
depend on one of these anchors", through a durable anchor index. This is the SPEC-4 §4.1 dispatch
structure, held on disk. Cost O(k × log N + result).

#### 4.7.5 Derived indexes

**A hyperschema is an index plus meaning.** When a registered hyperschema's selection is not
covered by entity or value anchors, the store keeps a **derived index** for that selection.

- **Created at registration.** Registration runs one full-surface backfill and reports its cost
  and the new index in the registration response. Registering is the opt-in; there is no
  separate "promote" step.
- **Maintained per write.** Each append checks every active derived index's predicate against
  each new delta. Predicates see one delta at a time (SPEC-2 §3), so this is O(1) per write per
  index, independent of the surface. Negations and purges update membership the same way.
- **Shared.** Two hyperschemas with the same selection share one index, keyed by the canonical
  selection hash and the surface. It is reference-counted by the active hyperschemas that use it.
- **Lifecycle.**

  | State | When | Cost per write | Cost to use |
  |---|---|---|---|
  | Active | any active hyperschema uses it | one predicate check | footprint-bounded |
  | Dormant | no active user; kept for a while | none | catch up from the change feed, O(changes since) |
  | Dropped | dormant too long, or under budget pressure | none | a full-surface backfill |

  An index that drives an active hyperschema never goes dormant. Last-used time is local store
  metadata, never a signed delta.
- **A cache, not a rule.** A derived index is unsigned, local to its surface, rebuildable and
  never federated as data. The registered hyperschema is the signed rule; the index is its cost.
- **Delegation.** A peer MAY delegate a derived index to another peer, which serves the index read
  for one or many peers and grows on its own (a union composition, §5.6). Open details before it
  is built: authorization (an index peer must never return one peer's deltas to another peer's
  reader); completeness (returned deltas are checkable by id and signature, omissions are not, so
  a delegate is trusted by configuration until completeness proofs exist; the holdings digest is
  the starting point); freshness (the read's revision is a pair).

#### 4.7.6 Digest and export

```ts
readonly root: string | null;                                  // on a Snapshot
digest(prefix: string): Promise<{ count: number; hash: string }>;  // on a Snapshot
```

A hash over the sorted held ids that share an id prefix, maintained incrementally (a Merkle tree
over id prefixes). The journal commits its root (§4.7.3). Two peers reconcile by comparing digests
top-down in O(differences × log N); that use is for step 7. §4.13 readings 139 to 142 give the
tree, the hashes, the strict call and what the digest keeps. A hash has the spelling of an id.

```ts
interface Exporter {
  peers(): AsyncIterable<PeerId>;
  peer(id: PeerId): PeerExporter;        // one peer's holdings
  storedIds(): AsyncIterable<Id>;        // every id the store keeps bytes for
  fsck(): Promise<FsckReport>;           // from slice 4
  repack?(): Promise<void>;
}
interface PeerExporter {
  ids(): AsyncIterable<Id>;
  deltas(): AsyncIterable<Delta>;        // each as this peer admitted it
}
```

A listing is one peer's holdings unless its name says `stored`. `storedIds` names other peers'
deltas, so nothing may use it to choose what one peer purges or serves.

O(surface) by definition. Only admin, backup, `fsck`, repack, derived-index backfill and declared
full-surface reads (§6.6) use it.

### 4.8 Profile

```ts
type StoreProfile = {
  capabilities: { values: boolean; arrival: boolean; journal: boolean; views: boolean;
                  derivedIndexes: boolean; digest: boolean;
                  erasure: "proven" | "unprovable" | "none" };
  indexedValueRoles: readonly string[];
  pushdown: { timestampAtMost: boolean; arrivalAtMost: boolean; excludeIds: boolean };
  writers: "one-process" | "many-processes";   // who may append concurrently, per peer
  atRest: "trusted" | "untrusted";             // §4.9
  changeRetention: "none" | "unbounded" | { revisions: number };   // §4.6; none: no change feed
  formatVersion: string;                       // §4.7.3
};
```

A host names the capabilities it requires. Open fails with a message that names each missing one.
A store never claims a capability it implements by scanning.

`changeRetention` is `none` (no feed; `changes` refuses `capability-absent`), `unbounded` (every
record is kept), or `{revisions: n}` with n an integer from 1 to 2^53 − 1, in every witness: each
peer keeps exactly the records of its latest n revision advances, and drops the oldest when it
writes the record after the nth.

### 4.9 Trust at rest

- **`trusted`**: only admission in this host writes the medium. Reads check the content id.
  They do not re-verify signatures.
- **`untrusted`**: other parties can write the medium (a shared bucket, a remote store). Reads
  verify the content id and the signature. A verified (id, signature) pair is cached, as
  `verifyDelta` already does.

### 4.10 Opening a store

- `openStore(url)` selects an implementation by URL scheme: `memory:`, `sqlite:///path/file.db`,
  `opfs:name`, `postgres://…`, and so on as implementations land. It returns the store with its
  profile.
- `registerStoreScheme(scheme, factory)` adds a consumer's own implementation. A factory gets the
  caller's options, read once and checked: `requires` and `restored` (§4.13 reading 123). A
  factory that can change its files at open checks `requires` before the first change, so a
  refused open changes nothing (§4.13 reading 126).
- `openStore(url, {restored: true})` tells a durable store that its files were restored from a
  backup since its last open. The store then gives every peer a new history (§4.6, "History";
  §4.13 readings 122 and 123).
- `runStoreConformance(factory)` runs the shared store vectors (§8) against any implementation, so
  a consumer's own store is tested exactly as the built-in ones are.
- A connection string can carry credentials. The opener never logs or echoes it. A scheme is
  `ALPHA *( ALPHA / DIGIT / "+" / "-" / "." )` before the first colon (RFC 3986 §3.1), compared
  without regard to case. An error names a scheme only when that scheme is registered. For
  anything else, a missing scheme or an unregistered one, the error is one fixed message that
  echoes nothing: the text before the first colon of a malformed connection string can be a
  credential.
- A factory's own `StoreError` passes through unchanged; the factory owns its messages. Any other
  error from a factory, and any error from `close` on the missing-capability path, is replaced.

### 4.11 Slice 1 readings

Slice 1 built §4.1–§4.5, §4.7.2, the `Exporter` listings and §4.8–§4.10 on the memory store. Where
the text above was silent, slice 1 decided as follows. The shared vectors and
`vectors/store/README.md` pin each point.

1. **Peer creation.** `createPeer(id, { erasure })` and an async `peer(id)` (§4.1). Declaring
   `unproven` is the operator's acknowledgement of §4.7.2; there is no second flag. A peer id is
   an opaque non-empty string to the store.
2. **Refusals** are a `StoreError` with a `code`: `store-closed`, `unknown-scheme`,
   `invalid-url`, `scheme-exists`, `open-failed`, `capability-absent`, `peer-absent`,
   `peer-exists`, `posture-refused`, `invalid-admission`, `invalid-request`, `snapshot-moved`,
   `snapshot-released`.
3. **Revisions** are integers in the TypeScript witness. The contract is only their order inside
   one peer. A revision advances when the holdings or the head change, and at no other time: a
   committed append that adds nothing and keeps the head, a purge that removes nothing, and the
   settling of a purge debt do not advance it.
4. **The head** is readable on a snapshot (`Snapshot.head`). Without it a caller could not replan
   after `conflict` on a store that has no journal capability.
5. **Signatures are per peer.** Claims are stored once per id. The signature belongs to the
   holding, so a peer reads the appearance it admitted, also when another peer admitted the same
   id unsigned.
6. **The scope bounds** use the applied selection for the upper bound (§4.3). The first draft's
   upper bound, `S(A over H)`, let a store report a field applied and still return members that
   fail it; the trim lemma is false for such a store.
7. **A moved snapshot** may refuse with `snapshot-moved`. A store with read transactions
   answers at the snapshot's revision instead. After appends, the TypeScript stores answer so,
   and since step 4e the Rust memory store does too (§4.13 reading 130). Before step 4e the
   Rust memory store refused. Both conform; answering from the later state does not. A
   snapshot older than a purge that released a holding must refuse (amended in slice 4, step
   4d). `head` and `count` are fixed at read and never refuse.
8. **Removal** has one path, `purge` (§4.5).
9. **Purge debts** and `not-held` (§4.7.2). The memory store declares three surfaces: `rows`,
   `index-entries` (targets, negators and arrival rows) and `process-memory`. `process-memory` is
   always `unprovable`, so the memory store never claims `proven` (see reading 24).
10. **The change feed is absent.** `changes` is not on the slice-1 `PeerStore`, and the memory
    profile says `changeRetention: "none"`. `StoreRequirement` `changes` fails at open.
11. **Requirements at open.** `openStore(url, { requires })` takes names from: `values`,
    `arrival`, `journal`, `views`, `derivedIndexes`, `digest`, `changes`, `purge`,
    `erasure-proven`. It closes the store and refuses `capability-absent`, naming each missing
    one.
12. **Schemes.** `memory:` takes no address; each open is a new empty store.
    `registerStoreScheme` returns a function that removes the scheme, refuses a scheme that is
    taken, and cannot replace a built-in. An error a factory throws that is not a `StoreError`
    is replaced by `open-failed` with the scheme name, because a driver's message may quote the
    URL. A URL with no scheme or an unregistered one is refused `unknown-scheme` with one fixed
    message (§4.10).
13. **The memory profile in slice 1** reports `values`, `journal`, `views`, `derivedIndexes` and
    `digest` false, and `arrival` true. §5.1's "every capability" is the target for slice 6.
    Step 4d of slice 4 switches `digest` on in the TypeScript stores (reading 139), and step
    4e in the Rust memory store.
14. **Anchors** are a tagged union with one member, `{ kind: "entity", entity }`. A store refuses
    an anchor kind it has no index for with `capability-absent`.
15. **`ArrivalRecord`** moved from the `federation` package boundary to `storage`, which stores
    it. `federation` re-exports it. `storage` still depends only on `delta`.
16. **Conformance.** `runStoreConformance(factory, vectors?)` runs each script on a new store,
    returns what passed and what the profile made it skip, and throws listing every failure. The
    default vectors are generated in memory from the same model that writes `vectors/store/`.
17. **The cost rail** counts the memory store's index work through one counting door over every
    map (`StoreMeter`: keyed lookups, members visited, whole-map scans). The same operations
    over the same footprint make the same counts with 0 and with N unrelated deltas, and no core
    operation scans. Only the `Exporter` scans.
18. **Ownership** (§4.1). The memory store copies claims, signature and arrival at append and
    again on every read, because a bytes payload cannot be frozen. A field outside the canonical
    claims is refused `invalid-admission` at append (issue #133). An extra key of the arrival
    record or of the append entry is dropped, because the hash does not cover them. Both stores
    answer claims as plain objects, as the core's copy is.
19. **Order of checks in `append`.** Two orders are pinned: the head compare-and-set comes before
    the batch is looked at, and every entry is checked (id, signature form, arrival record) even
    when its id is already held. Nothing else is ordered: an empty next head or an unstorable
    frame against a stale head may answer either way. Refusals on a snapshot that is released,
    moved and on a closed store are not ordered either. Where two causes coincide in a vector,
    the vector lists every code that conforms.
20. **Numbers.** `sequence` and `transfer` are integers from 1 to 2^53 − 1 in every witness. `at`
    is a finite number of milliseconds and may be fractional (SPEC-6 vNext §3 does not restrict
    it). A signature, when present, is 128 lowercase hex characters; the store checks the form
    only. A violation is `invalid-admission`.
21. **`invalid-request`, the closed list:** `createPeer` with an empty peer id or without a
    posture; `scope` with a non-finite `timestampAtMost`; `scope` with an `arrivalAtMost` that is
    not an integer from 0 to 2^53 − 1; an unknown requirement name at open; `scopeSource` given a
    member whose id does not recompute, or a malformed member; and, in a dynamically typed
    witness, a request with a value that is not of its type (reading 34), an optional object
    field that is not a plain object (reading 40), and `openStore` options that are not of
    their type (reading 41). A malformed member that a store returns in a `scope` answer is not
    the caller's error: since step 4d a read through `readAnchored`, `StoreReactor`, a pass of
    held views or `fetchScope` reports it as the store fault `malformed-member` (reading 73),
    and the fetch cache keeps its own `invalid-request` for a host that calls it directly. Since
    step 4e the Rust read, `fetch_scope`, `capture_scope` and held views report it as
    `StoreFault::MalformedMember`. No conforming store answers such a member, so no shared vector
    holds the rule; a wrong-store row of each witness does (vectors README §8).
22. **Requirements are an allow-list.** A name outside it is refused and named, never looked up
    on the profile. A capability counts only when it is exactly true.
23. **Handles.** An older `PeerStore` stays valid when the peer is opened again; both are views
    of one peer.
24. **The purge claim** (§4.7.2). The memory store says `unproven` when it removed a target and
    `nothing-removed` otherwise; it never says `proven` (reading 9). Its `rows` surface does not
    say `owed` for a target another peer holds; the outcome says that.
25. **Conformance covers both documents.** `runStoreConformance` runs the scripts and the scope
    cases by default. The scripts alone do not hold a store to the exact upper bound. Each
    witness also runs both against the reference store with every subset of pushdown fields
    switched off (8 runs).
26. **Scheme case** (§4.10). `MEMORY:` opens the memory store. `registerStoreScheme` stores the
    lowercase form.
27. **Shape before state on a snapshot.** A `scope` whose bound is outside its legal values is
    refused `invalid-request` before the snapshot's state is consulted, also on a moved or a
    released snapshot. This matches `append`, where the shape of the call comes first. Reading 37
    names the bound that pins this for a typed store.
28. **A typed witness and a stale head.** Where a witness's types cannot hold a vector's value,
    its runner answers for the store at the boundary, head first: a mismatch of `expectedHead`
    is `conflict`; only otherwise is the answer `invalid-admission`. The head wins in every
    witness.
29. **`invalid-url` has two causes:** `memory:` with an address, and a malformed scheme name at
    registration. A malformed or schemeless URL at open is `unknown-scheme`.
30. **`scopeSource` and a repeated id.** The first appearance is kept and checked; a repeated id
    is not examined. A refused call builds nothing. The source owns its members: it copies them
    in, copies out what `get` and `arrival` return, and its id lists are frozen.
31. **Ownership reaches the profile and the payload.** The public `profile` is a deep-frozen
    copy; the store decides by a private one. A bytes payload is copied with the `Uint8Array`
    constructor, because `slice` on a Node `Buffer` returns a view. Reading 33 says when that
    constructor copies, and reading 35 what "private" means.
32. **Sequences.** A skipped entry (held, or repeated in the batch) spends no sequence and does
    not raise the peer's largest committed sequence. That largest sequence survives a purge that
    empties the peer. Heads compare byte for byte, and null is not the empty string. A forged
    entry is refused also when its arrival record names the claims' real id. A vector pins each
    kind of skipped entry apart: after a batch `[x at 11, x at 60]`, an append at 12 commits.
33. **A store never converts** (§4.1, §4.5 "never repairs"). A store takes a value only when it
    has the type its position requires, and refuses every other value: `invalid-admission` in
    `append`, `invalid-request` elsewhere. The TypeScript witness reads each field of an entry
    once, checks its type, and only then takes it; it computes the id over its own copy, so the
    claims it hashes are the claims it keeps. A bytes payload must be a `Uint8Array` of this
    realm (a `Buffer` and a subclass are). An `ArrayBuffer`, a `SharedArrayBuffer`, an array of
    another element size, a number and a list are refused: the `Uint8Array` constructor would
    view the first two and convert the others. Round 3 asked for "validate, then copy"; the
    witness copies without converting and validates the copy, because an object can answer
    differently between a check and a later copy.
34. **Requests are owned too.** A store reads each field of a request once. A list of ids or
    entities that is not a list of strings, an anchor without a kind, and a batch that is not of
    its shape are refused (the closed list, reading 21, gains this for dynamically typed
    witnesses). An `expectedHead` of any other type is a `conflict`: it is not the peer's head.
35. **Private means unreachable.** What the memory store decides by (its own profile, the stored
    claims, the peers, the closed flag) is not a property of the store object. A cast, or a
    property planted under the old name, reaches nothing.
36. **`scopeSource` builds in the size of its members.** N members at one entity, N negations
    of one delta, one member with N entity pointers, and N appearances of a few ids each cost N
    steps. A rail in each witness times the build of each of these four shapes from outside with
    a monotonic clock, at N and at 8N, and holds the ratio below 24 (linear is about 8,
    quadratic about 64). N is the smallest power of two whose build takes 50 ms or more; the
    build at N is the fastest of five, the build at 8N the fastest of three
    (`vectors/store/README.md` §6). It is a coarse scaling check, not a count, and a stall during
    the builds at N can let a quadratic build pass. Round 3 had each witness count the work
    with a meter the code under test incremented; a build that copied its bucket on every
    insert was quadratic and passed, because the meter counted calls, not work.
37. **A bound that reaches every store.** The vectors refuse `arrivalAtMost: 2^53` on a moved and
    on a released snapshot (reading 27). A typed runner answers `1.5` and `-1` at its own
    boundary; an unsigned 64-bit field holds 2^53, so that bound pins the store.
38. **Ownership is not a vector.** A conformance run never changes a value after it hands it
    over, so a store that aliases passes. `vectors/store/README.md` §7 lists what each store
    tests for itself.
39. **The runner has rules, and a table holds it to them.** Each witness keeps one wrong store
    per runner rule and asserts that the run fails with that rule's message
    (`vectors/store/README.md` §8). A runner asks the store first and judges the answer
    afterwards. A purge that refuses fails its step.
40. **An optional object field is a plain object or absent.** Absent (in TypeScript,
    `undefined`) means none. Anything else that is not a plain object (`null`, a list, a number,
    a string, a boolean, a function, a class instance) is refused `invalid-request`; a store
    never reads it as an empty object, because that answers as if nothing had been asked. In
    slice 1 this is `scope`'s `pushdown` and the options of `openStore`. The options of
    `createPeer` are required and follow the same rule: options that are not a plain object, or
    whose `erasure` cannot be read, declare no posture and are refused `invalid-request`.
    Plainness is the shape of the prototype chain, not the identity of one realm's
    `Object.prototype`: a plain object from another realm is plain, as a list from another
    realm is a list.
41. **`openStore` options.** Absent options mean none, and so does an absent `requires`.
    Otherwise the options are a plain object and `requires` is a list of strings; anything else
    is `invalid-request` with one fixed message. The options are read once, before the scheme,
    and the factory receives the opener's own copy. A name that is a string and not a
    requirement is still refused after the store opens, naming it (reading 22).
42. **A purge forgets the holding, whatever kept the bytes.** After `held-by-other-peer` the
    peer holds the id no longer, as after `removed`. An append of the id again holds it under
    the new appearance and arrival record. A vector reads the record back after exactly that
    sequence; until round 4 no vector did, and a store that served the first record again
    passed. The runner's bookkeeping forgets every target of a purge. A second vector appends
    the id again after the debt settles through a later purge (`removed` for an id the peer no
    longer held), and reads the new record back.
43. **Class `none` is not a runner rule.** A store of class `none` refuses every purge with
    `capability-absent`. The scripts that purge require `purge` and are skipped for it, so no
    shared step reaches the refusal: each witness that has such a store tests it
    (`vectors/store/README.md` §7, test 8). A purge `claim` in a document has exactly the keys
    `unprovable` and `proven`; any other shape is a defect of the document, and a store of
    class `none` that reaches a purge step fails it for want of an expectation.
44. **Script requirements are an allow-list too.** An absent `requires` means none. A name
    outside `purge` and `journal-absent` refuses the script as a defect of the document, in
    every runner; it is never read as some other requirement.
45. **One read per field reaches every field.** The rule of reading 33 covers the claims, the
    signature, the id, the five arrival fields and every field of a request, not the claims
    alone. `scopeSource` reads a member's delta and its id once each, and decides a repeat on
    that one read.

### 4.12 Slice 2 readings

Slice 2 builds the read of §4.4 and §6.2 beside the memory reactor. Its build plan is deleted;
its decisions are in §12. Where §4.3, §4.4 and the plan were silent, the store-backed read
decided as follows. `vectors/store/rounds.json` and `vectors/store/README.md` §5 pin each point
that a vector can pin.

1. **The selection of a read** has two parts: a `pushdown` (§4.3), which the store may apply, and
   a host predicate `admits(delta, arrival)`, which it never sees. The predicate receives the
   delta's arrival record at this peer, so a host can select on arrival without a pushdown. Both
   are pointwise (SPEC-17 §3).
2. **The residual selection** is `admits` plus every pushdown field that the answer of **some**
   round of this read did not report applied. A field stays residual for the rest of the read.
   The host applies the residual to everything it holds. A member the store did trim passes the
   field anyway, so applying it again changes nothing.
3. **A round evaluates over the exact members**, `S(anchors so far over cache ∩ residual)`, and
   never over the whole fetch cache. The cache also holds members that fail the residual and
   members a store returned beyond the scope; they must not reach the evaluator.
4. **Why a round asks only for its new anchors.** Let A be the anchors of earlier rounds, B the
   new ones, p the selection and C the cache. Each earlier answer contains
   `S(A_k over H_p) \ C_k`, so `C ⊇ S(A over H_p)`. The new answer contains
   `S(B over H_p) \ C`. So the cache afterwards contains `S(A over H_p) ∪ S(B over H_p)`, which is
   `S(A ∪ B over H_p)` because S is a union over anchors of closures. Every member of the cache
   that passes the residual is in `H_p`, so by monotonicity `S(A ∪ B over cache ∩ residual)` is
   inside `S(A ∪ B over H_p)`; and it contains it, because all of `S(A ∪ B over H_p)` is in the
   cache and passes the residual. The two are equal. All of it needs one snapshot (§4.3).
5. **Where `exclude` must not cut a chain.** A store that returns exactly closed scopes never
   shows the difference between `exclude` and `excludeIds` to a read in rounds: what the read
   holds is then closed under the negations its selection admits. The difference shows when a
   store returns a member beyond the scope without that member's negators, which §4.3 allows.
   Example: x fails the selection, d negates x and passes, n negates d, and d also points at an
   anchor of a later round. A store that leaves the field to the host may return d early. The
   later round owes n, and the read already holds d. The round vectors hold this shape
   (`b1-late-note-neg-at-c2`), and each witness tests it with a store that returns d alone.
6. **The rounds are normative** (§12, slice 2 decision O3). The first round asks for the request root and the
   term's static anchors. Each later round asks for the anchors the last evaluation shows that
   no round has asked for. SPEC-17 §6 allows lazy growth inside one evaluation; a store-backed
   read does not use it, so two witnesses make the same store calls.
7. **A read makes no store call but `scope`,** one per round. `exclude` names every id held,
   also the ones that fail the residual. Its order is free.
8. **An unanchored term** is refused before any store call, with the SPEC-17 §5 reason
   (TypeScript: `UnanchoredTermError`, with `reason`, and the message
   `term is not anchored: <reason>`). Taking a snapshot is a store call, so `StoreReactor`
   refuses before it opens one. A gather that does not evaluate to an HView is refused
   `result-sort`.
9. **The answer** carries the result, the scope (every anchor asked for), the exact members of
   the last round, the snapshot's revision, and one report per round: its number (from 1 on
   each snapshot), the attempt (1 for the first snapshot; `StoreReactor` counts up when it
   starts again), the revision of the snapshot it ran on, its anchors, how many deltas came
   back, how many the read holds, how many are members, and what the store reported applied.
10. **The round hook** runs after each round's evaluation and before the next `scope` call,
    also after the last round. The read waits for it. The interleaved vectors need it. No vector
    can see a hook that skips the last round, so each witness asserts, for every case, that the
    hook's reports equal the read's own round reports.
11. **A moved snapshot.** `readAnchored` passes `snapshot-moved` up and keeps nothing.
    `StoreReactor.read` and `StoreReactor.fetch` then start again on a new snapshot, with a new
    cache: at most three more times, so at most four snapshots. Any other refusal passes up at
    once, after one attempt. Every snapshot is released, also on a refusal. The answer says how
    many snapshots it took. A cache never outlives its snapshot. A wrapper that starts again but
    keeps its old cache still answers `after` under appends alone, because what it kept is
    still held; after a purge it shows a delta the peer no longer holds. The interleaved purge
    vector catches it.
12. **`fetchScope`** makes one `scope` call and returns a source that knows **exactly**
    `S(entities)` under the selection. A delta the store returned beyond that is not in the
    source. Entities are asked once each, ascending.
13. **The fetch cache owns what it holds** (§4.1, §4.11 readings 33–34). It checks and copies
    each member with the same rule as `scopeSource` (each field read once and type-checked, bytes
    only as the byte array type and never converted) and computes the id over its own copy,
    once. It refuses `invalid-request` for a member that is malformed, whose id does not
    recompute, or whose arrival record is missing or names another id; a refused call adds
    nothing. Everything it hands out is a copy or cannot be changed. A delta with two pointers
    at one entity is listed there once; a pointer at a delta is a negation only with the role
    `negates`. This joins the closed list of §4.11 reading 21.
14. **The read with no fetch cache** (mode 2 of the round vectors) asks for every anchor so far
    in every round and sends no `exclude`, so each answer alone carries the whole scope so far.
    It exists so the vectors can show that the cache changes no answer. Whether such a reader
    also drops what earlier rounds returned cannot be observed and is free.
15. **`StoreReactor`** holds a peer handle and nothing else. `open` makes no store call. It has
    `read` and `fetch`, and no `snapshot`, `arrivalLog`, `digest` or `eval`.
16. **Package edge.** The TypeScript `reactor` boundary may import `storage`. The round-vector
    model needs the evaluator, so it lives with the generator and not in `storage`.
17. **What slice 2 builds.** The read in rounds (readings 1 to 20), the evaluation memo (readings
    21 to 27), the full-surface read (reading 28), and the second run of the existing read
    families (reading 29).
18. **The read trusts `applied`.** It does not check again a field that the store reported
    applied. A check costs work on every honest read, and §4.3 makes a false `applied` a store
    defect that the store vectors catch. Over a store that reports a field applied and does not
    apply it, the read is wrong; each witness has a rail that shows this, so the trust is a
    stated assumption.
19. **The whole-surface mode of the round vectors** (mode 1) derives its scope from the request
    root, the term's static anchors and the anchors that the gather's HView shows. For a
    `resolve` term the gather is the operand: the View shows no anchors. This scope equals the
    scope of the rounds, because SPEC-17 discovery finds only true anchors.
20. **A sticky residual has no vector.** A memory profile is the same in every round, so each
    witness tests reading 2 with a store double that leaves a field to the host in alternate
    rounds, in both parities.
21. **The evaluation memo** (§4.4). A **child evaluation** is one schema body evaluated
    at one root: each child of an `expand`, and the body of a `fix`. The memo maps a key to the
    HView of a child evaluation. The key is (schema reference, bindings, root):
    - the schema reference as the term writes it: the name, or the pinned hash;
    - the bindings in effect: the request's bindings, or the `bindings` of the nearest enclosing
      `fix` that has them. Each is one object for the whole read, because the term and the
      registry do not change during it. A witness keys them by **identity** within the read
      (TypeScript) or by **content**, entry by entry (Rust; a number by its bits). Two binding
      objects with the same entries may share a key or not. Both are safe, because the evaluator
      reads bindings only as values: a hit on equal content returns what the same evaluation
      returns, and a miss only evaluates again. A key must **never** let two bindings that differ
      in any entry share an entry. Identity is enough only because a bindings object does not
      change during a read. A caller must not change a bindings object while a read uses it; the
      type is read-only. Such a change breaks the read with or without the memo: the anchor
      analysis runs once, at the start of the read, over the bindings as they were then;
    - the root entity.

    The term, the registry, `now` and the selection are the same in every round of one read, so
    they are not in the key. A lookup that finds the key returns the stored HView and evaluates
    nothing under it. A child is **final** when every anchor its HView shows has been fetched:
    the id of the HView, and the id of every child expanded inside it, at any depth. The memo
    stores a child evaluation only when it is final. A child that is not final is evaluated again
    in the next round that reaches it. The static anchors need no check: round 1 fetches all of
    them (reading 6).

    One memo serves **one attempt of one read**: one snapshot, one selection, one request. A new
    snapshot starts a new memo, and so does a new read. The memo is **off** when an evaluation
    budget is present: a hit returns a child without the work the budget counts. The final
    `resolve` evaluation (reading 9) uses the memo of the read.
22. **Why a final child is right.** Let D be what the peer holds at the snapshot that the selection
    admits. By reading 4, the members of round k are exactly `M_k = S(E_k over D)`, where E_k is
    every anchor asked for in rounds 1 to k. This holds whichever fields were residual in which
    round. Take a child evaluation (schema R, bindings B, root c) in round k, with HView V, and let
    `A(V)` be the anchors V shows.

    *Where a schema body reads.* An anchored body (SPEC-17 §5) reads deltas only in these places:
    a `group` at the evaluation root; an `inView` pinned at the root, at a constant or at a bound
    hole; a `select`, which decides each delta by its predicate; a `mask`,
    which decides a delta by its negation chains; a set operator (`union`, `intersect`), which
    decides a delta by its membership in both operands; an `expand`, which
    evaluates children; and a `fix`, whose body runs at its own entity. Constants and bound holes are static anchors. The HView-sort spine of
    a body (`prune` and `expand` over their operand) ends in a `group` or a `fix`. When it ends in
    a `group`, the HView id is the root. When it ends in a `fix`, the body reads nothing at its
    own root, and the HView id is the `fix` entity, a static anchor. So every root at which V's
    evaluation reads is a static anchor or is in `A(V)`, apart from children that a `prune`
    drops: those are evaluated and not shown, and nothing they return reaches V.

    *The operands.* Take a level whose root a is in E_k. Write `X(M)` for a DSet-sorted subterm X
    of that level evaluated over the deltas M. Then **`X(M_k) = X(D) ∩ M_k`** for every such X, by
    structural induction on X:
    - `input`: `M_k = D ∩ M_k`, because `M_k ⊆ D`.
    - `select`: its predicate reads the delta itself, and a pinned `inView` at a static anchor
      or at a. Every delta of D that points at such an anchor is in `M_k`, and the inView's own
      term obeys this rule, so the inView selects the same deltas over `M_k` as over D. So the
      predicate decides each delta the same way, and the hypothesis on the operand gives the rule.
    - `mask`: by the SPEC-17 closure lemma, a member of `M_k` has the same negation status in the
      operand over `M_k` as over D. So the mask decides each delta of `X(D) ∩ M_k` the same way,
      and the hypothesis on the operand gives the rule.
    - `union`, `intersect`: these are pointwise in the id. For one id, `union` is the OR of its
      two membership bits and `intersect` is the AND. Another id cannot change those bits. So
      the rule holds by the hypothesis on both operands: intersection with the one set `M_k`
      distributes over union and intersection, and
      `(X(D) ∩ M_k) op (Y(D) ∩ M_k) = (X(D) op Y(D)) ∩ M_k`.

    *The induction.* Go down V from the top. Take a level whose root a is in E_k. Every delta of D
    that points at a is in `S0(a)`, so it is in `M_k`. A `group` at a files only deltas that point
    at a, and its operand over `M_k` is its operand over D intersected with `M_k` (*The
    operands*). So each `group` at a files the same deltas over `M_k` as over D, and each pinned
    `inView` selects the same deltas. The level has the same entries over `M_k` as over D. So it
    expands the same children, under the same schema and bindings. Finality puts each of those children in E_k, so the argument goes
    down one level. The schema DAG is finite (SPEC-3 §3), so the induction ends. Therefore **V
    equals the same child evaluated over D**. This is the SPEC-17 §6 theorem for the term
    `fix(R, c, B)`: its scope is `E* = static ∪ A(V)`, and `M_k` contains `S(E*)` and is closed
    under negation.

    *Later rounds.* In a round j > k, `M_j = S(E_j over D)` with `E_j ⊇ E_k ⊇ A(V)`. The same
    induction runs over `M_j`, so the child over `M_j` equals the child over D, which is V. **No
    later round can change a final child.** A delta that a later round adds is in `S(E_j)` and not
    in `S(E_k)`. It does not point at any anchor in `A(V)`, because `S0(a) ⊆ M_k` for each of them,
    so no `group` of V files it and no pinned `inView` selects it. It negates no member of V's
    levels either: a negator of such a member x is in `N*(x)`, and `N*(x)` is in the scope of x's
    anchor, which `M_k` holds. A store that returns deltas beyond the scope changes nothing: the
    read evaluates only over the exact members (reading 3).
23. **A child does not depend on members under other anchors.** The members of a round come from
    every anchor fetched so far, and a child's operands see all of them. They do not change its
    answer. A `group` files only deltas that point at its own root. A pinned `inView` selects only
    deltas at its own anchor. A `select` decides each delta alone, and a set operator decides it
    by its membership in operands that obey the same rule (reading 22, *The operands*). A
    negation that decides one of the child's members is in that member's scope, whatever entity
    the negation points at. So a final child depends only on `S(static ∪ A(V))` over D, which no later round
    changes. A delta that points at the child's root and also at an anchor of a later round is in
    `S0` of the child's root, so it arrives with that root (in the round vectors,
    `g-features-c1` at `garden:1` and `cutting:1`). The residual selection does not change this:
    reading 4 makes the members of every round exact over the same D.
24. **Shapes the key keeps apart.** One entity reached under two schemas, or under two bindings, has
    two keys and two evaluations. The bindings can change what a `mask trust` or a `select`
    decides, so one HView cannot serve both. The case `one-child-under-two-bindings` reaches
    `cutting:1` under one schema with two bindings in one round, and the two HViews differ; a key
    without the bindings fails it. Two pinned references are two schemas too: the case
    `one-child-under-two-pinned-schemas` reaches `cutting:1` and `cutting:2` under two pinned
    hashes in one round, and a key that does not tell the hashes apart fails it. A diamond under
    one schema and one bindings object has one key (`plant:s` under `Tree1`, from both beds).
    Within one round, every evaluation of that key sees the same members and gives the same
    HView; once it is final, every later round gives that HView too (reading 22).
25. **The memo never outlives its attempt.** A child stored on one snapshot can be wrong on
    another, because an append or a purge can change what it reads. The interleaved case
    `an-append-after-the-third-round` strikes `c1-height` at `cutting:1` after the round that
    stores `Leaf` at `cutting:1`. A wrapper that starts again but
    keeps its memo shows the old `cutting:1` beside the new members: neither answer. A change after
    round 1 cannot show it, because round 1 finishes no child. A memo kept across two reads fails a case for the same
    reason: the selection, the bindings or the snapshot change the members, and a stored child
    does not follow.
26. **What the memo saves.** A key is stored at most once and is not evaluated again after that.
    So a read with the memo evaluates each key once as final, plus once for each time a round
    reaches it while it is not final. A read without the memo evaluates every child it reaches in
    every round. A witness counts both through its memo hook, not by timing.
27. **The answer reports what the memo stored.** The memo changes no answer, so no case can see a
    read that ignores the memo switch, or that uses a memo when the switch is off. The answer
    therefore carries the number of child evaluations its memo held when the read ended
    (TypeScript `StoreRead.memoStored`): 0 with the memo off, and the number of keys stored with
    it on. Over the round vectors, `the-whole-garden` stores 18 with the memo and 0 without. The
    count is of the last attempt; a read that starts again starts a new memo (reading 25).
28. **The full-surface read** (§6.6). `readFullSurface(peerExporter, request)` lists the peer
    through its `PeerExporter`, keeps the deltas the selection admits, and evaluates the term
    over them with the ordinary evaluator. It takes any term, anchored or not, and its route
    report says `optimized: false`, with how many deltas it listed and how many it admitted. It
    keeps nothing. Calling it is the explicit flag of §6.6: it needs an exporter, and a serving
    path that holds only a peer handle (`StoreReactor`, a snapshot) has none. A listing carries
    no arrival record (§4.7.6), so the read applies `timestampAtMost` and `excludeIds` itself and
    refuses `invalid-request`, before it lists anything, a selection with `arrivalAtMost` or a
    host predicate. A listing whose id does not recompute is refused, not repaired.
    `collectDeltaSet(peerExporter)` is the listing as a set. A store that keeps arrival records
    in its listing in a later slice can lift the refusal.
29. **The existing read families run a second time through a store** (§12, slice 2 decision
    O2). Each witness
    loads each family's deltas into a memory store peer with its fixture loader and expects the
    family's own bytes: every evaluation case of `vectors/l1-eval` (an anchored term through
    `readAnchored`, from the case's root or else its first static anchor; an unanchored one
    through `readFullSurface`), the SPEC-17 read cases through `readAnchored` with their scope
    and members, its scope cases through `fetchScope` with the exclusions as a pushdown, the
    negation-witness cases of `vectors/l2-reactor/governed.json` over the scope of the entities
    the target points at, and the principal cases (slice 2 step 3). Of the 107 evaluation cases,
    56 are anchored and 51 are not. The rejects, the parse and strict-key files, the schema
    loads and the whole-set `governed` and `latestByKey` cases are not run again: a store adds
    nothing to a refusal, and a whole-set load is a full-surface read. Ingest, dispatch and the
    journal (transaction, atomic-transfer, materialization, command and peer families) move in
    slices 3 and 4.

### 4.13 Slice 3 readings

Slice 3 builds the change feed of §4.6 (steps 1 to 4), freshness (steps 5 and 6), the feed
cursor (steps 7 and 8) and held views (steps 9 and 10). Its build plan is deleted; its decisions
are in §12, and what later slices owe is in §10.2. Where §4.6 and the plan were silent, the feed
decided as follows. `vectors/store/scripts.json`, `vectors/store/freshness.json`,
`vectors/store/follow.json`, `vectors/store/views.json` and `vectors/store/README.md` §3.9, §9,
§10 and §11 pin each point that a vector can pin.

**A map of the readings.**

| Topic | Readings |
|---|---|
| The feed: records, pages, the floor, retention, shape | 1 to 23 |
| Freshness: the window, captures, histories, `checkFresh` | 24 to 54 |
| The feed cursor, followers and full mirrors | 55 to 72 |
| Store faults (error values with a named rule) | 46, 63, 68, 73, 74, 89, 97, 103 |
| Held views (`StoreViews`), with their cost rails | 75 to 96, 98, 99, 101 |
| The runners' words and order | 53, 54, 67, 100 |
| `StoreReactor`: a moved `read()`, and the revision it checks | 102, 103 |

1. **Revisions are integers.** A revision is an integer from 0 to 2^53 − 1 in every witness. The
   vectors need this to name a revision past the current one (`ahead`, README §3.9).
2. **Bad bounds.** A `from` or `to` that is not such an integer is refused `invalid-request`. It
   joins the closed list of §4.11 reading 21; a typed witness cannot receive one.
3. **The order of the answers** is stated once, in §4.6: `store-closed`, `capability-absent`,
   the shape of the bounds, an explicit `to` below `from`, then `resync-required` exactly when
   `from` is below the floor or above the current revision, then `ok`. The shape of a request
   comes before the feed's state, as in §4.11 reading 27. The TypeScript memory store follows
   this order; it never answers `capability-absent`, because it always serves a feed.
4. **A defaulted `to` is never compared.** A cursor from the future with no `to` answers
   `resync-required`, not `invalid-request`. Otherwise the default `to`, the current revision,
   would turn every cursor from the future into a refusal.
5. **A complete page ends at `to`.** When a page holds every record of the range, `through` is the
   clamped `to`, also when the last record is below it. A store whose revisions skip values would
   otherwise answer a range with no record by `through = from`, and its caller would never stop.
   For a store whose revisions advance by one, as the memory store's do, this is the last
   record's revision, or `from` when there is none. One answer reads the clamp of `to` and its
   records at one revision. Records become visible in revision order: a record at revision r is
   visible only when every record at or below r is. A sequential runner cannot test the second
   rule; a store open to several writing processes enforces it at commit, and slice 4 owns its
   rail.
6. **The floor is one number.** The floor is the revision of the newest dropped record, or the
   peer's first revision when nothing was dropped. `from` below the floor answers
   `resync-required`, also when the range holds no record (`from = to`). `from` at or above the
   floor never does, unless it is above the current revision. A store keeps this one number and
   needs no revision of anything else it dropped. Where revisions advance by one, the floor
   equals the revision just before the oldest kept record. Where they skip values, the two
   differ, and a `from` between them is above the floor; the runner probes this (README
   §3.9.4).
7. **A bounded retention is exact.** `{revisions: n}` keeps exactly the records of the latest n
   advances. The runner then predicts `resync-required` exactly. A store that drops later than
   it writes declares the n it is sure to keep, and fails the vectors if it keeps more.
8. **The name of the bound.** The profile keeps `{revisions: n}` and does not rename it to
   records. One record per advance makes the two counts equal, and the Rust profile already has
   `Revisions(n)`.
9. **No feed.** On a store whose `changeRetention` is `none`, `changes` refuses
   `capability-absent`. The requirement `changes` holds exactly when the retention is not `none`.
   This replaces §4.11 reading 10: the memory store now serves the feed, and its profile says
   `unbounded`.
10. **What `removed` lists.** It lists the targets that this peer held when the purge began, whatever
    their outcome. A target reported `removed` because its debt settled was not held, so it is not
    listed. The outcome alone cannot decide this.
11. **The head of a purge record** is the peer's head, which a purge does not move.
12. **`resync-required` carries `current`**, the peer's revision when it answered. A caller learns
    where to start reading again without a second call.
13. **`changes` belongs to the peer, not to a snapshot.** It reads the current feed. A follower needs
    the newest records, and a snapshot cannot see a later commit.
14. **Records are owned, in every store.** A caller may change anything `changes` returned: the
    page, its list of records, a record, a record's `added` or `removed` list. No later answer of
    the store changes. The runner tests this (README §3.9.5, check 14; §7, test 9). The
    TypeScript memory store meets it by handing out records it froze when it wrote them, in a
    new list per page.
15. **The memory store's options.** `changeRetention` is `unbounded` (the default) or
    `{revisions: n}` with n an integer from 1 to 2^53 − 1, in every witness. `changePageSize: n`
    bounds a page to n records, n an integer of 1 or more; it exists so tests exercise paging.
    Any other value is refused `invalid-request` when the store is made.
16. **The memory store finds `from` by arithmetic.** Its revisions advance by one and every advance
    writes one record, so the record after `from` sits at a fixed offset from the oldest kept
    record. A dropped record frees its slot, and the slots are compacted when half are free.
17. **The vectors check every step.** On a store that serves a feed, the conformance runner checks
    each peer's whole kept feed after every step of every script, the slice 1 scripts and the
    scope setup included. It also checks that each commit wrote exactly its own record, and that
    every other step wrote none. Each witness runs the scripts again on a reference store that
    keeps two records, and on one whose pages hold one record (README §3.9).
18. **A witness without the feed skips it.** The requirement `changes` skips the feed scripts on a
    store whose retention is `none`, as `purge` does (§4.11 reading 44). Both witnesses serve the
    feed and run the feed scripts.
19. **Cost is timed.** The two cost promises of §4.6 have rails timed from outside, as §4.11
    reading 36 does: a window of fixed size read once after each of N records, and N appends that
    keep N / 4 records, each at N and 8N (README §3.9).
20. **Exact shape.** Each answer of `changes` has exactly its keys (§4.6, "Shape"). A key the
    contract does not name fails, so a store cannot carry bytes in a record unseen. A typed
    witness whose record and page types have exactly the contract's fields meets this rule by
    construction, and names the rule-table rows it cannot reach. An adapter that decodes a
    serialized answer MUST refuse a field it does not know.
21. **Revisions that skip values conform.** A store whose revisions are two or three apart, kept
    whole or bounded, with any page size, passes every vector. Each witness pins this with
    stores that scale the reference store's revisions (README §8).
22. **Below the floor, between revisions.** Where revisions skip values, every `from` between the
    revision before the newest dropped record and the floor is below the floor and answers
    `resync-required`. The runner asks at every such integer (README §3.9.4, item 2). A store that
    reads on from past the newest dropped record and answers `ok` there loses that record
    silently.
23. **Asking again may give another prefix.** The ownership check asks a range again after
    changing the first answer. The second answer may hold more or fewer records, because a
    store may return any prefix (§4.6). Only the records the two answers share by revision must
    be equal (README §3.9.5, check 14).
24. **Validity in a read.** Evaluation keeps exactly the deltas valid at the read's `now`
    (`validFrom ≤ now < validUntil`), once, at its boundary. So between two boundaries of the
    operand the read cannot change with time, and a boundary at `now` has already taken effect:
    `since` takes the greatest boundary at or before `now`, `expiresAt` the least after it.
25. **A window, not an expiry.** A capture is valid over `[since, expiresAt)`. With `expiresAt`
    alone, a capture of a read at 100 that holds one fact valid from 100 answered `current` at 99,
    where a read at 99 differs (`freshness.json`, `a-fact-that-starts-at-now`). `checkFresh`
    therefore needs `now`, and answers `not-yet` below `since`.
26. **The operand, not the answer of a store.** The window is taken over the read's exact members
    (§4.12 reading 3), negators included, never over what the store returned. A store may return
    more than the scope, and two stores must give one window. The vectors run once on a store
    that applies no pushdown field, so a window over what it returned fails.
27. **A fetched scope has no `now`.** A law reader asks a fetched scope questions at its own times.
    So a fetched scope answers `validityAt(now)`, the window of its members at that `now`, instead
    of carrying one. TypeScript precomputes the sorted boundaries, so a call costs O(log members).
28. **A capture is asked for.** `readAnchored` and `StoreReactor.read` carry `since` and
    `expiresAt` always, and a capture only on request (`capture: true`). With nothing pushed
    down, the read's fetch cache is the raw scope (§4.6), and the capture costs no store call.
    With a pushdown, the read makes the id-only calls of the raw scope after its last round. This
    is the one exception to §4.12 reading 7, and only a read that asks for a capture makes it.
    `captureScope(snapshot, entities, now, selection)` takes a capture beside a fetched scope.
29. **The raw scope from ids.** `rawScope(snapshot, anchors)` asks `targets` of the anchors once,
    then `negators` of each new layer until a layer adds nothing. It asks for each member once,
    so it costs O(|members| × log N) in closure depth plus one calls.
30. **Entity anchors only.** A capture, `rawScope` and `touching` read entity anchors, the only
    kind slices 1 and 2 built. A well-formed anchor of another kind of §4.7.1 (`kind` is `value`
    or `derived-index`) is refused `capability-absent`, as `scope` refuses it. A malformed anchor
    (wrong keys, wrong types, an unknown kind) is refused `invalid-request` (§4.6).
31. **The order of the first touch.** Records in revision order; within one record, `removed`
    before `added`; each list in its own ascending order; for one delta, `targets-anchor` before
    `negates-member`. Two witnesses then report one touch. No store yet writes a record with
    both lists, so the shared `touching` cases pin the order within one record.
32. **A re-added member touches twice.** A member is yielded by an anchor or negates a member. So
    when it comes back, rule 2 of §4.6 also touches. Rule 1's clause "also when the id is added
    again" decides only that the first touch is the removal. A reader that ignores a re-add
    therefore reports the touch one record late, and the vectors catch it by the touch.
33. **`checkFresh`'s calls are normative.** One `read`; when its history is not the capture's,
    nothing more; no feed at equal revisions; a capture from a later revision answers
    `resync-required` with no feed call; `changes(c, r′)` with an explicit `to`, then from each
    `through`; one `get` per page that names an added id, of exactly those ids, ascending, before
    the page is judged, and none for a page with no added id; no call after the page that touches
    or after `resync-required`; the release of the snapshot. Cost is a property of calls, and a
    reader that reads past r′ shows only in its calls.
34. **The answers in order.** `resync-required` first, then `stale`, then the window: `not-yet`
    when `now < since`, `expired` when `now ≥ expiresAt`; else `current`. A touch decides before
    time does, because a stale capture is wrong at every time.
35. **A moved snapshot.** On a store without read transactions, a commit during a check moves its
    snapshot, and its `get` refuses `snapshot-moved`. `checkFresh` then starts again on a new
    snapshot, as `StoreReactor` does (§4.12 reading 11): at most four snapshots, each released.
    A `current` answer speaks for the snapshot the check read; a later commit is a later check.
36. **Freshness needs the feed.** Every freshness case requires `changes`. A store that keeps
    fewer records than a case needs answers `resync-required` for a capture below its floor; the
    runner expects that answer there, as it does for `changes` steps (README §9.3).
37. **The history is read with the revision.** `Snapshot.history` is there so that a capture's
    history and revision come from one read, and a check's comparison too. `PeerStore.history`
    is the same value, for a caller that holds no snapshot. Every handle of a peer reports it.
38. **The memory store's history.** Each `createPeer` mints a value: `memory:local:<n>` from one
    counter for the module, so two peers, two stores, or one name created twice never share one
    in a process. The prefix marks it as local to the process, and `parseCapture` refuses it: a
    capture serialized in one process and parsed in another could otherwise meet another peer
    with the same `memory:local:1` and answer `current` falsely. The package boundary forbids
    ambient randomness and `globalThis` in the store, so the counter is per copy of the module; a
    capture from another copy fails the built-capture check (§4.6). A host passes `mintHistory`;
    a mint that answers no non-empty string, or a string with the local prefix, is refused
    `invalid-request` when the peer is created, since the mint is a function and runs then.
39. **The runner checks histories by equality only.** A random value cannot be pinned. A created
    handle's history is a non-empty string, other peers of the store have other values, a
    reopened handle and every snapshot report the peer's value (README §1.3). One name created in
    two stores has two values; no script can delete a peer, so each witness tests that itself
    (the TypeScript stores since step 4d, reading 144).
40. **A capture is checked, never repaired.** `makeCapture` and `parseCapture` refuse a list that
    is not strictly ascending by UTF-8 bytes; they do not sort. A capture stored by code that
    sorted by UTF-16 code units (JavaScript's default `sort`) is refused, not searched in the
    wrong order and answered `current`. The runner checks every capture a witness returns this
    way. `parseCapture` checks shape, not truth: a host that keeps captures where it does not
    trust what is at rest (§4.9) protects their integrity itself.
41. **`rounds.json` pins the window and the raw scope.** Each expected answer carries `since`,
    `expiresAt` and `rawMembers`, the raw scope of `scope` (a capture's members). Four cases read
    at `now` 55, inside the fixture's boundaries, so the window is closed at both ends and the
    dynamic anchors differ from those at 100.
42. **Only built captures are answered for.** A capture copied with a spread, cast from a plain
    object, or parsed from JSON without `parseCapture` is refused by `touching` and `checkFresh`.
    The type brand alone is a compile-time check; a reversed member list in a copy otherwise
    searched wrong and answered `current` after a member was purged. The maker takes a live
    snapshot and reads its history and revision; it never reloads a stored capture. A host that
    fabricates a snapshot to feed stored values to the maker defeats `parseCapture`'s refusal of
    a process-local history, and can get a false `current`.
43. **The generators prove each window.** For every capture and every round read, the generator
    checks over the model that the operand's valid set is the same at `now`, at `since`, at a
    midpoint and just below `expiresAt`, and differs just below `since` and at `expiresAt`; a
    null bound means no boundary on that side. A window scan that is wrong fails generation.
44. **Run 6.** A store may trim by the whole selection and report nothing applied (§4.3). The
    reference store with no field applied returns the whole raw scope, so a capture that takes
    the fetch as its members whenever nothing is reported applied passes runs 1 to 5. Run 6
    trims and reports nothing, and that capture fails (README §9.4).
45. **The probe below the floor is bounded.** It asks at most 24 values below the floor, at fixed
    points (README §3.9.4, item 2), so a store whose revisions are far apart keeps the runner
    cheap. Both witnesses ask at the same points.
46. **A page with no progress is a store fault.** Inside `checkFresh`, a page of the feed whose
    `through` is not above its `from`, short of r′, breaks §4.6 ("Pages"): the rule
    `no-progress`. So does a page whose `through` is past r′, the `to` the check asked for: it
    claims records the check cannot judge, and `current` would speak for them (`past-the-bound`).
    Neither is a verdict: `resync-required` would send the caller to rebuild over a broken store.
    The call fails before the page's ids are fetched or judged, and it fails with a store fault:
    an error value that names the rule and the values that show it (reading 73).
47. **`now` is finite.** `checkFresh` and the capture-from-scope function (TypeScript
    `captureScope`, Rust `capture_scope`) refuse NaN, Infinity and −Infinity with
    `invalid-request`, before any store call.
48. **One capture JSON.** The shape of §4.6 ("The capture JSON") is the Rust witness's
    `Capture::to_json` and the TypeScript capture itself. `vectors/store/capture-interchange.json`
    holds one capture written by each witness, with a minted history, and each witness parses both
    (README §9.8).
49. **A repeated mint is refused.** A mint that answers a history this store already issued to a
    peer is refused `invalid-request` when the peer is created. A host mint that repeats would
    otherwise give two peers, or a peer created anew, one history, and a capture of one could be
    judged against the other. The mint takes the peer's id in both witnesses and runs after
    `peer-exists`, so a refused name never spends a minted value.
50. **A revision written `1.0`.** JSON has one number type, so `parseCapture` reads `1.0` as the
    integer 1 and refuses `1.5`. A witness whose JSON reader keeps integers apart accepts a whole
    float as the integer.
51. **An empty pushdown pushes nothing.** A pushdown object with no fields is nothing pushed down:
    a read or a capture takes its raw scope from the fetch, as with no pushdown at all.
52. **`touching` trusts its records.** Its precondition is that `records` are ascending by
    revision and lie in `(capture.revision, r′]`. It does not check this; `checkFresh` meets it,
    and a host that calls `touching` itself must.
53. **The runner's message for a refusal.** A store refusal that passes up out of a check fails
    with `checkFresh refused with <code>` (README §9.3).
54. **The order of a capture's defects.** A capture with two defects is refused by the first in
    this order: the keys (`parseCapture` only), the history (empty, then local to a process), the
    revision, then each anchor whole and in order (its shape, its kind, its entity) before the
    next anchor, then the anchors' order and uniqueness, then the members (types, order,
    uniqueness), then the window (types, finiteness, `since < expiresAt`). So an empty history
    beside a `value` anchor is `invalid-request`, not `capability-absent`, and an entity anchor
    whose entity is a number, before a `value` anchor, is `invalid-request` too. Both witnesses
    read one table of such inputs, `vectors/store/capture-defects.json` (README §9.7).
55. **A follower starts from a position and a read.** `positionOf(snapshot)` is the start, and
    nothing else is. A mode that starts at the beginning of the feed would fail under bounded
    retention, and it would hand out the records of ids the peer purged long ago. The read (on
    the snapshot, or an export after it, reading 69) is the state; the feed is only the change
    since the position.
56. **A position past the snapshot answers without the feed.** The contract first said a store's
    `resync-required` for a position ahead is passed on. But the pull asks with an explicit `to`
    (the snapshot's revision), and `changes` refuses a `to` below `from` with `invalid-request`.
    So the cursor answers `resync-required` itself when the position is past the snapshot, with
    no feed call, as `checkFresh` does. A store's `resync-required` from below the floor is still
    passed on.
57. **`current` is the snapshot's position.** A resync answer carries the history and revision of
    the snapshot the pull read, also when the store's answer named a later revision. One pull
    speaks for one snapshot.
58. **The apply rule is exact; the order inside a page is not what makes it so.** The brute
    force of the generator and the fuzz confirm the rule of §4.6, "The follower's guarantee",
    at every quiet point, with pages of one to three records and whole pages, across peers and
    debts. Two variants were measured. A mirror that ignores `removed` misses the holdings (1,598
    quiet points in 2,000 sequences). A mirror that applies all removals of a page before all its
    deltas is also right at every quiet point: an id delivered and then removed inside one page is
    held at the snapshot only because a later record adds it again. The rule keeps the per-record
    order because it also gives the property between quiet points (§4.6).
59. **An added id with no bytes is deleted.** The rule deletes an added id that came with no
    delta. From a snapshot start the mirror lacks the id there anyway: the record before it that
    names the id removes it, or the id was not held at the start. From an export start the mirror
    may hold it, because the export saw it; a later record removes it. Deleting at once drops the
    bytes sooner. The fuzz measures no difference between deleting and keeping at any quiet
    point, from either start.
60. **`resync-required` is final for a cursor.** Every later pull answers the same object values
    with no store call. A cursor that asked again could see the peer pass its position and answer
    `ok` with records of a history it never read (`follow.json`, `pull-after-resync`).
61. **Deltas come from two calls.** `get` gives the bytes and `arrivals` the arrival records, both
    on the pull's snapshot, both with the page's added ids, `get` first. A store whose two answers
    name other ids is at fault. The runner logs both calls.
62. **A pull is one page.** A pull never reads a second page; a follower that is behind pulls
    again. A pull's cost is then bounded by the store's page, and a slow follower cannot hold a
    snapshot for an unbounded range.
63. **Faults and moves.** A page with no progress (`no-progress`), a page past the snapshot
    (`past-the-bound`), an answer with ids the pull did not ask for (`unasked-ids`, reading 74)
    and a `get` and `arrivals` that name other ids (`mismatched-answers`) fail the pull with a
    store fault, the error value of reading 73, as reading 46 does for `checkFresh`. On
    `snapshot-moved`, from `read()` itself or a later call, the pull starts again, at most four
    snapshots. An error does not move the cursor, and the cursor stays usable.
64. **Pulls on one cursor do not overlap.** TypeScript queues them in call order. A typed witness
    whose pull takes the cursor mutably meets this by construction.
65. **A position crosses a process only with a minted history.** `parsePosition` refuses a
    history with the local prefix (`memory:local:`), for the reason of reading 38.
    `followFeed` accepts one: a cursor inside the process that read the history is sound.
66. **Where the position comes from.** `StoreRead.position` and `FetchedScope.position` are the
    position of the snapshot they read. `StoreReactor.follow(from)` returns `followFeed(peer,
    from)`. The reactor has no `position()` of its own: the reactor holds no exporter, and a full
    mirror takes its position with `positionOf` on a snapshot of its own before its export
    (reading 69). A scoped read's position serves `checkFresh`-style comparisons (reading 71).
67. **A single pull in the vectors.** A `pull` step with `once` pulls exactly once, in a case whose
    store pins its page size and retention, so that no run changes the page. With commits between
    single pulls, a pull delivers the bytes held at its own snapshot, which a catch-up of one
    snapshot cannot show. The review's follower W6 kept what one catch-up delivered and handed it
    out again: it made exactly the calls the contract asks for, and only
    `a-purge-between-single-pulls` catches it (README §10.6).
68. **A fault is found before the page is judged.** `checkFresh` and the cursor check `through`
    before they fetch or judge a page's ids. The rails give a faulty page a record that adds a
    touching id (`checkFresh`) or an added id (the cursor): in the other order, `checkFresh` would
    answer `stale` and the cursor would make a `get`.
69. **A full mirror starts from a position, then an export.** §4.6, "How a full mirror starts".
    The fuzz of the TypeScript witness ran 25,000 sequences: 18,011 mirrors started from an
    export, 12,568 of them seen with ids too early or too late, and 1,483 entries with no arrival
    record. At 84,369 quiet points the mirror equalled the holdings; between them, the property of
    §4.6 held at every pull. Snapshot starts: 123,980 quiet points, no miss.
70. **An export carries no arrival records.** A follower asks `arrivals` on later snapshots, or
    states its guarantee for ids and bytes only (§4.6).
71. **A scope uses `checkFresh`.** A scope is not a mirror; a host that keeps one checks its
    capture and reads again. The feed's pages are for full mirrors.
72. **A follower's mirror lies outside erasure.** A follower holds a purged delta's bytes until it
    pulls the removal, and as long as it stops pulling. The host erases them. After
    `resync-required` the follower replaces its mirror and never merges (§4.6, §4.7.2).
73. **A store fault is an error value.** `checkFresh` and a cursor's pull report a store that
    broke its contract as a value, never by aborting the host: slice 4 brings stores that can be
    remote, and a library must not take its host down over one faulty store. The fault names its
    rule with the same words in every witness: `no-progress`, `past-the-bound`,
    `mismatched-answers`, `unasked-ids`, `revision-out-of-range` (reading 97) and
    `malformed-member` (reading 21). It is distinct from a refusal (`StoreError`): a
    refusal is the store keeping its contract, and a fault is the store breaking it. TypeScript
    throws `StoreFaultError`, with `rule` and `values`; Rust returns `FeedError::Fault`, a
    `StoreFault` whose variant is the rule and whose fields are the values. Every snapshot is
    still released, and a failed pull leaves the cursor where it stood.
74. **`get` and `arrivals` answer only what was asked.** An answer that names an id the call did
    not ask for, names an id twice, or is not ascending is the fault `unasked-ids`, and the
    reader uses none of it. Otherwise a faulty store could hand a follower the bytes of a delta
    the peer purged, or have `checkFresh` judge a delta no record named.
75. **A hold passes for the whole set.** `hold` makes the same pass as `refresh`, over every held
    view, then reads its own view if it is not held. A holder keeps one processed position, and
    every held view stands there. A hold that judged its one view alone would leave the views at
    two positions. The next pass would then read records that some views had already judged, and
    read them again where the exact rule owes nothing. A hold of a held view that nothing touched
    costs one pass with no read (`views.json`, `a-hold-passes-for-the-whole-set`).
76. **`changed` speaks for refreshes.** A hold's pass may read other views again. Their new bytes
    are not lost: `refresh` answers every view whose bytes differ from its baseline (the bytes at
    the previous refresh, or its first answer since). A view is not in `changed` merely because it
    is new; it is there when its bytes changed after its first read (`views.json`,
    `a-new-view-that-changes-before-the-refresh`). The contract's first text said that views first
    held since the previous refresh are never there; that was wrong. The answer of a `hold` goes
    to its caller; `changed` is for the host's subscribers. A host that copies every `hold` answer
    sees a view change and then never hears that it changed back: the TypeScript fuzz found this
    in its own first model of the host (seed 62 of 2,000). A host that copies from `changed` alone
    misses an evicted view held again (reading 91). The host rule of §4.6 is the one rule: copy a
    `hold` answer whose `from` is `new`, then only `changed[].after`, and stop maintaining a view
    named in `evicted`.
77. **A capture moves without a write.** The contract first said that the captures of untouched
    views move to the pass's revision. Rewriting each costs O(held views) per pass, which the cost
    rule forbids. Every held view stands at the processed position by the claim, so the holder
    builds the moved capture only when `hold` answers one, with `advanceCapture` (§4.6). The
    function is internal and states its assumption; `makeCapture` and `parseCapture` do not
    change. `ViewRead.capture` is an addition to the contract: it lets a host hand a view's
    capture to `checkFresh`, and a rail does so and gets `current`.
78. **No view, no feed.** A pass with no view held reads no feed: there is nothing to touch. Its
    snapshot's position becomes the processed position. So the first `hold` reads `read`, one
    round of `scope` calls and `release`, and nothing else.
79. **Epochs compare by value.** A view is read again when its program's epoch differs from the
    epoch it was read under. An epoch set and then set back before the next pass reads nothing:
    the host says its state is the one the view was read under (`views.json`, `set-epoch`).
80. **The vectors pin the re-read set without a selection.** With a selection a holder may read a
    view more often (§4.6). So `reread` in `views.json` lists only views of programs without a
    selection, and `hold` carries no `from` for a program with one; the runner still pins `new`
    for a view not held, which a selection cannot change (reading 91). The bytes are pinned for
    every program. The case `a-program-with-a-selection` has a touch the selection rejects.
81. **`drop` and `setEpoch` are queued.** The contract wrote them as `void`. Rule 6 serializes
    them with `hold` and `refresh`: a `drop` during a pass must not land before the pass applies.
    So both answer a promise. Neither makes a store call.
82. **The bytes of a View.** The contract said "canonical HView". A `resolve` program answers a
    View, so `bytes` is the canonical encoding of the read's result, HView or View, as
    `rounds.json` encodes it (`canonicalHex`).
83. **Eviction is not a change; it is reported apart.** Holding one view more than `maxViews`
    forgets the least recently held view. Only `hold` counts as a use; a `refresh` that reads a
    view does not make it recent. The pass of that `hold` does not read the view it will forget
    (reading 94). The evicted view is not in `changed`; the next refresh names it in `evicted`
    (reading 92). A later `hold` of it reads it again (`from: new`, the bytes now:
    `an-evicted-view-is-read-again`; a holder that served the old bytes passed every other case).
    Forgetting leaves no index entry: a rail checks that every index returns to its size, and the
    wrong holder that keeps entries reads a dropped view again (`drop`). `drop` of a program not
    registered is refused `invalid-request`, as `setEpoch` is; `drop` of a view not held is no
    error.
84. **A failed pass applies nothing.** A pass decides, reads, and only then applies. A store
    fault (readings 46, 73, 74 and 89) or a refusal fails the call, and no view, index entry or position moves. A
    holder that moved its position on a failure would skip the records of the failed pass: the
    rail's next refresh then misses a touched view.
85. **The key order.** `reread` and `changed` are ascending by program name, then root, each by
    UTF-8 bytes. Both witnesses order them so, and the runner checks it. The order of the reads
    inside a pass is not part of the contract: the call walk allows any.
86. **The proof.** The generator of `views.json` holds views as the contract says and proves, at
    every pass, that each view it keeps equals a fresh read over the model (rule 1), and that a
    view is touched exactly when its raw scope changed, an arrival record changed, or a member left
    (rule 4). The TypeScript fuzz ran 20,000 sequences (README §11.6); its committed form runs
    2,000.
87. **The cost.** A pass looks up each record's ids in the inverted index. The TypeScript rails
    measured ratios of 12 to 14 (held views), 10 to 11 (holdings) and 8 to 9 (earlier records) for 8N against
    N; a holder that asks `touching` of every view per page measured 44.
88. **A held view lies outside erasure, until a pass that succeeds reads the purge.** The review
    of step 9 found the first build keeping a purged payload in the baseline of `changed` past the
    pass that read the purge, and handing it back as `before` at the next refresh. The rule now:
    the first pass that succeeds after the purge reads the record removing the delta, reads again
    every view whose raw scope holds it and releases every baseline read from a raw scope that
    holds it; the next refresh reports such a view with `before: null`. A pass that reads the
    record and then fails applies nothing (reading 93). A baseline the purge did not touch is unchanged: its raw scope does
    not hold the delta, so its bytes cannot carry it. A resync releases every baseline. After the
    pass the holder keeps none of the payload anywhere; the rail walks the holder's objects for the
    payload and finds none, while a named bystander is not read again and keeps its bytes and
    baseline (`views.json`, `a-purge-read-by-a-hold-releases-the-baseline`; the wrong holder that
    keeps the baseline fails it). A baseline can carry a member the view has since lost, so the
    holder looks a removed id up in a baseline index as well as among current members
    (`a-baseline-keeps-a-member-the-view-lost`). What a holder answered before that pass is the
    host's copy. A host that erases runs a `refresh` that succeeds on every holder, or drops the
    views, before it reports, and erases its own copies (§4.6, §4.7.2; §10.2, "Slice 5 owes").
89. **Faults in a pass.** A pass reports a store that breaks its contract as the fault value of
    reading 73, with the rules of the cursor: `no-progress`, `past-the-bound`, `unasked-ids` for
    its `get` answer (reading 74), and `revision-out-of-range` (reading 97). A pass makes no `arrivals` call, so `mismatched-answers`
    does not arise there. `snapshot-moved` from `read()` itself is retried like the rest. The
    runner reports a fault with `the store broke <rule>: `.
90. **Why `before: null` and not a digest.** A released view could keep a digest of its old bytes
    and report a change only when the digest differs. It keeps nothing instead, and reports the
    view whatever its bytes are: a host learns less from `before: null` than from a digest, and the
    cost is at most one extra notification per purge.
91. **A host is told about evictions.** The final review of step 9 found a stale view for a host
    that followed the contract. With `maxViews` 1: hold a (the host copies a's bytes); refresh;
    hold b, which evicts a silently; append at a; hold a again, which answers the new bytes,
    `from: read`; the refresh then answers `changed: []`. The documents told a host to copy from
    `changed`, not from `hold` answers, so its subscribers kept a's old bytes for good. The host
    could not tell this hold from a hold of a held view that the pass read again. Two parts fix
    it. `ViewRead.from` has a third value, `new`: the view was not held when the call began (its
    first hold, or a hold after a `drop` or an eviction), and the answer is its baseline. `read`
    now means held before and read again by this pass. And `Refresh.evicted` names the views
    that evictions forgot (reading 92). The host rule (§4.6) follows: copy a `new` answer, then
    only `changed[].after`, and stop at `evicted`. The generator of `views.json` and the
    TypeScript fuzz each keep a host by that rule alone, and prove at every refresh that it holds
    exactly the held views, each equal to a fresh read (`views.json`,
    `an-evicted-view-held-again-answers-new`). A view that is not held when the hold begins
    answers `new` whatever its program's selection, so the runner pins `new` for every program;
    for a program with a selection it pins only that a held view answers `held` or `read`.
92. **What `evicted` names.** Exactly the keys that a host following the rule believes held and
    that are not held at this refresh because of an eviction: every view an eviction forgot since
    the previous refresh, but one that a `hold` or a `drop` named after its last eviction. A view
    evicted and then held again is held; a view evicted and then dropped was let go by the host.
    The list is ascending by program name, then root, in UTF-8 bytes. The holder keeps only the
    keys, and empties them at each refresh that succeeds; a failed call changes none of them
    (`views.json`, `an-evicted-view-not-held-again` and `an-evicted-view-held-again-answers-new`).
93. **A failed pass does not erase.** The documents said that the first pass that reads the record
    removing a delta releases the baseline. A pass that reads the record and then fails (a store
    refusal or fault in a read) applies nothing, so it keeps the bytes and the baselines; only the
    next pass that succeeds releases them, and its refresh reports `before: null`. A host does not
    report erasure of its held views when the pass throws: it runs the pass again or drops the
    views. `drop` is not a pass and makes no store call: it forgets. A rail reads a purge in a
    pass that then fails, finds the payload still in the holder, and then finds it gone after the
    next refresh, which reports `before: null`.
94. **The pass of a `hold` does not read the view it evicts, and the vectors pin it.** A holder
    that read the evicted view passed every case: a `hold` of a new view always makes a read, so
    the call walk allowed more `scope` calls. The runner now logs each `scope` call with the
    entities of its request's anchors, and a `hold` that evicts a view fails when one of its
    `scope` calls names the evicted view's root. The generator proves that no view held after
    such a `hold`, the new one included, has that root in its scope, so a holder that keeps the
    rule never names it. The case `an-evicted-view-not-held-again` touches the view before the
    `hold` that evicts it.
95. **The count of reads is a diagnostic.** "A call that fails changes nothing" speaks of the held
    state. A witness's count of reads (`evalCountOf`) counts a read when the read starts, before
    any store call of the read. So it counts every read the holder started: a read that then
    fails, and every read of a pass that failed or started again. A refresh whose one read
    refuses adds 1. A refresh whose read meets `snapshot-moved` twice and then answers adds 3.
    The TypeScript witness first counted a read only when it returned; both witnesses now pass
    one table of these two cases.
96. **When a baseline-index entry leaves.** A view's entries in the baseline index (member id →
    view) exist only while its baseline was read from another capture than its current one. They
    are removed when a refresh makes the current bytes the baseline, when a pass releases the
    baseline, and when the view is forgotten by `drop` or eviction. A rail checks that every index
    returns to its size.
97. **A revision out of range is a store fault.** The review of steps 9 and 10 found a `hold` that
    failed and still changed the holder. A wrapper store's snapshot reported a revision above
    2^53 − 1, and its `changes` answered `ok` with no records. The pass applied, and only then did
    building the answer's capture refuse: the processed position and the view's use had moved.
    Two parts fix it. Every reader that takes a snapshot (`checkFresh`, a pull, a pass of held
    views) checks its revision first: a revision outside 0 to 2^53 − 1 is the store fault
    `revision-out-of-range`, with the revision as its value. And `hold` builds the answer's
    capture before it applies the pass, so everything that can refuse runs first. A rail in each
    witness holds two views, fails a `hold`, a `refresh`, `checkFresh` and a pull over that
    wrapper, and then shows the use order unchanged and the next sound pass right.
98. **The order of the refusals.** `hold` checks the program's name, then that `now` is finite.
    `register` refuses a name given twice, then an unanchored term: a duplicate is found without
    reading the term. `refresh` checks `now`. The Rust `hold` checked `now` first and the
    TypeScript `register` read the term first; both now follow this order. Each witness passes one
    table of the same inputs.
99. **An error of a read that is not a store refusal.** A read in a pass can fail with the
    evaluator's error (for example, a hole no binding fills). The call fails with that error,
    unchanged, and applies nothing. TypeScript rethrows the error it caught. Rust returns
    `FeedError::Read` with the read error's message unchanged: `FeedError` belongs to the storage
    boundary, which may not name the reactor's `StoreReadError`. Rust first wrapped the error as a
    refusal `invalid-request`, which a host could not tell from a refusal of its own call.
100. **The views runners agree.** `maxViews` in a document is a JSON integer of 1 or more (`2.0` is
     2), and each schema's `alg` an integer from 0 to 2^32 − 1. Another value is a document
     defect with fixed words, found before the case's setup and before any holder is made (the
     Rust runner truncated an `alg` of 2^32 + 1 to 1). A `register` that the holder refuses is
     compared with `expect.reason` by its reason: the SPEC-17 §5 reason, or the code of any other
     refusal (`a-program-registered-twice-is-refused` expects `invalid-request`). A refused
     `setEpoch` or `drop` fails with `<op> refused with <code>`, and a failing setup step with
     `the setup: `. A freshness `check` step reports the document's defects first, then the
     store's gap (no feed), then the checks that read the feed model (README §9.3).
101. **A fourth cost rail.** Rail 1 runs the release of baselines only on every second round, so a
     release that scans every held view, in place of the baseline-index lookup, stayed under the
     bound there (19.5 to 23.9). Rail 4 runs a purge before every refresh (TypeScript) or every
     second refresh with no read (Rust), so the release dominates; that scan measured 42 to 49
     and 89. Each witness picks the round its timer can see (README §11.6). The Rust witness keeps
     both scans as wrong holders whose rails CI runs in release mode.
102. **`StoreReactor` retries a moved `read()`.** §4.12 reading 11 retried `snapshot-moved` from a
     call on the snapshot. A `read()` that itself answers `snapshot-moved` passed up at once,
     though `checkFresh`, a pull and a pass retried it. `StoreReactor.read` and `fetch` now start
     again on it too, within the same four snapshots.
103. **`StoreReactor` checks the revision of each snapshot.** Reading 97 listed the readers that
     check a snapshot's revision first, and `StoreReactor` was not one of them. Its `read` and
     `fetch` published a position at revision 2^53. Both now check the revision of each snapshot
     they take, before anything reads it. A revision outside 0 to 2^53 − 1 is the store fault
     `revision-out-of-range`. TypeScript throws `StoreFaultError`. Rust returns
     `StoreReadError::Fault` from `read` and `FeedError::Fault` from `fetch`. The count of
     attempts of a read (TypeScript `attempts`, Rust `snapshots`) includes a `read()` that the
     peer refused.
104. **Strings are well-formed** (slice 4, step 4a). A string with a lone surrogate (a UTF-16 code
     unit that is not half of a pair) has no UTF-8 form. SQLite stores it as U+FFFD when it is
     bound directly, and keeps the raw code unit when it comes through `json_each`. So one key
     could find the rows of another key. Every store refuses such a string:
     - An append refuses `invalid-admission` for a batch with one in `nextHead` or in an arrival
       record's `sender`. The canonical encoding already refuses one in the claims, so such an
       entry is refused `invalid-admission` as malformed.
     - A read refuses `invalid-request` for a key with one: the ids of `get`, `arrivals`,
       `negators` and `purge`, the entities of `targets`, the entity of an anchor, and the
       `excludeIds` and `exclude` of a scope. It is a check of the request's shape, so it comes
       before the snapshot's own checks.
     - `createPeer` refuses `invalid-request` for a peer id with one, and for a minted history
       with one. `peer` and an export of such a peer answer `peer-absent`: no peer has that id.
     - This joins the closed list of §4.11 reading 21. A Rust string is well-formed by type, so
       the Rust witness meets the rule by construction. The TypeScript rail runs the memory store
       and the SQLite store.
105. **`store-unavailable`** (slice 4, step 4a). A durable store can fail to serve a call for a
     reason outside the contract: another connection holds a lock past the wait, or the engine
     cannot read the file. The store then refuses `store-unavailable`. The code joins the list of
     §4.11 reading 2. The memory store never gives it. This is a change to the contract of both
     witnesses: TypeScript adds the code with its SQLite store, and Rust adds it in step 4e.
     - A read refused this way answered nothing. It never answers an empty list in its place.
     - An append refused this way added no row and moved no revision. It can still have left
       bytes: the engine writes the pages of a large write to the log before the commit, and a
       write that fails or dies leaves them there. They stay in the log until the next proof
       empties it (reading 119). An append that fails at or after its commit answers `uncertain`
       (§4.5).
     - A purge of the SQLite store runs a first transaction, which deletes, and a last
       transaction, which decides the report (reading 115). A refused purge may have committed
       its delete. The retry reports the present state. For a peer of posture `unproven` the
       retry can answer `not-held` where the first call would have said `removed`: that peer
       keeps no record (reading 110). No retry answer is false. A peer of posture `proven` keeps
       `removed` across a refusal: its records and purge debts are consumed only in the last
       transaction.
     - A transient engine error invites the caller to ask again: its usual cause passes, so a
       later repeat can succeed with no repair. A SQLite code names a class of causes, and a
       listed code can still have a lasting cause, such as broken file locks or a call past the
       memory cap. A caller that asks again bounds its tries. The transient classes, with the
       SQLite codes that the reference store lists today:
       - a busy engine (`SQLITE_BUSY` and each of its extended codes);
       - a locked engine (`SQLITE_LOCKED` and each of its extended codes);
       - more than 100 lost tries at the index of the log (`SQLITE_PROTOCOL`);
       - an interrupted call (`SQLITE_INTERRUPT`);
       - a failed allocation (`SQLITE_NOMEM`, `SQLITE_IOERR_NOMEM`).
     - Any other engine error does not invite a retry: its usual cause stays until fixed.
       Examples are a broken constraint, a damaged file, and a disk error. Its message names what
       failed and does not say "ask again". `SQLITE_IOERR_LOCK` is such an error: a lock conflict
       gives `SQLITE_BUSY`, while `SQLITE_IOERR_LOCK` means the lock call itself failed.
     - The list was checked against SQLite 3.53.2, bundled with better-sqlite3 12.11.1 (issue
       #162). That SQLite turns a lock conflict into `SQLITE_BUSY`. It gives `SQLITE_IOERR_LOCK`
       when the lock call fails for another reason, such as a bad file handle or a write lock on
       a read-only file. Every cause of `SQLITE_IOERR_NOMEM` is a failed allocation. The engine
       reports it as `SQLITE_NOMEM` when a statement ends, so the store does not meet
       `SQLITE_IOERR_NOMEM` today. better-sqlite3 never interrupts a call, so the store does not
       meet `SQLITE_INTERRUPT` today.
     - A listing of the export (`openAdmin`) reads in pages, and a refusal part-way stops it:
       its `next` answers done after the refusal. So the refusal's text says that the listing
       stopped, and it does not say "ask again". The caller starts a new listing.
106. **-0 is +0** (slice 4, step 4a). The canonical encoding writes -0 as +0 (SPEC-1), so a delta
     with -0 and one with +0 have one id. A store answers the value its id hashes: every number of
     the claims that is -0 answers +0, and so does an arrival record's `at`. Admission makes the
     change, in every store, so the memory store and the SQLite store answer alike. The memory
     store answered -0 before; the SQLite store, which keeps the canonical bytes, answered +0.
107. **The later proof** (slice 4, step 4b; decision S4-13). A store that records the removal of
     an id answers a later purge of that id `removed`, with the surface states of that call. The
     id need not be held or owed by the peer. The record is the peer's own, so the answer tells
     the peer nothing about another peer. A peer that never removed the id gets `not-held`, as
     before. The SQLite store writes the record, a `surface_debt` row `(peer, delta)`, for a peer
     of posture `proven`, in the transaction of the delete. In the last transaction of a later
     purge (reading 115):
     - the delta row is in the file: the answer is `held-by-other-peer`, and the record stays. An
       append ends every record of its id (reading 118), so this case needs a record that no
       append ended; the store checks it all the same;
     - the delta row is not in the file and the file is clean (reading 117): the answer is
       `removed`, every file surface is `absent`, and the record ends;
     - the delta row is not in the file and the file is not clean: the answer is `removed`, every
       file surface is `owed`, and the record stays.
108. **`retains`** (slice 4, step 4b; decision S4-5). Every purge report carries `retains`, the
     surfaces that may still hold the id of a target whose outcome is `removed` or
     `held-by-other-peer`. A target that is `not-held` never adds to it: a purge does not tell a
     peer about holdings it did not have. In a fixed order:
     - `change-feed` whenever the store's retention is not `none`. Both TypeScript stores always
       list it;
     - `purge-debt` while a purge debt of any peer names such a target;
     - `surface-debt` while a record of a removal (reading 107) of any peer names such a target.
     The memory store lists the first two. The SQLite store lists all three. Rust adds the field
     in step 4e.
109. **The residue of a removal belongs to the file** (slice 4, step 4b; decision S4-12). A
     rebalanced page can keep copies of a deleted row in its free space. The SQLite store keeps
     the residue with two counters (reading 117), not per id:
     - a purge deletes its rows in a first transaction; the triggers count each deleted
       `holding`, `delta`, `target` and `reference` row in that transaction. A release of a holding that another peer keeps
       deletes the peer's `holding` row (its arrival record, its signature) and its pointer rows,
       and is counted the same way;
     - a peer of posture `proven` then rebuilds when the file is not clean: it reads `dirty` as
       `d` in its own transaction and runs `VACUUM`. It always runs `wal_checkpoint(TRUNCATE)`,
       also on a clean file. When every step succeeded and the log is empty at the last
       transaction's lock (reading 119), the last transaction sets `clean = max(clean, d)`. It
       rebuilds also when it removed nothing, and also for a later ask;
     - every file surface is `absent` when, in the last transaction, the log was empty at the
       lock and the file is clean; it is `owed` otherwise. The claim is not `proven` then;
     - when a purge debt answers `removed` while the file is not clean, a peer of posture `proven`
       gets a record (reading 107), so that its next ask can be answered `proven`.
     A crash at any point leaves `clean` at most `dirty`. A reopened store reports `owed` until a
     rebuild succeeds.
110. **A peer that asks for no proof** (slice 4, step 4b; decision S4-16). A purge by a peer of
     posture `unproven` runs no rebuild and keeps no record per id: the counter is its record.
     What such a purge reports:
     - every file surface `owed` while the file is not clean, which is always so after it deletes
       a row;
     - every file surface `absent` only when the file is clean and the log was empty when its
       last transaction took the lock (reading 119). It never empties the log itself, and the last
       transaction of most purges leaves frames there, so this answer is rare;
     - the claim `unproven` when a target is `removed`, and `nothing-removed` when none is. It is
       never `proven`.
     A later ask of an id it removed answers `not-held`. §4.7.2 permits it: `not-held` claims
     nothing about bytes, and the peer asked for no proof.
111. **A busy log** (slice 4, step 4b). `wal_checkpoint(TRUNCATE)` answers a row and does not
     throw. The store reads it: anything but `busy = 0` and `log = 0` is a failed truncate. A
     busy answer with `log = -1` is first tried again, for one `busyTimeoutMs` at most (reading
     143). After a failed truncate
     the old pages are still in the database file, not only in the log, so every file surface is
     `owed`, `rows` and `index-entries` included. A reader in another process causes this; the
     store's own snapshots hold no transaction (decision S4-2). A `VACUUM` or a checkpoint that
     throws (busy, locked, a full disk, an error of the disk) is `owed` too, and the purge still
     answers its report: its delete has committed.
112. **The SQLite store's class and surfaces** (slice 4, step 4b). The class is `proven` on Linux
     and `unprovable` on every other platform, read once from the platform and never from the
     profile or from a row (§5.2 names the Windows and macOS gaps). The declared surfaces are, in
     order: `rows`, `index-entries`, `page-free-space`, `freed-pages`, `write-ahead-log` and
     `temp-files`. `temp-files` is `unprovable` on a store of class `unprovable`, so such a store
     never claims `proven`. `createPeer` and `peer` refuse `posture-refused` for a peer of posture
     `proven` on a store whose class is not `proven`, also for a peer that a store of class
     `proven` created in the same file. The format is `rhizomatic-store-sqlite/2` (`/3` from step
     4c, reading 124). Open refuses a
     file of format `/1`, which step 4a wrote, with `open-failed`, and names both formats. No
     migration ships.
113. **What a settled row proves.** Withdrawn: replaced by reading 118. Records have no state.
114. **Any deleted row of a peer leaves residue** (slice 4, step 4b, after review). A purge that
     deletes a row of the purging peer leaves residue, a release of a holding that another peer
     keeps included. The triggers count its `holding` row and its pointer rows in the same
     transaction (reading 117). The
     surface states then follow reading 109: `absent` only when the file is clean. The claim stays
     `nothing-removed` when no target is `removed`. The other peer's copy keeps its own arrival
     record and signature.
115. **A report speaks for the state at its last commit** (slice 4, step 4b, second and third
     review). A purge of the SQLite store ends with one more write transaction, after the rebuild
     or in its place. Everything the report states comes from that transaction, from state read
     in it, for every target, whatever the order of the ids in the call:
     - it sets `clean` when the call's own rebuild and truncate succeeded (reading 117), then
       reads whether the file is clean;
     - it looks again at the delta row of every target the call released, and of every id it
       answers from a record or a purge debt, whatever the peer's posture and whether a rebuild
       ran. Another process can append or purge the id between the first transaction and this
       one;
     - a present row gives `held-by-other-peer`. The peer then has the purge debt it would have
       had if its first transaction had seen the other holder, so its next ask is consistent. An
       absent row gives `removed`;
     - it consumes the records and purge debts it answers from, and computes `retains`;
     - its `revision` is the peer's revision read in it. Another process can append between the
       first transaction and this one; the report then carries that later revision, the one its
       outcomes speak for (after the fourth review).
     The report is true at the instant this transaction commits, which is the last instant the
     store can speak for. An append after it can add the same bytes again; no store can prevent
     that. When this transaction cannot commit, the purge refuses `store-unavailable`: its delete
     has committed and the file is not clean, and a second purge answers the present state
     (reading 105). The memory store takes its second look in the same synchronous call, with no
     writer between, so it has no such window.
116. **A permitted difference: what a former holder hears.** Withdrawn: replaced by reading 118.
     The two stores now give the same answer.
117. **The file is clean iff `clean = dirty`** (slice 4, step 4b, after the third and fourth
     reviews). The SQLite store keeps one row, `residue (dirty, clean)`, with `clean <= dirty`
     checked by the engine. An `AFTER DELETE` and an `AFTER UPDATE` trigger on each table whose
     rows hold erasable material (`holding`, `delta`, `target`, `reference`) raise `dirty` by
     one per row, in the transaction of the write. A cascade fires them too. No code path can
     delete or rewrite such a row and not count it, and a rolled-back write rolls its count
     back. A `REPLACE` deletes rows without firing a delete trigger while `recursive_triggers`
     is off, so no statement of the store uses one. `VACUUM` writes no row and fires no trigger.
     A rebuild reads `dirty` as `d` before `VACUUM`, and its call's last transaction sets
     `clean = max(clean, d)` only when `VACUUM` and the truncate both succeeded and the log was
     empty at its lock. A delete that commits after that read raises `dirty` past `d`, in
     whichever step of the rebuild it falls, so the file stays not clean. Since step 4d an
     `AFTER DELETE` trigger on `peer` raises `dirty` too: only a peer delete removes a `peer`
     row (reading 144). A file surface is
     `absent` only when two conditions hold in the purge's last transaction: the file is clean,
     and the log was empty when that transaction took the write lock (reading 119). There is no
     other ground for `absent`. Its costs:
     - under steady deletes by other processes, a peer of posture `proven` can find the file not
       clean at every last commit, and report `owed` each time. This is a loss of liveness, never
       a false report. Each such ask pays a rebuild, which is O(store);
     - every purge takes the write lock twice, and a purge that finds frames in the log takes it
       up to four times (reading 119).
118. **A record ends at an append of its id** (slice 4, step 4b, after the third review). An
     append of an id deletes every peer's record of a removal of that id (reading 107), in the
     append's transaction. The bytes are live again, so no proof of absence exists for that
     removal. A former holder that asks after the append answers `not-held`: it owes nothing and
     learns nothing about the new holder. The memory store answers the same. A peer can reach
     `removed` and `proven` for that id again only by holding it and removing it again, or by a
     purge debt (§4.7.2).
119. **A write that does not commit** (slice 4, step 4b, after the fourth review). The engine
     writes the pages of a write to the log before its commit: at the commit, and earlier when the
     write spills the page cache. A write that fails (an error of the disk, a full disk) or dies
     leaves those pages in `store.db-wal`, past the last commit. It deletes no row, so no counter
     sees it. The rule:
     - a peer of posture `proven` runs `wal_checkpoint(TRUNCATE)` before its last transaction,
       also on a clean file. When its `VACUUM` throws, it runs no truncate and has no proof. The
       file is then not clean, so the report is `owed`, unless another process rebuilt it since;
     - the last transaction starts with `BEGIN IMMEDIATE`. Under the write lock, before its first
       write, it reads the size of the log file from its path. The path is the engine's own path of
       the database file (`PRAGMA database_list`), not the path of the open call. A size of 0 is
       the second condition of reading 117. A missing file, or a file it cannot read, is not 0. A
       database file with a link count other than 1 is also not 0: a second hard link has a log
       of its own, under its own name. The store reads one log, beside that path. A log beside
       any other name of the file is outside what the store sees, and a report does not cover
       it (§4.7.2). Examples: a hard link that was removed, a rename of the file without its
       log, a bind mount of the file;
     - when the size is not 0, a peer of posture `proven` rolls back, runs the truncate again and
       takes the lock again. Its third try answers without the proof: no `clean` update, every
       file surface `owed`, and a record for each `removed` target, as for a busy truncate
       (reading 111). When a truncate fails, the next try answers at once without the proof: no
       `clean` update, and `absent` only when the log is empty under the lock and the file is
       clean (reading 117). A peer of posture `unproven` takes the lock once;
     - why it holds: only the holder of the write lock writes frames, and a writer that fails or
       dies never shrinks the log. A writer that starts again from the first frame writes over the
       old frames and leaves the file at its size. So an empty log at the lock holds no frame of
       any writer, committed or not. Measured with SQLite 3.53.2: the frames of a rolled-back write
       stay in the file; a later commit does not shrink it; `BEGIN IMMEDIATE`, a read in it and the
       commit of a transaction that writes nothing add no frame; `TRUNCATE` empties a log that
       holds frames past the last commit;
     - the last transaction then writes pages of `residue`, `debt` and `surface_debt` and their
       indexes, and can write the file header. These hold counters and ids, which a report may
       keep (decision O4). After a `VACUUM`, or in a clean file, no free space of such a page
       holds a byte that a removal left: a delete of an erasable row would have raised `dirty`;
     - the cost is liveness, never a false report: steady writes by other processes can keep
       frames in the log at every try, and the purge then answers `owed`.
120. **Many writing processes** (slice 4, step 4c; decision S4-7). The SQLite store's profile says
     `writers: "many-processes"`: processes that open one file can append to one peer at the same
     time. Every write runs in `BEGIN IMMEDIATE` and reads each value it builds on in that
     transaction; every read is one read transaction. What a `Store` object keeps in process
     memory, and why none of it can answer for a state another process changed:
     - the peer row (revision, head, count, floor, last arrival): read in the transaction of each
       call, never kept between calls. A snapshot keeps its history, revision and last sequence,
       and checks the peer row in the transaction of each call (decision S4-2, reading 130); its
       head and count belong to that revision;
     - the history on a peer handle: read from the file at each ask (reading 121);
     - the retention, the format and the erasure posture: written once, at the creation of the
       file or the peer, under the write lock, and never changed. A copy kept in memory equals
       the file;
     - the erasure class: read from the platform, not from the file;
     - the engine's path of the file: read once at open. When another process renames the file,
       the stat of reading 119 finds no log at the old path, and the purge answers `owed`;
     - the purge's own state between its transactions (the targets it released, the count `d`):
       its last transaction reads every fact again (readings 115 and 117);
     - prepared statements hold no rows between calls, and the store keeps no cache.
     A write that cannot take the write lock within `busyTimeoutMs` refuses `store-unavailable`
     (reading 105) before its first write: it never answers `committed` and leaves no row. Records
     reach a follower in revision order with no gap, because each revision is written under the
     write lock by the transaction that reads the one before it. The rail is two writing
     processes, in fixed turns and then in free contention, and a follower in a third.
121. **A handle reads its history** (slice 4, step 4c). Another process can give a peer a new
     history while this process holds a handle (reading 122). The SQLite store's
     `PeerStore.history` therefore reads the peer's row at each ask, in a read transaction, and
     refuses as a read does: `store-closed` after close, `store-unavailable` when the engine
     cannot serve it. Every handle of one peer reports the same value, the one in the file now.
     The memory store's value never changes after creation, so it keeps a plain value.
122. **File identity** (slice 4, step 4c; decision S4-8, amended). The SQLite store records the
     identity of its file in `meta` (key `identity`): the device, the file index and the birth
     time in nanoseconds, as three decimal strings, from a stat of the engine's path. At every
     open, under the write lock, a different value gives every peer a new history and records the
     new value; an equal value changes nothing. So:
     - a copy at a new path has a new file index: it opens under new histories, once. Of two
       processes that open it at the same time, the second waits for the first's write lock and
       finds the value the first recorded. The original keeps its histories;
     - a move of the file to another directory on the same device keeps all three values: no new
       history. The history stays true, because the file is the same;
     - a restore that removes the file and copies a backup to its path can get the file index of
       the removed file: ext4 gave it again in the measurement on step 4c. The birth time
       differs, so the store mints. This is why the identity has a third value, which the plan's
       first text did not have. On Windows, NTFS can give a new file the birth time of a
       file just removed under the same name; the file index then tells them apart, unless it is
       given again too. A host that restores a file passes `restored` (reading 123) whenever it
       can;
     - a bind mount can show another device for the same file. The store then mints at the open
       through each name in turn. A wrong mint costs a resync and nothing else;
     - a platform without birth times reports 0, and the identity is the first two values. A
       restore that reuses the file index is then caught only by `restored` (reading 123). A
       platform that reports the change time as the birth time makes every open mint: a loss of
       liveness, never a stale history;
     - a new file records its identity at its first open, and has no peer to mint for. A path the
       engine does not open as a file (`:memory:`) is refused by the connection rules (no log).
       A file whose identity cannot be read refuses `open-failed`.
     A mint walks the peers in pages of the primary key: O(peers), only at an open that mints.
     Every history the store issued stays in the `history` table, so a host `mintHistory` that
     repeats one is refused `invalid-request`, also after a reopen; at a minting open the
     refusal refuses the open, and nothing changes. After a mint, a snapshot of the old history
     refuses `snapshot-moved`, a pull answers `resync-required`, and `checkFresh` answers
     `resync-required` (§4.6, "History").
123. **`restored`** (slice 4, step 4c). `OpenOptions` gains `restored?: boolean`, and
     `openSqliteStore` takes the same option. A restore that writes over the same file keeps its
     identity, so its host passes `restored: true` at the first open after the restore, and every
     peer gets a new history. Each open with it mints again, so the host passes it once.
     `openStore` reads the option once with `requires`, refuses a value that is not a boolean
     `invalid-request`, and hands the factory `{requires, restored}`; before step 4c it handed the
     factory `requires` only, and the `sqlite` scheme read no option. The memory store ignores
     `restored`: a new memory store has nothing restored, and gives each peer a new history.
124. **Format `/3`** (slice 4, step 4c). The tables did not change, but a `/3` file always carries
     its identity (reading 122), and a `/2` file has none. Open refuses a `/1` or a `/2` file with
     `open-failed` and names both formats. No migration ships: the work is greenfield.
125. **Bounded retention with many processes** (slice 4, step 4c; decision S4-6). The default
     retention of the SQLite store is `{revisions: 1024}`; `unbounded` is opt-in, fixed at the
     creation of the file. The append that writes a record reads the floor in its transaction
     and drops the oldest record when the peer keeps more than its retention, so two processes
     trim one floor. A follower whose position is below the floor gets `resync-required`, never a
     page with a gap. The rail writes past 1024 revisions from two processes.
126. **A refused open checks `requires` first; options are own fields** (slice 4, step 4c
     follow-up). `openStore(url, {requires, restored: true})` used to call the factory first and
     check `requires` after. The SQLite factory had then already created a new file or given every
     peer a new history, and the open still refused `capability-absent`. Now a factory that can
     change its files at open checks `requires` before the first change, and `openStore` checks
     the opened profile again. The SQLite factory checks against its fixed profile with the
     default retention. Only the `changes` requirement reads the retention, and it fails only for
     the retention `none`. No SQLite file that this store writes keeps `none`, so for each such
     file the check before open and the check after open agree. A file whose `retention` row was
     edited to `none` by hand passes the first check and fails the second; its open can then
     already have given each peer a new history. Two other shapes were set aside. A profile
     declared at `registerStoreScheme` changes a public signature. A mint after the check does not
     stop the creation of a new file. A store, a read, a held view and `OrdinaryJournalPeer.open`
     read each option and request object of a caller as own fields only. A field that only a
     prototype holds, also one set on `Object.prototype`, reads as absent. So an options object
     made by a class with fields on its prototype gives none of them. The store reads a delta's
     `sig` and `validUntil` as own fields too: an absent `sig` is stored as absent. The core's
     canonical encoding does not change, and it still reads an inherited `validUntil`. So the
     store computes each id over its own copy of the claims, which has no prototype, and keeps
     that copy. A delta whose id hashes a `validUntil` that only a prototype held (a class
     getter, `Object.create`, a polluted `Object.prototype`) is refused `invalid-admission`, and
     the store keeps nothing of it. A delta made without one and appended under a polluted
     `Object.prototype` is stored as made, and its id recomputes. While `Object.prototype` holds a
     `validUntil`, a read refuses `invalid-request`: the fetch cache hashes the members with the
     core's encoding.
     The SQLite store refuses a file that is not a whole store before any statement that can
     write. The open reads the schema names, the `format` row and the `retention` row first, and
     only then sets the journal mode, which writes the file's header and makes the `-wal` and
     `-shm` files. It refuses a file of another format, a file with no `format` row, and a file
     with the store's `format` row that lacks a table, index, trigger or the `retention` row. So
     a refused open of such a file, or of a file that is not SQLite, changes no byte of the
     file's content and leaves no `-wal` or `-shm` file, with three exceptions. A SQLite file left
     in WAL mode with a `-wal` file: the close of the refused connection checkpoints that log into
     the file and removes it, so the file's bytes change to what a clean close would give. A
     file that another process holds open: the bytes of its `-shm` file change. A file in
     rollback-journal mode with a hot `-journal` file that a killed writer left: the first read of
     the refused open rolls that journal back and removes it, so the file returns to its state
     before the killed transaction. No committed data is lost. One case is not
     refused. A SQLite file with no schema object at all, such as an empty file or a file with
     only a header, cannot be told from a new file without a write. The open makes it a store.
     The switch to the WAL journal mode answers busy at once, without the engine's wait, while
     another connection holds the write lock of a new file. The open's first reads and its
     connection rules run as one try, and the open runs the try again while it answers busy,
     until `busyTimeoutMs` has passed since the open began. After that it refuses
     `store-unavailable` (reading 105), as a busy write does. Before, it refused `open-failed` at
     once. Before each statement of the open, its two write transactions included, the open sets
     the engine's wait to the time left, and it sets the host's `busyTimeoutMs` again before it
     checks the connection rules and at its end. So no statement waits past the end, and the
     whole open takes about `busyTimeoutMs` at most, also under a holder that takes the lock again
     before each statement. Before this, that holder made an open of a rollback-journal file take
     about five times `busyTimeoutMs`, and of a new file about three times. A busy read of the
     `format` row is part of the try, so it ends as `store-unavailable` too. Only a file with no
     `meta` table is "not a rhizomatic store"; an index, a view or a trigger named `meta` is not
     that table. Any other engine error of the reads refuses `open-failed` with its code, so a
     `meta` table of other columns refuses `open-failed` with `SQLITE_ERROR`. The open reads the
     schema and the `retention` row a second time in its write transaction, and the same rule
     holds there: an engine error that is not busy refuses `open-failed` with its code, and a
     busy error refuses `store-unavailable`. Before, an error that was not busy at that second
     `retention` read refused `store-unavailable`. Measured with one holder that keeps its lock,
     and with a holder that takes an exclusive lock again before each statement: 0, 50, 200 and
     1000 ms of wait gave
     the refusal after at most 1, 53, 202 and 1003 ms, on a new file and on a rollback-journal
     store. With `busyTimeoutMs` 0 the open makes one try.
127. **`withSnapshot`** (slice 4, after the first Loam trial). A host that needs several reads at
     one revision calls `withSnapshot(peer, body, retry?)`. It takes one snapshot, checks its
     revision (`revision-out-of-range`, reading 103), runs `body(snapshot, attempt)` on it, and
     releases it on every path. It answers `{value, attempts}`. On `snapshot-moved`, from
     `read()` itself or from `body`, it runs `body` again on a new snapshot. Nothing of one
     snapshot is used with another: `body` keeps nothing between attempts, and its side effects
     go after `withSnapshot` returns. The `attempt` that `body` gets counts snapshots the way
     `attempts` does, a refused `read()` included: after one refused `read()` the first run of
     `body` gets 2. `StoreReactor.read` and `fetch`, `checkFresh`, a pull of a
     feed cursor and a pass of held views are this function with the default bound; their
     behavior did not change. It is a reader over the contract: a store implements nothing for
     it. Step 4e gave Rust `with_snapshot(peer, body, &retry)` with the same rules; a body's
     error type tells its refusal code through the trait `StoreRefusal`, and `SnapshotRetry`
     names the bound in time `within_ms`. Since step 4d an append does not move a snapshot
     of the TypeScript stores (reading 130), so `body` starts again there only after a purge
     that released a holding, a new history, or a peer row at a lower revision.
128. **What starts again, and the bound.** Only `snapshot-moved` starts `body` again, also one
     that `body` met on the snapshot of another peer. `store-unavailable` does not: the engine
     has already waited `busyTimeoutMs`, and the code also names errors that repeat (reading
     105). Every other error passes up at once as the same object. The bound `snapshots` counts
     every snapshot, a refused `read()` included: 4 by default (`SNAPSHOT_RETRIES` + 1), at
     most 16. `withinMs` adds a bound in time: no snapshot after the first starts once
     `withinMs` ms have passed since the call began. The time is read from `clock`, the host's
     clock in ms (`() => performance.now()`, for example), because the package reads no ambient
     clock; `withinMs` without `clock` is refused. The first snapshot always starts, and a
     running `body` is not stopped. So a call takes at most `withinMs`, plus one `body`, plus
     the wait of one `read()` for the engine, which can be `busyTimeoutMs`. No bound in time is
     the default. Past either bound the last `snapshot-moved` passes up, as the same object. A
     `retry` that is not a plain object, a `retry` with an own field other than `snapshots`,
     `withinMs` and `clock`, a `snapshots` that is not an integer from 1 to 16, a `withinMs`
     that is not an integer of 0 or more, a `clock` that is not a function, and a `body` that
     is not a function are refused `invalid-request` before the first store call. The clock is
     read once at the start, and once after each move while the count allows another
     snapshot. A reading that is not a finite number, or that is below the reading at the start,
     is refused `invalid-request` when it is read; a clock that goes back would otherwise give a
     call more snapshots than `withinMs` allows. An error that the clock throws passes up
     unchanged. In both cases a snapshot that the attempt took is released first. `retry`'s fields
     are read as own fields (reading 126). Under steady purges in another process a body can
     fail every try, and so can a body on a store that refuses after an append (the Rust memory
     store until step 4e); the count bounds it, and the host chooses the count. Steady appends
     no longer make a body on a TypeScript store fail: the M2 measurement of step 4d had no
     failure in 3,200 runs (reading 130).
129. **`body` and transactions.** `body` may be synchronous or asynchronous, because a snapshot
     holds no engine transaction between its calls (decision S4-2). A store never holds an
     engine transaction across a return to its caller. If a store ever pins a snapshot, it pins
     a revision, never a transaction. So while `body` waits, a write through the same store
     commits, a checkpoint by another connection is not held back, and a purge by another
     process reports the same surfaces as with no reader. `body` reads only. A purge of the same
     peer inside it that releases a holding moves its own snapshot. An append inside it does not
     on a TypeScript store: `body` does not see its own append, and does not run again for it
     (reading 130). On a store that refuses after an append it runs again.

130. **What moves a snapshot** (slice 4, step 4d). Before, every revision advance moved a
     snapshot, and each later call refused `snapshot-moved`. Under a writer in another process
     that commits every few ms, a six-call read then failed 147 of 200 times (the M2 measurement
     of step 4c's follow-up). Now a snapshot of the memory store and of the SQLite store answers
     after appends as at its own revision. A call refuses `snapshot-moved` when, in the
     transaction of the call:
     - the peer row is absent, or a peer delete marked it (reading 144);
     - the peer's history differs from the snapshot's (a new file identity, `restored`);
     - the peer's revision is below the snapshot's (a file restored in place without
       `restored`, when the restored revision is lower);
     - the peer released a holding after the snapshot was read: `removed_at` is above the
       snapshot's revision.
     These no longer move a snapshot: an append that adds ids, a head-only append, a purge that
     released nothing, a purge of another peer, and the trim of change records. `removed_at` is
     the revision of the last purge of the peer that released at least one holding, 0 before
     one. The purge writes it in its first transaction, the one that deletes, with the change
     record. So from the commit of the delete every call on an older snapshot refuses, also
     when the purge later reports `owed`, and also when the purging process dies before its last
     transaction. No purged byte is served to an older snapshot. A pull, `checkFresh` and a pass
     of held views on one snapshot answer at that snapshot's position; a retention that trimmed
     the records after it answers `resync-required` as before, because `changes` is a peer call.
     A file restored in place with no `restored` flag, at a revision equal to or higher than
     the snapshot's, is not seen when its `removed_at` is at most the snapshot's revision. When
     its `removed_at` is above the snapshot's revision, every call refuses by the last rule
     above. Before this step only an equal revision was not seen: any
     other revision moved the snapshot (decision S4-8). The wider limit stays, because a store
     cannot tell a restored file at a higher revision from a legal later append by the peer
     row alone; a host that restores in place passes `restored` (reading 123). The shared
     contract is tightened with it: a snapshot older than a purge that released a holding must
     refuse, and the vector `a-snapshot-across-a-purge` expects `snapshot-moved` there, not an
     answer. At step 4d the Rust memory store refused after any advance, so the store conformed
     unchanged; the Rust runner's rule table gained the refusal text that this vector gives.
     In step 4e the Rust memory store takes the same rule: it answers after appends at the
     snapshot's revision, and it refuses when a purge released a holding after the snapshot.
     A memory reference store that refuses after appends alone fails the runner.
131. **The bound and `lastSequence`** (slice 4, step 4d). `Snapshot.lastSequence` is the highest
     arrival sequence the peer had admitted at the snapshot's revision, 0 before the first. It
     is fixed when the snapshot is read and never refuses, as `revision`, `history`, `head` and
     `count` are. An append gives each new holding a sequence past the peer's last one (reading
     32), so until a holding is released the holdings with a sequence of at most
     `lastSequence` are exactly the snapshot's. Each call keeps only those. The SQLite store
     reads `holding.seq` for it: `get` and `arrivals` filter the holding rows they find,
     `targets` and `negators` join each `target` or `reference` row to its holding by the
     primary key `(peer, delta)`, and `scope` filters each step of its walk. `scope` binds the
     lower of the bound and the request's `arrivalAtMost`, and reports `arrivalAtMost` applied
     exactly as before. A call on an old snapshot reads the present rows of the entity and
     filters them, so its cost is bounded by the present rows, not by the answer. A later call
     over a per-peer table that has no sequence (a digest, a value index, a derived index, a
     stored view) cannot filter so. Such a call is strict: it refuses `snapshot-moved` when the
     peer's last sequence is not the snapshot's. None exists yet; a static rail holds that every
     statement a snapshot runs carries the bound or is listed strict.
132. **Format `/4`** (slice 4, step 4d). The `peer` table gains `removed_at INTEGER NOT NULL`,
     checked `0 <= removed_at <= revision`. Open refuses a `/1`, `/2` or `/3` file with
     `open-failed` and names both formats. No migration ships: the work is greenfield.
133. **Who builds an admission** (slice 4, step 4d, gap G11). The journal peer builds `frame` and
     `nextHead` (SPEC-6 vNext §2); the store only commits them, with the head compare-and-set and
     the sequence check of reading 32. `admissionOf(snapshot, deltas, {at, sender, nextHead})` is
     for a host with no journal. It is pure: it reads the snapshot's `head`, `lastSequence` and
     `lastTransfer` and calls no store. The admission has `expectedHead` = the snapshot's head,
     `frame: null`, and one entry per distinct id, the first given kept, in ascending id order
     with sequences from `lastSequence + 1` (SPEC-6 vNext §3). Every arrival record carries `at`,
     `sender` and the transfer ordinal `lastTransfer + 1` (reading 135). Every option is
     required: `nextHead` has no default, because a head the helper made up could be taken for a
     journal head. An empty list builds a head-only append. The helper checks every entry as the
     store does, a repeat of an id too: its id recomputes from its claims, and a signature has
     the store's form. So a forged repeat is refused, not dropped. A well-formed repeat is
     skipped, as the store skips it, and the first entry's signature is kept. The helper does
     not know what the peer holds: an id the peer holds is skipped at append and its sequence
     is unused, so the committed sequences can have a gap. A host that wants none passes only
     ids that `snapshot.get` does not answer. It reads the options as own fields, once, and
     refuses `invalid-request` for a malformed snapshot (a head that is not null or a non-empty,
     well-formed string included), list, delta or option, and for a sequence or a transfer past
     2^53 − 1. The store still checks every entry at append. An admission built on an older
     snapshot never commits a reused sequence or transfer. After a commit that moved the head it
     answers `conflict`. After a commit that kept the head it is refused `invalid-admission`
     when a new entry's sequence or transfer does not pass the peer's last one; otherwise it
     commits, and its sequences and transfer are above every committed one. A host that used
     `count + 1` as the next sequence is refused after a purge, because a purge lowers `count`
     and not the last sequence. Step 4d's follow-up removed the `transfer` option (unreleased).
     Step 4e gave Rust the same function, `admission_of(snapshot, deltas, AdmissionOptions {at,
     sender, next_head})`, with the same rules and refusals; a check for a value of the wrong
     type has no Rust form.
134. **The application format string** (slice 4, step 4d, §4.7.3). `createPeer(id, {erasure,
     appFormat})` takes an optional string: a host's own marker for the format of what it keeps
     in the peer. It is a well-formed string of 1 to 256 UTF-8 bytes; any other value, null
     included, is refused `invalid-request` before `posture-refused` and `peer-exists`. Absent
     (a field only on a prototype included) means none, and `PeerStore.appFormat` reads null.
     It is fixed at creation: no call changes it, and a second `createPeer` of the id is refused
     `peer-exists` whatever it asks. Every handle in every process reads the same value in O(1).
     The SQLite store keeps it in `peer.app_format` and reads it from the file at each ask, as
     `history`. The column carries its own check, `NULL` or 1 to 256 bytes, so a writer that
     bypasses `createPeer` (another witness's code, an operator) cannot store another value.
     After `close`, `appFormat` and `history` refuse `store-closed` on both stores. Step 4e gave
     the Rust memory store the same rules (`CreatePeerOptions.app_format`,
     `PeerStore::app_format`), and the script `a-peer-carries-an-application-format-string`
     holds them for every store. The string lies
     outside erasure: no purge removes it, and no erasure report names it. It lives as long as
     the peer row, as the peer id and the head do. A host must not put personal data in it. A
     host cannot move a peer to a new format string in place. A host that retires one of its
     record formats refuses a peer whose string it no longer accepts and creates a new peer
     under a new id (the work is greenfield). A peer made without a string can never get one.
135. **The transfer ordinal** (slice 4, step 4d, after PR #96). SPEC-6 vNext §3: a transfer
     ordinal increases for the peer's lifetime, and a transfer that admits no new id consumes
     none. The store now keeps the peer's last one and checks it beside the sequence of reading
     32. `Snapshot.lastTransfer` is the highest transfer ordinal of a new holding the peer has
     committed at the snapshot's revision, 0 before the first. It is fixed when the snapshot is
     read and never refuses. At append, each **new** entry's `transfer` must be above the peer's
     last one; otherwise the append is refused `invalid-admission`, the code of the sequence
     rule, and nothing changes. A skipped entry (held, or repeated in the batch) is not
     compared and does not raise the last transfer, as for sequences. The commit sets the last
     transfer to the largest transfer among the new entries. A head-only append, and an append
     whose every entry is skipped, keep it. A purge never lowers it. The store does not check
     that the entries of one append share one transfer: that stays admission's rule, and a
     vector commits one append with two transfers. The SQLite store keeps it in
     `peer.max_transfer`, written in the append's transaction. This column, and the check on
     `peer.app_format` (reading 134), raise the format to `rhizomatic-store-sqlite/5`. Open
     refuses a `/1` to `/4` file with `open-failed` and names both formats. No migration ships.
     At step 4d the shared vectors held no case of this rule. Since step 4e the script
     `a-transfer-must-pass-the-peers-last` holds it, every `read` step carries
     `expect.lastTransfer`, and the Rust memory store keeps the same rule.
136. **The integrity fault** (slice 4, step 4d, gap G6). A read that meets a stored row that is
     wrong throws `StoreIntegrityError`, whose `fault` is one `IntegrityFault = {kind, peer?, id?,
     key?, detail}`. Before, it threw a plain `Error`. It is a third kind of failure: a refusal
     (`StoreError`) is the store keeping its contract, a store fault (`StoreFaultError`) is an
     answer that breaks a rule of the contract, and an integrity fault is damage in the store's
     own data, found by the store. A read never answers less in its place: the call that meets
     the row answers nothing, and other calls, and other rows, read as before. `fsck` (reading
     137) reports the same fault, with the same kind, peer, id and key. What a read checks, on
     each row it answers or walks through:
     - **Claims.** `claims-mismatch` for claims that do not hash to their id. `claims-unreadable`
       for bytes that hash to their id and are not claims, and for a holding whose stored claims
       are gone (on SQLite, a `holding` row whose `delta` row is gone). On SQLite, `get`,
       `arrivals`, `targets`, `negators`, `scope` and an export join `delta` with a left join,
       so such a holding fails the read and does not vanish from it. In `scope`, such a holding
       passes `timestampAtMost`, and `exclude` does not trim it, so the walk fails on it. The check costs one more
       index seek per answered id in `arrivals`, `targets` and `negators`, on `delta`'s key alone;
       `get` and `scope` read that row already. Measured on WSL, 400 calls at 32,000 deltas:
       `get` 54 ms before and 56 ms after, `arrivals` 7.3 and 9.3, `targets` 5.4 and 6.2,
       `negators` 4.6 and 4.7, `scope` 66.9 and 69.1.
     - **Arrival record** (SQLite, `arrivals` and `scope`). `column-mismatch` (key
       `holding.arrival`) for a text that is not a record of exactly the five fields `id`, `at`,
       `sequence`, `transfer` and `sender`; for an `id` that is not the holding's delta; for a
       `sequence` that is not the holding's `seq`; for a `transfer` that is not an integer of 1
       or more; for an `at` that is not a finite number; and for a `sender` that is not a
       non-empty, well-formed text. `sequence-mismatch` (key `transfer`) for a `transfer` above
       the peer's last. `at` and `sender` have no second copy in the store, so only their form is
       checked: another `at` or `sender` of the right form reads as stored.
     - **Signature** (SQLite, `get`, `scope` and an export). `column-mismatch` (key
       `holding.sig`) for a stored signature that is not 128 lowercase hex digits. Only the form
       is checked: the store does not verify a signature.
     - **Change record** (SQLite, `changes`). `column-mismatch` (key `change.added` or
       `change.removed`, no `id`) for a list that is not a JSON list of texts; the detail names
       the revision. The ids in it are not compared with the holdings.
     - **Rows dropped before they are read** (SQLite). In two cases a statement drops a row
       before the store reads it, and the read answers without a fault. First, the snapshot's
       bound, `arrivalAtMost` and `excludeIds` drop a holding by its `seq` or its id, also a
       holding whose `delta` row is gone. Second, `exclude` in `scope` drops a member whose
       `delta` row is there, so a member with changed claims, a bad signature or a bad arrival
       record is not read. `exclude` does not drop a member whose `delta` row is gone, and
       `timestampAtMost` keeps it, so the walk fails on it. The memory store reads the row of a
       held id before it applies the bound. So its `get` and `scope` throw for a lost row of a
       holding past the snapshot's bound, and its `scope` throws for a lost row that
       `excludeIds` or `arrivalAtMost` drops. No call can lose a memory row, so no host meets
       this difference.
     - **A lowered last transfer** (SQLite). When a peer row's `max_transfer` is below the
       transfer of a holding, `arrivals` and `scope` fail for each such holding
       (`sequence-mismatch`, key `transfer`). `purge([id])` is no remedy here: the fault is in
       the peer row, which no call writes back, and a purge removes a sound delta. The host
       restores the file. `fsck` names each holding above the peer's last transfer.
     A lost index row is not seen by a read (reading 138). The memory store keeps its rows in
     process memory, where no call can damage them; it throws `claims-unreadable` for a held id
     with no stored claims, in `get`, `arrivals`, `targets`, `negators` and `scope`. A host
     discards a damaged delta with `purge([id])`, or restores the file, and runs `fsck`. On the
     SQLite store that purge completes for a damaged id the caller names, as it did before this
     step: the SQLite purge reads no claims. On the memory store, a purge that names a held id
     with no stored claims throws `StoreIntegrityError` (`claims-unreadable`, with the peer and
     the id) before it removes anything, so the store is unchanged; before, it threw a plain
     `Error` and could leave the ids sorted before that id removed with no change record. The
     same check refuses a held id whose row counts fewer than 1 holder: `count-mismatch`, key
     `holders`, with the peer and the id, and nothing is removed. Its detail says "this peer
     holds it", because a purge does not count the other holders. Before, the count went below
     zero, and the report named `held-by-other-peer` and `purge-debt` while no other peer held
     the row. The SQLite store keeps no count of holders: its purge asks whether another holding
     exists, so this rule has no SQLite case. **The feed.** `changes` fails with `feed-gap`, with
     the peer and `fsck`'s detail, when the kept records are not the revisions of the page it
     answers, on both stores. Before, it answered `ok` without a lost record and with a
     `through` past it, so a follower passed that revision; a follower's pull now throws the
     fault and does not move. The check compares the revision of each answered record. It adds
     no read on an undamaged feed. The SQLite store counts the peer's records only to name a gap
     it found. A
     memory-store remedy that completes that purge is proposed in its own pull request, because
     it widens what a purge removes. No call replaces a row; a replace stays with Loam's repair layer in
     slice 5. In step 4e the Rust memory store takes the same faults, the same purge rule and
     `fsck` (reading 137), except `digest-mismatch`, which comes with its digest. It has no peer
     `count-mismatch` either: it keeps no peer counter, and a snapshot's count is the number of
     its holdings. **A fault is
     erasable material.** Its `id` is a delta id, and its `key` can be an entity id or a
     referenced id; an `index-stray` or
     `index-missing` detail can name a pointer role. All of these come from claims. A host that
     logs or keeps a fault keeps them outside the store, where a purge does not reach. It treats
     a stored fault report as erasable material of that delta.
137. **`fsck`** (slice 4, step 4d, §4.7.3). `Exporter.fsck()` answers `{checked: {peers,
     holdings, deltas}, faults}`. It is an admin call: O(store), and it only reads. It repairs,
     replaces and deletes nothing, and takes no write lock. The kinds: `claims-mismatch`,
     `claims-unreadable`, `index-missing` and `index-stray` (an entity, or a referenced id with
     its role, that the claims name and the store does not keep, or the reverse; `key` names it),
     `column-mismatch` (`key` names the column), `count-mismatch` (a peer's count; on the memory
     store also a row's count of holders, key `holders`), `sequence-mismatch` (a holding's
     sequence or transfer above the peer's last, key `seq` or `transfer`), `feed-gap`,
     `orphan-bytes` (no `peer`) and `engine` (SQLite's `integrity_check` and
     `foreign_key_check`). `digest-mismatch` and `journal-broken` come with the digest and the
     journal. `peer-deleting` names a peer whose delete has not ended: it may still run, or it died (reading 144). Every check that a read makes (reading 136) is also a check of `fsck`, with the
     same fault. `fsck` reports every fault of a holding, not the first: a fault of the claims
     ends only the checks that read the claims (the authors, the timestamp and the index rows),
     and the signature, the arrival record and the sequence are checked still. The SQLite store
     works in steps, and each step is one short read transaction: the engine's checks; per
     peer, its count and change records against its row; per page of 256 of a peer's change
     records, the form of each record; per page of 256 of a peer's holdings, each holding's
     claims, signature, columns, arrival record, sequence, transfer and index rows against the
     peer's row; per page of 256 stored deltas, whether a peer holds it.
     A holding whose `delta` row is gone is reported `claims-unreadable` with its peer and id,
     beside the `engine` fault of `foreign_key_check`. Between steps it holds no transaction and
     yields to the host's event loop. So a write by this store or by another process commits
     between steps, and a purge between steps reports the same surfaces as with no `fsck`
     (reading 129). Each step reads every fact it compares in its own transaction. **Guarantee
     under concurrent writes:** every fault that `fsck` reports was true of the file at the
     moment of the read transaction of the step that found it; a fault in a row or a peer that
     exists unchanged for the whole scan is reported, because a keyset page visits every row
     whose key exists for the whole scan. A fault that a write makes or removes during the scan
     may be missed; no fault is invented by a write. The engine's checks run in one read
     transaction of O(file) bytes; during it a purge in another process reports its file
     surfaces `owed`, as it does beside any reader. **The engine step blocks the host's event
     loop** for the whole of `integrity_check` and `foreign_key_check`: one synchronous call that
     reads every page. Measured on WSL at 32,000 deltas (a file of 34 MB): 110 to 130 ms, of a
     whole `fsck` of 620 to 690 ms. It grows with the file, so a file of some GB blocks for
     seconds. A host that must stay responsive runs `fsck` in another process or worker.
     **Damaged pages.** When a step meets a page that the engine reports damaged
     (`SQLITE_CORRUPT` or `SQLITE_NOTADB`), the scan stops there and `fsck` answers the report
     so far with one `engine` fault (no `peer`, `id` or `key`) whose detail names the engine's
     code; `checked` counts what was read. Any other engine error still rejects
     `store-unavailable`, a busy or locked file included. A contract read of such a page refuses
     `store-unavailable`, with the message that it is not a lock conflict. A file whose header or
     schema pages are damaged cannot be opened: a new open refuses `open-failed` with the
     engine's code, so no `fsck` can run on it; the host restores the file. On the memory store
     `fsck` gives the same report over its own structures, in one synchronous pass. Measured on
     WSL with the test's deltas (one or two pointers each): 50 ms at 2,000 deltas and 730 ms at
     32,000.
138. **Lost index entries** (slice 4, step 4d). §4.7.3 said that nothing is served silently. That
     holds for bytes: a read that meets bad claims fails (reading 136). It does not hold for an
     index row. A lost `target` or `reference` row hides its delta from `targets`, `negators` and
     `scope`, and the read answers without it and without a failure. Only `fsck` finds it
     (`index-missing`). The store never removes an index row itself: a `target` or `reference`
     row leaves only by the cascade from its holding, and no statement deletes or updates one or
     replaces one on insert (a static rail reads the list). So a lost index row is damage from
     outside the store. A read MAY later verify an entity's rows against a digest (§4.7.6); none
     does yet.

139. **The holdings digest and the version address** (slice 4, step 4d, §4.7.6; decisions g and
     O9 of slice 3). `Snapshot.root` names the exact set of ids the peer holds at the snapshot's
     revision: two peers, two stores and two witnesses that hold one set give one root, in any
     order of arrival, also after a purge and an append of the same id. It is the version
     address of the set: equal roots mean equal sets, and a host compares two in O(1).
     `Snapshot.digest(prefix)` answers `{count, hash}` for the node of one prefix, so two holders
     find where their sets differ in O(log n) calls per difference. The tree:
     - The node of a prefix, a string of lowercase hex digits, covers the held ids that start
       with it. A node of at most 16 ids is a leaf. Any other node has 16 children, one per
       next digit. The root is the node of the empty prefix. The node of every prefix is
       defined, also one below a leaf (the leaf over its ids that start with the prefix) and one
       that no id starts with.
     - A leaf's hash is the content address of the canonical CBOR of
       `["rhizomatic.digest.leaf", [id, …]]`, the ids ascending. A node's hash is the content
       address of the canonical CBOR of `["rhizomatic.digest.node", [[count, hash], …]]`, 16
       pairs in digit order, a child with no id as `[0, empty]`. The empty node is the leaf of no
       id. The tags take the vocabulary prefix. A hash has the spelling of an id.
     - A delta id is the content address of a CBOR map, and a leaf and a node hash an array whose
       first item is its own tag, so no two of them hash the same bytes.
     - Every id is `1e20` and 64 hex digits, so the four levels above `1e20` each have one child.
       They cost four node writes per change and are kept: the tree does not depend on the id's
       hash function.
     The digest holds ids only: no claims, no payload and no arrival data. It names a set of
     ids, not a set of appearances: two holders of one id with different signatures, or with
     different arrival records, have one root. `root` is fixed when the snapshot is read and
     never refuses, as `revision` is. After later commits it stays the root at the snapshot's
     revision. A prefix that is not lowercase hex is refused `invalid-request`. The memory store
     and the SQLite store keep the same tree and give the same answers; `vectors/store/digest.json`
     pins both the hashes and the answers, and its store cases require `digest`. Both profiles say
     `digest: true`; a store whose profile says `digest: false` gives `root` null and refuses
     `digest` with `capability-absent`. An append and a purge change the digest in their own
     transaction, along the path of each id they change: O(depth × 16) rows per id, never the
     held set. Measured on WSL, 100 single-id appends at 2,000 and 32,000 deltas: 119 and 126 ms
     before, 208 and 215 ms after; 100 purges: 165 and 176 ms before, 214 and 230 ms after.
     Loam's use of the root as a pool's version address is a slice 5 decision (§10.1). Step 4e
     gives the Rust memory store the same tree, `Snapshot::root`, `Snapshot::digest` and the
     `fsck` check, and runs `digest.json` on it.
140. **The strict call** (slice 4, step 4d; reading 131). The digest keeps no arrival sequence, so
     `digest` cannot answer as at an older revision. It is strict: in the transaction of the
     call it refuses `snapshot-moved` when the peer's last sequence is not the snapshot's
     `lastSequence`, and in every case where reading 130 moves a snapshot. So it answers after a
     head-only append, an append that adds no new id, a purge that releases nothing, another
     peer's commits and the trim of records, and refuses after an append that adds an id and a
     purge that releases one. Every other call of the snapshot still answers as at its revision.
     The SQLite store's two statements of the call, `digestRows` and `digestHeld`, are in the
     static rail's `STRICT` list. On SQLite a prefix with no row covers at most 16 held ids; a
     prefix with no row that covers more is damage, and the call throws `StoreIntegrityError`
     (`digest-mismatch`, key `digest:<prefix>`).
141. **`fsck` checks the digest** (slice 4, step 4d; reading 137). `digest-mismatch` names a node
     (`key` `digest:<prefix>`) or the root (SQLite `peer.root`, memory `root`). The SQLite store
     checks the peer's root row against `peer.root` and against the count of its holdings in the
     peer's step, and then reads its digest rows in pages of 256, ascending by prefix. Each row is
     checked in the read transaction of its page: a leaf against the held ids under its prefix,
     any other node against its 16 children, and every row but the root against a parent of more
     than 16 ids. Each check reads at most 17 holdings or 17 rows. With the root's count checked,
     these local checks cover every held id. The guarantee under concurrent writes is reading
     137's, in its words: every fault that `fsck` reports was true of the file at the moment of
     the read transaction of the step that found it; a fault in a row or a peer that exists
     unchanged for the whole scan is reported, because a keyset page visits every row whose key
     exists for the whole scan. A fault that a write makes or removes during the scan may be
     missed; no fault is invented by a write. It holds because the digest rows and the
     holdings change in one transaction, so every read transaction sees them agree. The memory
     store compares its rows with the tree its holdings give. A stored row that no parent
     accounts for (a stray row) is reported `digest-mismatch` on both stores. The memory store
     names the row. On SQLite the row, its parent or a row below it fails its check, because a
     leaf is checked against held ids and every other row against its parent and its children.
     A damaged digest has no remedy by a call: the host restores the file. A damaged digest does
     not stop a write: the update gives each leaf the count of the holdings it reads, so an
     append or a purge completes. On SQLite, each leaf the update writes drops every row of the
     peer below its prefix, whatever the stored counts say, so a damaged count or a lost row on
     the path keeps no row below a rewritten leaf (reading 142). The memory store drops the rows
     it reaches through child rows; no call can damage its digest, and it never reports
     `proven`. The update does not repair the digest:
     a rewritten node can be a leaf of more than 16 ids, or a node of more than 16 ids whose
     children it does not find. The damage stays for `fsck` to report. No purge waits on the
     digest.
142. **Format `/6`, and the digest under erasure** (slice 4, step 4d). The `peer` table gains
     `root TEXT NOT NULL`, and the `digest (peer, prefix, count, hash)` table keeps one row per
     stored node, keyed `(peer, prefix)`, without a rowid. Open refuses a `/1` to `/5` file with
     `open-failed`, names both formats and changes no byte. No migration ships. Every statement
     of the digest is an index search with its key bound; the committed plans hold them. An old
     hash can confirm that an id was held, so the digest is erasable material, and §4.7.2's
     surfaces cover it. It needs no trigger of its own: a hash that depends on an id changes
     only while a peer holds the id, or in the transaction that releases the peer's holding,
     and that transaction deletes a `holding` row, which raises `residue.dirty`. A rebuild that
     makes `clean = dirty` begins after that commit and rewrites every page. So a `proven` report
     stays true: after it no file holds a digest row or a hash that existed only because of a
     purged id. The update rewrites every node on the path of each released id, and on SQLite each
     leaf it writes drops every row of the peer below its prefix, also when damage changed a stored
     count or lost a row (reading 141). Rails scan every file of the store for the hashes of the
     id's path: on a sound digest (every hash the path ever had), after a damaged root count,
     after a lost internal row, after a damaged leaf count, after a merge of 17 ids into a leaf
     of 16, and with a second peer that holds the id. **The limit.** The claim covers the digest
     rows at the prefixes the store wrote. A row that damage moved to a prefix off the purged
     id's path is outside the claim: the purge finds rows by an index search on the path and
     below a rewritten leaf, and it does not scan the table. `fsck` reports such a row as a
     stray row (reading 141). The host restores the file. The drop removes only digest rows of
     the purging peer, below a prefix that the update rewrites; it removes no holding, delta or
     index row, and no row of another peer. Nothing can be removed now that could not be removed
     before.
143. **A busy checkpoint is tried again, bounded** (slice 4, step 4d, after the third review of
     PR #101). SQLite answers `wal_checkpoint(TRUNCATE)` with `busy = 1` and `log = -1` at once,
     without the busy handler, while another connection is in a checkpoint. The automatic passive
     checkpoint that follows an ordinary commit is such a checkpoint. Before, the truncate of a
     peer of posture `proven` then failed, and the purge answered without the proof (reading 111).
     Measured on the earlier code: a purge of 900 deltas beside one process that appends to another
     peer without pause answered `unproven` in 3 of 30 rounds; with the rule below it answered
     `proven` in 30 of 30. The rule:
     - the truncate runs the checkpoint again while it answers `busy = 1` and `log = -1`. It
       pauses 5 ms between tries. It makes no new try after one `busyTimeoutMs` has passed since
       its first try. Each try waits for locks as any statement does (reading 105);
     - any other answer ends the truncate at once. `busy = 0` and `log = 0` is a truncate. Every
       other answer, and a throw, is a failed truncate, as before (reading 111);
     - the rule of the proof does not change. The last transaction decides the report from the
       size of the log and from `clean = dirty` (readings 117 and 119). A try only repeats a
       checkpoint: it removes no row and raises no counter. So no report is false because of it;
     - what stays possible: a checkpoint of another connection that stays busy past the bound.
       The purge then answers without the proof: every file surface `owed`, and a record for each
       `removed` target. The next ask can prove (reading 107);
     - the cost: the pauses block the thread, at most 5 ms each and one `busyTimeoutMs` in all
       for one truncate, as the engine's busy handler does. The last try can then wait one more
       `busyTimeoutMs` under the busy handler, so one truncate takes about two at most. One purge
       runs three truncates at most (reading 119), so its truncates take about six
       `busyTimeoutMs` at most. Before, they took about three.
     Rails: another process is in a checkpoint that waits for a third process's write lock. A
     purge held just after its `VACUUM` is let go, meets the busy checkpoint, and answers `proven`
     once the checkpoint ends. The earlier code answered `unproven` there in 5 of 5 runs. With a
     `busyTimeoutMs` of 300 and a checkpoint that stays busy, the purge reaches its last
     transaction while the checkpoint still runs, and answers `unproven` with every file surface
     `owed`. Nothing can be removed now that could not be removed before.
144. **Peer delete** (slice 4, step 4d, gap G5 f). `Store.deletePeer(id)` deletes one peer and
     answers `DeleteReport = {claim, boundary, surfaces, retains, released, keptByOtherPeers}`.
     `claim`, `boundary`, `surfaces` and `retains` have the purge report's words (§4.7.2).
     `released` counts the holdings this call released. `keptByOtherPeers` counts those whose id
     another peer held when this call released it; their bytes stay. The report names no id. The
     request is checked as `createPeer` checks it: `store-closed`, then `invalid-request` for an id
     that is not a non-empty, well-formed string. A peer that does not exist is refused
     `peer-absent`. An engine error refuses `store-unavailable` (reading 105) until the
     transaction that removes the `peer` row commits. After that commit the call does not refuse:
     - a refusal before it leaves the mark and the rows the call has not reached. For every
       engine error, its message says that the call did not finish, that a peer it marked stays
       marked for delete until a delete ends it, and that a repeat deletes the peer that has the
       id at that time. For a transient error (reading 105) it says that the store cannot serve
       the call now, and it does not say "ask again". For any other error it first names the
       error and says that it is not a lock conflict. A repeat goes on from there while the
       mark is there, as after a delete that dies. Its counts cover only what the repeat
       released. If another delete of the peer ended and the id was created again, the repeat is
       a new call and deletes the new peer. A host that must not delete a new peer reads the peer
       before it repeats. A delete that names one peer of the id, not the id, would close this; it
       changes the call's shape and is not offered;
     - if the commit of the transaction that removes the `peer` row fails and the store cannot
       tell whether it committed, the call refuses with the same message. When that commit was
       durable, a repeat answers `peer-absent`;
     - after it, a repeat would answer `peer-absent`, and the host would have no report. So when
       the last transaction fails for any engine error (a lock, a full disk, an I/O error), the
       call answers its counts with every file surface `owed` and the claim `unproven`. On a
       store of class `unprovable`, `temp-files` is `unprovable` there, as in every report. That
       report is true without the lock: `owed` claims no absence. The host sees the cause at its
       next call.
     - **The input is the peer's own rows.** The delete reads the peer's holdings by the peer's
       own key, never the store's list of stored ids. Each holding leaves through the purge's own
       release: the `holding` row, its index rows by the cascade, and the `delta` row when no
       other peer holds the id. So the rows, the bytes and the counter behave as in a purge.
     - **The mark** (SQLite). The first write transaction sets `peer.state` to `deleting`. Every
       statement that reads a peer row for a call keeps `live` rows only. So from that commit,
       in every process, a handle's calls refuse `peer-absent`, every snapshot refuses
       `snapshot-moved` (reading 130: the peer row is absent), a page of an export listing of the
       peer refuses `peer-absent`, `Exporter.peers` leaves the peer out, and `createPeer` of the
       id refuses `peer-exists`. An append that took the write lock before the mark commits, and
       the delete releases what it added. A purge whose first transaction committed before the
       mark refuses `peer-absent` at its last transaction; its delete has committed (reading
       105). A static rail lists every statement that names the `peer` table and does not keep
       `live` rows, each with its reason.
     - **One peer, not one id.** A peer created later under a deleted peer's id is another peer.
       Its history is new: the store never issues a history twice. The SQLite store keeps the
       history that `createPeer` issued in the peer row as `origin`; a minting open (reading 122)
       changes `history` and never `origin`. Every call is bound to the peer it began on:
       - a delete reads the row's state and `origin` in its first transaction, and a resumed
         delete reads them from the mark. Each later transaction reads the row again under the
         write lock and works only while the row is there, marked, with that `origin`. The last
         transaction removes the row only on those terms, in the statement itself. So a delete
         that a second delete of the peer overtook, or that runs after a `createPeer` of the id,
         removes nothing of the new peer;
       - a purge's last transaction refuses `peer-absent` before it writes anything when the row
         is absent, marked, or of another `origin`. So no purge debt and no record of a removal is
         written on a later peer of the id. The first transaction's removals stay, and they were
         true. The delete removes the debts, records and change records the purge wrote when the
         delete ends. If the deleter died after the mark, they stay under the marked peer until
         the next `deletePeer` of the id, and no call reads them;
       - a handle keeps the `origin` of the row it was made from (the memory store: the peer's
         state), and every call of it with a well-formed request refuses `peer-absent` when the
         row has another one. This covers `history`, `appFormat`, `read`, `append`, `purge` and
         `changes`. A page of an
         export listing of one peer does the same with the `origin` its first read found.
     - **Pages.** Then, in pages of 256, each one write transaction, the delete releases the
       peer's holdings, and removes its change records, digest rows, purge debts and records of
       removals. Each page reads from the peer's first row of one table, by the peer's key alone,
       and removes every row it reads. So no key value, also of a damaged row (a change record of
       a negative revision, a debt of the empty id), keeps a row out of a page. No
       transaction is held between pages, and the store yields to the host's event loop between
       them. The digest is not updated page by page: no call reads the digest of a marked peer.
     - **The last removal.** One write transaction deletes the `peer` row when it is still
       marked and of the `origin` the first transaction read. The foreign keys refuse it while
       any row of the peer is left. The `history` table keeps the peer's history,
       so a peer created later under the id gets a new one, and an old snapshot refuses.
     - **The proof.** A trigger on the delete of a `peer` row raises `residue.dirty` (reading
       117), because that row holds the peer's id and head, and its change records hold its
       heads. The holdings' deletes are counted already. So the file is not clean after the last
       removal, also for a peer that held nothing. A peer of posture `proven` then runs the
       purge's rebuild (`VACUUM`, then `wal_checkpoint(TRUNCATE)`), and one more write
       transaction decides the report by the rule of a purge's last transaction (readings 117
       and 119): every file surface is `absent` only when the log was empty when it took the
       lock and the file is clean; it is `owed` otherwise. A `peer` row of the id found in that
       transaction, of any state, makes every file surface `owed`. With the foreign keys on, no
       other row of the peer can outlive it. The claim is `proven` only when the store's class
       and the peer's posture are `proven` and every surface is `absent`; otherwise `unproven`.
       It is never `nothing-removed`, because a call reports for the peer and not for its own
       removals: a late call can release 0 rows and remove no row. A peer of posture `unproven`
       runs no rebuild.
     - **What the claim covers.** Every row of the deleted peer: its peer row, holdings, index
       rows, change records, purge debts, records and digest rows, with the peer's id, heads,
       arrival records, signatures and digest hashes in them. And the bytes of each delta it
       released that no peer holds at the report's commit. A delta another peer holds then is
       that peer's, also when another process appended it after its release (reading 115). The
       claim does not cover ids (decision O4): another peer's change records, purge debts and
       records can name a released id, so `retains` always names `change-feed`, `purge-debt` and
       `surface-debt`. The store keeps no list of the released ids to narrow it. It does not
       cover the `history` table: a host mint that puts the peer's id in a history keeps it
       there.
     - **A delete that dies.** A crash after the mark leaves the mark and the rows it has not
       reached. The next `deletePeer` of the id goes on from there while the mark is there; its
       counts cover only what that call released. `fsck` reports a peer that is marked when its
       list of peers reads it as one `peer-deleting` fault, names the peer, and checks no other
       row of it. Each later step of a peer that the list read live reads the peer row first, in
       the transaction of the rows it compares, and checks nothing more of the peer when the row
       is marked, absent, or of another `origin`. So a peer that a delete marks during a scan
       gets no fault from that scan, not `peer-deleting` either; a later `fsck` reports
       `peer-deleting` while the mark is there, also while that delete still runs. Two deletes of one peer at once share the work; each
       counts what it released. A delete that finds the row gone, or a row of another `origin`,
       removes nothing more and answers its own counts, decided by the same last transaction:
       a `peer` row of the id found there, of any state, makes every file surface `owed`. So
       each report is true at its commit.
     - **When a delete of a `proven` peer answers `unproven`.** Also with one deleter. The proof
       needs the rebuild, the truncate and the last transaction, as for a purge. The delete
       answers `unproven`, with every file surface `owed`, when:
       - a checkpoint of another connection stays busy past the truncate's bound (reading 143).
         The automatic checkpoint after another process's ordinary commit is such a checkpoint;
       - a reader in another connection holds the log, so the truncate cannot empty it (reading
         111);
       - a wait for a lock passes `busyTimeoutMs`: of `VACUUM`, of the checkpoint, or of the last
         transaction;
       - the log holds frames at each try of the last transaction (reading 119).
       Another call's rebuild can still make the file clean before the last transaction; the
       delete then answers `proven`, and that is true.
     - **The later proof is `Store.prove()`.** A purge keeps a record of each removal, so its
       next ask can prove (reading 107). A deleted peer has no row to keep one. A second
       `deletePeer` of the id refuses `peer-absent`, or deletes a new peer of the id. So a host
       must not repeat the call to get a proof. After a delete answered `unproven`, the host ends
       every delete that has not ended, then calls `Store.prove()` (reading 145). A `proven`
       answer covers the earlier delete: its last removal committed before the last transaction
       of `prove()`. A marked peer makes `prove()` answer `owed`.
     - **Two deletes at once.** Both end, and each counts what it released. A `proven` report of
       either covers the releases of both calls: its last transaction finds the `peer` row gone,
       so every release of either call committed before it. The other delete's report carries
       that proof only when that delete answered `proven`. When no wait passes `busyTimeoutMs`,
       a retried truncate included, at least one of the two answers `proven`: a truncate that
       meets the other's checkpoint tries again until that checkpoint ends, and a deleter whose
       checkpoint ran has its proof. When a wait passes it, both can answer `unproven`. Rail R2
       runs two deletes with `busyTimeoutMs` 5000 and asserts at least one `proven`. Measured with
       the retried truncate: two `proven` reports in 40 of 40 runs, and in 40 of 40 under load.
       The rail asserts only the one that is promised. A late deleter of a `proven` peer also answers `unproven` while a
       new peer of the id exists.
     - **The memory store.** The same contract, all at once in one synchronous call. Its claim
       is always `unproven`; its surfaces are its purge's, from a second look. Its `retains`
       names `purge-debt` while another peer's purge debt names an id the peer held or owed,
       read after the delete, as its purge does. A held id whose
       row is gone throws `StoreIntegrityError` (`claims-unreadable`) before the delete removes
       anything, as the purge of that id does (reading 136). A held id whose row counts fewer
       than 1 holder throws `count-mismatch` (key `holders`, with the peer and the id) the same
       way, by the same check as the purge. **Known limit:** no call deletes a peer that holds
       either id. A remedy is proposed only for the id with no stored claims: a wider purge of
       that id (rhizomatic PR #99). No remedy is proposed for the count fault.
       **Known gap:** a row can count 1 or more holders but fewer than hold it. A delete of one
       holder then takes the count to 0 and removes the row that another peer still holds. Its
       report says `rows: absent`, `released: 1`, `keptByOtherPeers: 0`, and the other peer's
       `get` of the id fails `claims-unreadable`. The purge has the same gap. `fsck` reports the
       row before the call (`count-mismatch`, key `holders`). The SQLite store keeps no count and
       cannot reach this state. A fix is planned as its own change: the memory store keeps which
       peers hold each id.
       An `append` copies and checks its entries before it reads the peer, as the SQLite store
       does. So an accessor of an entry that deletes the peer makes the append refuse
       `peer-absent`, and the append writes nothing (after the round-6 review of PR #101;
       before, it wrote bytes that no peer held).
     - **A handle names one peer.** After a delete, every call of an old handle with a
       well-formed request refuses `peer-absent`, on both stores, also after a `createPeer` of
       the same id. Both stores check a call in one order: `store-closed`, then the form of the
       request, then the peer. The form is what the call checks before it reads the peer: the
       ids of `purge`, `from` and `to` of `changes`, and the fields, next head and frame of an
       `append`, not its entries. So a malformed request answers the same code on a live peer's
       handle and on an old one. A host gets a
       handle of the new peer from `createPeer` or `Store.peer`. A snapshot never reaches the new
       peer either: the history differs. `fsck` beside a delete, and beside a delete and a
       `createPeer` of the id, gives no false fault: each step compares rows that it reads in one
       transaction, and each step of a peer after the first stops at a row that is marked,
       absent or of another `origin`. It can miss rows of the new peer. Without the compare of
       `origin`, a step would check rows of the new peer. Those checks agree and give no fault,
       but `checked.holdings` would count holdings of a peer that the scan did not read. A rail
       holds the compare: another process deletes the peer and creates it again with 300 deltas
       just after the peer step, and the scan's count leaves them out. The memory store's
       export listing of a peer reads the peer's holdings once, at its first item. A listing
       that began before a delete ends with the old peer's deltas, and never gives the new
       peer's.
     - **What it costs.** O(the peer's rows) in pages, plus one rebuild for a peer of posture
       `proven`, which is O(store) as for a purge. Each page commits with a full sync. Measured
       on WSL: a peer of posture `proven` with 20,000 marked deltas of about 1 kB, beside a peer
       of 70, was deleted in 2.1 s and in 7.0 s in two runs, the rebuild included.
     - The format is `rhizomatic-store-sqlite/7`: the `peer` table gains `state` and
       `origin`, and the trigger is new. Open refuses a `/1` to `/6` file with `open-failed`, names both formats and
       changes no byte. No migration ships.
     - **What can now be deleted that could not be deleted before:** every row of one peer, and
       the bytes of each delta that no other peer holds, by one call. Only the peer that the
       call's first transaction read: never a peer created later under the same id.
     - **`close()` during a delete.** The delete yields to the event loop between pages. A
       `close()` there makes the delete refuse `store-closed` at its next page. The mark stays,
       with the rows the delete has not reached. After a new open, `fsck` reports
       `peer-deleting`, and a `deletePeer` of the id ends the delete; its counts cover only what
       it released. Rail: `close()` after the first page of a delete of 600 holdings.
     Rust takes peer delete in step 4e. The shared scripts have no step for it yet; they gain one
     with the Rust store (reading 39 still holds until then).
145. **A proof for the whole store** (slice 4, step 4d, after the round-3 review of PR #101).
     `Store.prove()` asks for the proof of every removal that committed before the call's last
     transaction. It names no peer and no id. It answers `ProofReport = {claim, boundary,
     surfaces}`, in the purge report's words (§4.7.2). It removes no delta, holding, index row,
     change record, purge debt, record of a removal or digest row. Its only write raises
     `residue.clean`.
     - **Why.** A delete of a peer of posture `proven` can answer `unproven` (reading 144). The
       deleted peer has no row to keep a record, so no ask of that peer can prove later. The rule
       of the proof is store-wide: `clean = dirty` and an empty log (readings 117 and 119).
       Measured before this call: after 8 `unproven` deletes, one later `proven` delete in the
       same file proved all of them. `prove()` asks for that rule, and the host can rely on it.
     - **The SQLite store.** It reads whether the file is clean. It runs the rebuild of a purge:
       `VACUUM` when the file is not clean, then the truncate with its bounded tries (reading
       143). One last write transaction then decides the report. The purge, the delete and
       `prove()` share one copy of the rule. Every file surface is `absent` only when, in that
       transaction, the log was empty at the lock, the file is clean, and no `peer` row is
       marked `deleting`. Every file surface is `owed` otherwise. When the log holds frames at
       the lock, the transaction lets go of the lock, runs the truncate again and tries again,
       three tries at most, as a purge does (reading 119). A failed `VACUUM` or truncate gives
       `owed`.
     - **What `proven` claims.** At the commit of the last transaction, no store-controlled
       surface holds residue of a `holding`, `delta`, `target`, `reference` or `peer` row that the
       store deleted before that transaction, nor of any row of a peer whose delete ended. The
       surfaces are the database file, its log, the free space of its pages, its free pages and
       its temporary files. These are the deletes that the triggers count (reading 117). The
       claim is `proven` only when the store's class is `proven` and every surface is `absent`.
     - **What it does not claim.**
       - Ids and heads: the change records, purge debts and records of removals of live peers,
         the `history` table, and the residue of such rows that retention or an ask removed. No
         trigger counts those deletes (decision O4). The report has no `retains`, because it
         names no target. These surfaces can always hold an id.
       - The rows of a peer whose delete has not ended. A marked peer keeps rows that the delete
         has not reached, and the store counts the deletes of its change records, debts, records
         and digest rows only when its peer row goes (reading 144). So a marked peer makes every
         file surface `owed`. A host ends that delete first: a `deletePeer` of the id ends a
         delete that died, and a delete that runs in another process ends by itself.
       - Process memory (decision S4-14), and anything outside the boundary (§4.7.2), such as a
         log beside another name of the file (reading 119), or a copy of the file.
       - Anything after its commit. An append after it can add the same bytes again.
     - **A store of class `unprovable`.** The store runs no rebuild, raises no `clean` and takes
       the lock once. Every file surface is `absent` only when the log is empty at the lock and
       the file is clean, as for a purge by a peer of posture `unproven` (reading 110).
       `temp-files` is `unprovable`, so the claim is always `unproven`.
     - **The memory store.** Its purge and its delete remove a row and its index entries in one
       synchronous call, so no deleted row is in its maps. It answers `rows` and `index-entries`
       `absent`, `process-memory` `unprovable`, and the claim `unproven`, as its purge does.
     - **Refusals.** `store-closed` first. An engine error before the report is decided refuses
       `store-unavailable` with the ordinary text, which says "ask again" for a transient error
       (reading 105). That text is true here: the call removed nothing, and a repeat of its
       rebuild does no harm.
     - **Records of removals (decision S4-13).** `prove()` ends no record. A record
       `(peer, delta)` ends in an ask of its own peer that answers `removed` with every file
       surface `absent` (reading 107). That rule needs the store-wide condition and one more:
       the delta row is not in the file. `prove()` could check both in its last transaction, but
       it cannot end every record there. The records have no bound, and a write transaction must
       stay bounded. Pages after the last transaction cannot tell a record that the proof covers
       from a record that a later purge wrote: an append of the id ends a record, a later purge
       can write the same key again (reading 118), and the key has no order in time. So a page
       could end a record of a removal that no proof covers. That peer's next ask would then
       answer `not-held` where reading 107 promises the proof. So `prove()` ends none. After a
       `proven` `prove()`, the peer's next ask of a recorded id answers `removed` and `proven`
       while the file is clean, and ends the record. The two reports agree. A host that wants
       the records gone asks each peer once.
     - **Liveness.** Under steady deletes in other processes, `prove()` can answer `owed` at
       every call. That is a loss of liveness, never a false report. Measured on WSL, beside a
       process that deletes a peer of posture `proven` with 600 deltas: 61 of 7,611 calls
       answered `proven` before that delete ended, in 10 runs of 20 rounds, and 240 of 12,731
       under load. Every call after the delete ended answered `proven`. Beside a process that
       appends, 2,275 of 2,275 calls answered `proven`.
     - **The cost.** One rebuild, O(store), when the file is not clean, and three truncates at
       most, about six `busyTimeoutMs` (reading 143). It blocks the thread, as the purge of a
       peer of posture `proven` does. The check for a marked peer scans the `peer` table once, in
       the last transaction: O(peers). The plan rail lists that statement with its reason.
     - **Rails** (`sqlite-store-prove.test.ts`). A peer deleted while a reader holds the log
       answers `unproven`, then `prove()` answers `proven` and no file holds its markers. A purge
       that answered `unproven`, then `prove()`: `proven`, the records stay, and the next ask
       answers `proven` and ends them. A marked peer gives `owed` on a clean file, then
       `proven` after the delete ends. A reader that holds the log gives `owed` and no raise of
       `clean`. A write that does not commit, after the truncate: two tries, then `proven`, and
       no file holds its marker. A commit before each try: three tries, then `owed`. No row but
       `residue` changes. Two processes, 20 rounds each, beside an appender and beside a deleter:
       each `proven` is followed by a scan with no marker. A store of class `unprovable` runs no
       `VACUUM`. The memory store; `store-closed` on both. Each rail failed under a mutant of the
       code it holds: no rebuild, no check for a marked peer, a log read as empty, records ended
       by `prove()`, a rebuild on any class, a memory store that claims `proven`.
     - No format change: `prove()` adds one statement and no table, column or trigger. Rust takes
       `prove()` in step 4e, with a shared script step, as for peer delete.
     - **What can now be deleted that could not be deleted before:** nothing. `prove()` deletes
       no row. Its rebuild removes only the residue of rows already deleted, as the rebuild of a
       purge does.

## 5. Architectures

Each architecture implements the same interface. They differ in layout, capabilities and cost
constants.

### 5.1 Memory (reference)

Maps and sorted arrays: `id → delta`, `entity → ids`, `negated → ids`, `(role, value) → ids`,
derived-index sets, `peer → holdings and arrivals`, and a change array.

- **Use:** conformance vectors, tests, the browser playground, short-lived processes.
- **Profile:** every capability; erasure `unprovable` (process memory cannot prove absence);
  `writers: one-process`; `atRest: trusted`.
- **Role:** the reference. Every other store must give the same ids for the same operations.

### 5.2 Relational (SQLite, Postgres)

```sql
delta     (id PRIMARY KEY, claims BLOB, author, timestamp)    -- shared canonical bytes, once per id
holding   (peer, delta REFERENCES delta, seq, arrival, sig, author)
          PRIMARY KEY (peer, delta), UNIQUE (peer, seq)       -- as-of on arrival
          INDEX (delta)                                       -- "held by another peer"
target    (peer, entity, delta)  PRIMARY KEY (peer, entity, delta)       -- targets
reference (peer, ref, role, delta)  PRIMARY KEY (peer, ref, role, delta) -- negators at 'negates'
          -- both cascade from their holding, through an index on (peer, delta)
value     (peer, role, num, str, delta)                       -- slice 6
          INDEX (peer, role, num, delta), (peer, role, str, delta)  -- values, lazily per role
digest  (peer, prefix, count, hash)                   -- holdings Merkle tree
derived (peer, index_key, delta)  INDEX (peer, index_key, delta)
change  (peer, revision, head, added, removed)        PRIMARY KEY (peer, revision)
view    (peer, key, hview, members, revision, expires_at)
view_anchor (peer, anchor, key)  INDEX (peer, anchor)  -- ViewStore.affected
meta    (key, value)                                   -- format version
journal tables (head, frames, small checkpoint, debts)
```

Step 4a of slice 4 built the `delta`, `holding`, `target`, `reference`, `change` and `meta`
tables, with a `peer` row per peer, a `history` table and a `debt` table. A delta's bytes are
counted by its `holding` rows, not by a counter. `spec/18-store.SLICE-4.PLAN.md` §4 has the full
schema.

- **Scope in one statement:** a recursive common table expression selects pointer rows at the
  anchors, then follows `negates` rows. Pushdown is a `JOIN holding … WHERE seq <= ?`.
- **Atomic append** is one transaction; a head mismatch is detected inside it.
- **Per-peer index rows:** `peer` leads every index, so one peer's reads never pay for another
  peer's rows. A container that is a fence inside a peer, not its own peer, scans that peer's
  indexes and filters; its cost is the peer's, not the container's.
- **Erasure:** `secure_delete = ON` and a truncated WAL are not enough for `proven`. When SQLite
  rebalances a page, it leaves old copies of live cells in unused space, and a later purge does
  not reach them (slice 4 plan §2). The SQLite store rebuilds its pages after a purge (`VACUUM`
  in place with `temp_store = FILE`, then `wal_checkpoint(TRUNCATE)`; step 4b, §4.13 readings
  107 to 119). Two counters, kept by triggers, tell whether the file is clean (reading 117), and
  a proof also needs an empty log under the write lock (reading 119). Its class is `proven` on Linux only, where the erasure rails run. Two named gaps:
  - **Windows.** The rebuild's temporary file of live deltas is deleted at close, not unlinked
    at creation. A power loss during a rebuild can leave it in the temp directory, and a later
    purge of those deltas does not reach it. A temp directory the store controls, or a sweep at
    open, could close it.
  - **macOS.** No CI job runs the erasure rails there. `fsync` on macOS does not flush the
    drive's cache without `PRAGMA fullfsync`, so a power loss after a `proven` report could leave
    the old pages on the disk. The class stays `unprovable` until a macOS job runs the rails and
    the durability question is settled.

  On these and every other platform the class is `unprovable`. Postgres keeps dead
  rows until `VACUUM`, and even `VACUUM FULL` leaves WAL archives, replicas and backups, so it is
  `unprovable`.
- **A stated exception to the cost rule.** The rebuild costs O(store) and blocks the thread. So
  a purge by a peer of posture `proven`, and a `prove()` call, break the rule that no operation
  costs O(store) (§3, §4.2). The rebuild runs only when the store's class is `proven` and the
  file is not clean (reading 117). A purge by a peer of a weaker posture runs no rebuild: its
  cost follows the rows of its targets, not the size of the store.

  A host that cannot pay the pause gives its peers a weaker posture.
  `docs/store-threat-model.md` states what the `proven` report defends.
- **Many processes** (step 4c, §4.13 readings 120 to 125): every write holds the write lock from
  its start and reads what it builds on in that transaction, so the profile says
  `many-processes`. The file's identity (device, file index, birth time) is in `meta`, and a
  new identity gives every peer a new history at open.
- **Use:** servers and CLIs. SQLite also runs in browsers as WebAssembly over OPFS.

### 5.3 Ordered key-value (IndexedDB, LMDB, RocksDB, FoundationDB)

Every index is a key prefix. Prefix scans give O(log N + result).

```
B/<id>                          → canonical bytes          (shared)
R/<id>                          → reference count
H/<peer>/<id>                   → arrival record
A/<peer>/<seq>                  → id                        (as-of on arrival)
T/<peer>/<entity>/<id>          → ∅                         (targets)
N/<peer>/<negated>/<id>         → ∅                         (negators)
V/<peer>/<role>/<ordered value>/<id> → ∅                    (values, lazily per role)
X/<peer>/<index key>/<id>       → ∅                         (derived indexes)
D/<peer>/<prefix>               → digest node
C/<peer>/<revision>             → change record
W/<peer>/<view key>             → stored view;  S/<peer>/<anchor>/<view key> → ∅
J/<peer>/…                      → journal
```

- Values use an order-preserving byte encoding: a type tag in SPEC-5 §4 order, then sortable
  number bytes or UTF-8 bytes. Components are length-prefixed so prefixes cannot collide.
- **Scope** runs iteratively in one read transaction: anchor scans, then `N/` rounds until the
  closure stops growing.
- **Trap:** an IndexedDB transaction commits as soon as code awaits anything that is not an
  IndexedDB request. The adapter issues all of a round's requests before it awaits.
- **Erasure:** LMDB keeps old bytes in freed pages until reuse; it is `proven` only after a
  compacting copy replaces the file inside `purge`. RocksDB keeps deleted values in old files
  until compaction; it is `proven` only with a forced compaction of the key range inside `purge`.
  IndexedDB is `unprovable`: the browser owns the engine underneath.
- **A stated exception to the cost rule.** A compacting copy of the LMDB file costs O(store). So
  a `proven` purge on LMDB breaks the rule that no operation costs O(store) (§3, §4.2). An LMDB
  store that offers class `proven` states this exception in its documentation. A host that cannot
  pay it opens the store as `unprovable`, and its purge then costs O(targets × log N). The
  forced compaction of RocksDB is bounded by the key range of the targets, not by the store.

### 5.4 Immutable segments (packs plus a sidecar index)

The log becomes immutable files. Each **segment** is a SPEC-8 pack plus a sorted sidecar index:
an id table, `entity → ids`, `negated → ids`, `(role, value) → ids`, and a Bloom filter per key
class. A small **manifest** lists the live segments at each revision.

- **Writes** go to a mutable head tier, which is another store (§5.6 overlay). A compactor seals
  the head into a segment and merges segments by size tiers. The segment count stays O(log N), so
  a lookup costs O(log² N).
- **A stated exception to the cost bound.** O(log² N) per key is above the O(k × log N + result)
  of §4.2. A segment store meets §4.2 only when one merged segment remains. Otherwise it states
  the exception: each key costs one lookup per live segment. A Bloom filter skips most segments
  in practice, but it does not change the bound.
- **Reads** need only range requests. A segment set on object storage or a CDN is a read-only
  peer that anyone can query with anchored reads (the read side of NOTE-11).
- **Erasure** rewrites each segment that holds a target, then deletes the old object. A size cap
  per segment bounds the cost. `proven` only on a bucket with no versioning and no retention lock.
- **`atRest`:** `untrusted` when the bucket is shared.

### 5.5 Remote

A store whose operations are requests to another host, which runs any store. `scope` is one
request. The profile is the server's, minus whatever the protocol does not carry. `atRest` is
`untrusted`. Its wire format belongs to step 7.

### 5.6 Compositions

The set is a grow-only union, so compositions are sound by construction:

- **Union** of stores A and B: anchor lookups and `scope` return the union of results. The
  revision is the pair of revisions. Used for tiers, multi-source reads and delegated indexes.
- **Overlay** (hot over cold): reads are a union. Writes go to hot. A mover seals settled data
  into cold. A purge MUST reach both, and the report combines both surfaces.
- **Cache** over any store: memory entries keyed by revision, invalidated by the change feed,
  bounded by size.

### 5.7 Comparison

| | Memory | Relational | Ordered KV | Segments | Remote |
|---|---|---|---|---|---|
| Platforms | any | server, CLI, WASM + OPFS | browser, embedded, edge, server | object storage, CDN | any client |
| Scope round trips per round | 0 | 1 (recursive CTE) | closure depth + 1 | closure depth + 1 | 1 |
| Read cost | O(result) | O(log N + result) | O(log N + result) | O(log² N + result) | server's + network |
| Append | O(batch) | O(batch log N) | O(batch log N) | head tier + compaction | not offered |
| Change feed | yes | yes | yes | manifest log | yes |
| Erasure class | unprovable | SQLite proven; Postgres unprovable | LMDB, RocksDB proven with compaction in `purge`; IndexedDB unprovable | proven on unversioned buckets | server's |
| Writers | one process | many processes | engine-specific | one compactor | none |
| At rest | trusted | trusted | trusted | trusted or untrusted | untrusted |

## 6. The reactor over a store

The reactor stops holding the delta set. It holds a store, the registered terms, and a bounded
cache.

1. **Open.** Open the store and check its profile and format version. Load registered terms by
   hash when a read or dispatch first needs them. No replay.
2. **Read.** Rounds with both in-read caches (§4.4). A read holds at most its own scope in memory.
3. **Ingest.** Admission validates and verifies. `append` commits atomically, maintaining derived
   indexes, and writes one change record. Ingest does not dispatch. A holder of views reads the
   new records on its next pass (§4.6, "Held views"): for each added id still held it looks up
   the views whose anchors the delta points at, and for a negation of x the views that hold x as
   a member; for each removed id, the views that hold it. It reads those views again on the
   pass's snapshot. Slice 6 adds stored views (`ViewStore.affected`), the same lookup on disk,
   and the anchors of indexed values and derived indexes.
4. **Views.** A maintained view is an anchored read with its capture, held by a `StoreViews`
   (§4.6, "Held views") until slice 6 stores it. It is current when no change since its position
   touches the capture (§4.6), `now` is inside its window `[since, expiresAt)`, and the host's
   epoch for its selection and authority has not moved. Incremental equivalence (SPEC-4 §1)
   holds through a store: after a pass at position p and time `now`, every held view equals a
   fresh read on the snapshot at p at `now` (the claim of "Held views"), and a fresh read over
   its scope equals a batch evaluation over the surface (SPEC-17 §6 theorem). A very large view
   is read again whole when it changes; finer maintenance is an optimization, not a contract
   change.
5. **Subscriptions.** There is no push. `StoreViews.refresh(now)` answers the views whose bytes
   changed since the previous refresh; a host calls its view subscribers from that answer. A
   raw-stream subscriber is a feed cursor (§4.6, "Following the feed"): it pulls the records after its
   position, with the bytes of each added id still held, one page per pull. It resumes from a
   saved position. Past retention, in another history, or from a position past the peer, it
   receives `resync-required`, reads its state again and follows from that read. It never
   receives the bytes of a purged delta (SPEC-4 ERRATA V6). A holder of views that resyncs reads
   every held view again; it never merges.
6. **Full-surface reads.** A read with a part that no anchor covers is a full-surface read.
   - A **registered** hyperschema never stays full-surface: registration creates its derived index
     (§4.7.5).
   - An **ad hoc** query that is never registered may run as a full-surface read only with an
     explicit flag. It reads the surface through the `Exporter`, is marked unoptimized in its
     route report and response, and leaves nothing behind.

## 7. Peers and erasure on a shared store

- Bytes are stored once and reference-counted by holdings. Indexes, derived indexes, arrivals,
  digests and change feeds are per peer.
- A purge removes a peer's index entries and holding at once. It removes bytes only when no other
  peer holds them, and its report says so without naming the other peer.
- A peer's erasure posture and its store's erasure class are both fixed and recorded before its
  first write (§4.7.2).

## 8. Conformance

- **Store vectors** (`vectors/store/*.json`) are operation scripts: create peers with a posture,
  append batches (negation chains, negations before their targets, duplicates), register and
  retire derived indexes, purge, then query. Each step names its expected ids or report. An
  independent model that scans plain lists generates them, and the memory reference store must
  pass them before the generator writes. `runStoreConformance` runs them against any
  implementation.
- **Scope vectors** pin the trim lemma, generalized anchors and `aliased` anchoring: for each case,
  `S(A over R ∩ a)` equals the reference exactly, with and without each pushdown field.
- **Round vectors** pin that the fetch and evaluation caches change no answer: a read with caches
  equals the same read evaluated over the full surface.
- **Cost rails** count store calls, not milliseconds: the same read against a surface with 0 and
  with N unrelated deltas makes the same calls with the same key counts. Open counts O(tail).
  A rail on how work scales with its own input, where the code under test could do work it
  does not count, times that work from outside instead (§4.11, reading 36).
- **Adapter rails** stay local to each implementation: crash during append (all or nothing), a
  second-process writer seen through the feed, erasure surface proofs on real files, and refusal
  to create a proven-posture peer on an `unprovable` store.
- **Witness levels.** The store is an L2/L4 concern. The Elixir and Haskell witnesses at L0 are
  unaffected.

## 9. Packaging

**Superseded in part (2026-11-29).** [SPEC-19](19-packages.PROPOSAL.md) replaces the distribution
rules of this section: several tier packages take the place of one npm package with subpath
exports and of Cargo features. The aggregate package keeps the subpaths named here.

- **TypeScript:** one npm package, `rhizomatic`, as today. The store interface, the
  memory store, compositions, `openStore` and the conformance runner live in the `storage`
  package boundary, which depends only on `delta`. Each implementation is a subpath export. The
  SQLite store is `rhizomatic/store/sqlite`: importing it registers the `sqlite:`
  scheme of `openStore`, and its `openSqliteStore(path, options)` takes the store's own options.
  Native and platform dependencies (`better-sqlite3`, and later others) are optional peer
  dependencies. The package root never imports them, so a browser bundle never pulls SQLite.
- **Rust:** the store traits in the core crate; each implementation behind a cargo feature
  (`sqlite` pulls `rusqlite`).
- **The `reactor` boundary** gains a dependency on `storage`.
- **Every store implementation lives in this repo** and runs the store vectors in CI. Consumers
  keep their own application state on top. Loam keeps its quarantine and repair layer (Loam SPEC
  §25), built on a generic integrity-fault report from the store.

## 10. Slices

All six land before step 7 begins. The order puts a real consumer on the store as early as
possible: Loam moves in slice 5, before stored views and derived indexes exist.

| Slice | Contents |
|---|---|
| 1 | Interface, profile, memory reference store, `openStore`, `registerStoreScheme`, `runStoreConformance`, store and scope vectors. TS and Rust. |
| 2 | Reactor reads through a store: rounds, fetch cache and evaluation memo; `snapshot()` moves to the `Exporter`. Every existing vector passes on the memory store. |
| 3 | Revisions and the change feed: `changes(from, to)`, retention, `resync-required`, the freshness check, raw-stream subscriptions from a revision, held views. **Built in both witnesses:** the feed (#79), freshness (#80), the feed cursor (#81), held views (#83). |
| 4 | SQLite stores (TS and Rust) with proven erasure and posture gating; the journal split (small checkpoint, holdings Merkle root, open from the tail, `fsck`, format markers). |
| 5 | Loam moves onto `rhizomatic/store/sqlite` (§10.1). Its boot replay, its generic SQLite code and its `data_version` check are deleted; its repair layer stays. |
| 6 | Stored views and durable dispatch; derived indexes and their lifecycle; generalized anchors, lazy value indexes and `aliased` anchoring. |
| later | SQLite WASM over OPFS, IndexedDB (unprovable), Postgres, segments, the remote store, digest reconciliation, delegated index peers, `attested`, key destruction, expansion pushdown, background scrub. |

**Between slice 2 and slice 6** the capabilities `views` and `derivedIndexes` are absent from
every profile. During that time:

- A maintained view is a memory cache: a held view (§4.6, "Held views"). It stands at a position
  and is kept current through the change feed. A process rebuilds it on first use after open.
  Open stays O(tail).
- A registered term that entity anchors do not cover runs as a full-surface read. Its route report
  marks it unoptimized. This is the cost such a term has today; slice 6 removes it.
- A value comparison is a residual selection, never an anchor.

### 10.1 What slice 5 covers in Loam

Slice 5 is more than a move. Measured on Loam main at `6cce5a25` (2026-11-09):

| Loam `src` | Count |
|---|---|
| Synchronous `reactor.get` calls | 125 |
| `reactor.snapshot()` calls | 46 |
| `byTarget` and `negationsOf` calls | 53 |
| `deltasSince` calls | 23 |
| Caches keyed on the reactor object | 7 |

- **Synchronous reads.** Loam's read and law code calls the reactor directly and synchronously.
  The store boundary is asynchronous. Each call site becomes one of three things: part of a read's
  scope (fetched in a round, then evaluated synchronously), an indexed store call, or an admin
  operation on the `Exporter`. Slice 2 defines the read shape Loam will use; slice 5 applies it.
- **Law reads are anchored reads.** Grants, erasure orders, slates, registrations and user roots
  each live at known entities. Loam reads each as a scope, once per request, and evaluates over
  it synchronously.
- **Caches key on the revision.** Loam's caches key on the reactor object or its size, and they
  rely on erasure replacing the reactor. A purge is now in place and writes a change record. Each
  cache keys on the peer's revision, or follows the change feed.
- **Reseat goes away.** Erasure no longer rebuilds the process state from the backend.
- **The other drivers.** Loam has five `StoreBackend` drivers: memory, SQLite, archive, mirror and
  local storage. Memory and SQLite become the store's own. Mirror becomes the overlay or union
  composition (§5.6) where it still has a use. Archive and local storage are decided in slice 5:
  each becomes a store implementation with a declared profile, or it is deleted.
- **Erasure rails on memory.** The memory store's class is `unprovable`. A Loam rail that asserts
  a proven erasure runs on SQLite. A rail on memory asserts the index-level removal and an
  `unproven` report.
- **Loam's own format marker.** Loam's check for retired slate records runs inside boot replay
  today. It becomes Loam's application format string (§4.7.3).
- **Review.** Slice 5 moves erasure code. It may not widen what a purge removes. Every erasure
  rail stays two-sided: the target is gone and a named bystander survives.

### 10.2 Owed by later slices

Slice 3 leaves these to later slices. Each was owed by the slice 3 build plan, which is deleted.

**Slice 4 owes.**

- A remote or durable store relies on the fault values. A store across a process or a network
  can break its contract. `checkFresh`, a pull and a pass of held views report that as a store
  fault with its rule, not by aborting the host (§4.13 reading 73). Slice 4 decides how a remote
  store's client reports a transport failure, and keeps the fault values for a broken contract.
- A durable store persists each peer's history (§4.6, "History"). It gives the peer a new history
  when the store is restored from a backup, or when a peer is deleted and created again. It keeps
  every history it issued across a reopen, so a host mint that repeats is refused there too
  (§4.13 reading 49). Done in step 4c for the SQLite store: file identity and `restored` (§4.13
  readings 122 and 123). Peer delete done in step 4d (§4.13 reading 144).
- Records appear in revision order (§4.6; §4.13 reading 5). A store open to several writing
  processes enforces this at commit. Done in step 4c: two writing processes and a follower in a
  third (§4.13 reading 120).
- The purge report names the change feed as a surface that still holds the id of a purged delta
  (§4.7.2). Done in step 4b: `retains` (§4.13 reading 108).
- A durable store's default retention is bounded. Under `unbounded` retention a purged id stays
  in the feed for as long as the store lives. Done in step 4c: `{revisions: 1024}`, trimmed from
  the floor in the file under two writing processes (§4.13 reading 125).
- A purge does not report a surface `absent` while an open snapshot can still read the bytes.
  Done in step 4b for the SQLite store: a snapshot holds no transaction (decision S4-2), and a
  reader in another process keeps the log from truncating, so the report says `owed`
  (§4.13 reading 111).
- "Nothing is served silently" (§4.7.3) covers lost rows. Slice 4 narrows it, or backs it, for lost
  index entries: a lost index entry hides a delta without a read failing. Done in step 4d: narrowed
  to bytes, and `fsck` finds a lost index row (§4.13 readings 137 and 138).
- A cost rail that a debug build cannot see runs in release mode in CI, as the held-views wrong
  holders do (§4.13 reading 101). The cost rails of a durable store follow this rule.

**Slice 5 owes (Loam).**

- Loam's followers of the feed drop their mirror on `resync-required`, and start again from a
  position and a read. They never merge (§4.6, "A follower's copies lie outside erasure").
- Loam's erasure accounts for its followers. A purge reaches a follower's mirror only when the
  follower pulls the removal, and a follower that stops pulling keeps the bytes. Loam erases those
  copies itself, or keeps its followers pulling.
- Loam's scoped reads keep fresh with `checkFresh`, not by applying pages. Only a full mirror
  applies pages (§4.6, "A scope is not a mirror").
- Loam's maintained views move onto `StoreViews` (§4.6, "Held views"; the table below).
- Loam's erasure runs a `refresh` that succeeds on every `StoreViews` it holds, or forgets the views
  with `drop`, before it reports. A held view keeps a purged delta's bytes, and its baseline,
  until a pass that succeeds reads the purge (§4.13 readings 88 and 93). Loam treats every `hold`
  answer, `before` and `after` it copied before that pass as its own copy, and erases it itself.
- Loam treats a thrown pass as "not erased yet". When that `refresh` throws, Loam does not report
  erasure of those held views. It runs the pass again, or drops the views (§4.13 reading 93).
- Loam names the state its selections and authority read outside the store (grants, trust, a
  lowering's dependencies) as an epoch per program. It calls `setEpoch` when that state changes.
- Loam keeps its views' subscribers by the host rule (§4.6, "The host rule"; §4.13 readings 76,
  91 and 92). It copies a view's bytes from a `hold` answer whose `from` is `"new"`, and
  afterwards only from `refresh(now).changed[].after`. A key in `refresh(now).evicted` is no
  longer maintained: Loam holds it again or tells that view's subscribers.
- `principalResolverForReactor` compares the whole input with the reactor on every call. It
  compares revisions instead when Loam moves (left by slice 2).

What Loam uses in place of what it has today:

| Loam today | Slice 3 |
|---|---|
| `catchUp` rereads the whole store | `FeedCursor.pull()`; `removed` triggers what a reseat did |
| `refreshImpl` compares the journal head | `pull()`; an empty page means nothing to do |
| `durableCurrent` reads SQLite `data_version` | `checkFresh` over the read's capture, or compare revisions |
| the watch pulse re-evaluates on every delta | pull, then evaluate only if `touching` says so |
| the gateway's size-driven revision | the store revision; erasure pins stay a Loam-side epoch |
| the whole-ground validity timer | the least `expiresAt` over the captures Loam holds |
| `register(name, term, roots, now)` | `StoreViews.register(name, program)`, then `hold(name, root, now)` for each root |
| `materializedView(name, root)`, `materializedHex` | `hold(name, root, now)`: async, one pass; `bytes` is the hex |
| `subscribe(name, cb)` | the host's own list of callbacks (no push), kept by the host rule |
| `changesFromLastIngest()` | `refresh(now).changed`: the views whose bytes changed since the previous refresh |
| `advanceTime(now)` | `refresh(now)`: views whose window no longer holds `now` are read again |
| `nextValidityBoundary(now)` | `StoreViews.nextBoundary`: the least `expiresAt` over the held views |
| `refreshAll(now)` (a lowering dependency changed) | `setEpoch(name, epoch)` for each program that reads it, then `refresh(now)` |
| `evalCountOf(name)` | `StoreViews.evalCountOf(name)` |

**Slice 6 owes.**

- Stored views (§4.7.4) join the list of purge surfaces.
- Value and derived-index anchors join a capture, `rawScope` and `touching`. Their fields in the
  capture JSON are defined then. Until then `parseCapture` reads only their kind (§4.13 reading
  30).
- A registered term's lowering hook still receives the whole set (left by slice 2).

## 11. What this replaces

- The SPEC-4 §3 normative minimum moves here. The indexes become store obligations, not reactor
  fields.
- SPEC-4 §4.4 checkpoints become stored views (§4.7.4).
- SPEC-6 vNext's checkpoint image no longer carries holdings or arrivals (§4.7.3).
- SPEC-16's current-source check by recomputation becomes the feed check (§4.6).
- SPEC-17's anchors grow from entities to entities, value lookups and derived indexes (§4.7.1).
- `deltasSince(knownIds)` becomes `changes(from)`.
- Loam's `StoreBackend`, its boot replay and its `revision()` check become this store.

## 12. Decision record (Myk, 2026-11-09)

| # | Question | Decision |
|---|---|---|
| 1 | The async boundary | Batch-async store calls; synchronous evaluation in rounds over one snapshot, with a fetch cache and an evaluation memo of final children; cross-read caching by revision. Rust uses synchronous traits. |
| 2 | The journal checkpoint | The journal stays small; holdings and arrivals move to indexed tables in the same atomic append; each frame commits a holdings Merkle root; open reads the tail; verification moves from boot to use and `fsck`; a format-version marker replaces boot scans. |
| 3 | Unanchored terms | "Full-surface", measured against the reader's surface. A hyperschema is an index plus meaning: registration creates its derived index (one backfill, cost reported). Ad hoc full-surface reads need an explicit flag and are marked unoptimized. Derived indexes are shared, reference-counted caches; active while a hyperschema uses them, then dormant, then dropped. Index work may be delegated to another peer. |
| 4 | Value ranges as anchors | Yes. Anchors are entities, value lookups and derived indexes. Value indexes are lazy, per role. `aliased` is anchored through the fragment role's value index. |
| 5 | Erasure where absence is unprovable | Gate by posture: a peer promising proven erasure refuses a store that is not `proven`. Others run anywhere and report `unproven`. The posture and the store's class are fixed before the first write. `attested` and key destruction are later. |
| 6 | Where implementations live | All in this repo: subpath exports in one npm package with optional peer dependencies; cargo features in Rust. `openStore(url)` with ready-made schemes; a published interface and conformance runner for consumers' own stores. Loam keeps its repair layer. |
| 7 | Order relative to step 7 | The store arc first; step 7 begins once it has landed. |

**Amendment (Claude as steward of both repositories, 2026-11-09).** The former slice 3 is split.
The change feed stays slice 3. Stored views, derived indexes and generalized anchors move to
slice 6, after Loam is on the store. No content is removed, and the whole arc still lands before
step 7. The reason: slice 5 depends on the feed and on nothing else in the former slice 3, and a
consumer on the store tests the interface before the largest slice is built on it. §10.1 lists
what slice 5 covers in Loam.

**Slice 2 decisions** (from its build plan, deleted). Decisions a to e:

- **a.** The memory `Reactor` stays synchronous and in memory. A store-backed read is added beside
  it (`readAnchored`, `fetchScope`, `StoreReactor`).
- **b.** The store path has no whole-set method. The memory `Reactor` keeps `snapshot`,
  `arrivalLog`, `digest` and `eval`, each deprecated, until Loam moves (slice 5).
- **c.** One fetch cache and one evaluation memo per read (§4.4; §4.12).
- **d.** Slice 2 is read-only. Only test fixtures fill a store.
- **e.** Subscriptions and materializations stay on the memory `Reactor`.

The open questions O1 to O5 were decided "yes" on 2026-11-12, under Myk's delegation:

- **O1.** `Reactor.snapshot()` stays on the memory `Reactor`, deprecated, until slice 5.
- **O2.** "Every existing vector passes on the memory store" covers the vectors whose subject is a
  read (§4.12 reading 29).
- **O3.** The anchors of each round are contract (§4.12 reading 6).
- **O4.** No host path writes to a store before slice 4.
- **O5.** `DeltaSource` promises its ids sorted ascending by UTF-8 bytes, each once. This is a
  contract change on an exported interface.
- `ScopeReads` stays, marked internal.

**Slice 3 decisions** (from its build plan, deleted). Decisions a to g:

- **a.** `PeerStore.changes(from, to?)` answers pages of records `{revision, head, added,
  removed}`: ids only, one record per revision advance, never changed.
- **b.** The memory store keeps every record by default, with a bounded option. A `from` older
  than what is kept answers `resync-required`, a result and not an error.
- **c.** `touching` is pure, and `checkFresh` reads the feed. Freshness is exact without a
  selection and sound with one.
- **d.** Raw subscriptions are a pull cursor (`FeedCursor`) that resumes from a saved position.
- **e.** The memory `Reactor` does not change. `StoreViews` gives store-backed hosts held views.
- **f.** The next validity boundary is per read, never per peer.
- **g.** The whole-peer version address waits for slice 4.

The open calls O1 to O12, decided on 2026-11-12 under Myk's delegation (⚑ changes what the
system promises):

- **O1.** A record carries the head. A head-only commit is a revision and writes a record.
- **O2.** `resync-required` is a result, not an error, like `conflict`.
- **⚑ O3.** A `from` later than the current revision answers `resync-required`. The history of
  §4.6 is the history epoch this needs.
- **⚑ O4.** Retained records keep the ids of purged deltas, never their bytes (§4.7.2).
- **O5.** The feed is pull only. There is no push.
- **⚑ O6.** The raw stream delivers bytes only for ids still held at pull time. This narrows
  SPEC-4 §5 (SPEC-4 ERRATA V6).
- **O7.** Freshness is exact without a selection and sound with one.
- **⚑ O8.** The next validity boundary is per read only. This changes Loam's validity timer.
- **O9.** The version address waits for slice 4.
- **O10.** `StoreViews` lands in slice 3.
- **O11.** The memory store keeps every record by default, with a bounded option.
- **O12.** SPEC-16 MR-10b is amended, in one sentence, to allow the feed check.

**Slice 3 decisions made while building** (Claude, under Myk's delegation of 2026-11-12):

- A record keeps a purged id, never bytes.
- The feed is pull only: a cursor for raw streams, `refresh` for held views.
- A capture carries its time window `[since, expiresAt)`, and `checkFresh` takes `now`.
- A revision means something only in one history of one peer, and every reader compares it.
- `parseCapture` and `parsePosition` refuse a history local to one process.
- A store fault is an error value with a named rule, never an abort, in every witness.
- A follower starts from a position taken first, then a read or an export.
- A follower's mirror and a held view are copies outside the store; the host erases them.
- A host keeps its copies of held views by the host rule (`from: "new"`, `changed`, `evicted`).
- Only a pass that succeeds releases a purged payload; a failed pass erases nothing.

**Slice 4, step 4b decisions** (from `18-store.SLICE-4.PLAN.md`, moved here as 4b lands; ⚑
changes what the system promises):

- **⚑ S4-5.** The purge report names what it retains, conservatively (§4.13 reading 108). A
  contract change in both witnesses; Rust follows in step 4e.
- **⚑ S4-12.** `proven` on SQLite needs a rebuild of the pages, and the residue belongs to the
  file, not to a peer (reading 109).
- **⚑ The file is clean iff `clean = dirty`, kept by triggers** (reading 117). With an empty log
  under the write lock (reading 119), it is the only ground for a file surface `absent`. It
  replaced the per-id states, generations and file-level mark after the third review of PR #87.
- **⚑ A write that does not commit** (reading 119). Its pages can stay in the log, and no counter
  sees them. A proof empties the log and reads its size under the write lock. This applies to a
  peer of posture `unproven` too: it says `absent` only with an empty log.
- **S4-13.** A later purge gives the later proof (reading 107), until an append of the id ends the
  record (reading 118). `Store.prove()` gives the proof for the whole store and ends no record
  (reading 145).
- **⚑ A report speaks for the state at its last commit** (reading 115). The last transaction of a
  purge looks again at every target it released or answers from a record, and consumes the
  records it answers from.
- **⚑ S4-14.** The process memory of a store that keeps its data in files lies outside the erasure
  claim. Myk's ruling, 2026-11-15 (§4.7.2, "The boundary of absent").
- **S4-16.** A peer of posture `unproven` does not pay for a rebuild and keeps no record: the
  counter is its record (reading 110).
- **⚑ The SQLite store claims `proven` on Linux only** and is `unprovable` elsewhere (reading
  112). Windows and macOS are named gaps in §5.2. macOS waits for a CI job that runs the erasure
  rails and for a decision on `fullfsync`.
- **⚑ Any purge that deletes a row of the peer leaves residue** (reading 114). The triggers
  count a release of a holding that another peer keeps.
- **A refused purge may have committed its delete** (reading 105). No retry answer is false.
- **A file of format `/1` is refused.** Step 4b changed the tables (`holding` is a rowid table) and
  raised the format to `/2`. The work is greenfield, so no rebuild or migration of a `/1` file
  ships.

**Open items carried forward** (not blocking slice 1):

- Loam's archive and local-storage drivers: a store implementation each, or deletion (slice 5).
- Delegated index peers: authorization per reader surface, completeness proofs, freshness.
- A container that is a fence inside a peer pays the peer's index cost on scans (§5.2).
- Dormancy timing for orphaned derived indexes, and the per-peer budget.
- Step 7 publishes each peer's erasure class in its peer description.
- **Arrival history after a purge.** §4.7.2 removes the arrival row with the delta, and slice 1
  does so. Loam's arrival history keeps the id after erasure, and its recovery reads it. Whether
  a purge leaves a marker that an id once arrived is not decided (SPEC-6 vNext §3 requires a
  per-id marker when earlier arrival metadata is purged). Slice 1 adds no tombstone.
- **Ids by arrival range.** Slice 1 reads the arrival record of a held id (`arrivals`, and with
  each scope member) and selects by `arrivalAtMost`. It has no query that lists ids in an arrival
  range; that needs the ordered arrival index (§5.2 `INDEX (peer, seq)`).
- **Erasure in one commit.** Whether an erasure order and the removal of its targets must commit
  together (the dropped `Admission.erased`), decided with the journal split in slice 4.
- **Purge is not under the head compare-and-set.** A purge changes holdings without moving the
  journal head. Slice 4 decides how the journal frame of a purge and the removal commit together.

**Gaps found by the Loam call-site inventory** (Loam `refactor/store-move-inventory.md`, 2026-11-09).
Each needs an answer before the slice named. None changes slice 1.

- **Context anchors (slice 5 or 6).** Loam files law under one context at many entities, and reads
  "every delta with a pointer in context C". No anchor kind covers that. Either Loam files law at
  fixed entities (a Loam wire change), or the store gains a context anchor.
- **A reference index (slice 5).** "Every delta that references id X by any role." `negators`
  covers the role `negates` only. Loam's erasure tiers and slate members need the wider read.
- **Counts (slice 5).** A count of held deltas per author, for Loam's append budget. `count` on a
  snapshot answers only the total.
- **A whole-peer version address (slice 3 or 4).** Loam hashes every member of a pool to name its
  version. The holdings Merkle root (§4.7.6) can serve, if consumers accept that hash as the address.
- **Peer deletion (slice 4).** Dropping a pool removes a whole peer. The interface has no such
  operation. It must not be built as "purge every id the store-wide listing names": that listing
  covers other peers. The per-peer listing of slice 1 is the only safe input.
- **Reads that span peers (slice 5).** A pool reads its host's users. A scoped query composes a host
  and its pools. A negation closure crosses both. §4.4 gives one snapshot per read. The union
  composition (§5.6) is the likely answer; its revision is a pair.
- **The next validity boundary (slice 3).** Loam asks one whole-set question: when does any held
  delta next start or stop being valid? `expiresAt` on a stored view arrives only in slice 6.
- **A replica composition (slice 5).** Loam's mirror writes both stores, reads one, purges both and
  heals one from the other. §5.6 lists union, overlay and cache only.
- **The integrity-fault report (slice 4).** §9 names it and gives it no shape. Loam's repair layer
  is built on it.
- **Who builds the frame and the next head (slice 4).** Answered by §4.13 reading 133. `Admission` carries both. A consumer that
  admits through the journal peer never sees a frame. The journal peer builds the admission; the
  store only commits it. §4.5 should say so.
- **Posture of a default memory pool (slice 5).** Loam defaults a pool to a memory store, and its
  erase verdict needs every pool clean. Memory is `unprovable`.
- **Journal frames and payload (slice 4).** Whether a frame still carries delta bytes after the
  split decides whether the journal is an erasure surface.

## 13. Not in scope

- The L0 pack format (SPEC-8). Segments reuse it unchanged.
- Partitioning one peer across machines. The interface does not prevent it; no slice builds it.
- A query planner for ad hoc unregistered terms beyond full-surface reads (SPEC-4 §8).
