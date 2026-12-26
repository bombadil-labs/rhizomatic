# Native AT citations · preview.1

A synthetic lab publishes two versions of one record. It has never used
Rhizomatic. Astra assembled these examples under
[chapter 18](../../spec/alg2/18-at-references.md) from literal CBOR, SHA-256,
base32 and OpenSSL with [public test key K](proofs.md). The domain and
repository observations are illustrative. No service lookup is required.

## 1. Source and observer

Use locator L = `at://did:web:lab.example.com/org.example.run/Run-1`.
The record has $type Text "org.example.run" and integer ms. In binary
the shorter key ms comes first. Both blocks have 29 octets.

| Block | ms | Complete hex | Version |
|---|---|---|---|
| B1 | 1000 | `a2626d731903e86524747970656f6f72672e6578616d706c652e72756e` | C1 = `bafyreibrrinou563wmcwy3rrrcoumvz47duhzjo2hrldvlnk2umipc6e24` |
| B2 | 1100 | `a2626d7319044c6524747970656f6f72672e6578616d706c652e72756e` | C2 = `bafyreiayclge5hydkx2ww6erepqs64c25i63xmes5s3vr2wmlmy7e5lwkm` |

Write X1 and X2 for External("at", L, C1) and External("at", L, C2).
Observer K claims X1 as observed and 1000 as elapsedMs. All three times
and both contexts are absent. The roles are this reader's vocabulary.
O1 is the following 218 octets with Ref
`74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827`.

```text
88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
f6 f6 f6 82
83 68 6f62736572766564 84 08 62 6174
7832 61743a2f2f6469643a7765623a6c61622e6578616d706c652e636f6d2f6f72672e6578616d706c652e72756e2f52756e2d31
783b 62616679726569627272696e6f75353633776d63777933727272636f756d767a34376475687a6a6f3268726c64766c6e6b32756d69706336653234
f6
83 69 656c61707365644d73 83 01 19 03e8 01 f6
```

The detached author proof for O1 occupies 167 octets. Its SHA-256 is
`b8e2e50434277e7076c9e40a2446d4e0d79278597995c9ec7f7166bd8bd30b64`.

```text
86 74 7268697a6f6d617469632e7369676e6174757265 02 69 707265766965772e31
5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
5820 74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827
5840 817dddba4ce134fe4a17179a858024e36154ea0425495f932c32bd908a93ea30
     3b2e6e04c0dcfaf9c6e16d80b63f36ecc897c85d0c18502055e85be46a6c7906
```

For O2 replace C1 by C2 and the final 03e8 by 044c. Its Ref is
`45320c5935381eb58f165f9d7d1e351d70ef561decbf7f0f286f2b0a6b472c4f`.
O1's proof verifies only O1. Even a verified repository path for B1
supplies no signature on O1. For a negative control, let K sign a third
claim about X1 giving 1100. Authorship passes. Comparing elapsedMs with
B1's ms fails. K's signature alone cannot check the transcription.

## 2. Identity and content

Vary X1 independently. Unless specified, supply B1. Check the exact
target before the content. For a changed block with a recomputed CID,
use that new version in the target too.

| Change | Expected check |
|---|---|
| Original, or X2 with B2 | matched |
| Change Run-1 to run-1, or D to did:plc:yk4dd2qkboz2yv6tpubpc6co | matched, distinct target, no path established |
| Replace R with 512 letters, or with `x.:~_-` | matched |
| Use 513 letters, an empty R, a single dot or two dots | invalid-at-reference |
| Use a handle, uppercase web hostname, DID path, or PLC identifier containing 1 | invalid-at-reference |
| Change scheme to AT, add trailing slash, fragment or query, or write %52un-1 for R | invalid-at-reference |
| Replace collection with Org.example.run or org.example.run-time | invalid-at-reference |
| Replace collection with org.example.Run | invalid-record, valid locator with different collection |
| Empty version, raw CID, uppercase CID or change final 4 of C1 to 5 | invalid-at-reference even without B1 |
| Omit B1 | unavailable |
| Supply B2, truncate B1 or give the UTF-8 JSON for B1 | record-mismatch |
| Reverse map entries, repeat ms, append null or encode 1000 with four argument octets, recomputing CID | invalid-record |
| Omit $type or change it to an integer, recomputing CID | invalid-record |

Add a nested map with integer $type = 1 to B1. Use this exact 44-octet
block with version `bafyreihjtn4kgwqmpryn7fmevihnrdcudlmpeohf3gciw4cztq6keemusy` at L.

    a3626d731903e86524747970656f6f72672e6578616d706c652e72756e666e6573746564a165247479706501

Expect `matched`. Only the top-level $type must equal the collection.
A separate application check may reject the nested value.

An unusable AT reference with three Text fields and absent context still
passes the generic target check. Adding pointer context to X1 fails the
chapter 02 body check before native interpretation.

## 3. Which question is being answered?

Assume complete history reads of a view holding O1 alone. Incoming at X2
returns zero rows, even if the native repository now holds B2. Add O2.
Exact incoming at X1 and X2 now gives positions (O1,0) and (O2,0)
respectively. Location at ("at", L) returns both. Add an assertion U
with two observed pointers to External("at", L, ""). The same location
lookup adds (U,0) and (U,1). Neither new position passes §1 of chapter 18.
A second copy of U adds no rows. Each position here abbreviates the
complete [chapter 04](../../spec/alg2/04-coverage.md) keyed pointer row.

For X1 assume these established facts about L, with v1 through v4
independently ordered repository commits. Each row is a separate check.

| Commit | Fact or report | Available block | Path | Content |
|---|---|---|---|---|
| v1 | C1 | B1 | present | matched |
| v1 | C1 and a failed fetch | none | present | unavailable |
| v2 | C2 | retained B1 | different, C2 | matched |
| v2 | C2 | B2 only | different, C2 | record-mismatch |
| v3 | absence | retained B1 | absent | matched |
| v3 | service reports missing, only v1 has path evidence | none | unknown | unavailable |
| v3 | absence and C1 both established | B1 | conflict | matched |
| v4 | C1 | B1 | present | matched |

The first, third, fifth and last rows show replacement, disappearance and
return. X1 recurs. No event adds an objection or retraction to O1.
Unordered v1 and v2 would show disagreement in content across snapshots
without establishing which replaced which.

## 4. Same verdict, changed evidence

At each of v1, v2 and v4 select the observation matching the established
version. At v4 reuse O1. Assume a verified K proof for each observation at its own Ref.
Require exactly one observed External and one elapsedMs Number per body.
Check the transcription against the matched block's integer ms. Supply
the checked pair (citation External, elapsedMs Number) as one relation
row in each run. Keep every other invocation choice fixed. Divide by 1000 for seconds, obtaining 1 and 11/10.
For these inputs division always gives Some. The budget is 6/5 seconds.

At the same program pin project to support rows (question = locator Text,
verdict = seconds ≤ 6/5, witness = citation External). Project these to
(question, verdict) as verdicts. Select verdicts, designate support as a
candidate and use unit "native AT reference" on both sides. Apply
[chapter 10 §4](../../spec/alg2/10-observations.md#4-comparing-declared-support).

- Both Answers contain only (L,true). Each has one witness.
- Candidates differ. Removed support is {(L,true,X1)} and added support
  is {(L,true,X2)}. All four other comparison relations are empty.
- Repeating at v4 with the same X1 input as v1 gives the same Answer,
  Candidates and Basis as v1. With the commit evidence in verification
  context, evaluation and Replay differ.

For those checks keep the exact extraction and path premises, including
the blocks, commits and relied-on evidence in chapter 15 context. With
the original evidence and authority the v1 claim can be verified offline
after v3. Withhold B1 from that evidence. The original claim remains
unverified even if O1 and B2 are available. A separate question asking
only what K signed can still recover 1000 from O1 with its proof.
