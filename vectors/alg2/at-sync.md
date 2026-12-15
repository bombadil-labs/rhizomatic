# Synchronizing AT collections · preview.1

Apply [chapter 20](../../spec/alg2/20-at-sync.md) to synthetic repositories.
Use the DID from [chapter 19](at-paths.md). The reader directly accepts
each indicated key for its own commit. Head observations and authorization
are explicit test premises. These are separate from the signed blocks.

## 1. Pages ending inside a tree

At HK request the inventory for org.example.run. Use no record blocks.
One possible schedule follows. Each pause retains the next action.

| Work completed | Staged keys in order | Next required action |
|---|---|---|
| Commit and Root checked | empty | Enter Middle on the left |
| Middle checked | empty | Enter Leaf on the left |
| Leaf checked and first entry emitted | Run-1 | Finish Leaf, including Run-3 |
| Left subtree complete | Run-1, Run-3 | Emit Run-5 from Root |
| Root finished | Run-1, Run-3, Run-5 | Inventory complete |

Only the last result establishes the inventory. Values are C1, C2, C1.
The proof uses 481 octets. Run-5 alone needs 299. Withhold Leaf after
Middle. Expect `missing-block` even if the remote page says finished.
A point search for Run-5 still gives C1. Send Leaf, Root, Leaf again.
Resume at the pending link. Expect the original three pairs once each.

Apply these independent changes.

- Supply the chapter 19 Root with **both** links to Middle, with the
  corresponding trusted commit. Visiting the right gap is required even
  after emitting Run-5. Reuse of the checked left result there would
  duplicate paths. The inherited bounds differ. Expect `invalid-tree`.
- At HK request org.example.runner. Its prefix sorts above Root's only
  entry. The left gap is skipped. The right link is null. Commit and
  Root alone establish the empty inventory for that collection.
- For a different signed tree let the root entries be
  org.example.run.extra/Run-5 and org.example.run0/Run-3, both at
  layer one. Put org.example.run/Run-1 in the layer-zero child between
  them. For org.example.run only that middle gap needs a child check.
  Neither root entry belongs to the result. Missing that child gives
  `missing-block`. Supplying it gives only Run-1. Non-null outer
  children can be withheld. A text prefix test on the collection name
  would wrongly admit both neighbours.

## 2. A complete inventory with an unavailable member

Use the [chapter 17 records](at-records.md) P, A and B, in that path
order under pub.rhizomatic.object2p1. P is the proof record here.
The keys begin a7, e3 and ee. All three full paths have 89 octets.
Their SHA-256 prefixes are 87d210, 6afb4e and 7e26c8. Every layer is
zero. The [single node](at/collection.cbor) has null children and prefix
lengths 0, 25 and 26. It is 387 octets with CID
`bafyreihkqgem47r53btxfq6xu7cg45voneslayukgix5lyvkvdmowgi7om`.

Take the chapter 19 unsigned commit, substitute this root and revision
`3jzfcijpj2z2b`. SHA-256 of the new unsigned bytes is
`f722052754595e005268894a7a266558f8530ff5c5415097b4be6172c216c9f7`.
Use this fixed k256 signature and point for the 178-octet
[signed commit](at/collection-commit.cbor) at HJ =
`bafyreia7duid44qluemtpe3bfnnxbnda2oob6jcvfwrtur3bufj5h4hb3q`.

    point 026f1f32a343a9ab0e6edc7c7aea0ae84f2506b566108aae29fe80b205a3d7b832
    r     a78a2f9181f562f91ff46a62a6577e10d9c6b706f5ee9cf23feffc4e8051f151
    s     4a15a7cbf335cca63c616bebd9987a5348bce1e61506ea938e24a700b1294852

| Supplied evidence at HJ | Result |
|---|---|
| Commit and node | Inventory complete, three pairs, 565 octets |
| Also supply A and B records, no P | Member recovery stops at P with missing-block |
| All three records, no blob | 1,028 octets, blob-unavailable at B |
| Same plus a truncated blob in the pool | Still blob-unavailable, no match at the raw CID |
| Same plus the exact 32,769-octet B blob | Snapshot complete, 33,797 octets excluding the unrelated truncated delivery |
| Supply exactly those required blocks in reverse order twice | Same snapshot, duplicates add no member |
| Use the node of HK in place of the HJ node | missing-block under the pool rule |

Pause after P. The proof alone supplies no author row. Pause after
A. Even if the proof already verifies, no complete member snapshot
exists until B is recovered. An independent chapter 17 delivery of
A and P can still reproduce [claim.cbor](files/claim.cbor).
After completion a component containing all three members can verify
K's authorship of A. Inventory and member recovery alone supply zero
chapter 04 receipts.

For a separate trusted commit add an occupant at record key `bad`
in this collection carrying a copy of A's record. The inventory includes
the extra path. With all blocks present expect `invalid-location` there
and no complete member snapshot. With the record at bad missing, expect `missing-block` there before
checking its key. With P also missing, expect
`missing-block` at P first. The path order is a7…, bad, e3…, ee….

## 3. The head can advance before recovery

Use the chapter 19 HK and HP and this chapter's HJ. All three revision
timestamps are T = 1688137381887007 microseconds. The last digit advances
from a to b for HJ. Use maximum age 10 and future allowance 2. Each
success below assumes the named commit, authority and a head observation
at T, with as-of and selection at T unless varied.

1. Accept HK. Finish its org.example.run inventory. Repeating HK changes
   no entries. An incomplete HJ **historical** fetch changes no head.
2. Refresh with HP under its own accepted binding. Same revision and
   same data root, different signed CID. Expect a dispute. Refresh with
   HK again. No current answer. Both historical inventories still check.
3. Refresh with HJ. Its greater revision clears the dispute. Before
   receiving its node, neither collection has a current inventory. An old
   HK worker completing now cannot replace the head. A new observation
   naming HK is stale.
4. Supply the HJ node. Its org.example.run inventory is empty. Its carrier
   inventory has three entries. Without the B blob the latter still has
   no complete member snapshot. Adding the blob completes recovery under
   §2. No intermediate deletion event can be inferred from these commits.

Start each time variation with no prior head. Use HK.

| Observed | As-of | Selection | Expected |
|---|---|---|---|
| T−2 | T−2 | T−2 | Accept at the exact future bound |
| T−3 | T−3 | T−3 | Defer, no advance |
| T+1 | T | T | Unresolved, observation from the future |
| T−10 | T | T | Accept at the exact age bound |
| T−11 | T | T | Unresolved |
| T | T | T+11 | Accept head but no current answer at selection |

After a host change, a trusted observation for the same DID still uses
its existing revision floor. A second DID starts independently. A matching
handle or an identical tree cannot transfer one account's progress.
Withhold the key binding for HJ and repeat step 3. Expect `untrusted-key`,
with the previous dispute intact.

### Observations arriving out of order

Use the same age and future bounds. Assume the requested inventories
are complete unless stated. Refresh at the observation time or the later
as-of time given. Cases start afresh except where marked as continuations.

| Sequence | Expected |
|---|---|
| HK at T, then HJ observed at T+1 without its commit block, select at T+1 | missing-block. Head HK, no current answer. HK history still checks. |
| Continue by supplying the HJ commit and retrying the refresh | HJ accepted. Current answers resume once the requested result is complete. |
| HJ at T, then HK observed at T+1 | Stale. Head HJ, no current answer until HJ is reconfirmed from T+1 or later. |
| HK at T, then HK observed at T−5 with as-of T, select at T+7 | Current using the T observation |
| HJ at T+1 without its block, then HK observed at T with as-of T+2 | HK accepted, no current answer |
| HK at T, service timeout at T+1 without an accepted observation, select at T+2 | Failed refresh. Separate selection still gives HK. |
| HK at T, pause after Middle, reconfirm HK at T+11 | Resume at Leaf. The newer observation can support selection on completion. |

## 4. Restart and withdrawal

- Interrupt immediately before and immediately after each checkpoint in
  §§1–2. Recover either the prior complete checkpoint or its successor.
  On receiving all required evidence each schedule gives exactly the
  fresh inventory and snapshot. A cursor saying Leaf finished with
  Run-3 missing from storage cannot resume as trusted progress.
- Change the target commit, collection, result kind or permission.
  Never continue from the old cursor. Recheck reusable bytes under the
  new target. Revoked permission leaves no authorized result. If no
  next step fits a page budget, interrupt without advancing.
- At three further ordered commits assume complete, well-formed carrier
  inventories with the following exact members. Let N be a separate
  accepted assertion with a negates pointer to Ref(A). First hold N
  and P alone. Then add A. Finally remove N and A while retaining P.
  The incoming index at A contains N, N, then no rows. The verified
  proof index at A contains zero, one, then zero rows. P is pending,
  verified, then pending. Neither arrival of A nor removal of N adds
  a correction assertion. A fresh reader at the last commit sees only P.
  A reader retaining all three snapshots can also reproduce the second.
  Give each snapshot its own revision and establish coverage separately
  before making any judgment from those indexes.
