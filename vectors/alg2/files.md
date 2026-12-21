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

## 7. Which question supplied the finding?

At revision 04, L has the finding f. Can a recipient recover
it by asking just L for the details? Use the inputs and independent
choices of [Replay §§52–55](replay.md#52-who-said-the-rows-were-available).
Require separate permission to export, to inspect and verify each
report, and to run and disclose the narrower one.

- **Ready** uses both wanted Refs. **Wide** is the smaller
  selection of Split in §53. Restrict the second call as in
  Split. Select wide and designate wideReports and wideKeys.
  **Split** selects both sides as in the main §53 example.
- **Survey** uses §55's original selection. **Local** restricts
  detail alone to L. **Later** uses §55 at revision 08 on both
  stores without restrictions.

For Wide keep Ready's three output relations under the new labels.
In the Candidates record put wideKeys before wideReports.
Use output positions [0] and [2,4] in the invocation. Keep
the same four requests and strict flags as Ready. The
[invocation](../../spec/alg2/13-invocations.md#restrictions-at-calls)
retains the restriction sequence `[[[1],0,[[0]]]]`. Wide
demands only the first call, `both`. Since `left` is idle,
the [Basis](../../spec/alg2/14-basis.md#1-one-observation)
has `[]` at position 8. Split demands both calls, so its
invocation and Basis carry the same restriction.

Later keeps Survey's invocation. Rebuild coverage at 08, with a also at R
and complete pointers at f on both sides. These are the two
sets of item digests added here.

| Item | Octets | SHA-256 |
|---|---:|---|
| Wide Answer | 335 | `2df229dd5d1ff609936193efd70946f3450c3ab69c20410c4579a3886239894b` |
| Wide Candidates | 723 | `c3e5c1069b80be22c27e5a05e2cb3afe44247ea13cb82d79f01d03c859caa645` |
| Wide Invocation | 203 | `045d36685cc16e84ce391fa09a00bf4cb8e29e5f7d2fc6a0a1eb758dec58cdec` |
| Wide Evaluation | 2,086 | `edc8e205daecf8662494647fcdcd561773ce648269bca296fec8b3bc1c72279a` |
| Wide Basis | 1,632 | `d146b8c586993faa4d808b1a4dc58fb8ca3ab65a424c42145a3d7bafca0f30da` |
| Wide Replay | 98 | `ed5b7dfc4dae817f66de2b8d1ce99f7fd12c7cb7a40ce8e25d1aa588085c979d` |
| Later Answer | 778 | `d57e827f9b0e9c57480286b745bf11ac0aede36670b9e096f6a033df4a044533` |
| Later Candidates | 2,524 | `a2aab875404525096589210c110b30640bf6db234f7a868a3e28ec0dc651df0e` |
| Later Invocation | 124 | `f297c181b88901626f4f3876b5c51e8b96955cd20f5ed63d2e083e6dee623607` |
| Later Evaluation | 5,997 | `baba5043250896dc8f8264af5917bec05dbd8cd1f7e38ad7ef22fe81d505c63d` |
| Later Basis | 5,969 | `7a13d30a6496b8240647dbb7f86f51a28cda2880e4b99d25da4d80b4290fe794` |
| Later Replay | 98 | `2d3e0fbf4b928a5874543a734f2616eb7dabe4d2ccbe3f7c9c459cfb965dab3a` |

### Exact exports

Start with the four named items in §6 order. Visit the root
program, then Ready for Split, or Census then Ready for Survey.
There are no publications. Apply §6 step 3 to each table entry.
Keep both coverage bodies even for an unavailable probe.
Only strict entries add row selections. A delivered empty
Set adds none. In the table, count all appearances before
merging. Member octets count distinct standalone members only.

| File | Appearances | Members | Member octets | File octets | File SHA-256 |
|---|---:|---:|---:|---:|---|
| [Ready](files/ready-04.cbor) | 15 | 14 | 6,690 | 6,754 | `021f41a208cca620fa78554d81ff49c1abb42451ab064ae88ba752fca0643af6` |
| [Wide](files/split-wide.cbor) | 16 | 15 | 7,614 | 7,681 | `1d0df79ee0f3bd9269215b779705f59800005a68f645cc999d98c9cfdf77c76c` |
| [Split](files/split.cbor) | 17 | 16 | 8,525 | 8,594 | `c5377e9fef20e8398424c11fa8375102c3dc58066a2c705d8a0b6e1015f8400d` |
| [Survey](files/survey-04.cbor) | 41 | 36 | 20,282 | 20,399 | `d3856bd74bd0f3cdcc354cccf77c65d7fa73af7440f35915b076717e1c5bfe43` |
| [Local](files/survey-local.cbor) | 30 | 26 | 13,908 | 14,000 | `11bbe5a75de202f0a0491f7fe75d8d718825dd1f97ddddee43fee50e27e776cb` |
| [Later](files/survey-08.cbor) | 45 | 36 | 20,947 | 21,064 | `67cfdae19cd1d517e18a7e348820d228828315171fd858328eea644f3e0d4815` |

The last column below names the supporting body at each row
appearance, in table order and typed row order within an entry.
For example, Survey begins with L’s three headers a,f,h.
Its two a pointers and one h pointer precede R’s headers g,j.
The final g and j come from R's pointers.

| File | Table entries | Probe only | Strict entries | Row bodies |
|---|---:|---|---:|---|
| Ready | 4 | 1,3 | 2 | aa |
| Wide | 4 | 1,3 | 2 | aa |
| Split | 4 | 3 | 3 | aaf |
| Survey | 12 | 3,9 | 10 | afhaahgjgj |
| Local | 7 | none | 7 | afhaafhgj |
| Later | 12 | none | 12 | afhaafhgajgaaj |

Write the file position at each appearance as in §6.
Decimal positions follow.

    Ready   0 11 12 13 1 2 7 10 10 3 8 4 9 5 6
    Wide    0 12 13 14 2 1 3 8 11 11 4 9 5 10 6 7
    Split   0 13 14 15 2 1 3 9 12 12 4 10 7 5 11 6 8
    Survey  0 33 34 35 2 1 3 4 20 32 19 16 6 23 7 24 32 32 8 25 9 26 10 27 16 5 21 17 18 11 28 17 12 29 13 22 14 30 18 15 31
    Local   0 23 24 25 2 1 3 4 15 22 14 11 6 17 7 18 22 22 8 19 14 9 20 10 21 11 5 16 12 13
    Later   0 33 34 35 2 1 3 4 20 32 19 16 6 22 7 23 32 32 8 24 19 9 25 10 26 16 5 21 17 32 18 11 27 17 12 28 32 32 13 29 14 30 18 15 31

For the first strict deliveries, write the table positions
in execution order. Visit each entry once on its first
strict use. The left column counts all uses including probes.
The final column sums the lengths of members at the appearance
positions above, counting repeated bodies each time.

| Uses | File | Deliveries | Appearance octets |
|---:|---|---|---:|
| 6 | Ready | 0 2 | 6,826 |
| 6 | Wide | 0 2 | 7,750 |
| 10 | Split | 0 2 1 | 8,661 |
| 22 | Survey | 0 6 1 7 2 8 4 10 5 11 | 20,898 |
| 14 | Local | 0 6 1 2 3 4 5 | 14,384 |
| 24 | Later | 0 6 1 7 2 8 3 9 4 10 5 11 | 22,061 |

For a negative control copy Wide’s invocation restrictions
into its Basis at field 8. At zero-based octet offset 169
in that member replace `80` by `81 83 81 01 00 81 81 00`.
The 1,639-octet Basis has digest
`a9d800fc9370e678c135ec877e6cd634dbca8af5e77638dcc7a6e941d368f075`.
Keep the evaluation and rebuild Replay with the changed Basis
digest. Its digest is
`5ecdee6929dd397c5d65d186b02a7e5bd11e8ce071d923801a3e6bf58415a243`.
The resulting 7,688-octet file has digest
`5de7e82a0d2ac06d1d79a3775a9a5ce4555db545b679621d122f6b88235fd669`.
The edited Basis passes standalone checks. Calculation fails
because the extra binding has no corresponding demand. Even
with the edited Replay digest as the expected one, verification
fails when the rebuilt Basis differs from the supplied item.

Wide and Split share eleven exact members. Entry 1 in Wide
holds L's commitment for pointers(f). In Split this entry
serves both calls. The local read upgrades it to strict.
Its one row selects member 7. Only the second call has
a contributor for that finding. Withholding disclosure of f
blocks Split. Wide has no f member to withhold.

Survey and Local share 22 members. Every Local member except
its four named items already appears in Survey. Survey includes
f at member 19 for L's all alone. Local selects f at member 14
twice, for all and pointers. Removing 19 defeats Survey's check
even though neither probe of pointers(f) needs a delivery.
Later selects f twice at 19 and a six times at 32. Its two
stores contribute the same a at different row positions.

### A new invocation

Use [15 §4](../../spec/alg2/15-replay.md#4-what-a-recipient-checks).
Check Survey first. Independently authorize the restriction
for Local, using only Survey's recorded questions and actual
deliveries. The two all responses establish the catalog.
Detail probes five keys at L. All five reports are complete.
Six of Local's seven strict responses are present, including
the two explicit empty pointer responses at g and j. The
missing one is L's pointers(f), entry 3. The fresh run gives
`incomplete` at instructions[1]/instructions[3]. Survey still
verifies. Neither another copy of f nor a complete probe
in Wide supplies this response. Never construct a delivery
implicitly from all or from a body.

Now independently check Split. Permit reuse of its strict
response at entry 1 for this exact request. Match the binding,
full question, authority and observation independently before
reuse. The observation commits through K's receipt to the
digest of the typed response. Restore its chapter 05 prefix
from the embedded pair. Keep the row witness already in Survey.

| Item | Octets | SHA-256 |
|---|---:|---|
| L pointers(f) at 04 | 93 | `e202c6458029dac73f653266f5960eceab9dd90f1379398eac810a0229a69b5e` |
| Observation at 04 | 282 | `e047d6b1671b8bc707fc09204b9f258c6753382c852027bc4f4787831cbbb86d` |
| Standalone response | 196 | `aabde2d0e02601307075743667fda1b05faae6e330131abb8cba6ca0e7f702c0` |
| L pointers(f) at 08 | 93 | `486ba3bddade8aa3f87def06234a3de34868792a0b14747260db34042037daa9` |
| Observation at 08 | 282 | `679a795dae2df276e6f20efb9d89e08b7391a758a12abbac595d9708e04a03e6` |

The response pair occupies 168 octets in the Basis. Use
Survey’s member 19 for f, 8 for its pointers observation and
25 for the receipt. The fresh run gives
Local byte for byte. Its third found row is f's finding.
Do not add Split's other members or a standalone response
to the export. In particular, Split's ready call and the
detail call have different inputs. Reuse is by covered
request, never by call identity.

Try Wide, Later and Split separately as verified supplements.
Keep permission for Local and its original inputs. Grant
reuse to Wide and to Later for their own source and binding.
Only the denied-Split control lacks a grant. Log the check
that refuses each one.

- Wide entry 1 holds only the 32-octet commitment.
- Later entry 3 has the same response bytes under a different
  revision. Both the request and the observation differ.
- Split entry 1 matches but reuse is denied in this control.

Each fresh run gives the same refusal as Survey alone.
Check source selection before delivery. Response bytes alone
cannot reveal which file supplied them.
