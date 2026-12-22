# Evaluation and offline replay · preview.1

Astra assembled these examples by hand under [chapter 15](../../spec/alg2/15-replay.md).
Each hex block is a complete item. Ignore whitespace. Every digest uses SHA-256.
The test caller directly authorizes the exact programs, bindings and flows below.
For §§1–2 use the empty context record and no selected publication. Both
runs request Replay, history, batch false, their sole output and no candidates.

## 1. No sources

Use [direct P](invocations.md#1-one-answer-three-bound-questions) with both rows.
Replace "answer" with "replay". This invocation still occupies 100 octets with
digest `4ed94b9273d8640236a09d4a54f09d288f215a79c05bfd0678c1cb06110b9b2d`.
The [direct Basis](basis.md#1-recover-a-rejection) stays unchanged.
Revisions, requests and authentications are all empty sequences.

**Evaluation**, 76 octets.

```text
88757268697a6f6d617469632e6576616c756174696f6e026970726576696577
2e3158204ed94b9273d8640236a09d4a54f09d288f215a79c05bfd0678c1cb06
110b9b2d8082820e80808080
```

Digest `e0e057363a69753d41b88e1248139837a115cabc816311659890d77f887cb1a3`.

**Replay**, 98 octets.

```text
85717268697a6f6d617469632e7265706c61790269707265766965772e315820
e0e057363a69753d41b88e1248139837a115cabc816311659890d77f887cb1a3
5820f4da2457f342c000f00eae822415327214893bd2260e5f9654e5584ad184
06ef
```

Digest `a3cc347dff4b9f86b0289bf2c67057d922b26f29a9cf3ceb4cb7cff4d2fa0adf`.

The five objects are P (110), the invocation (100), the evaluation (76), the
Basis (116) and Replay (98), totaling 500 octets before any carrier framing.
The recorded permission to run P gives a recipient no automatic authority.

## 2. One covered read

Use [program R](basis.md#2-a-strict-read-and-a-probe). The argument r has the
one body key of [q](receipts.md#1-question). Bind s to component L, source 53,
boundary 50, no cutoffs, trust (54,07), revision 01, all hex. The caller accepts
only K as issuer and pins J's observation O for that request. J is the observer.
The trust coordinate and O's token are independently supplied.

**Invocation**, 146 octets.

```text
8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
2e315820eb11bb99e8e663d7656dedd8ce996173d9b239b820cfc9fd2d694afc
5b4a83b1808182820d820e8182637265660681815820e37208280cc02adb1b4a
a5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655810080667265706c6179
f6f4818185614c4153415080824154410780
```

Digest `b704e9dd7ee90b09a78e8460813e2442c2f8b5fcbe509834683e7b6104461919`.

Use [C and O](receipts.md#2-evidence-bodies) with their original bodies. The
response is [H](typed-bytes.md#3-the-body-index). Its header requires
[body A](assertion-bytes.md#a--one-fact). The result is o = {()}, a singleton
set containing the empty record. To obtain the Basis start with the K-only
variant of S in the R example, replace the embedded pair for E by that of H
and replace o's empty set payload 80 by 81 80. This gives 462 octets with
digest `062022e75b272295da0855fc2ad59269c2bddf32ca2b8b784f4fec6312af2701`.

Astra formed the messages for O under J and C under K as in chapter 02.
OpenSSL signed and verified both with the public fixtures from tests 2 and 1
respectively of [RFC 8032 §7.1](https://www.rfc-editor.org/rfc/rfc8032.html#section-7.1).
Each complete proof appears below inside a Bstr with length header 58 a7.
For transcription, SHA-256 over the 167 octets inside each Bstr gives

| Body | Author | Digest of proof bytes |
|---|---|---|
| O | J | `68878bc8a358e451c5eed21db130d0bfdc451732aec5c0643b4a40635f50d23c` |
| C | K | `dc09f647152ad38e34fbaeca896254fde77371dff70210d2c3e05b389fa6e544` |

**Evaluation**, 577 octets. The request has strict true and one authority entry
[K,J,Ref(O)]. The proof of O sorts first because J begins with 3d and K with d7.
The digest of H is inside C. The Ref of C is inside O.

```text
88757268697a6f6d617469632e6576616c756174696f6e026970726576696577
2e315820b704e9dd7ee90b09a78e8460813e2442c2f8b5fcbe509834683e7b61
044619198182614c410182820e80808185614c64626f647982820e8182637265
6606815820e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c89
7c36502655f581835820d75a980182b10ab7d54bfed3c964073a0ee172f3daa6
2325af021a68f707511a58203d4017c3e843895a92b70aa74d1b7ebc9c982ccf
2ec4968cc0cd55f12af4660c5820eeb43e02befda77e90fd2d32bf1568527dfd
f24704f5e6109c4efdf75f2c053d8258a786747268697a6f6d617469632e7369
676e61747572650269707265766965772e3158203d4017c3e843895a92b70aa7
4d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c5820eeb43e02befda77e90fd
2d32bf1568527dfdf24704f5e6109c4efdf75f2c053d5840daeb7bdca15bca1e
21cd738f3a13e6f80255f31716e325f3b058a4c0edef989f5c7e9fa1807dc9af
bb898a2a8e5158cfcd241760288bc4e3def93f502232600758a786747268697a
6f6d617469632e7369676e61747572650269707265766965772e315820d75a98
0182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a5820cf
2e0f4546a22b0768e015f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff258
40df5a98807c544c3bdb1209d4484e5ea131b77f06e785e087bf171f737dfcc6
5014f1ce8f93e0e57bb93265ebe66aca7326dfbdaa9ea57dfd9d3474652e00e3
0a
```

Digest `4689d33c46dd09216639ba1b47db56c0cba036186843ecfdb6153c0252bd434a`.

**Replay**, 98 octets.

```text
85717268697a6f6d617469632e7265706c61790269707265766965772e315820
4689d33c46dd09216639ba1b47db56c0cba036186843ecfdb6153c0252bd434a
5820062022e75b272295da0855fc2ad59269c2bddf32ca2b8b784f4fec6312af
2701
```

Digest `1454def9df24cffaf4cb08a9a831f691bb0cf09ad8fbb1827c515858c49e1934`.

Retain eight objects. R (134), invocation (146), evaluation (577), Basis (462),
Replay (98), C (239), O (278) and A (78) total 2,012 octets before framing.
Recover H from its Basis pair and the standalone value prefix. Recover q from the
binding, revision and demand. Neither needs a second copy. A's author proof is
irrelevant to a body lookup. A proof lookup would be a different question.

## 3. Check the original claim

Start each row with §2 and the original expected Replay digest. Changes to
supplied evidence leave the original claim fixed. A new run, where given, has
the stated inputs and independent authority. Unless changed it has all other
required inputs.

| Variation | Prior claim and effect |
|---|---|
| Reverse delivery, repeat C, change carrier or add an unrelated file | Verified, identical Replay |
| Add another valid K proof of C alongside the package, absent from the recorded evaluation | Verified, extra proof unused |
| A later receipt for q exists outside O's pinned membership | Verified, later receipt unused |
| O and C remain but A is lost | Cannot verify, a new strict read refuses incomplete at instructions[0] |
| Remove H everywhere while retaining the original commitment | Cannot verify, a new strict read refuses incomplete at instructions[0] |
| Retain C and its proof but lose O | Cannot verify, C establishes no complete observation |
| Replace O with J's observation of silence | Cannot verify under the old pin. A new run pinned to silence alone refuses incomplete |
| Add a co-signature to C alongside the package | Verified, no new author authentication |
| The recipient lacks permission to run R | No verified replay, even if all bytes match |
| A supplied trust coordinate has no independently established meaning for the recipient | No verified replay |
| Supply an alternative internally consistent Replay under a different digest | Cannot verify the expected claim |

Now vary the original inputs and create fresh claims.

| Variation | First change |
|---|---|
| New observation token for the same q and member set with a fresh pin and valid author proof | Replay, including evaluation identity |
| Second distinct valid K proof of C included in the original coverage evidence | Replay, including evaluation identity |
| New revision, same verified rows, issuer, qualification and disposition, new exact coverage | Replay, including evaluation identity |
| Additional accepted issuer established silent | Basis |
| Caller relies on an additional fixed premise with all other choices unchanged | Replay, including evaluation identity |
| Keep a premise's field name, type and value but change its declaration | Replay, including evaluation identity |

For the last case, use a field reviewed with a pair containing its declaration as
Bytes and the Boolean true. Change only the declaration from "verified publication
authorship" to "checked external grant". A bare reviewed = true with the declaration
only in an accompanying note cannot establish either premise from the evaluation.

With two accepted K proofs of C, retain both in the evaluation. Losing either
prevents reproducing that Replay. One valid proof still suffices to verify C
for a fresh read. The original and fresh reads can agree through Basis.

For a separate probe-only run use U in place of R with the same binding,
key and coverage. Use strict false and retain the digest in C. The probe needs
neither H nor A. A fork asking for a strict read needs both. Supplying only the
probe's evidence yields incomplete at the strict instruction. Supplying H and A
under the original exact coverage lets the new read succeed.

## 4. Standalone versus checked

Use §2. Adjust enclosing lengths for structural edits. Raw edits change only
the stated octets. No expected digest is supplied except where stated.

| Change | Standalone result |
|---|---|
| Decode Replay as an evaluation | invalid-encoding |
| Set generation to 3 in the evaluation and delete its last raw octet | invalid-encoding |
| Set generation to 3 and replace context with null | unsupported |
| Repeat the revision entry, or remove it leaving the L request | invalid-evaluation |
| Replace context by the typed empty set of empty records | invalid-evaluation |
| Clear the issuer sequence | invalid-evaluation |
| Reverse the authentications, repeat one or replace a proof Bstr with its inner array | invalid-evaluation |
| Give Replay a 31-octet Basis digest | invalid-replay |
| Supply §1's expected Replay digest for §2 | address-mismatch |
| Clear the authentications | Decodes, demanded assertions lack their author proofs |
| Change strict to false | Decodes, cannot reproduce R's demand |
| Add revision ["M",h'01'] after L without a binding for M | Decodes, extra revision |
| Use §1's Basis digest in §2's Replay and compute a fresh digest | Decodes, calculation fails to reproduce that Basis |

The last case cannot alter the evaluation digest. A comparison of the two
Replay records points to the claimed explanation as the disagreement.

## 5. Which proof names the archive observation?

Sections 5–7 concern the [standalone checks](../../spec/alg2/15-replay.md#5-standalone-checks-and-bounds).
Give each item its own digest unless stated otherwise.
All positions count from zero.

Take [One at Withdraw](handoff.md#4-what-must-travel).
Member 0 of the [file](handoff/withdrawal.cbor) names
the evaluation at 51 and Basis at 52. The evaluation
names the invocation at 53. Use the four lengths and
digests in the handoff. Check the items independently.

The revision list reads A 01, E 01, M 02, R 01 in order,
with each revision one hex octet. The context has the
four Bytes fields given in the handoff. Recover the
exact publication proof, roster body, roster proof and
terms. The 21 strict requests have the same triples as
[the Basis table](basis.md#6-which-empty-answer-would-be-missing).
Each lists just K as issuer with J as observer. The first
21 authentications name signer J and the next 21 name K.

| Contents in received order | Octets | SHA-256 |
|---|---:|---|
| Context including the embedded pair head | 1114 | `3851b075ab647e2224adb8a07c1f682ae897ca7936e9abeaa626b219e84bdfa7` |
| Requests including the outer list head | 3553 | `d02c2563082e9db4476ec616f951a9d82b667a1980c222f2132d575aa20df0f3` |
| Concatenated proof contents without Bstr or list heads | 7014 | `234c553355e58e3e4350e23b5c589b98666ce53c5e8ab5c33fb8cc45a4d61749` |

Requests 4 and 12 ask incoming negates at n in A and M.
Their empty responses in the Basis agree. Their observation
Refs differ. Look for the observer and Ref in the proof
fields. The matches come in the opposite order.

| Request | Observation Ref | Authentication |
|---|---|---:|
| 4 | `af3f0549e28d73d1d8e59f0837a2f53e964de880fcafce18e3269b3f1be5ced5` | 14 |
| 12 | `accc5048fc480652ded3a200588e6dcb083f38e2765a03638575c46ec002f5a8` | 13 |

Change the evaluation one way at a time. Adjust enclosing
lengths. Use the new digest in Replay with the original
Basis digest. All four evaluations and all four 98-octet
Replay items decode. Each fails under the corresponding
original digest with `address-mismatch`.

| Change | Evaluation octets | Evaluation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| Remove authentication 14 | 11687 | `44f5a57f11b81b4f59b9b2839000fab066d4ffa66ba90609d77a63f5b9225c02` | `a13f95807fbab43f0414e784ed42daaef33d3867f7de0573cc5317f24ce72cbf` |
| Give request 4 the observation Ref of 12 | 11856 | `1958dfc4052811c27850b46593e463ef9b326e71eea5cb36174a304d9754ae2b` | `a36b122478908e87a9155a95f9b34337564803a3a1b05e4b2d17252e57b1673a` |
| Replace just the contents of publicationProof in context with h'ff' | 11689 | `001670ce63eb74b020ea50c768f6324146dd390ab852114d5787b4d8e40b1ac3` | `937e9788097f44e58a16f653a30bd915cab6b9525a2f58cd787c3932b0e8df58` |
| Insert the original publication proof in order among the authentications as well | 12025 | `d0bfe3333112c11bd4362e8f2cd24dd1522dfa6414af6f8d1b8ec86ff35650f2` | `78cca6d0981ce63acd1d94802058e618976060811e541fc47881e5472a41c256` |

Now keep the original evaluation. Flip the bit in R's
indexed proof at entry 20 as in Basis §6. Give Replay
the changed Basis digest. Its 98 octets first differ
from member 0 at offset 66. Its digest is
`e081c0c402d5ee446701c9861ea3a4fbfcdcfb036ab8bffdfc0e89d09a9c0b97`.
It decodes. The two Basis items agree at both lower
levels. None of these edits establishes a new run.

## 6. What orders the requests?

Start with the evaluation of §2. Call the authority
[K,J,Ref(O)] G. Write H for [J,K,Ref(O)] in §§6–7.
Both list the same pin deliberately. No resolution is
attempted. Keep the invocation digest, context and
authentications.

Use five revisions in order. Name them the empty Text,
"aa", "z", U+E000 and U+10000, each with revision h'01'.
Take the thirteen triples of [Mixed](basis.md#7-three-different-orders)
in order, beginning with all under "aa" and ending with
body under "z". Use strict true at even positions, false
at odd ones. Use [H,G] at every position. Compare issuer
Keys first even though the observer Keys run the other way.

This evaluation decodes in 3,727 octets at
`5677bbca20e1ceaf06d3c0d833d6ba0a1ae97dbe2c516a33ad774cb581fe7e55`.
Reverse the last two revisions or exchange any two
adjacent requests to get `invalid-evaluation`. Repeat
request 2 beside itself with strict false and authorities
[G]. It still repeats one triple and fails. Change only
the last request name to U+10000 and it decodes in
3,730 octets at
`beade1dc07c12523df5a96049f573ae71a68cc39d6d89b4732c3d8f09365c01f`.
Remove that revision and it fails.

## 7. Two proofs with the same signer and Ref

Use §2 again. Call the proof Bstrs of O and C respectively
Y and X. Y8 is Y with the last octet changed from 07 to
08. Y3 changes only the generation of the proof inside Y
to 3. Short removes Y's last octet. Give each Bstr its
actual length. Y and Y8 share their first 166 proof octets.
Both can appear together in that order under the standalone
check. Whether either signature holds is a separate question.

Vary the following in nested order with the last list
changing fastest. Keep the one request's name, index
and key. Use G and H of §6. In the revision list each
name denotes [name,h'01']. In the last choice the sole
revision has zero octets.

1. Revisions [L], [L,M], ["",L], [], [L,L], [["L",h'']].
2. Context as in §2, then each of these embedded pairs in order.

       [[14,[["reviewed",0]]],[true]]
       [[14,[["reviewed",3]]],[["application/cbor",h'ff']]]
       [[15,[0]],[true]]

3. Strict false, true, integer 1.
4. Authorities [G], [H,G], [], [G,H], [G,G], [G,[K,K,Ref(O)]].
5. Authentications [], [Y], [Y,X], [Y,Y8,X], [Y8], [X,Y], [Y,Y], [Y3], [Short].

The first 3, 3, 2, 2 and 5 choices respectively pass.
Every other combination gives `invalid-evaluation`.
In particular the tuple has a valid type but lacks named
fields. The bare reviewed flag decodes even though it
cannot establish the premise of §3.

Concatenate complete evaluations in enumeration order
without separators.

| Items | Count | Octets | SHA-256 |
|---|---:|---:|---|
| All | 3888 | 2127060 | `ba11595a06539810a21fef7fde0d84d753a7505e84afb7294d65ee5ed29feaae` |
| Decoded | 180 | 97998 | `d0e7f8489f6b3fc436f5e5ec2d1831a07590a8d68e9574aff03e264446633a81` |

## 8. Which proof can the sender leave out?

Sections 8–11 start from authorized runs. Request Replay.
Use zero-based positions and SHA-256 throughout. Reproduce
the exact invocation, Basis, evaluation and Replay of every
success. When concatenating, keep repeats in enumeration
order without heads or separators. A semantic refusal
contributes no item.

In [§2](#2-one-covered-read), call the proof of O **Y**
and the proof of C **X**. Keep Y. A second valid proof
**X′** has the same signer K and Ref of C as X.
Replace only the 64 signature octets by

```text
93c9449be4e3975f799a691f11d3bdab8ac6348ba2afbdfb9310fdb6b32ebdd7
14741be5b3a1b60c5b676a70cb3baffed12727495c5836b631ff027e5dcaf606
```

Use this fixed public test fixture. Verify it under
[chapter 03](../../spec/alg2/03-proofs.md) on K’s exact
message for C. Its 167 octets have digest
`1ce100ecc22f6eee9896c07ec5df4957d13f08184790bbc13f529a2f25dd916c`.
X′ sorts before X. The Basis stays at 462 octets.

| Proofs in the evaluation | Evaluation octets | Evaluation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| Y, X′ | 577 | `6ef91b0e583f3055b103592bab4a15f26229c79fbdea5a2c5fbe925bf65d2268` | `9accc06d7aa1725dcfc41aceead59b7affb62262d23d99732f4da29f76b3ac0f` |
| Y, X′, X | 746 | `753f031b70d3de7bd11d47209624a5045b2e26c2d5efccafd192aec04dd8be5c` | `f4d5477111dfd67858458429bde4f70cb58510b8f27f8cf3b95077d4d4d16564` |

Offer both to the lookup of C, in either order. Repeat
either. Also offer J’s valid co-signature of C and a
copy of X with its last bit flipped. Each time obtain
the second row. With only the co-signature and the bad
copy for C, require `incomplete` at instructions[0].
A copy of X′ alongside an already issued §2 report
cannot change that report.

## 9. Two names for one question

Return to §2. In place of L give s the union (z, aa).
Both names have exactly L’s coordinates and trust.
Supply separate routes. Both must answer the same q
with H and support its row with A. The read returns
one row with two contributors. Order both request
tables and the revisions by aa then z. Retain two
entries even though their q bytes agree.

Vary the accepted issuers together for both names.
Always keep K observed by J under O. When also accepting
J, require K’s observation of J’s silence. Use token
h'09' and no members in [06 §2](../../spec/alg2/06-receipts.md#2-two-ordinary-assertions).
Its 244 octets have Ref
`b22102166a522289cb8668e960293fc9b0c1fe971dcb1a85ff0d4a7d52c02eb4`.
Call K’s deterministic author proof **Z**. Its digest is
`1e984f4aad2dc0fd70c6ce3e47bf4c3405c1af643fccc2deda5852d132d1e0d7`.
List J before K in each authority list. Only K speaks.
Keep qualification 2.

Enumerate from slowest to fastest changing choice.

1. Slot (z, aa), then (aa, z).
2. Accept K alone, then both J and K.
3. At z give C no proof, X, X′, then both.
4. At aa use the same four choices independently.

Either component missing a proof of C gives `incomplete`
at instructions[0], even when the other has both.
Of 64 runs, 28 refuse. In the 36 successes take the
union of the accepted proofs. With both issuers and X
at z and X′ at aa, each route supplies three proofs.
The evaluation keeps four in order Y, Z, X′, X. Each
route contributes to Y and Z. Exchanging the two receipt
proof deliveries preserves every item. Giving both proofs
to both routes also preserves every item.

| Item for that case, slot (z, aa) | Octets | SHA-256 |
|---|---:|---|
| Invocation | 160 | `3ac7e05adf2742c14eb77df823d380e8c672ef797bb734a05be00d9fc3120c1f` |
| Basis | 858 | `2863f28a6f791962ea45eff23ecbbc0b31776b83e2ec5fbe553122169b6df0b6` |
| Evaluation | 1286 | `290b6f14d76acf69c6ad69e74528ae38f2611394c25793eedd0fe22204c4bac9` |
| Replay | 98 | `3731fefb00d353360354475fa11e17fdc731ace8a3e4d01fe93d76a2623a64ae` |

| Concatenate the 36 successes | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Invocation | 2 | 5760 | `cee9531dbd58dbb382f828d583b7183654c69ee7b94cef8356089afeabe55e32` |
| Basis | 4 | 29592 | `c17e3b2ad6998083e70c97d6e78419b8885017a262d13b2225608d398794785d` |
| Evaluation | 12 | 38194 | `76393ef37ebe0188585754b06e57dd56f8ab084b9d9ba0f195c595f826ec7cc8` |
| Replay | 12 | 3528 | `51b76277561765194727c5e84b1a1436a16aa08848c3d2df5568f374fdad83cd` |

Start from the four-proof case each time. Withhold
the observation of silence at z alone. Separately,
withhold A from aa alone. Each gives `incomplete` at
instructions[0]. Sharing a proof in the final evaluation
does not repair a missing input during the run.

## 10. What changes when Relay reads nothing?

Use [Relay](invocations.md#14-which-parent-authorized-the-same-scope)
and the four digits of [invocations §15](invocations.md#15-what-may-relay-designate).
Keep only Replay. Enumerate the digits, batch, z and
parent as there. Inside each such case vary the following
two choices, context fastest.

1. Give A, B and C revision h'11', then all three h'12'.
2. Use the empty record, then use the single field
   reviewed of §3. Its type is [15,[3,0]] and its
   payload is the array of Bytes (text/plain, the ASCII
   octets of "verified publication authorship") and true.
   In the second case the caller relies on that premise.

On success retain the selected publication by K and
the whole closure. List the three revisions in A, B, C
order in the evaluation. Requests and authentications
are empty. With 1200 the call is idle. Changing C’s
parent changes the invocation. Advancing the revisions
or adding the premise leaves that invocation fixed.
All three changes preserve the Basis.

For 1200, batch false, z false, parent 0, the invocation
is the 184-octet Replay row of invocations §14 and the
Basis is the 194-octet row of [Basis §9](basis.md#9-which-arguments-belong-to-the-explanation).

| Revision and context | Evaluation octets | Evaluation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| 11, empty | 91 | `51bbd88eb284a627ca4ae1308116181ddd8185c1fb617bad60c44854fe1645fb` | `e33b7219b2400e186601a8793bafc7d45eb35d6240a014cadb1d94fc13508621` |
| 11, reviewed | 153 | `3bbc45c902e06c9b14f67e8b435e9763e6a7f4697dadc5c181c439ac89ee0849` | `25dc863efd8072af7c3037a53f06d01b71e309e74e8a1e1e82f8dabfec11eb92` |
| 12, empty | 91 | `e5df69c3612854e36b332d15c953c1f2a484ea3a0340ce13ac185971ef2ef87e` | `74e855e6f57a11638725293e9be54e84bec1c2afed471f58554c1c69e94bc6b0` |
| 12, reviewed | 153 | `809e528865bd3f17f651e0e2d7bbd5fc0f2b372dbc706e6f8c09e9db79bb253c` | `f87ce8043ccd5835edb00fb9445a2754bfad55ed1235285d57d2d5ab30b24d4c` |

Of 2,080 attempts, 480 refuse `invalid-binding` at the
root. Each of the 400 successful invocation items occurs
four times. There are 160 successes with an idle call.

| Concatenate the 1,600 successes | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Invocation | 400 | 295680 | `5d95fa672d57a1b3fe1ddbee535425302f2a40c3f933ec0e5505e3550f6074ac` |
| Basis | 95 | 356352 | `56c5b9742cf8fe3b46d230a90e00ac328cdbe32a2cd1cc0399473c8f56e3a5d0` |
| Evaluation | 1600 | 195200 | `8b2c5dfec873df532a4961044a168439584e49b6187d83254fd252df6acdfb4d` |
| Replay | 1600 | 156800 | `aa840cfde977279f756d8d909acbfb113a5cf050dc7f133318b27d7a41fcf003` |

## 11. Which receipt backs the archive miss?

Produce [One at Withdraw](handoff.md#4-what-must-travel).
Close every route. Use the positions of the committed
file to identify the retained bytes. A recipient who
has the observation bodies can now follow both pins
of §5 to their receipts. Each observation lists one
member. Each receipt names the same complete empty
response at its own q.

| Request | Observation body | Its proof in evaluation | Receipt body | Its proof in evaluation |
|---|---:|---:|---:|---:|
| 4, A | 21 | 14 | 44 | 40 |
| 12, M | 24 | 13 | 47 | 22 |

Walk the 21 entries in table order. Concatenate each
column separately. In the last row of the table below,
take one body per response row in typed order, keeping
copies. The 16 row bodies occupy file positions
4, 28, 27, 3, 3, 28, 27, 28, 27, 28, 27, 3, 50, 50,
50, 50. Only five distinct bodies support these rows.

| Contents | Octets | SHA-256 |
|---|---:|---|
| Complete questions q | 2103 | `4b947c7d84b3b1dd7615b5117062402cd91ae9df0c4c01fdc225b36799f0fca2` |
| Observation bodies | 6072 | `e374a0b0d87ec5ac628c60e615ca810b55a072bdfb595eeabe34fa1601b1dd5e` |
| Receipt bodies | 5253 | `a7b178baf7f374f21f87d4f792d4531ded2b866b896c16e1f7f8b1fea63ab0d8` |
| Standalone responses | 5032 | `2b9588b4738e9fb6410f09c635c6eead1f0f59e445d742953c6cf5b07d15b610` |
| Bodies behind response rows | 2737 | `5795550c2b80c3fae297befd9345ab08bcb08ee4126d51da58ba0369c3fd388a` |

Withhold the sole receipt proof behind request 4 during
acquisition. The new run refuses `incomplete` at
instructions[24]. Withholding only a copy after the
original run cannot change the bytes the reader retained.

### What can Two reuse?

Use [Two at Withdraw](invocations.md#6-which-lab-question-survived-the-withdrawal).
The reader chooses Two directly. Keep the same roster
and rosterProof, drop publicationProof and give terms
the following ASCII line without a newline.

    terms declares these three fields. At Time(0) reader T directly accepted the experiment report use in g, J as its roster issuer and exactly the edition in roster under rosterProof. Reader T chose O1 as the report, E by Ref as its budget and J as mapper. Reader T chose Two directly. roster is the roster body. rosterProof is the selected author proof.

Keep One’s revisions, requests and authentications
exactly. Use the 425-octet invocation and the
[7,196-octet Basis](basis.md#11-what-returned-with-the-second-mapping)
of Two. The roster proof stays inside context.
The publication proof for One has no role here.

| Item | Octets | SHA-256 |
|---|---:|---|
| Embedded context pair | 892 | `c89d8ad734e22d28d9f72262039255c2c80105f1f4447c089dfa931f90db2c79` |
| Evaluation | 11634 | `f212393f2f84af433d99f03d9054f7a29a8ab73f501d7cde3380db7066248f23` |
| Replay | 98 | `90bb631c77c279bf3780650447bc5c0dc96d631a795dd1ec20f7ccc2c501501d` |

## 12. Which parent did the recipient authorize?

A colleague has the original Replay digest and all four items.
Before repeating the calculation, compare the **bound question**
and its revisions and premises under [15 §4 steps 1–2](../../spec/alg2/15-replay.md#4-what-a-recipient-checks).
The recipient independently specifies the invocation, including
the parent position and the publication choice, accepts the
exact context and permits every declared site unless varied.
Agreement here leaves evidence, actual demand and results to check.

Use §10 at 1200, batch false, z false. Keep the same 194-octet
Basis throughout. Filter stays idle. Unlike §10, let A and B
refer to different snapshots of the same source. C must inherit
the revision of its chosen parent. If A has revision 11 and B
has 12, with the empty context, the two possible reports are
as follows. Revisions here are single hex octets.

| Parent | C | Item | Octets | SHA-256 |
|---|---|---|---:|---|
| A | 11 | Invocation | 184 | `60ea568ce34beb0e213ee2aeceb337e0434b9237c49e2e60a1840272802897f7` |
| A | 11 | Evaluation | 91 | `5971913f0e706c5ec5e4ee80a430099b34b6a72186c0394583e97148bf9cabf1` |
| A | 11 | Replay | 98 | `8be239b8fcfdb6b0202489ad10dd0be606786d16a2c397f162c1018ada4c0bd8` |
| B | 12 | Invocation | 184 | `9ad274b06e50f0ab3736946926b3c5d802cd24b6c8339197a7d0d77fe3255328` |
| B | 12 | Evaluation | 91 | `b89bb0ab4b3841c0c42271d4791516e45535d0c41ef6ddf9ab2b85e0d9569f2f` |
| B | 12 | Replay | 98 | `718fffd31249606ef1efe34340c1be0de0baddf31f2ef8914d67c5bbff3c5aa3` |

Generate 96 claims, in this order from slowest to fastest.

1. Parent position 0 then 1 in the invocation.
2. A’s revision 11 then 12.
3. B’s revision 11 then 12.
4. After A and B in the evaluation’s revision list put
   nothing, C 11, C 12, then both C 11 and D 11.
   D is unbound.
5. Empty context, then the reviewed record of §10, then
   that record with only the declaration replaced by the
   ASCII octets of "checked external grant".

Recompute all enclosing digests. Every item decodes on its
own. Give each claim its own expected Replay digest. For each
claim independently enumerate the 24 recipient choices in
the same order, omitting step 4. The recipient binds C to
the selected parent’s revision and leaves D unbound. Each
nonempty context stands for a distinct premise assumed
established for that choice.

Of 2,304 comparisons, 1,536 differ in context. Of the rest,
384 differ in the invocation at octet 174. Of the remaining
384, 360 differ in revisions. The 24 matches each belong
to a different claim. Write 01 for a match and 00 otherwise,
one octet per comparison. The 2,304 octets have SHA-256
`16182b11ad09a61924a60348d4d13611b8acd3431e3c9aa670666ef22c330fc6`.

Concatenate each kind in claim order, retaining repetitions,
first for all claims and then only those with a match.

| Claims | Contents | Octets | SHA-256 |
|---|---|---:|---|
| 96 | Evaluation | 12384 | `77b9469331c887e0ef9a63034a5defa281205beb19046485928caeb4769af06e` |
| 96 | Replay | 9408 | `c7e967edce35fa175a1779f3d919543adeb92bcae5294bc576921560900b9e2c` |
| 24 | Evaluation | 3096 | `a836ceb670979f0c19c69e1bae39a825d33e135e44ceb91d2191b029799f53df` |
| 24 | Replay | 2352 | `892ceb7b9e3119de3a4c1608f8e3530fef6dedc329896dfa51a64fb8157328c3` |

Start with either matching row of the first table each time.

- Fix the expected Replay digest. Substitute the other row’s
  four items and matching recipient choices together. This
  self-consistent replacement fails at the expected digest.
- Keep Replay fixed and substitute the other evaluation, or keep
  the evaluation fixed and substitute the other invocation. The
  respective address fails. Both rows use identical Basis bytes.
- Supply Filter directly, choose another trust coordinate, change
  the unused z or deny the argument flow to Filter. Each loses
  the match. A changed trust coordinate that the caller does
  accept still names a different invocation.
- Give the recipient’s C the other revision. Binding itself fails
  at instructions[1]/slots[0]. With A and B both at 11 the two
  parent choices still give distinct invocations even though C’s
  revision agrees.

## 13. Which questions do the recorded entries describe?

Use the parent B row of §12 with A at 11 and B and C at 12.
Leave the invocation, Basis, empty context and empty list of
authentications alone. Replace the evaluation’s empty request
list with three copies of §2’s entry in order, replacing L by
A, B and C respectively. Change only B’s strict flag to false.
Keep all three authority triples as in §2. Update Replay and
take its new digest as expected.

Recover [q](../../spec/alg2/06-receipts.md#1-request-bytes)
for each entry using the authorized columns. All use source
53 and Time(0). The boundaries are 01, 02 and 03. Only C has
a cutoff, [[1,−1,false]]. Neither the strict flag nor the
authority triple contributes to q.

| Item | Octets | SHA-256 |
|---|---:|---|
| Evaluation | 565 | `db7617c4812d465c6743ded9d81134047f930fbbc68eeaa8bba74db279d7df79` |
| Replay | 98 | `9e95605ae76f091f2af01c83e44655fde1bb7a6ae6feaafb15cd2f700af9a0f0` |
| A’s q | 89 | `fb385c7a89633ad9af90f3df841c6d70e756be35c99e13a58f768e97f3453fa3` |
| B’s q | 89 | `da28507658a2bcbc38e7845f537da7c97cc9f7b5a8053c5c866197458445d1a3` |
| C’s q | 93 | `5c617c49469d5bdc6004a16ad45b739ea4d1699284602f9d78e2b20d14dfddf1` |
| The three q in order | 271 | `57f6759f6667551b6292aecf22ba2128289301b83e651de9a2541af7f6e04dba` |

The binding still matches. **The claim cannot verify.**
Relay demands none of these entries. In particular the
recipient must never send a question just because it appeared
in the evaluation.

Now give B the cutoff list [[1,0,true]] in both the invocation
and the recipient’s inputs. Keep C as given and deliberately
leave the old Basis in place. Update the invocation address in
the evaluation, then the evaluation address in Replay. Expect
this new Replay. The binding matches again. Only B’s q changes.
C’s list gives its whole scope after narrowing. Appending B’s
cutoff would add four spurious octets. Repetition would also
expose the stale Basis.

| Item | Octets | SHA-256 |
|---|---:|---|
| Invocation | 188 | `7bd540aa2cb1fb7a035a2d19cd4e8c7027c6ea5c86a0d36140009ca80d2c63b3` |
| Evaluation | 565 | `2471aa4f7d23d6b88dbe5ebc84a5dc1a5b842ebc1f4628ffb4b86f7d9a174601` |
| Replay | 98 | `afd6129e63de1fbbec29983115da415dc5f9f2537b75c7b89e597069fe81268c` |
| B’s q | 93 | `b78457ec8faa01c0f9f357013c6acfd3e86921edef51962730fb75f3217e8974` |
| The three q in order | 275 | `ab66edb7accacedd39a0fd6558b5a45e54c9e71cb4d3adff94ac2e28c2a3da3d` |

Contrast §9, where both distinct entries describe the very
same 89 octets of [receipts §1](receipts.md#1-question).
At Withdraw in §11 the two empty answers at n have different
questions. Each has 113 octets. Only offsets 32 (source 41
versus 4d) and 34 (revision 01 versus 02) differ, counting
from zero. These digests are for transcription.

| Request | SHA-256 of q |
|---|---|
| 4 | `0843eb4cb005c8dd3955d9481e63bf3871ba6d76a4c7f9499886ef265695e052` |
| 12 | `ed2677def4d356ba80a19c885b119378646d3e39d4cab5a135dec7056221c023` |

Repeat the §5 edits one at a time with each new Replay
digest independently identified and the original recipient
choices. Replacing publicationProof in the context loses
the match. The other edits preserve the bound question,
revisions, premises and all 21 q. In particular replacing
request 4’s pin with 12’s leaves the source and revision
of request 4 intact. None of the edits can verify against
the original expected Replay digest.

## 14. Who vouched for the archive answer?

In §§14–16 check just the [coverage](../../spec/alg2/06-receipts.md#4-checking-portable-evidence)
of the entries a report lists. Identify each Replay by its
own expected digest and match the authorized question as
in §§12–13. Compare each recorded issuer set and every
pin with the recipient’s independent choices. Use only
the authentications in the evaluation. Each must be a
valid author proof of a required observation or receipt.
Keep even a second proof of the same body. Check agreement
within each question and inventory qualification across
questions. A strict entry needs a complete disposition.
Leave actual demand, strictness, rows and results for
[repetition](../../spec/alg2/15-replay.md#4-what-a-recipient-checks).
A passing case here can still fail repetition.

Use One at Withdraw from §11. For A alone change trust
from (T,01) to (T,02), with T the ASCII octet and the
choices in hex. T now accepts J and K for A’s incoming
negates question at n, K alone for all other questions.
The resulting invocation occupies 461 octets at
`02f69d02f146f4c7e721ae0f3a17edf62863cefb159b2a83bfbeeb8c0b96a18d`.
Keep the four revisions, context and original Basis.
Use the new invocation digest in the evaluation.
Update both addresses in Replay as needed throughout.

First keep just request 4, now at position 0. It is
the only entry left in the evaluation. Use the bodies
and letters of [receipts §§5–6](receipts.md#5-did-the-archive-report-zero-rows).
Use the deterministic author proofs under the public
test keys. For each claim include exactly the proofs
of both named observations and every listed receipt.
Use the observer who authored each observation, including
K for Self. Order the triples by issuer J then K.

Enumerate claims from slowest to fastest changing choice.

1. For K use P, T, S2, Both, Self in order. Here T names
   the observation listing W.
2. For J use SJ, PJ, TJ, UJ, VJ in order.
3. Set strict false, then true.

For each claim independently try all 25 recipient choices
in the order of the first two lists. Make every body
available by Ref. Only matching pins can pass. Here is
the result with those pins. A dash means neither strict
choice passes. C passes both. U passes only false.

| K / J | SJ | PJ | TJ | UJ | VJ |
|---|---|---|---|---|---|
| P | C | C | — | — | — |
| T | U | — | U | — | — |
| S2 | — | C | U | C | C |
| Both | — | — | — | — | — |
| Self | C | C | — | — | — |

For C the disposition is complete with qualification 1
and digest D except in S2,UJ (qualification 2) and
S2,VJ (32 zero octets instead of D). U is unavailable
with qualification 1 and no digest. Both lists two
contradictory receipts. S2 and SJ together establish
silence for both issuers. Neither situation supports a
decision. In all, 1,200 comparisons differ in the pins.
Of the remaining 50, 30 lack agreement or a speaker,
three require rows despite unavailability and 17 pass.
The passing evaluations contain 56 proofs in total.

Concatenate items in claim order without framing or
separators. Take each claim once before varying the
recipient. For decisions concatenate one octet per
comparison, 01 for a pass and 00 otherwise.

| Contents | Octets | SHA-256 |
|---|---:|---|
| All 50 evaluations | 106610 | `7e4e00ead23ea11b55d0ca96024ed720a590c90df884a0662e5a76614ef910d4` |
| All 50 Replays | 4900 | `53e0e991013b2f0f591aa6b609c21432d3e4d992fe65a8294211595bf95ba360` |
| Passing evaluations | 34794 | `44a5fd4eafb69c0be23b7e0510cb888fc331465ae7579a13816c01b44395779b` |
| Passing Replays | 1666 | `9fc8db85c046cc3654d91bc860aaf4c47efcec73dd968dd597565c7b19ec8bec` |
| Decisions | 1250 | `74df8e29cbd4932e66800f34398b363322e4fd57883268d8c234d0c19a64366a` |

Restore the other 20 entries with their original proofs
and pins around the changed entry at position 4. Keep
the changed invocation. In each row use matching pins.

| K, J, strict | Evaluation octets | Evaluation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| S2, UJ, true | 12128 | `45bee5bbc4d93d1d5c8cd3c1fd5eb8b2054e5b4df16960700d9607c3adc63bb2` | `cb72ed6f65fc1db0589347c091885968c61c0b1b2613efb63461231abcc65f36` |
| S2, VJ, true | 12128 | `de6ce0eda862a2295807d7d95acb81ecf9ea138667c7268cce88a8795fa156f3` | `eff5bbd832abebf632b8e69be2f9f3466b84d118cf02b96a70160f498df0db99` |
| T, TJ, false | 12297 | `b4c938741ded8a5b50682f520811fb925425cd11b7f9c4f94b72c71adbe0f8b6` | `1642209a8dfb8c080ea083ad662fd4d51fb493148c487f724d1548d981def0a7` |

The first now fails. The other archive questions establish
qualification 1 for that same inventory. The second still
passes coverage. The committed digest differs from the
actual response digest. The last passes coverage too.
The program needs rows from the archive at n even though this
entry claims only a probe. Neither can verify as a run.

## 15. Which copies can a recipient distinguish?

Return to the four-proof case of §9 with (z, aa).
Both entries ask the same q and both require evidence
of J’s silence as well as K’s receipt. J’s deterministic
co-signature on C has proof digest
`4a68cfe500866a557949335bd67257acde687f706394074d63b988cc60d304eb`.
It establishes no authorship of C.

For masks 0 through 63 set authentications to the
indicated subset, with bits from low to high selecting
Y, Z, X′, X, Y8 of §7 and the co-signature. Sort by
complete bytes. The order with all six is co-signature,
Y, Y8, Z, X′, X. Update the evaluation address in Replay.
For each claim vary the available bodies by a second mask
0 through 7, low bit first for K’s observation of J’s
silence, then O, then C. Use the same local holdings for
both entries. Require both independent rosters.

Only proof masks 7, 11 and 15 with body mask 7 pass.
Y8 inside the report defeats the check even alongside Y.
A valid co-signature inside it also defeats the check.
Either beside the report is irrelevant. Neither X nor X′
alongside the report can supply a missing authentication.
A missing silent observation fails even if both proofs
of C verify. Use the concatenation rules of §14.

| Contents | Octets | SHA-256 |
|---|---:|---|
| All 64 evaluations | 71488 | `34cf7a720420b13ac4cbefd4469e9f2d994f56eb4e47176f1fabdb38a09360e4` |
| All 64 Replays | 6272 | `b56d908196f25571776d47d8910fd58d2907bda7b399a360c15201f2129ccf6f` |
| Passing evaluations | 3520 | `3865b6ea0a752c011eb04ee26fd170f98951077e21df0cf44d1c3774a27fabc4` |
| Passing Replays | 294 | `c3fb56785c8da56c7a50b323984e230e30cc2acde2db313c46f12961728848a8` |
| Decisions | 512 | `1970ea1996f3cdfb3c94d868220c82f345dcd9fdbf051a57c9eb37f035638503` |

At mask 15 each entry leads to proof 1 of the silent
observation, proof 0 of O and proofs 2 and 3 of C.
There are six body appearances and three distinct bodies.
Each proof leads back to both entries. Those links express
what the proof supports. They cannot tell which delivery
of §9 occurred.

Change only z’s trust to (54,08) in hex. Under that
choice the recipient accepts only K observed by J at O.
Keep both issuers for aa. Remove the triple for J at z,
retain all four proofs and update the invocation and
evaluation addresses. Keep the Basis address to isolate
this check. Both q are unchanged.

| Item | Octets | SHA-256 |
|---|---:|---|
| Invocation | 160 | `00b9bd17c525716d4ba51cbe373f8e030e3e1a2db06293a178bcc186d5d1b5b1` |
| Evaluation | 1183 | `30d95609652b93a3c10984511bfb09d8a536f9614bb176e722373e4b21bf1ebc` |
| Replay | 98 | `1a50513561f86e946b81ca6bbf98da00e50a27b3dead9c134f4e43f31869d8ee` |

This passes with five body appearances. Proof 1 now
supports only aa. K is issuer position 1 at aa and 0
at z. Both receipt proofs still support both entries.
Applying either roster to both names fails. So does
exchanging the two rosters. Repetition would expose
the unchanged Basis.

## 16. Does the receipt still have an author?

Return to the original 21 questions and independent
[handoff pins](handoff.md#4-what-must-travel). Use the
coverage bodies alone from the withdrawal file, without
the row bodies. For each entry in evaluation order take
the four positions of §11 in column order after Request,
each as a single octet. For request 4 these are decimal
21, 14, 44, 40. For 12 they are 24, 13, 47, 22.
The 84 octets concatenate at
`76489d78c275fe53d790c22a491751756fa1e101e099a1ae24f507ef6d6f1d83`.
All 21 commitments pass, including eight to empty sets.
The same coverage suffices for Two with its own inputs.

Add the [second proof of the archive receipt](receipts.md#two-proofs-of-one-receipt)
to the evaluation and update Replay. Separately, remove
authentication 40 from the original and update Replay.

| Edit | Evaluation octets | Evaluation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| Add | 12025 | `09be12963f52707a960947d7828d2cdb286a3ad022d6905c01876ef246d547d3` | `d1db679e9b6ded5bdc9cc4299948225d5220fc048f08be6fe2d8c43b7c9f5eb2` |
| Remove | 11687 | `723dd7175632a4f8a636a6a6d309ebd58c7d519bdf6eb20f869a5b3dc9bd9f2c` | `8ac095f04664060fa9dc44eb72915d18f6529dd315a21c01e91087e9e286e7e3` |

The addition passes. Both positions 40 and 41 support
member 44. The removal fails even if the second proof is
available separately. Withholding member 44 itself defeats
both positive cases.

Try the §5 edits under their new addresses. A changed
publication premise already lost the match in §13.
Giving 4 the pin of 12 fails the independent pin check.
Removing proof 14 leaves the archive observation without
authentication. The added publication proof is valid
in its own role but extraneous here. All three fail.
The edit confined to the Basis still passes coverage.
A later check must compare that Basis with what ran.

## 17. Which answers did the program need?

Use [15 §4](../../spec/alg2/15-replay.md#4-what-a-recipient-checks)
throughout §§17–19. For each report independently identify
its Replay by the updated digest. Accept the stipulated
premises, bindings, issuers and pins. Give the recipient
permission to inspect all four items and all their evidence
separately from permission to repeat the invocation at
its original level. Close the original routes. Supply
only the indicated local evidence. A failure to verify
says nothing about the outcome of a new run.

Start with the four-proof case of §9. Both names accept
J and K. Both can answer the same question. R’s argument
decides whether the program ever asks it. **Every report
below matches the authorized question and passes the
signed coverage check.**

Make 108 reports, slowest to fastest.

1. Bind s to (z, aa), then (aa, z). Keep both revisions.
2. Give r the empty Set of the same type, then the original
   singleton. Use this argument in the recipient’s inputs,
   the invocation and the Basis. With no key, the actual
   Basis has an empty request table and o is the empty Set.
   With one key, take the two entries from §9. Each has H.
   The actual o has one empty record.
3. In the **evaluation**, independently choose digit 0, 1
   or 2 for aa and then for z, varying z faster. Use 0
   to omit the entry, 1 to list it with strict false and
   2 to list it with strict true. Leave every listed entry’s
   triple and authorities unchanged. With no entries keep
   no authentication. Otherwise keep Y, Z, X′, X in order.
   Keep the Basis table from step 2 throughout.
4. Use the actual Basis, then change only o to its other
   value, then restore o and reverse only the Basis slot.
   The table stays in name order. Recompute all enclosing
   addresses after every change.

For each report vary the **available row evidence** at
aa and then at z, varying z faster. At each name supply
no response or bodies, H alone, then H with A. Availability
means the recipient can supply those bytes for that entry
when demanded. The other name’s delivery cannot substitute.
A separate copy of a response embedded in the claimed
Basis is never a fallback for this experiment. An authorized
caller may reconstruct H from its pair before the check,
as in [files §2](files.md#2-exact-replay-exports).

With no key, verification requires digits 00 and the actual
Basis. No delivery is needed. With one key, require 22,
both H with A and the actual Basis. There are 18 passes
without a key and two with one. Classify the other cases
by the first applicable difference in this list, independent
of how a witness orders its work.

| Difference | Cases |
|---|---:|
| No key but a nonempty list | 432 |
| One key but a missing entry or false flag | 432 |
| Missing H or A | 48 |
| Wrong o | 20 |
| Wrong slot order alone | 20 |

Concatenate each column without framing. Take all reports
once before varying the deliveries. For the passing columns
repeat the items once per passing delivery choice. Use 01
for verified and 00 for unverified in the decision string.

| Item | Octets | SHA-256 |
|---|---:|---|
| All invocations | 15390 | `b20127b858094f7690529ad07f3a420c14df559cf64fe617b565467e6bb04e70` |
| All evaluations | 111948 | `f674c0eee1277587e2a76e11c43ce600218fc6d749fc8fae207e107bc369ee09` |
| All Basis items | 52866 | `81ae1a092881ea6d31544e311c9c6f9560720154b6e140bd856a1a3792322cf9` |
| All Replays | 10584 | `bc2c3074dd2be752a65a6e6fc29362e11ff6ee0f4a664265ffa250f0514229d1` |
| Passing invocations | 2570 | `59ec20b099d409b8e32832dd70e76436a6067142fe3a45d42f92e63a47b78992` |
| Passing evaluations | 4138 | `7adbce8e39aa083f60d755d7614f03953a35e82bef02b21ed6d96c8ec39e16e6` |
| Passing Basis items | 3894 | `90eb0d98d719ce064fb768608a263e72682da0aced3837e96a598ec5d063dbe0` |
| Passing Replays | 1960 | `803add6b63fceee1976f83b04c7e342cac6b5bc00a6aa8bf981d859e5d165e4a` |
| Decisions | 972 | `4248068ccca615ec598214af84c3e6da94d18275f16d1cca451aeb59ab5dbcdf` |

For a check on transcription, use (z, aa) and no key.
The following reports differ only in what the evaluation
lists and the corresponding addresses. Their results and
their entire Basis agree. Only the first verifies.

| Item | Octets | SHA-256 |
|---|---:|---|
| Invocation | 125 | `057969695a3b102618620ecdf6cedb611ae5ce2cbb0f88f7b90ca7051e2f3c89` |
| Basis | 121 | `f81692f32c92b495f1d6306a3e32617825001d20044715199b07e43d9e415845` |
| 00 evaluation | 87 | `c1fd97a110c03182e161edc84ce0ab5aca2d5886efe5937eb54ce7686497ef99` |
| 00 Replay | 98 | `dfc4bbea38c1819b9cd22300f1f35ce4af3ba728e2a0c5270f102e202d0cbfc2` |
| 22 evaluation | 1286 | `85d1c9d8156b9f88485a21052c04a29f907eeee416621a0b02b314705e229cca` |
| 22 Replay | 98 | `f8bd37c751e6b013b3315a2690edaa1f69c45066e8fb0ed121f5d4508d9b4c5c` |

Finally start from §9’s four-proof case with (z, aa).
In the invocation and the recipient’s own argument flip
just the low bit of the last octet of the key’s Ref, from
55 to 54 in hex. Update the invocation address in the
evaluation and its address in Replay. Leave the original
requests, proofs and Basis intact. The recipient can
authenticate both listed answers. Neither question matches
the new demand, so neither response can serve it.

| Item | Octets | SHA-256 |
|---|---:|---|
| Invocation | 160 | `84a4ad04e0871a05a69caf87b7458cb64a17e1c181d6c3b9bf8a74ab3d6079c0` |
| Evaluation | 1286 | `526754ba1477b86041fa267f8b415f8015f1494e657fb3647abbfe149189c5ea` |
| Replay | 98 | `08525e40ab5c82918eaff958fc9426bfb1c44b0af4939a0d879da36588d6eae6` |

Return to the two trust choices at the end of §15.
Supply H and A at both names. The unchanged Basis fails
because it still lists J as silent at z. Remove just
[J, false] from the issuers at z in that Basis. Keep
both issuers at aa and the same evaluation. Update the
Basis address in Replay. This report verifies.

| Item | Octets | SHA-256 |
|---|---:|---|
| Corrected Basis | 822 | `676450e33097925378eb07bc765067d6a36c3992b7b941794f8960b180511d05` |
| Corrected Replay | 98 | `f741a066f97b07b8f1d055965f7f53514cef37c02790f6b53e91e17cdc680334` |

## 18. Can both answers be right?

Use R with one key and s = (z, aa) as in §17. This time
accept **K alone** at each name. Keep z exactly as in §2
apart from the name. Its trust is (54,07) in hex, revision
01. Use O, C, Y and X, H and A. For aa use trust (54,08).
Take revision 01, then 02. In each case aa reports
[the empty answer E](typed-bytes.md#3-the-body-index),
130 octets. No row body supports E.

For aa form q with that revision. K issues a receipt
for q with qualification 2 and the digest of E. J observes
just that receipt for K under token h'0a'. Use their
deterministic author proofs as in §2. The recipient fixes
these pins independently under the two trust choices.
Include the two triples in their respective entries, both
strict, and all four proofs in wire order. The Basis
records K speaking at both names, qualification 2, E at
aa and H at z. The claimed o is the singleton at both
revisions.

Both sets of signatures check. Each response checks
individually. Both claims have the same invocation and
Basis. **Only revision 02 at aa verifies.** At 01 the
two components are aliases for the row test of
[04 §4](../../spec/alg2/04-coverage.md#consistency-and-refusal).
The body at z implies the Header missing from aa. A fresh
read with those inputs refuses `incomplete` at instructions[0].
At 02 the snapshots differ. The completed miss at aa and
the hit at z can coexist. Withholding E still prevents
verification.

| Item | Octets | SHA-256 |
|---|---:|---|
| Invocation | 160 | `5028048c8f87ae23ab2258db72232d79ae4dc82a9c324307c3e83095fc710605` |
| Basis | 665 | `eb0ae71fee3b14f005b4010c6f2e4d8413fef0ab098e6a09e22b7274cd5c0fdc` |
| aa 01 q | 89 | `4e6767e0ea91b9af7d2432a95775035d1ea1ac1ab51c7ab62930bf0bc78fc57b` |
| aa 01 receipt | 239 | `29dc7025fb74957fbf39f564aa37cb4e78d2c83db287900542ff1e9bb48125a4` |
| aa 01 observation | 278 | `37ea8c5f4ac30f60f92c38763b75c7151d832689ff04a1b17a7729206bd232c9` |
| aa 01 receipt proof | 167 | `e9b2f5fac590d69f32330da49c8ec6b3bac4d04aec47949c049d0750c9352d8b` |
| aa 01 observation proof | 167 | `38afb7559b8e0b09e3eb528c9433ca612e5a03e222ff3d485e9e1792ba021cbe` |
| aa 01 evaluation | 1080 | `63a6683dbd0b1e12a87fb65a1fba6d9d2f8ec5669b4d22e48aed75a291230bd9` |
| aa 01 Replay | 98 | `4a15a0de37745d72a9f90a799dfdea5ac65bb7cd34f9f48835839652c64a8e1a` |
| aa 02 q | 89 | `66b630bbb9710570c34a3585b0b0159bbf3af96e9c070eb4367861e4079bac3e` |
| aa 02 receipt | 239 | `732f6814d937047aed809376f3006049a8190d1a7a16e7ea819aa47fa08ab026` |
| aa 02 observation | 278 | `9115749d2b0dd4670d1e363b7b68c273d10ee27343792212ddc7715d56abe163` |
| aa 02 receipt proof | 167 | `be83b2396d3a62534534c21a61d7494d953bf8813b725aded316d309b831d4c5` |
| aa 02 observation proof | 167 | `fb4ba6d38132ce91a870ac4a539419c454cab0ae49e2156e1163909284b0f986` |
| aa 02 evaluation | 1080 | `b05c6b885859b759b4019f00309fbf4addd7a7f107d2f5bbf6df811c2be2cee7` |
| aa 02 Replay | 98 | `d5a38d667972c0f7661b1a6d8988cd1bb19ec6300467309b300b1572eda10f35` |

## 19. What survives a change in disclosure?

Use One at Withdraw from §11. Keep verdicts selected and
support designated. Suppose the holder retained the entire
record under independent permission even at a weaker
requested level, as allowed by [15 §3](../../spec/alg2/15-replay.md#3-the-replay-observation).
Change only the requested level in the invocation to each
value below. Give the recipient the corresponding original
choice and fresh permission to repeat it. Recompute the
evaluation and Replay. The original 7,480-octet Basis is
right for all four. All four verify. A recipient choosing
another level fails the invocation comparison.

Now empty just the support Set in the candidate pair.
Keep its type and the whole answer pair. The resulting
Basis occupies 7,339 octets at
`d8fd168bf3dfeec97cefa085d4451e33037a885190a19e125aa36221c138ca86`.
In the last row for each level, use that Basis address
in Replay. None verifies, even at Answer. The original
request controls disclosure. It cannot change the bytes
a holder needs to reproduce.

| Item | Octets | SHA-256 |
|---|---:|---|
| answer invocation | 461 | `737d8a9b2124cc5e26d67fe43c03dd44cdf6c262560aade6d847387f2cbac3ec` |
| answer evaluation | 11856 | `d4c80e29f3ac897eb18fd84d8550184c45eda3eeb93acdb3a014601fc600eb9b` |
| answer Replay | 98 | `991da519bb5d76af5c09b8dba4bf00da019aaa5b4b00bc42cbc2b9a8c2946949` |
| answer Replay with empty support | 98 | `f7d4e70db5edff3367691cd110dc63b7ea76c954359a904514a0d9c43e21d03f` |
| candidates invocation | 465 | `80adfc6a9be641b1ee23a3f1208f110925e7a88e9632809524b0064dd98ff2c9` |
| candidates evaluation | 11856 | `ef05040ac9a27b4c1b40a94eff4dd20580d74e0f3855bb123d6f3c050530a2d1` |
| candidates Replay | 98 | `9815eb64e66e19b1c26b7602abdca217f765d7cf7ec6215a338a197cda57b9d3` |
| candidates Replay with empty support | 98 | `3c5147f5725724459c1e494c29cfa51443e7139d9d25a65ee92ff8ef62ea66c7` |
| basis invocation | 460 | `ba51cd22b55760238252a343d4afc448358d917af59caa34186b66c87a64dcad` |
| basis evaluation | 11856 | `aba35241ed15e782671931262149dabd5b6abfca8863432d59cd2fd76836c157` |
| basis Replay | 98 | `217281b611f89224bbabeb08a4816b7101968e86e6dd38648fb3326bcc38ba15` |
| basis Replay with empty support | 98 | `348e634cdd1a8ce6837a7f46b2e97c2c941fca46bcf53af310b96ee31e604780` |
| replay invocation | 461 | `b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c` |
| replay evaluation | 11856 | `983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492` |
| replay Replay | 98 | `ef1507419a79f2a1f65789a48a2ad4a4ca28f69626aade2810e4162bb8b3d126` |
| replay Replay with empty support | 98 | `e49a63f0be679350fe3aa60c7414f700e59302946b965cac58cedc44835dceb6` |

Return to the original Replay level. For each of entries
4 and 12 separately, remove the entry and its two proofs
using the original positions of §11. In a separate edit
keep the entry and proofs and change just its strict flag
to false. Keep the original Basis. In all four cases the
recipient can establish every listed statement but cannot
verify the run. Both names must supply their own strict
answer at n. The same 114 octets answer both questions.

| Item | Octets | SHA-256 |
|---|---:|---|
| 4 omit evaluation | 11336 | `d9aac618501c3ce00cc03ff31879fb9337609607329e40d93e2a4042afab1cfc` |
| 4 omit Replay | 98 | `8019b63dfa42e7fa57c65658ffaf96c4b4b4e710e19633fd2b93141582a3c81d` |
| 4 false evaluation | 11856 | `fc8aee5d754686d9f257b8299f8d9124a1065de615fa8474cc5e17e5689bbac9` |
| 4 false Replay | 98 | `61914079a3fdaa97c91dfcb8c3cc54bf77142a418938bf405665e80910c70893` |
| 12 omit evaluation | 11336 | `65996b7ea78b7e3bec3728f30404c282f0f56ae158bdd7693d9b7c8662904526` |
| 12 omit Replay | 98 | `1e47c4b102fd74ffa986b31bb57d717a5aa001677ae0e95b34b36ae888b847b4` |
| 12 false evaluation | 11856 | `829858264230a8d6d2e995abcf34e09108dd6304e5c865d9e9803b3465d72bbd` |
| 12 false Replay | 98 | `c3f6e18e66bb10c6850b28d9a92466ad38dc130b414173a856605e9def46bbbe` |

With the original items omit each of the 21 responses
in turn, including each of the eight empty ones. Then
restore the responses and withhold each distinct supporting
body in turn at that request alone. Count a body again at
a different request. There are 15 such pairs of request
and body. All 36 checks fail with these holdings. In
particular the caller can withhold a witness even if
another question has a copy.

Why 15 when §11 has 16 rows? At position 19 the two
Pointers both come from member 50. Supply its 218 octets
twice there, then just once. Both deliveries verify and
give identical items. Withhold both copies at 19 while
keeping the same body at 18 and 20. The receiver lacks
support for both Pointers at 19.

The second archive proof in §16 gives a different Replay
that verifies with both proofs. The removal in §16 fails.
The changed indexed proof in §5 also fails. Supplying the
original committed rows reconstructs a different Basis.
Supplying the altered proof row instead breaks the
commitment. No edit to a reported result can repair a
missing observation. Withhold just member 21 and distinguish
the unverified report from the [fresh refusal at instruction
24](handoff.md#5-try-to-get-the-wrong-answer).

## 20. Which grant lets the withdrawal act?

Take b and n from [the lab at Withdraw](handoff.md#1-what-to-trust-for-this-exercise).
A reader will honor the withdrawal n of b only if one
grant names both Refs and lists the requested Key. A
second test inspects the claimed author of n. It cannot
win. Does the reader still need the archive’s empty
answer about n when there is no seed?

Use the following program, Permit, supplied directly.
Use [chapter 11](../../spec/alg2/11-program-bytes.md).
The letters below abbreviate fully expanded types in
[chapter 05](../../spec/alg2/05-typed-bytes.md) field order.

- I is Set({ref Ref}) and R is Set({role Text}).
- G is Set({ref Ref, sourceSigners Set(Key), target Ref})
  as in [discovery §19](discovery.md#19-which-earlier-rows-support-this-decision).
- B is the body response type, Set({key {ref Ref}, value Header}).
- T is [the decisions type](../../spec/alg2/08-discovery.md#6-standing-and-outputs),
  Set({disposition Text, effective Bool, source Ref, target Ref}).

The five sections after the profile are

    [["D","relation",I],["roles","relation",R],["keys","relation",I],
     ["grants","relation",G],["wanted","value",7],["inspect","value",7],["idle","value",0]]
    [["u","indexed"]]
    []
    [["headers",["read","u","body",["keys"]]],
     ["fix",["correct",["D"],"u",["roles"],"u","u",
       [[[["exists",["grants"],["field",["row"],"source"],["field",["row"],"ref"],
           ["and",["eq",["field",["field",["row"],"g"],"target"],["field",["field",["row"],"pair"],"target"]],
                  ["member",["param","wanted"],["field",["field",["row"],"g"],"sourceSigners"]]]],"suppress"],
         [["and",["literal",[0,false]],
           ["exists",["headers","rows"],["field",["row"],"source"],["field",["field",["row"],"key"],"ref"],
            ["eq",["field",["field",["field",["row"],"g"],"value"],"author"],["param","inspect"]]]],"dispute"]],
        "ignore"]]]]
    [["keep",I,["fix","survivors"]],["decisions",T,["fix","decisions"]],["seen",B,["headers","rows"]]]

Permit has 857 octets and pin
`538676713fce715cd1a188864b0f5b2e29efa0579696e591a03cef96ad09c313`.
Select keep. Designate decisions and seen. Use Replay,
history, no batch, no restrictions, no publications and
the empty context record. Authorize all inputs, outputs
and evidence directly, including the grants as supplied
data. No assertion of grant authorship is implied.
Bind u to (M,A) with the coordinates, holdings and
independent trust choices of [handoff §4](handoff.md#4-what-must-travel).
Use the strict responses, receipts, observations and author
proofs there. Keep just the demanded requests.

Start with D holding b, roles holding "negates", keys
holding n, wanted K, inspect J and idle false. Use J and
K of the handoff. These are the five grants in typed order.

| Row | ref | sourceSigners | target |
|---:|---|---|---|
| 0 | a | {K} | b |
| 1 | n | {J} | b |
| 2 | n | {J,K} | b |
| 3 | n | {K} | b |
| 4 | n | {K} | a |

The read returns one row from M. Keep A’s completed miss.
At n → b both requested keys are n. In grants the group
is [1,2,3,4] and hits are [2,3]. The signer field is on
the grant. No proof lookup follows. In headers the group
and hits are both [0]. J is the claimed author of n.
Test 0 wins, test 1 is false. Visit n too. There are
no survivors. The one decision is effective suppression.

Number the original requests as in [§11](#11-which-receipt-backs-the-archive-miss).
Use this correspondence to [the file](handoff/withdrawal.cbor).
Proof positions refer to the original evaluation. Take
the indicated subsets in their original table and proof
orders. Each component retains its own independent pin.

| Answer | Original entry | Observation proof | Receipt proof |
|---|---:|---:|---:|
| M body n | 9 | 8 | 39 |
| A body n | 1 | 4 | 33 |
| M incoming at b | 10 | 3 | 29 |
| A incoming at b | 2 | 5 | 32 |
| M incoming at n | 12 | 13 | 22 |
| A incoming at n | 4 | 14 | 40 |

Use the [result forms](../../spec/alg2/12-result-bytes.md#1-result-content)
for the first two projections. In Basis retain arguments
0 through 5. Invocation includes all seven.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 60 | `d49ca0ad5d81ac3a5d4f8e89dff6cc8419fc37dc3f1a2c5f908659507cef37c6` |
| Candidates | 437 | `cfbeae8889c1c89e58892482b07b3364630befa017659d084d860d52c16b78c0` |
| Invocation | 901 | `49b3c80806646f6a7a52828e5a05e0c27491e4d64174569d44df0b76a87e0fad` |
| Evaluation | 3,158 | `9c7126cec719ea8a4e20657219628a1a459bddd72f6e5c7d1c0d8b0ec5231704` |
| Basis | 2,719 | `3353a7bafc070b43780c5bdee6504abf9fc4c730a3130f4ca5c0a5acedeaa820` |
| Replay | 98 | `fbb0b5ba91ec6af358fc1e2da3b0376f28242f0fa70d5b6f3d240653abb4a61b` |

Remove grant 2. The second hit of test 0 remains at
its new position 2. Both result items stay fixed.
The Basis is 2,581 octets at
`97d841347a75539be81afae8e3b5dfc35b84e9fbcb19218f627f0033b0535532`.
Its Replay has digest
`14ea6ee0b26e2d9ee5fdd6530837914b34e655af086eb5c9f8e52c539bf47043`.

Keep only original grants 1 and 4. One names b and the other
lists K. Neither does both. Ignore n → b, with effective
false. Keep b and drop both incoming questions at n.
The Basis is 2,004 octets at
`b13c88bb97f75aad8f5c993a1ff6e8dfc681133261230dba8d16528188fdf41b`.
Its Replay has digest
`a0c80bd17024dee58782a5bd6917c7eea12f86c7f962c0c3c2b1a79e1e44a67f`.

Restore all grants and empty D. Now neither test has
a pair to inspect. The read still runs. Both body entries
remain and there are no incoming requests. The Answer
is the original empty result. Candidates keeps seen
but has no decisions. The Basis is 1,672 octets at
`216a8c905ac5be1f55d8336eae57bc2fbe2b062317346099feae8c9617a37598`.
Its Replay has digest
`8052b80181556e775b4f1b06e92590a8d7866a9088e52a9b49fdeb8c14a7649e`.
Drop seen from the designation too. The two body entries
remain. This Basis is 1,444 octets at
`b1607779a1abde4ef88e6989b802a2f2798fc5f198f2f047b31f8ab51fab1d70`.
Withhold A’s body response at n in either case.
The Replay cannot be verified. A fresh run refuses
incomplete at instructions[0]. Selecting seen alone
instead runs just the read. Designating decisions then
gives invalid-binding at the root.

### Which rules fail before any read?

Start each variation from Permit. Re-encode the changed
program and use its own pin. Use A, E and F as in
[11 §4](../../spec/alg2/11-program-bytes.md#4-correction-rules).
Change the first exists unless specified. Check both the
standalone program and the resolved closure. Each row gives
`invalid-program` at the stated [declaration](../../spec/alg2/09-programs.md#4-validation-binding-and-sites),
before binding, even if the caller selects only seen.

| Change | Site |
|---|---|
| Set A to `["wanted"]`, a value parameter | instructions[1] |
| Set A to `["u"]`, a slot | instructions[1] |
| Set A to `["missing"]` | instructions[1] |
| In the second exists set A to `["headers","missing"]` | instructions[1] |
| In the second exists set A to `["fix","decisions"]` | instructions[1] |
| Exchange the declarations of headers and fix, leaving their operands unchanged | instructions[0] |
| Replace the predicate by the nested form below | instructions[1] |
| Capture w from the enclosing case below | instructions[1] |
| Set F to `["field",["row"],"sourceHeader"]`. A grant has no such field | instructions[1] |
| Set F to `["field",["row"],"sourceSigners"]`. E still gives a Ref | instructions[1] |
| Replace the predicate by `["param","wanted"]`, a Key | instructions[1] |
| Append a copy of fix named spare with A set to `["wanted"]` in that copy only. No output uses spare | instructions[2] |

For the nested form use

    ["exists",["grants"],["literal",[0,true]],["literal",[0,true]],["literal",[0,true]]]

For the capture, replace the first test expression by

    ["case",["some",["param","wanted"]],["literal",[0,false]],"w",X]

Here X is the original first exists with `["local","w"]`
in place of `["param","wanted"]` in its predicate.
Keeping the original X unchanged is valid.

For an unselected port, import a child named echo with
one relation parameter p of type G and two outputs left
and right, each of type G with operand `["p"]`. Give it
no slots, imports or instructions. Supply its exact pin,
interface and program. Insert this declaration just
before fix and use `["copy","right"]` as A.

    ["copy",["call","echo",[["p","relation",["grants"]]],[],["left"]]]

The child declares right but the call omits it. Refuse
`invalid-program` at instructions[2]. Selecting both
ports in declaration order makes this program valid.

## 21. How many ways can the same answer arise?

Run Permit as in §20 with the following changes,
slowest to fastest.

1. D empty, then D holding b.
2. wanted J, then K.
3. Masks 0 through 31. Use grant i iff bit i is set,
   counting from the low bit. Renumber rows in each
   resulting relation.

All 128 runs verify on their own evidence. The first
64 have no pairs. In the last 64, J needs bit 1 or 2.
K needs bit 2 or 3. There are 48 suppressions and 16
ignored withdrawals. The grant groups contain 128 row
appearances with 64 hits. The Header groups contain 64
appearances, all hits. Count 480 request entries and
960 authentications across the runs.

Concatenate complete items in run order, with no framing
between items. Count distinct byte strings before concatenating.

| Item | Distinct | Total octets | SHA-256 |
|---|---:|---:|---|
| Answer | 2 | 8,240 | `984767d30c7f3df95f7330401a6e18206fb942119ba3a2d403c981d9a83104b1` |
| Candidates | 3 | 51,408 | `4421fc2c8e63dddc750952307392995f31bf989a6a7d0889723db88e79b26c8b` |
| Invocation | 128 | 77,632 | `7146d07c95a2044a590ad49504683e6fadc57b33425c89f3dce021cd2fb34d20` |
| Evaluation | 128 | 254,464 | `567223ad863ad096a85ef2d509663497444568e697045f8f5124bcef5b14eb48` |
| Basis | 128 | 239,664 | `0d87b611854aef0f717574d8ba8c2d2b633511b3eb9e8e48dc679d9496224e81` |
| Replay | 128 | 12,544 | `7a27ed4d3143f85f7b046f515f3291fa14e4460f80a76f33519e86545eaab72f` |

In the final run change only inspect to K. The Header
group remains [0] with no hits. Both results stay fixed
and the 2,719-octet Basis now has digest
`1f0665ffc361d782dfdf6440108d283111b0f54428e182a7ef48ad2f839508ca`.
Instead change only idle to true.
Now even the Basis is unchanged. Both edits change the
invocation and the Replay. Dropping inspect from the
original Basis or adding idle fails the demanded argument
check, even in the first run.

Finally take the last run unchanged and vary just the
requested level. Keep the designation. Each row uses
the same Basis. Independently authorize inspection of
all four items and their evidence as in §17. Require
verification at the original level. Pairing a report
with a different requested level fails.

| Level | Invocation SHA-256 | Replay SHA-256 |
|---|---|---|
| answer | `78a62b333c75cf7ce07c68c77ca8dd1832570eafbb30ec403fb9f2e2c0bfc613` | `0d66cc09b9d4165818ee31a6568042bb6f831860528f2c3df1f5e71cd5544421` |
| candidates | `f3cf2e5fdd9f1fda10445e37b966cc61aa5b8ccf0392cb8e34f0740dcddf4fc9` | `28821a30639cfeb8d8d55c2468b97b95afdc2fe4e57622438bb1d8c141f8a8a2` |
| basis | `208a93299d017d8bd2fb3392aa2acacd3cb6b6c15c08279892f34724c1f80cfe` | `c0432848b5df125e84df344e15cc8651e574d606ec9bca4c54d91f516d19b83c` |
| replay | `49b3c80806646f6a7a52828e5a05e0c27491e4d64174569d44df0b76a87e0fad` | `fbb0b5ba91ec6af358fc1e2da3b0376f28242f0fa70d5b6f3d240653abb4a61b` |

## 22. Which pointer and grant count together?

A reader requires a pointer to the target and a grant
covering that pointer’s source and target. At c → b a
pointer names b and a grant for c lists K. Why does the
reader still dispute? Change just the requested role.
Can fewer hits remove the finding?

Use [discovery §20](discovery.md#20-which-pointer-and-grant-work-together)
in a program called Accord. Use I, R, G and T from
[§20](#20-which-grant-lets-the-withdrawal-act) above.
C is Set({disputes Set(Ref), suppressors Set(Ref), target Ref}).
Expand the types in [chapter 05 order](../../spec/alg2/05-typed-bytes.md).
These are the five sections after the program profile.

    [["D","relation",I],["roles","relation",R],["grants","relation",G],
     ["K","value",7],["role","value",2]]
    [["u","indexed"]]
    []
    [["fix",["correct",["D"],"u",["roles"],"u","u",rule]]]
    [["keep",I,["fix","survivors"]],["causes",C,["fix","causes"]],
     ["decisions",T,["fix","decisions"]]]

Substitute this array for rule.

    [[[["correlate",["grants"],
        ["extract",6,["field",["field",["row"],"p"],"target"]],
        ["some",["field",["row"],"target"]],
        ["and",["eq",["field",["field",["row"],"g"],"ref"],["field",["field",["row"],"pair"],"source"]],
          ["and",["eq",["field",["field",["row"],"g"],"target"],["field",["field",["row"],"pair"],"target"]],
            ["and",["eq",["field",["field",["row"],"p"],"role"],["param","role"]],
                   ["member",["param","K"],["field",["field",["row"],"g"],"sourceSigners"]]]]]],"suppress"]],
     "dispute"]

Accord has 710 octets and pin
`3ff0df7215fa1ce9eb4cb8e11d1051cdd2ca9c4a5550868d292fa923ca84b190`.
Supply it directly. Select keep and designate causes and
decisions. Use Replay, history, no batch, no restrictions,
no publications and the empty context record. Authorize
all uses directly. The grant rows are supplied data.

Bind u to (L,R). Component names are the single letters,
sources their ASCII bytes. Each has revision and boundary
01 hex, no cutoffs and trust (54,01) in hex. Follow
[discovery §8](discovery.md#two-roles-and-two-paths)
for bodies, questions and signed answers. K issues with
qualification 1 and J observes with token 01 hex. Use the
[deterministic author proofs](proofs.md#three-positive-proofs).
Take the twenty incoming answers there and the eight
pointers answers of [§18](discovery.md#keep-the-read-change-the-target).
This rule selects no endpoint fields. There are 28 strict
entries, 16 empty answers and 56 authentications.

Use seed f, roles quotes and uses, all seven grants of
[discovery §19](discovery.md#19-which-earlier-rows-support-this-decision)
and Key K. Set role to uses, then to quotes, keeping both
incoming roles. Require every key, group, hit and effect
in discovery §20. With uses, c → a and c → b share one
source read. Grant 6 lists K but names a. Grant 5 names
b but lacks K. So c disputes b and suppresses a.
That keeps a’s four hits from acting. With quotes
the two hits at a → f act and f falls. Both reports
verify offline.

| Role and item | Octets | SHA-256 |
|---|---:|---|
| uses Answer | 95 | `606d8be447566038f422f938fd547cae50c92a71852893dd47586abf46281c93` |
| uses Candidates | 930 | `e0a3fc606b4ee3aca50fd40361cb87a75b249d28d1f2aeee613bb9ca20bc2729` |
| uses Invocation | 1034 | `ebf33085759d54549ccccac985ff0b303a8696ebb043e25dab9b76b3ffe7ee3c` |
| uses Evaluation | 14448 | `3d6ee5e2395874b4b6956cfe4995b0f314cb67fb83be659c27fcc39fcc88a0e1` |
| uses Basis | 9905 | `8f49e47219f541c211480db5a3bda14c715aa5202c4e5b05945f5c320cc58279` |
| uses Replay | 98 | `f97b8a3fa00be754664286a37f64b1483db9b2d1bbc2318d150fdb691010444b` |
| quotes Answer | 60 | `d49ca0ad5d81ac3a5d4f8e89dff6cc8419fc37dc3f1a2c5f908659507cef37c6` |
| quotes Candidates | 928 | `a0b131f2884d968f15ac13a264283061d1023e8423593bb209f0f2cd742d5494` |
| quotes Invocation | 1036 | `ed09eb3c773ab28e7b0ac1576b252345314f5e732c04fd1fb87b796c5b928e3d` |
| quotes Evaluation | 14448 | `f3b59fec2b1261b704d81116151981565b5ea17ed74d0a1b80bd167ae6042d34` |
| quotes Basis | 9905 | `7a004c1b09d64881f93fe0276383a2adfb3d2020ce18e6c8465bef0f27f10374` |
| quotes Replay | 98 | `f4a080cf5c6e6ef0533168770175c7de54f523c157ea8fca14943a281b54d426` |

### What changes when a copy disappears?

Start from uses. Basis entries 12 and 26 answer pointers(a)
at L and R. Delete the first row of the indicated responses
in the claimed Basis alone. Keep both result records and
the evaluation. Update the Replay’s Basis digest and supply
each changed report at its own address.

| Edited entries | Basis octets | Basis SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| 12 | 9789 | `ec9b0d6cd98b1dcef1a0b9b5cbed6fd28cfc58880b4fdb388e0d9ad7c646e4a0` | `d0129951d27968719db8f4e4d5345efd1560c628ba2987e9d109eccefcc5eb84` |
| 12 and 26 | 9673 | `1beb95074430991b7248ce9684c2ed8696ffdda448401b9f1e96213f4c571d74` | `eea578d2ee9c0942cc063816fc18be4d30a12eedacc19b8478c0261f2811d5ed` |

Both conditional calculations pass. In the first, (0,3)
and (0,4) now lead only to R. The two hits at source
row 1 still lead to both stores. In the second only
authored position 1 witnesses a → f. Its hits are now
(0,3) and (0,4), each with both copies. Neither changed
report verifies with the original evidence. Compare
discovery §20’s fresh runs under changed commitments.

### Which uses of an earlier row are invalid?

Re-encode each edit separately with its own pin. Require
`invalid-program` in the program and in its closure, even
when the faulty instruction is idle. Use A, E and F as
in [11 §4](../../spec/alg2/11-program-bytes.md#4-correction-rules).
For both echo edits add the import ["echo", pin, interface]
to Accord’s imports using the child of §20. Supply the
child separately in the program table.

| Edit to Accord | Site |
|---|---|
| Set A to `["K"]`, `["u"]`, `["missing"]` or `["fix","causes"]` | instructions[0] |
| Change grants from relation to value with the same Set type | instructions[0] |
| In E read target directly on row instead of p | instructions[0] |
| In F read target on row.g instead of row | instructions[0] |
| Remove some from F, leaving a Ref | instructions[0] |
| Replace the predicate by `["param","role"]` | instructions[0] |
| Replace the predicate by the nested exists in §20 | instructions[0] |
| Wrap the test in the case below and capture w | instructions[0] |
| Append a copy of fix named spare with A set to `["missing"]` there alone | instructions[1] |
| Insert the echo call of §20 before fix and use `["copy","right"]` for A | instructions[1] |
| Move that call after fix with both ports selected | instructions[0] |

For the case use `["case",["some",["param","K"]],["literal",[0,false]],"w",X]`.
The original correlate as X is valid. Replacing its
`["param","K"]` by `["local","w"]` captures w. In the
echo case selecting both ports before fix is valid.

## 23. Which changes leave the finding alone?

Run §22 with the following choices, outermost first.

1. Bind u to (L,R), then (R,L).
2. Set role to uses, then quotes.
3. Bind parameter K to J, then K. The issuer stays K.
4. Take masks 0 through 7. Always include grants 0, 1,
   2 and 5. Bits 0, 1 and 2 include grants 3, 4 and 6
   respectively when set. Number the retained rows anew
   in typed order.

All five pairs remain in every run. Reversing u visits
f,b,a,c,d and reads sources b,a,c,d. In each run take
every source union row i and every retained grant j
whose target equals the Ref target of i. An Occurrence
has no such grant. Count a hit only if j names the pair’s
source and target, i has the chosen role and j lists
the chosen Key. Suppress on any hit. Otherwise dispute.
Resolve standing from d through c, then a and b, then f.

Across the 64 runs evaluate 960 combinations. Keep 160
hits with 280 contributing pointer copies, counting each
copy once per hit. Of 96 suppressions, 90 act. In 14 runs
f survives. Every report verifies. Concatenate each kind
of complete item separately in run order, without framing.

| Item | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 2 | 4330 | `eacb45c89f2299ea84da3174662d5afe4574de820d96cfbb4b7e8efe17691256` |
| Candidates | 6 | 59098 | `7d70dec2d18d9b2a4b1f429830983308bdb18187462d4987195956d02b7d9581` |
| Invocation | 64 | 55168 | `043d1f0fc23323fe70ccb73d8ba996e369828bd8c8c7463dfca909a0f9bfaa83` |
| Evaluation | 64 | 924672 | `32fec71dfce120aca1a6d2498ecc3187d3aa93ccf1f7b87682e2ca4ac85fd948` |
| Basis | 64 | 622490 | `9b66a4d5315d20db9625a894ecc4a6da6cafcd327773f4f13cc7fa5afd722197` |
| Replay | 64 | 6272 | `90981d5a31877992c3c7c56b10b7f7aa6341f1d052a16462f63848fb4dd30d6d` |

Finally repeat (L,R), uses, K, mask 7 at each requested
level. Keep the original Basis, including both designations.
As in §19 authorize verification of all four items and
their evidence separately. Require a match at the original
level alone.

| Level | Invocation SHA-256 | Replay SHA-256 |
|---|---|---|
| answer | `c0c0f1c73e6edd35765be6955214ac3c4d5986f5881fa2dc397fbfa463eb2bb4` | `72acf686ead3260a6bdf2eed20c929c5246987483d97f7980130e103e796e37d` |
| candidates | `5b48a0d063abef1d387c3fc7bb527ce2b3f8799c380c55cb836c7b560d8cd3a6` | `52839983dcba9ca1ab0efb4bf91458a00d34049bbb7324fa5b2f0daea0eb952b` |
| basis | `7207be4160a3ef8ffd0283481d32497a5715540ceb82fd2b7c88c958e3dc09b2` | `56420e484096b8f08a3e7c6a771bfb0ae6dd08a838f0b44f9e2e6099326bc882` |
| replay | `ebf33085759d54549ccccac985ff0b303a8696ebb043e25dab9b76b3ffe7ee3c` | `f97b8a3fa00be754664286a37f64b1483db9b2d1bbc2318d150fdb691010444b` |

## 24. Which ship came first?

The [two tools](two-tools.md) give the reader two reasons to say
ship and one to say block. Begin with the rows already eligible.
Which mapping wins? Can withdrawing the winner leave the answer
unchanged? In §25 the reader has to establish eligibility too.

### Prefer on supplied offers

[Prefer](prefer.cbor) occupies 989 octets, pin
`f5c7d3f6f924a1d88d4dcab3b05c96dd7eec996dda2abb919bebdbe2323be81f`.
Use the three parameters in order below. Use the Refs, Entity
spellings and test keys of [two tools §1](two-tools.md#1-who-published-what).

- requests is a relation of {key T}, where T is the record
  {destination Entity, root Entity}. Write t for (release,R).
- offers is a relation of {key T, mapping Ref, source Ref,
  value Text, writer Key}. Take this table in typed order.
  The mask selects a subset. Bit 0 is the low bit.
- preferred is a Key value. K is Engineering, L is Support
  and J matches neither writer.

| Bit | key | mapping | source | value | writer |
|---|---|---|---|---|---|
| 0 | t | m | e | ship | K |
| 1 | t | n | s | block | L |
| 2 | t | p | e | ship | K |

Instruction 0, board, summarizes offers on row.key for
requests. Let O compare `eq(row.writer, param preferred)`
descending, then row.value ascending. Use precisely these
reducers in declaration order.

| Field | Reducer |
|---|---|
| winner | first(O) |
| verdicts | list(row.value, O) |
| mappings | list(row.mapping, empty order) |
| values | collect(row.value) |
| count | count |

Instruction 1, choice, projects board to {key T, verdict
Option(Text)}. On None emit None. On Some bind pick to the
winning row and emit Some(pick.value). Select choice as the
answer, designate board and eligible (offers) as candidates,
in that declaration order. Use direct pins, history, batch
false, empty context, all grants and Replay unless varied.
No slots, calls, publications or store inputs. Every Basis
has all three arguments, even when the order never runs.

For requests = {t}, mask 7 and preferred K, the two ship
positions come from offers 0 and 2 in that order. The final
tie compares the whole row ascending. Winner is Some of row
0, including m. Block comes last from 1. Mappings is [m,n,p].
Values is {block,ship}, with producers [1] and [0,2].
Count is 3. The choice is Some(ship). Remove m (mask 6).
Now p wins, at input position 1. Choice stays fixed and
the verdicts list loses one ship. With mask 7, preferring L
puts n first. So does preferring J, by the second term.
Both give positions [1,0,2] and identical Candidates.
Their Bases differ. With no offers the requested row still
exists, with None, two empty lists, an empty set and zero.

| Item at t, mask 7, preferred K | Octets | SHA-256 |
|---|---:|---|
| Answer | 115 | `1d3a8dd0fc627cebf9d6405a725c789593a35c9d9982c1f4e44f7ad15e86b249` |
| Candidates | 995 | `85ae04275f2762d3448f14a54582d0f349230e2d151c53de8ee9526a41c59d75` |
| Invocation | 600 | `a648d9eb41be5cefc92840b024c10f48ecba02012447686a9e24c1708333f39f` |
| Evaluation | 76 | `1717cf0eefb01c2619e075be09444b3ffaeb6ec28f874d5d7a36e57b02e497a5` |
| Basis | 1543 | `1da11422443117cb32a455d3291f60329a452a661c459dae8e2f97bc68ded884` |
| Replay | 98 | `05e2f436eb881bbac5b5026a24b69dde611584099e42f98826f47698f89b903e` |

Keep those inputs. Vary only the requested level. The same
Basis underlies every check.

| Level | Invocation digest | Replay digest |
|---|---|---|
| answer | `f03f327c3886ebff46e74ac10b125507cfe0d0d55d586680505a1f44590da47e` | `becdeb688028f77fc7b3efba0121cb804837748584c9556c8476741aff98308c` |
| candidates | `aa6f928d49bda5e6af5c96e372a58be5e481846847897c343f233ac985037157` | `087841e97a48b1d8493349c51d779b329f90dc3b4c2d12f61a8af5f21b3cb277` |
| basis | `149d6df7c214f9d91fb06847510787a9ea38c771d7ec8aceba10478c3fc5ed02` | `62be8f3e1f46069bf693f372e80950ed332db93169979f4f2078c0701b251ec6` |
| replay | `a648d9eb41be5cefc92840b024c10f48ecba02012447686a9e24c1708333f39f` | `05e2f436eb881bbac5b5026a24b69dde611584099e42f98826f47698f89b903e` |

### All 72 reports

Visit the empty request set, {t}, then {t,(z,R)} where z
has the single Entity octet 7a. Inside each visit masks
0 through 7. Inside each mask visit K, L, J. Use Replay.
With two requests and a nonempty group at t, the empty
z group sorts first in board because count precedes key.
Choice still sorts t first. Concatenate each column of
complete items in run order, without separators.

| Item | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 7 | 8004 | `d5ff9b40f97750b09691e22ec17bf19721420d570fb0428444fe46c535bceb90` |
| Candidates | 30 | 48648 | `c1ed83006246c9707045aa1710532a7908406f379ceb6bfe4e26358dfe304a3c` |
| Invocation | 72 | 30168 | `5eb0f05d0c520d799b719a2364392f33045b86bd06d4cb4d7aaf2b0a3f30e104` |
| Evaluation | 72 | 5472 | `a74de7d814137213a0f13b8f46a3902616f45993c68c153a8d8728c38a46a553` |
| Basis | 72 | 75072 | `d9a9c74c7ef95e8e3c1097ab0d0c9acd0577b59e4d4745e1c4c6944aed6be34b` |
| Replay | 72 | 7056 | `ffffa7beda92bdee02881336347effbc9f3d66ce8b2d9218c4b3a4e91cff967c` |

For a separate check write the number of board rows, then
for each in result order write the request position, length
of verdicts and the producing offers position of each verdict
in list order. Use one unsigned octet per number, zero-based
positions in the actual sets after filtering. For the last
run this gives `02 01 00 00 03 01 00 02`. Across all runs
there are 72 board rows, 42 winners and 72 verdict positions.
Concatenation gives 288 octets at
`4ff9e76b0c9c5aaea891111ae675fefc77764c7c1af207c67264a3b94e21508e`.

### Follow both copies

Use a separate program with the same board instruction.
Request both keys, use K and take all three offers at t.
Add three more offers changing only the key to (z,R).
Project board to the single field verdicts, then expand
that field. Two board rows project to one row. The list
has three positions. In position order their offers
producers are [0,3], [2,5] and [1,4]. Each pair includes
one producer from each copy. The first ship position
receives nothing from the second ship position. Opening
the same list from a supplied relation alone gives the
three positions with no links back to offers.

### Which orders are valid?

Edit Prefer one way at a time and repin. These edits all
give `invalid-program` at `instructions[0]` before binding,
even with no requests or offers. An unused copy named spare
after choice with the same fault gives `instructions[2]`.

| Edit | Fault |
|---|---|
| Drop O from winner or verdicts | Missing order operand |
| Give winner a value term before O | Extra operand |
| Replace O by the Text asc | Order must be an array |
| Remove the direction from one pair, or add a third item | Wrong pair length |
| Replace desc by DESC, empty Text or true | Bad direction |
| Use row.count or row.winner as a term | No such field on offers |
| Use param offers in the last term | Relation in value position |
| Compare writer with literal Text K | Unequal types for eq |
| Use local pick as a term | No enclosing binder |
| Wrap a term E in case(some(E), E, choice, local choice) | Collision with an instruction name |
| Use row.verdict as the list value | No such field on offers |
| Call mappings winner, or rename verdicts to key | Repeated or reserved name |

As positive controls use an empty order on winner, repeat
the same order pair twice or order by the whole row. With
all three offers, the empty order chooses m even for L.
Prefix O with a constant Bool. This changes the pin and
leaves every group, position and output unchanged.

## 25. Whose verdict counts after checking the author?

[Choose](choose.cbor) makes the Engineering-first choice in
[pressure test 1](../../spec/alg2/pressure-tests.md#1-can-a-stranger-connect-two-tools-without-teaching-them-each-others-vocabulary).
It occupies 6,977 octets, pin
`d271f20483e32ed372a765156684c14e3fc9f7a8995e8139c3ba8b39606ff757`.
Keep [Connect](two-tools.md) through instruction 38 with its
parameters and slots. Append preferred as in §24. Replace
instruction 39 and the outputs. Use §24’s selections,
history, batch flag, direct pin, empty context and permissions.

| Instruction | What to check |
|---|---|
| 39 sources | Project distinct source Refs from kept |
| 40 bodies, 41 marks | Read body then proof in tools for those Refs |
| 42 signed | Match headers to proofs on (Ref, author) against (Ref, signer), present |
| 43 paired | Join kept to signed on source Ref |
| 44 offers | Project to §24’s offer row with the author as writer |
| 45 board, 46 choice | Use wanted from 0 and offers from 44 as §24’s two relations |

For each row below take the holdings, complete answers and
proofs of two tools §§1–3. Use the variant of 09 in §2 as
the last row. Each key at 40 and 41 goes to both E and S,
including the component that holds no such body. The totals
include earlier instructions. Entries count distinct requests.
With one accepted issuer and its observer, each entry
has two authentications.

| C | E revision | Refs at 40 and 41 | Uses | Entries | §24 mask | Winner for K |
|---|---|---|---:|---:|---:|---|
| 01 | 01 | e,s | 29 | 29 | 3 | m |
| 02 | 01 | e | 25 | 23 | 1 | m |
| 03 | 01 | empty | 19 | 15 | 0 | None |
| 05 | 01 | e,s | 33 | 33 | 7 | m |
| 09 | 02 | s | 35 | 35 | 2 | n |
| 09 | 03 | e,s | 37 | 33 | 2 | n |

With requests = {t}, each mask gives exactly §24’s Answer
and Candidates at the same preference. In 05 the contributors
of Connect are m,p,n by filing position then mapping.
In Choose the offers are m,n,p by Ref within t. Both m and p
still trace to e and its one author. At 09 with E revision 03 the correction
no longer suppresses e. Its completed empty proof answer
also leaves it without a matching author proof at 42.
The body and proof questions at e reuse four earlier entries.

At 01 with preferred K withhold the incoming negates answer
for n in C. Require incomplete at `instructions[11]`. Restore
it and withhold just S’s completed proof miss for e. Require
incomplete at `instructions[41]`. In both cases the original
report fails verification with that delivery withheld.

In a separate edit to 01 give E revision 04. Replace e’s
author proof by L’s valid co-signature of e. Keep the other
holdings, including L’s author proof of s. Neither proof
authorizes e. Only n remains. This report can be reproduced.

## 26. What did the mean count?

In [§24](#24-which-ship-came-first) the two ship mappings m
and p point to one Engineering assertion e. Support has
one block mapping n, from s. Give ship one point and block
minus one. Does the balance favor shipping? The answer
depends on what the reader counts.

### Tally on supplied offers

[Tally](tally.cbor) occupies 1,092 octets, pin
`1ede628952b771e5d12efafd30757ef3e705030064cd06d50cc4d2e28185227e`.
Take requests, offers, t, (z,R) and the mask from §24. Keep
the first two parameters in that order. The third parameter
is credit, a Number value. Use §24’s direct pin convention,
history, batch false, empty context, all grants and Replay
unless varied. No stores or calls.

| Instruction | Operation |
|---|---|
| 0 distinct | Project offers to {key, source, value}, copying each field |
| 1 byMapping | Summarize offers on row.key for requests |
| 2 bySource | Summarize distinct on row.key for requests |

For both summaries take V to be
`if(eq(row.value, literal Text "ship"), param credit, literal Number −1)`.
Declare total = sum(V), n = count and avg = mean(V), in that
order. Spell out V twice. Result fields in typed order are
avg Option(Number), key T, n Number and total Option(Number).
Declare these four outputs in order.

| Output | Relation | Selection |
|---|---|---|
| mappings | byMapping.rows | Answer |
| sources | bySource.rows | Answer |
| eligible | offers | Candidates |
| evidence | distinct.rows | Candidates |

Here each source has one verdict per key. Projection keeps
one term per (key, source, value). Two different verdicts
from one source would remain separate. The reader makes no
claim that different sources are independent.

With {t}, mask 7 and credit 1, mappings gives
(Some(1/3),t,3,Some(1)). Its group is [0,1,2], m,n,p.
Sources gives (Some(0),t,2,Some(0)). Its group is [0,1],
e then s in Ref order. The two positions in distinct have
producers [0,2] and [1] in offers. At mask 3 both outputs
equal that sources row (Some(0),t,2,Some(0)). The source
terms stay fixed but e now has just one producer. At mask 6
the surviving ship comes from p. Masks 3 and 6 agree at
Answer and differ at Candidates.

| Item at t, mask 7 and credit 1 | Octets | SHA-256 |
|---|---:|---|
| Answer | 221 | `c9e89de80296fb17b77829f8506458fa38ddb77e230b6c1c34ef96752964fd44` |
| Candidates | 834 | `1d4038c3cfbf241097dfa024f144a7fac98475b15d4bf63833cc79a64410cb42` |
| Invocation | 570 | `f5800e44e1a727aabf45198b61fa8a8f3a825348224bfec3e09be4846e02ab19` |
| Evaluation | 76 | `a68df34732df3b91cbb7d3173174ccdf460714e8521e6d569c2da16a73f7405a` |
| Basis | 1,351 | `c0b736d5953a778b10f26ae87924641ec7bcb01650d9486c41125ab8c0876d23` |
| Replay | 98 | `b35236deac328b06b8ca9e3cc78af816f585e259986b004e9819b059f102e8f4` |

Keep those inputs. Vary only the level. Keep the same Basis.

| Level | Invocation digest | Replay digest |
|---|---|---|
| answer | `007a8147a6ba382bdc173dc7f36f473055fe8d5b330534e60e06a44df889e992` | `a2db2b5988094804816a3826bf6bb21b22fe0ded8b84564ed3035535a702f9f0` |
| candidates | `7fa86d71768b82b9681ab3f7be0708b5595686045f56d90b6974927c48c00dcc` | `31546eacec5fc13656eae62e54dea77d7a3c1efca76d65d87f173aa08e1b022d` |
| basis | `b2643d1b7fc9eb143abe43b880b4a1b6e1171d3c660db5d6bbe7185b43950c65` | `f18549afdc9c40c5068c5693a9c839cbf720e0aa46a7ff0bcba44c13559eaeb2` |
| replay | `f5800e44e1a727aabf45198b61fa8a8f3a825348224bfec3e09be4846e02ab19` | `b35236deac328b06b8ca9e3cc78af816f585e259986b004e9819b059f102e8f4` |

### All 96 reports

Visit the empty request set, {t}, {(z,R)}, then {t,(z,R)}.
Inside each visit masks 0 through 7, then inside each mask
credits 1, 1/2, 1 + 2⁻⁶⁰. Use Replay. Concatenate complete
items by column in run order, without separators.

| Item | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 30 | 20,600 | `a90bca22626eb6d58a5d7a05cc131a6120fb29cc1fed9889219dece9913ba315` |
| Candidates | 56 | 58,544 | `dd01c243bd3130441acf5d9cc335160dd977273367c9e55357165341bb0f5ecf` |
| Invocation | 96 | 37,760 | `0c5ef434dcf7085e081926c1484145f62096543c3da24ece4219c559056dd9f8` |
| Evaluation | 96 | 7,296 | `91c2ea818cf10f78136aa477c5c196f9988b3352ee3db4b4ccb8f33dae110fe5` |
| Basis | 96 | 91,216 | `0399f1713261f6106bd269034304d9a54ecc0910d4b8c5eccb635d85936cd9f2` |
| Replay | 96 | 9,408 | `6397cba72b2f7c9d5f850f0213a6078598519bf06d24f8621284aa55878b751a` |

Let u be the number of selected ship bits (0 and 2), b the
block bit (1) and c the credit. At t, for mappings take
a = u and for sources take a = min(u,1). Each group has
n = a + b terms. For positive n the total is Some(a×c − b)
and avg is Some((a×c − b)/n). At mask 7 the last credit
gives a sources mean of exactly 1/2⁶¹. Rounding credit to
binary64 would give a tie. Credit 1/2 makes mappings tie
and gives sources a mean of −1/4.

With zero terms, n is zero and both numeric options are
None. Every requested (z,R) gives such a row. With both
keys and any offers, (z,R) sorts first because avg comes
first. With neither group populated, t sorts first by key.
No requests gives two empty output sets. All three arguments
remain in every Basis, even for mask 0 or no requests.

### Which expressions are valid?

Change just one reducer at byMapping. Require invalid-program
at `instructions[1]` for each edit. Repeat on bySource at
`instructions[2]`, even with both answer labels redirected
to byMapping and no candidate designation. Recompute the
program pin for each edited program.

| Edit | Fault |
|---|---|
| Give sum no operand or mean two operands | Arity |
| Use row.value for total or Some(credit) for avg | Text or Option instead of Number |
| Use row.n in either expression | No reducer result on an input row |
| Use param offers or param absent | Relation or unknown value parameter |
| Wrap V in case(some(V), V, bySource, local bySource) | Binder collides with an instruction |
| Rename avg to total or key | Duplicate or reserved field name |

For a valid variant change only avg’s expression to
`sub(literal Number 0, V)`. At {t}, mask 7, credit 1, mappings
has total Some(1) and avg Some(−1/3). Sources still has both
Some(0). As a separate selection on the original pin ask
only for mappings. Eligible is a valid candidate. Adding
evidence gives invalid-binding at the root because distinct
is idle. With sources alone both candidates are available.

## 27. Which source supplied the second ship?

[Weigh](weigh.cbor) occupies 7,088 octets, pin
`9b83245202d114a990d45fa9cbf4ecdf1e1c609d62c3d730d304cd1d825efd06`.
Keep [Choose](#25-whose-verdict-counts-after-checking-the-author)
through instruction 44. Replace preferred with credit.
Append §26’s three instructions as 45–47 and use its four
outputs. Use wanted.rows from 0 as requests and offers.rows
from 44 as offers throughout. Keep the remaining inputs of
§25. This includes the trust choices and the empty context.

Use credit 1. Each row gives exactly §26’s Answer and
Candidates for {t} and the indicated mask. The questions,
uses, entries and authentications are unchanged from §25
on the same holdings. The program pin and invocation change.

| C | E revision | Mask | Mean per mapping | Mean per source |
|---|---|---:|---|---|
| 01 | 01 | 3 | Some(0) | Some(0) |
| 02 | 01 | 1 | Some(1) | Some(1) |
| 03 | 01 | 0 | None | None |
| 05 | 01 | 7 | Some(1/3) | Some(0) |
| 09 | 02 | 2 | Some(−1) | Some(−1) |
| 09 | 03 | 2 | Some(−1) | Some(−1) |
| 01 | 04, co-signature edit of §25 | 2 | Some(−1) | Some(−1) |

At 05 the first source term at 47 leads through 45 to
both offers 0 and 2. Follow them to m and p at 38. Both
reach the same e at 40 and K’s proof at 41. The other
term reaches n, s and L’s proof. Repeat at 05 with the last
two credits of §26, keeping the same holdings. Every total
and mean below is present.

| Credit | Mappings total | Mappings mean | Sources total | Sources mean |
|---|---:|---:|---:|---:|
| 1/2 | 0 | 0 | −1/2 | −1/4 |
| 1 + 2⁻⁶⁰ | 1 + 2⁻⁵⁹ | (1 + 2⁻⁵⁹)/3 | 2⁻⁶⁰ | 2⁻⁶¹ |

At 09 with E revision 03 the reader still asks both components
about e and finds no author proof. Compare the identical means
and the different sets of questions.

Apply both withheld deliveries of §25 separately at 01.
Require incomplete at 11 and 41 respectively, even though
the source total in the successful run was zero. Offline
verification of that report fails without either delivery.
Replacing Some(0) by None in the reported sources row also
fails verification with all deliveries present, even under
a new Replay address for the edited Basis.

## 28. Which side supplied the verdict?

At 05 two mappings say ship and one says block. Compare
each pair once. When both sides say ship, does one distinct
verdict still lead to both mappings? When two pairs disagree
in opposite orders, whose block is it?

### Compare on supplied offers

[Compare](compare.cbor) occupies 811 octets, pin
`0b56d0316a722e6634664e88d6cf6e8a5a6e654ddd23e37e91275d57b891405d`.
Use §24’s offers parameter alone, with its three rows at t
and the same mask bits. Use a direct pin, history, batch
false, all permissions, empty context and Replay unless
varied. There are no slots, imports or calls.

| Instruction | Operation |
|---|---|
| 0 cross | Join offers to itself on row.key on both sides |
| 1 pairs | Keep rows of cross where left.mapping < right.mapping |
| 2 ordered | Project pairs to {key = left.key, verdicts = List(Text, [L,R])} |
| 3 distinct | Project pairs to {key = left.key, verdicts = Set(Text, [L,R])} |

Here left and right select fields of the current row. L
and R select left.value and right.value. These are executable
expressions. Take outputs ordered and distinct, in that
declaration order, from their namesake instructions. Designate
eligible, the third output, from offers. Use the usual named
records and the rows port of each instruction. The output
record encodes distinct before ordered.

At mask 7 the join returns nine rows. Keep positions 1, 2
and 5. The following positions start at zero. The last
column gives the element positions reached from expressions
0 and 1 inside that pair’s Set constructor.

| Pair | Offers | List | Ordered row | Set | Distinct row | Elements |
|---|---|---|---:|---|---:|---|
| m,n | 0,1 | [ship,block] | 1 | {block,ship} | 0 | 1,0 |
| m,p | 0,2 | [ship,ship] | 2 | {ship} | 1 | 0,0 |
| n,p | 1,2 | [block,ship] | 0 | {block,ship} | 0 | 0,1 |

Thus the ship in distinct row 1 comes from both expressions
of pair 1. In row 0, ship comes from pair 0 expression 0
and pair 2 expression 1. Block comes from pair 0 expression 1
and pair 2 expression 0. Both blocks lead to n. Each List
position has only its own expression in each contributing
row. Follow both paths through the join even if the two
join operands have the same name.

| Item at mask 7 | Octets | SHA-256 |
|---|---:|---|
| Answer | 270 | `567c2faa36752465ecf8b14fb6347dd450d3594f4a1c7ec0f0e181afc17d9045` |
| Candidates | 718 | `fb28ba704db0babdc2ac6e586e99cadf5a6dbd32acfa98e8c67e8922bd7c0f69` |
| Invocation | 516 | `c2c7b91274cfb91a8cdec3f1cb7322fba64b55e62b7cef08eac2915840547c9f` |
| Evaluation | 76 | `288baedf4e78c3200c3703b4fa7ce3453fc47d784d98243725607c86c68c15e0` |
| Basis | 1178 | `4c79bd5b69948fbf9ce1baf10405e033433b06f6ffff93fed80464b9666b0684` |
| Replay | 98 | `ce7f20c66ac22ca037059778c686f5fb3f1c1094e3c8cdd16c3d564e287a3089` |

Change only the level at mask 7. Keep the Basis fixed.

| Level | Invocation SHA-256 | Replay SHA-256 |
|---|---|---|
| answer | `17d82760cfcf304fd42befb4f5b260744761a9becf460777fd56639f3350fa13` | `367b9e63c90ad707ce1dfbbefe453397824278d780bdd9f34cc751aef8140662` |
| candidates | `283d566b4cfde76abb0759714705fa125fc08646f8e91aec44063dbf635abd6c` | `38ad6a878acbbfb6091861330a89c86c507de510358886c7449f272cb418837f` |
| basis | `ab10983c8e9f0582e3a855881b346b8823d06afca6d626b9d3415f7ac6b89573` | `f084c4d59328284a1685f93c62d73c36473f778e3978383f0f610c3afaad4e0d` |
| replay | `c2c7b91274cfb91a8cdec3f1cb7322fba64b55e62b7cef08eac2915840547c9f` | `ce7f20c66ac22ca037059778c686f5fb3f1c1094e3c8cdd16c3d564e287a3089` |

### Equal results from different expressions

Make these separate edits. Keep each item expression intact.

| Variant | List items | Set items | Program octets | Pin |
|---|---|---|---:|---|
| 0 | L,R | L,R | 811 | `0b56d0316a722e6634664e88d6cf6e8a5a6e654ddd23e37e91275d57b891405d` |
| 1 | R,L | L,R | 811 | `6e76ef70c63aa6dc6711a2b52b57768a3903527932a0ab778264deefdd0df09c` |
| 2 | L,R | R,L | 811 | `58efce1ca74d84e7cc93d713725928314f06465cd5cc782cedce39acb94d0fe0` |
| 3 | L,R | L,R,L | 841 | `73fff0a93aa0991aa89e051e1b45193641cea2d7611b16f02bff4e274e1ff01c` |

Visit variants 0 to 3, within each masks 0 to 7. At mask 7
all four give the same Answer and Candidates. Reversing the
List exchanges the ordered result positions for pairs 0 and
2. Reversing the Set exchanges the two expression links for
each disagreeing pair. Repeating L gives three links to ship
for m,p. Even on empty, each edit changes the program pin
and therefore all four higher items. At mask 3, reversing
the List changes the Answer. With fewer than two offers
both selected relations are empty. Eligible still gives
all supplied offers.

For each run write the counts of pairs, ordered rows and
distinct rows. For each retained pair in relation order,
write its two positions in the filtered offers relation,
the ordered and distinct result positions, then the Set
element position of **each** item in written order. Use one
unsigned octet per number. Variant 0 at mask 7 gives
`030302 000101000100 000202010000 010200000001`.
Concatenate each column over all 32 runs without separators.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 5 | 6024 | `c9285f1f0bf287374aa4db67161f6226833d38d206815666fe5a25655ea1c0e6` |
| Candidates | 10 | 14632 | `387300787a8dca81922cde5935e36dc46dd742b2fad67bf53dd830b7e22d8f09` |
| Invocation | 32 | 10784 | `b0d150f9e60665725485d1e115bf1a756ac21f46eeb2721d8caffe39fec38044` |
| Evaluation | 32 | 2432 | `9868cfdf25a3377e32e2a8d329c5301ee419e80571cf8722fbc5a290823a859f` |
| Basis | 32 | 23624 | `2d22bfe56d1077fb6f5cd6a4d94860f65851ba28b3fc2becb841827a58c04ccf` |
| Replay | 32 | 3136 | `214e6c2a1fd12a45fe91b0889b9b6a6968669272e9737ed14fe0092a0f53a270` |
| Positions | 11 | 246 | `9888c7638ddd2004381d0fc0db87c8f1362319f79746512370340e25c732c528` |

### Open a collection and check its syntax

Separately append expand on row.verdicts of each projection.
Select both expansions. At mask 7, variant 0, get six List
rows and three Set rows. Each expansion retains its complete
left row. Both ship positions of [ship,ship] survive.
Opening the same values from supplied parameters alone has
no links to the pair expressions.

For each of instructions 2 and 3 change just its constructor
as below. Expect invalid-program at that instruction even
if its output is unselected and even with no offers. In the
idle control remove the affected output declaration and
select the other projection. Use [chapter 11 §2](../../spec/alg2/11-program-bytes.md#2-expressions)
syntax. A collection constructor always has three items.

| Edit | Fault |
|---|---|
| Omit T or append another operand | Arity |
| Use the Text "Text" for T | Invalid type item |
| Change T alone to Ref, keeping both Text items | The first item disagrees with the declared type |
| Replace the items array by false | Wrong shape |
| Replace R by the bare Text "ship" | Expected an expression |
| Replace L by left.mapping | Ref in the first position in place of Text |
| Replace R by right.mapping | Ref in place of Text |
| Replace R by Some(R) | Option in place of Text |
| Replace R by param offers | Relation in value position |
| Replace R by local pick | No such binding |
| Replace L by case(Some(L), L, pairs, local pairs) | Binder collides with an instruction |
| Replace R by if(true, R, right.mapping) | Unequal arm types |
| At 3 only, replace the constructor by a literal Set(Text) with payload [ship,block] or [ship,ship] | A literal Set must already be in strict order |

Use empty items as a valid control. At mask 7 the edited
projection has one row with the correctly typed empty
collection and all three pair contributors. Its expansion
has no rows. A single item R is also valid. Repeating L alone
as [L,L] yields two List positions or one Set element with
two contributors per pair. The [repeated true case](program-bytes.md#4-syntax-distinctions)
is valid for the same reason.

As a copy control at mask 7, variant 0, project pairs to
a field of type Set(Text). Use if(left.value = right.value,
Set(Text, [L,R]), Set(Text, [R,L])). Expand the field.
For {ship} both items in the first arm contribute. For
{block,ship} the second arm contributes from pairs 0 and 2.
The block items are now at 0 and 1 respectively. Neither
the condition nor an equal collection in the skipped arm
supplies an item. Keep the condition as a dependency.
Moving a bad Ref item into either arm is still invalid
at the projection, even with an empty input.

## 29. Can both sides lead to the same signed assertion?

[CompareSigned](compare-signed.cbor) occupies 6,854 octets,
pin `34b15d1941155c05581c0289bb7dc5cb8f4c8dc21e359613024c4eda1b080619`.
Take Choose through instruction 44. Drop preferred. Keep
the first three parameters and the slots. Append Compare’s
instructions as 45–48 with offers.rows at 44 in both roles
at 45. Use Compare’s outputs with eligible from 44. Keep
§25’s other inputs and §28’s designations.

Run the seven holdings of §27. In each case require the
Answer and Candidates bytes of §28 variant 0 at the stated
mask, including eligible even where there is no pair.
Keep §25’s uses, entries and authentication set on the
same holdings. At 01 there is one pair, m,n. At 05 the
three pairs of §28 survive. In the other five runs both
projections are empty. At 09 the change from E revision 02
to 03 leaves these results fixed. Four questions are
reused at 03.

At 05 follow the two positions of [ship,ship] and both
expressions of the singleton {ship} through offers 0 and
2 to different mappings m and p at 38, then to the same
e at 40 and K’s author proof at 41. Follow both copies
of block in the mixed Set row to n, s and L’s proof.
Opening an equal unrelated collection supplies no such
evidence. Withhold each of §25’s two deliveries separately
at 01. Expect incomplete at 11 and 41 respectively. Either
loss prevents verification of the original report.

## 30. Which pair supplied the first result?

Two pairs disagree. Their verdict Sets are equal. If we reverse
the order of the pairs, can the first Set in a List have a different
producer while every answer byte stays the same?

### Panel on supplied offers

[Panel](panel.cbor) occupies 1,329 octets, pin
`5466cf0c2c9ee25d756c96f678996c48f6ed012eeac2eb52bd1af4db4980bbf9`.
Use the offers parameter, mask and invocation defaults of
[§28](#28-which-side-supplied-the-verdict). The panels name
**authors of the source verdicts**. K and L are the public keys
of Engineering and Support in [two tools §1](two-tools.md#1-who-published-what).
Let T be §24’s key record. Let A and B select left.value and
right.value, and U and V select left.writer and right.writer.
Each selector starts from the current row.

| Instruction | Operation |
|---|---|
| 0 cross | Join offers to itself on Set(T, [row.key,row.key]) at left and Set(T, [row.key]) at right |
| 1 pairs | Keep rows of cross by member(true, Set(Bool, [lt(left.mapping,right.mapping)])) |
| 2 panels | Use values to construct records with sole field key of type Set(Key) |
| 3 board | Summarize pairs for panels on Set(Key, [U,V]) |

For panels use four record expressions in this order. Each
key is a Set constructor over separate Key literals. Write
[L,K], [K,K], [K,L], [L]. For true use a Bool literal.
Use the rows port of each instruction. Declare the reducers
of board in this order, writing out each expression afresh.

| Field | Reducer |
|---|---|
| unique | collect(Set(Text, [A,B])) |
| line | list(Set(Text, [A,B]), one ascending term List(Text, [A,B])) |
| count | count |

Select board from board.rows. Designate eligible from offers.
Declare those outputs in that order. The result row fields in
typed order are count, key, line, unique.

### Three different ways copies meet

At mask 7 the nine join rows and the kept positions 1,2,5
agree with §28. The predicate constructs {false} on each of
the other six. Left join items 0 and 1 both supply element 0.
The right key has just item 0. For each row these roles use
the same input relation.

- Panels rows 0,1,2 have keys {K}, {K,L}, {L}. Their
  contributing expression positions are [1], [0,2], [3].
  For row 1 the K items are 1 at expression 0 and 0 at
  expression 2. Both items of expression 1 supply its K.
- The pairs m,n and n,p at positions 0 and 2 group
  under {K,L}. Their key items map
  to [0,1] and [1,0]. The remaining pair m,p at position
  1 has key {K}, with element positions [0,0].
- The mixed panel has line [D,D] and unique {D}, where
  D = {block,ship}. The order keys [block,ship] and
  [ship,block] put pair 2 before pair 0. In the first
  List position block comes from item 0. In the next it
  comes from item 1. In unique both contributions survive.
  Both lead to n. An order term contributes to the choice
  of position. Its own items do not supply D.
- The {K} panel has line [H] and unique {H} where
  H = {ship}. Both items supply ship in each value
  expression. The {L} request gives zero and two empty
  collections. In result order, count puts {L} first,
  then {K}, then {K,L}.

| Item at mask 7 | Octets | SHA-256 |
|---|---:|---|
| Answer | 300 | `a21fc17e96bcc3c98de95c354cc5bf4e081cebe4f6b73d5074c806b97bc485a7` |
| Candidates | 748 | `9f26d20599812dee9a87a731822910cdd83d07c48bdd505eae12f29faa57e532` |
| Invocation | 515 | `1877a62b1e5d4ad055f75915811d858650724d4ed523ef7f3f55f5728355f2e6` |
| Evaluation | 76 | `5c9a45eb6597317bb5b628e274eb1d91cc05824edcbdabc4031322ced76e47dc` |
| Basis | 1208 | `d8fbdc9c361a3443ce41023521d2a826ed35d4d55ac403fe1fad057f273dfca0` |
| Replay | 98 | `0daa8264b656a541e197f27df9e204109585041f71862f59f24884b8fb419a24` |

Change just the requested level at mask 7. Keep the Basis fixed.

| Level | Invocation SHA-256 | Replay SHA-256 |
|---|---|---|
| answer | `f5ecb12d394b0542a8964fa9c07329e309b93af8152b5bc00de9fe1814b58184` | `491597550cadddd9a5f8ded2d9a085891d2003e32b0b47e659c38652aa2adf16` |
| candidates | `7bd28e5f4c556dffda0c92d4ee861b0ae6bcf26ed9b8a502dbfc7f8b14382202` | `daa9b760a0850ad1a9e556705e0431b4e7bea1a55d38585062b7b23608cb9e4c` |
| basis | `96e9a5b21455717816002f163deb4100fba5a0059b0a2b2d3a8d10674cdcd246` | `73a32cb08ed5f2e7cbf7137c85aa4e3c1a11e471c93f188f6c0ec5c411905f1a` |
| replay | `1877a62b1e5d4ad055f75915811d858650724d4ed523ef7f3f55f5728355f2e6` | `0daa8264b656a541e197f27df9e204109585041f71862f59f24884b8fb419a24` |

### Request a subset

Keep only these positions of the original panels expressions,
preserving their order. Number the remaining expressions anew.
Visit variants in table order and masks 0 through 7 within each.

| Variant | Keep | Octets | Pin |
|---|---|---:|---|
| 0 | 0,1,2,3 | 1329 | `5466cf0c2c9ee25d756c96f678996c48f6ed012eeac2eb52bd1af4db4980bbf9` |
| 1 | 1,3 | 1107 | `21369ea94d464ac73c42c48411cfa1a5c14b47a0c751b1deefcbf4bbc93e424f` |
| 2 | 0 | 1041 | `db56b51e4c2c4e347468a1598ef1baa7f6e894a90034015bdcbfcadffe62a0d7` |
| 3 | none | 930 | `53f7baf891459bd31def3adb111a6d4b627bd304e3499bfb05916269dfb14099` |

For each report write this local positions stream, one octet
per integer, all positions starting at zero.

1. Number of panels expressions, then the panels row position
   of each expression in written order.
2. Number of pairs. For each pair in typed row order give
   the panels row position for its grouping key (ff in hex
   if unrequested), then the element positions of U and V
   in that key. Grouping runs even in variant 3.
3. Number of board rows. For each in typed result order
   write its panels row position, the length of line and
   the position in pairs behind each List element in order.

Variant 0 at mask 7 gives these three parts in hex.

    04 01 00 01 02
    03 01 00 01 00 00 00 01 01 00
    03 02 00 00 01 01 01 02 02 00

Concatenate each column independently. Count distinct items
before concatenation.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 10 | 5768 | `a9f01d4ff8a41a1bccd2787d6f8b38adf36a3f28baac6f0ed90390af2352f5b7` |
| Candidates | 32 | 14376 | `92ad2f003257b98c26ea3c98b69cdb7d54993d5e3b2c08814ac39a239dc75ee6` |
| Invocation | 32 | 10752 | `5d48e4fd34b90103690d816005986fd3aa21e83d52ab845624db2b133d023e13` |
| Evaluation | 32 | 2432 | `f4dc59aca6318fd3519fe76a4d203783e501da8809811b89d85e31e7c167d62e` |
| Basis | 32 | 23368 | `ad109a885269fa3b1656c5b56372f63a65d0a191e64cbb8ea9b3e59521c2ead8` |
| Replay | 32 | 3136 | `2dbb649c1d49c76172fc6c102cfbd794061292ea1ae57a9055abb3add1829050` |
| Positions | 20 | 332 | `c67d075ee0a436883ce0236fd833350275e464ac8e2b5264826359847e1527aa` |

At mask 7 in variant 1 neither mixed pair supplies a
reducer value or an order term. In variant 2 only those
pairs do. In variant 3 there is no board row at all. In
each variant an empty board or empty group leaves offers
eligible. Across masks 3 and 6 in variant 0, Answer stays
fixed. The one mixed pair changes from m,n to n,p.

### Change the explanation alone

Start each edit from variant 0. For down switch the single
order direction to desc. For remove drop only the first
panels expression. All eight masks keep their Answer and
Candidates bytes. At mask 7 down puts pair 0 first, and
remove leaves only expression 1 contributing to the mixed
request. Each change requires its own pin.

| Edit | Program octets | Pin | Basis SHA-256 at mask 7 | Replay SHA-256 at mask 7 |
|---|---:|---|---|---|
| down | 1330 | `4c72536bfca899f8c820c324062619c8ca53a5ce161eb1fe6f83e25195026b23` | `a002f16dd62e5e99e80724f93f6ae538eb3e8defb6b744af7b7d9c4ec1a30c76` | `99988d217bc1a143c06b64ba4a1dbfa7a289d8389e9654910bd838f73b434aca` |
| remove | 1218 | `39d43c579af07b89a35d8c63099d0d92f5375704a97914087b36374f29eed4f1` | `532c09aeea05aef978c9cee2be611fb8048d87271cc65ba22cea10c16a947d5b` | `5b9b3381029eddb2c51f59048472641e5f131439d09e3b82aa0e57be4ddc8130` |

### Other roots of item links

For match and attach supply left rows with field x of
Text, a and b. At right use a, c and d. The left key
is Set(Text, [row.x,row.x]) and the right key is
Set(Text, [row.x]). Both left item positions lead to
element 0, including on the miss at b. The right keys
for c and d each have a single item, even with the left
relation empty. Present keeps a and absent keeps b.
Attach gives Some of the a row and None respectively.

For a separate summary control at mask 7 add these fields
to board, in the order shown. Adjust the board output
type to match. Write W for member(ship, Set(Text, [A,B]))
with a Text literal ship.

| Field | Reducer |
|---|---|
| pick | first by W descending, then List(Text, [B,A]) ascending |
| ships | sum of if W then 1 else 0 |
| share | mean of if W then 1 else 0 |

In the mixed group both W terms are true. Pair 0 wins
with [block,ship] before pair 2 with [ship,block].
The losing row still has both order terms. The numeric
results are Some(2) and Some(1). Each W uses item 0 for
ship at pair 0 and item 1 at pair 2. For {K} pick pair
1 and give Some(1) twice. Both items of each W give
ship there. For {L} all three results are None. With
variant 1 the grouping keys on pairs 0 and 2 remain.
Neither has a pick order term or a numeric term evaluated.

## 31. Do the two blocks lead to one assertion?

[PanelSigned](panel-signed.cbor) occupies 7,372 octets, pin
`70ca04e3b8f70733ba17c44d9bd49cf5069a3b8bbffd1cdcc16cc0c9488b00bf`.
Keep [CompareSigned](compare-signed.cbor) through instruction
44 including its declarations. Replace 45–48 with Panel
variant 0’s four instructions. Use offers.rows from 44
on both sides at 45. Give Panel’s outputs in the same
order, designating eligible from offers.rows. Keep §29’s
input choices.

On the seven holdings of §27, require the Answer and
Candidates bytes at the corresponding §30 mask. The uses,
entries and authentication set stay as in §§25 and 29.
At 05 follow both copies of D and both contributors to
unique’s D through pairs at 46 and cross at 45. Block
leads to n at 38, s at 40 and L’s proof at 41. The first
ship in line for the mixed panel comes through p and the
second through m. Both lead to e at 40 and K’s same proof
at 41. These are also the two mappings behind H.

Follow the mixed grouping key too. K comes from U at
pair 0 through m and V at pair 2 through p. Both reach
e and K’s proof. L comes from V at pair 0 and U at
pair 2. Both reach n, s and L’s proof. The author literals
in panels contribute no tool evidence.

At 01 withhold each of §25’s two deliveries separately.
Require incomplete at 11 and 41 respectively and failure
to verify the original report. A completed empty proof
answer can be essential even though it adds no signer.

## 32. Who nominated Engineering twice?

Two desks send the same panel request. One names Engineering
twice. The other names Support twice. Can a reader establish
which request the board used? Can that change while all four
calls still pass exactly the same argument values?

Use [§24's offers](#24-which-ship-came-first), mask and
[two tools §1](two-tools.md#1-who-published-what). Here x and y
are nominees, a nomination is a written Key expression and
a panel is a Set of Keys. It takes one seat per distinct Key.
These nominations are the reader's choices. They make no
claim that a nominee sent a verdict.

| Program | Octets | Pin |
| --- | --- | --- |
| [Card](card.cbor) | 431 | `2cf222e1c1835d51ebb1cd21c74c8e95b7f9c762badbed707a2e7c67cbab0657` |
| [Desk](desk.cbor) | 875 | `97845c3a58944fa72e9b854c74010f74d827dbea36c41aae2a2f6886aeb40a1c` |
| [Convene](convene.cbor) | 1929 | `0917c20eecfb9f621c45dfbffacad1033d55006c2d972af6a614a4354bb49e33` |
| [ConveneSigned](convene-signed.cbor) | 8489 | `54c4991d03c036f9a31a10c1b2edb7e912ec4f88dcc69fa9b513d915a3fb5fb6` |
| Convene with the edit | 1929 | `b162ac70b8881cbedf3e6187e522314fa96cc0dd2a122754ba56e1e83205c609` |

### The three programs

Use [11 §§1–3](../../spec/alg2/11-program-bytes.md), no slots,
direct supply, all permissions, history, batch false and empty
context. Use Replay unless specified. Keep declaration order
below. Each import uses its child's exact pin and interface.
Each call selects panels, notes and eligible, in that order.
Use the relation parameter offers with §24's type throughout.
All other parameters are values. A name in a value expression
stands for param of that name. Write every List and Set below
as a constructor with item type Key.

**Card** takes team Set(Key), offers, trail List(Key), reserve
Set(Key). It has no imports. Instruction panel uses values
with one record expression {key: team}. Instruction log uses
values with one record expression {line: trail}. Export panels
from panel.rows, notes from log.rows and eligible from offers.
Card never reads reserve.

**Desk** takes team Set(Key), offers, flip Bool and x, y, z
of type Key. Import Card as card. Its only instruction emit
calls card with these arguments in order.

| Position | Formal | Argument |
| --- | --- | --- |
| 0 | team | team |
| 1 | offers | relation offers |
| 2 | trail | if(flip, List[y,x,y], List[x,y,x]) |
| 3 | reserve | Set[z,z] |

Export the three ports of emit with the same labels and order.

**Convene** takes idle Key, offers, flip Bool and x, y, z of
type Key. Import Desk as desk. Call desk three times as follows.

| Instruction | team | offers | flip | x, y, z |
| --- | --- | --- | --- | --- |
| 0 a | Set[x,y,x] | offers | flip | x, y, z |
| 1 park | Set[idle] | offers | flip | x, y, z |
| 2 b | Set[y,x,y] | offers | not(flip) | x, y, z |

The edit replaces just a's team expression by Set[y,x,y].
Append [Panel](panel.cbor) instructions 0, 1 and 3 as
3 cross, 4 pairs and 5 board. Replace the left and right
operands of cross with a.eligible and b.eligible respectively.
Use a.panels for board's domain. Export board from board.rows,
eligible from a.eligible, other from b.panels, trail from
b.notes and absent from park.panels.

### Follow the requests

Select board and designate eligible. Both a and b run even
when offers is empty. Both Desk instances run emit. Their
entered call paths in order are [0], [0,0], [2], [2,0].
Neither park nor its child runs. Keep root arguments 1–5
in the Basis. The invocation includes 0 too.

At mask 7 with x = K, y = L, flip false and idle = z = J,
the two requested Sets each give {K,L}. Board's one row is
the mixed row of §30 variant 2. Work back from its domain
through a.panels, Desk's emit.panels and Card's panel.rows.
Card's field copies team. Desk's argument 0 copies its team.
Neither expression constructs a Set. At a, items 0 and 2
give K and item 1 gives L. At b, item 1 gives K and items
0 and 2 give L. No item at b contributes to board's domain.
The equal key constructed for each pair by the grouping
expression is another producer again.

At [0,0] the trail is [K,L,K]. Positions 0 and 2 have
different producers even though the Keys agree. At [2,0]
it is [L,K,L]. In each emit the List at expression path
[2] is reached exactly when flip in that Desk is true.
Otherwise the List at [3] is reached. The positions of
the value arguments count the intervening relation argument.
The path to trail's root from the call operation is [2,2,2].
Argument 3 (reserve) has one element and two contributors
in each call, even though no result uses it.

| Item | Octets | SHA-256 |
| --- | --- | --- |
| Answer | 206 | `cc5db56f3e00e3aff310206b5049ea54302b7c75f5681d0e615f9c930fe56d00` |
| Candidates | 654 | `acdb944c81f735e8bc727d752bc8e0592df0c9efa30b73c60d2a2a5d829d2cac` |
| Invocation | 662 | `d9bb7a882db6974f53c45ac199f0a179dac35381dc0e497bb3733c4d6937d712` |
| Evaluation | 76 | `d4e6ad88fe4dddf7f9f0bdc9368656ec6e6830cc9f1d852604457a1532d39ba9` |
| Basis | 1233 | `b515f7c2f21f0a3e5565203af0f5f9c386967f12d7d3943d31d0e90f76db93a4` |
| Replay | 98 | `8ba96870f15805bf0719e17125dbeea56ee0c8fc4a60abab38af0078f9562978` |
| Call [0] | 678 | `6dbd522e2216801a3c157f2b415dc8f47c8a802a60cb30e1cc866dae716e1d6b` |
| Call [0,0] | 713 | `fd5bee68246fa1493a1b7646fb90b82d5f34b43aa652c1fd40713247fbc6c7bb` |
| Call [2] | 678 | `34c79b4aa8d1f9e6d025ef82e1c9d61414a2b76e6bd026d04e184628562e5a56` |
| Call [2,0] | 713 | `dda3993d33791686ffba64829d6edbe04beefe5a374c72194e19b047201f0e80` |

Use [13 §3](../../spec/alg2/13-invocations.md#3-each-entered-call)
for the four calls. Each nested call names its immediate
parent. These are local identities and are absent from the
Replay item itself.

Change one thing at a time from this example. All four
changes preserve Answer and Candidates. Flipping swaps the
two trails. Changing idle changes no entered argument and
leaves the Basis fixed. Changing z changes both ignored
reserves. The program edit changes a's contributors to match
b's, preserving every argument value. Even then each site
has its own producers. All four changes alter every call
digest, starting with a different root invocation.

| Change | Basis digest | Replay digest |
| --- | --- | --- |
| flip true | `7babde34fb1e19a720f53be07c37ff332209bd2aca24db1e6824a1cc5ea32626` | `fab3473be2b2d06f7f5ca3e9c488c7cd05aa695c14a36e49ba6d4bca040570fa` |
| idle = L | `b515f7c2f21f0a3e5565203af0f5f9c386967f12d7d3943d31d0e90f76db93a4` | `7de939c1ed7a072260ab87b3d9022af69d418f86183599ec377ce0e22cf8e00d` |
| z = L | `aa5fbfa8864874c514285acde5af2f12820867396ae3dcd416c3870612b8e708` | `18b46472060b1cf59b5e65d075ba8f28cd619bf5fcb8541f0652d5d3ffbcb9af` |
| Edited program | `7b60666de9731cd930b13a3883c764ea647734037b21f2bea04117ca97d8b9d2` | `e86412139a1329eb97b04270206db81415bcf69092536553a7010bf9feadbc77` |

As a separate edit take just the Basis for z = L and
use it with the original evaluation under a fresh Replay
digest. The 98-octet Replay has digest
`ab5a4e41c03523318894eecb6d96dce45dde3daff67625aaf16745d2e67ae9df`.
Calculation sees {L} from items 0 and 1 in both reserves
and reproduces the results. Repetition with the original
inputs gives {J} from those same items and verification fails.

Change only the level from the original example. Keep the
same Basis. A recipient who chose a different level cannot
verify the claim.

| Level | Invocation octets | Invocation digest | Replay digest |
| --- | --- | --- | --- |
| answer | 662 | `f29835e550abe3987b005af57560c643d76b3848cef54693e98dc4d61b6e7686` | `13009e73006ee6f90c8ef50021392c91073258a19020838c1fe4103c8f03c392` |
| candidates | 666 | `975e0a515c5fc7b443b5c288b6c1d86cfa9857c91cd4b25460fdc05968740686` | `d3e36384cf0348ab48eecaad0d1af4c1f4ebf420a81d421b2a488c627629c5b8` |
| basis | 661 | `8d51d9497b47cdc174a4af00b8364eb25826251947dccfa1dd9a2ae18b9d7fde` | `9afad28f6d2d0acbd42cd99cb4f65bd284acfc3a0efe0783efda25eeada23fa5` |
| replay | 662 | `d9bb7a882db6974f53c45ac199f0a179dac35381dc0e497bb3733c4d6937d712` | `8ba96870f15805bf0719e17125dbeea56ee0c8fc4a60abab38af0078f9562978` |

### All nominations

Visit the original then the edit. Within each take (x,y)
in order (K,L), (L,K), (K,K), (L,L), then masks 0 through
7, then flip false and true, last choice varying fastest.
Keep idle = z = J. Request exactly the one panel {x,y}.
Keep pairs whose writer Set equals it. Apply §30's reducers,
including the row for an empty group. At mask 7 the {K}
panel gets m,p alone and {L} gets no pairs.

For each of the 128 runs concatenate the four complete call
items in entry order for the calls column. For positions
visit a then b. For each write these nine single octets.

1. The three element positions of the team items in written
   order. When x = y, all three are zero.
2. The reached trail arm (2 or 3) at that Desk's emit,
   then the three producer item positions in List order.
3. The two element positions of the reserve items.

The original example gives
`00 01 00 03 00 01 02 00 00  01 00 01 02 00 01 02 00 00`.
Count distinct whole entries per column and digest each
concatenation over runs, without separators.

| Column | Distinct | Octets | SHA-256 |
| --- | --- | --- | --- |
| Answer | 6 | 20352 | `4052528d94249d43354ac45d2a33509bef619080f504a84b6a9dea0a88b1c7b3` |
| Candidates | 24 | 54784 | `124def94ba4cf3bf5895743d1fbe8cdea190a3cafb04732b88df5bee2ea27a28` |
| Invocation | 128 | 61824 | `8464e21fde3721c2fa3033394c331b6267e68f15161719c826f65e4de3f0d491` |
| Evaluation | 128 | 9728 | `44b57473ed6a72120c00fa03ca6370fbf9f9426120ad8415af0e6ae8f6be45e7` |
| Basis | 128 | 105984 | `02168e58f94f5498bc5a09f5704dffe282fb20f488ec99fc8dae5222a21f0d82` |
| Replay | 128 | 12544 | `c2381500857b436b0cadb85c35c158983c36372080a536386b7a2bd3e54bc84d` |
| Four calls | 128 | 255744 | `405906ee7cdaf6a41e6ae5fe473a5ee82cc8bf6b875076aba4fea8d0ab5e9636` |
| Positions | 10 | 2304 | `bec34b36a9c01483c3ee3a6d8d4a8d733b9289a3d41727711e6cfc30d3ded15e` |

### Other selections and faults

- Select trail alone without candidates. Only b and its
  descendants run. Its root instruction is still 2. Adding
  eligible as a candidate gives invalid-binding at the root.
  Equal offers at b.eligible cannot bring a.eligible into scope.
- With board alone, other and trail are valid candidates,
  even if b.notes supplied no input to board. Designating
  absent gives invalid-binding at the root. Selecting absent
  alone without candidates enters [1], [1,0] and demands all
  six root arguments.
- Make three separate edits to the full example's Basis.
  For each keep the original evaluation, recompute the Replay
  and use its own digest. First replace only the answer record
  with the typed answer record from trail alone. Keep eligible
  as the candidate. It fails the selection check because a
  stays idle. Second omit argument 5 (z). Third insert argument
  0 (idle = J) in order. The last two fail the exact demand
  check for missing and extra arguments respectively. All
  three defeat calculation at the input check and fail
  verification.
- Changing park's sole Set item to row gives invalid-program
  at instructions[1], even for board. Changing emit's trail
  to param team gives invalid-program at instructions[0] of
  Desk. Repin the import in Convene and resolve the closure.
  The site is imports[0], instructions[0].
- In a repinned variant of Desk, make the false arm of
  trail an empty List(Key) constructor. Update Convene's
  import to the new Desk pin. At [0,0] in the example
  that arm is reached with zero items. At [2,0]
  it is skipped. Do not infer a producer for a skipped arm.

## 33. Did a nomination supply a verdict?

Use [ConveneSigned](convene-signed.cbor) from §32. Keep
[PanelSigned](panel-signed.cbor) through 44, including its
parameters and slots. Import Desk as in Convene. Append
Convene's six instructions at 45–50, using offers.rows
from 44 for all three relation arguments. In those arguments
of kind value replace each parameter reference by a literal
with its original example value from §32. Keep the not
expression at b. Use Convene's exports and selections.

On all seven holdings in §31, Answer and Candidates equal
§32 at the corresponding mask, original program, x = K,
y = L and flip false. Keep the uses, entries and proofs of
§31. The entered paths are [45], [45,0], [47], [47,0].
At 05 both nominations of K in a contribute to the domain.
Neither supplies any tool evidence. Follow pair 2 then
pair 0 through the left and right eligible ports of cross.
They pass through different desks, each through Card's
direct relation export and back to the same offers.rows.
The first ship still reaches p, the second m, both reach
e and K's proof. Both blocks still reach n, s and L's proof.

At 01 withhold each of §25's two deliveries separately.
The fresh run is incomplete at 11 or 41 respectively before
the first call, and the original report fails verification.

## 34. Which check failed?

At c → b two combinations both give the Set {false,true}.
Which condition failed in each? Can the reader tell from
the report after both stores close? Change the order of two
checks. The decisions and even the Sets stay fixed.

Use [Accord](#22-which-pointer-and-grant-count-together)
with its rule replaced as follows. All other sections,
bindings, permissions and selections stay as in §§22–23.
[Reasons](reasons.cbor) has 1,401 octets and pin
`67f5bd3fd51c1033bcbe473aa78a29850eaadc3ca38cf492c2fa74753a63045b`.

### The two tests

Expand each abbreviation at each appearance using
[11 §§2 and 4](../../spec/alg2/11-program-bytes.md).
A dotted name starts at ["row"] with one field selection
per name. Thus g.ref selects g then ref. A bare source,
target or ref selects that field directly on the current row.
Use ["literal",[0,false]] for no and ["literal",[0,true]]
for yes. Write checks(A,…) for
`["not",["member",no,["set",0,[A,…]]]]`.
Every item of checks runs, even after a false item.
Chapter 11 §4 allows the four forms wherever a test
admits a Bool expression, including these Bool items.
[Chapter 08 §4](../../spec/alg2/08-discovery.md#4-one-decision-per-pair)
requires their results even in an unchosen arm.

    key = ["extract",6,p.target]
    same = ["eq",key,["some",pair.target]]
    role = ["eq",p.role,["param","role"]]
    sourceOK = ["eq",g.ref,pair.source]
    targetOK = ["eq",g.target,pair.target]
    signerOK = ["member",["param","K"],g.sourceSigners]

    C = ["correlate",["grants"],
         ["list",[11,6],[key]],["list",[11,6],[["some",target]]],
         checks(sourceOK,targetOK,role,signerOK)]
    M = ["matching",checks(role,same)]
    P = ["pointer",checks(role,same)]
    X = ["exists",["grants"],["set",6,[source]],["set",6,[ref]],
         checks(targetOK,signerOK)]

    rule = [[[["member",yes,["set",0,[C,no]]],"suppress"],
             [["if",no,["member",yes,["set",0,[M,P,X]]],
                       ["member",yes,["set",0,[]]]],"ignore"]],
            "dispute"]

Test 0 follows Accord. The one-element Lists preserve key
equality, including [None] for the Occurrence. C must have
a combination with all four checks true. The Set at [2]
of test 0 is {false,true} on a hit and {false} otherwise.

Test 1 always fails. Its Set at [2,2] never runs and its
Set at [3,2] runs empty. Nevertheless M, P and X must each
give a result at every pair, including when test 0 won.
The predicates in these three forms are separate expressions.
In all four predicates the Set is at [1,2] relative to the
predicate root. Each key's collection is at its own root.

### The full case

Take (L,R), uses, K and all seven grants. Start from the
decisions row and follow the pair, test and form. Take
[discovery §20](discovery.md#20-which-pointer-and-grant-work-together)
for all C groups, combinations and hits. M positions count
incoming members, P and C positions count source union rows,
X and C grant positions count the entire supplied relation.
X groups are those of test 0 in discovery §19. At a → f
the incoming authored positions are 0,1,2. The source
positions in union order are 0,1,3,2.

| Decisions row | Pair | M hits | P hits | X hits |
|---:|---|---|---|---|
| 3 | a → f | 0,1 | 0,1 | 3,4 |
| 0 | b → f | none | none | none |
| 4 | c → a | 0 | 0 | 6 |
| 2 | c → b | 0 | 1 | none |
| 1 | d → c | 0 | 0 | none |

At row 2, C tests (0,6) and (1,5). For (0,6) the checks
give [true,false,true,true]. Grant 6 names a. Only item 1
produces false. For (1,5) they give [true,true,true,false].
Grant 5 lists J alone. Only item 3 produces false. Each
other item of its Set produces true. X tests both grants
too, in order 5,6. Its false item is 1 then 0. Neither C
nor X evaluates its predicate on grant 0 here. F still
gives [Some(d)] for C and {f} for X at grant 0.

At row 4 use the same source rows and grants. C at (0,6)
now has four producers of true and no false. At row 3,
C at (0,3) and (1,3) also has four producers of true.
Each position leads to its own pointer with copies from
both L and R. Follow the corresponding pointers responses
to the exact component, receipt and observation, including
their author proofs. The grant input has no such proof.

Switch role to quotes. At a → f M hits 2, P hits 3 and
C hits (3,3) and (3,4). All three use authored position 2.
At source row 2 the P items now both give false. C has an
E there, with no equal F and no predicate evaluation.

### Choose the other arm

From the original full case replace only the condition
of the if by yes. This control has 1,401 octets and pin
`887f0a4b1d00d999d721b505770ca6357baef2f53660473d75f72d9796bba884`.
The Set at [2,2] now runs. Its items M,P,X at a → f
and c → a are all true. Test 0 still wins there.
At b → f all three are false and the fallback disputes.
At c → b and d → c the items are [true,true,false].
Both decisions now ignore. The first path through a still
reaches c, which suppresses a. Only b acts on f and f
survives. The Set at [3,2] is now skipped.

Judging d → c still needs pointers(d) from both stores.
Ignoring that pair leaves d unreached. Keep all five
decisions. Omit d from causes and drop the four incoming
requests at d (two roles in each store). This leaves
24 strict entries and 48 authentications.

### Reorder the conditions

Swap only targetOK and signerOK inside C. The edited
program has 1,401 octets and pin
`60932df0884bd3ace44be013b3007c3fa3170a5ce1bf82be0b1c6c74f46bf601`.
At c → b under uses and K the false positions are now
3 then 1. Both reports verify only with their own pin.

Repeat §22's two edits to the claimed pointers responses
at entries 12 and 26, starting from the full Reasons case.
Use the same edit procedure and require the same outcomes
as §22. With both copies of authored position 0 removed,
C at (0,3) now examines authored position 1. The calculated
Set still has four producers of true. The original M group
has not changed. Recomputing the address cannot make the
changed evidence verify.

## 35. Same decisions, different contributors

For Reasons and the reordered conditions of §34 take the
64 runs of [§23](#23-which-changes-leave-the-finding-alone)
in that order. Exclude the other-arm control.
The Answer and Candidates columns are byte-identical
to §23. For each run take §23's Invocation and Basis with
only the root pin replaced. Replace the invocation digest
in the Evaluation and use both new digests in Replay.
All 28 entries and 56 authentications stay fixed within
each such comparison. All 128 reports verify offline.

### Positions

Write one octet per number, false as 0 and true as 1.
For a nonempty Bool Set write its size, its least element
and one element position per written item, in written order.
Thus C's predicate at (0,6) for c → b in the original full
case gives 02 00 01 00 01 01 in hex. Four true items give
01 01 00 00 00 00.

Use pair encounter order. For L,R this is a → f, b → f,
c → a, c → b, d → c. For R,L exchange the first two and
exchange the next two. For each pair write test 0's Set,
then four blocks C, M, P, X in that order. Begin each block
with the number of predicate evaluations. Include every
reject. Write the following coordinates then the predicate's
Set for each evaluation.

- C uses i,j in source union then grant order, only within
  the matching key group for i.
- M uses the corresponding source union position i of each
  incoming member in member order. For this column alone,
  match the member's source Ref and authored position
  to the source row. The test makes this comparison.
  Inspection adds no link between the two reads.
- P uses i in source union order, including the Occurrence.
- X visits grants in the group for the pair's source
  in grant order. For both X and C write j as the full
  relation position after applying the mask. For example,
  X at c → b with all grants writes 5 then 6.

Across each grid count 960 C, 448 M, 640 P and 384 X
evaluations. Keep §23's 160 C hits and 280 contributing
copies. The full case gives 325 position octets per program.
Their SHA-256 digests in original then edited order are
`06b257ba17f2f48e2a5832f30b6296b6fe9f7a630ab40052c77b23a76e5a3976`
and `230ea9360cc2799a17db0108e24ff00ade7b09101e05b6bb336cabd73a5f69c7`.

Concatenate each column without framing. Distinct counts
and sizes apply to each program separately.

| Column | Distinct | Octets | Reasons SHA-256 | Edited SHA-256 |
|---|---:|---:|---|---|
| Invocation | 64 | 55168 | `707e51e2e689027b10ac5ac1a92d59ef45bd49409798b3f110346f114ae6d02c` | `0a6a627b5151ac4785eb21ff96ea40889babe72bf2b4a189ed778752a9330948` |
| Evaluation | 64 | 924672 | `7cadf03be55e2666d0974b2e63e59dd042da06f1945f3cf4a24ef2a91093bdc4` | `101e5a906bd50a23024f0410647ccb46f61828354be76ffe22e20087362b7cc5` |
| Basis | 64 | 622490 | `2c08d32370337beeeeae8c85c996632b5aa7d409fe434f04275ebdc532f003f5` | `2886bfadf3d715c4e7ab219290d18c4da2844f42d3a273e3db0f31d9cafe6263` |
| Replay | 64 | 6272 | `98c37c9b4d799882ee2f36eec8dd0c32b663d26f272f51065d26b7295842e439` | `a1c9a51209ad8259f269df761b1c576ee5a1f468ed62559615794050d7e189dc` |
| Positions | 56 | 17600 | `6f58ab25272e88a81bf0a96b6757ece06b35d2c6abc4137d81885d0165191339` | `7905f9700d9fc13aa99c4f6781a51da03f524e03b9bb6985f35526a1c2640ffc` |

Repeat the original full case under each level with the
permissions of §23. Keep the Basis unchanged. Verify only
under the requested level.

| Level | Invocation SHA-256 | Replay SHA-256 |
|---|---|---|
| answer | `279e9a5b00ad7e7820d587555b6bfe21ce41d9063919b5d6cbcf607b4c1aa0d3` | `08d71b8240013544e86dc15339dc19996728677df4bca5e8d296e4a50aa49c24` |
| candidates | `e14cdcee104c16cc7ea9529280d86172306ef45f78e75fcc48a66b9d4b7eacda` | `778c0bdef2fde8cca6663eeb30efda88ffdf05de33cb0124b4f556cb8d0d0837` |
| basis | `2849e496aa142d794d9e56453a228d73f3bd385bd39ff4b0d0bbc13c40b8f0f8` | `ce62e31989bf921e4fd43a61d42c2b532315491fefd014b15ada67011aefa34a` |
| replay | `f744b7370d318ec974a5391f8bd5b3161d8409d6d3f30c9e79c3212e5081775b` | `a8ced30e638f331bb1102d151ac38ecfb1f4bda5cf1652d3ba6c22c0337a8e2a` |

## 36. Which versions support this locator?

A lab lists two versions of one reference. Show the locator
once. Can another reader tell which versions contributed,
even after losing one of them leaves the answer unchanged?

[Series](series.cbor) has 508 octets and pin
`5b95fa3a085a36fd50536e98d81fa33c693f5978e5726422a753f5e6a108b2a3`.
Use [11 §§1–3](../../spec/alg2/11-program-bytes.md).
The parameters in order are refs, a relation with sole
field asset External, and stem, a Text value. No slots or
imports. Write row.f for `["field",["row"],"f"]` and use
another field step for each further selection.

1. parts projects refs to the record with fields locator,
   scheme and version, each taken by that name from row.asset.
2. kept filters parts.rows by the following where predicate.

   ```text
   ["if",["eq",["field",["row"],"scheme"],["literal",[2,"lab"]]],
         ["prefix",["field",["row"],"locator"],["param","stem"]],
         ["literal",[0,false]]]
   ```

3. names projects kept.rows to the record with sole field
   locator taken from row.locator.

Export locators from names.rows and versions from kept.rows,
in that order. Select locators and designate versions.
Supply the program directly. Authorize the use. Take Replay,
history, no batch, no publications, restrictions or sources
and the empty context record.

### Inputs and positions

Each row below gives the three Text components of its asset.
Double quotes delimit the strings. In this section é is
U+00E9, É is U+00C9, and `e\u0301` stands for the two scalars
U+0065 and U+0301. The two supplementary scalars 🧪 and 🧫
are U+1F9EA and U+1F9EB. Preserve each spelling.

| Input at mask 3 | Scheme | Locator | Version | Include |
|---:|---|---|---|---|
| 0 | "" | "" | "" | always |
| 1 | "lab" | "" | "" | always |
| 2 | "lab" | "e\u0301/A" | "v1" | always |
| 3 | "lab" | "é/A" | "v1" | bit 0 |
| 4 | "lab" | "é/A" | "v2" | bit 1 |
| 5 | "lab" | "é/🧪" | "" | always |
| 6 | "lab" | "🧪/A" | "v9" | always |
| 7 | "other" | "é/A" | "v1" | always |

Take masks 0 through 3 in order. Renumber the remaining
rows from zero. At each mask try these ten stems in order.

```text
""  "e"  "e\u0301"  "é"  "é/"  "é/A"  "é/AB"  "É"  "🧪"  "🧫"
```

Compare scalar sequences. The second operand must be a
prefix of the first. The empty stem accepts even the empty
locator under lab. Both stems beginning with lower-case
ASCII e select just the decomposed spelling. Neither
normalization nor case folding applies. No lookup is made.

For each run write one octet for the number of locators.
For each locator in result order write one octet for its
contributor count. For each contributor in ascending kept
position write three octets. Give that kept position,
the corresponding parts position and the original refs
position after masking. Count from zero in each relation.

At mask 3 the parts rows come from refs positions
0,1,2,3,4,7,5,6 in order. With stem "é/A" the only locator
has two contributors. The positions are `01 02 00 03 03 01 04 04`
in hex. The row under other fails the scheme test. At masks
1 and 2 the Answer and positions agree with one another.
The single contributor is v1 at mask 1 and v2 at mask 2.
The Answer also agrees with mask 3. At mask 0 it is empty.
Across the 40 runs there are 48 locator rows and 52 kept rows.

### Bytes

Take mask 3 and stem "é/A".

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 74 | `edbd4a9867873b5cc3f87c2730cf5e29f95150a8dee367a793714a014815a6a0` |
| Candidates | 154 | `0d051f367c7491f9305cf524bcceefa76b655e7cb4a9dc8e51e3dbfe007e2ce7` |
| Invocation | 210 | `4af80c794185149948ab7c9d24d5aff0b494ace691ea0aa91d3ae32dd7c70904` |
| Evaluation | 76 | `ac97eed575d01fec86df98106700745a5599f393d2c3330c2f1752267b0a99b6` |
| Basis | 311 | `3ac1ab19df905c374502a905dd6ea6191e8b632d9042ff0e19366edb212e5861` |
| Replay | 98 | `62e9cf5828dfeb4b60e0c762f897a41493c2285e866339f03463fce98b146157` |

Concatenate each column over all 40 runs without framing.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 8 | 3056 | `49c2fa9a4ef65bbb8b18213bfd8cc673fcf9419397ee77e9db5bf1a44acb0c3f` |
| Candidates | 14 | 5908 | `32497d75b6c9823d3b013fae04d23baeeaa6568e2577d97aa314afa3e52f8469` |
| Invocation | 40 | 7792 | `3b74b227e1be9b527310026c30bd557a2cf6cbfa91024802e27f910dec991e94` |
| Evaluation | 40 | 3040 | `89037a09ebf75f9e29b9560d577aec979c6098ab1b8dc69b709fc60b6efdafdc` |
| Basis | 40 | 11580 | `6fa054724c599fda64e3313a5b59e7c97a7f5494ebbefa3f043abbf807e17bd3` |
| Replay | 40 | 3920 | `b22f82ed71ee9a88ef88d85dd73fda479c1d32d98ee5322e38235d4c070370aa` |
| Positions | 13 | 244 | `7adafbf2aa1c0da38b612df89194afb837f20d515690561d418eb9597302a57c` |

Repeat the example at each level. Keep the same designation,
Basis and permissions. Each report verifies offline only
at its own level.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 210 | `70968065688d187f220bbe055863c470282355cf94aeb77c360b2b719dbb4c9a` | `30000d074716696364433f56001614c0bbc69a91762999349ea2ecb3ec4628f0` |
| candidates | 214 | `73f7f7526f276bb96e15ac9e28d55525e28716d4de418a3642c10394efbab0c1` | `568e28c9f5cede5eda30f6fb8b97d6bcdc1e17304c2e298106d6fe31160c2bc9` |
| basis | 209 | `e5ad10dab82e74dedfc4e964e6147aedb5a62773da3309af6b22e5c42b78c0e7` | `291839e04add6b4d3d3977511a9c3c249ba8cdc09bbeaf34b0fd5e50c34bd601` |
| replay | 210 | `4af80c794185149948ab7c9d24d5aff0b494ace691ea0aa91d3ae32dd7c70904` | `62e9cf5828dfeb4b60e0c762f897a41493c2285e866339f03463fce98b146157` |

Keep the original invocation and evaluation at mask 3.
Take just the Basis from mask 1 and recompute Replay.
Calculation succeeds with one contributor. Verification
fails. Separately remove v2 from the candidate rows alone,
or replace its version by "v3" there alone, preserving row
order. Each calculation and verification fails even with
fresh digests. With refs empty both arguments still belong
in the Basis. Without stem the Basis fails the input check.

### Static checks

Change one thing at a time. Check before execution even
with no rows. Each faulty row gives invalid-program at
the stated instruction. Use the same zero-based sites
after resolution as a root. Keep all other fields unchanged.

| Edit | Instruction |
|---|---:|
| In parts replace the locator selector by "Locator", "media", "position", "" or integer 1 | 0 |
| Drop the selector from the outer version field array, leaving two items | 0 |
| Select scheme directly on an injected External Target, or on Some(row.asset) | 0 |
| Replace row.asset in the scheme selection by literal Text "lab" or a literal Key | 0 |
| Omit prefix's second operand, append a third or spell the tag "Prefix" | 1 |
| Substitute literal Bool false for either Text operand separately | 1 |
| Substitute None(Text) for the stem expression | 1 |
| Put the malformed prefix with one operand only in the unchosen arm of a constant true if with Bool then arm | 1 |
| Append a copy of kept named spare with literal Number 0 on the right of prefix | 3 |

Changing the outer version selector to "locator" is valid
and changes versions. In the example the two lab rows for é/A then
collapse in parts. Swapping prefix's operands is valid.
At stem "é/AB" and mask 3 the reversed test accepts ""
and "é/A". Selecting versions alone and designating locators
in the original program gives invalid-binding at the root.

## 37. Which signed pointers match the stem?

Start from [Reasons](#34-which-check-failed). In parameter
4 keep the name role and change its type from Text to
External. In C, M and P replace the role comparison by

```text
["prefix",["field",["field",["row"],"p"],"role"],
          ["field",["param","role"],"locator"]]
```

Keep everything else, including the separate roles relation
that demands both incoming roles. [RoleSeries](role-series.cbor)
has 1,458 octets and pin
`d4a99c7dbd07ebf75028897abd82c6d915f4e34ba989d4c99f142c49772959aa`.
The caller supplies the selector. No signer attests to it.

Take §34's original full case in L,R order. Use the
External ("policy",stem,version) as role. For "use" take
the uses case, for "quo" the quotes case. The only roles
in these pointers are uses and quotes. All predicate item
positions agree with the respective exact comparison.
Keep §22's Answer and Candidates, the same 28 requests
and 56 authentications. In the Invocation and Basis
replace the pin and the entire role argument pair.
Update the invocation digest in Evaluation and both
digests in Replay. Each report verifies offline.

| Stem and version | Item | Octets | SHA-256 |
|---|---|---:|---|
| use v1 | Invocation | 1044 | `1bc8047e01c9e63454f3cf766090d64b87f8242a740afe767ee8e596911f81ff` |
| use v1 | Evaluation | 14448 | `a21eba3a5306b5a171961b0b9737f31b76c25ee73d67d6951c7d72764aee0161` |
| use v1 | Basis | 9915 | `5660531ddc9fdd88122f49f0ef4b80fc68aca78d945fe91c8cea25fbf886af3d` |
| use v1 | Replay | 98 | `cb7d8140e4432eee304cbb530d6902d2dfac3b8e1ee74faa4ccff0beb84795b5` |
| quo v1 | Invocation | 1044 | `6613846b53729e0b3968cb39c91d5db5c0d7f3aaa4923ccce64ddfb66bb32269` |
| quo v1 | Evaluation | 14448 | `89c6e5a08a2c6a483a8d25ed5e01236d75b4d2a3f148984ce4d303a106742b94` |
| quo v1 | Basis | 9913 | `cf40acf7a4536d9699639009618abe7e1b9222936b77ca01dc9bfc3460f7da44` |
| quo v1 | Replay | 98 | `e3db485e175880c0374814eddb8d50a4c87051b23f6aa337199c85f3d42a0fac` |
| use v2 | Invocation | 1044 | `6afb20baf7700868acaaa5c497d5c2f9686ad74f199eae4bf9a0cadfdb51cb98` |
| use v2 | Evaluation | 14448 | `bd3a503652945f1b5f78c96b021fe5d23416c83588318441cd6a6f08e3e8b8d1` |
| use v2 | Basis | 9915 | `562991866a50aa4f311f977d339bb0337b9562319a962034f2d57998987fa530` |
| use v2 | Replay | 98 | `bb153456a8f00a61c182a851ade40c49973b0cb34605317cc23e419007f2fec3` |

Repeat "use" v1 at answer, candidates, basis and replay.
Change only the level Text in Invocation. Its lengths are
1,044, 1,048, 1,043 and 1,044 octets respectively. Put the
new Invocation digest in Evaluation. In Replay use the new
Evaluation digest and the unchanged Basis digest. Verify
each report only at its own level with §35's permissions.

- At a → f under "use", C hits (0,3), (0,4), (1,3)
  and (1,4). Both M and P hit positions 0 and 1.
  Under "quo", C hits (3,3) and (3,4), M hits member 2
  and P hits source row 3. These last three forms all
  reach authored position 2. Follow each copy to its
  component answer. At source row 2 the Occurrence
  gives P [true,false] under "use" and [false,false]
  under "quo". The role item of C is 2 and that of M
  and P is 0, counting from zero.
- Take "use" with v1 and substitute just the v2 Basis,
  updating Replay. All results still calculate. Verification
  fails under the original question. This rule selects only
  the locator. The whole External still belongs to the question.
  Separately substitute the complete "quo" v1 Basis instead.
  Calculation now gives the quotes decisions and item links.
  Verification still fails under the "use" v1 question.
- With v1 and the empty stem both roles pass. At a → f
  take the union of the two sets of hits for each of C,
  M and P. With "Use" none of these forms hits anywhere.
  X is unchanged in both controls.
- Return to "use" and v1. Withhold L's pointers(a) or
  its empty pointers(b) separately. Each breaks
  verification and gives incomplete at instructions[0] on
  a fresh run. Replacing the locator selector by "role"
  instead gives invalid-program at instructions[0] before
  any request.

## 38. Which positions can a reader name?

A reader has a Ref and a proposed position. Can they
form an address without consulting the author? Can
they tell which proposals formed no address at all?

Use a and f from [discovery §8](discovery.md#two-roles-and-two-paths).
[Addresses](addresses.cbor) has 467 octets and pin
`75baceab6f8e757193a31df6b601547c01e3994356b9d35beb535e1d2edbef4b`.
Use [11 §§1–3](../../spec/alg2/11-program-bytes.md).
The sole parameter asked is a relation with fields
position Number and ref Ref. There are no slots or imports.
Write row.f for one field step from the current row.
Use a further step for each further selection.

1. formed projects asked to a record with sole field
   address given by the following expression.

       ["occurrence",["field",["row"],"ref"],["field",["row"],"position"]]

2. opened expands formed.rows on row.address.
3. parts projects opened.rows to owner from row.value.ref
   and position from row.value.position.
4. owners projects parts.rows to the single field ref
   from row.owner.

Export refs from owners.rows and places from parts.rows,
in that order. Select refs and designate places. Supply
the program directly. Authorize the use. Take Replay,
history, no batch, publications, restrictions or sources
and the empty context record.

### Proposals

Run masks 0 through 255 in order. Include row i when bit i
is set, starting at the low bit. Use the order below and
renumber each relation from zero after masking. Let
U = 2⁶⁴ + 1. All Numbers are exact.

| Bit | Position | Ref | Constructed address at full mask | formed row |
|---:|---:|---|---|---:|
| 0 | −1 | a | None | 0 |
| 1 | 0 | f | Some(f,0) | 1 |
| 2 | 0 | a | Some(a,0) | 2 |
| 3 | 1 | a | Some(a,1) | 3 |
| 4 | 3/2 | a | None | 0 |
| 5 | 3 | a | Some(a,3) | 4 |
| 6 | 4 | a | Some(a,4) | 5 |
| 7 | U | a | Some(a,U) | 6 |

Here Some(r,i) abbreviates Some(Occurrence(r,i)).
The two None results give one row with two producers.
It opens to no rows. Every Some gives exactly one row.
The Ref f sorts before a. Positions 4 and U survive
even though a has only four pointers. No step consults
the body or asserts that a pointer exists there.

For each run write the following counts and positions,
one unsigned octet each.

1. Write the number of inputs contributing to None,
   then their positions in asked in increasing order.
   Write zero if there is no such row.
2. Write the count of owners. For each owner in result
   order write its number of contributors. For each
   contributor in ascending parts position, write its
   positions in parts, opened, formed and asked in that
   order. Follow the actual links through the expansion.

At mask 255 the hex stream is
`02 00 04 02 01 00 00 01 01 05 01 01 02 02 02 02 03 03 03 03 04 05 04 04 05 06 05 05 06 07`.
Masks 4 and 8 have identical Answer and position bytes.
Only the first names (a,0). Masks 0, 1, 16 and 17 all
have empty results at Candidates. Their Bases distinguish
the inputs. Across 256 runs, 192 have a None row, there
are 256 contributions to None and 768 opened rows.

### Addresses bytes

Take mask 255.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 130 | `f865a59c1fdc00cc7198a4e79b33846b06d4f8c3993000f899e057fbc60fe739` |
| Candidates | 410 | `a94938c4d93847ee8b8d991c5dc2e60bf00dcfa913df6f08fc9c524a8b6ef281` |
| Invocation | 423 | `a65179042340fa32eaacbc2f90a85b062b3027c95f6c505a1e7d075fff2cd2e3` |
| Evaluation | 76 | `74f06efb898f5febdbb4414c3e27f9139f1105d90c63daa4e409373f26a128de` |
| Basis | 778 | `37f1a5949a487e1d3b069090532fb5279199f7c1f243564e0562d0741c18b891` |
| Replay | 98 | `9bd342064ffc05eb61b74a0115b4b7217374f77177f825737cef30999d5136c4` |

Concatenate each column in run order without framing.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 4 | 28520 | `800b405a5ec5f6a3d82710cc6ebf59ef0537823f05e9dd9fe80eabe062546359` |
| Candidates | 64 | 69736 | `4d1ecfeb004bfe388875815f299786c89864aa2f52bb6dc5decf838ab669f86b` |
| Invocation | 256 | 68096 | `7eb61403c9ef2f691c2e57b9a2a830331c42316ca4614a6542c22b55a4abf4be` |
| Evaluation | 256 | 19456 | `39dac3eadee52daff0ee71612c877c77c4c0c3b452abc63ec6f13779d10b77a9` |
| Basis | 256 | 123752 | `408fafe03d38a30cfe7724af17c41c65658dac7544855390d1f3f0b04aa28f3e` |
| Replay | 256 | 25088 | `3ceb45c85f463c7d9b9a5a2023796cfd222799648357e5f21f25c02033d52880` |
| Positions | 64 | 4216 | `e29520c8eddca3c8ac2c325d16340fb7b64ac5bc4d6fe925c437de2e4f630eec` |

Repeat the example at all four levels with the same
designation and Basis. Each report verifies only at its
own level under its own invocation.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 423 | `dd4ed33d5b0ad837a4ea1f35b04e94f29e2cf4150f819bb88fa213c4b4566fb4` | `9780816b28dc230d126c5a33df8f49b491c1d1a3873eca6cf6449fad7250b1a5` |
| candidates | 427 | `7ab1ecc210c64583770f1ac3b1eea2c6d4397650ff786f0ba92b91e4614d93ce` | `38e270edfda1beeb7018b19a746d49aca374df0970f80e2107cf818f5f91f30d` |
| basis | 422 | `9a5041a9473c1e021f061bae8fec3b7fc9063081899e31d725657e27ca92e476` | `2fe7673c7d8a7540b2edd53bdee732a8383fae376fe267c1245dd6878c26b92c` |
| replay | 423 | `a65179042340fa32eaacbc2f90a85b062b3027c95f6c505a1e7d075fff2cd2e3` | `9bd342064ffc05eb61b74a0115b4b7217374f77177f825737cef30999d5136c4` |

Keep the evaluation and invocation for mask 255. Substitute
the Basis of mask 254 alone and recompute Replay. Both
calculations give the same Candidates. The None row now
has one contributor. Verification under the original
question fails. Separately remove (a,4) from places
alone or change U to 2⁶⁴ there alone. Keep canonical
order and update digests. Both calculation and verification
fail. Removing the sole argument at mask 0 fails the
input check. Selecting places alone and designating
refs fails with invalid-binding at the root.

### Static edits

Apply each edit separately. Each gives invalid-program
at the stated instruction, including with no proposals.

| Edit | Instruction |
|---|---:|
| Drop either occurrence operand, add an operand or change the tag to "Occurrence" | 0 |
| Swap operands, or supply a literal Key, Entity or injected Ref Target on the left | 0 |
| Supply a literal Time, Bool, Text or Some(Number) on the right | 0 |
| Supply Some(row.ref) on the left | 0 |
| Put a one-operand occurrence in the skipped arm of an if with literal true and the original expression on the taken arm | 0 |
| Replace the expansion expression by a position selection directly on row.address | 1 |
| In parts replace "ref" by "address", "Ref", "role" or integer 0 | 2 |
| In parts replace "position" by "index", "Position" or integer 1 | 2 |
| In parts select ref directly on the Target obtained by injecting row.value at tag 9 | 2 |
| Append an unused copy of formed named spare with a literal Bool on the right | 4 |

Replacing the Number by a constant −1 or 1/2 is valid.
At mask 255 all eight proposals then contribute to
a single None and refs and places are empty. Replacing
the Number by zero is also valid. At mask 255 the two
owners each have position zero, with one producer for
(f,0) and seven for (a,0) in formed.

Separately supply only (0,a) and (1,f) in asked.
The input at position 1 gives formed position 0.
Some(f,1) sorts before Some(a,0) because Occurrence
compares the Ref first. The places rows retain this
order.

## 39. Which identical pointer did the reader select?

Positions 0 and 1 of a carry the same role, target and
context. We want to show the role and target and let
another reader identify the exact pointer that supplied
them, even after both stores have closed.

[Pointed](pointed.cbor) has 510 octets and pin
`df020ebc2def72e4ea820b383d086e678540f0cbd2840822a61ac7a08befae29`.
Use the two stores, source choices, revisions, trust,
coverage and evidence of [§22](#22-which-pointer-and-grant-count-together)
in L,R order. Use the ordinary strict pointers read
of [04 §2](../../spec/alg2/04-coverage.md#2-the-exact-question).
Keep §38's invocation choices except for the arguments,
slot and output selections below.

Declare keys, a relation with sole field ref Ref, then
the values who Ref and at Number. Declare one indexed
slot u and no imports. Write these instructions in order.

1. seen reads pointers from u with keys.
2. kept filters seen.rows with this where expression.

       ["eq",
        ["occurrence",["field",["field",["row"],"value"],"ref"],
                      ["field",["field",["row"],"value"],"position"]],
        ["occurrence",["param","who"],["param","at"]]]

3. shown projects kept.rows to role from row.value.role
   and target from row.value.target.

Export claims from shown.rows and witnesses from kept.rows,
in that order. Select claims and designate witnesses.
Supply keys = {{ref a}} throughout. Only keys determines
the requests. The other arguments specify which of the
returned rows to keep.

### Two stores, four pointers

Run the following nine questions in order. Every row
asks for pointers(a) in L and R, with two request entries
and four authentications. Each answer supplies the four
pointers of [discovery §17](discovery.md#17-which-pointer-did-the-rule-inspect).
Each union row has two copies. Each copy carries the
original position and the key {ref a}. Follow the two
entries back to their observations and evidence for a.

| who | at | Right operand | seen position kept | claims row |
|---|---:|---|---:|---|
| a | 0 | Some(a,0) | 0 | uses, Ref(f) |
| a | 1 | Some(a,1) | 1 | uses, Ref(f) |
| a | 2 | Some(a,2) | 3 | quotes, Ref(f) |
| a | 3 | Some(a,3) | 2 | uses, Occurrence(f,0) |
| a | 4 | Some(a,4) | — | none |
| a | −1 | None | — | none |
| a | 3/2 | None | — | none |
| a | U | Some(a,U) | — | none |
| f | 0 | Some(f,0) | — | none |

The seen positions follow Pointer order. The quotes
pointer has Some("c") context and sorts last. The
Occurrence target of pointer 3 names a different address
from the position of the pointer itself. No question
resolves (f,0). The completed responses establish that
(a,4) and (a,U) are dangling here. They establish
nothing about the presence of a pointer at (f,0).
The negative and fractional proposals form no address.

### Pointed bytes

Take the first question, who = a and at = 0.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 114 | `db6ed9d4088df1c703c117925c3d369348646db1132456d4da4f8f6ffd10ec87` |
| Candidates | 325 | `57999f74725b8671629b2d89f4059b856ae7916820a8fbd43878c9d6720f870f` |
| Invocation | 201 | `907be94d89441daed4cbf30c8a66ac1da45ebe16fb2f15914ef1e23376049fd6` |
| Evaluation | 1086 | `97c04805f6c232dbbd5d1a7b10633def0eec8687a5248b6e184181684020a7b1` |
| Basis | 1745 | `ce9df466165465a4d6cd2f45455e2353d518bd3633eb0f15f2a9526e73fdc0d7` |
| Replay | 98 | `ade83ebbc89f45891f6c7d958224bf122f288b82d74a02566a4acd2fbac23aee` |

Concatenate each column in run order without framing.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 4 | 819 | `d987241b74cea19a7fb54fa80d28278aa135981c2d350f462f12e8eb8ed18366` |
| Candidates | 5 | 2143 | `d35a4d3d9fad7e7825d6a41d7a92e30720702c827c13f22bbd34a1591b2de694` |
| Invocation | 9 | 1819 | `e6266c066b0bd55e08dc0fb6d55eb3cea9edb92d99dda324deb509e201307f8d` |
| Evaluation | 9 | 9774 | `627f227496bda303276bedeba578c1bc828c8de11280c83af7f8d4bb99d2d5b2` |
| Basis | 9 | 14933 | `ad2c5fb4c4e3d21af552aa65527c71b790eabc5f620e4181370ac3c198d5bb30` |
| Replay | 9 | 882 | `2678e15520a861caf54acec1ff30678cd752706f3f641f2d0f7e783f4cb719ca` |

Repeat the example at all four levels with the same
designation and Basis. Each report verifies only at its
own level under its own invocation.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 201 | `4e9998d73d4dc624b88338a171032b2ab5a49d96fd3717d04e4b346905eff41c` | `131443a58fdf775538c50ee247338cb26ed143defd01e7aa379eb0a4c18158f3` |
| candidates | 205 | `42aa44ac0e9a1ff5810153bbacecbb5107b534c3a5c98fccea8043640495aab7` | `9e4cc8ae9fc197de20526eea7c4cfe3c806fa0adb5b27983b12009faa1d0334b` |
| basis | 200 | `644a6c4ea3391e7d6a26956aba682bb3b34467b41726d69e3d10c3d74e4723e7` | `c2d7c2eb798c4ca40a347c795261341be5e5467836f738d5845860f8e59894d3` |
| replay | 201 | `907be94d89441daed4cbf30c8a66ac1da45ebe16fb2f15914ef1e23376049fd6` | `ade83ebbc89f45891f6c7d958224bf122f288b82d74a02566a4acd2fbac23aee` |

Keep the first invocation and evaluation. Substitute
just the second Basis and recompute Replay. Calculation
keeps position 1 and gives the same Answer. Verification
fails. Changing only the candidate Pointer from position
0 to 1, leaving the argument at zero, fails calculation
and verification. For (a,4), omit either demand entry
from the Basis. There is no complete calculation.
Withhold either delivery instead. Verification fails
and a fresh run is incomplete at instructions[0], even
though the withheld store's receipt commits to the
same row digest as the delivered response.
Repeat with at = −1.

As a control, replace only the predicate by the conjunction
of row.value.ref = who and row.value.position = at, in
that order. Use `and` and two `eq` expressions. The
resulting 495 octets have pin
`2ef527a667e0f5ece96a15a4f95e3d7c11253b51ae0ebbdc27d3d585ebde353a`.
All nine pairs of Answer and Candidates stay fixed.
The changed pin distinguishes every invocation and Basis.

## 40. Where did each repeated octet come from?

Two clips have the same alphabet. Can a reader tell whether
they contain the same sequence? Can they tell which clips
contributed nothing?

[Alphabet](alphabet.cbor) has 341 octets and pin
`a8f09fda78878ddc5f8ca2623bb16ace93d4f1ffbbef415e942bc9a07b3b35e2`.
Its only parameter is the relation clips with fields data Bytes
and id Text. No slots or imports. As in §38, each dot following
row is one field expression.

1. opened expands clips on row.data.octets.
2. used projects opened.rows to the record with media from
   row.left.data.media and value from row.value.

Export alphabet from used.rows, then sites from opened.rows.
Select alphabet and designate sites. Supply the program directly,
authorize this use and take history, no batch, empty context and
Replay with no sources, publications or restrictions.

Run masks 0 through 31. Bit i from the low end includes row i.
Renumber after masking. Media is literal Text. Contents are in hex.

| Bit | Media | Contents | id | opened positions at 31 |
|---:|---|---|---|---|
| 0 | aa | empty | e | none |
| 1 | aa | 00 ff 00 | a | 0,1,2 |
| 2 | aa | 00 ff 00 | b | 3,4,5 |
| 3 | aa | ff 00 ff | c | 6,7,8 |
| 4 | z | 00 ff 00 | d | 9,10,11 |

For each clip select a List of exact Numbers, even when empty.
Each opened row has left equal to the input row, position the
zero-based offset *in that clip* and value the unsigned integer.
In each alphabet row the value is also a Number. At 31, the
answer and the contributing positions in opened are

| Media | Value | Contributors |
|---|---:|---|
| aa | 0 | 0,2,3,5,7 |
| aa | 255 | 1,4,6,8 |
| z | 0 | 9,11 |
| z | 255 | 10 |

Masks 2, 4 and 8 agree at Answer. The first two differ in id,
the last reverses which value repeats. All differ at Candidates.
Masks 30 and 31 agree through Candidates. Of these two,
only 31 has a clip whose selected List is empty. No list
position is an assertion address, and the input makes
no authorship claim.

For each run write one unsigned octet per count and position.

1. Write the number of clips, then each expansion length in
   input order, including zeros.
2. Write the number of alphabet rows. In result order write
   each row's number of contributors followed by one triple
   per contributor in increasing opened position. Write
   opened position, clips position and local List position.

At mask 31 the stream in hex is

```text
05 00 03 03 03 03 04
05 00 01 00 02 01 02 03 02 00 05 02 02 07 03 01
04 01 01 01 04 02 01 06 03 00 08 03 02
02 09 04 00 0b 04 02
01 0a 04 01
```

### Alphabet bytes

Take mask 31.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 102 | `f804a67d9ce9fa807f80070d701e9e5d2282abdaac134fe6a247980af36db649` |
| Candidates | 382 | `a469db88e63a49fa35c910c472591ed7d82429cee925fd7aa63135b7bf8b2089` |
| Invocation | 155 | `288ca95334183a9779e828d41268b4a61de3c4754cb9744530b0c16645cb6aa4` |
| Evaluation | 76 | `326d3e5015316201a37e3c3723725fcfed7ca81c9954ad87056e207605a56e51` |
| Basis | 482 | `06a4a42aacfdaa1015836e25fddf4f1c6042167f723fa893e4ef05697941d039` |
| Replay | 98 | `b99b2859af8410f4fcefc36423162eae345f550c9185fa3bcc68b7400b88080e` |

Concatenate each column without framing in run order. There
are 192 opened rows across the runs, 16 empty selections and
88 alphabet rows in total (28 masks have aa, 16 have z).

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 4 | 2996 | `28f6e11c48782be523e8407b165b2a7d2ccca1550b0b99ad0f982377f42d39b3` |
| Candidates | 16 | 8468 | `5c801f3f0ff098872b38089c6b9796b510b8fd78ebd0c798764063ac804a48f0` |
| Invocation | 32 | 4144 | `830b49527f1083f2ac4ede5908b3ef63f4fc810a2e2e43278a654422578acf07` |
| Evaluation | 32 | 2432 | `c36208004da75bb9222bfbaf097017c031f6fabfb76f4ceb5c2d5c96676095e0` |
| Basis | 32 | 10852 | `a1acbe08a67e9aaccc35bc1a6012010a9b39b9cb953dab4536c85b3c439c9a40` |
| Replay | 32 | 3136 | `228ca24472cda8745639f66c85e7bc48dc9cbb88972865bec29e08d12efa33f1` |
| Positions | 22 | 808 | `5c63561e6b8e9e56fefd67e3cadc00eb38a7a58ce144e439ba48c52e55555300` |

Repeat mask 31 at each level with the same designation and
Basis. Each claim verifies only under its own invocation.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 155 | `f95a5fb6a6266e97f9e92131b37a2c03b2da7ed8e933e22fc5d88dd39b4aecc0` | `965ad657c0b8148212bbb2010ca1af3b196f040945f9734569019f778ac87415` |
| candidates | 159 | `0268964fdaaa36489156fc03fa2032bd04106d3f483bbffd561407bd42c24a8c` | `7bdf8bd8adf67f6164e2061a19485f720cfcee5f80e50a75f13adcbe582181bb` |
| basis | 154 | `f655beecd73cb02aa9c35be72c41a0d9c718c213fb0f06dcdc937a262f0589cd` | `0de32583e18c4eba7d789b9342e9b8d60a76d7e36513f1fe5af079a7716b18f3` |
| replay | 155 | `288ca95334183a9779e828d41268b4a61de3c4754cb9744530b0c16645cb6aa4` | `b99b2859af8410f4fcefc36423162eae345f550c9185fa3bcc68b7400b88080e` |

Keep the invocation and evaluation of 31. Substitute the Basis
of 30 alone. With the new digest, Replay has SHA-256
`76407389e70012c51e50f4ce8805a5af7a3049caf8932cf5cd3139368fcd1ef0`.
Calculation has four clips and no empty selection.
Verification under the original question fails.

Separately edit just sites at 31. Remove position 2 of a,
or change its value to 255. Keep canonical order and rebuild
digests. Each defeats calculation and verification. At mask
0 remove the clips argument from Basis. Calculation fails
at the inputs. Selecting sites alone while designating
alphabet gives invalid-binding at the root.

### Selector edits

Each row is a separate edit. Expect invalid-program at the
instruction shown, including on empty input. For spare append
a copy of the edited operation with that name, keeping the
originals and outputs intact. The fault is then at 2.

| Instruction | Edit |
|---:|---|
| 0 | Replace octets by contents, Octets, 0 or media |
| 0 | Omit the selector or add a fourth item |
| 0 | Select octets of row.id or of Some(row.data) |
| 0 | Select octets directly on the Bytes injection into Target |
| 1 | Replace media by type, Media or 0 |
| 1 | Select media of row.value |

As a separate control, select octets in place of media
at 1. The instruction checks. Keeping the old declaration
now fails at outputs[0]. Change the type of alphabet.media
to List(Number) there as well. The revised program has
344 octets and pin
`0505f3abee8d6ab10f94877ce5c93ad2c17e5a1f83d7fedfdb2c6128efb2fb64`.
At 31 it succeeds. Values 0 and 255 each appear with each of
the two sequences. The three clips a, b and d now supply
the same sequence across two media.

## 41. Which bytes came from the proof?

A verifier can distinguish two proofs even when both use
the same media type and start with the same encoding.
Which proof supplied each list? Where can the reader
check the signer and the assertion?

[Unpack](unpack.cbor) has 7,259 octets and pin
`5b670fd8b252ed18f4ec50dd4e95b07a8777c018d2ac5c7ed214dab7b0ed7ef2`.
Keep [Choose](#25-whose-verdict-counts-after-checking-the-author)
through instruction 46. Append instruction 47, unpacked.
Project marks.rows from 41 to the following fields in order.
Each dot is a field step as in §40. A proof lookup
returns [key and value](../../spec/alg2/04-coverage.md#2-the-exact-question).

| Field | Expression | Type |
|---|---|---|
| media | row.value.proof.media | Text |
| octets | row.value.proof.octets | List(Number) |
| ref | row.value.ref | Ref |
| signer | row.value.signer | Key |

Append output evidence from unpacked.rows after the three
outputs of Choose. Use §25 at 05 with preferred K. Select
choice and evidence, designate board and eligible. Authorize
these outputs and this disclosure. The same 33 uses, 33
entries and 66 authentications suffice. The choice and the
two designated relations agree with §24 at mask 7.

Each list contains the entire [detached proof](../../spec/alg2/03-proofs.md#1-the-evidence-record)
in order. The media field is application/cbor in both rows.
There is no enclosing Bytes pair or byte string head in the
list. Take e from E, signed by K, and s from S, signed by L.
Rebuild their bodies under [two tools §1](two-tools.md#1-who-published-what)
and their proofs under chapters 02 and 03 with the same public
test identities. The signer payload occupies positions 35–66,
the Ref 69–100 and the signature 103–166, inclusive. Positions
33, 67 and 101 all have value 88 (hex 58). In the list order
K precedes L at position 35 (215 before 252). This gives the
same row order as the Refs in marks. Compare actual bytes at
each link.

| Item | Octets | SHA-256 |
|---|---:|---|
| Proof of e | 167 | `4942fbbbaa89d081e7ad3a39edded49f647710d5262aae8fbbbdf53398e54124` |
| Proof of s | 167 | `477e08c37ae1c4b5d6af0e608545f1115b8b92dcee4cb7a85e963b1a5313ebca` |
| evidence as a standalone typed Set | 1545 | `f203455b398a3cf57d3b2836f7ece8fae0575a1aeab019295985bc6ade18bbd1` |
| Answer | 1641 | `6eb0b9704bea225cb84e34e2c39b376ae1c76d615d313ec9078c7d51080217a2` |
| Candidates | 2521 | `bf8a23e07c32699d0b3ac327852b1b0b3a334ef74267317a69d501f3d12c5fb7` |

Both ship offers reach the same proof of e. Block reaches
the proof of s. The lists expose what each response contains.
Reconstructing a sequence alone establishes neither signature
validity nor completeness of a store's answer.

In the Basis edit just the last number of e's result list
by adding one modulo 256. Update the digests. The rows stay
ordered. Calculation and verification fail. Separately withhold
S's completed empty proof answer for e. A fresh run gives
incomplete at instructions[41] and the original report no
longer verifies. Supplying E's proof alone cannot fill the gap.

## 42. Which input supplied this clip?

A clip can appear on both lists. Keep it once, with both sources.
Two different clips can also have identical contents. Keep both.

[Pool](pool.cbor) has 403 octets and pin
`f943246dce3a0f6618463a14e59abaefb72ef8df88edc3da50f8ac6b0783556e`.
Start from [Alphabet](#40-where-did-each-repeated-octet-come-from).
Replace clips by two relation parameters west and east in that
order, each with the original type. Prepend the instruction
clips with operation `["union",["west"],["east"]]`. Feed
clips.rows to opened. Keep everything else, including the
selections and invocation choices of §40.

Run west masks 0 through 31, and within each east masks 0
through 31. Each side uses §40's bits independently. Number
each side in typed order after masking. A clip row is the
whole record (data and id). The two inputs are supplied.
A role here makes no statement of ownership or authorship.

### West 11, east 22

| clips position | id | west position | east position | opened range, end excluded |
|---:|---|---:|---:|---|
| 0 | e | 0 | — | [0,0) |
| 1 | a | 1 | 0 | [0,3) |
| 2 | b | — | 1 | [3,6) |
| 3 | c | 2 | — | [6,9) |
| 4 | d | — | 2 | [9,12) |

The alphabet and sites equal §40 at 31. For aa and zero,
opened positions 0 and 2 each lead through a to both sides.
Positions 3 and 5 lead only to east via b. Position 7 leads
only to west via c. Five occurrences give seven paths back
to supplied rows. No element leads to e. Its empty expansion
still leads to west position 0.

For each run write three unsigned octets giving the sizes
of west, east and clips. For each clips row in order write
the number of contributing roles, then for each in operand
order its ordinal (0 left, 1 right) and its position on that
side. Each number takes one octet. At (11,22) this gives

    03 03 05 01 00 00 02 00 01 01 00 01 01 01 01 00 02 01 01 02

Positions alone cannot identify a clip. For example (1,0)
and (2,0) have the same stream and different alphabets.
Compare the values at each step too.

### Pool bytes

At (11,22) the Replay run gives

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 102 | `f804a67d9ce9fa807f80070d701e9e5d2282abdaac134fe6a247980af36db649` |
| Candidates | 382 | `a469db88e63a49fa35c910c472591ed7d82429cee925fd7aa63135b7bf8b2089` |
| Invocation | 185 | `e279ae5d6e812cb72b05a5707663569972db34f01f449b6adf7b38fcf4d2127e` |
| Evaluation | 76 | `b3368b380444e36a8a0210734a007bd40b885c9ce8a9a190dd7ce1eb5e8522e4` |
| Basis | 514 | `d31e5920cba485614ec8965947ce40ced814fc9bb27023209d387dc8935f2213` |
| Replay | 98 | `9f8d4e85c837710cc2c1c5acad1eee8dd1fed455d8fdb9fb6a5bd5ca90991ce5` |

Concatenate each column in run order without framing. For
each bit, 768 runs retain it in clips and 256 of those have
it on both sides. That gives 3,840 clips rows, 5,120 input
links and 9,216 opened positions across the runs. Use §40
at the bitwise OR of the masks for each result pair.

| Item | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 4 | 100880 | `5dc464774875a09fcb8bf6a496bb74ac3a91859aa20ef264f72a0140fac77a67` |
| Candidates | 16 | 331792 | `f8f9d95bd59fb35618bd3b4b2a1a36da81d6756a4738faa187a8702bb0da9b47` |
| Invocation | 1024 | 178176 | `edafdc992ba49cea801d7ab089f1ba726ffedc2ab9f7d7ba023a4b87a56a63b2` |
| Evaluation | 1024 | 77824 | `7a303d769dafb6c48be9112aff80f39b1db6fea05126ec2a0adf74cbdc1b8bb7` |
| Basis | 1024 | 455696 | `ededc9b82449769934396d2191a7c559e970f132a1b1368cb37967fb7192dd60` |
| Replay | 1024 | 100352 | `4ce5f2e7de259e6a6f5c3b5162efa4f537eac5cce1c93d9ac9a7cc29d352654b` |
| Positions | 364 | 17152 | `7d35eb277b5e1ec3ef7a25a99b56c76998630855b48a3c41e81f73e190585df2` |

Repeat (11,22) at each level with the same designation
and Basis. Verify each claim only under its own invocation.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 185 | `9d9e522c3ba5dca8e76a16e9f7a1e2bb574520a106b958bbfc3d69ffce2ab9f9` | `8f123024c604459ddf83c8a6464aed0a88a7ddb64a3929114f589b32cfd48a14` |
| candidates | 189 | `93a55666462a64c786127e695bfa21f44c1ba3f9cd56892ea090a93a2bc010a9` | `409b5cf38e2385cac01f8a10a0703448462dbb2ed1b6f8ee9d66b724c7afca59` |
| basis | 184 | `5c08d95c74e8480ce26f7e37c87e2fb552be41100d270e94fc3740c111c3381e` | `a9f8c13db6b7f2244f0cbcf45dfbed6e002e9b1c2d3d051f33f98009e6dd161d` |
| replay | 185 | `e279ae5d6e812cb72b05a5707663569972db34f01f449b6adf7b38fcf4d2127e` | `9f8d4e85c837710cc2c1c5acad1eee8dd1fed455d8fdb9fb6a5bd5ca90991ce5` |

Change west from 11 to 9. Only east supplies a now. Keep
the original Invocation and Evaluation and substitute just
this other Basis. Recompute Replay as in §39. Calculation
recovers the single role at a and verification fails.
Under the original arguments instead remove b's three sites
from the candidate result. The alphabet still agrees. Both
calculation and verification fail with the edited Basis.

### Edits to Pool

Repin each program independently. At (11,22), reverse the two
operands of clips. The new pin is
`5a14224e38530d6629886f683ebd7cffddeb96b0474e7544578bfddf913dbe87`.
Both result pairs stay fixed. The left contributor of a now
has position 0 and the right one has position 1. Separately
use west twice. Only west is demanded. The results equal §40
at 11 and each clips row has both roles at the same position.
East still belongs in the Invocation. Adding it to this
Basis or dropping west defeats calculation. With both inputs
empty the same demand holds.

For each of the following replace only the operation of clips.
Require invalid-program at instructions[0], even on empty
inputs. Repeat as a new unused instruction spare appended
to the original, with the failure now at instructions[3].

- Omit the second operand, append a third, or write Union.
- Replace the second operand by the Text "east", by [],
  by ["east","rows"], by ["unknown"] or by ["spare"].
- Instead change east's declaration and keep the two operand
  names. Try a value parameter of the same Set type, then
  relations with id of type Option(Text), id renamed name,
  one extra field, or the positional record (Bytes,Text).
  In the spare case keep the original declarations and add
  a new parameter of the changed kind or type only for
  spare's right operand.

Keep the original and export a fourth instruction's result
as an additional output. Let that instruction repeat clips
exactly. Designating only this new output as a candidate
beside alphabet is invalid-binding at the root. Designating
clips.rows through a new output instead succeeds.

## 43. Did both calls select the same citation?

[Cite](cite.cbor) has 810 octets and pin
`1bb7a8bb11ccbe376366a9a49750432200fcf9b20d87c43381290647b26a11f0`.
Use [Pointed](#39-which-identical-pointer-did-the-reader-select)
as a supplied import named point with its exact interface.
Declare keys, who and u as there. Replace at by x then y,
both Number values. Write four instructions.

1. one calls point. Pass keys by relation operand and who
   and x by parameter expressions for who and at. Map u to u.
   Select only witnesses.
2. two repeats the call with y instead of x.
3. both takes the union of one.witnesses and two.witnesses,
   in that order.
4. shown is Pointed's final projection on both.rows.

Export claims and witnesses as in Pointed, taking witnesses
from both.rows. Keep §39's selection, designation, keys,
sources in L,R order, authorizations and evidence. Permit
both calls and their argument flows. Set who to a.
Run x from 0 through 4 and within each y from 0 through 4.

Each child reads pointers(a) once in both stores. Its where
evaluates all four pointers. Its own shown is idle. There are
four component uses in all, two distinct requests and four
authentications. The second call reuses both entries. The
calls have distinct invocation digests even at x = y.
The two choices are caller inputs. They establish no
claim about how many people made them.

| x,y | Positions on a in both.rows order | Contributors to each row, in order | Distinct claims |
|---|---|---|---:|
| 0,0 | 0 | one and two | 1 |
| 0,1 | 0,1 | one then two | 1 |
| 1,0 | 0,1 | two then one | 1 |
| 0,4 | 0 | one | 1 |
| 4,0 | 0 | two | 1 |
| 2,3 | 3,2 | two then one | 2 |
| 4,4 | empty | none | 0 |

Each contributing port has exactly one row at position 0.
For (0,0), both roles lead to authored position 0. Each
has an L copy and an R copy of that pointer. Four paths,
one citation. At (0,1), the same claim has two distinct
citations. At (0,4), two paths remain to one citation.
The other call still needed complete answers. At (2,3),
the quotes row sorts last among witnesses by context but
first among claims by role.

At (0,0) both results equal §39's first example. At (0,1)
only the Answer still agrees. Take (0,1) at Replay.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 114 | `db6ed9d4088df1c703c117925c3d369348646db1132456d4da4f8f6ffd10ec87` |
| Candidates | 441 | `6d5c96381c2a25de9c1e7b66d30334f094b0a25dd73af5d7dcfe92794e6fcc74` |
| Invocation | 206 | `7c60d0b6b88f368f17c4af18d372eb488ae2f563295b825a01382414efb16c4d` |
| Evaluation | 1086 | `d7207c485da0696cbe91fb4e8e52510609769c4c5f03a9344abec0efe780aed9` |
| Basis | 1868 | `6798c14e70a0fbedea770e338ef0ed36ccb291206a99f7ea1b6f2b564d903e96` |
| Replay | 98 | `c0e404d4fb66d270785cf5979602312a0d952b60a9a02332aaede7e2cdc4818b` |

Concatenate the 25 runs without framing.

| Item | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 7 | 3255 | `6aac77f1e44154cc8037efa1a16748f10403cde8783a0b163c9d7189efd28220` |
| Candidates | 11 | 9851 | `b0c716176c7e4fdf96d37c0843d568618e14347bffd1888106e471a0e88c4d2c` |
| Invocation | 25 | 5150 | `1192e03a32289e0516e10517da16ff4a22db9461184e54b30b398dffe892d956` |
| Evaluation | 25 | 27150 | `f41992a5af6aa2402adae6c458931d4ead56bef844a96a03cd0567c838225ee6` |
| Basis | 25 | 45526 | `11ccd89da05a02d0fb9d438e69c0a0433cdcf57ed56892b7aa7f9b9abb424e80` |
| Replay | 25 | 2450 | `7f20ca0e6f17533dd36b8fe87bbeacff2558f854ca70411a10ad4a12ff8703a0` |

Substitute the (4,0) Basis under (0,4) as in §42. Both
results agree. Calculation follows two instead of one.
Verification fails. Separately at (0,1) keep both original
arguments and drop the second candidate witness. Calculation
and verification both fail.

At (0,0), separately restrict slot 0 at call path [0] to
component 0 and at [1] to component 1 in the same run.
Keep their names and scopes. Two uses remain, one per
entry. Each role now leads to one store, the first to L
and the second to R. Both results still agree with (0,0).
The restrictions item in both Invocation and Basis is
`[[[0],0,[[0]]],[[1],0,[[1]]]]`. At Replay the restricted
run gives the following items in addition to the two results.

| Item | Octets | SHA-256 |
|---|---:|---|
| Invocation | 220 | `acfee07720c3e98a3b89a67f11f89d9707a2ebe5aa86c3fa594f348657c4bbb2` |
| Evaluation | 1086 | `2e83b4eaad4914c75f0928bcb48b7118de5b8c69f1e9840e8b436e9d37406bbb` |
| Basis | 1766 | `fafe623cbbd5e46938c4f100d86e9c63203811c9f9db327e447939c37d4fc433` |
| Replay | 98 | `6f10e02b204997e95494e8fc888eab25c021b6e9c89471e2d3a5194c92c68c8c` |

For (0,0) exchange the restricted and unrestricted Bases.
Keep each original Invocation and Evaluation and recompute
Replay. Calculation follows the received restrictions. It
finds two uses with the restricted Basis and four without,
using the same two request entries. Verification fails both
ways. The recipient must independently authorize each run.

Withhold R's delivery from the original restricted run.
Verification fails and a new run is incomplete at
instructions[1], instructions[0]. Without either restriction,
withholding R instead gives incomplete at instructions[0],
instructions[0].

## 44. Does each request have a unique citation?

Two requests for the same key can use one citation. Two distinct
citations can make either request ambiguous. Count whole rows
in the right relation before projecting any fields away.

[Unique](unique.cbor) takes 655 octets and has pin
`bec406b33c8249037795e77d81f3c7f40efbbfd29021bcc4924f14aa7bbd3900`.
Use the Ref values a and f and the four seen rows of
[§39](#39-which-identical-pointer-did-the-reader-select).
This time both inputs are supplied relations. No slot, import,
publication or store. The first parameter asked has fields
id Text, role Text and target Target in that order. The
second, available, has Pointed's witnesses type.

1. found attaches available to asked. The left key is
   the record with role from row.role and target from
   row.target. The right key is Pointed's projection
   expression, the same two fields from row.value.
2. shown projects found.rows to the one-field record
   with right from row.right.

Export support from shown.rows, then details from found.rows.
Select support and designate details. Use history, batch false,
an empty context record and Replay unless stated otherwise.

| Bit | id | role | target |
|---:|---|---|---|
| 0 | a | quotes | Ref(a) |
| 1 | b | uses | Ref(f) |
| 2 | c | uses | Ref(f) |
| 3 | d | quotes | Ref(f) |
| 4 | e | uses | Occurrence(f,0) |

The id values are Text. For asked masks 0 through 31, in
each case run available masks 0 through 15. Bit i on the
right selects authored position i. Filter the ordered rows
0,1,3,2 and number the survivors from zero. Use this local
number for links.

At (31,13) the right rows name positions 0,3,2. In details
order the rows contribute as follows.

| id | right input position | authored position | support row |
|---|---:|---:|---:|
| a | – | – | 0 |
| b | 0 | 0 | 1 |
| c | 0 | 0 | 1 |
| d | 2 | 2 | 3 |
| e | 1 | 3 | 2 |

Support is None followed by Some of each whole witness in
typed order. For each successful run write three octets,
the counts of asked, available and support. Then for each
details row write two octets, 0 for None or 1 plus the
right input position for Some, then the zero-based support
row. This Positions stream for (31,13) is

    05 03 04  00 00  01 01  01 01  03 03  02 02

At (31,14) the same positions lead to a different citation
for b and c. Both results change. At (31,15) b encounters
positions 0 and 1. The instruction refuses `ambiguous` at
instructions[0]. Even the earlier miss for a gives no
output. At (25,15) neither b nor c asks. The duplicate
key remains on the right and the instruction succeeds.
At (31,0) five misses give a single support row. At
(0,15) support and details are both empty.

Exactly 24 left masks request the repeated key and four
right masks have both witnesses. Each of the 96 refusals
has the same 64 octets at every level, SHA-256
`f3500239ddeefecf27d968bf3ba588220ca75e079672478b2a83118ed6bdc0fd`.
Across successes there are 1,008 attachments, 464 with
Some. Each successful explanation stops at the supplied
relations. None cannot establish that a store lacks a row.

### Items at (31,13)

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 499 | `46bec986f986c5a2f4d79ade7317a126161bb5ce2b04cc843c7645be7cdfc544` |
| Candidates | 1338 | `dddb5bd53801eb26ed886882091f06a45eb5d6822e26f0f0d5904ffe236299fa` |
| Invocation | 767 | `d378dd08ef1f163ad35abb57e3c1bfe3c5fa5eadcc92e949912ef4672378b869` |
| Evaluation | 76 | `a346cc91aa54f8b219306170bcf268079a6820ab24b08d707d209fbeacf623f5` |
| Basis | 2052 | `6ef63965451641e2bc0413e41be3c82f404c1e83e02236a6f380a7817d9f4431` |
| Replay | 98 | `fadfe50d19b2b71433f9f3e961fd74852f982db80f867d64913e4d1d12df3fdc` |
| Positions | 13 | `3588445b054ba8e3a9a86a75946e88d48eb7d4063456dfcc0ef8f76faa8d9d2f` |

Keep these example inputs. Change the level in the Invocation,
update its digest in the Evaluation and recompute Replay over
that Evaluation and the unchanged Basis.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 767 | `620d28c53bb93314c5ac8b8e114ff8e90d51e0557c106184787dafd980744e45` | `25555d001da6ad782f5279870da1d1a65e300a83b732a9cf529434d00c86c867` |
| candidates | 771 | `f33558695d51f6db5e92f18f27c955a796bb26ca66ebdcedb44724b79b1de22a` | `5d734fe28bb4862cc36935f25c1cc3f66b9db81e10c5cb6af854268e22576dfa` |
| basis | 766 | `df7b3222feabadf6e3e23829aee9e29ad9b1a0b04a4c482b7b6f409cc15c866a` | `616c11b624a56c534ada84efeb04560e0e3c752cbc22682e7cac19f2be3e7f4c` |
| replay | 767 | `d378dd08ef1f163ad35abb57e3c1bfe3c5fa5eadcc92e949912ef4672378b869` | `fadfe50d19b2b71433f9f3e961fd74852f982db80f867d64913e4d1d12df3fdc` |

Concatenate each column without framing over the 416
successes in run order. For the last line alone use every
run, substituting the chapter 12 refusal for Answer on failure.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 24 | 105780 | `3392bbba11e5df89dbdfa013dd4681489f0a81a36248a4921c0a96fed95f23b4` |
| Candidates | 180 | 263692 | `924ca477ec43d4044544514cf107d847db4d9371602218f75556937acb45200a` |
| Invocation | 416 | 210432 | `98d9eee0e217e1424386b4b8a860c0f453fe0114ca190a4a04474daffd325e15` |
| Evaluation | 416 | 31616 | `202fd300d1e8edbe452c8b641e20d5f8dcc2e405d97ec1912077099c3783ff5d` |
| Basis | 416 | 452076 | `2fd93f5bfce96791467dbc32a5d74b5adb6f0dbba43a938721060de380eb32d2` |
| Replay | 416 | 40768 | `1ccf6c17e2beebf82242b450f356eb590b2795d649a2f88eff8e3dd6076c2dfa` |
| Positions | 100 | 3264 | `cff9e833917cb8db358b1e967457632414b248d895c499d2250671f524b2ae48` |
| Answer or refusal | 25 | 111924 | `d7b5f146197ac81c416be4659c413ed14b3afe93fb3f30dceb1cb96c41774ddb` |

### Controls

- With (31,13) change only the available argument of the
  Basis to mask 15. It is still a well-typed input. The
  calculation encounters ambiguity and fails. Verification
  fails even after updating the Replay digest.
- For (25,15) substitute the whole Basis from (25,12).
  The two unrequested witnesses disappear. Both results
  agree. Calculation succeeds with the received right
  relation and its new positions. Verification against
  the original question fails.
- Duplicate an available row before forming the Set.
  Nothing changes. Separately, at (31,15) first project
  available to the right key and attach to that relation
  on the whole projected row. Both b and c now receive
  Some of one key with two producers. Change the output
  types accordingly. This asks for a unique key.

### Static edits to Unique

Apply each edit separately to found. E and F are its left
and right keys. Also apply each edit only to an appended
copy named spare, leaving the original instructions and
outputs untouched. Expect `invalid-program` at instructions[0]
for found and instructions[2] for spare, even on empty inputs.

- Drop F, append a mode or spell the tag Attach.
- Replace asked by `["missing"]` or available by `["found","rows"]`
  at found. For spare use `["spare","rows"]` for the latter edit.
- Use F on both sides, or E on both sides.
- Keep E and replace F with just row.value.role.
- Rename only the role field of F to kind, keeping its
  expression. The two record types then have different names.

Changing only available to a value parameter of the same
type also fails at found. For the spare version add such a
parameter named extra and use it only in spare's right role.
For a valid control, add the original spare unchanged.
Another valid control uses `["available"]` twice with F on
both sides at spare. Either unused instruction leaves both
results unchanged, even if executing it would refuse.

## 45. Did both selections name one citation?

[UniqueCite](unique-cite.cbor) takes 1,351 octets and has pin
`75e08abc36fb49e89474417892d04e556d3d3bf69833b8a98b89e0c8f29b560c`.
Import [Cite](#43-did-both-calls-select-the-same-citation)
as cite, then Unique as unique, with their exact interfaces.
Supply Pointed through Cite. Take the parameters and slot
of Cite, appending Unique's asked parameter after y.

1. picked calls cite. Forward all four of Cite's parameters
   by name, the relation by operand and the three values by
   parameter expressions. Map u to u. Select only witnesses.
2. checked calls unique. Supply asked and picked.witnesses
   for asked and available. Select support and details.

Export support and details from checked in that order, then
witnesses from picked. Use §43's inputs and signed evidence,
unrestricted, authorizing the new calls and flows. Select
support and designate details. First use asked mask 31,
then 25. Within each run x from 0 through 4 and within x
run y from 0 through 4. For each pair apply §44 with the
available mask given by positions in {x,y} below 4.

Cite's shown is idle. The calls enter in order [0], [0,0],
[0,1], [1]. There are four uses of two requests, two
responses per child read and four authentications in all.
The left requests are supplied by the caller. Each available
row refers to a pointer in the same signed assertion a.

| asked | x,y | What the reader can establish |
|---:|---|---|
| 31 | 0,0 | b and c share one row. Both selections name position 0. Each selection reaches both store copies. |
| 31 | 0,4 | Same results. Only the first selection supplies position 0. The second looked and missed. |
| 31 | 0,1 | Two distinct positions support the same role and target. The child refuses. |
| 25 | 0,1 | The two positions remain. No request names their key. Three misses project to one None. |
| 31 | 2,3 | d and e succeed. The quotes row is second on the right. |
| 31 | 4,4 | All five requests miss. Both reads were demanded. |

None means that the **selection** supplied no matching row.
In the last run a still has all four pointers. In the first
run the selection is unique even though a also contains
the same claim at position 1.

Only (31,0,1) and (31,1,0) refuse. Both give `ambiguous`
at instructions[1], instructions[0] and no partial answer
at any level. The refusal takes 79 octets, SHA-256
`1b13ec444447ec5c7fe3fcafd5bcadb4a948e56dcfca549305a8b35ed917dc4f`.
Across successes there are 190 attachments, 64 with Some.

### Items at (31,0,0)

Use the same Positions convention as §44, at the input of
Unique. The example gives

    05 01 02  00 00  01 01  01 01  00 00  00 00

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 258 | `a6b04dd56d8a794727b3cc25f5252fb74b2a05356a1275d8577567ca98445327` |
| Candidates | 860 | `c3f2f76166bdfa2afb01fd72915f980a3631a01ea80a2c91c07de63b9be772bf` |
| Invocation | 459 | `9a064c192d6d9d4ae4dcea9654bae97edf90bfccde4fde2fd161bc0e9027f4a9` |
| Evaluation | 1086 | `902a50750c857aab1dacb8421c06196f496403803025d8302ed1b8b5a5d7ada2` |
| Basis | 2542 | `2824bbc21a114027c04d12a35e7b8b17117b5aaf653cb3fd043ea1bfe1df7e08` |
| Replay | 98 | `4bab23fe4c617f9c82ee34edca6750dcc60836db1e06dd687bf0d897c6a96436` |
| Positions | 13 | `b6145bc794ca9b9d09566c2c47761af5e3acbba852ed8993206c680c3eed4b90` |

Keep these example inputs. Change the level in the Invocation,
update its digest in the Evaluation and recompute Replay over
that Evaluation and the unchanged Basis.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 459 | `c5590c8961c964501f893021c6e211c4d098709e2115733960c34d6bb26e32ae` | `b5eb051fe845aa896d941464814d3596ab1200ffefb32053a1a2c6d2320c406a` |
| candidates | 463 | `e79a82671573ce48cea5492e74f7dc851d0109c76dace711a044c0c92147f6f0` | `34269a96f4b9cbfba67d36021375abf36a198a3a0ec9ab8c9eed3e3ee5c2ca4c` |
| basis | 458 | `70a1960530de6dc20b5a5a74631b14b82b7899f6a864c6d62a878f09be5744df` | `a627f28942a2d26483959612b532d40444690028c398054454dcdfbd53ec4471` |
| replay | 459 | `9a064c192d6d9d4ae4dcea9654bae97edf90bfccde4fde2fd161bc0e9027f4a9` | `4bab23fe4c617f9c82ee34edca6750dcc60836db1e06dd687bf0d897c6a96436` |

Concatenate each column without framing over the 48
successes in run order. For the last line alone use every
run, substituting the chapter 12 refusal for Answer on failure.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 10 | 12710 | `c8ea0a6d856398265632db9592bafc062b53d8f7704cb75fe4b01ceffbcde3e3` |
| Candidates | 14 | 35684 | `5cfe8bfa1cb1e449d1e9b3758578aaca932a527276394ea0c144117433ae0186` |
| Invocation | 48 | 19832 | `4019e541d08b43f3bf2749b91c7c0a4e317266cd3e0569c4a95142c3a5ad7b29` |
| Evaluation | 48 | 52128 | `708eaea972b6c9d5d0a163009cb865666711a7b29b2d678534eb6b372fd07e88` |
| Basis | 48 | 114220 | `102601b1f77001bd4c399813df6b2f2a93b16044698efe81ca932c40ee1e2c72` |
| Replay | 48 | 4704 | `33d23d22feadc04c5a669626fda6720bae17fab8f1cc17a4123b781358700fd9` |
| Positions | 15 | 524 | `755a40ae38bd1b64fa455049737213cd56dbb24017bc5ca385e36cd119148372` |
| Answer or refusal | 11 | 12868 | `c9a35802673f2f813314595bfea35f3dd2981bb468802e91e153f374c7792eed` |

### Import and call sites

Append spare to Unique as in §44 and omit F in spare.
Update the pin in the unique import. Keep its interface.
The resolved root fails with `invalid-program` at imports[1],
instructions[2]. Separately, on the original graph change
picked to select only claims. The reference to its
witnesses then fails at instructions[1].

### Change one choice

- Under (31,0,0) substitute the Basis from (31,0,4).
  Calculation follows only the first selection to the row.
  Verification fails under the original Invocation and
  Evaluation with a fresh Replay digest.
- Instead change only argument y in that original Basis
  to 1. The received inputs reach the second call and
  encounter ambiguity. Calculation fails without a result.
  Verification fails too.
- Withhold the delivery from R. Verification of (31,0,0)
  fails. A fresh run at (31,0,1) gives `incomplete` at
  instructions[0], instructions[0], instructions[0] before
  the attachment can run.
- At (31,4,4) both selections miss. Withhold the delivery
  from R. Verification fails. A fresh run gives `incomplete`
  at instructions[0], instructions[0], instructions[0].
  The delivery from L alone cannot establish five misses.
- At (31,0,1) select only witnesses with no designation.
  Two rows, no ambiguity. The checked call is idle.
  Designating details with this selection gives
  `invalid-binding` at the root. Denying argument flow
  to checked with no designation gives `invalid-binding`
  at instructions[1] even though that call is idle.
  Both binding faults precede any read.

## 46. Which routes still reach the result?

A change at F can reach d through b or through A and c.
Remove one route. The answer can stay the same. A reader
must be able to find the lost edge, even when it was never
needed to reach a new vertex.

[Reach](reach.cbor) takes 194 octets and has pin
`9d8b798967c49ec6d7296d7fd26dd83c7e8132cdc456357581e4d8da3c200169`. Use two relation
parameters, seeds with the single field vertex Target,
then edges with fields from Target and to Target. No slots
or imports. The only instruction is closed with operation
`["walk",["seeds"],["edges"]]`. Export reached from
closed.rows and links directly from edges, in that order.
Select reached and designate links. Use Replay with empty
context, no time bound, no restrictions and no store.

### Inputs

Use the Refs f and a of [§39](#39-which-identical-pointer-did-the-reader-select).
F and A mean the Ref variants of Target for f and a. O is
the Occurrence variant for (f,0). Lowercase b, c, d and z
are the corresponding one-character Text variants. These
are vertices, with no implicit links or source reads.

Use seed sets 0 through 3 in order, respectively empty,
{F}, {z,F} and {O}. Within each use edge masks 0 through
127. Keep the rows for the set bits, in this typed order,
and renumber from zero. Call the inputs (seed set, mask).

| Bit | From | To |
|---:|---|---|
| 0 | b | d |
| 1 | c | d |
| 2 | d | F |
| 3 | F | b |
| 4 | F | A |
| 5 | A | c |
| 6 | O | A |

At (1,127) the result order is b, c, d, F, A.
Keep these links. All positions are local to their relation.

| Result | Seed position | Incoming edge positions | Source result positions |
|---|---:|---|---|
| b | — | 3 | 3 |
| c | — | 5 | 4 |
| d | — | 0, 1 | 0, 1 |
| F | 0 | 2 | 2 |
| A | — | 4 | 3 |

Edge 6 also ends at A. Its source is outside the result,
so it contributes nothing. Keep the whole input in links.
The edge into F contributes even though F was a seed.
At (2,127) z survives without an edge. At (3,127) O
reaches A and eventually F. There is no reverse step
from F to O. At (0,127) the cycles contribute nothing.

For Positions write one octet each for seed count, input
edge count and result count. For each result in typed order
write the seed position plus one (zero if absent), then the
incoming count. For every incoming edge in increasing input
position write that position and its source result position.
Use one octet per number throughout. Positions is a test
column. It adds no field to the reported items.

### Items at (1,127)

    01 07 05 00 01 03 03 00 01 05 04 00 02 00 00 01 01 01 01 02 02 00 01 04 03

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 155 | `216335dc11bd72eab0f313d3852cc9ddae971fb4a7ac5277d192ab5b9d732375` |
| Candidates | 477 | `51401bd0b20d5e1a1069e6983ddaf2c039d1243d53d506f091c69cb1df9186b5` |
| Invocation | 445 | `9d648a0c360e1f99aada5494f76ce8856ac9460b078abf08c8eb928652a6ed3a` |
| Evaluation | 76 | `ce67e2b3ac0adda844ad44c0507ff30473d667f751f4bea55ab02b877388b28f` |
| Basis | 869 | `afbf8a3b6550b59ad7584f3f809c23aa96c95392812c0f17af36b35678c66912` |
| Replay | 98 | `7b267b90034684c536841ba9552afb61e686c46d92ed18b52cccca03ecbb18ff` |
| Positions | 25 | `74743558edde443e464d92dbf9d5c59930ab8982106b81b6f70aefbc1fea7293` |

Keep these inputs. Change only the observation level,
then recompute the dependent digests. The Basis stays fixed.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 445 | `68596696cf68746a81006144de32727f64a85908a44db80da15961fb7549800d` | `4899157c1c2ee43f20f07b6253e4f5be4655815ed20b76cf5ca52726ac264db6` |
| candidates | 449 | `38a90f0c64eda86bc267abcfa6e3c8d2d0c6fb9394aeb78f48a718265bc61dfa` | `ca4f505f6d182a40dc9d225d231b0571f6f62769f5eba0c9f00bf631ea1dec64` |
| basis | 444 | `b2e21cea7e825646256ea523b80f13ed1f2b316a7f8b4ae2c9a2760879c22cbe` | `c15b15781070698f636ab59f22260f70c4f4710779479039b1735d086e4cd147` |
| replay | 445 | `9d648a0c360e1f99aada5494f76ce8856ac9460b078abf08c8eb928652a6ed3a` | `7b267b90034684c536841ba9552afb61e686c46d92ed18b52cccca03ecbb18ff` |

### All 512 runs

Concatenate each column in run order, without framing.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 27 | 57828 | `b94cd6bf05cfc6018583837ba9e9e65fc0dd72f212a14bb20a54194784b026ce` |
| Candidates | 512 | 148964 | `40339bffcf3836a2e04f0fbee8e59907ca8ff610954657ce2e8df9f0e6277b8b` |
| Invocation | 512 | 150144 | `7fb9547dd22c41e119ed5c64fd9d470b69200176af902d778944ce81628ab0d4` |
| Evaluation | 512 | 38912 | `6978726e312fd9987f3b7bf4a74f2cdc493cf374763a1d8848bc43ba599d2197` |
| Basis | 512 | 271972 | `c3491d15f669fb66b481e4d421a1bfe2db574db0920868722d8152fd93e4ac7e` |
| Replay | 512 | 50176 | `f02a04ac8308f4a20d061770d81f71672ed92d8f348585c31c488d37978b9cd2` |
| Positions | 189 | 4804 | `78268eef13702d383c0c89dd263c6082a38bd283cd9b24b27a2f8642e89f1167` |

There are 1,044 result positions and 590 reached edges.
Count a reached edge once even when many routes pass through it.

### Changes under the original question

- At (1,126) d loses its incoming edge from b and remains
  reachable. At (1,125) d instead loses the edge from c.
  The three Answers agree. Candidates distinguishes all
  three. At (1,124) d disappears and the edge back to F
  has no reached source.
- At (1,63) only the unused edge disappears. Answer and
  the contributing edges agree with (1,127). Candidates
  still changes. Selecting only links with no designation
  leaves closed idle. Designating reached then fails
  `invalid-binding` at the root.
- With edges 127, add b as a second seed beside F. Answer
  and Candidates agree with (1,127). The reader can now
  follow b both to a seed and to F. Replace just the
  original Basis by this one. Calculation succeeds with
  both links. Verification fails under the original
  Invocation and Evaluation with a fresh Replay digest.
- At (1,127) change just the edges argument of the Basis
  to mask 126. Keeping the original links output defeats
  calculation. Change that output too. Calculation now
  shows one incoming edge to d. Both edits fail verification
  under the original question with fresh Replay digests.
  Removing d from the original reached output alone also
  fails both checks.
- At (0,127) both arguments remain demanded. Omit either
  from the Basis. Calculation and verification fail.

### Static edits to Reach

Apply each edit independently. Expect `invalid-program`
at instructions[0] even with no rows. Repeat at an idle
copy named spare appended at instructions[1], expecting
the fault there. For schema edits on spare append a new
relation parameter of the edited type and use it only
in the affected role of spare. Do likewise for kind edits.

- Drop the edge operand, append a mode or spell the tag Walk.
- Use a missing seed parameter, a reference to this
  instruction's own rows or a forward reference. For the
  last case append another valid walk named later and
  use later.rows for seeds in the instruction under test.
- Reverse the operands or use either relation twice.
- Change either parameter kind to value.
- Rename vertex to id, add a second seed field or
  replace the seed row by a one-element tuple.
- Rename from to origin, rename to to vertex, omit to
  or add a label Text field. Keep fields in typed order.
- Change just vertex, just from, just to or both endpoints
  to Ref. Target and Ref differ even for Ref-only inputs.

An unchanged idle copy is valid. As a separate valid edit
supply closed.rows as its seed operand. Select only the
original reached. Neither spare runs.

## 47. Which signed citations supply an edge?

[ReachCite](reach-cite.cbor) takes 977 octets and has pin
`f9f40c6971bb89b24881fbe812a4580607981f8a2d4bcceed83659ccd53a8565`.
Use [Cite](cite.cbor) and its Pointed import as in §43.
Keep Cite's parameters keys, who, x and y in order. Append
seeds and extra with Reach's seed and edge relation types.
Use Cite's slot u. Import Cite as cite then Reach as reach
with their exact pins and interfaces.

1. picked calls cite with the four like-named parameters
   and u mapped to u. Select only witnesses.
2. arcs projects picked.witnesses to the record with
   from = row.value.target and to = inject(6,row.value.ref).
3. given takes the union of extra then arcs.rows.
4. follow calls reach with seeds and given.rows for
   seeds and edges. Select only reached.

Export reached from follow.reached and links from given.rows
in that order. Select reached and designate links. The
policy counts every selected pointer, including quotes.
It gives no judgment about standing. Only the pointer
comes from the assertion. The caller supplies extra.

Use §43's unrestricted signed inputs and permissions
extended to both calls and all flows. Use seed set 1 and
extra mask 47 from §46. Run x from 0 through 4, within
each y from 0 through 4. The entered call paths are [0],
[0,0], [0,1], [3]. Both Pointed reads demand both
components. The four uses share two entries and four
authentications. Walking asks no additional question.

Each selected authored position among 0,1,2 contributes
F → A (bit 4). Position 3 contributes O → A (bit 6).
Position 4 misses. Add the resulting bits to mask 47
and apply §46. Only bit 4 adds A and c to b, d and F.
An edge from O cannot make A reachable from F.

| x,y | Producers of F → A |
|---|---|
| 0,0 | One witness at 0 with both call roles |
| 0,1 | Two witnesses at 0 and 1 with one role each |
| 0,4 | One witness at 0 with only the first role |
| 2,3 | The quotes witness at 2, after the witness at 3 in typed order |
| 3,4 | None. The input contains O → A |
| 4,4 | None. Only extra remains |

The first three Answers and Candidates agree. Follow
each role to the authored position in a through the
component entries of §43.

For Positions start with the entire §46 stream for the
child inputs. Append one group per edge of given in order,
including edges with unreached sources. Write 1 for an
extra contribution and 0 otherwise. Then write the number
of distinct contributing rows of picked.witnesses. For
each in that relation's order write its authored position
and a mask, bit 0 for Pointed call one, bit 1 for call two.
Each number takes one octet. A second component copy adds
no call role.

### Items at (0,1)

    01 06 05 00 01 03 03 00 01 05 04 00 02 00 00 01 01 01 01 02 02 00 01 04 03 01 00 01 00 01 00 01 00 00 02 00 01 01 02 01 00

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 155 | `216335dc11bd72eab0f313d3852cc9ddae971fb4a7ac5277d192ab5b9d732375` |
| Candidates | 403 | `dfddca9997364ddcd50483e973e43cd3e0b50cc56b9530f64c77e152819b8ada` |
| Invocation | 419 | `2f897583ee7b5a6740e72732bb4f50934024111a5b8c5b56b72778ee9cec7958` |
| Evaluation | 1086 | `ad35ae9773df551d5b8744274cbad748ec4a0d8c9697e064a2a0f52ea354205d` |
| Basis | 2047 | `6e8bb9c1e9b21fa80ab79f3952ddadf836fd3ae05a11b41dfffad9f27676c6f6` |
| Replay | 98 | `5714cbe8d830333f13e0b93ea1c7f8b4e201e5259e89698f1a8c9178ace89060` |
| Positions | 41 | `f9109e1661b43add5d154bd56d27a2fe8fc84ea667d3962d53a092ae9f60be26` |

Keep these inputs. Change only the observation level,
then recompute the dependent digests. The Basis stays fixed.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 419 | `951b8d11773ec498b42e4b6b818fb6a233a603dd7be88f66559bb9860714e608` | `bd66d7e4a13323e5e3f77c7c93640aa623192bb737a5ad346c781b5ee7718712` |
| candidates | 423 | `12e9b3dec0105ff7665f3cd8384550a4320baaa2695617caac84e56b4a865f79` | `743fda28f673b1dcab42b015b2ac76d61b9c220cdbd150dd821abd0a3cd82089` |
| basis | 418 | `2a2cf168ebf9670f358a9b08e4c7bc005b95e93295b539bcb5a361e12d56d460` | `fee13171fe67d98f66b1ed37e506df8c62edce9ad5f8208a13b05d1bdafa4783` |
| replay | 419 | `2f897583ee7b5a6740e72732bb4f50934024111a5b8c5b56b72778ee9cec7958` | `5714cbe8d830333f13e0b93ea1c7f8b4e201e5259e89698f1a8c9178ace89060` |

### All 25 runs

Concatenate each column in run order, without framing.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 2 | 3707 | `91227de7be52f48a5357d1f4d80398b1c3c7e3e98807be81379bf2ec6b1c13e1` |
| Candidates | 4 | 10281 | `43f3800f87872112a0a8aec9fc76417fa3c5191f39dae4e51c478885e11c4af4` |
| Invocation | 25 | 10475 | `c956f63ccf08ed1173263264227eed65e0347978b9044393bf2455b5344f75dd` |
| Evaluation | 25 | 27150 | `e1a033f3895445b772b8260a1c3167c62cf6563e189beb4c64dae80edc98aaed` |
| Basis | 25 | 51381 | `bff58c9e970c4d12ad4e0f3438f072fd07ef3ce429495e8b988f3ce0284f8b92` |
| Replay | 25 | 2450 | `b96c4aea9b4fbf661df7fe750b099bf0073b270208b18fe9d61bbec177847d14` |
| Positions | 25 | 967 | `8fdeac65ce88bd229f122b07969b268e7bce4413c9b334058bc865f2cb2aea28` |

### Change one source

- Under (0,1) use just the Basis from (0,4). Calculation
  gives the same results with only position 0 supplying
  F → A. Verification fails with the original Invocation
  and Evaluation and a fresh Replay digest.
- Change just y in the original Basis to 3. Calculation
  fails since links lacks O → A. Verification fails too.
- In a separate run at (0,1) add F → A to extra. Keep
  the same result and candidate bytes. The edge now
  has both union roles. Only the arcs role leads to
  the two signed positions.
- Withhold R's delivery at (4,4). Verification fails.
  A fresh run refuses `incomplete` at instructions[0],
  instructions[0], instructions[0]. The caller's edges
  alone would have given the same vertices.
- Separately at (0,1) use empty seeds. The empty result
  still needs given, including both reads. Withholding
  R gives the same failure and refusal as at (4,4).

## 48. Who cited this finding, and where did the search end?

Start at f. The reader wants the citing assertions and
each exact pointer that led to them. The reader also wants
to check a claim that the search finished at d. Neither
store holds f.

Use [discovery §8, Two roles and two paths](discovery.md#two-roles-and-two-paths)
throughout, starting with L,R and roles quotes and uses.
Use the source choices, trust, proofs and history of
[§22](#22-which-pointer-and-grant-count-together).
Supply programs directly. Authorize all uses. No batch,
publications, restrictions or additional context. Use
Replay unless varying the level. Ask incoming with role
and tagged Ref target, omitting context. Positions below
use the schedule in discovery §8.

[Echoes](echoes.cbor) has 309 octets and pin
`b4af327b7e2797b53418021581cb261d131e13e3e4e9552b078dbd3e782339c5`.
Let I be Set({ref Ref}), R be Set({role Text}) and
P be Set(Pointer) with the five fields of [04 §2](../../spec/alg2/04-coverage.md#2-the-exact-question).
Expand all three types in chapter 05 order. The five
sections after the program profile are

    [["seeds","relation",I],["roles","relation",R]]
    [["u","indexed"]]
    []
    [["found",["discover","u",["seeds"],["roles"],"whole"]],
     ["distinct",["project",["found","rows"],
       ["record",[["ref",["field",["row"],"ref"]]]]]]]
    [["citing",I,["distinct","rows"]],["citations",P,["found","rows"]]]

Select citing and designate citations. The Answer lists
b,d,a,c in Ref order. Reached also includes f. The seven
citations are the discovery §8 result in Pointer order.
The projection groups are [0], [1], [2,4,6] and [3,5].
For c the two positions lead to different targets a and b.
At a both 0 and 1 lead to f. Position 2 also leads to f
and retains context Some("c"). Position 3 points to an
Occurrence and adds nothing here.

There are 20 strict entries with 40 authentications,
10 contributing rows and 13 complete misses. This includes
four misses at d, whose own citation came from R. Keep
all four even though none supplied another Ref.

### Positions

This test column has one unsigned octet per number.
Concatenate these parts without framing.

1. Reached count. In visit order give each visited Ref's
   position in the typed reached Set. Queue seeds in typed
   order. With zero roles retain seeds but omit all visits.
2. Demand count and citation count. In demand order give
   each demand's entry position in the chapter 14 table.
   Remember that quotes precedes uses in Text order while
   the encoded key pairs put uses first.
3. For each citation in result order give its citing output
   position and its contributor count. Then for each copy
   in demand order give the demand and local response row.

For the example the three parts are

    05 00 03 01 04 02
    14 07 05 0f 00 0a 08 12 03 0d 06 10 01 0b 09 13 04 0e 07 11 02 0c
    00 01 01 00 01 01 0f 00 02 02 02 00 03 00 03 01 06 00 02 02 02 01 03 01 03 01 0a 00 02 02 00 00 01 01

### Items for f with both roles in L,R

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 202 | `5f9039152dd70b4e822aa5f7ef962adba257fc9c40ffa7b2a65e7cbd083c1958` |
| Candidates | 839 | `39207962cafecdc2af870e58f433a98b0591c17b418db9a83577074ab17c0d6f` |
| Invocation | 188 | `8cf6a60af0746cb068035b90b528fa7747c21359c2fa889a351d9c3bb96f6774` |
| Evaluation | 10,447 | `3e7ef8026e33a8b203450bdf6d5f7f71090665d971a58f6f1f21f038c86f4615` |
| Basis | 6,190 | `2a8dc9cbbd7aef3caa4040f85234dbd82cb477a3ca10811951da629d12699892` |
| Replay | 98 | `c237263aedb3b5b5bafac081b1d213fb2364446e86424b8da63ce876ccecef01` |
| Positions | 62 | `c2a71b5160cb43acf55d3a38db4fcbe0159fbd78635112c0a1593215353065d5` |

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 188 | `6e501af915d3af75136dc29509ee04aa7fd7914ca262a61310b5acaae175c904` | `81fa3dfd721966892791456a07f39f64f326b4fd9b7ccf61f78a9cd35fc250dd` |
| candidates | 192 | `a6ba05d6dd455594071af44363092be3e27179336ece89782434e61b70e1f738` | `8de6fb73488c8b914107fb179aae171b8a2f7b7efa88147a2dd3368660b07ad2` |
| basis | 187 | `72e7085acfcb13d5a5790ec17d2114e0c97724c5dce15c51aecad80f5339ab81` | `961df76c5a08c3aae6ea2dc8138d7b524d6795e1231f15582d73e71fd46867cf` |
| replay | 188 | `8cf6a60af0746cb068035b90b528fa7747c21359c2fa889a351d9c3bb96f6774` | `c237263aedb3b5b5bafac081b1d213fb2364446e86424b8da63ce876ccecef01` |

### All 60 runs

Use this order from outermost to innermost.

- Bind u to L,R then R,L then L alone.
- Use seed sets {}, {f}, {c}, {f,a}.
- Use role sets {}, {""}, {uses}, {quotes}, {quotes,uses}.

Encode the role rows as Text, including the one empty
string. With {""} ask each selected component once for
that role at each seed. All miss. With {} ask nothing.
Across these 60 runs there are 26 distinct component
questions. Add six misses for the empty Text at f, a and
c in L and R to the twenty in discovery §8.
With empty seeds reach nothing. Count 101 reached Refs
including seeds across the runs, 210 uses, 96 returned
copies and 72 distinct citations summed per run.
Concatenate each column directly in run order.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 7 | 5,470 | `badc3f4bd587c3ebb1c347ab333923ece4460a49305cf02b4e62a13fa14d2ab4` |
| Candidates | 8 | 15,554 | `3fbdd1fac705f7aba248b7f6879809701e1b1076adca4bd1d7340ae9b3faa557` |
| Invocation | 60 | 10,540 | `cfc087acb7e169804e87fdc8a5a20ea3cd3b0e0d2c47b8a4a628556a59a54760` |
| Evaluation | 60 | 113,730 | `7812f26f670eea11d1ce6673326d64053dd4f24063886ce2eb871cd4f060956d` |
| Basis | 60 | 76,050 | `aa65b26fffaa44c7efc954d5fc5d904c0d8614174f431a09e8154b89918b89aa` |
| Replay | 60 | 5,880 | `3cb4acf1b215171aa0f524189e5e21069116e1044de0de65b6712775e71f00a3` |
| Positions | 24 | 815 | `7a8859370e9f07f8337ca26e6539eec36e3067e4ebfdf19d2db7d304788f48a0` |

In R,L the example visits f,b,a,c,d. The same two
positions at c lead back to the same bodies. In L alone
with both roles, visit f,a,c. The evidence for c mentions
b but the reader never reaches b. There is no demand
about d. Dropping quotes in L alone loses a's position
2 while citing stays a,c.

### Change the support

- In a separate example remove a from R alone, keeping
  b and d there. Use the original f, both roles and L,R.
  Replace the affected receipts, observations, evidence
  and independently held pins. The same query gives the
  same Answer and Candidates. Each of the three positions
  at a now has just its L copy. There are seven copies
  and fourteen misses. At f, R still returns b for quotes.
  Only its uses reply becomes empty. Use these bytes.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 202 | `5f9039152dd70b4e822aa5f7ef962adba257fc9c40ffa7b2a65e7cbd083c1958` |
| Candidates | 839 | `39207962cafecdc2af870e58f433a98b0591c17b418db9a83577074ab17c0d6f` |
| Invocation | 188 | `8cf6a60af0746cb068035b90b528fa7747c21359c2fa889a351d9c3bb96f6774` |
| Evaluation | 10,447 | `73c68aea6c560ad73eaafb590400198d6e4b7be819ebe1ab1629d500b6522788` |
| Basis | 5,815 | `a0fa4f178220962d294630c97ec2afbc4335237c2b5bdefa7f0cade87b4ca27f` |
| Replay | 98 | `ef944c11d466b174195339858aa957b7fdbac4138f46f29b9e32883062ee1e21` |
| Positions | 56 | `8851de64fc23bb1f70bc13584b4d003de9b0ecca54857c26575978504367453d` |

- Under the original Evaluation, substitute that second
  Basis alone. Calculate the same results with the reduced
  support. Verification against the original evidence fails
  even after recomputing Replay.
- In the original Basis omit just L's quotes miss at d
  (entry 7). The argument and binding checks still pass.
  Calculation lacks demand 16 and verification fails.
  Separately withhold that delivery. A fresh execution is
  incomplete at instructions[0]. No answer is available.
- Remove one of a's repeated uses from the original
  Candidates alone. Calculation and verification fail.
- Select citations alone with no designation. This runs
  discovery but leaves distinct idle. Designating citing
  beside that selection is invalid-binding at the root.
  Both operands of found stay demanded with either empty.

### A conditional cycle

In the original Basis alone change L's uses miss at d
(entry 2) to one row with that exact key, citing Ref f,
position −1/2, role uses, target Ref(d) and context None.
This is a claim about inputs to a calculation. An authored
pointer cannot have this position. Keep the original
arguments and table identities. Add f first in citing and
the new Pointer first in citations. The changed Basis
calculates. The reader already reached f, so the row adds
a contributor without adding a request or causing a cycle
refusal. Verification against the original evidence fails.
Without the changed results calculation fails too.

### Static changes to Echoes

Make one change at a time. Except where specified the
first fault is invalid-program at instructions[0].

- Omit the mode, add a sixth item, use a non-Text mode
  or use "Whole", "parts" or "whole " instead of "whole".
- Use ["u"] as the slot, an unknown slot or a parameter
  name as the slot.
- Replace either relation operand by its bare name, the
  other operand, ["found","rows"], ["distinct","rows"]
  or an undeclared parameter. In a separate edit change
  its declaration to a value of the original type.
- Change the seed field to target, its type to Target or
  Option(Ref), or add one more field. Change the role
  field to roles, its type to Option(Text), or supply
  a one-field tuple instead of the named row.
- Replace ["found","rows"] in distinct by ["found","reached"].
  The site is instructions[1]. Instead declare the type
  of citations as I. The site is outputs[1].

With the original operands "whole-and-parts" is also a
valid mode. It gives a different question.

## 49. Can two searches share replies without sharing a frontier?

[Scopes](scopes.cbor) has 852 octets and pin
`a46dd5f8233fff1da28b0f271e92ff9501262186961d36fe82e9247f4fbb7a8b`.
Use Echoes, f and both roles with L,R as in §48.
Write I,R,P as there. Let Q be Set({role Text,target Target})
and V be the exact strict response type for incoming
with that schema, Set({key {role Text,target Target},value Pointer}).

Keep Echoes' parameters and append keys, a relation of
type Q with one row (quotes,Ref(d)). Keep its slot u.
Import Echoes once as echoes with its complete interface.
Write these three instructions, using the same call twice.

    [["end",["read","u","incoming",["keys"]]],
     ["both",C],
     ["left",C]]

    C = ["call","echoes",
          [["seeds","relation",["seeds"]],["roles","relation",["roles"]]],
          [["u","u"]],["citing","citations"]]

    [["leaf",V,["end","rows"]],
     ["wide",I,["both","citing"]],["narrow",I,["left","citing"]],
     ["allHits",P,["both","citations"]],["localHits",P,["left","citations"]]]

Select leaf, wide and narrow. Designate allHits and
localHits. Include the single restriction [[2],0,[[0]]]
inside the restrictions sequence. Thus both receives L,R
and left receives L. Pass the original seed and role
arguments to each. The two sites in the same parent
give distinct call digests.

The first read completes two misses. The wide search reuses
both at d, despite discovering d only after c. The narrow
search reuses all six answers it needs. It still visits
just f,a,c. For a's three pointers it can use only L.
The leaf is empty. The other four fields equal the citing
and citations relations of the two §48 runs with those
bindings. Trace each of the two call ports separately.

There are 28 uses of the original 20 entries. Number uses
by step, then demand. Uses 0 and 1, then 18 and 19, lead
to entries 7 and 17 in that order each time. Uses 22–27
lead to entries 5,0,8,3,9,4. Keep the same 40
authentications as in §48.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 381 | `2ed42216d8793feb459739833c6a3845d748817a72a70a44cc7346302dc9b4dd` |
| Candidates | 1,402 | `b8c0a3941ebd49f8c4a30d7bd8165f14916af8bab0ba4ac42c65d8bc6019b975` |
| Invocation | 265 | `6d4abd5c92ba0c2f28a291e88b88692d8f5d2806dc6b7c8d62c41ae1373fad5d` |
| Evaluation | 10,447 | `c13f9e26f352945d464499f51ac8d8b8d6073e1c76e6b92b612366ac4cb23071` |
| Basis | 6,829 | `b712113f1721b278beb16f9d56ba4f21c51704dbb2567082b0434defc714826c` |
| Replay | 98 | `3364ae16913c7dec6bf3586711262556d025afbdab15fa35006a46fc3ae88ca8` |
| Call 1 | 140 | `9cd0ecf4496ac61bd8de25410684c129547d8f5ef7498593a674b8a175b77ff4` |
| Call 2 | 140 | `26382808be427a75a720bbe9b8ae0e6cf02ed0fd2b99e1f26161c5acee00bdf9` |

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 265 | `08b9de85a778f93077b7b5079b374ade294d3de67e34467549a8b86d1001da3d` | `4176c048973fcf1dc3af39fc95fc3dec6a0235512fabbc380f2b7302bc31e512` |
| candidates | 269 | `958d0351723f9752672089792408828d9c9160550cbfd7b51607cd7ecb8f274c` | `c1473e61ee2c969164058d2fb4859415dced2a304ab182835b9a829743c3f77b` |
| basis | 264 | `b7e09bf010cabd5e967d47ca0cc4374a477cc85aa8c2195738f12deb041014f8` | `20a8a3652827cf97a770a71947be38c80bbfbc5597ecf84a40bca0b9c54bbca6` |
| replay | 265 | `6d4abd5c92ba0c2f28a291e88b88692d8f5d2806dc6b7c8d62c41ae1373fad5d` | `3364ae16913c7dec6bf3586711262556d025afbdab15fa35006a46fc3ae88ca8` |

Withhold L's quotes delivery at d. The first read refuses
incomplete at instructions[0]. Deselect leaf without
changing either call selection or designation. Now the
same missing response refuses at instructions[1] followed
by instructions[0]. With all deliveries this latter
selection still needs all 20 entries, with 26 uses.
Select just narrow and designate localHits. Only the
second call runs. It needs six entries and can verify
without that delivery. Keep both root revisions.

## 50. Who exposed the position behind a citation?

Use [discovery §9](discovery.md#9-which-store-exposed-the-position-and-which-found-its-citation)
through a program. Keep the five exact bodies, holdings,
history, trust and evidence there. Use the invocation choices
of [§48](#48-who-cited-this-finding-and-where-did-the-search-end),
with components L,R in slot u. Supply program bodies
directly. Authorize the recursive disclosure
of positions and incoming keys to both components.

[Inside](inside.cbor) has 319 octets and pin
`1b0a8ed1d6f88c87f55d0ca943ad3a885e8af0ebf07f2231db9a529467e95e8a`.
In Echoes change only the mode to "whole-and-parts".
Keep the same parameters, slot, instructions and outputs
otherwise. Select citing and designate citations. Seed f
alone with role uses. Number demands as in discovery §9.
All positions and table numbers start at zero.

Follow g from citing row 0 through citations row 0 to
incoming demand 13 in R. It names Occurrence(a,1). Go
back to the question's origin. At a, pointers demand 6
in L gave position 1 in local row 0. Its role was
inference. Row 1 exposes position 0. Demand 7 in R
returned no pointers. Each component has a complete
answer to the pointers question. Only one of them told
the reader to ask about that position. R supplied the
citation, which in turn led to h. The whole discovery
of Echoes with these inputs finds just a.

### Positions

Use this test column, one unsigned octet per number.
Take the three parts of §48, inserting one part after
the first. All demand numbers now count both indexes.

1. Reached count and the typed reached position of each
   visited Ref, in visit order. With zero roles keep the
   count and omit visits.
2. For each visit in order, give the count of distinct
   positions exposed. For each in increasing numeric
   order give its authored position, contributor count
   and every (pointers demand, local row) in slot order.
3. Demand count and distinct citation count. Then the
   chapter 14 entry ordinal of each demand in order.
4. For each distinct citation in Pointer order give
   its citing output position, contributor count and
   every (incoming demand, local row) in demand order.

For the example the four parts are

    04 02 01 00 03
    01 00 01 00 00 02 00 01 06 01 01 01 06 00 01 00 01 0f 00 01 00 01 14 00
    1a 03 0b 18 02 0f 07 14 0a 17 01 0e 05 12 06 13 09 16 00 0d 04 11 0c 19 03 10 08 15
    00 01 0d 00 02 01 10 00 01 01 02 00

### Items for f with uses in L,R

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 167 | `b1e1d581721db49d15726feb8470c56a67e36d09ae88a7e31d211531a7d0713e` |
| Candidates | 481 | `3ec39bdac8ebfe5dc83cadf0f43d4f7e9a64b4d20d1be3f151eec01934c00843` |
| Invocation | 180 | `8f12a54df3d37f6274b48b28f141f56466852ef3d5be9c960c8e9b92472ae243` |
| Evaluation | 13,404 | `dd7f04a1a8bc264198a4c7eea81b59db65bd4d277b36852bf8557865829b8591` |
| Basis | 6,451 | `4278eb3e847752816c4c10ff86a2e28c387a80b30a23dfdfcda5a7a580f522bb` |
| Replay | 98 | `3899c76bfe256e8d22b4736512e8ea79779c6da6825869f00a8f057f2f476a5f` |
| Positions | 69 | `609287059cda859576ef4f3afda5fd2bd4f5b73aabc3c47c2eb3a3e9528a4319` |

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 180 | `86f5833630e9ad5d4b92f7ab918a8a84ab63b1a6f1eef14a64ddfabc74ad5bb8` | `c5dddde78ca4b2fc97fca8ed75e1dd2b17f6206f3fb77b67de92ff15e62db432` |
| candidates | 184 | `c2e25faa2525fe7dfd02880315ea26714ea0b1507d576208bb257e6e714177e4` | `aab41d4d35efdf9289b081e35d2e8a05086a5fab6c8979b3fb019db144e08db2` |
| basis | 179 | `2ecba1e3c38af265b39106d62be486c2432b32b273cdaab64dccfa32a7e1199d` | `a14ac43759f2e7d8edc912f32fa5e7ce63d997326ec6557f2dd1729b5fdc7c4d` |
| replay | 180 | `8f12a54df3d37f6274b48b28f141f56466852ef3d5be9c960c8e9b92472ae243` | `3899c76bfe256e8d22b4736512e8ea79779c6da6825869f00a8f057f2f476a5f` |

### Vary the scope and the question

Use the original revision. Take these loops from
outermost to innermost, each in the written order.

- u bound to L,R then R,L then L alone then R alone.
- Seeds {}, {f}, {a}, {a,f}. Use typed Ref order.
- Roles {}, {""}, {inference}, {uses}, {inference,uses}.

With {""} ask pointers and incoming, including incoming
for each exposed position. With {} ask neither. In R
alone a seed a gives no positions. R has g and j but
neither cites Ref(a). Reaching an assertion never makes
its outgoing pointers into incoming results.

Concatenate each column directly over all 80 runs.
Count 110 reached Refs including seeds, 613 demands,
108 contributing pointers rows, 36 distinct citations
summed per run and 36 incoming contributors. There are
54 distinct component questions across these runs.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 4 | 6,220 | `e6e6308faa032b97437033037b2b8d9bb5e97499c758e3d181376312af09154b` |
| Candidates | 4 | 14,816 | `270ad4677fd0f6a5df8dba49e5311db4b40f24096247a813eff8a2b4745415a0` |
| Invocation | 80 | 13,976 | `9e17be1447360ccb81f2f5ef3dacd6cb95e685a89d3b7bd41e894621fc901845` |
| Evaluation | 80 | 321,902 | `bcf1b751f64af5d73f3a9e706b5a75aa77f591bacb7954c032582f65ea3bc870` |
| Basis | 80 | 157,909 | `43232cf5e15d7ee3ede62949b36892fdabde70050126188ef6f74bbb5796519b` |
| Replay | 80 | 7,840 | `7c57b1b1da72f7e752460c391de09fdde2905edd2f5a73e17027f70ffc6e938f` |
| Positions | 33 | 1,617 | `8fe28a585ed0aa0af3dae777ae0c6e55996df674ce445ff303f1aad61b157fcd` |

Run Copy and Absent seed body separately as in discovery
§9. Keep the same invocation as in the example, including
the trust choice. Change revisions in the evidence and
Evaluation. Both output items stay equal. In Copy, both
stores expose both positions at a. The number of targets
stays fixed. With the seed body absent, the reader no
longer asks about Occurrence(f,0) and still asks about
Ref(f). Compare each holding under its own independent
premises before substituting the changed Basis under
the original Evaluation. Recompute Replay and its address.
Each substitution calculates and fails verification
against the original evidence.

| Holding | Item | Octets | SHA-256 |
|---|---|---:|---|
| Copy | Evaluation | 13,404 | `f594392889263e5b2b45aacf057a6db9480fc9cfbe877673cd4f6f9caddfb464` |
| Copy | Basis | 6,788 | `60c5e830803162d1003180ae5a218a3a3b8f15a61e6260bf99fda34a2e489046` |
| Copy | Replay | 98 | `3c3acfda822fc661ac3527220d37dd511ae161e701b6d6ead822e5b35f204e68` |
| Copy | Positions | 75 | `48ffaf2ad971e4794bea4e26dbbc055c4da7307f313cf00ee71d03026e9d1edc` |
| Absent seed body | Evaluation | 12,368 | `84a30afe481bc6adc03eee400c1db567fa58d23d136fab011e03add141ff2e01` |
| Absent seed body | Basis | 5,961 | `fa9f3deaae8d53744c4f55de888446efe7c9cb79eab25777f60741ad38169c34` |
| Absent seed body | Replay | 98 | `e84aa5adfa50afa51f130a42b7179358f66e9f8033cd068ffb4e8cd744955d7a` |
| Absent seed body | Positions | 63 | `670eab030947d9fa7bd4e92d7f51d4f852b5960f8e67e27c6fd556ec97b811d7` |

### Change one premise

Start each change from the original example. Rebuild
the table in canonical order and update dependent
digests. Verify against the original evidence.

- Remove entry 23, R's pointers(a) miss. Calculation
  stops at demand 7. No incoming question at a runs.
  Remove entry 19 instead. The first absent use is 13.
  Withhold either response at the recipient and verification
  fails. Deny that delivery on a fresh run and get
  incomplete at instructions[0].
- In L's pointers(a) keep just position 0. With the
  old results and requests calculation fails. Also
  remove the incoming requests at Occurrence(a,1) and
  every request at g and h, retaining just a and its
  citation at position 0 in the two outputs. This
  twelve-entry Basis calculates. Verification fails.
  On a fresh run with a matching commitment to the
  partial pointers response, the implied-row check
  refuses incomplete.
- Move the exposed inference from 1 to 9007199254740993
  in the claimed pointers row. Change both incoming keys
  for that position and every attached copy of those
  keys. Update the target of g's matching pointer in
  all responses and in citations. Keep its own authored
  position 0 and all Refs. This calculates with the same
  citing Refs. Verification fails. Rounding the new
  position down by one only in the exposing row defeats
  calculation.

## 51. Does a known address belong in both searches?

Use the original holdings and evidence choices of §50.
[Across](across.cbor) has 857 octets and pin
`5d3c8a66f413c6677451fba4f3abc2f57864a42d1a6c563c9ee171fa972a1c83`.
Keep the parameters and slot of Scopes (§49). Replace
its sole import by Inside named inside with the same
complete interface. Write these instructions and outputs,
with I, P, Q and V as in §§48–49.

    [["end",["read","u","incoming",["keys"]]],
     ["both",C],
     ["right",C]]

    C = ["call","inside",
          [["seeds","relation",["seeds"]],["roles","relation",["roles"]]],
          [["u","u"]],["citing","citations"]]

    [["direct",V,["end","rows"]],
     ["wide",I,["both","citing"]],["narrow",I,["right","citing"]],
     ["allHits",P,["both","citations"]],["localHits",P,["right","citations"]]]

Bind u to L,R. Supply seeds {a}, roles {uses} and keys
of type Q with (uses,Occurrence(a,1)) and
(uses,Occurrence(a,9)). Select direct, wide and narrow.
Designate allHits and localHits. Restrict only the right
call, with restrictions [[[2],0,[[1]]]]. It keeps R.

The ordinary read has four uses. Its two hits come
from R. They name g and j. The wide call visits a,g,h
and gives citing rows g,h and their two pointers.
The narrow call visits just a and returns empty relations.
R's miss at pointers(a) leaves no exposed positions
there. Its complete incoming miss at Ref(a) ends that
search. Even the read's matching reply for (a,1) adds
no use to this call. No search asks at (a,9).

Number uses by step then local demand. Here are all
26 chapter 14 entry numbers in use order, by step.

    5 16 6 17
    9 20 1 12 4 15 5 16 8 19 0 11 3 14 10 21 2 13 7 18
    20 12

Entry 16 serves use 1 and use 11. The first question
comes from keys. The second comes from position 1
exposed in L at use 4. Keep 22 distinct entries and
44 authentications. No fresh answer callback occurs in
the last call.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 493 | `621c1ca28d22b62b4d9b768931ae37bdf159145029639bde04ec017f0bbf6b5b` |
| Candidates | 785 | `3e785fc5340f124cd7a88acaf21ad2584c54c1211a3801d656e2aecae5ddacb3` |
| Invocation | 299 | `7b5f3d5e13cef1c574277a34cb453a1490888f1442b36e89b870b0173810e134` |
| Evaluation | 11,369 | `159f00e07177e67b10c3814afeca10e7d904f925ac68c54b9d68c83659cc3763` |
| Basis | 6,042 | `8b79939866e3467513141a2fe7dbce09c50ceefd312e252c2e04eb1ccc8b6add` |
| Replay | 98 | `b4888a9af5ba5a697f445f4d2aa086ff299dc709f4f5dc0efa9209a3fcc96e8f` |
| Call 1 | 132 | `718e46a574bf3a828350bed841049e6cad41b8be3b41e4af9b15aca3995ff915` |
| Call 2 | 132 | `033c5c3d61a79ff2a00be350feac7a5215c8d9f29c99987d4f1c081095d099cb` |

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 299 | `ae3ce60183b2e1d82e67cff9f9dad947c951ef640fbbeca3bc1d7ce22bcd1ece` | `31d88acfb40a9e2a5e2c4eb904efc09d970b701f2311fe0f10117e76e22446cc` |
| candidates | 303 | `e420cc69dcb9f99a6ba4d9d5ec43e352e00e1060d082ef23a07a1283b05a7e9a` | `6b273a2fbd382e619dc5ba37238449462fa9ce41f171cd5a6b94805208a7627d` |
| basis | 298 | `86ccea006c5664d5857ae843b3640cb0259715e368914a6f03246a0a9f2a2df0` | `0d94649f42907b462880da3af6b5b302c6cfa7a6d8a275dc2ae24d27c1f46e78` |
| replay | 299 | `7b5f3d5e13cef1c574277a34cb453a1490888f1442b36e89b870b0173810e134` | `b4888a9af5ba5a697f445f4d2aa086ff299dc709f4f5dc0efa9209a3fcc96e8f` |

- Select just narrow and designate localHits. Only
  two entries remain. Keep both root revisions. A
  designation of allHits here gives invalid-binding.
- Withhold L's pointers(a) delivery. The full selection
  gives incomplete at instructions[1], instructions[0].
  The direct read alone succeeds. So does narrow alone.
- In Copy, R also holds a. The narrow call now visits
  a and g, returns g and asks no new component question.
  It makes seven uses. Wide still gives g and h. The
  ordinary read still gives g and j. All three steps
  together make 31 uses of 22 entries.
  Follow Occurrence(a,1) in each call. Narrow lists
  only R's pointers(a) row at local demand 0, row 0.
  Wide lists L and R at local demands 0 and 1, row 0
  in each response.

## 52. Who said the rows were available?

Can a reader use a signed report of availability without
taking delivery? What changes when that report leads to
a strict read?

Use the exact bodies and holdings in [discovery §9](discovery.md#9-which-store-exposed-the-position-and-which-found-its-citation).
L holds f,a,h. R holds g,j. Keep the choices in
[§50](#50-who-exposed-the-position-behind-a-citation) for
sources, authority, trust, history and delivery except
as follows. Use revision 04 hex at both stores. At R the
issuer reports unavailable for pointers(f). Every other
pointers question here gets a complete report with the
chapter 05 digest. At either disposition use qualification
1, a single receipt by K and observation by J as before.
Authorize all uses. Start with L,R, no restriction, Replay
and both a and f in wanted, in that Ref order.

[Ready](ready.cbor) has 478 octets and pin
`f7637cf777291e091094ca46cc72c2e5df08294ac762fbce6433f79eed49c0e2`.
Let I be Set({ref Ref}), P the keyed pointers response
and D the probe result from [04 §4](../../spec/alg2/04-coverage.md#probe)
at that same key type. Write the last five sections as

    [["wanted","relation",I]]
    [["u","indexed"]]
    []
    [["check",["probe","u","pointers",["wanted"]]],
     ["bad",["where",["check","rows"],
       ["eq",["field",["row"],"disposition"],["literal",[2,"unavailable"]]]]],
     ["ok",["match",["wanted"],["bad","rows"],["row"],["field",["row"],"key"],"absent"]],
     ["fetch",["read","u","pointers",["ok","rows"]]]]
    [["found",P,["fetch","rows"]],["reports",D,["check","rows"]],
     ["eligible",I,["ok","rows"]]]

Select found and designate reports and eligible. Use
zero-based positions. For each operation take keys in
value order and components in slot order within the key.
Number table entries in chapter 14 order.

| Report row | Component | Key | Disposition | Probe demand | Table | Strict demand | Retained response |
|---:|---|---|---|---:|---:|---:|---|
| 0 | L | a | complete | 0 | 0 | 0 | two rows |
| 1 | L | f | complete | 2 | 1 | — | digest |
| 2 | R | a | complete | 1 | 2 | 1 | typed empty set |
| 3 | R | f | unavailable | 3 | 3 | — | null |

Every qualification reads none-observed. Only report 3
passes bad. Thus wanted row 0 has a completed miss in
the match and reaches fetch. Row 1 matches bad row 0
and stops there. The strict union has a's inference
then uses, from L's local rows 0 then 1 at authored
positions 1 then 0. Keep R's completed miss. There is no
strict question about f. In particular L's commitment
does not tell a reader how many pointers f has.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 336 | `7fe6678810dfcf8d7304219e53867fd238be8b8fbba57019fe1c6ccbcc78287e` |
| Candidates | 720 | `3cc816644b49003cf22417a9f7801d0eb512f42d524a3be1486de8d83f74460c` |
| Invocation | 196 | `a504f9c7f8174ba3dd1132ad79b9f0e56a56d045d59a51aff8f1d284c541332c` |
| Evaluation | 2,086 | `8380930a8a53f08c1bccf06a60b7d8b32ee2305af96e368122b6288cbe55ac5b` |
| Basis | 1,629 | `26a658641eea699fd06c0af5b57ef799afaee206949fb2876ab1dba34fdc3988` |
| Replay | 98 | `e54498b31156fa251107e948c21cd5e7f0fb6eb3c166d8ca5a441aae84ac9ae3` |

Vary just the level. Each Replay names the Evaluation
at that level and the same Basis.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 196 | `e97e043f0771c817c6d33788ee3d9c87c3a116732bf56b4e795374194221becd` | `b4e22d8262fa869cbf972add4821a62660fe5c1d7300e77a4ade794aad580d13` |
| candidates | 200 | `76ec1ae6c3dea730cf03644131f4b6aff9ee9844210c5631d5737e96e42bc18d` | `be125d1f6ca13edbd265157ff79a92362c4d24bd9200af777a25a6bee64291dd` |
| basis | 195 | `864c54e29e23e019302693198b22f1c8b53a84141037de5733d7d144d79f761d` | `f9d7221633905b8a0d9fffda78af22e15004542c828158c00813d446eb76e730` |
| replay | 196 | `a504f9c7f8174ba3dd1132ad79b9f0e56a56d045d59a51aff8f1d284c541332c` | `e54498b31156fa251107e948c21cd5e7f0fb6eb3c166d8ca5a441aae84ac9ae3` |

### Changing the selection

Select reports alone with no candidates. Only check
runs. Retain four entries, three digests and one null,
the same observations and eight authentications.
No response delivery is needed, even at L for a.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 360 | `fef8d9590f9985fbd47dac27d4de04deed2486284d59545d4c1302b2866d986a` |
| Candidates | 369 | `8df7ad1893ab67e5ecc79fca4076f576137fa82a2d5bff45332b90a88fdc2f32` |
| Invocation | 194 | `8e8e872f237892820a7f8e1bc965e5629378daeb89d98f03c7455e6d2ea54635` |
| Evaluation | 2,086 | `f7c48fa7cd359157bcc41a3ca5aef4acd62be0b3a4d972df794dfb4faf60d87c` |
| Basis | 982 | `a9c17257fcfad074e18aa9ccc06faeed54f59ec02761df515d6d8bc982c51c77` |
| Replay | 98 | `7fe75856786b0e5abcd50ad67b36273b1089ff3fb348d7651a668babc9fe8567` |

Selecting eligible alone with reports designated also
needs no deliveries. Designating found alongside reports
alone gives invalid-binding at the root. Changing the
selection to found and keeping the same inputs requires
both responses at a, even for someone who already
verified reports. The earlier commitments can be checked
against the deliveries.

### A grid of holdings and questions

Take revisions 04,05,06,07 outermost, then slots L,R
together, R,L together, L alone, R alone, then masks
0 through 3 innermost (bit 0 includes a and bit 1 f).
Use the original selection. Keep the holdings fixed.
For each revision start again with all reports complete
and apply just the exceptions in this table.

| Revision hex | Unavailable |
|---|---|
| 04 | R at f |
| 05 | none |
| 06 | L at a |
| 07 | both at a |

Change both revision octets wherever both stores occur.
For example at 06 with L,R, L's report of completeness
for f precedes its report of unavailability for a.
At 07 with L,R, two bad rows exclude a. With R alone at
05 both keys qualify but neither gives any strict rows.
Keep every root revision even with no keys.

Concatenate each column in loop order. Positions is
a separate stream for checking links, one unsigned octet
per number. For each run write the number of reports,
then the probe demand of each in result order. Write the
strict demand count, then the table number of every use
in execution order, probes first. Finally write the found
count and for each found row in result order the strict
demand and component row. In these holdings each found
row has just one contributor. The original stream is

    04 00 02 01 03 02 00 02 01 03 00 02 02 00 00 00 01

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 4 | 12,320 | `9737de6a35e0b7cf312e3c538d6206c95f55cebcef37f87f1d469f5241c40159` |
| Candidates | 22 | 26,316 | `e214ab79a0e42c0ec012713a91242772d6bdced441ed200d4ccaf38de988a261` |
| Invocation | 16 | 9,888 | `7a2388b8af7ee9939882f957ffa3039ca77e6e7d42ca1cc879f19e188ac11d76` |
| Evaluation | 64 | 53,344 | `e7805f1a6371fc74ecab31165dd3f6d6647cd48f275b0ae32f7f1a76c10f2074` |
| Basis | 34 | 50,804 | `a0bf6618cdad63ceb7a734f2ed9f07cd0ee1af4f1c7aa21ed37ba348b2297bc1` |
| Replay | 64 | 6,272 | `8c366a4e3a6980dde16276bf4de02b08fd23a91f61b4512a9f7818de1469e3cb` |
| Positions | 24 | 536 | `0c2c6ac2b14d342691296c4dcf7e220cf1c3b7a942e2810606bbe1dfbda1a9d8` |

Across the grid there are 160 uses of 96 entries, 64 of
the entries strict, and 44 found rows.

### What failed?

Change one thing at a time in the original case. Rebuild
dependent addresses for each changed claim.

- Withhold R's observation at f. Even with L's report,
  check is incomplete at instructions[0]. Withhold just
  the delivery of R's typed empty set at a instead.
  Reports alone still verifies. With found selected,
  fetch is incomplete at instructions[3]. The original
  Replay fails verification in each case.
- In the Basis replace R's strict empty set by its
  correct digest. The probe can use the entry. Calculation
  fails at the strict use. Separately supply the full
  response at L for f instead of its digest. The rows
  are surplus to the demands. Both edits fail verification.
- In the Basis replace just L's digest at f by 32 zero
  octets. The report and both results are unchanged.
  Calculation succeeds conditionally. Verification fails
  against the signed commitment. Separately change only
  R's unavailable report in Candidates to complete.
  Calculation and verification both fail.

## 53. When does the same report lead to delivery?

[Split](split.cbor) has 914 octets and pin
`0a1a2bff452c48c6fa63fa939ad101ed734f9d7a36302e00c7b1e1dd871a378a`.
Keep Ready's parameter and slot. Import ready by the pin
and full interface of §52. Make two calls named both
and left, in that order. Each passes wanted as wanted,
maps u to u and selects found, reports, eligible in
declaration order. Export the following labels in order.

| Label | Call | Output |
|---|---|---|
| wide | both | found |
| local | left | found |
| wideReports | both | reports |
| localReports | left | reports |
| wideKeys | both | eligible |
| localKeys | left | eligible |

Use §52's original case, restricting u at path [1]
to parent component 0. Select wide and local, designate
the other four. Number the call items below by root
instruction. The ten uses reach table entries

    0 2 1 3  0 2    0 1  0 1

The first call gives the same result as in §52. The
second probe uses L's report at a after delivery. Its
report at f gives the same commitment as before. This
time no unavailable report excludes f. The second read
needs L's rows at f for the first time. Local row 2
is the finding at authored position 0. It comes from
strict demand 1 of left, component row 0, entry 1.
The earlier probe in both has no such contributor.
Entry 1 now retains the typed set. Only entry 3 remains
probe-only. Keep four observations, eight authentications
and three deliveries, including the empty one.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 721 | `7bb6fa18d5ddab369d820cd62a4bb1e1539234b55162a0f2d7b411bf2be59ba2` |
| Candidates | 1,400 | `52e8c8095016e472343e29d21c561bd26975baeb2a67991a42ecc8dbab2c364a` |
| Invocation | 206 | `0c83a3ccffbde04ba36671c6d713c09832d1dfc618ccaf956c29a92e3e7639bc` |
| Evaluation | 2,086 | `0116d6cc3074bede23877ef1d7f8561164f50430e5407d27009dfa8a24be95c9` |
| Basis | 2,450 | `efd731aaca3fdfccfd9da28fcc47a141ec534c377ed36f35862ea1ac595d7f70` |
| Replay | 98 | `17d0e9f13f99845705f433b41ff6c57fedab4957b1455e20c755b1252dd79b30` |
| Call 0 | 147 | `bb45ea7a1fb2a737a31a19a1ab2e9b0c91306f92f0abb5c470e8ed790f0ffd54` |
| Call 1 | 147 | `d0336323790ca6cf4117aab894e6428cce19bffcedf3128497dc463ffa662753` |

- Select wide alone with wideReports and wideKeys
  designated. Keep the restriction. The call left
  stays idle. Entry 1 is back to a digest. This smaller
  selection has its own Invocation and Replay. Verification
  of the full Replay still requires both calls.
- In the full selection withhold L's delivery at f.
  The first call succeeds. The second stops incomplete
  at instructions[1], instructions[3]. The full claim
  fails verification. The smaller selection still verifies.
- In the full Basis restore just entry 1 to its correct
  digest. Both probes can still use it. Calculation
  fails at the second fetch. Separately flip just its
  Evaluation strict flag to false. Verification fails.

## 54. Who asked for every header?

Use [§52](#52-who-said-the-rows-were-available) at 04,
including the holdings, signatures, qualification, lack
of cutoffs and unavailable pointers(f) at R. Both stores
report complete for all. Deliver the exact keyed Headers
and supporting bodies on strict use. Authorize batch
evaluation explicitly. Start with L,R, Replay and the
singleton empty record in ask.

[Census](census.cbor) has 405 octets and pin
`665138f7647d731e9b2fe80fea1e44ca59379012f13f5449b54df3b341eb4023`. Give it one relation
parameter ask of type Set({}), one batch slot u and no
imports. Write the following instructions in order.

| Name | Instruction |
|---|---|
| check | probe u all on ask |
| fetch | read u all on ask |
| refs | project fetch.rows to {ref: row.value.ref} |

Export catalog from refs.rows, reports from check.rows
and headers from fetch.rows, in order. Select catalog and
reports and designate headers. Use chapter 04's exact
types. The key of each report and each keyed Header
is the empty record. This uses the [two relations](typed-bytes.md#2-two-relations-of-the-empty-record-type)
example with an observable difference in demand.

Both reports are complete with qualification none-observed.
Catalog in Ref order is g,a,f,j,h. For a, the contributor
is L's first Header. For f it is L's second. The presence
of f in this catalog says nothing about the availability
of a different request at R.

Write these unsigned octets in order, with positions
counted from zero.

1. Report count, then the local probe demand for each
   report in result order.
2. The canonical Basis table position for every use in
   execution order, first probes, then strict reads.
   There are two uses per report.
3. Catalog count. For each catalog row in result order
   write its producer position in headers, the number of
   copies of that Header, then each copy's local strict
   demand and row within its response in demand order.

The example gives `02 00 01 00 01 00 01 05 00 01 01 00 01 01 00 00 02 01 00 01 03 01 01 01 04 01 00 02`.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 357 | `61c9ad980e76406b0cee7eae67beb671c3dea68691e2a1510bfd6a44acf1e5ba` |
| Candidates | 905 | `fb8a46c5d8fdcb15ec1e81c3d5c733253854b7edfbf19e6e0c79dd2310167bd7` |
| Invocation | 121 | `0f02e9487b1d2ebfae9dcb846310ae9de90162339591dbc2709b28cac13074c0` |
| Evaluation | 996 | `b0d4cae71b5e8cf35afc8290611769e2ea8a6c7640419dc656bf1077f7b3e397` |
| Basis | 1,687 | `72bcf28c8cbcab2fe2edd772be6011f47690bc06f95a263208a80ac7910398f1` |
| Replay | 98 | `8179b9b4669cae95bcfa771ab7ab43ffd2840eaad49b2039d819800c69049408` |
| Positions | 28 | `3a2c2921e69b94d02e6dd345f095ebb132bc707cc10df2d89cfc4061195b1024` |

Change only the level.

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 121 | `b091fd1f9e4a5c3246ce0beaa7677d60fe7d811adf6787298bc425d0ff5f31cb` | `20f997f59824b4111937b9250cfc0aeb5b0bfd1ea1175458e405c5dc2d1d6b10` |
| candidates | 125 | `65798247ca3157f52f171b723aefce7edcfd0da0a743a534e705ad8443970dda` | `6c303ed540732a4b47cd6e56d69dbd40e4ca9a95290ce084f4322cb1136ded47` |
| basis | 120 | `4dbaae15f0cff09fd7da37436d6172f4bdc87982cbdbac4e68f857c61de1f7f5` | `da750dbc9c7a330708104eebd8ade9f5636e702304c6208d70c003c0c9cbb5b8` |
| replay | 121 | `0f02e9487b1d2ebfae9dcb846310ae9de90162339591dbc2709b28cac13074c0` | `8179b9b4669cae95bcfa771ab7ab43ffd2840eaad49b2039d819800c69049408` |

### What changes when a store has no bodies?

Use revisions 04, 08, 09, 0a hex at both stores. At 08
add a to R's original holdings. At 09 keep L and empty
R. At 0a empty both. After 04 all questions here are
complete, including empty responses. Within each revision
take slots L,R then R,L then L alone then R alone.
Within each slot take ask empty then singleton. Concatenate
each column in that order, at Replay, over 32 runs.

| Column | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 9 | 6,144 | `c607ea2d46eef1cda7da643d37a8d4ef1b6ccbfa6e53e5425a70dcd7f4cac289` |
| Candidates | 9 | 13,240 | `ff4cb289f3915e8d744647c9d6db580dfb6cb1e9d73525176ed7b719da022406` |
| Invocation | 8 | 3,648 | `1c6123890a1857f5a1d644c71b6d43aa5474005b16260cc44e7778f5661a86c0` |
| Evaluation | 32 | 13,592 | `fb68f74f093d3b8f02636c3e24c147765aa7e71b6bc892222d9f5a46607ee5a9` |
| Basis | 17 | 22,014 | `3372421e00a19dc086e5321dc6b60c556e014cfa5dd80633e052c4001f9dabbb` |
| Replay | 32 | 3,136 | `84bc2b1cc7a3e8b91388b1b4dde4870a4b381551896e53bc637773d88bbcb31f` |
| Positions | 12 | 300 | `9abfd3f75b11461b4302075b1e82cc37b5ed11522817b0aafa03b072181ee8b4` |

There are 48 uses, 24 table entries, 40 catalog rows and
42 Header copies. At 08 with R,L the two copies of a
are (0,1) and (1,0). Their single catalog row survives
removing either copy. At 0a with L,R the empty input gives
Positions `00 00`. The singleton gives two reports, four
uses, two typed empty responses and no catalog rows.
Withholding either empty response defeats verification.
A fresh strict run missing that delivery is incomplete
at instructions[1].

At 04 with L,R and singleton ask select only reports
and designate nothing. The Invocation digest is
`139217920047510394f96b9bf54f36e34702376f44bcab37e2c6c35dee7e4906`,
Basis `978e0864734497b573bdb34b329539343f2f576e7c62665eda58fb376a09f7ae` and
Replay `e6905074f66dbf4df4527a40455919b779cc2f41b3e4e4cc427d969db2f0d41b`.
Keep commitments alone in the table. Verification needs
no response deliveries. Designating headers here gives
invalid-binding at the root. Separately at 0b keep 04's
holdings but report unavailable at R for all. Probing
alone gives one complete and one unavailable report.
Both outputs selected as originally give incomplete at
instructions[1]. Withhold R's observation instead and
even the probe alone gives incomplete at instructions[0].

### Who supplied permission?

With batch false, even with ask empty or only reports
selected, expect invalid-binding at slots[0] before any
question. Change u to indexed instead and the program is
invalid at instructions[0] even with batch true. Swap
check and fetch in that edit to test read first. Keep
their names and output operands. With both valid, swapping
them makes the strict use first and keeps both reports.

For contrast, take Ready alone at §52's original inputs
and change batch from false to true. The Invocation
changes to digest
`f0193a84f5328ed24f3875169f24d342e8029d6968a761709bc4bc5ae0215e22`.
Evaluation and Replay change too. The Basis, Answer,
Candidates and questions stay equal. This flag cannot
give an indexed slot another index. An Invocation records
a choice. It cannot establish the caller's authority.

Keep each original Replay claim and change only the
recipient's batch flag. Allow all other decisions. Digest
and context checks pass. For Census and §55's Survey,
false stops at binding at slots[0], before comparing
Invocation bytes. For Ready, true passes binding. The
196-octet Invocations first differ at octet 167 counting
from one. Verification fails in all three cases.

## 55. Which child can ask for everything?

[Survey](survey.cbor) has 1,186 octets and pin
`2a0e8d400c3844c99354f4afddbe4c3ae76a1e154cd15c19c04ddc4c92a23322`. Keep Census's parameter and
batch slot. Import census then ready with their exact pins
and full interfaces in §§54 and 52. Both calls map u to u.
Use the following instruction names in order.

1. scan calls census with ask as ask and selects catalog,
   reports and headers.
2. detail calls ready with scan.catalog as wanted and
   selects found, reports and eligible.

Export in order found from detail.found, catalog from
scan.catalog, availability from scan.reports, headers
from scan.headers, reports from detail.reports and
eligible from detail.eligible. Select found and designate
the other five. Even without designations each call
demands every output selected at that call.

Use §54's original inputs. Detail receives the five
Refs but its slot is indexed. It asks only pointers.
R's unavailable report excludes f. Eligible is g,a,j,h.
The five result rows have keys g,a,a,j,h. For a, the
inference at authored position 1 precedes uses at 0.
The latter cites f, whose finding the output lacks.
In order, the (strict demand within detail, component
row) pairs are (1,0), (2,0), (2,1), (5,0), (6,0).

The 22 uses name these twelve table entries in order.

    0 6 0 6   1 7 2 8 3 9 4 10 5 11   1 7 2 8 4 10 5 11

Only entries 3 and 9 stay probe-only. L's complete
pointers(f) commitment requires no pointers delivery
despite the f body already present for all. Removing
that body defeats verification of all. Withhold the
delivery for all at L and a fresh run gives incomplete
at instructions[0]/instructions[1] before detail enters.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 686 | `a51ebfebf1face5154cd3bcdf80d023cc936b9ca84d29423494b8bffa85dae4d` |
| Candidates | 2,400 | `43a0791d48f22b1ad4a275bb978b1b50d0d4fe6e7cc2111bc7c6ce7c4753d2af` |
| Invocation | 124 | `f297c181b88901626f4f3876b5c51e8b96955cd20f5ed63d2e083e6dee623607` |
| Evaluation | 5,997 | `9ff450768c841cbd1e1bb33ff8ac6c4fc60d939d1987827f60b52a8a1f4ee34d` |
| Basis | 5,337 | `d2be05faec74853c805bb2ff7906c4e909fd178b3b78f564fae9c887fb4627b9` |
| Replay | 98 | `b7d791929a24d05a146e217a33409b363c36d79a6e229526790517612f99e626` |
| Call at 0 | 72 | `c2a81f0524f7ed632fdd3855ff9ee3534e252c4bb769f3fd57dfd37b43e964ac` |
| Call at 1 | 252 | `1e19588300200d92bdf5c26a5e29e0a705566aa8bdaac8e0050634b8b2a75119` |

| Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---:|---|---|
| answer | 124 | `67b1da46914a66bf1e3af7ac03aa4e9dee3e71b18f36b09802df3dfa5f29ba06` | `10b673da42e5e68953d0bafd539a7d2fa76c5a32e79da473eef518963a30b88c` |
| candidates | 128 | `869cddd4a0ae113ee7c4c310d3462703aee3d00b6932051d17203b27f5c838ec` | `f78f0f1400cb1aba5da2253beddc11b51c4b5caa014db0bec574d88801cb3816` |
| basis | 123 | `d2e3f01e39fb8649014beaba797b1d9d06c302a3afa110de0309a55506fdb1d1` | `2ac046203c02bc48939cb7a9586c6491b53d106f35a1cba0191b12d0ee05fa88` |
| replay | 124 | `f297c181b88901626f4f3876b5c51e8b96955cd20f5ed63d2e083e6dee623607` | `b7d791929a24d05a146e217a33409b363c36d79a6e229526790517612f99e626` |

### May detail disclose catalog keys to R?

Keep the original inputs and allow batch evaluation.
Deny sending detail's keys to R at either its probe or
its read. Decide from the declared flow before computing
the keys. With both denials, expect invalid-binding at
instructions[1]/instructions[0] and no questions. Deny
only the read and expect it at instructions[1]/instructions[3].
With detail restricted to L as below, neither site sends
keys to R. Both decisions now pass. Restricting scan
alone still leaves R in detail's slot.

### Narrow one child at a time

Restrict detail alone to L by retaining parent position
0 at path [1], slot 0. The five rows in wanted
still include g and j. L reports complete for both and
delivers two typed empty responses. Now the keys of
found are a,a,f,h, from (1,0), (1,1), (2,0), (4,0).
Follow a's citation to f and its finding. All seven table
entries are strict. The use sequence is
`0 6 0 6 1 2 3 4 5 1 2 3 4 5`. No request for pointers
goes to R. The root and both call identities change.

| Item | Octets | SHA-256 |
|---|---:|---|
| Answer | 544 | `de8e42eb0e50b1a0e426110d840abead85860cb88b125f704a9826485fefe9e9` |
| Candidates | 1,985 | `008e9f5acd9b8b9d03d85ea2bd47e234d69d105187fc5dda6abc7c0d795dd61d` |
| Invocation | 131 | `b14c29ea7a1d887f545731c73438b380458a6ba445f67b7919157f813594dbc6` |
| Evaluation | 3,496 | `ea9679d5bec7e7092cc9c736c1d41245a5f2d10dd5ab472159535425c93a8c8e` |
| Basis | 4,049 | `551845a870bff9592c42d4a7894d018205f8a8336802dff2d111ff31952e1c6a` |
| Replay | 98 | `58334aeb407dae2c318e6eb13ab70a86dad55edd3342ec50626f27586439d086` |
| Call at 0 | 72 | `8ed3084f0fd90ebe81326719a7ef0bb90e9ff39a2f39b997c8f484b0ab16f3f1` |
| Call at 1 | 252 | `9ae82ef568d36831c68ce6e8e9422daca4c6f56b85e60feee88098c461b2ba22` |

Instead restrict scan alone in the same way at path [0].
Now wanted is a,f,h. Detail still asks both stores and
skips f. The keys of found are a,a,h. The use sequence
is `0 0 1 4 2 5 3 6 1 4 3 6`.
Replay is `41e9d97192e1bdc1cab77ef9b82208271d35d0fe1e5c0780b31ddeac8c678f5b`.

At 08 without restrictions the five catalog rows and
both call identities are unchanged. Both stores contribute a's Header and each
of its two pointers. Detail now includes f. Expect 24
uses, twelve strict entries and six distinct pointers.
Remove R's copy of a from its all response under the
original question, leaving the other responses and
results unchanged. The same catalog still supplies the
detail call. Calculation passes on the edited table.
Verification fails against the signed commitments.
A fresh run with this omission under a matching new
commitment gives incomplete at instructions[1]/instructions[3].
R's pointers for a require its Header in R's earlier
strict all response.

Change Survey's slot to indexed. Even if only availability
is wanted and permission is true, expect invalid-program
at instructions[0] for mapping it to Census. Map a batch
slot to Ready as originally and try to pass that indexed
slot on to Census inside a changed Ready. Import Census
at imports[0] in Ready. Append a values instruction
making the singleton empty record and a call passing
that relation as ask, mapping u to u and selecting
catalog. Keep the exports. Repin the changed Ready in
Survey. Even with that inner call unused, expect
invalid-program at imports[1]/instructions[5]. See [programs §4](programs.md#4-authority-across-calls).

## 56. Which readings are exactly at tolerance?

[Relations §19](relations.md#19-are-the-sensors-within-tolerance)
compares a measured duration with a second sensor. This time
start from the timestamps and the sensor's tagged report.
Which readings change when the lab excludes the boundary?
Does a zero difference always give a zero relative difference?

[Tolerance](tolerance.cbor) is 1,216 octets, pin
`fc4e672222af5fce34baa10d1793ee13da4f3968e21ab39567ac90b281e6a7dc`.
Declare raw as a relation of {id Text, sample (Time, Time, Target)}
and strict as a Bool value, in that order. No slots or imports.
Supply the rows a through h of §19. For each, put T = 2^64
microseconds and supply (T, T + 1000 × ms, Number(seconds)).
Add i with (T, T + 1000000, Text("1")). As in §19 an extra
copy of c makes no new row when forming the Set. A duplicate
in an encoded Set is invalid.

Use the following operations in order. A dot is one field
expression. The three tuple positions use integer selectors.
Every number constant is a reduced Number literal. Write out
each abbreviation at every use. Each operand after raw is the
preceding instruction's rows.

    numeric   where    is(1,row.sample.2)
    opened    expand   extract(1,row.sample.2)
    readings  project  {id: row.left.id,
                        ms: mul(sub(row.left.sample.1,row.left.sample.0),1/1000),
                        seconds: row.value}
    diff      project  {delta: D, id: row.id, margin: mul(B,1/50), relative: div(D,B)}
    kept      where    and(gt(M,0),if(param strict,
                         and(gt(add(X,M),0),lt(X,M)),
                         and(ge(add(X,M),0),le(X,M))))
    shown     project  {id: row.id, offset: ne(row.delta,0)}

Here B = mul(row.ms,1/1000), D = sub(row.seconds,B),
M = row.margin and X = row.delta. Export within from shown.rows,
then differences from diff.rows. Select within and designate
differences. History, no batch, no publications, empty record
context. Use strict false for Inclusive and true for Strict.
Give independent permission to run and retain the evidence
for each question as in [§19](#19-what-survives-a-change-in-disclosure).

The first filter drops i. There are eight Some selections.
The standalone values of readings, diff and kept equal §19
of relations, including types and order. In differences order
e,a,b,f,c,d,h,g, only f and g have no ratio. For b the ratio
is Some(0). The lab can see d and e are outside by 2^−60.
The Answer in id order is (a,true), (b,false), (c,true),
(h,true) under Inclusive. Only (b,false) remains under Strict.
Follow h from Answer position 3 through kept position 3 to
differences position 6, then readings, opened, numeric and raw
all at position 7. Under Strict it is still a candidate.

At Replay use the following six items. The next table changes
only the requested level and its dependent digests. Each claim
verifies only at its own level under its own question.

| Policy | Item | Octets | SHA-256 |
|---|---|---:|---|
| Inclusive | Answer | 86 | `81790240e2e53b62420c6200582bc2e71e13d625577d82b0d2a26c55f1d5c726` |
| Inclusive | Candidates | 331 | `ded52ec4e8480890644bd3612ab7a68055c9dd807e1118346d249c378d7e1011` |
| Inclusive | Invocation | 430 | `450db940f6a054edde1d43191ffeba2372f3f39ffc5cb89786d1a3f4e1508a08` |
| Inclusive | Evaluation | 76 | `4a3dcf5807c10a33b3bb5c9c7cdf3435e11e83e6259e09aa8c9d524db9d3a31c` |
| Inclusive | Basis | 708 | `ccbe2d4a3cb4adcbfaf609925174ab428b18476db219f4fb0adefeba49764314` |
| Inclusive | Replay | 98 | `fae5a52c55a8d71e9532b0c29d6c862582be07a266efd0371c947f927dcc7031` |
| Strict | Answer | 74 | `4f4aaebb8c67021a29ddbdf3a5f79eec9fb20d224b49cbe2a35fd51b41d8b333` |
| Strict | Candidates | 319 | `db2683266c5236b20d647512ec1d03eeb305af10ce9a18a80a4ecd7dd1bca6e6` |
| Strict | Invocation | 430 | `35dbf57f962b58df3d47fab037732c70a9b61c9bad605412ba63fed8dc2d86cf` |
| Strict | Evaluation | 76 | `f02c2bf54bce811ce2fc78d7055f8d15010665ab71a49344abb3e5aa51286b9f` |
| Strict | Basis | 696 | `d979294b75f997c6bbdb013bec0a1862bcc7a36922a9a5d3ef631135dd7d003a` |
| Strict | Replay | 98 | `6ae2630728d777e9e5e5a9c60b6299ecfa9d1490dab34cfd756c0c8e6d45a01b` |

| Policy | Level | Invocation octets | Invocation SHA-256 | Replay SHA-256 |
|---|---|---:|---|---|
| Inclusive | answer | 430 | `b4fff6a9084c1eb22fe0e6a9ce24a6e8e0433f182c4d61452a990ed9113a4183` | `40daace2c2dd836551aed178e163dc679b39aa3d739ce8287cb04a39f5168022` |
| Inclusive | candidates | 434 | `5b735865922e7b497b558ff24ee8bc114c1dae18f85c44c935add6417f4cb82b` | `dc3e7b748061f30c376cddea825edce8ba1805fa4f112c013a7d78581ed31bf6` |
| Inclusive | basis | 429 | `3612579a13161ebcbd04a705e3b1326fbfb34e65841ba60ba3c24f145be532b0` | `fd332171fce05be0fab0e786986632273a05a84d17f7947dbb867cec4b9d8745` |
| Inclusive | replay | 430 | `450db940f6a054edde1d43191ffeba2372f3f39ffc5cb89786d1a3f4e1508a08` | `fae5a52c55a8d71e9532b0c29d6c862582be07a266efd0371c947f927dcc7031` |
| Strict | answer | 430 | `5f61966813b7d8ef9c1ccf1c320ea4fc4094639fd0495d2acb3772a5005b663d` | `68b9c00149af7ab7a1f0f9075531dc4c78d84ccabd7a35c6a6f6d348445332a2` |
| Strict | candidates | 434 | `d8053dee947e4e33a4423c0df5e2e9a9da4c95c60b31779cc5de9f65f03b410e` | `6df7d2a9c0e2797b849652a9e12e071b6023c1217b4ac2af74c154c782439166` |
| Strict | basis | 429 | `f55bb1fc2057054abea2a3f378030d68755cc1d4f73374f9796f1073576db334` | `89cc9856a46fcbbecc1b2b6b4cf346cadd2345208880021c7be92595cae8b9d0` |
| Strict | replay | 430 | `35dbf57f962b58df3d47fab037732c70a9b61c9bad605412ba63fed8dc2d86cf` | `6ae2630728d777e9e5e5a9c60b6299ecfa9d1490dab34cfd756c0c8e6d45a01b` |

### Same results, different evidence

For Changed, run Inclusive again at Replay after changing
only i's Text from "1" to "2". Answer and Candidates are
byte-identical to the originals. All four items below change.

| Policy | Item | Octets | SHA-256 |
|---|---|---:|---|
| Changed | Invocation | 430 | `bd936f1ecef316fc8b657d413779fdb1eb7ddb1a5b73e6667f43a2f2dcac0503` |
| Changed | Evaluation | 76 | `383323ea767d73c6d778cf49c260d7335e7495390099d8fa890a46c72a7652ff` |
| Changed | Basis | 708 | `42bffc66ba8007370192b0fc44ec272e92a4359baea632862fd14d85917cb5a4` |
| Changed | Replay | 98 | `fb756dab65dc58ce09072edf4061a90b7f02c820e43be42721552d1003e3e7b3` |

This report verifies under its own question. Keep its new
Replay digest as the expected digest but independently bind
the original question. The invocation comparison fails at
[15 §4](../../spec/alg2/15-replay.md#4-what-a-recipient-checks)
step 2. A recipient who expects the original Replay digest
can reject the report already at step 1.

Now keep the original Invocation and Evaluation. Substitute
only the Changed Basis and use the resulting Replay digest
`8a8b55ec9ff9480bb2e34c1c7506162fe5a754b473014e25d4ac1a626f8445a7` as
the expected digest. Calculation sees Text("2") and rejects
i. Verification under the original question reaches step 4.
The repeated run succeeds, but the rebuilt Basis differs.

Separately change just f's ratio from None to Some(0) in the
original Basis candidate result. Calculation and verification
both fail.

### Two producers of one element

Replace only the expansion expression with
`["set",1,[V,V]]`, where V is the expression
`["case",["extract",1,["field",["field",["row"],"sample"],2]],["literal",[1,[0,1]]],"v",["local","v"]]`.
The program is 1,322 octets, pin
`5b4f4b3d2957fc2168eda4ee0c656a5115d3c84afc1d55fca39ef791666bd3fe`.
The same eight rows expand. Each sole element has items
0 and 1 as producers. Both policies retain their original
Answer and Candidates. Each Basis changes with the program pin.

At Replay the Set edit gives these items. For the other
levels change the level Text and recompute the dependent
digests as above.

| Policy | Item | Octets | SHA-256 |
|---|---|---:|---|
| Inclusive | Invocation | 430 | `358694fe2746b069d0af4ceef43f862dec0f58f49658f65fd5c46e1ba7cd5166` |
| Inclusive | Evaluation | 76 | `3b12ed48d42f3d484ad4a175865195292155385017504e9e1f1d3b9d18995f0e` |
| Inclusive | Basis | 708 | `a5ba650cb1e4c07f4cc2b1738c9a8e35d6a565595b9d090fba27a44b3c892988` |
| Inclusive | Replay | 98 | `827706382a98cab1fc9dfeccc8b92527435c837293a30120d789f7dc5baaa836` |
| Strict | Invocation | 430 | `00ffd58a332cb3522e2e6fb69b53b7b3a9169b21cfe4ecdaf6f5a04dba3b848c` |
| Strict | Evaluation | 76 | `93e4394ae7bae1a029a9cf73a23a9f36a9f2725824be989b227307765a3c11dd` |
| Strict | Basis | 696 | `5b1e186cb7ce97425f53d87d181d2989194e747e5c09c886e5daf89ecbb0040f` |
| Strict | Replay | 98 | `ffe7a6e7999b978c331a28e1cd78e79eb2be088d36befdcb5c919dcb9094019b` |

## 57. Which versions have evidence of authorship?

A catalogue returns two versions of the lab record at L.
Three assertions name K. Which ones can a colleague verify
that K signed? What does an empty proof response establish?
Can a coverage report alone settle either question?

### The collection

Use [O1 and O2](at-references.md#1-source-and-observer)
with the published names L, C1, C2, X1 and X2. Include the
published author proof of O1. Include no other proof in
the source. Write R1, R2 and R3 for the Refs of O1, O2 and
O3. The third body claims K, omits authored time and has
lower 0 and upper 1 in microseconds. Its pointers in
authored order are

| Position | Role | Target | Context |
|---:|---|---|---|
| 0 | cites | Ref R1 | lab |
| 1 | checks | Ref R1 | None |
| 2 | cites | Ref R1 | None |
| 3 | checks | Ref R1 | lab |
| 4 | observed | X1 | None |

Here lab is Some(Text "lab"). O3 occupies 384 octets.
R3 is `efcea5bc1ff341b943b636be1f27fb82ca1190de63f5a95aea1a5978138dc267`.
The Ref order is R2, R1, R3. O3 is visible in history
and at 0. At 1 its upper bound excludes it from every
index. R1 still exists at 1.

### Attribution

[Attribution](attribution.cbor) is 2,194 octets, pin
`1572f7ee0d3634e0eb938972ce82c9cf1683298b8655ec3939a035ba95e817ab`.
Declare seven relation parameters in this order. Use
the exact [index schemas](../../spec/alg2/04-coverage.md#2-the-exact-question).
Each row shown is a key record. Supply all three Refs
even when asking at 1.

| Parameter | Rows |
|---|---|
| loc | {locator: L, scheme: "at"} |
| writer | {author: K} |
| refs | {ref: R2}, {ref: R1}, {ref: R3} |
| t | {target: Ref R1} |
| rt | {role: "cites", target: Ref R1} |
| ct | {context: None, target: Ref R1} |
| crt | {context: None, role: "cites", target: Ref R1} |

Use one indexed slot s and no imports. First declare
p0 through p7, each a probe of s. Then declare r0 through
r7, each a read of s. For each pass use the index and
parameter in the table below. In instruction order export
each rows result at its exact type with the instruction
name followed by Out, for example p0Out.

**Reports** selects the first eight outputs.
**Full** selects all sixteen. Both designate no candidates.
Use no publications, no restrictions, no batch permission
and the empty record context. Bind s to a single component
named S. In hex use source 53, revision 39, boundary 50,
no cutoffs, trust authority 54 and choice 01. Grant the
execution, evidence and disclosure permissions independently.

For each exact q accept J and K of [the proof examples](proofs.md).
Only K speaks, with one complete receipt, qualification 2
(unknown) and the digest of the full typed response for q.
J observes K with token 57 hex and the receipt Ref.
K observes J with token 58 hex and no members.
Use [chapter 06](../../spec/alg2/06-receipts.md) with the
deterministic author proof on each of these three bodies.
Supply both observer pins independently to the recipient.
The roster orders J before K. These 36 authentications
are separate from the proof returned for O1.

### What each index shows

The columns give the value rows of each read in order.
O3.2 means the pointer at authored position 2 of O3.
For body and proof the rows carry their own input key.
An empty response requires its typed Set.

| j | Index | Parameter | History or at 0 | At 1 |
|---:|---|---|---|---|
| 0 | location | loc | O2.0, O1.0, O3.4 | O2.0, O1.0 |
| 1 | author | writer | Headers O2, O1, O3 | Headers O2, O1 |
| 2 | body | refs | Headers O2, O1, O3 | Headers O2, O1 |
| 3 | proof | refs | O1's proof | O1's proof |
| 4 | incoming | t | O3.1, O3.2, O3.0, O3.3 | empty |
| 5 | incoming | rt | O3.2, O3.0 | empty |
| 6 | incoming | ct | O3.1, O3.2 | empty |
| 7 | incoming | crt | O3.2 | empty |

Location preserves C2 then C1, with a second C1 in
history and at 0. Only O1 has evidence of K's signature
in this component. That proof covers O1 alone. It proves
neither the content of a native block nor who published it.
A completed miss at R2 says this source has no verified
proof for O2 in the chosen scope and time mode.

Each probe gives one (S, complete, key, unknown) row per
key. The twelve uses reach request table positions
8,0,1,2,3,9,10,11,4,5,6,7. Full repeats that sequence.
In the table the incoming pairs sort by their encoded
schemas t, rt, ct, crt. In particular rt and ct occupy
the same number of octets. Entry 9 is a completed proof
miss at R2 in Full. Entry 11 is a proof miss at R3 at
all three times. Only O1 supports attribution of the
observation of C1 to K. There is no such proof for C2.
Reports retains only commitments, including the digests
for the empty responses. Full requires all twelve
responses. At 1 these include seven empty responses.
The four incoming misses have distinct types and digests.

### Check the bytes

At 0 and level Replay use these six items for each selection.

| Selection | Item | Octets | SHA-256 |
|---|---|---:|---|
| Reports | Answer | 1363 | `0cf06737738a5e8aa1d069da95119c71f0bda63610093def484cfec24304542f` |
| Reports | Candidates | 1372 | `94179ad7569a79ffbb2a3f92aa304ef9fa08d8cbd7e1b612e90815c6036f2325` |
| Reports | Invocation | 620 | `32d700cc53202b724c306a686e955a93c0a9ba9e80c1021072a3def6620bfe87` |
| Reports | Evaluation | 9432 | `6753a99bfc08f05a88b8cd70d65efcdd87ee7dfcfd9e43bc94591e8f3a720e86` |
| Reports | Basis | 4004 | `ff279d360b24d1a340e764a8b8e8144574f2bf4e89d33a4a402d824d6800fb1f` |
| Reports | Replay | 98 | `81ad714b4a891a8385abc6757153e633832a76f18101dbf243982def84dca03e` |
| Full | Answer | 4913 | `58ae1c7b1b9f18bd5a116ee5d21567b22dbbf6e6df008e1b69280f93c1db608a` |
| Full | Candidates | 4922 | `0c27dce64c4102f8bc2c1b3f783d716d985a391df213b22fcfb1dba3137dcc8c` |
| Full | Invocation | 628 | `972e11dafc8ef55dbd78ac7527caab692bb2e08110a5b884e01c3d4cde6477cb` |
| Full | Evaluation | 9432 | `4aa51e45fd945b1c249eb799071dcfab4153190913305b80eabd6ab2eb823a06` |
| Full | Basis | 10960 | `0dfbda086c48911072150a3e191152a00730c9a5457fcde6648802b5984c16dc` |
| Full | Replay | 98 | `9c3728a6a788a85a2a472b3716dd5d3e128b6276f2a4ee13bd80d93f51a2097a` |

For six runs take Reports then Full, each in history,
at 0 and at 1. For 24 take those same six in order,
within each taking answer, candidates, basis and replay
in order, changing the invocation level and recomputing
the dependent digests. As in [§19](#19-what-survives-a-change-in-disclosure),
authorize retention separately. Concatenate the complete
items of each column in order with no framing.

| Column | Runs | Distinct | Octets | SHA-256 |
|---|---:|---:|---:|---|
| Answer | 6 | 3 | 17252 | `1b1b2df114756bbee916ee327240700601b2310b11f1306fa6bdb16a52db9934` |
| Candidates | 6 | 3 | 17306 | `8b8889227ab11e4712767aea3a5217941e8aafcbdc0a0ac23ed572e86ec47bec` |
| Invocation | 6 | 6 | 3744 | `1f0a090b5dec2d3d665ddc538bdba388187b091e7f0504dab6922d464b3bbc63` |
| Evaluation | 6 | 6 | 56592 | `8640ffbe97966f046b947d3155ec5718bb6bd78e14e68f1719e5b19eee2fd948` |
| Basis | 6 | 6 | 41740 | `ec0568ef644b41f50c52d27b3246b5e210e928b4863c5f66f2621748fe0d13b9` |
| Replay | 6 | 6 | 588 | `f40662b1721cecb95b27756d5fe1697f6fdbe54669a0cde051203da4157a7e23` |
| Invocation | 24 | 24 | 14994 | `1b0820311b279df562eedc9617a98684ecbf452b284c2db21c5290a2a5e01298` |
| Evaluation | 24 | 24 | 226368 | `273c474df452a191670fa65c68a7edd471f77d238f7b5c4c5fd082f377aa02ad` |
| Replay | 24 | 24 | 2352 | `4cf9280dfe107a3d14ab1489cc420e81b2bebe6a9a852207ebc78f10f1d86319` |

History and 0 give identical rows and response bytes.
The time in q still changes. An observation at one
cannot authorize the other. Reports gives identical
results at all three times. Its commitments change at 1.

### What a missing answer hides

Use 0 unless specified. Withhold only the empty proof
response for O2. Reports still verifies. Full fails
verification and a fresh Full refuses incomplete at
instructions[11]. Withhold K's observation of J's silence
for that question instead. Both fail verification and both
fresh runs refuse incomplete at instructions[3].
At 1 withhold the empty response for crt. Full first
refuses incomplete at instructions[15], even with the
other three empty incoming responses.

Separately select Reports plus r7Out only. At 1 deliver
the crt response from 0, with O3.2 and O3's body. For
the exact question at 1 give K's receipt the digest of
that response. Give J's observation the new receipt Ref
and fresh token 5a hex. Repin that observation. Keep
the other evidence at 1 unchanged. The receipt matches
the delivered bytes. The target R1 is still valid, but
O3's upper bound excludes O3.2. Require incomplete at
instructions[15]. With just this one strict read, no
other response can expose the error by implication.

Finally omit O2.0 from the location response at 0 and
supply only O1 and O3 with it. Give K's replacement
receipt the digest of those two rows and give J's new
observation token 59 hex and the new receipt Ref. Repin
that observation. Keep all other evidence fixed. Reports
still verifies under these pins. Full accepts the location
response on its own. The author read brings in O2's body.
Its pointer at 0 belongs in the earlier response.
The fresh run refuses incomplete at instructions[9].

At level Replay the new Reports item hashes to
`b5088a71b21feccf3ae142428d07e810d4190d61d465b028530212518289ddea`.
To test the recipient, construct a **purported** Full
success by using the shortened response in the location
entry and output. Keep all other rows. Use the replacement
evidence above and recompute every dependent digest.
The 10,514-octet Basis hashes to
`d6e8cd6700bad2115732ee9c064d2b090cc68edf76eec415131ebfead200340a`
and the Replay item to
`3381e5645d4981032eb2ab6a0a2d1976933446ca2add48c627eeba52f501c0d5`.
The conditional calculation passes on these recorded inputs.
Verification under the new pins reaches execution and fails.
The contradiction depends on the body supplied for the
author read, outside [the calculation](../../spec/alg2/14-basis.md).

Keep those replacement pins. Add only r1Out to the
eight Reports outputs. Rebuild for this selection.
It gives all three Headers and verifies at
Replay with digest
`4310dd7ce14896e8a9a67a3474d68ed83c5ab0f4bdb6df25d4081c61e57a0f66`.
Only the author response is strict. O2's body is present,
but the location commitment alone supplies no response
rows to compare for an omitted occurrence.

## 58. What changes when a store observes another profile?

Repeat [Census §54](#54-who-asked-for-every-header) at 04
with L,R, the singleton ask, explicit batch permission,
catalog and reports selected and headers designated.
Keep the same current-profile holdings. This time K says
that R observed another profile in the authorized inventory.
Change R's all receipt to qualification 0. Keep q and the
complete response digest. Replace J's observation with one
using identifier 60 hex and naming just this new receipt.
Use the same public test signers for the two new proofs.
L keeps qualification 1 and its old evidence. These are
alternative evidence sets. Never combine the two statements
about R in one observation.

| New body | Octets | Ref |
|---|---:|---|
| K's receipt | 198 | `d12fb80b422d7d1a44199ea28db3ee441a0c610825a7291d68ae961103b81122` |
| J's observation | 237 | `19fe7c62c46fc53bbb869e95bb51af963ba7db9a3fa9da477918687cbcc6e6ba` |

Only R's report changes, from `none-observed` to
`other-profiles-observed`. Its inventory qualification
changes before any time restriction or choice of key.
No assertion of the other profile enters a response.
Catalog still gives g,a,f,j,h. Both typed responses, the
designated headers and all 28 position octets stay as in
§54. The selected reports account for ten extra octets in
each of Answer, Candidates and Basis. In the Basis also
change R's table qualification from 1 to 0. In Evaluation
replace R's observation Ref and both affected proofs, then
sort the four proofs again.

| Item at Replay | Octets | SHA-256 |
|---|---:|---|
| Answer | 367 | `cc3bbd4adc0b224fff153d961a6cbdfd2c4aeacce6e3fe0d4bbe8eb029b5a16b` |
| Candidates | 915 | `1ef14eb0acddba0d70975f15660e551592c1b796fa2daa8a37a32c14522b3a58` |
| Invocation | 121 | `0f02e9487b1d2ebfae9dcb846310ae9de90162339591dbc2709b28cac13074c0` |
| Evaluation | 996 | `524d323acf5601680179b7ec6767f373be982dfcbe0339f133d94c5d7bf6fd0b` |
| Basis | 1,697 | `34ab5755745efabd1af4b2ec04fa9782ea9b0891715ca9510ead17be7297b4bd` |
| Replay | 98 | `5c65045ed34feaa350ac5263ff18941e010eea50e16bd7660ff57a50bb39a5d2` |

Change only the requested level. Keep §54's Invocation for
that level. Replace its digest in the new Evaluation, then
recompute Replay with the same new Basis.

| Level | Replay SHA-256 |
|---|---|
| answer | `12cea6a7cdcd0fe485dcf926673261d0a24bd49c3f0e868c7ad297c75e63185a` |
| candidates | `b7129e2a75111872c4219d7ac53033bdbf68a7d244c97583ff24e2a89061b5ee` |
| basis | `ecdcb4a56eb9016b2f4543a3e1e8bfbc47c76fb302c1edb3018415922e5718ea` |
| replay | `5c65045ed34feaa350ac5263ff18941e010eea50e16bd7660ff57a50bb39a5d2` |

A recipient authorized to examine all this evidence can
verify each report at its own level with the matching
observation pins. Require failure under §54's pins even
when both new bodies and proofs are supplied. The reverse
substitution fails too. Under the original Evaluation,
substitute the new Basis and recompute Replay. Calculation
on that Basis gives the new reports. Verification fails.
Changing just the qualification in the original Basis table
without changing the reported row defeats calculation too.

### When the next request disagrees

Start separately from [Survey §55](#55-which-child-can-ask-for-everything)
at 04 without restrictions. Try these two changes one at
a time, with the matching pins and author proofs.

1. Replace just R's all evidence as above. All five
   pointers questions at R still have qualification 1.
2. Leave both all answers alone. Change just R's unavailable
   pointers(f) receipt to qualification 0. Keep its answer
   null. Use identifier 61 hex for J's new observation of
   this one receipt.

In each case scan succeeds. Detail's probe is the first
instruction to expose disagreement about R's inventory.
Even an unavailable statement counts. No strict pointers
delivery follows. At every level require `incomplete`
at `[["instructions",1],["instructions",0]]`.
The chapter 12 item has 80 octets and SHA-256
`d67ccdfba224b2fd8bf79da55b0bc1b4b92289ab4e81b8444d23a7bc035eaac6`.
There is no successful Replay.

For each change construct the corresponding conditional
Basis from §55. Change the one table qualification and
the matching report in the designated availability or
reports relation. Keep the outputs, all responses and
every other designation unchanged. Calculation succeeds.
Replace the affected observation pin and proofs in the
Evaluation, sort the proofs and recompute Replay. Even
under the changed pins verification fails. Agreement is
a check on the evidence across requests and calls.

For change 1 restrict only detail to L as in §55.
Now no pointers question at R is demanded. The run
succeeds with §55's restricted result except for the R
report in availability. Its new qualification still
differs from L's. They describe different inventories.
The restricted Answer and Invocation stay byte-identical
to §55. In Candidates change only R's availability Text.
In Basis change that Text and the qualification at entry
6. In Evaluation replace the R all observation Ref and
both affected proofs and sort the proofs again.

| Item at Replay with detail restricted to L | Octets | SHA-256 |
|---|---:|---|
| Answer | 544 | `de8e42eb0e50b1a0e426110d840abead85860cb88b125f704a9826485fefe9e9` |
| Candidates | 1,995 | `750edb421849d84139fad76dedc2b35297b0a9e2cbcae5f5f953fea4274cc5a2` |
| Invocation | 131 | `b14c29ea7a1d887f545731c73438b380458a6ba445f67b7919157f813594dbc6` |
| Evaluation | 3,496 | `ee766e9f01a42d46d45a1fa8447ec31d0c46b0e6d638419f9c4c225ce32c2f90` |
| Basis | 4,059 | `9d4b56fc9bad8e2a3d85003ce4d8bfea8cf8692fd9a1a35e0cd325a31bf83d5d` |
| Replay | 98 | `2f64500bec414372aaaf4c0dd177893082746215ed193a73167d0ef491400262` |

### Two names for R

Take change 1 again. Bind u to R,R2 in order. R2 has
R's exact source, revision, boundary, cutoffs and trust.
Keep only position 0 for scan and only position 1 for
detail, each at slot 0. Allow both flows. Scan receives
g and j from R. Detail asks R2 for pointers at those two
keys. Its original qualification 1 conflicts with 0 at
scan. Expect the same 80-octet incomplete refusal. The
names differ but the authorized inventory is the same.

Separately take change 1 with the original unrestricted
L,R slot. Deny only the flow of detail's probe keys to R.
Expect invalid-binding at the same site before any
question goes to a store.

## 59. Who authorized the unused call?

[Relay](invocations.md#14-which-parent-authorized-the-same-scope)
can give C exactly the same scope through A or B. It asks
neither for any rows. Can the recipient still tell which
parent authorized C? Does entering Filter change the answer
to that question?

Use [§10](#10-what-changes-when-relay-reads-nothing) with
z false, batch false, time 0 and both rows in r. Give A
revision 11. Revisions here are hex octets. Give C the
revision of the chosen parent. Independently authorize
each run and the retention of its full evidence. Take
these choices from slowest to fastest.

1. [Digits](invocations.md#15-what-may-relay-designate) 1200, then 2121.
2. Answer, Candidates, Basis, Replay.
3. Select K's publication for Filter at import path [0],
   then supply Filter directly with no publication.
4. Pass C through A at 0, then through B at 1.
5. B at revision 11, then 12.
6. Empty context, reviewed, then reviewed with the changed
   declaration, exactly as in [§12](#12-which-parent-did-the-recipient-authorize).

In both selections the invocation includes the restriction
at instruction path [1]. The revision list always names
A, B and C. Requests and authentications are empty. Every
Basis keeps the publication choice and argument 1 alone.
The unused z still travels in the invocation.

- 1200 gives both rows in zulu and both in the designation
  alpha. The Basis omits the idle restriction. Even with
  different revisions at A and B, the two parents give
  identical Bases for a fixed publication choice.
- 2121 selects alpha and early and designates zulu and late.
  Alpha and zulu give both rows. Early and late share the
  true row through the call. Keep the restriction in the
  Basis, including the immediate parent position even when
  A and B have equal revisions.

Concatenate each column of 192 whole items in order without
framing. Use the two chapter 12 projections for every row.
Disclosure still follows the chosen level.

| Item | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 2 | 14112 | `555a93ed1efef160b6e15e40d44fdfed715b783b0b3418b538f0b6ddc2f9c36f` |
| Candidates | 2 | 21792 | `adcc415a83a954717b4a376386723ab653cd2bf2911bf1e8e142e1c386f0f918` |
| Invocation | 32 | 32112 | `eabfafe26b927ae46fd18baead30a03ba7dcbb024871c5761b221dc964935d5d` |
| Evaluation | 192 | 24768 | `eb09ae080b08aa5efb98e7fb7f12a3002480f55da37dfdd1e4704b433572c800` |
| Basis | 6 | 38976 | `414e0b5c293b8f9238f14ad5196d0ad13a6f09984473aae85ad5513932aded9f` |
| Replay | 192 | 18816 | `5f71a9383d961dceef31a3b2ee0344f6527f1a781d94ee2122ab25c4c38fe295` |

Give the recipient the expected digest of the actual claim.
Each claim verifies under its own choices. Change just one
of the six choices at the recipient, deriving C's revision
again. Verification fails. This includes changing the
declaration alone with the reviewed Boolean still true.
Separately deny just the argument flow to Filter. Even
at 1200 a new run refuses invalid-binding at instructions[1].
The earlier permission cannot authorize verification.

At 2121 with K's publication, revision 11 everywhere and
empty context, take the report through A. Replace just its
Basis with the one through B. Separately replace it with
the Basis through A without K's publication. Try this last
change at 1200 too. Recompute Replay and give the recipient
its new digest each time. Each substituted Basis calculates
under the same program closure. Verification fails on the
reconstructed Basis.

## 60. Which read uses the narrower scope?

Use [Window](program-bytes.md#11-which-keys-may-reach-a-narrower-store)
with [the three restrictions](invocations.md#8-whose-parent-authorized-d),
history, batch false, empty context, neither publications
nor designations. Use R and E at 01, A at 01, M and D
at 02. These are revision octets in hex. Keep authority
and evidence as in that example. Independently permit
the run and full retention. Take original alone, then
both outputs. In each case keep all three restrictions,
then remove only the one at [2,1]. For each such choice
vary the level fastest, in order Answer, Candidates,
Basis, Replay.

Every evaluation lists A, D, E, M, R in that order. D
still derives from M through changes at [2]. The two
restriction choices give different invocations at each
selection and level. They have identical requests,
authentications and results within a selection. A recipient
who chose the other restriction cannot verify the report.

With original alone, keep the 1,566-octet [Basis](basis.md#9-which-arguments-belong-to-the-explanation)
in both cases. The sole read uses entries 0,2,1,3 in order
in the sorted table for A and M. D has no entry. With both
outputs, original keeps b and n and limited keeps n. Order
entries by A, D, M and within each by b, n. Here and below
entry positions start at zero.

| Read | All three restrictions | Without the one at [2,1] |
|---|---|---|
| 0 | 0,4,1,5 | 0,4,1,5 |
| 2/0/0 | 4,5 | 4,5 |
| 2/0/2 | 2,3 | 2,3 |
| 2/1/0 | 2,3 | 2,3 |
| 2/1/2 | 3 | 5 |

At the last read, position 0 of maps in Parent is M
from position 1 of catalog. The final restriction narrows
it to D. Removing that restriction leaves M unchanged.
Both return n. D's miss at b remains essential at the two
earlier reads. The Basis loses just the 13 octets of the
last restriction, going from 2,336 to 2,323. Each Basis
calculates. Swap them under the other invocation's own
evaluation and recompute Replay as in §59. Neither swap
verifies.

Withhold D's complete empty delivery for b. The two runs
selecting both outputs can no longer be verified. Either
fresh run refuses incomplete at instructions[2] /
instructions[0] / instructions[2]. Original alone still
verifies and runs. Separately change the last restriction's
parent position from 0 to 1 with the first two unchanged.
Both selections refuse invalid-binding at instructions[2] /
instructions[1] / slots[1] before any data access.

### The 16 Window reports

With the restriction at [2,1] removed, use these individual
checks. The two invocations request Replay. The Basis is
the same at all levels for the given selection and restrictions.

| Item | Octets | SHA-256 |
|---|---:|---|
| Invocation, original alone | 241 | `1f458419a239ae563ed58ea258ef7516ede7b0b50bd6432290aecbc03876fc8f` |
| Invocation, both outputs | 242 | `e02abfa5f8da10c3279c46bb9d81c3790d442adca671c8d3894791fabaf967a1` |
| Basis, both outputs | 2323 | `dfb9904923b0d02b363708a8fc8801f35d5d74b7f97d138b076f6ddab10d9a88` |

Concatenate each column of the 16 successful reports in the
order above without framing. Include the two chapter 12
projections for every report, as in §59. Candidates includes
the empty candidate record.

| Item | Distinct | Octets | SHA-256 |
|---|---:|---:|---|
| Answer | 2 | 8168 | `89808e9fad24b4f6a33236f3ae861eb80812705b36aff30257ec3aa49d556de7` |
| Candidates | 2 | 8312 | `a7eeec7f58d22b13c3085f38b77e257b7fd240983a7882be20834e2d7cb53670` |
| Invocation | 16 | 3980 | `50daac7d9dcf141344ae6fbbf91a6d8834bfd4d7c112164d419e0fcf47d562e9` |
| Evaluation | 16 | 41296 | `0da395cf0a8553b85f0f1585dc968464a5a30e71ad30375951165431fdea9126` |
| Basis | 3 | 31164 | `fcf7dc7e6a25dd33a69e0f3d806efc4382848249771bac433310c3d0d2412867` |
| Replay | 16 | 1568 | `70eada80d111218bd15b63d124f5f87cd0d28ab05898424da0ccef2033556926` |
