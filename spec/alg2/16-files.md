# 16 · File exchange

**Accepted · Generation 2, profile preview.1.** One reader sends a signed claim.
Another sends the evidence behind a decision. The recipient can combine the
deliveries, keep the original identities and check an authorized replay offline.

This chapter defines a file and two export operations. It adds no assertion
type or execution instruction. The [examples](../../vectors/alg2/files.md)
use the signed bodies and runs from earlier chapters. Repository records,
incremental synchronization and publication evidence are separate contracts.

## 1. One file

Use [chapter 02 §1](02-assertion-bytes.md#1-byte-vocabulary). The complete file
is one array

    ["rhizomatic.file", 2, "preview.1", items]

Items is an array of nonempty Bstr. Each holds one member's exact standalone
bytes. Order members strictly by those bytes, comparing unsigned octets from
the beginning, proper prefix first. Exclude the enclosing Bstr header from
comparison. Neither the member's length nor its digest is the primary sort
key. The empty array is permitted.

To write a set, collapse byte-identical copies, sort and encode. To identify
the file, hash the entire encoding once with SHA-256. A file digest identifies
the set as transmitted. Adding a proof changes the file digest while preserving
the assertion Ref. There is no file signer, default author, execution root,
source revision or implied request for every record. A filename conveys none
of these.

Check the envelope in this order.

1. Apply [chapter 02 limits](02-assertion-bytes.md#4-acceptance-and-cost). Require
   exactly one restricted CBOR array consuming the input with the literal file
   domain first. Otherwise give `invalid-encoding`.
2. Require integer 2 and Text "preview.1" next. Missing, mistyped or different
   values give `unsupported`.
3. Require exactly four fields and the items shape and strict order above.
   Otherwise give `invalid-file`. Never normalize on receipt.
4. If given an expected file digest, require equality or give `address-mismatch`.

The Bstr contents are opaque to these four steps. No prefix of a failed or
interrupted file counts as a received set. A separate delivery can supply
the same member independently. A shorter, well-formed file can be a valid
different set. Detect substitution with an independently supplied commitment.

## 2. Members

Check members independently after accepting the envelope. For each member,
require a single complete chapter 02 §1 item, an array with a recognized
first item in the table below. Otherwise give `invalid-encoding` for that
member. Next require integer 2 and Text "preview.1" or give `unsupported`.
Then use the specified standalone check with no expected address.

| Literal domain | Check |
|---|---|
| rhizomatic.assertion | [Body](02-assertion-bytes.md#4-acceptance-and-cost) |
| rhizomatic.signature | [Proof](03-proofs.md#3-checking-one-proof-against-a-body) steps 2–3 through field lengths only |
| rhizomatic.value | [Typed value](05-typed-bytes.md#4-conformance) |
| rhizomatic.request | [Request](06-receipts.md#4-checking-portable-evidence) |
| rhizomatic.program | [Standalone program](11-program-bytes.md#6-acceptance-and-cost) |
| rhizomatic.result, rhizomatic.support | [Result or comparison](12-result-bytes.md) |
| rhizomatic.invocation, rhizomatic.call | [Invocation or entered call](13-invocations.md#4-checking-an-identity) |
| rhizomatic.basis | [Basis](14-basis.md#4-standalone-checks-and-cost) |
| rhizomatic.evaluation, rhizomatic.replay | [Evaluation or Replay](15-replay.md#5-standalone-checks-and-bounds) |

The signing input and a nested file are outside this list. Never descend
into an arbitrary Bstr. A receipt, observation or program publication enters
as an assertion. Its additional role is checked only when requested.

On inspection return one outcome per member in file order, acceptance under
its domain or the member refusal. Keep each position and its original bytes
distinct. An envelope can pass with refused members. No refused member enters
holdings as an accepted object or establishes absence. Never certify a complete
source import by silently dropping one. A conforming export uses only members
that pass these standalone checks. If a selection contains a refused member,
that export is unavailable. Never omit the member to produce it.
A host limit can interrupt inspection.
Report no completed inspection from partial work.

A detached proof can travel alone. Standalone acceptance establishes its
shape only. Check [chapter 03](03-proofs.md) against the body at the claimed
Ref before counting any signer. An unavailable body leaves verification
pending. A known conflict at the Ref prevents choosing a body. An invalid
signature supplies no support. A body carried without a proof retains its
claimed author and has no verified signer from that delivery.

**Resolution.** To supply an object at a required pin, look up SHA-256 of
the exact member bytes before checking the expected domain. A digest can locate
a malformed item. It cannot establish its role. Use the complete bytes for proof
identity. A digest lookup must retain
unequal candidates and refuse to resolve a collision by arrival order. Apply
[chapter 01 §4](01-values.md#4-body-identity-and-evidence) to conflicting bodies.
For a supplied program table or a demanded commitment, retain original
candidates even when individual inspection failed. Apply the consuming
chapter's framing, validation, nonuniqueness and refusal order to the
original inputs. For example a well-framed program with an unknown operation
at its expected pin fails at the instruction under chapter 11. Dropping it
would wrongly move the fault to the import. A file cannot associate arbitrary
bytes with a different pin by naming them in a directory.

## 3. Export one signed claim

Supply an accepted body and an explicit finite selection of detached proofs.
Use the body and only the selected proof records as members. Require every
selected proof to verify against this body and at least one to verify under
its claimed author. If either condition fails, this export is unavailable.
Keep distinct signatures even under the same key. No delivery signature or
re-signing of the body is required.

To check a signed claim in a received set, establish the expected Ref and
resolve the body. Verify the supplied proofs naming that Ref. Report the
verified signer set and whether it includes the claimed author. A valid
additional co-signature never substitutes for the author's proof. An invalid
extra proof cannot remove a valid one. To check an exact export, also compare
against its independently fixed member selection or file digest. Authorship
alone cannot show that another proof was withheld.

Ordinary file exchange also permits unsigned bodies, proof-only delivery,
several claims or an empty set. Fork by selecting members. Combine by exact
set union. Equal copies contribute once, independent of delivery order.
For accepted bodies and evidence these operations implement the
[holdings laws](01-values.md#4-body-identity-and-evidence). Combining two
files does not union the coverage of two snapshots. A newly established
source containing both a body and proof may verify them together. Reading
the original components through a union slot preserves the original proof
boundaries. Removing a local member changes no previously issued assertion,
sends no withdrawal and cannot recall a copy held by someone else.

## 4. Export one successful Replay

Start with one established [Replay observation](15-replay.md#3-the-replay-observation).
The exact export is the set below. Include each distinct member once.

1. The Replay item and the exact evaluation, Basis and root invocation it names.
2. Every standalone program in the pinned closure, including unused imports.
   Include the program even when a selected publication also contains it.
   Include every selected publication body.
3. Every demanded observation assertion, including established silence, and
   every receipt assertion in its pinned membership.
4. The body at each strict row's value.ref, including bodies required by Proof
   rows. Include no target body solely because a pointer names it.

The evaluation already carries the additional verification premises and
coverage proofs. The Basis carries each strict response pair, including
proof identities. Recover standalone typed responses using the chapter 05
prefix. Never add separate copies of these embedded inputs solely for that
role. The exact export excludes separate calls, questions, intermediate
relations, output projections, unselected publications and unrelated objects.
If any necessary member or permission to disclose it is missing, the exact
export is unavailable. Do not claim a reduced set is that export.

**Checking a replay from files.** The recipient chooses the expected Replay
digest independently. Use only the supplied member set and separately established
authority as in [chapter 15 §4](15-replay.md#4-what-a-recipient-checks). Resolve
the specified standalone members. Require the complete standalone program
closure even when an assertion happens to contain matching bytes. Keep
embedded inputs in their declared roles. In particular a loose signature
cannot repair the recorded authentication set. Never let a selected file,
a sole program or an embedded publication initiate execution.

Additional unrelated members cannot invalidate an otherwise verified replay.
A subset that lacks a required member leaves the prior claim unverified from
that subset. A second file can supply the missing exact member. In both cases
distinguish verifying a Replay from matching the **exact export**. For the
latter also require §1 set equality with the specified export. A different
file digest can preserve Replay identity. Agreement with the file digest
alone establishes neither truth nor authority.

A reader may send an authorized chapter 12 result, comparison or chapter 14
Basis as a member without a Replay. Apply the relevant checks only at the
level supplied. Do not infer permission to disclose dependencies from
permission to disclose an answer.

## 5. Bounds and uniqueness

Explicit file intake or export is a batch operation on the supplied members.
Charge every byte, member, comparison, admission, index entry and requested
verification. Bound lengths and counts against the remaining input before
allocation. For n members an encoder can use O(n log n) comparisons, charging
the octets examined. A decoder can check adjacent members in a single pass.
No file operation requires scanning unrelated holdings. Build bounded lookup
routes during intake before offering indexed reads. Never rescan the whole
file as a fallback on an online request.

The envelope has one spelling per finite member set within the size limit.
The signed export fixes its selection. For Replay, pins and the recorded
component responses fix the required members. Sorting and duplicate removal
leave one spelling independent of physical sharing. Neither operation claims
the smallest possible transfer. A future carrier can reuse exact objects
without adopting this envelope.
