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
| transfer | What a transport hands to a peer: loose deltas, or one bundle (a signed manifest and its members), with an origin. A transfer supplies candidates. The receiving peer selects its admission path and supplies everything else (TR-1). |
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
| `reconcile` | `have-list` (the SPEC-6 F2 exchange), `cursor`, or `none` (each poll starts from the beginning) |
| `serve` | `true` if it can answer pulls for this peer's offered lens |
| `hints` | `true` if it can deliver hints |

**pull(link, since).** Ask the remote for what this peer lacks. `since` is a cursor, a list of
held ids, or nothing, as `reconcile` says. The answer is:

- `transfers`: zero or more transfers;
- `complete`: `true` if the remote answered the whole request, `false` if the answer is partial;
- `next`: a cursor for the next pull, when `reconcile` is `cursor`;
- `retryAfter`: a minimum delay in milliseconds from receipt, if the remote asked. Scheduled pulls
  and pulls that a hint triggers both obey it.
- `decodeRejections`: the count of entries or bundles that the transport rejected while it
  decoded the answer. The v0 HTTP receipt adds this count to the receiver's admission rejections.

**serve(offer).** A native transport that declares `serve` accepts a function from the peer:
given the requester's `since`, it returns the offered deltas that the requester lacks, already
divided into bundles and loose deltas as SPEC-6 §3 requires. The transport carries the answer.
It does not compute it.

**watch(link, onHint).** A transport that declares `hints` calls `onHint` when the remote may
hold something new. The peer then pulls.

## 4. Rules

**TR-1. A transport never admits.** Everything that a transport returns is untrusted input. A
transport has no path to the store or the reactor. A transfer supplies candidates and their
origin. The receiving peer selects its admission path, and the receiving host supplies the rest:

- For durable receipt: a finite arrival time from its trusted clock, `individual` mode, the
  ordinary capacity, the ordered guards, the policy state and the erasure classifier.
- A local append uses `local` origin and `atomic` mode. A transport never supplies either.
- For effective erasure candidates: the target bindings, the authorization, the target budget,
  the advance-refusal cap and the local storage-surface facts. The receiver submits orders and
  ordinary candidates that were offered together as one call.

T1 supports bundles at the v0 `Peer` receiver. A durable receiver that takes signed loose deltas
reports a bundle as unsupported before it changes state. It never flattens the bundle, and it
never falls back to reactor ingest.

**TR-2. Ids are recomputed.** A transport does not supply delta ids. The peer computes each id
from the canonical bytes on receipt (erratum F5).

**TR-3. Origin is honest.** A transport reports `authenticated` and a `PeerId` only when it
verified a signature by that peer's key over the message that carried the transfer (SPEC-6 §4).
In every other case it reports `unattributed`. The v0 HTTP binding reports `unattributed` until
step 7 defines the signed envelope.

Through stage T3 the receiving host accepts only `unattributed` on transport input. It refuses
`local` and an authenticated peer there before admission, on loopback too. A capability
declaration, a delta signature, a manifest signature and a foreign repository proof confer no
sender identity. Step 7 owns any later interface for an authenticated origin.

**TR-4. A transport reports no removal.** A delta set only grows. A pull that does not return a
delta says nothing about that delta. A remote that stops offering a delta has changed its offer.
It has not negated the delta, and the receiver keeps what it holds. Negation is a delta
(SPEC-1). Erasure is the erasure protocol. Neither is a transport event.

**TR-5. Partial is stated.** A successful pull that returns a partial enumeration sets
`complete: false`. F5 has no partial response: invalid response framing, a timeout, or an
exceeded call limit fails the F5 pull, and it returns no transfers and no checkpoint.
A peer never treats a partial pull as a full one. A transport does not hide a failed page, a
timeout or a rate limit behind an empty answer.

**TR-6. A cursor never skips.** `next` resumes after a contiguous prefix of complete transfers
for this receiving peer, link, remote and selection. It may come with a partial answer only when
resumption covers every omitted transfer. The host saves `next` after the durable admission
outcomes for that prefix, and it keeps a retry path for deferred candidates. A crash may cause a
replay. A conflict or an uncertain commit requires recovery before the cursor advances. A gap, an
expired cursor or a changed selection restarts reconciliation from the beginning, which may take
several bounded calls. `complete` describes the requested enumeration. It certifies neither
admission nor possession of every member of a manifest.

**TR-7. The sender fixes the units.** Admission decides over the candidates that arrive
together: quotas, dependency pruning, guards and arrival ordinals all read the unit. So the
sender's offer fixes each transfer boundary. For F5, the `loose` array of one response is one
loose transfer, and each element of `bundles` is one bundle. The receiver follows the F5 order:
bundles, then loose. A transport keeps those units whole across decoding, pagination and retry,
and it finishes a unit before it hands the unit over. A retried appearance is verified again. An
id that is already admitted earns no second arrival and no second quota charge. Separate
transfers may produce different decisions in different orders.

**TR-8. Hints are not facts.** A hint triggers a pull. Polling continues without hints, so a
transport that loses hints is slow, not wrong. How far a peer catches up depends on what the
binding can offer under its reconciliation rule. One limit exists today: F5 subtracts a manifest
that the requester already holds before it partitions, so an unsigned member that only that manifest covers
stays withheld on every identical poll.

**TR-9. Limits are the transport's duty.** A transport bounds the size of one answer and the
time of one call. It obeys the remote's request to wait (`retryAfter`). It never retries without
a bound.

**TR-10. A transport is its own package.** `peer` owns the host interface and the conformance
runner. Each transport implementation ships in a package beside `peer` (SPEC-19 PK-9). It may
import tiers 1 to 3. No package in tiers 1 to 4 imports it. The host supplies the implementation.
T1 keeps the aggregate's present HTTP exports and the F5 wire shape.

## 5. Bridges

A bridge reads a system that does not hold Rhizomatic peers. The difficulty is the signature
boundary of SPEC-6 §3: a delta crosses into a peer only with a verifying author signature, or
under a signed manifest. A foreign record usually has neither. A bridge resolves this in one of
two honest ways. The two classes apply to each inbound output, not to a whole bridge: one bridge
may produce both.

### 5.1 Carried deltas

The foreign system stores Rhizomatic deltas as opaque content. Carried output keeps the existing
claims, the pointer order, the detached signature if present, and the signed manifest that
accompanies any member without a signature. Foreign storage may use several records to carry one
unit. The adapter declares how it rebuilds the unit and how it detects an incomplete read. The
foreign system is storage and delivery. A reader of carried deltas can be pull-only.

- A delta signature identifies its signing key. A manifest signature identifies the signer of
  the grouping claim. The foreign account that stores the record is the carrier, not the author.
- Attribution to a foreign account requires separate evidence that binds the account to the key.
- Any assertion that the adapter adds or translates is newly authored testimony (§5.2).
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
- When the foreign record changes or disappears, the bridge may author a correction that names
  its own earlier attestation. That is one author correcting its own claim. A failed or
  incomplete read cannot establish a deletion.

An attesting adapter does not sign. It supplies an observation to an authoring operation that the
host owns. The host builds a distinct, versioned testimony claim, signs it, and submits it as a
local append. The signed claim names the source system, the account, the record, the revision or
content digest, the observation time, and which source evidence was verified.

- Foreign content is quoted data. It cannot choose the outer claim's author, roles or operation.
  A foreign record that is shaped like a delegation, a negation or an erasure order produces one
  testimony delta and no other effect.
- A retry of the same observation reuses its original signed delta, after a restart too. The
  same revision observed twice does not make two deltas.

### 5.3 What a bridge must not do

**TR-11. No borrowed authorship.** A bridge never presents a foreign account as the author of a
delta. A delta signature identifies a key. Only separate binding evidence, stated in deltas
(SPEC-14), connects a key to a foreign account, and a reader decides whether to accept it. A signature that the foreign system made over its own container (a repository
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
  and two in-process peers, it runs each case below. `syncBoth` is the holdings oracle for
  complete v0 exchanges with the same lens and the same admission predicate. Each durable case
  states its own expected receipt, holdings, arrivals and quota.
- **Unit cases.** A manifest that cites A and B, with only A supplied on purpose: the receiver's
  completeness policy decides. A declared delivery of two members that is interrupted after A:
  it cannot be submitted as the original unit. Where a binding cannot establish what the sender
  supplied, it makes no claim that a bundle is complete. Manifest coverage never establishes an
  individual member's signature.
- **Refusal cases.** A forged id is refused at the decoder, and ids are recomputed from the
  canonical claims (TR-2). A repeated appearance of a forged delta is tested before
  deduplication. Each disallowed origin (`local`, an authenticated peer) is injected, and the
  holdings and arrivals do not change (TR-3). A failed call never looks like an empty answer
  (TR-5).
- **F5 framing.** A valid F5 response has both arrays. Invalid framing, a timeout, or an answer
  over the byte or time limit of the call fails the call with no checkpoint. Once both
  top-level arrays are present, each malformed loose entry is one decode rejection, and the
  remaining loose entries are handed over together. Each malformed bundle is one decode
  rejection: a malformed manifest, a missing or non-array `members` field, or a malformed
  member. The other units continue.
- **Bridge cases.** A bridge runs the cases that apply to its class. A carried-delta bridge runs
  the receive cases that apply, against a populated fixture of the foreign store. An attested
  bridge runs two cases: a foreign record shaped like an erasure order, and one observation
  replayed. The result of each is one testimony delta, no refused target and one arrival.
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
| T1 | The interface of §3 in `peer`. An in-process transport. The v0 HTTP binding moves behind the interface, with no change on the wire. Both declare `native`, `unattributed`, `have-list`, `serve: true`, `hints: false`. The host configures the serving endpoint and receives a handle that closes it. The requester supplies its full sorted list of held ids. The offering peer applies its lens to what it is authorized to serve and performs the F5 partition. The transport encodes that answer. |
| T2 | The loopback suite and the refusal cases of §6, in both witnesses. |
| T3 | A first bridge, outside this repository, runs the suite for its class. Its findings can change §3 to §5 before this proposal is promoted. |

T1 comes after SPEC-19 stage C, so that a transport is a real package beside `peer`.

## 9. Open questions

These need an answer from someone who knows the foreign protocol. The AT Protocol is the first
candidate, and the examples use it. Each question carries the first reviewer's opinion (Astra,
2026-11-30). An opinion is a starting point, not a decision.

1. **Identity.** A peer is one key. An AT Protocol account is a DID whose keys rotate. Under
   §5.1, which evidence binds an author key to a DID: a record in the account's repository that
   names the key, a delta signed by the key that names the DID, or both? What happens to old
   deltas when the DID's keys rotate? (The delta's own key does not rotate. Only the binding
   evidence changes.)
   *Opinion: require evidence in both directions, pinned to a repository revision and signed by
   the Rhizomatic key. A rotation changes the evidence for later acts only.*
2. **The carried form.** One record per delta, or one record per bundle? Is the record key the
   delta id? What do the record size limit and the write rate limit allow? Does the record hold
   the JSON form of erratum F5 or the canonical bytes?
   *Opinion: one record per delta, keyed by the recomputed delta id, holding the canonical claims
   bytes and the optional detached signature. Rebuild bundles before delivery.*
3. **The commit signature.** An AT Protocol repository commit is signed by the account's key and
   covers every record through the repository tree. Could a verified commit and a record's proof
   count as a covering signature, as a signed manifest does? That would be a change to SPEC-1
   and SPEC-6, not to this proposal. TR-11 says no until such a change is specified. Is the
   change worth its cost?
   *Opinion: no. Keep the commit as evidence that the repository held those bytes at that
   revision. That strengthens testimony without changing what an author signed.*
4. **Polling and the event stream.** A pull of whole repositories is the truth. The event stream
   is a hint source (TR-8). Is that division right, or does the stream carry enough to be a
   cursor in its own right?
   *Opinion: start with hints. A verified stream can support a cursor later, when the bridge
   checks revision continuity per account, detects gaps and reads the affected repository again.*
5. **Deletion.** TR-12 treats a deleted carrier record as a withdrawn offer. A person who
   deletes a record on a social protocol may expect more: that readers forget it. Is that an
   erasure request, and who may make it?
   *Opinion: a verified foreign deletion withdraws the carrier record, or gives grounds to
   correct an attestation. Erasure needs a separately signed order from an authority that the
   receiving peer accepts.*
6. **Writes.** `serve` is defined for native transports. For a bridge, publishing means writing
   records into a foreign account that the host controls. Is that a second operation of the
   interface, or a separate tool?
   *Opinion: a separate publisher with explicit write authority for the foreign account. It reads
   the peer's authorized offer, so a pull-only bridge works with no publishing credentials.*
