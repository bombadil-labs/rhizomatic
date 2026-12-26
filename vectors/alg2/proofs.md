# Detached proof cases · preview.1

Use the [chapter 02 bodies A and B](assertion-bytes.md) and [chapter 03](../../spec/alg2/03-proofs.md).
Astra formed the messages from chapter 02 and obtained the signatures using OpenSSL pure Ed25519
with the public test fixtures in [RFC 8032 §7.1](https://www.rfc-editor.org/rfc/rfc8032.html#section-7.1).
K denotes test 1 and J denotes test 2. Both bodies claim K. These are published test identities.
The hex below omits no bytes. Ignore spaces and line breaks.

## Three positive proofs

P is the author proof for A, 167 octets. The first three items match the profile of A. The next
two identify K and the Ref of A. The last is the 64-octet signature.

```text
86 74 7268697a6f6d617469632e7369676e6174757265 02 69 707265766965772e31
5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
5820 e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655
5840 7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4
     bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206
```

Q is the author proof for B.

```text
86 74 7268697a6f6d617469632e7369676e6174757265 02 69 707265766965772e31
5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
5820 66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36
5840 8e05a96ba2c1ea74353b48af4af690eefbf840e70e708c1877bedbb1199c7de0
     ece15344be83dfba9ce272eafb1d8b791b572622514517be666816c6ca30be04
```

C is J's co-signature for A. Explicitly requesting author signing of A by J must instead give
`author-mismatch`. In the signing message replace K with J and keep the Ref of A.

```text
86 74 7268697a6f6d617469632e7369676e6174757265 02 69 707265766965772e31
5820 3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c
5820 e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655
5840 aff3b3f9c1570c06e4351f63409ca66f4c0729f17d1a5a588f92a5e0ba5a36f3
     61985db3d4e2e17acc8855c5a7157fb1ea9a7008d82c61216704158ac2538409
```

## Decisions for one proof

Apply each change independently. P, Q and C stand for their own complete byte identities.
For success, write the Ref by its body letter.

| Body | Proof | Expected |
|---|---|---|
| A | P | (A, K, P), author verified |
| B | Q | (B, K, Q), author verified |
| A | C | (A, J, C), author unverified with this proof alone |
| B | P | address-mismatch |
| A | Q with its Ref replaced by A's Ref | invalid-proof |
| A | P with K replaced by J | invalid-proof |
| A | P with one trailing 00 | invalid-encoding |
| A | P with generation 03 | unsupported |
| A | P with generation 03 and last octet missing | invalid-encoding |
| A | P with signature replaced by the empty byte string 40 including its header | invalid-proof |
| A | P with last octet changed from 06 to 07 | invalid-proof |
| A | P with Sbytes replaced by the little-endian encoding of L | invalid-proof |
| A | P with Rbytes replaced by the encoding of O | invalid-proof |
| A | P with K replaced by 32 zero octets | invalid-proof |
| A missing its last octet | P with generation 03 | invalid-encoding |

### Point checks in complete proofs

Fable derived these four verification inputs for body A. Start each from P, keeping the header
and Ref. Replace the signer field when shown and the entire 64-octet signature in every case.
Run the complete check in chapter 03 §3. All four satisfy the group equation. The first three
must fail on the point requirements. P2 is an additional verification input, while P remains
the expected result of the deterministic signing operation for K.

| Case | Signer | Expected |
|---|---|---|
| Identity key | Shown below | invalid-proof |
| Identity R | K | invalid-proof |
| Mixed-order key | Shown below | invalid-proof |
| P2 | K | (A, K, P2), author verified |

Identity key and signature

```text
0100000000000000000000000000000000000000000000000000000000000000
5866666666666666666666666666666666666666666666666666666666666666
0100000000000000000000000000000000000000000000000000000000000000
```

Identity R signature

```text
0100000000000000000000000000000000000000000000000000000000000000
ef9e09d974ac02071c718bc98cec81a950d26bb9ed6902539b0bd369510c2802
```

Mixed-order key and signature

```text
5ca7ced5657291c4cb376e2929ebbb0747dee3aee81452ea424f42974f81fdba
d4b4f5784868c3020403246717ec169ff79e26608ea126a1ab69ee77d1b16712
93f6fa4dffe0ace2ffa6113087cfa1d7facba43c6f6950e8af49e653cbff950e
```

P2 signature

```text
ef4f62f8479733ad879cfaced3c89a9c39dd4fc795ef2efa1c3eafe4d729a081
ac5de3f1fcd441aca0106c4012275d1ccaa6f2187592b146be659b52587d900f
```

## Point and scalar checks

Check these inputs directly at the indicated predicate, without relying on failure of a later equation.
Both public key and R use the same point checks. Repeated octets are written with a multiplier.
L is 2²⁵² + 27742317777372353535851937790883648493.

| Octets | Component | Expected |
|---|---|---|
| 01 then 31 × 00 | Point | Reject identity |
| 32 × 00 | Point | Reject point outside the prime-order subgroup |
| 01 then 30 × 00 then 80 | Point | Reject set sign bit at x = 0 |
| ed then 30 × ff then 7f | Point | Reject y = 2²⁵⁵−19 |
| 9ea3f11f5bd34f0cd7147fd0a436c088f624c6100c1df6a53c0a29e05d60cea0 | Point | Reject mixed order |
| edd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010 | Scalar | Reject L |
| ecd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010 | Scalar | Accept L−1 at the scalar check alone |

The mixed-order public point comes from the [archived mixed-torsion case](https://github.com/bombadil-labs/rhizomatic/blob/86a8440f/vectors/l0-delta/deltas-sig-edge.json).
Only the point is reused. Chapter 03 requires [L]A = O, so the old signature judgment cannot decide this one.

## Evidence at one snapshot

Read proofs for A in a component containing A. Assume complete coverage except in the last row.
X is P with the last octet changed to 07.

| Inputs | Verified proofs | Distinct signer keys | Authorship |
|---|---|---|---|
| None | ∅ | ∅ | unverified |
| C | C | J | unverified |
| C, C, X | C | J | unverified |
| P, P2 | P, P2 | K | verified |
| P, C, P, X | P, C | K, J | verified |
| P, promised C unavailable | incomplete | no result | no result |

With A in one component and P alone in another, neither component contributes a verified proof.
Union of those responses gives no verified signer. A separately authorized merged snapshot
containing A and P gives K. The Ref of A remains the same in every row.
