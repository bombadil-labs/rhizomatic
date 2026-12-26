# 06 · Portable requests, receipts and observations

**Accepted · Generation 2, profile preview.1.** A source answers a question.
Another reader may trust different coverage authorities for the same question. This chapter
specifies what can travel unchanged, what the reader must pin, and how the recipient can check
that evidence offline. It gives one portable realization of [chapter 04](04-coverage.md).
Local indexes can answer the same logical requests without publishing anything.

The [worked example](../../vectors/alg2/receipts.md) starts with a body lookup. It binds the
question, the digest of the returned rows and an observation of the issuer's complete receipt set.
The evidence for each assertion uses chapters 01–03. No receipt or observation can select its
own trust rules.

## 1. Request bytes

Use [chapter 02's restricted CBOR](02-assertion-bytes.md#1-byte-vocabulary) throughout, including
inside the designated byte payloads below. A request q is one ten-item array.

    ["rhizomatic.request", 2, "preview.1", source, revision, boundary, cutoffs, at, index, key]

- source is the nonempty Entity byte payload naming the source authority. Revision and boundary
  are nonempty byte strings naming an immutable source revision and an authorization boundary
  under that authority. Compare each by exact bytes. Their meanings must be pinned by the
  binding. The authority must never reuse a coordinate for a different meaning. These names
  convey no permission. A private boundary must not be disclosed without authorization.
- cutoffs is an array of authored-time restrictions, intersected with the boundary. Each is
  [op, time, includeUntimed]. The integer op is 0 for less, 1 for less or equal, 2 for equal,
  3 for greater or equal and 4 for greater. Compare the authored time to the integer time in
  microseconds. For an absent authored time use the Boolean includeUntimed directly. Require
  every restriction to pass. Order distinct triples strictly by op, then mathematical time,
  then false before true. The empty array adds no restriction. Different sets of restrictions
  give different scopes even if equivalent on the rows in hand.
- at is null for history or the integer effective time in microseconds for a validity read.
  For the inventory qualification use the boundary before cutoffs and at.
- index is the exact lowercase Text name in [chapter 04 §2](04-coverage.md#2-the-exact-question).
  key is the [chapter 05 embedded pair](05-typed-bytes.md#1-one-value) for the exact named
  key record of that index. Include precisely the chosen constraint fields. The profile,
  index and key schema uniquely determine the complete result schema, so it has no second
  encoding within q.

In particular q excludes component names, trusted issuers, observation pins, requesting program,
transport and its credentials. Its identity is the canonical request bytes. Embed q as an array
wherever it appears below. Neither a byte string around it nor an abbreviated hash is permitted.

## 2. Two ordinary assertions

Each record below uses exactly the assertion body from chapter 02, with the indicated claimed
author, all three times absent and one pointer with no context. Its target is Bytes with media
"application/cbor" and contents equal to the encoding of the specified inner array. The pointer
role selects exactly one interpretation. There are no other fields or pointers. A producing
authority signs as author under [chapter 03](03-proofs.md). The proof is detached.

| Record | Role | Claimed author | Inner array |
|---|---|---|---|
| Receipt | rhizomatic.coverage | Issuer K | [q, qualification, answer] |
| Observation | rhizomatic.observation | Observer J | [q, K, observation, members] |

**Receipt.** A portable issuing authority is identified by one Key K. Qualification is the integer
0 for other-profiles-observed, 1 for none-observed or 2 for unknown. Answer is the 32-octet
[response digest](05-typed-bytes.md#3-commitments-to-rows) for complete, or null for unavailable.
There is no encoding for silence in a receipt. The fixed body makes each receipt tuple correspond
to one body. Additional signatures are separate authentication evidence for that same receipt.
The issuer may differ from the source authority.

**Observation.** K is the 32-octet Key of the issuer being observed. Observation is a nonempty
byte string identifying the observation of that issuer's statements under J, independent of
the revision in q. J must use a fresh identifier for a different observation of the same (q,K).
Members is the array of the 32-octet Ref payloads of **all** K's accepted receipts for q at this
observation, in strictly increasing Ref order. Retain contradictory receipts. An empty array
attests that K had issued none for q as of that observation. J must be authorized to establish
the complete set, including silence. Receiving no replies cannot justify signing an empty array.

The observation can use J = K when the caller accepts self-reporting. The observation can also
come from a separately trusted index. The trust decision is explicit in both cases. Neither
the source's authority over its records nor a valid signature alone grants this role.

## 3. What the recipient must know

For each demanded q the caller supplies the authorized source binding and its finite set of
accepted issuer keys. For each such K, the original observation pins a trusted observer key J
and the exact Ref of its observation assertion. Reuse the same pin on every demand for (q,K)
under this binding, including calls. Treat these as independent inputs to checking
the package. An authenticated record of a prior evaluation can provide them if the recipient
accepts the authority behind it. Merely sending the pins together with the package cannot
establish them. No ambient key lookup, latest observation or inferred issuer list is permitted.

A probe needs the observation bodies and their author proofs, plus the receipt bodies and
their author proofs for every listed member. A strict read also needs the response and its
row evidence. At least one successful proof under the exact claimed key is required for
authentication. Additional authentications cannot add receipts. Preserve distinct evidence
when replaying an observation that includes it. A changed authentication set can preserve
receipt identity without preserving full replay equality.

Receipt checking ends at the pinned keys and supplied bodies. Do not recursively request coverage
of those proofs. A receipt and its observation describe an already fixed question. Publishing
them as data at a later revision does not insert them into the snapshot being described.

## 4. Checking portable evidence

Validate the program and source binding first under chapter 04. Construct q from that request
and the caller's declared scope. A package cannot widen the boundary or replace the expected q.

1. For each accepted issuer, locate the pinned observation body at its exact Ref. Require its
   claimed author to be the pinned J and verify its author proof. Check the exact observation
   form, including q, K and canonical member order.
2. Resolve every listed Ref to the corresponding canonical receipt body, require claimed author K,
   verify an author proof and check its exact receipt form and q. Retain one receipt per identity.
   A repeated delivery of a body or proof contributes nothing new. A repeated Ref inside a member
   array violates its strict order.
3. Establish the issuer's complete set only from this successfully checked observation and its
   members. A missing pin, missing or invalid required evidence, wrong issuer, mismatched request
   or unestablished observation gives `incomplete` for both operations. A co-signature cannot fill
   in for an author proof. A fully checked invalid extra proof supplies no authentication.
4. Apply the [coverage decision](04-coverage.md#4-deciding-a-request) to the union of established
   sets. An all-silent roster supplies no receipt. The receipt digests must agree before relying
   on any matching response. Check actual rows under chapter 04 for a strict read. Preserve its
   failure ordering, including `identity-conflict` for unequal encountered bodies at one address.

For either operation, check for identity conflicts at demanded observation and receipt addresses
as in chapter 01 §4. Include these bodies in the evaluation's comparison with other encountered
bodies. Check all demanded pins. Follow members only from a uniquely resolved, well-formed and
authenticated observation for the expected q and K, even if another pin or member fails.
An observed identity conflict takes precedence over `incomplete`. A probe never inspects result rows.

Only demanded observations and their listed members supply evidence of coverage for this evaluation.
A later receipt, even one signed by K for the same q, does not silently extend the pinned set.
An observer who omits a receipt can mislead a caller who trusts it. This scheme checks fidelity
to an observation and cannot establish the honesty of its author. A different observation can
be compared by evaluating with a new pin.

Apply chapter 02 §4 length and host limits to standalone requests. For decoding require one complete
chapter 02 §1 item consuming the entire input, an array with the literal request domain first.
Otherwise refuse `invalid-encoding`. Next require the generation and profile,
otherwise `unsupported`. Any remaining violation of §1 gives `invalid-request`. For receipt or
observation bodies, failure of their additional shape or payload requirements only prevents use
as that kind of evidence. An otherwise valid chapter 02 assertion keeps its identity and can still
be read as ordinary data. An implementation can return the underlying diagnostic alongside a
failed evidence check subject to the authorization boundary.

Charge each distinct issuer lookup, member, byte, signature, comparison and response check.
Read only the requested pins and members and the evidence required for the chosen operation.
A request can be large and is repeated in each distinct receipt body. Charge its expanded size.
An unavailable route or exceeded local limit cannot justify an observation of silence.
