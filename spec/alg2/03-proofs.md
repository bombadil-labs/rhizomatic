# 03 · Detached proofs and verified authorship

**Draft for independent review · Generation 2, profile preview.1.** A proof binds a signing key
to one assertion. Verification answers which keys signed the assertion. A reader still has to decide
what that evidence establishes. See the [worked proofs](../../vectors/alg2/proofs.md).

## 1. The evidence record

Use the exact byte vocabulary of [chapter 02 §1](02-assertion-bytes.md#1-byte-vocabulary).
A detached proof is one complete CBOR item with six fields in this order.

    ["rhizomatic.signature", 2, "preview.1", K, r, signature]

K is a 32-octet public key, r a 32-octet assertion Ref payload and signature a 64-octet Ed25519
signature. Each is a CBOR byte string. The complete item occupies 167 octets. It can travel separately
from the body. It contains no timestamp, principal, transport identity or policy.

The identity of a proof is its complete canonical byte sequence. A typed value representing this
identity is Bytes("application/cbor", sequence). This identity is distinct from r. Duplicate copies
of the same proof count once. Keep distinct verified proofs even when K and r coincide. An
implementation can index by a digest if it still checks exact equality.

## 2. Producing a proof

Start with one accepted assertion B and the key K of the signer. Recompute r from B using
[chapter 02](02-assertion-bytes.md). An operation requested as author signing must refuse
`author-mismatch` if K differs from the claimed author. A separate, explicit co-signing request
can use a different key. It leaves B unchanged.

Use pure Ed25519 [RFC 8032 §5.1.6](https://www.rfc-editor.org/rfc/rfc8032.html#section-5.1.6)
on the 97-octet message M defined by chapter 02 §3 for **this signer** K and r.
The signing operation has no context or prehash. The signing message uses the domain
"rhizomatic.proof". The six-field evidence record uses "rhizomatic.signature".
The signer must use the public key of the signing material. Emit only a proof that satisfies §3.
A signing failure produces no evidence. No signing material belongs in a proof or replay package.

## 3. Checking one proof against a body

The inputs are body bytes and one proposed proof item. Apply the following checks in order,
returning the first failure. No failure produces a verified proof.

1. Accept the body and recompute its Ref under chapter 02 §4 without an expected Ref. Preserve a
   refusal there. When resolving a body in a source, apply the conflict rule in chapter 01 first.
   A proof alone cannot establish that a requested body is available or unambiguous.
2. Require one complete item in the restricted vocabulary, an array with the signature domain first
   and no trailing bytes. Otherwise return `invalid-encoding`. Require the integer 2 and exact
   profile text in positions 1 and 2, counting from zero. Absent or different values give `unsupported`.
3. Require exactly six fields and the three byte strings of the lengths above. Otherwise return
   `invalid-proof`. Compare r to the recomputed Ref. A difference gives `address-mismatch`.
4. Reconstruct M from the accepted body and the proof's K. Apply the predicate below. Failure
   gives `invalid-proof`. Success returns the record (ref = r, signer = K, proof = proof identity).
   Independently compare K to the claimed author to determine whether this proof supports authorship.

### Exact verification predicate

Use the Ed25519 curve, base point G, subgroup order L, point encoding and decoding of
[RFC 8032 §5.1](https://www.rfc-editor.org/rfc/rfc8032.html#section-5.1). O denotes the identity
point. Square brackets around an integer denote scalar multiplication. Split signature into two
32-octet strings Rbytes and Sbytes. All of the following must hold.

- Read Sbytes as an unsigned little-endian integer S. Require S < L.
- Decode K and Rbytes to points A and R. Require successful decoding and exact byte equality after
  re-encoding each. Never repair an out-of-range coordinate or an invalid sign bit.
- Require A ≠ O and [L]A = O. Require R ≠ O and [L]R = O. These are integer multiples on the full
  curve. Reducing L modulo L before the subgroup check would make the check vacuous.
- Let h be the unsigned little-endian integer obtained from SHA-512 of the concatenation
  Rbytes, K, M, reduced modulo L. Require [S]G = R + [h]A.

This profile selects the direct equation in [RFC 8032 §5.1.7](https://www.rfc-editor.org/rfc/rfc8032.html#section-5.1.7)
and requires canonical nonidentity points in the prime-order subgroup. In particular it excludes
mixed-order keys. The choice deliberately tightens the archived rule. Ordinary public keys generated
as nonidentity multiples of G meet the subgroup requirement. With A in that subgroup the equation
also implies subgroup membership for R. An equivalent check may exploit that implication.
Implementations may use any library or grouping of checks that produces exactly the individual
decisions above. A group failure cannot invalidate an unrelated valid proof.

## 4. From proofs to an observation

At a fixed authorized snapshot, verify each supplied proof against the exact body in its component.
Only successes supply rows to the proof index. Retain a set of (ref, signer, proof) rows.
For a body at r, project the rows at r to distinct signer keys. Authorship is verified exactly
when that set contains the claimed author. A co-signature alone gives no such result. A trusted
binding between a key and a person, a lab or a role is a separate judgment.

A fully checked invalid proof supplies no row. It cannot remove an accepted proof or change the
body. A missing item promised by the source, an interrupted check or an unchecked remainder
cannot establish a complete result. A reader may conclude that there is no verified author
**in this scope** only with the available body and complete evidence for that question.
A read with insufficient coverage refuses `incomplete`. A local execution failure has no semantic
result. Coverage, source admission and proof verification are separate responsibilities.

A union of slot responses combines already verified rows. A body held solely in one component
and a detached proof held solely in another cannot produce a verified row that way. A newly
authorized snapshot containing both can verify them together. Record the changed scope and revision.

Neither a verified author nor a co-signer proves publication, authority, standing, truth, independence
of people or a historical signing time. Replaying the proof against the same bytes preserves the
cryptographic judgment. A later authorization or key-rotation policy may still reach another answer.

## 5. Cost and reuse

Charge body validation and hashing to the bytes and number sizes in chapter 02. Within one snapshot
a verified copy of those exact body bytes can serve many proof checks. Charge parsing to actual input
bytes, including malformed items. Each well-formed proof has fixed-size cryptographic inputs.
Count each distinct verification, the work to identify repeats and the space for all retained proofs.
Bound all work and memory, including rejection. Reuse of a verification requires the same profile,
exact body and exact proof. Recheck availability, scope and coverage for every new observation.
