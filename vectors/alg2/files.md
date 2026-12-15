# File exchange · preview.1

Astra assembled these fixtures from literal headers and the earlier chapter
examples under [chapter 16](../../spec/alg2/16-files.md). Hash the entire
file with SHA-256. The hex recipes concatenate the indicated octets and
members verbatim. Ignore whitespace. No witness produced these files.

All examples share this 28-octet prefix, ending just before the items array.

    84 6f 7268697a6f6d617469632e66696c65 02 69 707265766965772e31

## 1. Signed claim

Use [assertion A](assertion-bytes.md#a--one-fact) and [proof P](proofs.md#three-positive-proofs)
under K. The 167-octet proof starts with 86 and the 78-octet body with 88.
P sorts before A even though P needs A for verification.

| File or selection | After the prefix | Octets | SHA-256 |
|---|---|---|---|
| Empty set | 80 | 29 | `815fd8fd9260fb5d7c9322e8c7eaa1ee78aae5d9bb68dd15079ab4ce9d7640d6` |
| Body only | 81 584e A | 109 | `2fe92f7706c8179345fbd8c451051e5462d7259aaed2db4d06185fba59c0dfbf` |
| Proof only | 81 58a7 P | 198 | `e8051e23f15d643b414fd1199f786d0bef8e4f3cc8a3e00020bd8c22f8930bb7` |
| [claim.cbor](files/claim.cbor) | 82 58a7 P 584e A | 278 | `29ee20fc955845ec79daa16e763112c6e1f21817d24d532c4a37f0f4d32a2bfa` |
| All three proofs | 84 58a7 C 58a7 P 58a7 P2 584e A | 616 | `945a61db6505f3e969691d58e923500b2d84880ffc589272142e30e454ec8c20` |

Here C is the co-signature by J and [P2](proofs.md#point-checks-in-complete-proofs)
is P with its final 64 octets replaced by the P2 signature. J begins with 3d,
K with d7. For K, P's signature begins with 7b, P2's with ef.

| Operation | Expected |
|---|---|
| Inspect proof only | Shape accepted, verification pending |
| Inspect body only | A at its original Ref, no verified signer |
| Combine both deliveries in either order, repeat either or both | Exact claim.cbor bytes on export, K verifies |
| Select P, C, P2 and P again for signed export of A | All three proofs file, three distinct proofs, signer keys J and K |
| Select only C for signed export of A | Unavailable, only co-signature. The ordinary set {A,C} can travel. |
| Flip the last bit of P's signature | Envelope and shape pass, signature fails, signed export unavailable |
| Add that invalid proof beside P, sorted correctly | K still verifies under P. The set no longer matches claim.cbor. |
| Fork out P, then delete A locally | Neither action withdraws A from a reader retaining claim.cbor |
| Supply A in one component and P alone in another | Union of proof reads supplies no signer. A newly authorized combined snapshot can verify P. |
| Simulate a collision with two unequal bodies at one Ref | Keep both, lookup refuses identity-conflict, neither arrival order selects an author |

The collision case uses a symbolic address function only. None of these files
certifies a complete proof index or coverage of incoming corrections.

## 2. Exact Replay exports

Each row gives the bytes immediately preceding that member and then the
member itself. The order is physical file order. Start after the common
prefix with the specified items array header. All sizes are decimal.

**[filter.cbor](files/filter.cbor)** uses the [source-free Replay](replay.md#1-no-sources).
Begin with 85. The 500 member octets plus 39 framing octets give 539 octets.
SHA-256 `1e36d0836e0956e90d4aa102f06da5c9f466830852180a79b654381f476af9d3`.

| Bstr header | Member | Octets |
|---|---|---|
| 5862 | Replay | 98 |
| 586e | [Program P](program-bytes.md#1-a-filter-and-its-fork) | 110 |
| 584c | Evaluation | 76 |
| 5874 | [Basis of direct P](basis.md#1-recover-a-rejection) | 116 |
| 5864 | Root invocation requesting Replay | 100 |

**[read.cbor](files/read.cbor)** uses the [covered read](replay.md#2-one-covered-read).
Begin with 88. The 2,012 member octets plus 48 framing octets give 2,060 octets.
SHA-256 `7feb6b8c81d703d1d90c29d88ce5d4a8b16225f992c3da187c3171548decf9fa`.

| Bstr header | Member | Octets |
|---|---|---|
| 5862 | Replay | 98 |
| 5886 | [Program R](basis.md#2-a-strict-read-and-a-probe) | 134 |
| 590116 | [Observation O](receipts.md#2-evidence-bodies) | 278 |
| 584e | Assertion A | 78 |
| 58ef | [Receipt C](receipts.md#2-evidence-bodies) | 239 |
| 590241 | Evaluation including the two coverage proofs | 577 |
| 5901ce | Basis including H's embedded pair | 462 |
| 5892 | Root invocation | 146 |

Here C denotes a receipt. O sorts before A and C by author. A and C share
an author. The shorter encoded role in A sorts before the role in C. The
strict response H and q are recoverable without separate members.

With the independent inputs of chapter 15 both exact exports verify. Use
the original expected Replay digest for each change below. Keep the outer
set valid by updating lengths and order. No expected file digest is supplied.

| Change | Expected |
|---|---|
| Remove A from read.cbor | Envelope valid, prior Replay unverified. A's Ref in H cannot supply the body. |
| Then supply claim.cbor as well | Replay verifies from the union. Extra P means the union differs from the exact Replay export. |
| Deliver read.cbor twice | Same set, exact export unchanged |
| Supply only A and a separate copy of H | Missing Replay and its other inputs, no verified prior claim |
| Remove the evaluation, supply both signatures separately | Cannot recover the evaluation from the proofs |
| Add a standalone copy of H | Replay unchanged, different file, outside the exact export |
| Replace filter P by its published assertion alone | Program member missing, no automatic extraction from an arbitrary claim |
| Select a publication in a new invocation of P and establish its new Replay | Exact export includes both the selected body and the standalone P |
| Combine filter.cbor and read.cbor | Either can be checked under its own expected digest and authority. Neither runs automatically. |
| Remove an observation and supply a later one for the same q | Original pin unsatisfied, no verified prior claim |

## 3. Envelope and member decisions

Use claim.cbor unless indicated. Change raw bytes without adjusting anything
else for the first three rows. For the rest, maintain outer CBOR framing.

| Mutation | First outcome |
|---|---|
| Append f6 | invalid-encoding |
| Change generation to 3 and remove A's last octet | invalid-encoding |
| Use 59 00 a7 for P's Bstr header in place of 58 a7 | invalid-encoding |
| Change generation to 3 and reverse member order | unsupported |
| Reverse members or duplicate P | invalid-file |
| Include an empty Bstr or a member array directly | invalid-file |
| Replace the two members by the empty items array, expect claim.cbor's file digest | address-mismatch |
| Replace P with the single octet 86 inside a Bstr | Envelope passes, first member invalid-encoding, A accepted |
| Change generation in P alone to 3 | Envelope passes, first member unsupported, A accepted |
| Replace P by the signing input for A | Envelope passes, first member invalid-encoding, A accepted |
| Put claim.cbor inside a one-member file | Envelope passes, member invalid-encoding, no recursion |
| Add a published assertion whose program payload is malformed | Assertion accepted, no program check on ordinary import |

For the program resolution case use the [uppercase operation](program-bytes.md#publication-or-program)
from chapter 11 under its recomputed pin. In a parent expecting that pin,
the supplied malformed instruction gives invalid-program at
imports[0]/instructions[0]. An implementation that silently drops the program
would give the wrong site, imports[0].
