# SPEC-20 proposal: transports and bridges

Status: PROPOSAL, draft. It defines an interface on the host side of a peer. It changes no wire
format, no vector and no admission rule. SPEC-19 PK-9 reserved this place.

## 1. Purpose

A peer exchanges deltas with other peers. SPEC-6 defines the abstract messages. Erratum F5 of
SPEC-6 gives one HTTP binding. Today that binding is a helper that calls the peer directly, so a
second binding has nothing to implement.

This proposal defines what a **transport** supplies to a peer and what it may never do. It also
defines a **bridge**: a transport whose remote side is not a Rhizomatic peer, for example a
repository on another protocol.

The goal is that a host can choose a transport as it chooses a store driver (SPEC-19 §5.1), and
that every transport leaves the peer's admission rules in force.

## 2. Words

| Word | Meaning |
|---|---|
| peer | As in SPEC-19 §2: a bounded delta set with a key pair, an admission rule, an offered lens and arrival records. |
| link | One configured relation from this peer to one remote: an address, and the transport that reaches it. |
| transport | Code that carries transfers over one link kind. It is a package beside `peer` (SPEC-19 PK-9). |
| native transport | A transport whose remote is a Rhizomatic peer that speaks the SPEC-6 messages. |
| bridge | A transport whose remote is not a Rhizomatic peer. It reads or writes a foreign system. |
| transfer | What a transport hands to a peer: loose deltas, or one bundle (a signed manifest and its members), with an origin. This is the input of `admitSinglePeerTransfer` today. |
| origin | Who sent a transfer: an authenticated `PeerId`, or `unattributed` (SPEC-6 admission proposal §3). |
| cursor | An opaque value that a transport returns so that the next pull can ask for less. |
| hint | A notice that a remote may hold something new. A hint carries no delta and proves nothing. |

## 3. The interface

The interface is stated as operations. Each witness spells them in its own idiom.

**describe.** A transport declares, as data, what it can do:

| Field | Values |
|---|---|
| `kind` | `native` or `bridge` |
| `origin` | `authenticated` or `unattributed` |
| `reconcile` | `have-list` (the SPEC-6 F2 exchange), `cursor`, or `none` (every pull is complete) |
| `serve` | `true` if it can answer pulls for this peer's offered lens |
| `hints` | `true` if it can deliver hints |

**pull(link, since).** Ask the remote for what this peer lacks. `since` is a cursor, a list of
held ids, or nothing, as `reconcile` says. The answer is:

- `transfers`: zero or more transfers;
- `complete`: `true` if the remote answered the whole request, `false` if the answer is partial;
- `next`: a cursor for the next pull, when `reconcile` is `cursor`;
- `retryAfter`: a time before which the peer does not pull this link again, if the remote asked.

**serve(offer).** A native transport that declares `serve` accepts a function from the peer:
given the requester's `since`, it returns the offered deltas that the requester lacks, already
divided into bundles and loose deltas as SPEC-6 §3 requires. The transport carries the answer.
It does not compute it.

**watch(link, onHint).** A transport that declares `hints` calls `onHint` when the remote may
hold something new. The peer then pulls.

## 4. Rules

**TR-1. A transport never admits.** Everything that a transport returns is untrusted input. The
peer passes each transfer through its whole admission path (SPEC-6 §5 and the admission
proposal): verification, the admission rule, quotas, then ingest. A transport has no path to the
store or the reactor.

**TR-2. Ids are recomputed.** A transport does not supply delta ids. The peer computes each id
from the canonical bytes on receipt (erratum F5).

**TR-3. Origin is honest.** A transport reports `authenticated` and a `PeerId` only when it
verified a signature by that peer's key over the message that carried the transfer (SPEC-6 §4).
In every other case it reports `unattributed`. The v0 HTTP binding reports `unattributed` until
step 7 defines the signed envelope.

**TR-4. A transport reports no removal.** A delta set only grows. A pull that does not return a
delta says nothing about that delta. A remote that stops offering a delta has changed its offer.
It has not negated the delta, and the receiver keeps what it holds. Negation is a delta
(SPEC-1). Erasure is the erasure protocol. Neither is a transport event.

**TR-5. Partial is stated.** A pull that did not get the whole answer returns `complete: false`.
A peer never treats a partial pull as a full one. A transport does not hide a failed page, a
timeout or a rate limit behind an empty answer.

**TR-6. Cursors are local and disposable.** The peer stores the cursor per link, beside its
arrival records. A lost, refused or stale cursor costs one full pull. It never changes what the
peer holds or admits.

**TR-7. Transfers are idempotent and unordered.** The peer may receive a delta twice, and
transfers in any order. Only the members of one bundle belong together. A transport does not
merge, split or reorder the members of a bundle.

**TR-8. Hints are not facts.** A hint triggers a pull. A peer that receives no hints still
converges by pulling on its own schedule. A transport that loses hints is slow, not wrong.

**TR-9. Limits are the transport's duty.** A transport bounds the size of one answer and the
time of one call. It obeys the remote's request to wait (`retryAfter`). It never retries without
a bound.

**TR-10. A transport is a host entry.** It uses sockets, files or a foreign client library, so
it follows SPEC-19 PK-4: it ships as its own package or under a host entry point, and no main
tier entry imports it.

## 5. Bridges

A bridge reads a system that does not hold Rhizomatic peers. The difficulty is the signature
boundary of SPEC-6 §3: a delta crosses into a peer only with a verifying author signature, or
under a signed manifest. A foreign record usually has neither. A bridge resolves this in one of
two honest ways.

### 5.1 Carried deltas

The foreign system stores Rhizomatic deltas as opaque content. Each foreign record holds one
wire delta, with its signature, exactly as a native transport would carry it. The foreign system
is storage and delivery. The bridge is a native transport in every respect except its address.

- The author of each delta is the key that signed it. The foreign account that stores the
  record is not the author. It is the carrier.
- The relation between a foreign account and a key is evidence, and it is stated in deltas
  (SPEC-14), not assumed by the bridge.
- All of TR-1 to TR-10 hold unchanged. Fidelity is complete: negations, manifests, bundles and
  schemas cross as they are.

### 5.2 Attested records

The foreign records are not deltas. The bridge reads them, and the peer that runs the bridge
**authors** deltas under its own key that state what it saw: this account, this record, this
content, read at this time.

- The author of each delta is the bridge's peer. The foreign account appears inside the claims,
  as the subject of testimony.
- A downstream peer decides how much it trusts that author, as for any author (SPEC-6 §3, claim
  trust). The bridge's key is the thing it trusts or does not trust.
- When the foreign record changes or disappears, the bridge may author a negation of its own
  earlier attestation. That is one author correcting its own claim.

### 5.3 What a bridge must not do

**TR-11. No borrowed authorship.** A bridge never presents a foreign account as the author of a
delta unless the delta carries a verifying signature by a key, and the delta names that key as
its author. A signature that the foreign system made over its own container (a repository
commit, a transport session) is not a delta signature and does not satisfy SPEC-6 §3.

**TR-12. Foreign deletion is not negation.** Under carried deltas, a deleted foreign record
means that the carrier stopped offering the delta (TR-4). Under attested records, it means that
the bridge may negate its own attestation. In neither case does the bridge author a negation in
another author's name.

### 5.4 Outside this proposal

A program can read foreign records, evaluate them with the algebra in its own process, and
publish the results, and no delta ever crosses a peer boundary. That is an application, not a
transport. This proposal does not govern it. Such a program becomes a bridge when its records
enter a peer through §5.1 or §5.2.

## 6. Conformance

- **Loopback suite.** The `peer` package ships a runner. Given a factory for a native transport
  and two in-process peers, it checks that a pull in each direction leaves both peers with the
  holdings that the in-process exchange (`syncBoth`) gives. It runs with signed loose deltas,
  with a bundle whose members have no signature, with a partial answer, with a lost cursor and
  with a duplicate transfer.
- **Refusal cases.** A transport that returns a forged id, an origin it did not verify, or an
  empty answer for a failed call fails the suite (TR-2, TR-3, TR-5).
- **Bridge cases.** A bridge runs the cases that apply to its class. A carried-delta bridge runs
  the whole loopback suite over its foreign storage. An attested bridge runs a case that proves
  TR-11: a foreign record that names another author produces a delta authored by the bridge.
- The wire shapes of a native binding get vectors in `vectors/transport/` when the binding is
  specified. The v0 HTTP shapes of erratum F5 are the first.

## 7. What waits for step 7

This proposal does not define, and no stage below builds:

- the signed message envelope, and with it any `authenticated` origin;
- a set digest and sublinear reconciliation;
- the publish-side closure audit;
- discovery and locators.

Step 7 begins after the store arc (AGENTS.md). The interface of §3 has a place for each: `origin`,
`reconcile` and the link address.

## 8. Stages

| Stage | Change |
|---|---|
| T1 | The interface of §3 in `peer`. An in-process transport. The v0 HTTP binding moves behind the interface, with no change on the wire. |
| T2 | The loopback suite and the refusal cases of §6, in both witnesses. |
| T3 | A first bridge, outside this repository, runs the suite for its class. Its findings can change §3 to §5 before this proposal is promoted. |

T1 comes after SPEC-19 stage C, so that a transport is a real package beside `peer`.

## 9. Open questions

These need an answer from someone who knows the foreign protocol. The AT Protocol is the first
candidate, and the examples use it.

1. **Identity.** A peer is one key. An AT Protocol account is a DID whose keys rotate. Under
   §5.1, which evidence binds an author key to a DID: a record in the account's repository that
   names the key, a delta signed by the key that names the DID, or both? What happens to old
   deltas when the DID's keys rotate? (The delta's own key does not rotate. Only the binding
   evidence changes.)
2. **The carried form.** One record per delta, or one record per bundle? Is the record key the
   delta id? What do the record size limit and the write rate limit allow? Does the record hold
   the JSON form of erratum F5 or the canonical bytes?
3. **The commit signature.** An AT Protocol repository commit is signed by the account's key and
   covers every record through the repository tree. Could a verified commit and a record's proof
   count as a covering signature, as a signed manifest does? That would be a change to SPEC-1
   and SPEC-6, not to this proposal. TR-11 says no until such a change is specified. Is the
   change worth its cost?
4. **Polling and the event stream.** A pull of whole repositories is the truth. The event stream
   is a hint source (TR-8). Is that division right, or does the stream carry enough to be a
   cursor in its own right?
5. **Deletion.** TR-12 treats a deleted carrier record as a withdrawn offer. A person who
   deletes a record on a social protocol may expect more: that readers forget it. Is that an
   erasure request, and who may make it?
6. **Writes.** `serve` is defined for native transports. For a bridge, publishing means writing
   records into a foreign account that the host controls. Is that a second operation of the
   interface, or a separate tool?
