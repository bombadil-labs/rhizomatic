# 20 · Synchronizing one AT collection

**Accepted · Generation 2, profile preview.1.** A reader last saw an
endorsement. Their next download stops halfway through. Which version
can they use? Could the missing half contain a withdrawal?

Here is the preview's batch operation. Recover a collection at one signed
commit, even from interrupted or reordered deliveries. Reuse checked
subtrees for subsequent commits. The [cases](../../vectors/alg2/at-sync.md)
distinguish the latest accepted head, a complete path inventory, checked
members and retained history. The operation consumes blocks. It requires
no event subscription, wire cursor, CAR dialect or particular local store.

## 1. Pin the target

Fix the [chapter 19](19-at-paths.md) DID D, collection C, signed commit
CID H and applicable verification binding. Also fix the reader's authority
to process the evidence, the generation and profile, and the requested
result from §3. An explicit historical request never changes the head.
For a historical request check chapter 19 §2 steps 1–3 for D, C and H,
omitting the record key check. Use the same commit check at step 1
below for a refresh. Preserve failures. Follow only the signed data link.
A member snapshot for a different collection is outside this operation.

**Current as observed.** A reader asking for current state must also name
the authority relied upon for the head and retain its observation of
(D,H), the observation time, and the basis for trusting that observation.
For example, the reader can explicitly rely on the active account's
authenticated service at that time. The key binding and the head selection
are independent premises. A handle, a cached signature, a peer's cursor
and a list of records supply neither premise on their own.

Maintain one head per DID within a fixed head policy, shared across its
collections. Serialize changes to it. For each refresh use one explicitly
selected head observation and fixed as-of Time, maximum age and future
clock allowance in nonnegative integer microseconds. Apply these rules
in order.

1. Require an accepted observation with age (as-of minus observed time)
   between zero and maximum age inclusive. Otherwise the refresh is
   unresolved. Check the named commit as above. Require its revision
   timestamp at most as-of plus the allowance, else defer it. Interpret
   [rev](https://atproto.com/specs/tid) as a big-endian base-32 integer
   in chapter 19 alphabet order and divide by 1024 rounding down. Use
   the full revision, including its final ten bits, for ordering.
2. With no prior head, accept H. With a prior head, reject a lower
   revision as stale. Equal revisions and equal CIDs reconfirm the head.
   Equal revisions with different CIDs mark the revision disputed. Retain
   the conflict and give no current result at that revision, even on
   repetition of either CID. Only a strictly greater accepted revision
   can advance past it under this policy.
3. A higher revision advances the head immediately, even before the
   collection is ready. Record the new revision and H together. Preserve
   the last complete snapshot under its own identity. An unresolved,
   stale, deferred or failed refresh never supplies a current answer or
   resets the remembered revision. Never present an earlier success as
   the result of that refresh.

With the head keep the latest observed time among successful refreshes
of H. Retain all supporting observations tied at that time. Never replace
it with an older observation merely because the older one arrived last.

Remember every head observation that passed the trust and age tests in
step 1, even if its commit was missing, untrusted, deferred or stale.
If any names a different CID at a strictly later observed time than the
successful observation of H, give no current answer. Keep the head and
historical snapshots. This restriction lasts until a successful refresh
leaves no such later observation. Apply the test even when reports arrive
out of order or before the first successful refresh. A failed attempt with
no accepted observation has no such effect. Equal observed times alone
establish no later report. The equal-revision dispute rule still applies.

For the later-report test it suffices to keep the two most recent
distinct CIDs with their latest times, plus the supporting head
observations. Retain the premises relied
upon for replay. Update this state together with the refresh decision.

A current answer is relative to the successful observation and the head
at the moment of selection. Require an undisputed head still equal to H,
a still accepted supporting observation at that latest time, an accepted
key binding, continuing permission and the complete requested result there.
Repeat the age and future tests of step 1 with the selection Time in place
of as-of. Recheck these conditions atomically with selection. A slow worker may finish a historical snapshot but cannot
move the head back. Record the selection instant and premises if relied on.
A reader can choose a different trust policy for a new comparison. Never
silently reset the old policy's state after an outage or host migration.

Follow the [AT synchronization](https://atproto.com/specs/sync) distinction
between a signed commit and reports about it. Revisions order observations
for one DID. A jump establishes no chain of intervening events. A stream
gap, reset, changed host or suspect page can trigger a fresh pinned search.
Never apply a reported operation to the visible state on its own. Each lab
has an independent head. A read across labs names its vector of snapshots.

## 2. Prove the inventory

The inventory at (D,H,C) is the ordered sequence of (path, record CID)
pairs for the collection. A repeated CID at two paths contributes twice.
Use the byte order and node checks of [chapter 19 §3](19-at-paths.md#3-the-authenticated-search).
Let L be ASCII C followed by the slash octet 2f and U be ASCII C followed
by octet 30 (digit zero). The half-open interval [L,U) contains exactly
the paths with this collection prefix among valid repository paths.

1. Enter the root, checking its complete block. At every entered node
   validate all entries, layer and inherited bounds before using it.
2. Visit the gap at l, then each entry in order followed by its t gap.
   Emit an entry exactly when its path lies in [L,U). Do not fetch the
   record yet. Empty intermediate nodes still pass through their gap.
3. A gap inherits the open bounds (a,b) of chapter 19. Skip the child
   when b ≤ L or a ≥ U, treating absent bounds as infinities. In every
   other gap a null link completes that gap. For a link enter the child
   recursively before continuing. Apply this test literally even when
   the remaining interval contains no syntactically possible key.
4. Finish only after returning from the root. An empty inventory requires
   the same proof. At each demanded CID use the chapter 19 pool rule.
   Stop on the first failed demand or node check in this order. A missing
   block leaves the search unfinished. No prefix is a complete inventory.

Every search key in C either hits an emitted entry or selects a gap visited
by this traversal. Induction down the inherited intervals gives the same
answer as a point proof for each key. A failed inventory need not prevent
a separate successful point proof. As in chapter 19, this checks no omitted
subtree. A node can expose neighbouring paths. Require permission to process
the node and keep diagnostics and results within the authorized boundary.

## 3. Recover the selected result

An **inventory** request ends at §2. It proves paths and CIDs only.
For a **member snapshot** require C = pub.rhizomatic.object2p1 and the
complete inventory. In path order resolve each exact record block and any
required blob, applying [chapter 17 §3](17-at-records.md#3-checking-a-candidate).
Resolve the record before applying chapter 17 step 1.
Use computed CIDs for pool lookups, including raw CIDs for blobs. A missing
record gives `missing-block`, a missing blob gives `blob-unavailable`.
Preserve a demanded block conflict and every other applicable chapter 17
failure. Stop at the first failed path. Prefetching cannot choose the fault.

Expose the full ordered association of paths, CIDs and admitted members
together or none as a completed snapshot. A malformed occupant, a withheld
blob or a refused member keeps this **whole collection** result unavailable.
This strict choice can delay a lab's refresh. Keep the inventory and any
independent successful deliveries separately. Readers can still check
explicit selections under chapters 16–19. Never silently reduce the scope.

For a new complete snapshot use exactly the reachable members. Reuse
identical bytes only when the new proof reaches their required identities.
A replacement changes the path association. A deletion removes the old
association. Neither creates a correction. Keep earlier observations separate
where retention is authorized. A proof without its body remains pending.
Verify proofs with bodies in the same component under [chapter 03](03-proofs.md).
Index incoming pointers even for missing targets. Recompute affected rows
on additions and removals, including a body appearing after its proof or
correction. The result must equal fresh construction at the same pin.

This operation cannot issue [chapter 04 coverage](04-coverage.md) on its
own. An indexed source must separately establish its authorized boundary,
revision, availability, profile qualification and coverage evidence. A
complete snapshot may support that work. A complete empty collection alone
cannot answer whether a withdrawal exists across other sources. A later
loss of access cannot change a previously pinned observation.

## 4. Pages, retries and recovery

A page is a bounded portion of this local operation. Its boundaries carry
no semantic meaning. Set finite positive limits on work, bytes and retained
state before each attempt. Bound node expansion, lookups, entries, record
and blob checks, retries and I/O, including duplicates and failures. Stop
before exceeding the limits. If the next indivisible step cannot fit,
report an interruption. Never spin on empty pages or report end of input
from lack of progress.

Keep a checkpoint binding the exact §1 target and premises, phase, ordered
progress and the staged data and evidence that justify it. During traversal
retain the pending node or the stack of checked nodes, layers, intervals
and next actions. During member recovery retain the completed inventory,
next path and any pending blob dependency. A path string alone cannot
identify an unfinished gap. Commit progress and its supporting state
together. Recovery sees either side of each checkpoint, never a cursor
ahead of the durable data. Publish each completed result atomically under
its exact target. A new head observation of the same H does not change
the recovery target. Recheck currentness separately at selection.
A checkpoint is local and grants no permission.

Resume only from an intact trusted checkpoint for that operation with
continuing authorization. Otherwise re-establish the prefix by the same
checks or restart. A new target starts its own operation. Received pages
are sources of candidate blocks only. An overlapping delivery adds no
second occurrence. An inconsistent page, a missing page, a changed
remote cursor or a remote end marker cannot skip a demand. A later
delivery can satisfy a missing CID. A conflict at a previously used CID
prevents further reliance on that evidence until resolved. When relying
on replay, retain the exact evidence and declarations under
[chapter 15](15-replay.md), excluding unrelated delivery and paging details.

For unchanged ranges a checked subtree may be reused with the same node
CID, layer, inherited bounds, collection interval and validation rules,
subject to the new authorization and retained evidence. Recheck changed
bounds even at an equal CID. Reuse cannot transfer authority, coverage
or currentness. Charge the reached nodes, entries and paths, all material
inspected, persisted changes and any rechecking. Full reconstruction is
an explicit batch operation. Never perform it as an implicit query step.
A collection can span the entire repository. Ordinary reads use the
prepared indexes or bounded point proofs.
