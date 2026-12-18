# Invocations · preview.1

Astra assembled each item by hand under [chapter 13](../../spec/alg2/13-invocations.md).
Read each hex block as one complete item, ignoring whitespace. Digests use SHA-256.
Assume all named publications admitted and all choices independently authorized unless
a case says otherwise.

## 1. One answer, three bound questions

Use the [filter P, its parent and its publication by K](program-bytes.md). Supply r with
both rows, (ok = false) and (ok = true). Select keep, no candidates, Answer, history,
batch false. The one argument has pair [T,[[false],[true]]]. Inputs in the reverse
order name the same relation. The program has no slot and no restriction applies.

**A · Direct P**, 100 octets. No publication selected.

```text
8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
2e315820f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229
082050cd808182820d820e8182626f6b008281f481f581008066616e73776572
f6f48080
```

Digest `06868cedd576e49d5467341c51ad4c03560bab9634512cc642c5b0d7cd94ce11`.

**B · Published P**, 136 octets. Select K's publication at the empty path.

```text
8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
2e315820f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229
082050cd8182805820fa632fb79094fad8c6436d994048c21dca35f08f304bba
58a346f046072e86818182820d820e8182626f6b008281f481f581008066616e
73776572f6f48080
```

Digest `f21cfd326930e37c3556768739fbce6c5a5d6e9df120b5b9c9699af06ff7980e`.

**C · Parent of P**, 137 octets. Select only K's publication of P at import path [0].

```text
8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
2e3158205432a29d711a223ad5b8909f4edbab9d2e93f10f686970f4b65f5cbe
8ecf0ab4818281005820fa632fb79094fad8c6436d994048c21dca35f08f304b
ba58a346f046072e86818182820d820e8182626f6b008281f481f58100806661
6e73776572f6f48080
```

Digest `6474fec8cfdf2128a11e47333af9efc3136a3104c184b41fcb0792218a0ec803`.

**D · Enter P from C**, 80 octets. The call is at instruction 0. Its argument equals
the parent's argument. The parent digest binds the publication choice.

```text
866f7268697a6f6d617469632e63616c6c0269707265766965772e3158206474
fec8cfdf2128a11e47333af9efc3136a3104c184b41fcb0792218a0ec8030081
82820d820e8182626f6b008281f481f5
```

Digest `1ff0b00160c825c52f21daba291b051b30a6540805a3399884f9860d43d50752`.

A, B and C give the same [Answer with just the true row](result-bytes.md),
digest `036b51430082be1757b8602f586b59548664d6f29872bb53435387c9b017aa49`.
A and B use the same program pin. Their basis records different publication choices.
D identifies the child of C. It cannot stand in for the direct invocation B.

## 2. Pass one narrowed source

Give P and its parent one indexed slot s each. Update the import pin and interface and
pass s to s. These are the only program changes. The slot section in each program and
in the expected interface is `81 82 61 73 67 696e6465786564`. The call's sources become
`81 82 61 73 61 73`. The resulting child is 121 octets with pin
`1be5ee1779f8e92478588f3f7592c289268b26dd73f455ac0cf52dd761e49631`.
The parent is 222 octets with pin
`8e4cd5030fdff7cc0813b81b70cf38c5e5287af0766d642069bb125f76252003`.

**E · Restricted parent**, 143 octets. Use §1's r, keep, no candidates and batch false.
Select Replay, validity at 0 and no publications. Lowercase h marks Bstr in this diagram.

    slots          [[["A",h'53',h'01',[],[h'54',h'07']],
                     ["B",h'52',h'02',[],[h'54',h'08']]]]
    restrictions   [[[0],0,[[1,"C",h'03',[[1,-1,false]]]]]]

```text
8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
2e3158208e4cd5030fdff7cc0813b81b70cf38c5e5287af0766d642069bb125f
76252003808182820d820e8182626f6b008281f481f5810080667265706c6179
00f4818285614141534101808241544107856142415241028082415441088183
8100008184016143410381830120f4
```

Digest `a9ee09e61676ecd645ee96ad3c6a6737900152df7f6d27480f3f777e2efa8691`.

The caller establishes boundary 03 as narrower than 02 under source 52. The child
receives only C with source 52 and trust (54,08), restricted to timed bodies authored
at or before −1 and valid at 0. Assume revisions 11 for A and 12 for B, both hex.
C inherits 12. The program issues zero requests. The child still receives the binding.
Replace the parent digest in D with E's digest. This child item occupies 80 octets
with digest `1e4ba2460fabfa5469cbb88e2e4c85cd172759fa0579b6c1ad860b0caac666bf`.

| Change from E | Consequence |
|---|---|
| Supply the root union as (A, (B, A)) with identical bindings | Same root and child identities |
| Advance B to revision 13, C follows | Same root and child identities, different Replay, equal Basis |
| Advance B alone and insist C stays at 12 | invalid-binding at instructions[0]/slots[0] |
| Use a new fixed trust choice for B and let C inherit it | New root and child identities, same Answer |
| Retain B unchanged as [[1]] | New identities, child receives B with an empty cutoff list |
| Remove all restrictions | New identities, child receives A and B |
| Deny permission to combine A and B | invalid-binding at slots[0] even with zero requests |
| Try to pass component 1 of the child slot to a grandchild | No such component, even though B was ordinal 1 at the root |

Check the two shorter roots against these digests.

| Change from E | Root octets | SHA-256 |
|---|---:|---|
| Retain B unchanged as [[1]] | 134 | `da2252400bf7c76763dfc25b0f81bd8dd52574b08d7db5870ad11512bd39c0d7` |
| Remove all restrictions | 127 | `e202f8c72195fa154599cb3b6f79be3d338ace5e409aed6c0835f9bb1ed14512` |

The grandchild case adds a call at instruction 0 before the filter and updates the pins.
The grandchild has the interface of the child. Its slot 0
maps to s. A restriction keeping [[1]] fails at instructions[0]/instructions[0]/slots[0].
A restriction keeping [[0]] adds nothing and must be omitted.

## 3. When a child identity exists

Use the [Echo parent](programs.md#3-the-cost-of-supplying-an-argument) with keys = {(x)}.
Keep its invocation choices fixed, varying only the evaluation inputs in the last three rows.

| Selection and evidence | Call at 2 |
|---|---|
| original alone | Unused, no call item |
| repeated, missing body response | Failure at 0 before entry, no call item |
| repeated, covered miss | Child arguments {(x)}, ∅ |
| repeated, body of x returned | Child arguments {(x)}, {(x)} |

The last two runs give equal Answers and different child digests. Echo ignores the
second argument. The caller still disclosed it. In the Inspect parent of the same file,
select both child outputs with pointers(x) missing. The call at 0 has an identity even
though execution refuses incomplete at instructions[0]/instructions[2].

If two call instructions at 2 and 7 use the same import and equal arguments, the
instruction field alone distinguishes their call items under one parent. Calling that
parent from two sites also distinguishes its descendants via the parent digest.

## 4. Decoding and checking

Start each row afresh. Adjust lengths for structural edits. Raw octet edits leave
every other octet intact. No expected digest is supplied unless specified.

| Change | Standalone result |
|---|---|
| Append a raw f6 after A | invalid-encoding |
| Decode D as a root | invalid-encoding |
| Change generation to 3 in A and remove the final raw 80 | invalid-encoding |
| Change generation to 3 in A and set outputs to [] | unsupported |
| Reverse the two encoded rows of r in B | invalid-invocation |
| Repeat B's publication entry | invalid-invocation |
| Set candidates to [0] in A | invalid-invocation |
| Replace the integer time in E by false | invalid-invocation |
| Set the restriction path in E to [] | invalid-invocation |
| Use retained [[1],[0]] in E | invalid-invocation |
| In E use retained [[0,"C",h'03',[]],[1,"C",h'03',[]]] | invalid-invocation |
| In E use retained [[0],[1,"A",h'03',[]]] | Decodes, cannot verify because the resulting slot repeats A |
| Set instruction to −1 in D | invalid-invocation |
| Supply A's digest when checking B | address-mismatch |
| Use [] for arguments in A | Decodes, cannot verify against P |
| Use retained [[0],[1]] in E | Decodes, cannot verify because an unchanged binding must be omitted |
| Use instruction 1 in D | Decodes, cannot verify against C |
| Replace the publication path in C with [] | Decodes, cannot verify K's publication against the parent pin |

An abstract attempt to invoke P with the missing argument gives invalid-binding at
parameters[0]. A claim lacking that argument cannot document an established invocation.

## 5. Admission before program framing

Start with C and supply P's pin alongside K's selected publication. For the truncation
cases remove the last octet of the parent and use the recomputed pin of those truncated
bytes as the root pin. Keep P and its publication intact unless stated.

| Change to run inputs | First outcome |
|---|---|
| Select K's publication at [1] | invalid-binding at root, no such import |
| Select K's publication at [] with expected pin P | invalid-binding at root, path resolves to the parent |
| Truncate parent and give a different expected Ref for K's publication | address-mismatch before program framing |
| Truncate parent with admissible publication at [0] | invalid-encoding after looking up the parent |
| Truncate parent and also drop the last octet of the publication at [0] | invalid-encoding with no program lookup |
| At [] give K's publication with a wrong expected Ref, at [0] give it with the right Ref but Q's expected pin | address-mismatch at admission, even if [0] is supplied first |

## 6. Which lab question survived the withdrawal?

Take [One and Two](handoff.md#2-run-each-rule) with the exact
choices of that exercise. Use [13 §§1–3](../../spec/alg2/13-invocations.md).
All numbers in the tables below count octets before hashing.
Derive the items independently of the delivered file.

For One select its publication at [] and no other. Give
[O1](at-references.md#1-source-and-observer) and the budget E
as Ref values, then [g for edition 01](lab-authority.md#1-fixed-inputs).
Use outputs [0], candidates [1], Replay, history and batch false.
In order give R, E, M and (M,A), each with its one ASCII source
octet, boundary 01, no cutoffs and trust (54,01) in hex. Give
no restrictions. The edition Ref inside g travels as an argument.
The revisions of the four stores stay outside this item.

For the child at instruction 1 use the root digest, then that
ordinal and two arguments in [policy order](../../spec/alg2/21-lab-authority.md#3-the-portable-rule).
Supply q of type I with the one O1 row and the complete g.
Keep the same child program in all cases.

| Item | Octets | SHA-256 |
|---|---:|---|
| One | 461 | `b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c` |
| One, child | 311 | `e66a259b6d5db081cb91a682de55f6903c75a8764f02d364ea7034c1759c4e00` |
| Two, no publication | 425 | `a927d1408be81a67b471b1b711671af83ca7e650c11cc38e6a5f7f2324aa033a` |
| Two, child | 311 | `7c6ce79a71fa8ba5a7d86b77d5f3e02bab6338083d0d049052fc74cc718d9b68` |
| One supplied directly, no publication | 425 | `ad8797687e8e5fcd47a376c5a3bd2af7959784d585e848855a616e3c52075e12` |
| Direct One, child | 311 | `67adacf89f326d3c01211758abc4758ea5cd65788dbbe0888ac7d25cbebe89e7` |
| One with edition 02 | 461 | `471b2dea003e206dcbb2b4c4e3ed2978b65e649dba3d9c811f1d1df17ad3c22e` |
| Edition 02, child | 311 | `91df76b3e80abb1d1266762d62f726fb80dbd8111d245ba7f0cb832e78ba4b30` |
| One at Answer, still designating support | 461 | `737d8a9b2124cc5e26d67fe43c03dd44cdf6c262560aade6d847387f2cbac3ec` |
| One at Answer without that designation | 460 | `b9bb624a47db93625a1eb62283b406ae0129f82bb2457804dfb9962cc8b68947` |
| One with changes in order (A,M) | 461 | `df5263d6434982cacdde99a21910f7fce29bd5d116655701081e99391abda6c8` |

Each variation starts from One. The first two rows hold at
Start, Withdraw and Restore. In [the file](handoff/withdrawal.cbor)
member 53, counting from zero, is the first row. No call item
travels as a separate member. The call can be reconstructed.

- One and Two at Start return identical Candidates. The two
  child items have identical instruction and arguments. Only
  the parent digest changes. Removing the publication alone
  gives a third parent digest.
- Edition 02 also recognizes K. Now the child arguments
  themselves change. Updating a store revision alone has
  neither effect here.
- Asking for Answer still commits to the designation. Disclosing
  just Answer after requesting Replay leaves the original
  invocation intact. An Answer cannot tell which happened.

## 7. Same count, different questions

Use [Connect and Loose](observations.md#8-same-answer-and-count-different-tool-records).
Pin each directly. Use [the two tools](two-tools.md#1-who-published-what)
with arguments Entity(R), Entity(release) and Key(J) in that
order. Select answer at 0, designate contributors at 1, request
Replay in history, batch false. Bind catalog to C and tools to
(E,S). Each name is one letter. Each source is the UTF-8 of
`tools/` followed by its letter. Use boundary 01, no cutoffs,
trust (54,01) in hex for all three and no restrictions.

| Item | Octets | SHA-256 |
|---|---:|---|
| Connect | 194 | `6bec089ca5870fda40e7b446922bcd7c60d2b507405c2b23703fd1e1a047545a` |
| Loose | 194 | `52ae1ec7459891bce7c0ff5eb039fbe6dbfc57116ad2fbe901ff68fc7b9f684f` |
| Connect, tools in order (S,E) | 194 | `1054a15fce7e18d67d35a5d2113b18b7faf6bba1a2dcc42117c662fa1fd95d6f` |
| Connect, both outputs selected and none designated | 194 | `92dec81550317f394e490cb2019301d15fd3590b4aae5e0b705835bbd562419f` |
| Connect, request Candidates | 198 | `1fee88550113347ee5aec0864ba37aad0f7af9ded397cea9c5284cbec0f79898` |
| Connect, request Basis | 193 | `90a76c77a0a41de8310056419d4585a99ca5665febb478f66245ca47af5915f3` |
| Connect, change only S's trust choice to 02 | 194 | `77805b88811a5b69b989d9b6a88d097277e5eab6f849695b44ef9290929ccf9e` |

Each change starts from Connect. Advancing C from 01 to 05
keeps the first identity. Connect on 05 and Loose on 01 give
the same Answer yet have different identities. Changing only
the trust choice can preserve every [request](../../spec/alg2/06-receipts.md#1-request-bytes)
and change the identity. No permission follows from reading it.

## 8. Whose parent authorized D?

Use [Window](program-bytes.md#11-which-keys-may-reach-a-narrower-store)
exactly as given. Pin directly, no publications. Use both
outputs [0,1], no candidates, Replay, history and batch false.
The sole argument is q with b and n. Use slots R, E and
(A,M) with the single ASCII source octets, boundary 01, no
cutoffs and trust (54,08) in hex. Include all three restrictions.

| Item | Octets | SHA-256 |
|---|---:|---|
| Window | 255 | `2d239c16d44b3b844edd22fc5e6170cd7428f4e5b06d8e87fd850541b8ff7f14` |
| Enter Parent at 2 | 147 | `f17d0d5902630173dacc9a900c14c0205f7830dec95562c8bd903d86ef63ea10` |
| Enter Compare at 2/0 | 147 | `5ac33570a0d84501f18944748c940b7b68562f194c218044a1a7bffce3bd04f4` |
| Enter Compare at 2/1 | 147 | `4356eaecf25d5de569361855d58289fd830e5cba9b83895fcd8e01e0f74354f6` |
| Window, select original alone | 254 | `2902d3636af3dccd2195c840342cd425f78301305494b17cea47f3469b98b02b` |
| Window, change retained ordinal at [2,1] from 0 to 1 | 255 | `2290da8f85ab6a445224b18d62623b57bce797e6c62c3c56d7aae6abf907903f` |

All three calls take the same q as Window. Parent receives
the projected keys. Both Compare items use **Parent's** digest
and differ only at the instruction ordinal. Using Window's
digest there still decodes but cannot document those calls.

Selecting original alone leaves all three restrictions in
the root. No call is entered. The final row also decodes.
It cannot bind. Parent's maps has only position 0 after the
first restriction. The fault belongs to
`instructions[2]/instructions[1]/slots[1]` even if the
reader also changes the selection to original alone.

## 9. Sparse paths and large ordinals

Check structure alone. No program is supplied. Let T = 2^53 and
B = 2^64. Use 32 zero octets for the root pin. In order select
these publication paths, giving path number j the Ref of 32
copies of octet j, counting from zero.

    []  [0]  [0,1]  [0,1,T]  [0,1,T+1]  [0,2]  [1]  [B−1]  [B]

Use no arguments. Give outputs [0,T,T+1,B+3], candidates
[1,B−1,B], Basis, time −B−1 and batch true. Use slots (Z,A)
and (Z) with their one ASCII source octets, boundary 01 and
trust (54,01) in hex. Z has no cutoffs. A has exactly these
seven, even though their intersection excludes all times.

    [[0,B,true],[1,−B−1,false],[1,−1,true],[1,0,false],
     [1,0,true],[1,B,false],[4,−2,true]]

Use the following restrictions. The accented name is U+00E9.

    [[[0],T,[[0],[T,"",h'02',[]],[T+1,"é",h'03',[]]]],
     [[0],T+1,[[0]]],
     [[0,0],0,[[B,"",h'01',[]]]],
     [[1],0,[[0,"A",h'01',[]]]]]

For a call use that root's digest, instruction B+3 and two
embedded pairs, Number −1/3 and an empty named record,
`[[1,[-1,3]],[[14,[]],[]]]`.

For a second root change only the final two restriction
paths. Replace [0,0] with [T] and [1] with [T+1]. The call
above still uses the first root's digest.

| Item | Octets | SHA-256 |
|---|---:|---|
| Sparse root | 708 | `8d1b93c8bf74c4bf79c03c2e5403534ccfea8fff1242b35132158f5de982a59e` |
| Call | 84 | `53e3cbd6c25146fb791e2b29ea729af5ea801c392661ee6b6e179b5740d0da78` |
| Root with large call ordinals in paths | 723 | `1b65cef92378ab42edccab4b5112c47d770dd1d69b07eca02c3be4d3062e4d2f` |

All three decode. Preserve exact integers and Text, including
the empty name. Compare paths lexicographically by mathematical
ordinal, proper prefix first. A publication path and a restriction
path may spell the same sequence. They name different things.

- In the second root replace [T+1] with [T]. Both restrictions
  now name slot 0 at the same path. Give `invalid-invocation`.
- Exchange any two adjacent publications, outputs, candidates,
  restrictions, retained entries in the first restriction or
  cutoffs. Each change gives `invalid-invocation`. So does
  repeating any entry in one of these sequences.
- Set the first candidate to T, leaving the next two
  unchanged. The selections overlap. Give `invalid-invocation`.
- Exchange Z and A in the first slot. Accept the resulting
  different root. Replace the repeated Z's trust choice alone
  with 02 instead. Give `invalid-invocation`.
- Change the call instruction to B+2. Accept a different item.
  Check it with the original digest and give `address-mismatch`.
  Encode T as a bignum or B with an extra leading zero and give
  `invalid-encoding` before checking any digest.

## 10. Which repeated names can the recipient reject?

Start with E in §2. Replace its slots with two slots of two
components each. Choose each of the four positions independently
from A, A′, B, C in that order. A and B are the original root
components of E. A′ is A with trust choice 09 instead of 07,
still named A. Here C is A renamed C. Keep the pin. The
declared slot count is outside this standalone check.

Replace E's restrictions with just

    [[[0],0,[[0,m,h'03',[]],[1,n,h'04',[]]]]]

For m and n independently choose Text A, empty Text, U+00E9 or
U+0065 U+0301 in that order. Try the four component positions
in slot order, then m, then n, varying n fastest.

- Each root slot needs distinct names. A and A′ cannot
  appear together, even across slots. A and C can. Of 256
  root choices 68 pass these tests.
- Each restriction needs distinct explicit narrowing names.
  Exactly 12 of 16 choices pass. Even a name equal to the
  parent's name passes this check if it differs from the other
  narrowing name. Checking a real change of scope and the
  resulting names requires the bindings.
- Of 4,096 items 816 decode. The other 3,280 give
  `invalid-invocation`. Concatenate the accepted items
  without framing in the stated order. The 141,984 octets
  have SHA-256
  `408d2a116a32ad8c45bc94c4b73977eccf351c01e8a8fd000143afe56f4b06b1`.

Separately, start with E's original slot. Keep A and rename
B to U+FEFF followed by A. Then try U+00E9 and U+0065 U+0301
as the two names. Both roots decode. In each pair the names
are distinct sequences of scalars.

## 11. What did the author sign?

Use [K and J](proofs.md). A simple publication of X by K is
[the assertion for P](program-bytes.md#3-publish-p) with X as
the contents. Recompute the length. For J replace the author
too. Each selection supplies the body's Ref and the expected
pin of X independently. A signature is a separate item.

Use P and Q from [§1](program-bytes.md#1-a-filter-and-its-fork).
W replaces "where" in P with "WHERE". S drops the last octet
of P. E0 is the empty byte string. For DP start with J's
publication of P, set authored, lower and upper to −1, −2
and 3, and give these three pointers in order.

    ["example", [3,"application/cbor",Q], null]
    ["rhizomatic.program", [3,"application/cbor",P], null]
    ["topic", [5,h'52'], "lab"]

Here P and Q in Bytes stand for their complete octets.
[One and Two](handoff.md) are the original handoff programs.
JOne is the committed publication. JTwo is a test body
made by replacing its contents with Two.

| Body | Octets | Ref |
|---|---:|---|
| KP · K publishes P | 223 | `fa632fb79094fad8c6436d994048c21dca35f08f304bba58a346f046072e8681` |
| JP · J publishes P | 223 | `0ef8e884a4aef958ace726b3b66b7d88faff7b140edebdedb3ee973cfd8cd3c2` |
| DP · J publishes P with two other pointers | 384 | `54ae4fddd961ee3eb10b59841bcd73b36ba3b5295d21b10b6771d362edf371b6` |
| KQ · K publishes Q | 228 | `9e53645e79158816e5792a1e3f5cb736fe0fb1911b4057fca22a2770ba57aba7` |
| KW · K publishes W | 223 | `accaacd47360a4c6eaf29eaac83857b183982c79d1709f5d706fd5915f6e458f` |
| KS · K publishes S | 222 | `30ff5eb6d954e945b4f1e9f7e36ce07858a7be4df81781724b024efffc16aee7` |
| KE0 · K publishes E0 | 112 | `226fe2eaa2cb383989ed49912aeb47c9122b5eb1722a5f242bd830d9359f329b` |
| JOne | 4425 | `ff3e561dabd266a26127ab77636188c5c91cafee07be9186030f165b1ab16b7b` |
| JTwo | 4425 | `8d7af7a54395b9b5928b41b36ad29e7b1404c4725b5118d40cea2599d1edc55e` |

All nine admit at their own Refs and contents digests.
DP selects pointer 1. Giving Q's pin for DP fails
`invalid-publication`. S has digest
`2be1ec29ad61e009aef7670d0e3872a867373ffe2c87e538c858e524750d3a93`.
W has the [published digest](program-bytes.md#publication-or-program).
Supply W, S or E0 separately as the root program under
its own digest. W gives `invalid-program` at instructions[0].
S and E0 each give `invalid-encoding` without a site.

Use the [detached proofs](proofs.md) procedure, signing
the message for the named signer and the assertion Ref.
Each proof occupies 167 octets.

| Signer | Body | SHA-256 of proof |
|---|---|---|
| K | KP | `803fede3acdc7fe17cabb67a090aa47e3c63b1b1e3a6dc44da4eae507fdb0175` |
| J | KP | `27190f9fa5a9bd9206fc4c9a32db12c024232d2779aa0b184ab45ff769c99961` |
| J | DP | `0bb747326b36c4ae472830b43d4b926d9c98af99b4c6b2d64ab1050a90fe2ec5` |
| K | KW | `37f7ae33961d6b1a381b034f88c78c0f1a1df079a1966552ef266d3925cef431` |
| J | JOne | `7b5c32a66748e3739ffab70be1ba1d93a0998ce0f915b604e0aa6feb70413c6a` |

All five verify. J on KP is the only co-signature here.
K's proof on KW supports authorship even though W fails.
J's proof on JOne is the committed proof. The edit at
program offset 3633 changes the publication Ref. Checking
the old proof against JTwo gives `address-mismatch`.
J's test key is public. Anyone can make a new proof
for JTwo with it. This check concerns the committed proof.
Selecting JOne with its Ref and Two's pin gives
`invalid-publication`. Selecting JOne with One's pin at
[] while resolving Two and its policy gives `invalid-binding`
at the root. Supplying Two and its policy directly with
no publication succeeds.

Vary KP. Recompute the Ref unless stated. Keep P's pin.

- Omit the designated role by changing it to "example",
  or prepend U+FEFF to it. Replace the media with
  "application/CBOR", the contents with P's raw pin, or
  the target with [6,Ref(KP)] and context "lab". Each body
  is ordinary data and gives `invalid-publication`.
- Append a second pointer of the designated role, either
  identical or with target [0,true] and context null. Try
  both orders. Each gives `invalid-publication`. With the
  original Ref each gives `address-mismatch` first.
- Set context "lab" on the original Bytes pointer, or
  empty its media. Each gives `invalid-body` even with the
  old Ref. Change generation to 3 as well for `unsupported`.
  Now remove the last octet for `invalid-encoding`.
  No admission refusal has a site.

## 12. Two paths to P

Let H be [the parent of P](program-bytes.md#2-a-program-that-calls-the-filter).
Make Branches from H by changing only its import list.
Use H's pin twice and the same interface as before.

    [["p",pin(H),interface], ["other",pin(H),interface]]

The sole call still names p. Branches occupies 278 octets
with pin `9ea56d0d81fab2f8eb9819c503967c360538b27c3eb08c3aaa057f80e32d566f`.
Supply Branches, H and P under their pins. Start with the
arguments, output and other choices of [A](#1-one-answer-three-bound-questions).
Use Branches as root. Select these publications in import
path order. KB and JH are simple publications as in §11.

| Path | Pin | Publication | Body octets | Ref |
|---|---|---|---:|---|
| [] | Branches | KB | 392 | `2043f94f2747f340411e43855e409fff086eefcededbe14582e6943e993fddf4` |
| [0] | H | JH | 308 | `d5060692e00b383ed1586e9b1a160f5311692ea62e0082c8b7e28f48e42a421e` |
| [0,0] | P | KP | 223 | `fa632fb79094fad8c6436d994048c21dca35f08f304bba58a346f046072e8681` |
| [1,0] | P | DP | 384 | `54ae4fddd961ee3eb10b59841bcd73b36ba3b5295d21b10b6771d362edf371b6` |

Path [1] has no selected publication. The path through
other still reaches P and its publication choice still
travels. The four choices reach three programs. Reading
one program once suffices for both paths to it.

| Change | Root invocation octets | SHA-256 |
|---|---:|---|
| As above | 249 | `a2c0d8896a6da66784ae2563b2855550b5bb7bc7ee3f86db6cea4a6e5535d5d7` |
| Exchange KP and DP | 249 | `98d2bef52d0a955b500c7ac097a85c1aced198e66e96a4fa7f324f4fc326c47c` |
| Omit [1,0] | 211 | `f28511d62928a06eac3ea6fc02d047de6b3ed9f7e21a8b82fbb2ad15dc7dc866` |
| Select KP at both leaves | 249 | `76d5ced45f6942fc55b98e5dd8495dfb284bc34333d4c8224cc9f191558de429` |

All four bind. The first publications sequence alone
occupies 150 octets with SHA-256
`653e5375f1afa1e9a18b8f1b649dafa13f73f2339b01eb5817aaabf59872e074`.
In the last case keep KP at both leaves but give [1,0]
a wrong expected Ref. Require `address-mismatch` before
any program lookup, even after admitting those exact
bytes at [0,0].

Vary the first case one way at a time.

- Move DP to [1,1] or [1,0,0], or replace DP with KQ
  and give Q's pin. Each publication admits. Each binding
  fails at the root, even though no call uses other.
- Withhold P from the program table, keeping both KP and
  DP. Refuse `invalid-program` at imports[0]/imports[0].
  The same holds if the caller also gave [1,1] in place
  of [1,0]. Supplying P and Q together under P's pin fails
  at that same site. Supplying two copies of P there works.
- Keep P withheld. Give DP the right Ref and Q's pin.
  Refuse `invalid-publication` before any program lookup.
  Also give KB a wrong Ref. Now `address-mismatch` wins,
  even when the caller lists KB last.
- Start again with the full selection. Give KP a wrong
  Ref at [0,0]. Also select JH at [1] with its correct
  Ref but P's pin. The longer path [0,0] comes first.
  Require `address-mismatch`. Restore KP's Ref and
  require `invalid-publication` at admission.

## 13. Which check decides first?

Use the full table of §12. For each of the four paths in
that order choose a digit independently, last varying
fastest. Keep the three program items fixed throughout.
For a changed body use its own digest as expected Ref
unless the row says otherwise.

| Digit | Choice at this path | Admission |
|---:|---|---|
| 0 | No selection | Skip |
| 1 | Original selection | Pass |
| 2 | KQ with Q's pin | Pass |
| 3 | Original with 32 zero octets as expected Ref | address-mismatch |
| 4 | Append a copy of the designated pointer | invalid-publication |
| 5 | Set the assertion generation to 3 | unsupported |
| 6 | Set the designated pointer's context to "lab" | invalid-body |
| 7 | Drop the last octet of the assertion | invalid-encoding |

The first digit from 3 through 7 decides, even after a 2.
With none, resolve the graph. Any 2 then gives
`invalid-binding` at the root. Otherwise keep exactly the
selections marked 1. Of 4,096 cases each admission fault
wins 803 times. There are 65 binding refusals and 16
successes. In enumeration order concatenate just the
encoded publications sequences of the successful roots,
including the empty sequence. The 1,208 octets have SHA-256
`b11fac86c08e1cb6003f57ca1532f1aaa361b2a088503a8b679279e51f3b7f58`.

## 14. Which parent authorized the same scope?

Use the 121-octet child of §2. Call it Filter. Its simple
publication by K under §11 occupies 234 octets with Ref
`d1edd8c8fc87ab9311200c7a43e0f9f93f83abf81f7fdbd218e3ecb740128058`.

Relay has the following body under [11 §1](../../spec/alg2/11-program-bytes.md).
T is the Set of records with one Bool field ok from §1.
Use Filter's pin and its exact interface, including s.

    parameters    [["z","value",0],["r","relation",T]]
    slots         [["s","indexed"]]
    imports       [["p",pin(Filter),[[["r","relation",T]],[["s","indexed"]],[["keep",T]]]]]
    instructions  [["f",["where",["r"],["field",["row"],"ok"]]],
                   ["c",["call","p",[["r","relation",["f","rows"]]],[["s","s"]],["keep"]]]]
    outputs       [["zulu",T,["r"]],["alpha",T,["r"]],
                   ["late",T,["c","keep"]],["early",T,["c","keep"]]]

Relay occupies 329 octets with pin
`58d6263c4406c1cc5eb01b0cfaa455b779fcd4f93bcfc5cb1ab9f60cb6d16059`.
Select K's publication only at import path [0]. Give z
false and r both rows from §1. Select zulu and designate
alpha. Request Answer at time 0, batch false.

Give s the union (A,(B,A)). Either parent permits C.
Use revision 11 in hex for all three names. Pass C from
position 0 at the call. These are the last two fields.

    slots          [[["A",h'53',h'01',[],[h'54',h'07']],
                     ["B",h'53',h'02',[],[h'54',h'07']]]]
    restrictions   [[[1],0,[[0,"C",h'03',[[1,-1,false]]]]]]

The child would receive exactly the same C from position 1.
Only octet 174, counting from zero, changes from 00 to 01.
Neither choice enters the child under this selection.
The argument flow and the child slot still need permission.
The unused value z and the designation of alpha still travel.

| Start from the first row each time | Root octets | SHA-256 |
|---|---:|---|
| Relay as above | 184 | `895f9aec8391cf0da232419a9bc294f793fddff694debb736d01113bf8cfed3c` |
| Permit C through B at 1 instead | 184 | `e78cdfda5e986789584847f170857f225e5bc6cf79634b44840a0e7ef76b7cbd` |
| Allow batch | 184 | `d799de2286997b64828cce7899035121b5a36be82271a5acb98da9be4a402423` |
| Give z true | 184 | `12a45dc099c069d56bbd6d33b796739af518dcae037a61901232632b819585a4` |
| Ask in history | 184 | `98759da3a068fd0c20d5c99dfd9197a79833ee0e6ddc7323d27e9751eea635e5` |
| Drop the designation | 183 | `7e378d8789510d274401c4fad8229609684377b944157bedd989310d7b8c3d54` |
| Request Replay | 184 | `60ea568ce34beb0e213ee2aeceb337e0434b9237c49e2e60a1840272802897f7` |
| Supply Filter directly without a publication | 147 | `83b1111f195b149366446cfb66a0df26ae2170bef8788ea23b2c0d37e6f277f1` |
| Bind (B,A), still through A, now at 1 | 184 | `730226fd54b3af4fae93773f4183b6f469990a3287d0d5775eba9325156bddf0` |
| Pass s unchanged, omit the restriction | 168 | `a735fcd7e50a54cac0b7e0333f6662b53f0f97c68ae877b78bc265a2a184ef54` |
| Give A the cutoff list [[1,0,true]], keep C as given | 188 | `6fd0cf1d60f4dd514cc927bef0863db4dabbecab7c68a1fc5ffd978ed4094a06` |
| Select early and alpha, designate late and zulu | 186 | `bad054b2d154de1eafc0787879a506d663ca3ed9236d75d3e051fcc371f41205` |

With the cutoff on A, A accepts untimed bodies and C excludes
them. C keeps only [[1,-1,false]]. The extra four octets
belong to the root slot. Appending A's cutoff to C would
change the identity even if the same rows passed.

In the last row the sequences are [1,3] and [0,2].
Changing the order of supply within either selection or
among arguments changes no octet. Giving s (A,B) or
advancing all revisions to 12 also preserves the first row.
Comparing that authorized root with a received second row
leaves the latter unverified. Never take a parent position,
publication or permission from the claim.

Return to the first row for each fault. Require
`invalid-binding` and no root.

- Designate late instead of alpha. The fault is at the
  root even if z is missing. With only z missing the
  fault is at parameters[0].
- Deny disclosure of the argument. The fault is at
  instructions[1], even if the child slot is also denied.
- Deny the derivation through A but allow it through B.
  The fault is at instructions[1]/slots[0]. The caller
  can explicitly choose the second row instead.
- Change only C's revision to 12, or give C A's exact
  scope under its new name. Each fails at that same slot.
  So does an explicit restriction retaining both parents
  unchanged. Giving the restriction path [0] instead
  fails at the root. Instruction 0 is a filter.

## 15. What may Relay designate?

Keep §14's first row except for the following choices.
In output declaration order give each label a digit 0
(absent), 1 (answer) or 2 (candidate). Enumerate the
four digits lexicographically, keeping assignments with
at least one 1. For each assignment enumerate in order
from slowest to fastest changing choice

1. Answer, Candidates, Basis, Replay
2. batch false, true
3. z false, true
4. C through position 0, 1.

Every answer demands r, directly or through f. Only
late or early as an answer demands the call. If either
is designated without a call answer, refuse
`invalid-binding` at the root. There are 3⁴ − 2⁴ = 65 assignments.
Of the nine ways to mark zulu and alpha, five include
an answer. Pair each of those five with any of the three
ways to designate one or both of late and early without
selecting either as an answer. These 15 assignments fail.

Across 2,080 cases there are 480 refusals and 1,600
distinct authorized roots. In enumeration order concatenate
the successful root items with no envelope or separators.
The 296,880 octets have SHA-256
`b009493fe4c7874d024638092475d493cfdb073af012a6b97df7ae778e7cc6b2`.
All 2,080 proposed items, including the 480 with impossible
designations, pass the standalone check. The program gives
the ordinals their meaning.

## 16. Did Echo receive an empty argument?

Fix the examples of [§3](#3-when-a-child-identity-exists) to
these bytes. Take only x from [programs §§2–3](programs.md).
Use the assertion by [K](proofs.md) with authored time and
both validity bounds null and one pointer
`["published",[0,true],null]`. Its Ref is x. Give keys the
one row (x).

Use [11 §§1–3](../../spec/alg2/11-program-bytes.md). Below,
each named program gives the last five arrays in order.
Import(name, X) stands for [name, pin of X, interface of X],
using X's declarations in their original order. Use these
abbreviations throughout §§16–18.

    T = [13,[14,[["ref",6]]]]
    Kp = [["keys","relation",T]]
    A = [["keys","relation",["keys"]]]
    S = [["catalog","indexed"]]
    V = ["field",["row"],"value"]
    Project(n) = ["project",[n,"rows"],["record",[["ref",["field",V,"ref"]]]]]
    B = ["body",["read","catalog","body",["keys"]]]
    R = ["seen",Project("body")]
    M = ["and",["eq",["field",V,"role"],["literal",[2,"published"]]],
               ["eq",["field",V,"target"],["literal",[10,[0,true]]]]]

    Echo
      [["first","relation",T],["second","relation",T]]
      []
      []
      []
      [["kept",T,["first"]]]

    Scan
      Kp
      S
      [Import("echo",Echo)]
      [B,R,["c",["call","echo",[["first","relation",["keys"]],
                                 ["second","relation",["seen","rows"]]],[],["kept"]]]]
      [["original",T,["keys"]],["repeated",T,["c","kept"]]]

    Inspect
      Kp
      S
      []
      [B,R,["pointers",["read","catalog","pointers",["seen","rows"]]],
       ["kept",["where",["pointers","rows"],M]],["marks",Project("kept")]]
      [["present",T,["seen","rows"]],["marked",T,["marks","rows"]]]

    Queue
      Kp
      [["evidence","indexed"]]
      [Import("inspect",Inspect)]
      [["c",["call","inspect",A,[["catalog","evidence"]],["present","marked"]]]]
      [["queue",T,["c","present"]]]

Use direct supply throughout, no candidates, Answer, history,
batch false and no restrictions. Bind the one slot to C,
`["C",h'43',h'01',[],[h'54',h'01']]`. Establish permission and
supply signed coverage for all requests except where withheld.
Use one of three deliveries for body(x).

| State | Revision in hex | Delivery |
|---|---|---|
| 0 | 02 | Withhold the response for x |
| 1 | 01 | Empty store, completed miss |
| 2 | 02 | The store contains x, return its header |

| Item | Octets | SHA-256 |
|---|---:|---|
| Assertion of x | 86 | `5b5e06856d72930334cb15cb350769c43eceb1fbd0caf3cedae6b3e13c790ddc` |
| Echo | 115 | `b0f8890eeaa9a4ca2630df4304190ca969bfacc767d447a730778c1b38a75ea2` |
| Scan | 423 | `36309565ab1993c43672182b35be818179a01fcf8edca1b5a60d18fe263a058f` |
| Inspect | 493 | `64e0b07ecc0988450cb9533cb4f01932de06efea13f9462a257db1e807b54e89` |
| Queue | 312 | `d804d8fe092d33c977d56d22626fd574c21b7b1fa008c470146f6dd70efaf99c` |
| Scan, original alone | 146 | `76aacd80c3e14aaf95c7c5f5aa74b857d0a48850dbd883a10aa8ce81b3ea4077` |
| Scan, repeated alone | 146 | `2e160eaa55557c6601c3d1a9d284cea0d41c9bda1e5a6e764a471c7fb8b95b83` |
| Echo at 2, state 1 | 125 | `6799dc4a63c67b5be158832c2e367a2aaf5f0717e4a87961a728a10970b70e25` |
| Echo at 2, state 2 | 160 | `16194ab71e5fa26fc15d4e1bd39077191c2329485ea2350cc97f9bb96ba3e6d2` |
| Answer for repeated, either success | 99 | `c75e96c6d6182c56c75e97433e95999f8634593c691da3f0656a0f9d86a8a890` |
| Queue, queue selected | 146 | `85d6435e87af0695552d2173f22ad522aa774febd68b797841ec4ba533007eb4` |
| Inspect at 0 | 112 | `1dc9742d84b7b4bbb4a410fd756ca9cf00cdb6c3350e3efc0644a0c2d1e8c978` |
| Answer for queue, state 2 | 96 | `fce2ff75359062f9a0a7f4d01d6a47ae10910a19d2e1a7db903580076c11d48c` |

- Select original alone. Scan asks nothing and enters no call.
- Select repeated alone. Scan has the same root in all three
  states. In 0 it refuses `incomplete` at instructions[0]
  before entering Echo. In 1 and 2 the first argument is
  [T,[[x]]]. The second is [T,[]] in 1 and [T,[[x]]] in 2.
  Both answers contain just (x). Both calls passed a second
  argument even though Echo returned only the first.
- Run Queue in 2. Supply pointers(x) and get (x). Withhold
  just that response and get [the refusal at 0/2](result-bytes.md#2-a-refusal-inside-a-call).
  Both executions enter Inspect with [T,[[x]]]. Instead deny
  the key flow at 0/2. This gives `invalid-binding` there,
  no request and no established root or child.
- Only an authorized local diagnostic can show these entries.
  The semantic refusal carries just the reason and site.

## 17. Whose Echo was it?

Give Pair two sites calling Scan. In the notation of §16
its five arrays are

    Kp
    [["a","indexed"],["b","indexed"]]
    [Import("scan",Scan)]
    [["l",["call","scan",A,[["catalog","a"]],["repeated"]]],
     ["r",["call","scan",A,[["catalog","b"]],["repeated"]]]]
    [["left",T,["l","repeated"]],["right",T,["r","repeated"]]]

Keep §16's choices. Bind a to C and b to D. D has name "D"
and source h'44' with the same boundary, cutoffs and trust
as C. Choose the two delivery states independently. Select
both left and right. A path here lists call instructions.

| Item | Octets | SHA-256 |
|---|---:|---|
| Pair | 388 | `397470c94350e85bcf95d7ef4ef186bfbf7aa0c12170607c2345faaa7b021277` |
| Root | 161 | `47d1080b5fbdcf3e5b2842c1642a156dd0fd5fdb0999f3168bb5b554887bbd09` |
| Scan at [0] | 112 | `00d6a003f21c11489e21119e885f8b20af9d78104c89027403e2ebbbc1e7e106` |
| Echo at [0,2], C in 1 | 125 | `aecae8835d83c3ebf6973e1782071cd9d2fff14297dd2a3b807151e20f1ca6ba` |
| Echo at [0,2], C in 2 | 160 | `aa9f29dae3e4dceab8ec015982cb9464fb3c9f74d5d12a5254308cfe04a766c1` |
| Scan at [1] | 112 | `29629b7127918f3fd30d5bcb38ce7c1d04be52fc03aa60a3199874a653e60ff7` |
| Echo at [1,2], D in 1 | 125 | `ed654fe4d4503865dd44655f4a9bbd102d92c1321cc13a26634f05205c98c3c8` |
| Echo at [1,2], D in 2 | 160 | `5c6a5a94b57b6bf795a205d69b2eae383200ab83b2fd012f727779ec90a32be1` |

- With both bodies supplied, enter [0], [0,2], [1], [1,2]
  in that order. Reversing the supplied answer list changes
  nothing. The Scan items differ only at the instruction.
  Their digests are the parent fields of the two Echo items.
  Only that field differs between those grandchildren.
- With C in 0, enter just [0]. Refuse `incomplete` at 0/0
  without asking D. With C in 2 and D in 0, enter [0],
  [0,2], [1]. Refuse at 1/0. Neither gives any output.
- Instead bind b to C too. With C in 1 or 2, both Scan
  reads use one store answer. All four calls still occur.
  The changed root digest changes all four identities.

## 18. Which calls did the reader enter?

Enumerate Pair afresh in the following order, last choice
varying fastest. Keep the other inputs of §17.

1. Requested level answer, candidates, basis, replay.
2. Bindings of a and b respectively (C,D), (C,C).
3. Selected output ordinals [0], [1], [0,1].
4. State of C from 0 to 2.
5. State of D from 0 to 2, even when unused.

Each binding asks eleven decisions. Ask for execution and
the two root slots, then for each declared site in order
ask for the argument flow to Scan, its slot, its body key
flow and its argument flow to Echo. Denying the last flow
in the right branch refuses at 1/2 even for [0] alone,
before a request and without an identity. Keep this denial
outside the enumeration.

All 216 bindings succeed. Execution succeeds 136 times.
Of the 80 incomplete runs, 48 stop at 0/0 and 32 at 1/0.
There are 264 body reads and 240 answer requests. The
24 reuses occur with both outputs selected, both slots
bound to C and C in 1 or 2.

Concatenate complete items without separators, including
repetitions. Take one root per case. Separately take each
case's calls in entry order, including the prefix up to
a refusal. There are 24 distinct roots and 96 distinct call
items. Of the 448 calls, 264 enter Scan and 184 enter Echo,
92 with each second argument.

| Item | Octets | SHA-256 |
|---|---:|---|
| All roots | 34794 | `ca7b139316e05107f08492305da5ea8849d3ae25e9d0ed44062dc930d7a15604` |
| All entered calls | 55788 | `b4e7259cdded2347e026d382ff065bd4ba03dc0a0ac5c96e463a181f79690be2` |

Check these [portable results](../../spec/alg2/12-result-bytes.md#1-result-content)
from §§16–18 separately. The two Candidates items each
include an empty candidate record. Projecting a Basis or
Replay request's successful observation to Candidates gives
those same bytes for the same outputs. A refusal contains
no root or call, even when the reader entered a child.

| Result | Octets | SHA-256 |
|---|---:|---|
| Scan, incomplete at 0 | 65 | `622ab065d3d6812e5ab92ba9750be7767ffd27e9be85c57a1b1732da4c7c4e98` |
| Pair, incomplete at 0/0 | 80 | `e0125122d57f436d0546ff10f152cca7fab58a443b93c984042f480c5f437d61` |
| Pair, incomplete at 1/0 | 80 | `d67ccdfba224b2fd8bf79da55b0bc1b4b92289ab4e81b8444d23a7bc035eaac6` |
| Queue, invalid-binding at 0/2 | 85 | `0883d658f775f732e0850d0c675cf06096849b27b85719af852285e39c8408c2` |
| Pair, invalid-binding at 1/2 | 85 | `8fc2870370fbb8042b5c39167fa42b4f961329ced6aea719da0455e2ee3367a1` |
| Execution denied, invalid-binding at root | 55 | `bf5a84e4a7d78a343af1c7cbe5c3fa7335c13374297d0c559dfd31070dc50251` |
| Scan, repeated, Candidates | 108 | `d0812224486d0dc88feae5411f41394ff576b77b7bbaac9f86b7df6760b32990` |
| Pair, both, Answer | 149 | `4c60c953c91e97a3d222a2ed2c74680b8027a41bac0d6680661fd43748c12778` |
| Pair, both, Candidates | 158 | `ae04274bf31161f029ea22a7148525be4a6d3d57e6eebfcb34a39e1c2b5a3042` |
