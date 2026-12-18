# The identity of an explanation · preview.1

Astra assembled the bytes by hand for [chapter 14](../../spec/alg2/14-basis.md).
Each block is one complete item, in hex with whitespace ignored. Each digest is
SHA-256 over those octets. Assume authority and evidence established unless varied.
Unless varied, every run here requests Basis with no candidates, history and batch false.

## 1. Recover a rejection

Use [invocations A and B](invocations.md#1-one-answer-three-bound-questions) with the
requested level changed from Answer to Basis. Both supply both Boolean rows to P.

**Direct P**, 116 octets.

```text
8c707268697a6f6d617469632e62617369730269707265766965772e315820f8
c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd80
f681820082820d820e8182626f6b008281f481f580808082820e8182646b6565
70820d820e8182626f6b00818181f582820e8080
```

Digest `f4da2457f342c000f00eae822415327214893bd2260e5f9654e5584ad18406ef`.

**P under K's publication**, 152 octets.

```text
8c707268697a6f6d617469632e62617369730269707265766965772e315820f8
c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd81
82805820fa632fb79094fad8c6436d994048c21dca35f08f304bba58a346f046
072e8681f681820082820d820e8182626f6b008281f481f580808082820e8182
646b656570820d820e8182626f6b00818181f582820e8080
```

Digest `455f0de7a8dfd30e833178810e365eff691a3cc275de6a76ed1cde1a40b3340a`.

Recover r from parameter 0. At instruction 0 the predicate fails on (ok = false)
and passes on (ok = true). Keep links to both input rows. Only the true row contributes
to the single output row. Both items project to the same Candidates item and the
[same Answer](result-bytes.md#1-same-result-from-different-programs) with digest
`036b51430082be1757b8602f586b59548664d6f29872bb53435387c9b017aa49`.
Removing the rejected row from the input preserves that Answer and changes Basis.

## 2. A strict read and a probe

Both programs have the following declarations, in [chapter 11 notation](../../spec/alg2/11-program-bytes.md).
Use operation "read" for R and "probe" for U.

    parameters    [["r","relation",[13,[14,[["ref",6]]]]]]
    slots         [["s","indexed"]]
    imports       []
    instructions  [["x",[operation,"s","body",["r"]]],
                   ["y",["project",["x","rows"],["record",[]]]]]
    outputs       [["o",[13,[14,[]]],["y","rows"]]]

**R**, 134 octets.

```text
88727268697a6f6d617469632e70726f6772616d0269707265766965772e3181
8361726872656c6174696f6e820d820e818263726566068182617367696e6465
7865648082826178846472656164617364626f6479816172826179836770726f
6a65637482617864726f777382667265636f7264808183616f820d820e808261
7964726f7773
```

Digest `eb11bb99e8e663d7656dedd8ce996173d9b239b820cfc9fd2d694afc5b4a83b1`.

**U**, 135 octets.

```text
88727268697a6f6d617469632e70726f6772616d0269707265766965772e3181
8361726872656c6174696f6e820d820e818263726566068182617367696e6465
7865648082826178846570726f6265617364626f647981617282617983677072
6f6a65637482617864726f777382667265636f7264808183616f820d820e8082
617964726f7773
```

Digest `eded0cae1908ef1dd3cc936a989ef17034b39aaf8a7141fb4bc1ff185b39be81`.

Use [the body key of q](receipts.md#1-question) as the sole row of r. The only
component of s is named L, source 53, boundary 50 (hex), no cutoffs. No publication
selected. Both [J and K](proofs.md) are accepted issuers. J is established silent,
K spoke, qualification unknown. Here J is an issuer in its own right. That differs
from acting as the observer of K. Use separate consistent snapshots for each variant.
Only the key, source, boundary and clock come from the request example.

**S · R with a covered miss**, 376 octets. Carry the type and payload of
[E](typed-bytes.md#3-the-body-index) in an embedded pair. x.rows is empty. The
projection gives o = ∅. Its field payload is 80.

```text
8c707268697a6f6d617469632e62617369730269707265766965772e315820eb
11bb99e8e663d7656dedd8ce996173d9b239b820cfc9fd2d694afc5b4a83b180
f681820082820d820e8182637265660681815820e37208280cc02adb1b4aa5bb
87ed817ea8e0b5ca18a2f5e8f42c897c36502655818184614c41534150808081
86614c64626f647982820e81826372656606815820e37208280cc02adb1b4aa5
bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655828258203d4017c3e84389
5a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660cf4825820d75a98
0182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511af50282
820d820e8282636b6579820e81826372656606826576616c7565820e87826661
7574686f72078268617574686f726564820b04826a67656e65726174696f6e01
82656c6f776572820b04826770726f66696c6502826372656606826575707065
72820b048082820e8182616f820d820e80818082820e8080
```

Digest `6fe975fd5f198342307035fc62776d46d174c8376b0f204405b133621ae28844`.

If the caller instead accepts only K, the issuer sequence becomes [[K,true]].
S loses 36 octets, giving 340 octets with digest
`b7697eb15453406b3dcbda7b348794470e386273ed9d25497b45f9812348606d`.
The result stays fixed. If J remains accepted but the evidence of silence is lost,
repeating the run refuses incomplete at instructions[0]. It cannot yield the smaller item.

**T · U with unavailability**, 276 octets. The response is null. x.rows has one
probe row for L with the key of q, disposition unavailable and qualification unknown.
Projecting it gives o = {()}, a set containing one empty record. Its field payload is 81 80.

```text
8c707268697a6f6d617469632e62617369730269707265766965772e315820ed
ed0cae1908ef1dd3cc936a989ef17034b39aaf8a7141fb4bc1ff185b39be8180
f681820082820d820e8182637265660681815820e37208280cc02adb1b4aa5bb
87ed817ea8e0b5ca18a2f5e8f42c897c36502655818184614c41534150808081
86614c64626f647982820e81826372656606815820e37208280cc02adb1b4aa5
bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655828258203d4017c3e84389
5a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660cf4825820d75a98
0182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511af502f6
82820e8182616f820d820e8081818082820e8080
```

Digest `ca3f1aae357928a1fc11ef52f433a0e0169f767e7e8abfcf0cb23b4ca84b1bea`.

**V · U with a complete report**, 309 octets. Carry the response digest of E only.

```text
8c707268697a6f6d617469632e62617369730269707265766965772e315820ed
ed0cae1908ef1dd3cc936a989ef17034b39aaf8a7141fb4bc1ff185b39be8180
f681820082820d820e8182637265660681815820e37208280cc02adb1b4aa5bb
87ed817ea8e0b5ca18a2f5e8f42c897c36502655818184614c41534150808081
86614c64626f647982820e81826372656606815820e37208280cc02adb1b4aa5
bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655828258203d4017c3e84389
5a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660cf4825820d75a98
0182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511af50258
20aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb19
4882820e8182616f820d820e8081818082820e8080
```

Digest `bf40fc94beeb63bd28e67bac7820a3791ed85417639f25b4f923194301eff698`.

T and V return the same row in o. The inputs to that projection differ. Neither
probe establishes that the reader possesses the rows needed for a strict read.
V and S agree on the commitment and qualification. Only S requires
the actual typed empty response. A reader cannot substitute V's commitment in S.

## 3. Reuse without losing dependencies

- Modify R to probe first and strictly read the same input second. Export both
  relations directly and select both. With K reporting E and the rows supplied,
  keep **one** table entry as in S. Recover two uses at separate instructions.
  The probe produces one row and the read produces zero. Select the probe alone
  and the entry now carries only the digest, even with E in a local cache.
- Call R twice through the same import with identical arguments and bindings.
  Select both results. Recover separate sites and two completed misses from one
  entry. Give the second call a different component name through a second root
  slot at identical coordinates. Require two entries. A contribution cannot move
  from one name to the other without changing the graph.
- Use the [restricted parent E](invocations.md#2-pass-one-narrowed-source) at Basis.
  Retain the restriction at [0] and both root components, with no trust coordinates
  and no requests. Change only the trust choice for B and its descendant C.
  Invocation changes, Basis stays fixed. If the parent instead exports r directly
  and the call is unused, omit that restriction. Under this modified parent,
  changing only the unused restriction preserves Basis.
- Use the [parameter cases](observations.md#4-evidence-that-only-a-stronger-observation-can-see).
  Record limit even when on is false. Omit it when only an undemanded instruction
  uses it. In the [Echo example](invocations.md#3-when-a-child-identity-exists)
  the caller must still reconstruct the second argument at the entered call.
- Supply two entries with names "aa" and "z" in a union declared z first. Keep
  slot order z, aa and table order aa, z. For one name and index incoming, the
  key with just target has a one-field record schema. A key with context and
  target has two fields. Their encoded pairs first differ at 81 versus 82 in
  the field list, so the one-field key comes first regardless of Target values.

## 4. Decoding versus establishing the claim

Each change is independent. Repair array lengths after structural edits. Raw octet
edits make no other change. Assume no expected digest unless specified.

| Change | Standalone result |
|---|---|
| Append raw f6 to S | invalid-encoding |
| Set generation to 3 in T and delete the final raw 80 | invalid-encoding |
| Set generation to 3 and remove the issuers in T | unsupported |
| Duplicate parameter ordinal 0 in S | invalid-basis |
| Duplicate the table entry in T | invalid-basis |
| Reverse the issuers in S or give both false | invalid-basis |
| Replace unknown with integer 3 in T | invalid-basis |
| In S replace the response with the pair for o's empty set of empty records | invalid-basis |
| Give V a digest field of 31 octets | invalid-basis |
| Check T with the expected Basis digest of V | address-mismatch |
| Remove the table entry from S | Decodes, calculation lacks a demand's response |
| Substitute V's response field in S | Decodes, strict use requires rows |
| Substitute S's response field in V | Decodes, probe alone cannot justify the rows |
| Change S's o to one empty record | Decodes, projection from zero rows cannot produce it |
| Copy S's entry to a second name M, after L, with no corresponding slot | Decodes, spurious demand |
| Retain S but withhold all receipt proofs | Same item, calculation still checks, run unverified |

## 5. Conditions for a calculation

Fable proposed these cases. Astra independently reproduced the four digests.

For F start with S. In place of E use [H](typed-bytes.md#3-the-body-index) with
just the row's attached key changed to the Ref of body B. Keep the request for A
and the Header of A. Change o to {()}. F occupies 498 octets, digest
`5856b757b49e0953893cfac0021c58ffac352eb14ae2a0c21dbffa91fc1f07d3`.

| Decodable item | Result |
|---|---|
| F | Calculation fails even though the projection agrees. The row does not answer the request. |
| A correction inspects sourceHeader and the header slot supplies two unequal Headers at one Ref across components | Calculation fails. There is no single Header. |
| Two demanded calls narrow to C at different boundaries | Calculation fails. C has conflicting meanings. |
| Run U with two distinct keys in r and two unavailable entries for L with qualifications 0 and 2 | Calculation passes with o = {()}. Verification fails on inconsistent inventory qualifications. |

For a direct export keep P's parameter r and type T, no slots, imports or instructions.
The sole output is ["keep", T, ["r"]]. The program occupies 77 octets with pin
`de327d8f8290231eea2d7e6fa87205d2af580f420c783423cb66738e07715183`.
Use §1's direct input. Both rows survive. Parameter 0 is demanded through keep.
The 118-octet Basis has digest
`b5c916388cc20e17839d9cb2d455d056c59d9d9d99d9e3bc08812b8167d4e05d`.
Replacing arguments with [] gives 100 octets and digest
`bd89dd6d00e25def6a1915589a64d4c017c659dc39c6b234ce628746334e441b`.
It decodes but the calculation lacks r.

## 6. Which empty answer would be missing?

Sections 6–8 concern received claims. Assume no program,
authority or evidence check unless explicitly given.

Take member 52, counting from zero, of the [withdrawal file](handoff/withdrawal.cbor).
Read just its bytes. [One at Withdraw](handoff.md#4-what-must-travel)
carries arguments 0, 1 and 2. The four slots name R, E, M and
then M followed by A. The table groups requests by A, E, M, R,
with 6, 1, 11 and 3 entries respectively. Each has one speaking
issuer and qualification 1. All 21 responses are pairs. They
contain 16 rows in total, including four proofs.

Number entries from zero in table order. Entries 0–5, 11 and 12
have empty sets. Entries 2, 3, 4, 11 and 12 share the same
response digest
`a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768`.
Only 4 answers A's incoming negates at n. The others answer
different questions even though their empty relations agree.

Concatenate without extra framing, in table order.

| Contents | Octets | SHA-256 |
|---|---:|---|
| The 21 entry arrays | 6589 | `1250e216d3568741528c67c999257ba0ff011bc268f998f2998b9ed56599164a` |
| The 21 standalone response values | 5032 | `2b9588b4738e9fb6410f09c635c6eead1f0f59e445d742953c6cf5b07d15b610` |
| Their 21 raw digests | 672 | `49c8ba40c44852e4fc9dfeece501f3b83b5e7296a29aeb110aa0812cf0ef1d6b` |

Make each change separately, updating array lengths. Check
each item with its own digest. All decode. Each projects to the
same [Candidates with a only and Answer with x](handoff.md#3-what-changed)
as the original. None matches the original Basis digest.

| Change | Octets | SHA-256 |
|---|---:|---|
| Remove entry 4 | 7279 | `24741c7646620f66047b9dcd74a14811bb81afa91e3ed2ef08780bef8844f78f` |
| Replace just its response by the 32-octet digest above | 7428 | `e6c95d1b32913abc112f1d1fed43ce118dfca9f9bce2011ade9af4a810851772` |
| In entry 20, R's proof, flip the low bit of the last octet of the 167-octet Bytes contents | 7480 | `ad4799d131f45351246b320ebf3884e035bfcad8e198982f9321df8e9f957cc9` |

The first two changes leave a strict demand without its rows.
A recipient checking the calculation must reject both. The last
change leaves a typed Bytes value. Checking that signature needs
the body and evidence. A standalone reader never authenticates it.

With Start supplied independently, the loss report verifies
against the Candidates extracted from any of the four items.
Omit Start and each comparison stays unverified. The report
compares the two results. It makes no commitment to these
request tables.

## 7. Three different orders

These are standalone claims. Do not assume they came from R.
Start with S of §2. In the sole slot replace L by two copies
of its projected component named `z` then `aa`. Replace the
whole table as follows. Use S's issuer list and qualification
at every entry. Supply the empty strict response for each
[index and exact key schema](../../spec/alg2/04-coverage.md#2-the-exact-question).

Use the following entries for `aa`, in order. Literal strings
inside a Target here mean the Text variant. For an incoming
key use target "z" except where changed.

| Position | Index | Key |
|---|---|---|
| 0 | all | Empty record |
| 1 | author | author K of §2 |
| 2 | body | S's key |
| 3 | incoming | target alone |
| 4 | incoming | target alone, "aa" |
| 5 | incoming | role "r" and target |
| 6 | incoming | context None and target |
| 7 | incoming | context Some("c") and target |
| 8 | incoming | context None, role "r" and target |
| 9 | location | locator "l" and scheme "s" |
| 10 | pointers | S's key |
| 11 | proof | S's key |

Append position 12 for `z`, identical to 2 except for the name.
Keep the declaration order of components. Compare request names
and indexes in Text order. Compare the complete encoded key
pairs as unsigned octets. Thus 3 precedes 4 (`61` before `62`),
and 5 precedes 6 (`64` before `67` in the first field name).
In a typed set of those two targets "aa" would precede "z".
The pairs at 3 and 4 differ but their response digests agree.
The responses at 5 and 6 have different types and digests.

The **Mixed** item occupies 2,845 octets with digest
`ddaf56133f9ee8138ca961d973139916b818c01444b9ea6f631d2c87ee8f1df9`.
The 13 raw response digests concatenate to 416 octets with SHA-256
`6034484f832983f24713a4e96da4d96737b1f0f087c8c849c1e6ee3117524d01`.
Swap any two adjacent entries or copy the response at 5 over 6.
Each gives `invalid-basis`. Swapping the two components instead
decodes and changes the Basis.

For **Wide**, let N = 2⁵³ + 1, M = 2⁶⁴. Change Mixed as follows.

- Select §1's publication Ref at each of [], [N] and [N,M].
  Set at to −M−1.
- Replace the arguments with S's original pair at ordinal N
  and the Boolean pair [0,false] at ordinal M.
- Append a second slot holding just the same `z` component.
- Use these two restrictions, with h'50' a one-octet Bstr.

```text
[[[N],   0, [[0],[M,"C",h'50',[[1,-M-1,false],[1,-M-1,true]]]]],
 [[N,M], 0, [[0]]]]
```

Wide decodes in 3,110 octets with digest
`1e3c0a5eef8fd9201e38dd488fa2c3743ded21708fe2848610329f5f28ad2cd6`.
The item cannot establish that the indicated slots or parameters
exist. Change just the second slot's boundary to h'51' and get
`invalid-basis`. Change just C to `z` and the claim still decodes.
Both Mixed and Wide project to S's results.

## 8. Which pairs of requests can travel together?

Use S with the request table replaced. Vary these five choices
in the given order, last fastest. Keep the slot as it was.
Neither name resolution nor a program check enters this exercise.

1. First triple. Use the six combinations of name "", "aa", "z"
   in that order and, within each name, the incoming key at
   §7 position 3 then 4. Give it S's issuer list, qualification
   2 and null response.
2. Second triple. Use the same six choices independently.
3. Second issuer list. Let J− denote [J,false] and J+ denote
   [J,true], likewise for K. Use [], [K−], [K+], [J−,K−],
   [J−,K+], [J+,K−], [J+,K+], [K+,J−], [K−,K+].
4. Second qualification. Use 0, 1, 2, 3, false.
5. Second response. Use null, D, the embedded pair for Z,
   the first 31 octets of D, the embedded pair for E of §2,
   false. Z is the empty response at §7 position 3. Its
   standalone value has 107 octets and digest D =
   `7e5349b80f754488ebb19392de999191b6b47de06bf561f6667465688e69aeff`.

Of 9,720 items, 15 ordered pairs of triples × 4 issuer lists
× 3 qualifications × 3 response forms give 540 that decode.
The other 9,180 give `invalid-basis`. Concatenate the accepted
items without framing in enumeration order. The 208,440 octets
have SHA-256
`e1ef648afd26031cde8e2af3599d7704612d01b716620cc8f15cd89781dc9358`.

## 9. Which arguments belong to the explanation?

For §§9–12 produce a Basis from one authorized success.
Use [chapter 14 §§1–2](../../spec/alg2/14-basis.md).
Each digest below covers one complete Basis unless stated otherwise.
Read the item independently and compare both projections with the
program's results. A refusal supplies no Basis.

Take the [conditional example](observations.md#4-evidence-that-only-a-stronger-observation-can-see).
Call the program Gate. In [chapter 11](../../spec/alg2/11-program-bytes.md)
notation its last five arrays are

    A = [13,[14,[["n",1]]]]
    [["on","value",0],["a","relation",A],["limit","value",1]]
    []
    []
    [["f",["where",["a"],["if",["param","on"],
                         ["gt",["field",["row"],"n"],["param","limit"]],
                         ["literal",[0,true]]]]]]
    [["kept",A,["f","rows"]],["input",A,["a"]]]

Gate has 194 octets and pin
`3fbab351b658f1a1f9786303bd44b9cab35bcc31a8903dbabb4bf483e9dca485`.

Use direct supply, history, batch false, Basis and no candidates.
Select just the stated label. Supply each Number as an integer
over 1. In rows 1–4 the comparison never runs. Each Basis
still includes limit. In row 5 keep just argument 1, even
though the caller supplied all three. In the last two rows
the row passes at 5 and fails at 6.

| Select, on, a, limit | Octets | SHA-256 |
|---|---:|---|
| kept, false, {(6)}, 5 | 128 | `5818e515c614cda78d98dbe1e03bf550060cd50cc084e502494fa8bfe9aa5253` |
| kept, false, {(6)}, 6 | 128 | `19d3cbdd057f45397ebb8366a548b40fbcff6b280c615eef381dee2b3e9a8734` |
| kept, true, ∅, 5 | 120 | `7c05b6379d8fd26240bd89ea3114ac6bb81af257729dee1552d982a95ec59865` |
| kept, true, ∅, 6 | 120 | `065e43e44f5a4fab536874e2be4068385a70a30c56e8cc0598317133783b0ba6` |
| input, true, {(6)}, 5 or 6 | 117 | `bcb196def0d4862fdb1cecc16b1f427700e76acfd57546d56b228b440a713425` |
| kept, true, {(6)}, 5 | 128 | `67d53431ff6c994c58a508fbb84e0ba260243f4eb836efaafbef3bc0e989c1de` |
| kept, true, {(6)}, 6 | 124 | `f03b7a95d8a4337d079ca205880d5aabba0572bf4eb89d6d0bb8441dbf175307` |

Use [Relay](invocations.md#14-which-parent-authorized-the-same-scope)
with the [four digits](invocations.md#15-what-may-relay-designate).
Take only Basis and Replay, keeping all other choices and
the enumeration order. Keep parameter 1, both root components
and K's publication at [0] every time. Omit parameter 0.
Keep the restriction at [1] only when the call runs.
The restriction names the chosen parent even though Filter
makes no request. No request table here has any entries.

| Digits and parent position | Octets | SHA-256 |
|---|---:|---|
| 1200, either | 194 | `9968e5ddc5148e2b1eda97bb42399c6cf26434eba2aee939915317848cc44a4e` |
| 2121, 0 | 249 | `5642b6b590ffad5407297e4cb162493726594319ab1321dbb4cc105579977ebb` |
| 2121, 1 | 249 | `b809647b190aa6366dac3427691e596cda5b46d2d342a3c70960687991eb4699` |

Of 1,040 attempts, 240 refuse at the root. Five valid assignments
leave the call idle. Each gives one Basis across the sixteen
choices of level, batch, z and parent. The other 45 each give
two. Concatenate the 800 successes including repetitions,
without separators.

| Items | Octets | SHA-256 |
|---|---:|---|
| 95 distinct Bases among 800 | 178,176 | `a20241004821bd11a696c01e0da318f1353231f31164a71b038bc0f2878e8e5e` |

Use [Window](program-bytes.md#11-which-keys-may-reach-a-narrower-store)
with [the root choices of invocations §8](invocations.md#8-whose-parent-authorized-d).
Keep Replay and no candidates. Change only the selected outputs.
Use K as sole issuer with qualification 1. D narrows M to
boundary 03. D appears in no root slot.

| Window selection | Entries | Octets | SHA-256 |
|---|---:|---:|---|
| Both | 6 | 2336 | `c5a37b72b67ff1a62cb57adeba717f6efadd4fd3237e6bab2663675c48776ca6` |
| limited alone | 6 | 1983 | `7e9b29d1fbd98e56756f81d29c45da1cd4d8c8148658a5ef2ced6f827d3ef357` |
| original alone | 4 | 1566 | `4a27c2b73b3ad4319705f4664a16d28ff5e6e2cc14f70bf8ea02c79368f012c1` |

When the call runs, keep all three restrictions, including
the unchanged M retained at position 1 of catalog. Order the
six body entries by A, D, M and within each name by b, n.
D answers with a miss at b and a hit at n. The three uses
of that hit at 2/0/2, 2/1/0 and 2/1/2 reach one table
entry at position 3 through two derivations of D.
With original alone keep the four entries for A and M.
All three restrictions stay in the invocation and none
travels in the Basis.

## 10. Did both calls need an answer?

Use [Pair](invocations.md#17-whose-echo-was-it) and the
[enumeration](invocations.md#18-which-calls-did-the-reader-enter)
restricted to Basis and Replay. Accept just K as issuer with
J observing the one complete receipt, token byte 01 and
qualification 1. In state 0 keep that coverage for state 2
but withhold the actual response. Use the same evidence for
both uses of a shared request.

Both root slots travel, even for left alone. Every success
keeps keys at ordinal 0. Echo's second argument follows from
the body read. No child argument travels separately.
With both outputs selected, a completed miss still explains
a call. C and D in state 1 supply two identical empty sets.
Using C twice gives one entry with two uses instead.

| Slots and states, both outputs | Octets | SHA-256 |
|---|---:|---|
| C 1, D 1 | 640 | `9eeeec59e1838895677de94cbf2e15f6574b812c0d8fee5dc092a2251bdfd367` |
| C 2, D 1 | 761 | `a69e0fb5541a88e754b778c55b42de5a3e5982794affeb1add65ad8bfca033af` |
| C 2, D 2 | 882 | `4a94865b9bd9531f0954c80432affff3e1178295b1de8a1023c736aeaa3bf8d1` |
| C twice in 1 | 447 | `7713a2e4fee9085c48930535d8c6441b5747150981ba80d8c7977bf729a5f4ea` |
| C twice in 2 | 568 | `701c0a06b07042dc72b559b9d57c14d00e16f3811a2eab83c8251b6dccb8b8b7` |

Of 108 runs, 24 refuse at 0/0 and 16 at 1/0. Of 68 successes,
60 have one entry and eight have two. These 76 entries serve
88 reads. In enumeration order concatenate all successful items,
including repetitions and without separators.

| Items | Octets | SHA-256 |
|---|---:|---|
| 14 distinct Bases among 68 | 33,970 | `e032c653514ae8cad60c542d9745c3a47716db1ce721ff7ecc6b6a3c75c697e1` |

## 11. What returned with the second mapping?

Run [One and Two](handoff.md#2-run-each-rule) at all three
snapshots. Select verdicts and designate support. Keep Replay
and the publication choices from the handoff. Use
[the order of execution](program-bytes.md#13-which-withdrawal-changed-the-alert)
for the two readers' identical questions at each snapshot.
One at Withdraw must reproduce member 52 byte for byte.

| Reader and snapshot | Octets | SHA-256 |
|---|---:|---|
| One at Start | 5806 | `34844949d673415efa71b63d7ad77590c7ff104eb8c71eef649551537022f90c` |
| One at Withdraw | 7480 | `d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca` |
| One at Restore | 9244 | `984b17c7c0fa4928c5b3bc9d1d2a8741ad4658e305517722471b528f1ec1ed81` |
| Two at Start | 5770 | `529981f643925590e8a03bc55662a201e5cd975475986db834c39b65b780e51d` |
| Two at Withdraw | 7196 | `913e5a628fbcdca77b8ee34fa509cbffb367e445e5a57fa0e795997460de2c57` |
| Two at Restore | 9208 | `8a28b96b6f3f8c2a96b9bf64042813e585c876c6877c15c42704ff8e429fdce9` |

Start and Restore agree at Candidates. At Restore the
archive supplies m at n and the table includes the questions
about m. To reproduce the counts from [§6](#6-which-empty-answer-would-be-missing),
at Start remove entries 0, 1, 4, 5, 9, 12 and 17 of Withdraw
and empty the response at 10. At Restore instead change 4
to the hit, insert questions 21–26 and sort the whole table.
Concatenate just the entry arrays without the table head.

| Snapshot, entries, rows, empty responses | Octets | SHA-256 |
|---|---:|---|
| Start, 14, 13, 4 | 4774 | `01f74884b2c612b5e57c2cd6bddcf4dc4d9e4846efbb8bb5caa5c2c3d4b38d69` |
| Withdraw, 21, 16, 8 | 6589 | `1250e216d3568741528c67c999257ba0ff011bc268f998f2998b9ed56599164a` |
| Restore, 27, 19, 11 | 8211 | `b6a0b94697fd3bf57242b2babc7a2522bd3fc2d00fbca886d66eb3f151a9e8e3` |

For each distinct entry in order of first use at Withdraw,
these are the zero-based positions in the portable table.

    18 20 19 6 13 14 7 8 15 16 10 2 9 1 17 5 0 11 3 12 4

Table position 7 is run entry 6. It answers both the read
of b in M at 18 and the target lookup at 24. Position 4 corresponds to question 17,
the last new entry. Withhold just that response and require
`incomplete` at instructions[24] under either policy.

## 12. Which two empty answers did Loose need?

Use [Connect and Loose](observations.md#8-same-answer-and-count-different-tool-records)
with the [root choices](invocations.md#7-same-count-different-questions).
Include Connect at 01 as a control. Use [the tool evidence](two-tools.md#1-who-published-what)
for each question. Keep the tools in order E then S.
Select answer and designate contributors. Keep all three
arguments. No publication or restriction travels.

| Run, entries, rows, empty responses | Octets | SHA-256 |
|---|---:|---|
| Connect 01, 21, 24, 9 | 6827 | `3101311e6c12da2a21e8784b9e1a9765c12ac9dcd77eebe3fba20caea847950e` |
| Connect 05, 25, 31, 10 | 8505 | `830dfa76a8f8cd0052c60ec53919ba5a8a73e05f5ba7f44686118ec8a9ed7df1` |
| Loose 01, 23, 24, 11 | 7319 | `74f323b845e8a939c6f3d8e9caf06ebaa07b3dc0f55d216f56b5358c7cc71438` |

Starting with Connect at 01, Loose adds I(b) in E and S
at table positions 10 and 17 respectively. Drop just those
two entries from Loose. The remaining entry arrays equal
Connect's at 01, byte for byte. Neither missing response
can be inferred from the other. Withhold either one alone
and require `incomplete` at instructions[37] for Loose.
Connect at 05 instead adds four questions about p and
changes the destination response. Its Answer equals Loose's
at 01. Its contributors and its Basis differ.

## 13. Can these arguments belong to this selection?

For §§13–16 assume permission to examine the item and the exact
program closure. Start from a received Basis at its own digest.
Check the prerequisites of [14 §3](../../spec/alg2/14-basis.md#3-recovering-the-graph)
before evaluating expressions or deriving any keys.

- Match the pin, follow each publication path and recover both
  selections and their types. Mark demands from the answers.
  Check the candidate operands, sparse arguments, root slots
  and restrictions. Recover each demanded instance's slots.
- Resolve each table name against the projected components.
  The programs here have only strict reads, so require rows
  for every supplied entry. Check each row's attached key,
  the constraints of its index and global Header agreement.
- A failure already defeats the calculation. Passing these
  tests leaves the actual use of entries, missing requests,
  computed rows and results to be checked. For the counts below
  apply only the tests above, even where another error is obvious.
  These are intermediate facts about the examples. They give
  no new wire result, permission or evidence of a prior run.

Use [Gate and Relay](#9-which-arguments-belong-to-the-explanation).
Every Gate row passes. From row 1 or 3 remove argument 2.
The missing limit defeats the check even though no comparison
runs. From row 5 remove argument 1 or add the correct argument 0.
Both fail. Instead keep row 5 unchanged except for an empty
`input` result of its declared type. This passes the prerequisites
and fails when the recipient compares the actual result.

For Relay use [the four digits](invocations.md#15-what-may-relay-designate).
Build claims directly, including impossible designations.
Take the 65 assignments in the same order. Give zulu and alpha
both rows and late and early just the true row, whenever present.
Keep the projected slot (A,B), time 0 and empty table. For each
assignment vary, from slowest to fastest

1. no arguments, z alone, r alone, both. Keep their original
   ordinals 0 and 1. Use false and both rows.
2. no restriction, C through 0, C through 1, explicit retention
   of both parents as `[[0],[1]]`. Use call path [1], slot 0,
   and [C's complete scope](invocations.md#14-which-parent-authorized-the-same-scope).
3. K's Filter publication at import path [0], then the same
   Ref at [1].

All 2,080 decode. Only r alone and import path [0] can pass.
Of 65 assignments, 15 designate a call result without demanding
the call. Five leave it idle and allow only the absent restriction.
The other 45 each allow all but the explicit unchanged binding.
In those 135 items follow instruction 1 to Filter and its
instruction 0. The argument comes from Relay's instruction 0.
A missing restriction passes A and B unchanged. Either derivation
of C gives the same child scope but preserves its own parent link.

Concatenate whole items without separators in enumeration
order, first for all claims and separately for those passing
the prerequisites. Use the same convention for §§14–15.

| Relay claims | Octets | SHA-256 |
|---|---:|---|
| All 2,080 | 442584 | `b5c13a88a53197fba2cefa0635354802a13e687e802aba483e2f3066b25f1a2c` |
| Passing 140 | 30834 | `db0d00a7a29b652cb83e83e7533117308d597d0410a514571a5457cc8e8e62a4` |

## 14. Where did D come from?

Use the three [Window items](#9-which-arguments-belong-to-the-explanation)
in table order. Keep the answers, arguments, slots and request
entries of each. Replace just the restrictions. Take the following
choices from slowest to fastest. An absent choice contributes no
restriction. Use an empty cutoff list in every narrowing.

1. At [2] slot 2, omit, retain just 0, retain just 1.
2. At [2] slot 3, omit, narrow 0 to D, narrow 1 to D.
   Always use boundary 03 in hex.
3. At [2,1] slot 1, omit, then narrow to D from position
   0 with boundaries 03, 04, 01 in turn, then from position
   1 with the same three boundaries in that order.

All 189 decode. With original alone only the choice
omitting all three restrictions passes. With either selection
that needs limited, recover Parent at 2
and Compare at 2/0 and 2/1. Both child slots at 2/1 are
mapped before applying its own restriction. The available
positions in maps are (A,M), (A) or (M). In particular,
0 need not mean A. Boundary 01 changes no scope. D must
exist for its table entries. If both narrowings appear,
D must inherit the same source and have the same boundary.
There are six ways with only the second restriction, eight
with only the third and four with both, per active selection.
Here “only” counts the two narrowings. Slot 2 may still
have a retained subsequence.

| Window claims | Octets | SHA-256 |
|---|---:|---|
| All 189 | 371223 | `2e92cdd4cebe1036803280a8b0bca8c2331a5c96059c52035544048d6b910f3c` |
| Passing 37 | 78848 | `3079b1f3e2d4ed1c7f7e465bb2108c39ce9b81121b34f06d9dd0210095dc7c86` |

In the unedited item for both outputs, trace D at 2/1 in
look through changes to catalog position 1. Trace D in
check through maps position 0 to catalog position 1.
Remove just the maps restriction. The last narrowing now
inherits A's source. Change its parent to 1 to restore
agreement. These checks establish no right to narrow a slot.

## 15. Does each row answer its own question?

Start with [S](#2-a-strict-read-and-a-probe). Add M after L in
its one slot, copying L's coordinates. Give both names a copy
of the request under their own name. Set o to the empty set
if both miss and to {()} otherwise. Vary L then M, M faster,
using these five responses in order.

1. E, the miss.
2. [H](typed-bytes.md#3-the-body-index), the hit.
3. H with only the Header's author changed from K to J of §2.
4. H with only the row's attached key Ref replaced by 32 zero octets.
5. H with only the Header's ref replaced by 32 zero octets.

All 25 decode. The last two choices each fail on one row.
Of the other nine pairs, the two mixing different Headers
fail. The same altered Header on both sides passes this
check. A recipient cannot infer the actual author from this
agreement. A miss under one name and a hit under the other
also pass here. Leave implied rows and coverage consistency
to verification against a run.

| Header claims | Octets | SHA-256 |
|---|---:|---|
| All 25 | 20189 | `932ba2efe63e17a6e704421ad507a18cd813ffe88d5208bfe935185cc2576d20` |
| Passing 7 | 5265 | `08da704c2936282e61385a4f03ce7f38e813d050ba2c1d5d8002b833ab7b920a` |

Outside the grid, start with the [462-octet hit](replay.md#2-one-covered-read).
Change only the Header generation to Number(3). The Basis
envelope still has generation 2. This passes the row check
at 462 octets, digest
`47baf2189a6a75f418a01bacc6aaedb0de77558187cceaa32cf8079aacebab83`.
The Header still answers the key. It could never come from
an accepted preview.1 body.

Return to S with L alone. Replace the entry's index by
incoming and supply a new key and the exact response type
for that key. Give one row with that same attached key.
Use a Pointer with ref of 32 zero octets and position 0
over 1. Both targets are External with scheme "s" and
locator "l". Vary from slowest to fastest

1. key context omitted, None, Some(""), Some("c")
2. key role omitted, "r", "R"
3. key target version "0", "1"
4. Pointer context None, Some(""), Some("c")
5. Pointer role "r", "R"
6. Pointer target version "0", "1".

All 288 decode. Exactly 6 context pairs, 4 role pairs and
2 version pairs match. All 48 passing items still fail the
full calculation. R asks for body, never incoming.
In 32 of the 48 the Pointer gives an External target a
context. No [authored body](../../spec/alg2/01-values.md#2-authored-bodies)
can carry such a Pointer. The row check does not test that.

| Incoming claims | Octets | SHA-256 |
|---|---:|---|
| All 288 | 122976 | `ff103dc420dda1546c7d24bab7eae18d57dbb4a5441995052ddad6a58053aec9` |
| Passing 48 | 20016 | `b7b723beb8ef6b423b5326b3ee2dfbe4dcaf8a9c431d5a429f51aed839a3d71d` |

As controls on this row check use location instead, with
scheme "s" and locator "l". Both versions match. Changing
either string on one side or replacing the Pointer target
by Text fails. For pointers require the containing Ref,
for proof the row's Ref and for author the Header's author.
For all use the empty key. Require one Header per Ref where
present across body, author and all together. No batch
program or permission follows from a row check.

## 16. Which change needs the calculation?

Use [member 52 and the three changes](#6-which-empty-answer-would-be-missing)
with One and its pinned import. The same root arguments,
output declarations, projected slots and demanded policy
call at 1 survive each change.

| Claim | Prerequisites | What remains |
|---|---|---|
| Original | Pass | Reconstruct the demands and results |
| Remove entry 4 | Pass | The correction at 24 needs A's answer at n |
| Use its digest alone | Fail | Every request in this closure is strict |
| Flip the proof bit | Pass | The signature is evidence beyond row matching |
| Use one octet ff for the Bytes contents in entry 20 | Pass | Typed Bytes suffice here too |

Make each additional edit below separately to the original.
Keep the attached keys. All decode with unchanged projections.
The incoming key at 10 constrains role and target, leaving
context open. Even an empty Text inside Some differs from None.
No [authored body](../../spec/alg2/01-values.md#2-authored-bodies)
can carry the Pointer in the context edit because the text
is empty. The row check does not test that.

| Edit | Prerequisites | Octets | SHA-256 |
|---|---|---:|---|
| The ff case above | Pass | 7313 | `4f67efee0144b812ac00553df2a8e76b0fe1af30dad053e9143fc60de88c5170` |
| Entry 20, set the Proof row's ref to 32 zero octets | Fail | 7480 | `46283a8d48ea67fe126e6d54f89a9bfac6f10679fefbe093ea7ae2f76bfee38b` |
| Entry 10, change the Pointer's role to "Negates" | Fail | 7480 | `f229ce1af0b20b86a5f2aa791351fdea2d2b0b438d20631b94e2893d2eb9a9ca` |
| Entry 10, change the Pointer's context to Some("") | Pass | 7481 | `cb085c67905f9cf19938d34e92eb1dab95efca43ed6ce6d67a304cb58b9456e2` |

As a separate control change only the signer field of the
Proof row at 20 from K to J of §2. Keep the Bytes unchanged.
The row still matches its Ref. The 7,480 octets have digest
`4912e2ff54d2374753bc88ff7c5b76996bc2674ed03423141974415c8f22a967`.
No signature has been checked.

In [Loose at 01](#12-which-two-empty-answers-did-loose-need)
drop either I(b). Both omissions pass these prerequisites.
Following the requests of instruction 37 is what exposes
the missing question.

## 17. Did the candidate come from this input?

For §§17–20 reconstruct the calculation under
[14 §3](../../spec/alg2/14-basis.md#3-recovering-the-graph).
Assume permission and the pinned program graph. Give each
claim its own digest. Use no outside responses. A pass says
what follows from these rows. Only verification against
a run can establish the inputs. Concatenate whole items
without separators in enumeration order, once for all
claims and once for those that pass the calculation.

Use [Gate](#9-which-arguments-belong-to-the-explanation).
Select kept and designate input. Carry all three arguments.
Use subsets in order ∅, {5}, {6}, {5,6}, as rows of A.
Vary from slowest to fastest

1. on false, true
2. a over the four subsets
3. limit 5, 6
4. claimed kept over the four subsets
5. claimed input over the four subsets.

All 256 pass the input checks. Input must equal a. When
on is false every row passes. Otherwise keep just rows
strictly above limit. Of 16 input assignments, each gives one
passing claim and three more that have the right Answer
and the wrong Candidates. In the 16 passes follow the 16
input rows to ten kept and six rejected. Only eight rows
reach the comparison.

| Gate | Octets | SHA-256 |
|---|---:|---|
| All 256 | 38144 | `bcd586ffd2c9b4c1187ee7d943d55692ea276069ac448ad6b7b139a2600dac04` |
| Passing 16 | 2360 | `cbecb6898664d3bc6d9adcb7044cebdca4dd0a3d697013f8ce2569f02bafe820` |

Add ["idle","value",1] before Gate's parameters and
["q","relation",A] after them. Append output
["other",A,["q"]]. The program is 247 octets with pin
`061e9b58500b5f028bba2bf7b346fa66262204d7e2458719ce02c8988196e496`.
Give only arguments 1, 2, 3, respectively true, {5,6}, 5.
Claim kept = {6}. Designate one field with {5,6}.
Neither absent parameter has a default.

| Field | Octets | SHA-256 | Result |
|---|---:|---|---|
| input | 157 | `aa4e74e756206b776e43019939fbf8de9a1f425cb4bd8afbe70b211113579962` | Pass |
| other | 157 | `f53f8864d9d4cf70d1059e243ab336f8409b39db151c4e9e74cc7b204a6141db` | Fail before calculation. No marked operand uses q. |

## 18. Which second questions follow from the first read?

Use [Compare](program-bytes.md#10-one-store-in-two-slots)
as root, directly supplied. Use history and no restrictions.
Take q with b and n in that order. Take look = (z,aa)
and check = (aa,x). Each name has source 4d, boundary 01
in hex and no cutoffs. Select again and designate seen.
Each relation is H. For entries use K alone speaking
with qualification 1.

Write six digits in table order. Use aa, x, z and within
each name b then n. A digit has one of three meanings.

- 0 omits the entry.
- 1 supplies the complete empty body response for the key.
- 2 supplies the complete hit for the key.

Copy [member 52](#6-which-empty-answer-would-be-missing)
entries 0 and 1 for the misses, 7 and 9 for the hits,
replacing just the name. Build seen from the distinct hit
rows supplied for look, even when constructing a false
claim with an omitted entry. Vary the six digits from 000000
to 222222 in base three. For each vary again fastest over
∅, b only, n only, both, using the same complete rows.

All 2,916 pass the prerequisites. Instruction 0 needs
z and aa for each key. Instruction 1 projects the exact
keys of those hits. Only for those keys does instruction 2
need aa again and x for the first time.

| First discrepancy | Claims |
|---|---:|
| Absent at 0 | 2340 |
| Absent at 2 | 252 |
| Entry for x that no read needs | 128 |
| Wrong again | 147 |
| None | 49 |

Per key there is one way for both first responses to miss
and x to be absent. In each of three ways to have a first
hit, x must supply a hit or a miss. Thus seven choices
per key give 49 passes. One has empty ids, twelve have
one key and 36 have both. In all, 280 entries serve 364
logical uses, including 84 repeated uses and 154 completed
misses. Follow 210 contributing response rows to 154 union
rows across the 98 reads, before projection.

| Compare | Octets | SHA-256 |
|---|---:|---|
| All 2,916 | 4915728 | `8ee57d4f2655332fe84411da83b25479e993fc11c1bd938ec2dac5e324d7f759` |
| Passing 49 | 111741 | `0e19ba3b6dce6536746765ea5fbd972eb04af734f2e664ba457776adf64d9559` |

For the first three rows below both seen and again have
b alone. They project to identical results. In 212021
the local uses at 0 visit table positions 3,0,4,1.
The row for b has two contributors and n has two misses.
At 2 visit positions 0,2. Both contribute b. Follow
position 0 to two sites, and the second key to the first
union row. In 110011 both results are empty and the second
read still has a typed empty result.

| Digits | Octets | SHA-256 | Result |
|---|---:|---|---|
| 210021 | 1673 | `f3eac90a5f554ab4f12309881b54ba4a0b31383b696b652db23dee0ad4f4d685` | Missing x at b |
| 212021 | 1987 | `692cf08e413d3a82a28b04e9080e3aca8cb67fcace9ae94714e6c759aed7a145` | Pass |
| 212121 | 2180 | `25147420f00babf66e69d2fd59c60873e461340ac030a9a24b39b3f1fb765ebd` | Extra x at n |
| 110011 | 1189 | `873c33622e6b42ce8623a0609ce3feb410981bcdac815e7aa1cc04c3dd23c54b` | Pass |

Outside the grid, change just seen in 212021 to the empty
relation. The claim is 1,866 octets, digest
`15a0248b8c220b750ad684ae83db9591a81bd85dbec966bcbc09fd8805d03589`.
All six uses still follow from the calculation. The
candidate comparison fails.

## 19. How many paths really return n?

Continue [the Window grid](#14-where-did-d-come-from).
For the original selection alone its single passing input
also passes calculation. For each active selection, every
one of the 18 passing inputs uses all six entries. Two give
the wrong limited result. Retain A alone in maps, narrow
either parent of changes to D and pass maps unchanged to
the second Compare. D returns n to look, then check asks
A at n and gets a miss. The other 16 give n as claimed.

Across the 33 successes count 161 reads, 196 entries,
452 uses, 216 completed misses and 236 union rows.
The passing concatenation occupies 70,262 octets with digest
`5f5949d2a9cd8455fe21ff7a35df8e39dc281631b3427c8dc526bfd756483dae`.

In [the original three items](#9-which-arguments-belong-to-the-explanation)
the two active selections give the same eleven uses each.
Here are the portable table positions for either selection.

| Site | Positions |
|---|---|
| 0 | 0,4,1,5 |
| 2/0/0 | 4,5 |
| 2/0/2 | 2,3 |
| 2/1/0 | 2,3 |
| 2/1/2 | 3 |

With limited alone, still calculate h at 0 because it
produces ids. Position 3 serves both derivations of D.
Moving just its last use to position 5 would keep the
same Header and lose the component that actually supplied it.

## 20. Could these rows come from one body?

Use Compare and the coordinates of §18. Keep just b in q,
look = (z,aa), check = (aa), select seen alone and designate
nothing. Give aa and z the hit for b. Replace generation in
both Headers by 1/2 and give seen that one altered row.
Then change only z's generation to 1/3.

| Generations | Octets | SHA-256 | Result |
|---|---:|---|---|
| 1/2 and 1/2 | 1014 | `597416417e394337a0558f12f986bcf5eb45e557895349200752f7f19d7d8f0a` | Pass the calculation |
| 1/2 and 1/3 | 1014 | `6b51a49e2ea5940e50dcd2becd972dbf9b336608b773b4050599bd66948c1c8c` | Fail the Header check |

Return to 1/2 in both responses. Change only the generation
in the claimed seen row to 1/3. This gives 1,014 octets,
digest `df7b47fcbe9a5fc432f7a4fa267f49e492e271ae623bb9d861089cee3a49d11c`.
The Headers now agree across the requests. The calculation
keeps their common row with both contributors and fails
when comparing seen.

For a Pointer control use the same single key, issuers and
coordinates. Here are the program sections after the profile,
with I as in Compare.

    [["q","relation",I]]
    [["s","indexed"]]
    []
    [["h",["read","s","pointers",["q"]]],
     ["v",["project",["h","rows"],["record",[]]]]]
    [["o",[13,[14,[]]],["v","rows"]]]

The pin of this 138-octet program is
`c96d5b057f4d49f671ca48058bae98556ef2f60e6e348f324d025747a58533e9`.
Select o with no candidates. Supply two rows at the key of b.
Both Pointers have ref b, position 0 over 1, context None and
Text target "t". Give one role "r" and the other "s".
First put both in aa alone. Then give aa just "r" and z just
"s" in slot order aa,z. Claim o = {()} in both.

| Slot | Octets | SHA-256 |
|---|---:|---|
| aa | 483 | `9b4cf491a641436b0472ef1a4746d1b1187148dd53468e2623389236413195bb` |
| aa,z | 662 | `36c967546544c82abb0d711420ccfc70727d39c2aca752afc29dfa17701ed10b` |

Both rows answer the supplied key. The conditional calculation
keeps two distinct rows in h and both contributors to one
row in v. No single body can witness both Pointers at that
position. Chapter 14 §3 requires one Header per Ref before
calculation and leaves the body checks of chapter 04 to
verification against a run. This applies the row-by-row check
of chapter 14 §3 step 1. [Section 23](#23-what-if-two-roles-claim-the-same-position)
applies the same distinction to correction decisions.

## 21. Which withdrawal still acts?

Sections 21–24 concern the [calculation on supplied rows](../../spec/alg2/14-basis.md#3-recovering-the-graph).
Assume permission to inspect them. Use the following program,
Review. I is Set({ref Ref}), R is Set({role Text}), and
C and J in the program stand for the full types of causes
and decisions in [08 §6](../../spec/alg2/08-discovery.md#6-standing-and-outputs).
Both sets inside a cause contain scalar Refs. Use chapter 05
field order. The five sections after the profile are

    [["idle","value",0],["D","relation",I],["act","value",0],["roles","relation",R]]
    [["u","indexed"]]
    []
    [["fix",["correct",["D"],"u",["roles"],"u","u",
      [[[["and",["param","act"],["matching",["eq",["field",["field",["row"],"p"],"role"],["literal",[2,"s"]]]]],"suppress"],
        [["matching",["eq",["field",["field",["row"],"p"],"role"],["literal",[2,"d"]]]],"dispute"]],
       "ignore"]]]]
    [["survivors",I,["fix","survivors"]],["causes",C,["fix","causes"]],["decisions",J,["fix","decisions"]]]

The program has 478 octets and pin
`f2eb6ea7517e54508ecf8b7421586fc54d35bc1f57e5da69010174c059b79098`.
Supply it directly. Select survivors and designate causes
and decisions. Give no restrictions. Use time 5 and one
component z, source 4d and boundary 01 in hex, no cutoffs.
Use K of [the proof cases](proofs.md) alone speaking,
qualification 1. Keep arguments 1, 2 and 3. Use A, B and C
as Refs of 32 copies of 0a, 0b and 0c respectively in hex.
Give D just A, act true and roles d and s.

At each reached t ask incoming for each role with target
Ref(t) and context omitted. Supply both entries even at a
leaf. Each digit describes one possible pair.

| Pair number i | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| Source → target | B → A | C → A | C → B | B → C |

0 supplies no Pointer for this pair. 1 supplies a d
Pointer, 2 an s Pointer and 3 both. Use position 2i for
d and 2i + 1 for s, denominator 1 and context None.
Use exactly the reached questions. Attach the whole key
to each matching row. Give the true results unless varied.
A pair on an unreached target contributes nothing.

In **2020** B suppresses A and C suppresses B. Only the
latter acts. A survives. Keep empty cause sets on A and C,
C in the suppressors of B, and both decisions. In table
order d precedes s, then A, B, C within each role.
The six uses visit positions 0,3 then 1,4 then 2,5.
Compare **2000** where B stands and A drops out.
In **3020** both tests pass on B → A. The first wins.
With act false in **2020**, B → A is ignored, only A
is reached and only its two entries remain.

| act and digits | Octets | SHA-256 |
|---|---:|---|
| true 2020 | 2043 | `a757ceaa79f499c7632aa64e41a25ee1c1d57de5b94910a855e6403dcc84d498` |
| true 2000 | 1385 | `3974b2efbfe0d0bd9c0d86689a23e301e7ecc49b43c3460d9bb543b61be21c97` |
| true 3020 | 2160 | `5d0cf0ae5eb8db026663574048ee6e99d47816083a7540105940f4a959f8ffe2` |
| false 2020 | 957 | `c256918153cfbf366afff875fdc25c2a7db9de73d83af60a86b57a94be826c8b` |

The next changes all pass the input check and fail the
calculation. Start afresh for each. Removing *any* one of
the six entries in true 2020 fails at the corresponding
use. For each wrong result change just the payload of
that field to the empty Set. In the last row keep all six
entries of true 2020 with the arguments and results of
false 2020. Four entries have no use.

| Change | Octets | SHA-256 |
|---|---:|---|
| Remove just the d miss at C | 1848 | `08a99bd76d19c9849608464d8ba77ae4fcd250f168b0e85ea7e60a0e8b4e3af9` |
| Empty survivors | 2008 | `3d4e48591d60461c81c11644fe56b1d6f70af9bdafd4ea509c1e428a742e80af` |
| Empty causes | 1898 | `dadd5a9db09feec614cc7693955c452c48dcb3497e6480b3733b79a2c2ab05dd` |
| Empty decisions | 1885 | `c90b8e2b8cf670722104d58a802c6b98d65af59d62be6421fc7f8cc2c2161c61` |
| Four extra entries | 1854 | `adeec81b3cb33ceac6b215e574b806e06256e6e6ea9bd1d77ceb18ee9d464fea` |

## 22. Which cycles are reached?

Enumerate §21 in order, act false then true, and within
each from 0000 through 3333 in base four. A dispute reaches
its source too. Visit each Ref once and keep back edges.
On a reached admitted cycle supply the complete reached
table and give all three result fields empty Sets. This
claims a success that no calculation can give. Otherwise
supply the true results. Concatenate whole items in
enumeration order, keeping repeats.

| Claims | Count | Octets | SHA-256 |
|---|---:|---:|---|
| All passing the input check | 512 | 972374 | `3250ba98436a72a588d89ef744f58bef5b65137e1b96609e52c70a63b36257d3` |
| Passing the calculation | 329 | 597413 | `68b69276a7e38225e49bcea8594cbf522ee2394d40e7c1687c7ca547adb376fc` |

Only B and C can form a cycle. At least one admitted edge
to A and both admitted cross edges are necessary and
sufficient. With act false two digits admit for each pair,
giving (16 − 4) × 2 × 2 = 48 failures. With act true three
admit, giving (16 − 1) × 3 × 3 = 135. False 1011 already
fails on disputes alone. Its 1,822 octets have digest
`b7d736d67bdc0519bc5f06889b5ff4703cb05310c643e3c2a50c852936707b39`.

Now give false 1011 the results of a reader that lets
every reached Ref stand. In this version A survives,
each target lists its disputing source and all three
decisions are effective. Give the d control below the
same treatment. Both pass the input check and fail
the calculation. Keep these two claims outside the grid.

| Claim | Octets | SHA-256 |
|---|---:|---|
| False 1011, all standing | 2304 | `1e701e0106de02cd98195141c6d70ce4a58910fe65e826faf656cf766bf6e3ae` |
| Role d self-loop, standing | 794 | `0640ce7a7ea2f0fa022adbfb88b66ee97f799f32ca03e1b52a21636c985d5361` |

Over the 329 successes visit 739 Refs and use 1,478
entries, 738 of them empty. The 896 Pointer rows give
688 pairs, 192 ignored and 448 effective. A survives 261
times. Count pairs even when the source has already been
reached through another pair.

For separate controls keep act true and use either zero
role rows or one row. With one row supply just one Pointer
from A to Ref(A) at position zero, matching that role,
context None. Use the cycle convention above. The empty
Text gives an ignored self-loop even though no author can
supply this role. With zero roles there is no entry and
no decision. Both cases keep A and its empty cause sets.

| Roles | Calculation | Octets | SHA-256 |
|---|---|---:|---|
| No rows | Pass | 367 | `03e5f15a53a84ed24ea3222a56751df55d032abf26dfaca6c20b32b6d38ce4b2` |
| Empty Text | Pass | 755 | `9b52b70a4a537e56d52268921e8ef21e18ad2dd9224435df451aee1c0b3505b3` |
| d | Fail | 610 | `ee08a7a0e78857134e4a5421acc29c6eba0944b14422c8ed6cca4051cb6798f2` |
| s | Fail | 610 | `b268152d90a6b673742c759e2d906c1452471e36f748885c49b07c65585ca252` |

## 23. What if two roles claim the same position?

Use §21 with u = (z,aa), both with z's coordinates.
Keep d and s. At A supply a d Pointer in **both** components
and an s Pointer in aa alone. Both claim B at position zero,
target Ref(A), context None. Supply all four completed
misses at B. There are eight entries. In table order use
aa then z and within each d at A,B then s at A,B. The
uses in traversal order are 4,0,6,2 then 5,1,7,3.

The two copies of d give one matching row with both
contributors. The s row still counts. Under 08 §§3–4
each returned Pointer participates. The pair B → A is
judged once and both tests pass. B stands and suppresses
A. With act false the second test wins, B disputes A and
A survives. Each variation below starts from the first row.
All four claims pass both checks.

| Change | Octets | SHA-256 |
|---|---:|---|
| As given | 2412 | `7411eb2626f4b1b915abe08bcf7df983dbd0d626f314a3cccc8a93db8469ed74` |
| Supply s in z too | 2529 | `25569dfc572a79917563414afe436b171d5d7fcec5167c7b0d3625c692ce87bb` |
| Set act false and give the dispute results | 2446 | `099caf7a009548cf4824b13887645a074d9007f28030a0cc733bc1593da6d822` |
| Give every Pointer position −1/2 and context Some("") | 2415 | `d8f0fa41ea725a3ea17d5a79a4c6c0757cb89e81661c681b3715808d8f78ec99` |

A single authored position cannot bear both roles. The
last case also has no possible authored position or context.
Keep the full rows as in [§20](#20-could-these-rows-come-from-one-body).
The calculation establishes neither a body nor an occurrence
in a particular store. Checking the evidence can still fail.

## 24. Which archive miss finishes the search?

Return to [member 52](#6-which-empty-answer-would-be-missing).
In Review replace just the literal "s" by "negates".
This gives 484 program octets and pin
`57a8487db852f9e744f3afde22cdfa4ab4535ca0483b59d748456b69d5989694`.
Keep the selections of §21. Use history, D with b and a,
act true, just the role negates and u equal to member
52's fourth slot (M,A). Copy entries 2,3,4,10,11,12
unchanged in that order. No endpoint fields enter this rule.

Visit b, a, n. Table positions 3,0 then 4,1 then 5,2
supply the six uses. Only M at b has a row. It gives
the effective suppression n → b. Keep a as sole survivor
and both empty cause sets on a and n. Only b has a cause,
its suppressor n.

| Table | Calculation | Octets | SHA-256 |
|---|---|---:|---|
| Six entries | Pass | 1941 | `1268366bb05fa60951cdf8c4360e7f1340150f2d68b35885fc21d66d61f4c9dd` |
| Drop position 2 and keep the results | Fail | 1740 | `7c9220b5d2e76e7e378f2b6158c5ec8417835aa4322bdff8eab88505d5db9dc2` |

Both pass the prerequisites. Position 2 here is position 4
in member 52, question 17 in the lab. Reuse of the identical
empty response from M cannot answer for A. The original
program One also needs endpoint headers and proofs.

## 25. Which change makes the archive question disappear?

Calculate [§11](#11-what-returned-with-the-second-mapping)
on the supplied rows. Assume permission and the exact
program closure. Keep [chapter 14 §3](../../spec/alg2/14-basis.md#3-recovering-the-graph)
separate from verification throughout §§25–27. The use
numbers below describe one traversal for tracing links.
Traversal order does not enter Basis equality.

At Withdraw, start from member 52. Number component uses
from zero in execution order. After the first ten uses
of [One](program-bytes.md#13-which-withdrawal-changed-the-alert),
the following table positions supply instruction 24.

| Uses | Reason | Positions |
|---|---|---|
| 10–11 | incoming at b | 10, 2 |
| 12–13 | sourceHeader at n | 9, 1 |
| 14–15 | sourceSigners at n | 17, 5 |
| 16–17 | targetHeader at b | 7, 0 |
| 18–19 | incoming at a | 11, 3 |
| 20–21 | incoming at n | 12, 4 |

The **entry** at 7 serves uses 6 and 16. Entry 4 is the
archive answer to **question** 17. It has the last use,
21. At Restore use the new table. The next pair m → n
uses the very same body read at n that n → b used. Only
four new component uses supply the three fields of m → n.
The two incoming misses at m bring the total to 28.

Of the [§16 edits](#16-which-change-needs-the-calculation)
that pass the prerequisites, the flipped proof bit, the
single ff octet at 20 and the context edit pass the
calculation. The missing archive answer fails. Changing
the signer at 20 to J also fails. Only K is eligible for
O1. In Loose at 01 dropping either I(b) fails.

Now edit **entry 17**, M's proof response at n. Each
line starts afresh from member 52. Keep all keys, issuer
lists, qualifications and results unless varied. Positions
refer to the original item throughout.

| Change | Calculation | Octets | SHA-256 |
|---|---|---:|---|
| Drop entry 5, A's empty proof response | Fail | 7334 | `25055fd6e236f3a16c07f08a1540128ab3210cfb8b812f4e3e95f683e5c85804` |
| Drop entry 17 | Fail | 7042 | `dbdb42ac3882e67e3171f4d520abb698daa2e149a677f59788bb1355e708b055` |
| Replace the proof contents at 17 by one octet ff | Pass | 7313 | `741641a4516e3ca04955786b4d2092b70e4a5c630a549fa6d8d961f3ff2c6275` |
| Move the row from 17 to 5, leaving a complete miss at 17 | Pass | 7480 | `c3d5e23eff0318f4013f8d9d893683169b8ccb5dced46957dcf4ad6da663c8f0` |
| Copy that row to 5 and keep it at 17 | Pass | 7772 | `ae353f225d4fb51dab6e4e9f9c7cb5c5511285ca5adfc197d95346736ce97890` |
| Add a copy at 5 with signer K and contents ff | Pass | 7605 | `97a8b497d1aecd0c81da1f79794fdeb1b96bdee358c2855db01a35ff8c7acc20` |
| Change only the signer at 17 from J to K | Fail | 7480 | `b26ef42bb7ab89c819457a754814f89a0a28721e4ee2fdede885692644bbe290` |
| Change that signer and drop entries 4 and 12 | Fail | 7078 | `71a88e9993e0cf149b9a268356f9f76a016c839dd8ce43fc74ae2cf0870530a4` |
| Make both changes and take both result pairs from [Start](handoff/start.cbor) | Pass | 7219 | `b4da44bfc4eb0718cde85b2226ac7f2861d4e242e208ea0732dccb7caddd8667` |

All nine pass the input check. Moving the proof changes
the contributor from use 14 to 15. Copying it leaves one
union row with both contributors. A's body miss at n
remains. These bytes establish no valid proof in A.

With only K in sourceSigners both tests now pass. Ignore
wins. Keep n's header and proof questions, even though n
is never visited. Both incoming questions at n are now
extra. Removing them corrects the table. It leaves the
same verdict but the wrong support until both b and a
are recorded. This last claim still differs from Start.

## 26. Which proofs support one signer?

Take Review from [§21](#21-which-withdrawal-still-acts).
Call the new program Check. Give it three indexed slots
u, h, p in that order. Replace the instruction's operation
by the following one. Keep parameters, imports and outputs.

    ["correct",["D"],"u",["roles"],"h","p",
     [[[["and",["param","act"],
          ["case",["field",["row"],"sourceHeader"],["literal",[0,false]],"x",
           ["member",["field",["local","x"],"author"],["field",["row"],"sourceSigners"]]]],
        "suppress"],
       [["matching",
          ["case",["field",["field",["row"],"pair"],"targetHeader"],["literal",[0,false]],"y",
           ["member",["field",["local","y"],"author"],["field",["field",["row"],"pair"],"targetSigners"]]]],
        "dispute"]],
      "ignore"]]

The program has 632 octets and pin
`95d6ea4f50577bf4b4a5b437ac10b6d3f0437cf0f8e32b0eb706f7e0e28c51fa`.
Use the same direct supply, arguments, time, selections
and issuer as §21, except give roles just s. Let aa be
a second component with the same source, boundary and
cutoffs as z. Use u = (z), h = (aa,z), p = (z,aa).
Use two s Pointers with denominator 1 and context None.
In z the response at A names B at position 1, the one at
B names C at position 3 and the one at C is empty.

Give A, B and C one digit each, in that order. At each Ref supply body
and proof answers from **both** components. A digit of
4 or more gives aa the Header. At B alone z also has
that same Header when present. Every other body answer
is empty. Use the Ref in question, author K, generation
2, profile preview.1 and no times. Use K and J of
[the proof cases](proofs.md). The remainder modulo four
gives the proof rows below. A number names the single
octet of the Bytes contents in hex. Use media
application/cbor, the current Ref and the indicated
signer. Attach the request key to every response row.

| Remainder | z | aa |
|---:|---|---|
| 0 | empty | empty |
| 1 | empty | 01 J |
| 2 | 00 K | empty |
| 3 | 00 K, 01 J | 00 K, 02 K |

Use **777** and act true. Supply all fifteen entries.
Both pairs give true,true with the single member a hit.
Suppress wins twice. As in true 2020 A survives. In
execution order the table positions are

    9   1 7   13 4   0 6   12 3
    10  2 8   14 5
    11

Number reads within this correction in first field order,
sourceHeader, sourceSigners, targetHeader, targetSigners.
The two pairs use reads 0,1,2,3 then 4,5,0,1. Use 9 asks
incoming at B even though both fields about B are already
known. Use 14 is the leaf miss. Read 1 has union rows
00,01,02 in that order. Its signer sequence before taking
the Set is K,J,K. The signer Set has J then K. Its element
0 comes from union row 1, element 1 from rows 0 and 2.
Union row 0 has contributors (use 3,row 0) and (4,0),
row 1 has (3,1) and row 2 has (4,1). Both pairs lead
to these same positions.

| Standalone value | Octets | SHA-256 |
|---|---:|---|
| Read 1 response union | 457 | `a04280b02da3f11831be1d3d500b7a62924c01188067cebf027d38bcbaef3e00` |
| Its signer Set | 101 | `7dc3dd99731783aa813f9650c7a7478163c98089859b053b14136c5012ba5b37` |
| Resolved pair B → A | 645 | `3f31678783a6f0d23d6396538ae453b4ad78141247ce3d163b2f55371a20b6f8` |

Drop one entry at a time, retaining the results. All
five claims pass the input check and fail the calculation.

| Drop | First absent use | Octets | SHA-256 |
|---:|---:|---:|---|
| 13 | 3 | 5119 | `843edb9c74880697ad046abab921e93612edce52310656f76d2d1d708d0185f0` |
| 4 | 4 | 5118 | `d8d5eca73de333f15c543a8b5999b4785da4195fbc9dd861fbb67b9bcac5deb1` |
| 0 | 5 | 5200 | `68736a5aa4137a39314038317212bf77d8667b2e706812a56f9bb98b7658e6bb` |
| 6 | 6 | 5322 | `5d6ca6757dddfe35e34afe1428ef0db40708050c577b1e00a294c536a686d42a` |
| 11 | 14 | 5320 | `a6ba2f085360a81b4e72b57dd81185fc5c44e20c2cad8dc2cdc4ab8d7a1f70df` |

## 27. Which tables ask too much?

Vary act false then true. For each take the three
[§26 digits](#26-which-proofs-support-one-signer) in
order 000 through 777 in base eight, C varying fastest.
Always supply the full fifteen entries, even for a target
never visited. Compute the three claimed relations from
just the reached pairs. Record survivors as the sole
output and causes and decisions as candidates, as in §21.

Only 6 and 7 have both a Header and its author's key
in the signer Set. A pair suppresses if act and the
source passes that test. Otherwise it disputes if the
target passes. Otherwise ignore it. Only admitting both
edges uses all fifteen entries. Stopping at A leaves six
extra entries, including incoming at B. Stopping at B
leaves just incoming at C.

| act | Stop at A | Stop at B | Visit C and pass |
|---|---:|---:|---:|
| false | 384 | 96 | 32 |
| true | 288 | 72 | 152 |

All pass the prerequisites. Among the 184 successes
there are 32 dispute then dispute, 96 suppress then
dispute, 32 suppress then suppress and 24 dispute then
suppress. A survives 88 times. Count 1,164 complete
misses and 1,988 component rows across the successes.
Concatenate in enumeration order with no separator.

| Items | Octets | SHA-256 |
|---|---:|---|
| All 1,024 | 4306632 | `309f1b0aefdd95d52b7023cac947793aad9bfc092794f068b5053c23700c1015` |
| Passing 184 | 850772 | `aa7daa40937c7819403280e1f26da0d5e0e4b35dd10c2c530a7d9ec292762a3b` |

| act and digits | Calculation | Octets | SHA-256 |
|---|---|---:|---|
| false 777 | Pass | 5547 | `6f9de48a2af05280521bc6de9f43704a47990c556ab923a365745218f3889ef8` |
| true 777 | Pass | 5515 | `ecbb7563d0696f7e837342ffb8db7ac3fd7f304c10780017f826b55b50ac0f35` |
| true 070 | Pass | 4271 | `976bbeff490ec723135100f698a7deb05e6b4d937c394696a1d9db4f03bd04c8` |
| true 007 | Fail | 3963 | `3fb408e8a23995eef5c90cc154217ca2a073c5af058cb73fdaaeb6d2f30f2b94` |
| true 007 with only the nine used entries | Pass | 2155 | `2142e839a22145f3b4855d0d8b283dd6a0d381adea5f3316fc4245d2c0594851` |
| true 700 with only the fourteen used entries | Pass | 3917 | `4df0bb06ee915a0d0f97d98456f218d8fc3639a7889a7b79a65a0246ddb5ef2e` |

In true 007 the ignored B → A still needs all eight
component uses across the four reads. In true 700 B disputes
A. C → B is ignored. C's body and proof misses still
supply that judgment. No incoming question at C follows.

## 28. Which pointer counted for each target?

C cites both A and B. The reader has two reasons to ask
for the pointers of C. Can one answer give different
witnesses for the two decisions?

Call the program Split. Take Check from [§26](#26-which-proofs-support-one-signer)
and replace just the operation of fix.

    ["correct",["D"],"u",["roles"],"h","p",
     [[[["and",["param","act"],
          ["pointer",["eq",["extract",6,["field",["field",["row"],"p"],"target"]],
                           ["some",["field",["field",["row"],"pair"],"target"]]]]],
        "suppress"],
       [["and",["matching",["eq",["field",["field",["row"],"p"],"context"],
                                 ["some",["literal",[2,"c"]]]]],
               ["pointer",["is",9,["field",["field",["row"],"p"],"target"]]]],
        "dispute"],
       [["or",["literal",[0,true]],
              ["pointer",["eq",["field",["field",["row"],"pair"],"sourceSigners"],
                               ["literal",[[13,7],[]]]]]],
        "ignore"]],
      "ignore"]]

Split has 680 octets and pin
`0d177874fc404cf24c4517fe547f0b7c809f38bc5ebf0a30f172dd8f0fb462d2`.
Use [§21](#21-which-withdrawal-still-acts) for direct supply,
time, issuer, qualification, A, B, C, arguments and result
selections. Give D both A and B. Keep both roles d and s.
Take z and aa as in §26. Bind u to (z,aa), h to (aa)
and p to (z). Ask incoming in u for both roles at each
reached Ref, omitting the context constraint. Give z just
row 0 at (s, Ref(A)) and aa just row 1 at (d, Ref(B)).
Supply all remaining incoming answers empty. Give z a
complete proof miss at C. No body question arises.

These are Pointers of C. The position has denominator 1.
Attach the whole request key to every response row.

| Position | Role | Target | Context |
|---:|---|---|---|
| 0 | s | Ref(A) | Some("c") |
| 1 | d | Ref(B) | None |
| 2 | x | Occurrence(A,0) | None |

Write two digits for the pointers(C) responses of z then
aa. In each digit include position 0 for bit 1, position
1 for bit 2 and position 2 for bit 4. Zero is a completed
miss. In **35** z supplies positions 1,0 and aa supplies
2,0 in typed row order. The keyed union orders them 1,2,0.
As in [14 §3](../../spec/alg2/14-basis.md#3-recovering-the-graph),
calculate on the supplied rows. Leave checks against the
body and other answers for verification.

Take act true and 35. Number uses from zero in the
following traversal for inspection. Traversal order does
not enter Basis equality. Visit A, B, C. At each visit
ask incoming in role then component order. For the first
pair ask proof(C) then pointers(C), each in its own slot.
Reuse both reads for the second pair.

| Uses | Question | Table positions |
|---|---|---|
| 0–3 | incoming at A | 7,0,10,3 |
| 4 | proof at C | 14 |
| 5–6 | pointers at C | 13,6 |
| 7–10 | incoming at B | 8,1,11,4 |
| 11–14 | incoming at C | 9,2,12,5 |

At test 0 compare the extracted Ref to this pair's target.
At test 1 check the context of a matching incoming Pointer
and look for an Occurrence among all the source Pointers.
At test 2 the left arm suffices. The right arm still needs
the signer Set and all its witnesses. M indexes the pair's
own incoming group. P indexes the shared source union.
The table gives every hit, including in skipped arms.

| Pair | Test 0 P | Test 1 M | Test 1 P | Test 2 P | True tests |
|---|---|---|---|---|---|
| C → A | [2] | [0] | [1] | [0,1,2] | 0,1,2 |
| C → B | [0] | [] | [1] | [0,1,2] | 0,2 |

For C → A the source hit at 2 comes from (use 5, row 1)
and (use 6, row 1). The matching hit at 0 comes from
(use 2, row 0). For C → B the source hit at 0 comes from
(use 5, row 0). Both Occurrence hits use (6,0). Position 2
has a role outside the incoming selection.

Both suppressions act. C stands and neither seed survives.
With act false keep the same requests and hits. Dispute at
A and ignore at B. Both seeds survive. With false 04 the
only source row is the Occurrence. It still suffices for
the dispute with the incoming context from z. With true
00 both pairs are ignored and neither needs a visit to C.
The two pointers misses and the proof miss are still required.

| Standalone Value for true 35 | Octets | SHA-256 |
|---|---:|---|
| Keyed source union | 446 | `3c68c1a4b8050ca1dd79e04fdf36a2d6e3fdb25a1409c4dab895792a0850ac7d` |
| Pair C → A | 138 | `fef027997fe2fe3032a5e0a941a57e22949b2d9b9e94878ad6cbcbe86e853acd` |

| Basis with exactly the used entries | Octets | SHA-256 |
|---|---:|---|
| true 35 | 4229 | `f9a687c690592cbd185f2ae0ca5a1f608267929c99f6ef25a2b682629bf7b6f6` |
| false 35 | 4262 | `103527fd7c570c210fc1ae6a05c45f135a0ea2d6c8c75b5485b3efd93fa87dc9` |
| false 04 | 3919 | `fab212c20ac12ba3ec9f0bef86af962ecffa87e706f1643b9cff7baada5072a9` |
| true 00 | 2951 | `b4e9356c0c469d04f84f9ce2be368a46d5e6432387c696cd22ce9c51c2b928b0` |
| true 77 | 4456 | `24d27548e7bad8adf3035fed83f2f5e25d7d9e692935e241df2c0e55faf629ad` |

Return to true 35. Make each change alone. Give just the
pointers responses position −1/2 on every row in the first
change. Their order stays fixed. No body can supply these
positions. Each Pointer still matches its own key and the
three rows stay distinct. The calculation passes. The three
omissions fail at the indicated use. None changes the
claimed results or fails the input check.

| Change | Calculation | Octets | SHA-256 |
|---|---|---:|---|
| All source positions −1/2 | Pass | 4229 | `72bca0e3476d67b0414dd54fad8cff478e90fe2271c6363760d913ddf9d354a9` |
| Drop 14 | Fail at 4 | 4083 | `f0fa8fac45b3761feec48e115bd4f311f0a54949d122fa3be150c3e2d23c6c2c` |
| Drop 13 | Fail at 5 | 3830 | `4cc1efc9f4a5ba20a26f4153b71d2727e0dd2c5443739798d253699ebc2b6ef6` |
| Drop 6 | Fail at 6 | 3828 | `86c0ed60ab7983b9f356e67aec30216323633480fffbc6e14da4d50ed9bc6c8c` |

## 29. When does the reader need the four misses at C?

Use Split from [§28](#28-which-pointer-counted-for-each-target).
Take act false then true. For each take 00 through 77 in
base eight, aa varying faster. At each setting give the
true results twice. First omit all four incoming answers
at C, then supply all four empty. Keep every other entry
described in §28. Concatenate whole items in that order
without separators.

- With act false, only position 2 can make the reader
  follow C. It suffices in either source answer. C disputes
  A and ignores B in 48 settings. In 16 both pairs are
  ignored.
- With act true, only 00 ignores both. For each target
  suppress when the union contains its Ref. Failing that,
  dispute A if position 2 is present. Otherwise ignore.
  The two decisions in A,B order are suppress,suppress
  36 times, suppress,ignore 12, dispute,suppress 9,
  dispute,ignore 3, ignore,suppress 3 and ignore,ignore 1.

All 256 pass the input check. Exactly 128 pass calculation.
Of the rest 111 lack the first incoming answer at C and 17
have four extra answers. Across the successes count 1,852
component uses including 256 for source reads. Of those
256 answers 32 are empty. The other answers supply 384
rows giving 288 union rows. Count 960 hits of pointer
sites over the two pairs per item, including every hit in
test 2. Leave out the matching site.

| Items | Octets | SHA-256 |
|---|---:|---|
| All 256 | 955710 | `e2d3045664cfe6f95c0bbf78e1a085f97414ba13c42dfe86af41798ddac06319` |
| Passing 128 | 514609 | `d65b6b7d44cc5745608ae10fc8e9c64db72fd51ec9f3f1b59a45cdb6910a3ee8` |
