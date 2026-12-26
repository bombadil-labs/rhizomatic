# A lab roster and a portable rule · preview.1

Use [chapter 21](../../spec/alg2/21-lab-authority.md). All lab names,
account associations, trust decisions and uses here are synthetic. The
keys J and K are the [chapter 03 test identities](proofs.md). The reader
accepts J as roster issuer for one exact use U and pins the stated
edition by Ref. No DID or service resolution is needed.

## 1. Fixed inputs

Use this single U. Entity payloads and editions below are hex octets.

| Field | Value |
|---|---|
| account | did:web:lab.example.com |
| lab | Entity(4c) |
| purpose | report |
| scope | Entity(75) |

Use R and G from chapter 21. Each edition is one Entity octet. The
standalone typed value is inside the roster pointer. Each proof is 167
octets and verifies under J, the public [RFC 8032 test 2 key](https://www.rfc-editor.org/rfc/rfc8032.html#section-7.1).
The body digest in this table is the revision used in g.

| Edition | Members | Value octets | Assertion octets | Ref |
|---|---|---|---|---|
| 01 | {K} | 170 | [282](lab/roster-1.cbor) | `63b230fe3afca759d655f9119245e0001ced22a1a809be9317b02b24bdb9269a` |
| 02 | {K} | 170 | [282](lab/roster-2.cbor) | `d928c2ada6341284eb4d0b59cf3fa430447a31ed75b86bc0c35a802f1e08d181` |
| 03 | ∅ | 136 | [248](lab/roster-3.cbor) | `a2783e4d6dc3b8d5d897984ea6b267edf975e468c66d95958302e1054700fb81` |

| Proof | SHA-256 of the complete proof |
|---|---|
| [01](lab/proof-1.cbor) | `b436e00bf7413a576ebf8523dde2eb0367684698e83f758d801dbbe27c81761d` |
| [02](lab/proof-2.cbor) | `8e80d21d937d7234f774f65a080fc8800175569f8f09d586016cda6568c9bdb6` |
| [03](lab/proof-3.cbor) | `802bcd2ec710ca33b83ccedbaaf4ce121b0862151df65ef602bfce9c7226e05a` |

The [policy](lab/policy.cbor) is 937 octets. Its pin is
`97116c2bcbc7016808448dcfc632ed418e0fcf3a2c613a8acd96c4eac8dbab18`.
Supply it directly, with no publications or imports. Use history,
batch disabled, select verdicts and designate support. Unless varied,
use one indexed component with complete responses and accepted
coverage. Inputs to the following derivations abbreviate exact bodies,
proofs and Refs. No executable witness supplied the expected judgments.

## 2. Authority changes while the signed measurement stays fixed

Use q = {(ref = Ref(O1))} with [observation O1 and its proof](at-references.md#1-source-and-observer).
Both reads request that Ref. The author and proof signer are K. Thus v
retains the header. Write x for (ref = Ref(O1), use = U) and ri for
the roster Ref of edition i. Tuples below abbreviate the named fields
of V and W in chapter 21.

| Edition selected | m | verdicts | support |
|---|---|---|---|
| 01 | O1 header | {(x,true)} | {(x,true,r1)} |
| 02 | O1 header | {(x,true)} | {(x,true,r2)} |
| 03 | empty | empty | empty |

Use unit "selected roster Ref" with the actual policy pin on both sides.
Unlisted comparison relations are empty.

- From 01 to 02 the Answer stays fixed. Candidates, Basis and Replay
  differ. Removed support is {(x,true,r1)} and added support is
  {(x,true,r2)}. K remains the same key. The authority was reissued.
- From 02 to 03 only removed verdicts is nonempty, {(x,true)}. The
  assertion and its author proof still verify. No correction occurred.
- Supplying 01 alongside a selected 03 changes no decision. Reversing
  delivery and repeating both bodies has the same effect. If the caller
  accepts no selection between the two, attribution is unestablished.
- In a separate accepted edition replace scope by Entity(76), retaining K.
  With the reader also choosing that new use, x changes to y. Comparing
  from 01 removes (x,true) and adds (y,true). No support delta is reported
  across these distinct questions.

Engineering can republish O1 with its original proof. At equal logical
inputs the result for U stays fixed. Changing the intended account to
Engineering's DID while keeping edition 01 fails the use check. A
reader who received O1 from Engineering alone cannot conclude that the
lab named in U published it. The policy checks eligibility only.

## 3. Which signer, which body?

Use [A and B and their proofs](proofs.md) with q requesting both Refs.
A and B both claim K. P and P2 verify A under K, C verifies A under J
and Q verifies B under K. Here the letters name the earlier fixtures.
These are tests of author eligibility. The bodies need not describe
an experiment. Hold both bodies throughout.

| Roster | Proofs in the component | Refs after v | Refs after m |
|---|---|---|---|
| 01 | C, Q | B | B |
| 01 | P, P2, C, Q | A, B | A, B |
| 01 | C | none | none |
| 03 | P, Q | A, B | none |
| Separate accepted roster with only J | C, Q | B | none |

The first row prevents borrowing B's author proof for A. The last
prevents promoting A's co-signer. Each successful run uses four
component requests. With two proofs for the same author and body, one
header survives. Its Basis retains both matching proofs.

- Split A and P across components of one union with neither component
  holding both. With q asking only for A, no row passes v. Four
  component requests are needed. Combining them into a newly authorized
  component holding both lets A pass under 01.
- With one component and q asking only for A, omit the required proof
  response under 03. Expect `incomplete` at instructions[1], even though
  m could never keep A. A complete empty proof response instead gives
  an empty success. Omit both responses and the first refusal is
  `incomplete` at instructions[0].
- With q empty, the checked 01 roster and complete bindings, both
  selected and designated relations are empty. Zero component requests
  are needed. Roster verification still applies to attribution.

## 4. Checks outside the program

Start from the first row in §2. Each change leaves lab attribution
unestablished. None produces a new program refusal.

- Lose the issuer binding, or rely solely on the roster issuer's claim
  to represent the lab. O1 can still be verified under K.
- Change the expected lab, purpose, scope or DID independently. Do not
  combine fields from different rosters.
- Omit the roster body or its designated proof, or substitute proof 02.
  A lost roster cannot stand in for the explicit empty edition 03.
- Supply a body claimed by K and co-signed by J, even with its new Ref
  selected and both proofs valid. J must be the claimed author.
- Sign a body with a second roster pointer, a validity bound, a repeated
  member inside the encoded set or an empty purpose. Repin its Ref.
  An outer signature leaves these roster requirements in force.
- Pass g with r1 but silently remove K. The bare rule computes empty
  verdicts. The altered argument fails the premise check. Keeping r1
  while substituting the equally populated edition 02 fails it too.

An offline recipient with the original authority, evidence, signatures
and covered responses can check the earlier selection after rotation.
Removing the independent binding defeats that verification. Even valid
edition 02 and its matching Answer cannot replace the missing premise.
