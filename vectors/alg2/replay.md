# Evaluation and offline replay · preview.1

Astra assembled these examples by hand under [chapter 15](../../spec/alg2/15-replay.md).
Each hex block is a complete item. Ignore whitespace. Every digest uses SHA-256.
The test caller directly authorizes the exact programs, bindings and flows below.
Use the empty context record in both runs. No publication is selected. Both
request Replay, history, batch false, their sole output and no candidates.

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
