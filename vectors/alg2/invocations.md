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

The last case adds a call at instruction 0 before the filter and updates the pins.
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
| Truncate parent with admissible publication at [0] | invalid-encoding before evaluation |
| At [] give K's publication with a wrong expected Ref, at [0] give it with the right Ref but Q's expected pin | address-mismatch at admission, even if [0] is supplied first |
