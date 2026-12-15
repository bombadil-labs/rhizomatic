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
