# 15 · Evaluation identity and offline replay

**Accepted · Generation 2, profile preview.1.** A lab publishes a result. Its repository
changes and later goes offline. Can a colleague still recover the decision and challenge
one rule? Which part of the record changes if another observer confirms the same evidence?

This chapter fixes two identities for a successful run. The **evaluation** commits
to the bound question and the inputs actually used, independently of the answer
reported. **Replay** pairs that commitment with the resulting Basis. A disagreement
on the same evaluation is therefore visible. The [worked cases](../../vectors/alg2/replay.md)
include a read with signed coverage. Carriage of these objects is a separate contract.

## 1. The evaluation

Use [chapter 02 §1](02-assertion-bytes.md#1-byte-vocabulary). Each diagram denotes
one exact array. A sequence is an array. Digests, Refs and Keys use 32-octet Bstr.
Hash each complete item once with SHA-256. Compare actual bytes when available.
Unequal objects at a shared digest cannot be substituted for each other.

    ["rhizomatic.evaluation", 2, "preview.1", invocation, revisions, context,
     requests, authentications]

**Invocation** is the [root invocation digest](13-invocations.md#1-the-root).
Retain the item it names. Its root pin fixes the transitive program closure.
Keep every selected publication under its exact Ref. Require even unused imports
and publication selections. Actual child arguments, selections and call sites
follow from this invocation and the recorded responses.

**Revisions** is a sequence of [name, revision] in strictly increasing
[Text order](01-values.md#1-types-and-comparison). Use every distinct component
name exactly once throughout the resolved bindings, including unused slots,
undemanded restrictions and derived components. Revision is the nonempty Bstr
under its source authority. Enforce inheritance and single meanings under
[chapter 13 §2](13-invocations.md#2-source-choices). Distinct names at equal
coordinates have separate entries. Source and union aliases have none.

**Context** is one [embedded pair](05-typed-bytes.md#1-one-value) for a named
record. It contains the caller's additional fixed verification inputs. The profile
already fixes the proof rules. The invocation fixes what was authorized at every
declared site, including combinations, narrowing and flows. A successful evaluation
requires every such permission. The request records below fix the actual trusted
keys and observation pins. Use the empty record when those choices are direct and
no further inputs were relied upon.

If the caller relies on additional premises, fix the field names, types, meanings
and values independently of the result. Retain the exact declarations and evidence
relied upon, for example an extra proof of authorship of a selected publication or
an externally established grant. Represent such evidence by its complete typed
value, using Bytes for an exact document. A field name alone fixes no meaning.
For every field, put its exact declaration in the record as Bytes, or identify it
there by an authority and an identifier which that authority must never reassign.
A changed record changes the evaluation.
Keep unrelated files, host settings, credentials and private signing material out.
The record travels as data. No field adds an instruction, makes a policy executable,
changes the profile's verification rules or grants permission.

The recipient must establish the meaning and acceptability of these premises
independently. An application-specific premise can prevent a stranger from verifying
a run. An unsupported or undisclosed premise cannot be replaced by an empty record.
A caller needing a portable computation of a policy must pin it in the program and
make its inputs explicit under [chapter 09](09-programs.md).

## 2. The evidence used

Requests is a sequence with one entry per distinct demanded triple, in the exact
[chapter 14 table order](14-basis.md#2-the-request-table).

    [name, index, key, strict, authorities]
    authorities entry = [issuer, observer, observationRef]

Take name, index and key from the triple. Strict is Boolean true if at least one
logical use requires rows, false for probes alone. Reconstruct the complete
[question q](06-receipts.md#1-request-bytes) from the component, revision,
invocation clock, index and key. Keep even a request returning zero rows. A query
with no keys contributes no entry.

Authorities is a nonempty sequence in strictly increasing unsigned issuer Key order.
For each accepted issuer Key use its pinned observer Key and exact observation Ref,
including established silence. Use [chapter 06](06-receipts.md) with no ambient
lookup. The observation binds every receipt Ref, and each receipt binds the exact q,
qualification and disposition, including the digest for a complete response.
In a success, each issuer is silent or supplies the one agreed statement and at
least one issuer speaks. A receipt cannot replace an observation of the issuer.

**Authentications** is the sequence of all distinct accepted author proofs of the
demanded observation bodies and their listed receipts. Each entry is a Bstr
containing one complete 167-octet [chapter 03 proof](03-proofs.md#1-the-evidence-record).
Sort strictly by unsigned lexicographic order of those 167 octets. Use one set
across the evaluation. A proof carries its own Ref and signer. Include every
distinct valid proof under that body's claimed author among the coverage evidence
fixed for this evaluation, even when one would suffice. Duplicate deliveries,
invalid proofs and co-signatures add nothing. Proofs in a proof-index response
stay in their own rows. An item in another role does not implicitly become
authentication evidence.

**Strict rows.** Retain the entire canonical [typed response](05-typed-bytes.md#3-commitments-to-rows)
at the agreed digest for each strict entry. An empty set requires its typed bytes.
For a probe alone retain only its coverage evidence, even if the corresponding
rows are locally available. For every strict row retain the canonical body at
the value's ref. A Proof row also contains its own exact proof. Check both in the
component that supplied the row. Reuse of physical bytes cannot confer membership
in another component. Retain no body merely because a pointer targets it.

These references close without consulting an answer, Basis or Replay digest.
An observation commits to the receipt set. Each complete receipt commits to the
response. Its typed rows identify the required bodies and proofs. A Ref or a
program pin in ordinary user data creates no additional demand. Files can share
objects or reconstruct a standalone response from a supplied pair. Require the
same canonical bytes whichever route supplies them.

## 3. The Replay observation

    ["rhizomatic.replay", 2, "preview.1", evaluation, basis]

Use the evaluation digest of §1 and the [Basis digest](14-basis.md#1-one-observation)
for this run. Keep both named items and everything required in §§1–2. An identifier
alone cannot provide a Replay observation. Project through Basis to obtain the weaker
observations. Retain the originally requested level even if the holder also preserved
the full record. Do not claim a stronger level when its inputs were never retained.

Use these forms for successful runs with [portable evidence](06-receipts.md).
A local reader without that evidence can still report a weaker observation.
Neither form identifies a failed attempt. A semantic refusal at Replay has exactly
the [chapter 12 refusal bytes](12-result-bytes.md#1-result-content), even if
an authorized diagnostic retains additional information. An interruption supplies
no result. A missing file during a later check cannot rewrite the original outcome.

With unambiguous commitments, equal successful Replay observations under
[chapter 10 §3](10-observations.md#3-what-replay-adds) give identical items. The
invocation fixes the choices, the evaluation adds the complete vector of revisions,
verification inputs, demands and evidence, and Basis supplies the graph and outputs.
Conversely identical items with their exact referenced contents recover all those
facts. Exclude delivery routes, ordering, cache state, unrequested objects and proof
duplicates. Recording an evaluation or signing a report occurs outside the recorded
run. Do not insert that report into the snapshot it describes.

## 4. What a recipient checks

1. Establish which claim is being checked. Require the expected Replay digest to
   identify a particular prior report. A self-consistent package alone cannot prove
   who made it, when it was made or that it was the package originally issued.
2. Resolve each required item under its expected identity. Check the invocation
   and its programs, publications, revisions and context. Establish independently
   the accepted authority for the bindings, the premises, issuer sets and pins
   under [chapter 06 §3](06-receipts.md#3-what-the-recipient-must-know).
   The recipient must also have permission to run the closure and use the inputs.
   Evidence about a prior permission cannot grant present access.
3. Repeat the invocation with the recorded inputs only. Follow [chapter 09](09-programs.md)
   for validation, demand and order. At each demand require the exact component
   entry and complete q. Verify the pinned coverage bodies and their proofs, then
   check the responses and consistency under [chapter 04](04-coverage.md).
   Never use strict rows to answer a probe. Never feed the claimed outputs into
   the calculation. A missing item is no license to fetch a replacement, change
   the trusted roster or silently use a later snapshot.
4. Require success. Reconstruct the invocation, evaluation, Basis and Replay items
   and compare all four byte for byte with the claims. Check the exact demand set,
   each strict flag and every retained authentication. Extra entries inside the
   claimed items defeat the check. Unrelated objects alongside those items do not
   enter the fixed inputs. Report verification only on full agreement.

Keep failure to establish the prior claim separate from the outcome of any new
evaluation. For example, losing the sole author proof of a required receipt leaves
the claim unverified. If the recipient attempts the read with that incomplete
evidence, it refuses `incomplete` at the read in the absence of a higher priority
fault. Losing one of two accepted proofs can still allow a successful new read.
It cannot reproduce the old Replay. A materially different result with the same
verified inputs requires investigation even when the final Answer agrees.

A fork or new selection gets its own invocation. It may reuse evidence only under
the independently authorized bindings and exact covered requests. If it now needs
rows where the prior run only probed, a commitment alone cannot supply them.
A recipient may supply additional authorized evidence for a new evaluation.
Report it separately.

## 5. Standalone checks and bounds

Use these steps in order for either form.

1. Apply [chapter 02 limits](02-assertion-bytes.md#4-acceptance-and-cost).
   Require one complete restricted CBOR array consuming the input with the expected
   literal domain first. Otherwise give `invalid-encoding`.
2. Require integer 2 and Text "preview.1" next. Missing, mistyped or different
   values give `unsupported`.
3. Require the exact shapes, types, lengths, nonempty fields and strict orders above.
   Require each request name to occur in revisions, valid index and key pairs,
   and chapter 03 §3 steps 2–3 proof framing, profile and field lengths only.
   Defer proof matching and validity, correspondence to bindings, actual demands,
   context meaning, authority and resolution of all commitments. A violation gives
   `invalid-evaluation` or `invalid-replay` in the respective domain.
4. Require equality to any supplied expected digest or give `address-mismatch`.

Decoding either item confers no execution permission. Charge bytes, sorts, validation,
hashing, verification, program and type expansion, all requests and the cost of the
repeated calculation. Bound work before expanding any shared structure. Resolve
only named dependencies. Evidence size can exceed output size substantially, even
for an empty answer. Never truncate evidence and attest to a complete replay.
