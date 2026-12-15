# 19 · Checking one repository path

**Accepted · Generation 2, profile preview.1.** A colleague kept the signed
repository commit and three tree nodes. Can they show that a particular
measurement was listed, or that the adjacent path had no entry, after
the service disappears?

This chapter establishes one [chapter 18 path fact](18-at-references.md#2-what-the-evidence-establishes)
under an explicit key binding. It applies equally to a native record and a
[chapter 17 carrier](17-at-records.md). The [examples](../../vectors/alg2/at-paths.md)
include both AT signing curves. Head selection, synchronization and the
authority to speak for a lab are separate questions.

## 1. The question and the authority

Fix a DID D, collection C and record key R under [chapter 18 §1](18-at-references.md#1-exact-reference)
and one expected signed commit CID H. The search key is the ASCII octets of
C, a slash and R. Use unsigned lexicographic byte order, a proper prefix first.
Use the **record** CID form of [chapter 17 §2](17-at-records.md#2-the-at-bytes-and-identities)
for H and every link here, including record values. This preview excludes
other leaf codecs even where a repository reader could retain them.

The caller must independently accept one repository verification key for D
at H. Record D, H, the curve and compressed public point, the time at which
the authority was established, who established it and the exact basis for
accepting that key for this commit. A direct trust decision is a premise.
An application can instead require evidence from an authenticated
[DID document](https://atproto.com/specs/did) and its history. In that
case establish the applicable #atproto key outside this check and preserve
the exact evidence relied upon. A document supplied by the publisher alone
cannot authorize its own key.

A current resolution alone cannot establish historical authorization.
After rotation the reader may still check the old commit under its retained
binding if they accept that premise. Never try keys until a signature fits.
A key accepted for a later commit needs its own binding, even when the tree
root is unchanged. A revision string cannot date an authorization. Neither
a handle nor a service endpoint enters the path or substitutes for D.

## 2. One proof

Check a single selected proof consisting of the signed commit block followed
by the ordered list of tree blocks for this search. A block is an exact
octet sequence. Use the binary grammar of [chapter 18 §2](18-at-references.md#2-what-the-evidence-establishes)
without its record $type requirement. Require the exact fields below and
no others. Each link uses tag 42 and the 00 prefix. Hash the complete
block for each CID check. No CAR framing, JSON or arrival order enters
this check. A carrier can supply a larger pool. Select by expected CID
as the search proceeds. Ignore unrelated blocks. Require unique bytes
for each demanded CID, coalescing identical copies. In a pool use
computed CIDs. No match gives `missing-block`. For an explicit list
check each supplied block at its position, even if misplaced. In either
case unequal blocks known at the same demanded CID give `block-conflict`
at that lookup before using either candidate.

Apply these checks in order. A failure supplies **no path fact**. Keep
the reason for this proof distinct from the combined state in chapter 18.

1. Require valid coordinates and H, else `invalid-location`. Require the
   independently accepted binding for D and H, else `untrusted-key`.
2. Require a commit block, else `missing-block`. Require its CID to equal
   H, else `block-mismatch`. Require the following commit shape and exact
   DID D, else `invalid-commit`.
3. Verify the signature as below, else `invalid-signature`.
4. Start at the data link. For each demanded node require its block, else
   `missing-block`. Check its CID first, else `block-mismatch`. Check
   the whole node and follow §3, else `invalid-tree`. A selected list
   continuing past the terminal node gives `extra-block`.
5. Return the terminal CID or established absence, qualified by D, H and
   the exact path.

**Commit.** Use [AT repository version 3](https://atproto.com/specs/repository).
The signed map has these fields in encoding order.

| Name | Value |
|---|---|
| did | Text D |
| rev | Text satisfying the [TID syntax](https://atproto.com/specs/tid), 13 characters from `234567abcdefghijklmnopqrstuvwxyz`, first from `234567abcdefghij` |
| sig | Byte string of length 64 |
| data | Link to the tree root |
| prev | Null or a commit link |
| version | Integer 3 |

**Signature.** Remove sig and its key, reducing the map length from six
to five. Verify ECDSA over SHA-256 of those unsigned bytes, hashed once.
Use [AT cryptography](https://atproto.com/specs/cryptography) with the
bound curve k256 (secp256k1) or p256 (NIST P-256). Require a valid nonzero
point on that curve in 33-octet compressed form. Read the signature as
two unsigned 32-octet big-endian scalars r then s. For group order n require
1 ≤ r < n and 1 ≤ s ≤ floor(n/2). Reject any key, scalar or equation
failure at step 3. Never normalize a signature on intake. H covers the
**signed** map. Neither prev nor the record blocks are followed.

## 3. The authenticated search

Every node is a map with e (array of entries) and l (link or null). Each
entry is a map with k (nonempty byte string), p (nonnegative integer),
t (link or null) and v (record link). These are the encoding orders.

- Reconstruct each entry's path from p initial octets of the preceding
  path followed by k. Start each node with the empty preceding path.
  Require p within that path and equal to the longest common prefix
  length of the two paths. Require every reconstructed path to satisfy
  the C/R grammar of §1. Require strictly increasing paths, all inside
  the inherited open interval. The root has no bounds.
- A path's layer is the count of leading zero bits in SHA-256 of its full
  path divided by two, rounded down. The root's first path sets its layer.
  Require every entry in a node to have the node's layer. Each child is
  exactly one layer lower. At layer zero every child link must be null.
- An empty root must have null l. It represents the empty map. An empty
  nonroot node must have a child at l and passes its whole interval to
  that child. It still consumes one layer. Skipping such a node can change
  the root commitment.
- Check all entries before using a hit. On equality return that entry's v.
  Otherwise take l before the first entry, or t of the greatest entry
  below the search key. The selected child inherits the gap between its
  two neighbouring paths, retaining the parent's bound on any open end.
  With no entries take l. A null in the selected gap establishes absence.
  A non-null link always requires the next block.

This proves the result of the prescribed lookup under the signed root.
An omitted sibling cannot change the search. No global tree validation
is implied. For example, an unvisited subtree might violate its interval.
Even a full search proof establishes neither absence of the same bytes
elsewhere nor completeness of a Rhizomatic index. A policy requiring
a validated whole tree needs additional evidence. Never turn a failed
path check into a covered miss.

## 4. Reuse and bounds

Use the [chapter 18 table](18-at-references.md#2-what-the-evidence-establishes)
for independent observations at these coordinates. A successful lookup
needs no record block. For a content claim also check the resulting CID
against separately supplied bytes using chapter 17 or 18 as applicable.
A repository signature establishes no chapter 03 author proof. A lab's
authorization of a Rhizomatic Key requires a separate binding with its
own issuer, scope and revision.

If relied upon, bind the question, key premise and selected evidence in
[chapter 15 context](15-replay.md#1-the-evaluation) with their exact
declarations. Keep the commit and ordered nodes as complete Bytes values
with media type application/cbor. Include the premises for choosing a head
if currentness matters. A recipient repeats the check against the recorded
commit under independently accepted authority. Replacing the expected
commit with a later one makes a different claim. Losing the premise
prevents verification even when the arithmetic still checks.

The largest possible layer is 128. At most 129 tree blocks are needed,
including the root. Charge every supplied byte inspected, expanded path,
entry, digest, signature and premise, including failures. A node can hold
many paths. The layer bound gives no constant byte bound. Limit work
before expansion. Host exhaustion interrupts the check and yields no fact.
No ambient repository walk or identity resolution occurs in this operation.
