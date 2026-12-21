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

## 4. Twelve members, no chosen question

A reader receives [mixed.cbor](files/mixed.cbor). Which items can be
read on their own? Does a call require its parent here? Which program
should run?

Take the union of the two members of §1's claim.cbor and the five of
§2's filter.cbor. Add the following five complete standalone items.

- [Numeric set](typed-bytes.md#1-numeric-order)
- [Request q](receipts.md#1-question)
- [Call D](invocations.md#1-one-answer-three-bound-questions)
- [Start candidates](handoff/start.cbor) and [loss report](handoff/loss.cbor)
  from [the handoff](handoff.md#3-what-changed)

Sort the twelve original byte strings. Begin with the common prefix
above and 8c. Each row gives the Bstr header followed by the exact
member. Domain names omit `rhizomatic.`. Positions start at zero.

| Position | Header | Domain | Octets | SHA-256 of member |
|---|---|---|---:|---|
| 0 | 582a | value | 42 | `b8007a3f79cc6addde85f0b7b769cb482152355df605d9b0d092ad7ca4b75e2a` |
| 1 | 5862 | replay | 98 | `a3cc347dff4b9f86b0289bf2c67057d922b26f29a9cf3ceb4cb7cff4d2fa0adf` |
| 2 | 5850 | call | 80 | `1ff0b00160c825c52f21daba291b051b30a6540805a3399884f9860d43d50752` |
| 3 | 590287 | result | 647 | `2e5459b585e270c8dcfe1b135c28e59dd019c26571c96ac37f6f74660056bec3` |
| 4 | 59021c | support | 540 | `b3050856d6900d55ddd0802bdd98586a1990c57e80e320351e58536e0a3ec91f` |
| 5 | 58a7 | signature | 167 | `a7a26f6c2598ada039677ab7a46f0a36f0f844d47a18fefc08f229c4d27592ff` |
| 6 | 586e | program | 110 | `f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd` |
| 7 | 584e | assertion | 78 | `e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655` |
| 8 | 584c | evaluation | 76 | `e0e057363a69753d41b88e1248139837a115cabc816311659890d77f887cb1a3` |
| 9 | 5859 | request | 89 | `4e6767e0ea91b9af7d2432a95775035d1ea1ac1ab51c7ab62930bf0bc78fc57b` |
| 10 | 5874 | basis | 116 | `f4da2457f342c000f00eae822415327214893bd2260e5f9654e5584ad18406ef` |
| 11 | 5864 | invocation | 100 | `4ed94b9273d8640236a09d4a54f09d288f215a79c05bfd0678c1cb06110b9b2d` |

There are 2,143 member octets and 55 framing octets. The 2,198-octet
file has SHA-256
`23beed0eb3c97b777df0463dde61e669b2ea13415bfe30bb7ce72ee622d0de28`.
All twelve pass their standalone checks. D names C, absent here.
The invocation at 11 requests Replay from direct P. It is no
substitute for C. The support report can travel without its second
side. The signature has passed only the shape check. No program runs.
The file contains the filter export and differs from it.

**Three independent faults together.** Change only these octets.
Lengths and positions stay fixed.

| Position | Change | Outcome |
|---|---|---|
| 0 | In the middle Number replace 82 01 02 by 82 02 04 | invalid-value |
| 6 | Replace where by WHERE as in [chapter 11](program-bytes.md#publication-or-program) | invalid-program at instructions[0] |
| 9 | Replace body by Body | invalid-request |

The file digest becomes
`502611ea7c6de09526c31710ac179d9d74c7a424714bacda3bc9efc1c283df58`.
With the original expected file digest, stop at address-mismatch.
With the new digest, return all twelve outcomes. The other nine pass,
including the Replay and invocation. Keep all three refused members
at their original positions. Re-encoding the received set reproduces
the edited file. Applying §3's parent check to member 6 still fails at
the instruction.

The edited file lacks P at the original pin. The filter Replay is
unverified from this file. A separate delivery of the original P
would supply it. Inspection alone settles neither outcome.

**Check order.** For each of the twelve domains in turn, take just
the array [domain, 2, "preview.1"] as a single member. In table order
the outcomes are invalid-value, invalid-replay, invalid-invocation,
invalid-result, invalid-comparison, invalid-proof, invalid-program
at the root, invalid-body, invalid-evaluation, invalid-request,
invalid-basis and invalid-invocation. With generation 3 each gives
unsupported. Append a raw f6 to that wrong-generation item and each
gives invalid-encoding.

As members, the array `["rhizomatic.values", 3, "preview.1"]` and
claim.cbor with its generation changed to 3 each give invalid-encoding.
Both domains are outside the member list, so neither reaches the
generation check.

## 5. What arrives at Withdraw?

Open [withdrawal.cbor](handoff/withdrawal.cbor) at the exact file
digest in [handoff §4](handoff.md#4-what-must-travel). Its 41,674
member octets and 173 framing octets give 41,847 octets. All 54
pass independently. Read the four named items at their published
digests and lengths.

| Position | Member |
|---|---|
| 0 | Replay |
| 1 | Imported program, 937 octets, pin `97116c2bcbc7016808448dcfc632ed418e0fcf3a2c613a8acd96c4eac8dbab18` |
| 2 | One, 4,311 octets, pin `c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa` |
| 3–50 | 48 assertion bodies |
| 51 | Evaluation |
| 52 | Basis |
| 53 | Root invocation |

There are no standalone proofs. Removing member 1 and adjusting the
array count leaves 53 acceptable members under a new file digest.
One still passes the standalone program check. The recipient now
lacks a program required for [checking the Replay](../../spec/alg2/16-files.md#4-export-one-successful-replay).

## 6. Which members did the run select?

Begin with the three successful runs in §§2 and 5. Close the stores.
Grant disclosure of the entire respective Replay to one recipient.
Generate each file from the recorded run under
[16 §4](../../spec/alg2/16-files.md#4-export-one-successful-replay).
The files already supplied are the expected bytes. The following
positions let a second implementer check the selection separately.

Number members from zero in final file order. Write one octet
per appearance in the following walk of these examples. This is
a test stream only. Do not add it to the file.

1. Replay, evaluation, Basis, root invocation.
2. Root program, then its imported program if present, then
   the selected publication body if present.
3. In Basis request table order, take the observation of the
   sole issuer and the receipt in its membership. Then take
   the assertion at each response row's value.ref in row order.
   Repeat a position for each use by a row. A repeated use of
   the same table entry does not add a second table entry.

The filter gives `0 2 3 4 1` in decimal. The covered read gives
`0 5 6 7 1 2 4 3`. One at Withdraw starts with
`0 51 52 53 2 1 5`. Append the last three columns below in row
order, skipping the dashes. Keep the two misses at n separate
even though their standalone responses agree.

| Entry | Source | Index | Observation | Receipt | Row bodies |
|---|---|---|---|---|---|
| 0 | A | body | 6 | 29 | — |
| 1 | A | body | 7 | 30 | — |
| 2 | A | incoming | 19 | 42 | — |
| 3 | A | incoming | 20 | 43 | — |
| 4 | A | incoming | 21 | 44 | — |
| 5 | A | proof | 12 | 35 | — |
| 6 | E | pointers | 17 | 40 | 4 |
| 7 | M | body | 8 | 31 | 28 |
| 8 | M | body | 9 | 32 | 27 |
| 9 | M | body | 10 | 33 | 3 |
| 10 | M | incoming | 22 | 45 | 3 |
| 11 | M | incoming | 23 | 46 | — |
| 12 | M | incoming | 24 | 47 | — |
| 13 | M | incoming | 25 | 48 | 28 27 |
| 14 | M | incoming | 26 | 49 | 28 27 |
| 15 | M | proof | 13 | 36 | 28 |
| 16 | M | proof | 14 | 37 | 27 |
| 17 | M | proof | 15 | 38 | 3 |
| 18 | R | body | 11 | 34 | 50 |
| 19 | R | pointers | 18 | 41 | 50 50 |
| 20 | R | proof | 16 | 39 | 50 |

The 16 row appearances select E, b, a, n and O1 at 4, 28,
27, 3 and 50 respectively. Both pointers of O1 require O1.
They do not by themselves require either target. The 65 positions
cover all 54 members. They account for 43,630 standalone octets
before merging copies and 41,674 afterwards. SHA-256 of the
65 position octets is
`8590ce020cbe8d71171f353a774f6c1cbe1ba35c9f511ad4f9d2d0d85f2b8f3f`.

For each file concatenate the 32-octet SHA-256 digests of its
distinct standalone members in file order. Hash this string once.

| File | Octets in string | SHA-256 |
|---|---|---|
| filter | 160 | `2fd77025b5a8397a21bbcfe87a5f9f6096d7bf2ad6fb3f547af13244122a2a80` |
| read | 256 | `154cb6b76ba0d4b3ef3dca64a87a0bccea328185da2718797c9933700829e7a8` |
| withdrawal | 1,728 | `17d1663542a1f4e584296f7fea4fb59f02ba02cba10530617c65aedf4f470719` |

Repeat each example withholding permission for just one member
in turn. In every case the exact export is unavailable. For
example withholding 21 at Withdraw prevents export even if 24
may be sent. Contrast a recipient who already received a subset
lacking 21. They can verify the prior Replay if they separately
obtain 21 and have the independent inputs of
[handoff §6](handoff.md#6-check-one-with-the-readers-own-pins).
Adding m instead leaves that subset insufficient. Adding m to the
full file preserves verification and changes the file digest.
