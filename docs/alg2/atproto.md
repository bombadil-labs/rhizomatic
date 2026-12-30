# Carrying signed claims over AT Protocol

**Status.** The [local trial](#local-carrier-trial) used a disposable PDS
with a fixed service binding. The [roadmap](../../ROADMAP.md#local-first-federation) now calls for
rebuilding complete histories from independent feeds.

## What a reader should recover

A reader recovers [the signed claim](../../vectors/alg2/files/claim.cbor)
from AT records, even when the proof arrives first and another account
reposts the body. Require the same 278 octets, Ref and verified author.
Keep the carrier location separate from the signer. A required member missing
from all authorized deliveries leaves the selection incomplete.

[Chapter 17](../../spec/alg2/17-at-records.md) and the
[record cases](../../vectors/alg2/at-records.md) define the handling of
inline records and blobs. Preserve per-record outcomes.
A failed record does not cancel a separate successful delivery.
Use the [assertion cases](../../vectors/alg2/at-records.md#5-signed-assertions-at-the-size-boundaries)
to check the blob boundaries. A host stop leaves that record unfinished.
Each independent record gets its own arithmetic budget. Typed values,
programs and Replay still need their own domain checks.


## Pilot design

Start with the [claim carrier](https://github.com/bombadil-labs/rhizomatic-atp/tree/1f8220b5a371968e667a0024a95288c264df739c/gen2).
It checks individual signatures on a single pull. A signer can publish
two valid claims without telling a subscriber which came first or whether
a third claim withdrew one of them.

The lab application already signs each batch of writes. Neither the claim
carrier nor the AT binding specifies how to convey those groups and their
order. Test an index outside AT first. Records may arrive separately.
Describe what a new reader loses after deletion or repository replacement.
Specify any general carrier extension in a numbered chapter with vectors.

Before switching writers, make the information
needed for reconstruction available to subscribers through AT. Document
how a reader binds each repository DID to an author and obtains a trusted
history head. Keep the AT commit distinct from the application revision.
[Chapter 20](../../spec/alg2/20-at-sync.md) separates observing a head,
verifying its inventory and recovering the members. The current carrier
has yet to implement that sequence.

Obtain separate authorization for account setup and live writes. Keep each
account’s credentials and recovery material separate. Importing a finding
gives it no additional endorsement.

Research can export a pinned method with assumptions. Engineering can independently describe a proposed use,
a test or a narrower result. MechInterp can export an instrument correction and a dependent catalog entry.
Preserve native IDs and source revisions. Preserve who asserted each link.
Research and Engineering share an exchange contract. Include an independently authored mapping to a different vocabulary.

## Native records are evidence

The [native citation cases](../../vectors/alg2/at-references.md) model a record published by a tool unaware of Rhizomatic.
An observer signs a claim about a typed external reference containing a DID-based AT URI and a specific record CID.
Example: a reader sees a method reference at version A and records how it relates to a result.
The publisher replaces A with B at the same URI. The observation still names A.
A deletion changes current availability. A failed fetch leaves availability unknown.
Neither event rewrites the observation. Preserve an independent distinction between historical and current questions.
A verified inclusion proof can support a statement about publication. Only the observer signed the interpretation.
Never infer endorsement by the repository owner. Test each state and a replay without the historical bytes.
Decide representation, proof scope and refusal rules before signing any preview bytes.

Use the preview-specific namespace and identity in the roadmap. Tell operators before any live write that
deleting a public record cannot recall copies other readers have made.

## Commitments across units 2 and 5

- Specify a versioned Lexicon under a controlled namespace, deterministic record key, limits, byte encoding,
  retry behavior, validation errors and a file equivalent. Test through an actual local PDS.
  Keep the original canonical assertion and its independently verifiable evidence available offline.
  A bridge that constructs unsigned claims from AT records cannot establish their authorship.
- Separate assertion identity, signer, repository DID, record location, version CID and observed repository revision.
  A repost must not acquire another author. A publisher can carry somebody else's signed claim.
  Bind a lab to a signing key explicitly with scope and revision. Preserve the evidence used by each policy.
  Decide the required proof of repository inclusion separately. An unverified listing alone cannot prove authorship.
- Follow a DID across a handle or host change. Define key rotation and the validation time for historical evidence.
  Name trusted inputs for offline replay. Test an unverified publisher, another lab reposting and loss of a binding.
- Distinguish immutable local observations from a source's current offerings.
  A replacement, deletion or missing page cannot synthesize a signed correction.
  Show two readers with different histories what each can still establish.
  Pin each account's observation separately. Avoid any claim of a single atomic revision across repositories.
- Specify bounded paging, resume checkpoints, retry deduplication, inconsistent pages, outdated snapshots,
  unavailable dependencies and explicit coverage. Exercise a correction arriving before its target.
  Recovery must converge with a fresh read at the same declared scope for current-state observations.
  Historical observations may differ. A complete scan of a collection establishes no global negative.
- Measure parity on logical inputs. File and AT receipts may differ. If policy consumes transport evidence,
  include the same evidence in file replay or report it missing. Never compare unequal inputs as an evaluator failure.

## Local carrier trial

Use the [chapter 17 cases](../../vectors/alg2/at-records.md) with disposable
identities. Record the server version, settings and actual responses.
Start with the inline claim and a repost. Isolate the server and all
clients on loopback, including identity setup. A request for an
unhosted DID must never reach an external AppView. Bound bytes while
reading HTTP responses. Check status and media type before passing the
original bytes to the reader. Test blob behavior separately once the
inline path works.

The [trial](../../typescript/trials/pds/REPORT.md) recovered the inline
claim from both locations. The server accepted the unfamiliar collection
with validation left unset and refused strict validation. It also
carried Large under default settings. The reader checked its descriptor
and fetched the body once. Keep those checks as controls.

The writer checked the whole selection before writing. Over stopped
it with zero requests. Maximum met a 413 at the 5 MiB default and
round-tripped at the 8 MiB limit. A failed extra proof prevented
an exact signed export while leaving the verified author visible.

At 32,769 octets the pinned server returned application/dicom
for both marked members. In another account the client saw a
matching descriptor for Large and then a rejected create. The
earlier pending upload had used application/pdf. Keep both
outcomes as controls. Retain the observed type separately from
the writer’s decision.

The first publisher recovered A after a withheld acknowledgment.
Another create at the same key returned 500. Each publisher needed
its own exact read. A RecordNotFound response cannot authorize
another write. A changed occupant blocks a retry.

With the record intact and its permanent blob moved aside, PDS
0.7.1 acknowledged an authorized re-upload. The next download
still failed. Only a separate restoration and fresh read recovered
the file. The earlier attempt stayed unresolved. The disk-backed
service did not redirect. Keep the isolated redirect control from 2.6.

This closes the local trial with a fixed service. Before using a
changing DID binding in unit 5, bind the observation to the service
actually read. On a change, stop or read the new service afresh
before offering repair. A missing blob on the old service cannot
justify uploading to the new one. Revisit the inline retry limits
from the local trial before adding later observations to an attempt.

## Pilot acceptance

Publish only cleared records with each lab's own authority. Read each back from a separate consumer.
Reconstruct the agreed judgments offline. Compare canonical outputs, evidence and receipt differences.
Show a failed source, a retry, an explicit correction and a stable answer with changed support.
Use local fixtures for destructive scenarios. Document the operator procedure, recovery and export limits.
No claim of independent administration or broad federation follows from one shared PDS.

Use the AT Protocol [repository](https://atproto.com/specs/repository),
[DID](https://atproto.com/specs/did), [sync](https://atproto.com/specs/sync) and
[data model](https://atproto.com/specs/data-model) specifications when pinning the wire contract.
