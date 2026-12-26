# Portable coverage evidence · preview.1

Astra assembled these bytes by hand from [chapter 06](../../spec/alg2/06-receipts.md).
Ignore whitespace inside hex. Each block is one complete item. The three in §2 are ordinary
assertion bodies. For the decisions in §3, take author proofs as given unless varied.
[Chapter 03's cases](proofs.md) separately exercise the proof bytes.

## 1. Question

Use source Entity with octet 53, revision 01, boundary 50 (all hex), no cutoffs and history.
Ask for body at the Ref of [A](assertion-bytes.md). The embedded key type is a named record
with one field ref of type Ref. The request q occupies 89 octets.

```text
8a 72 7268697a6f6d617469632e72657175657374 02 69 707265766965772e31
4153 4101 4150 80 f6 64 626f6479
82 82 0e 81 82 63 726566 06 81 5820 e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655
```

SHA-256 for transcription only `4e6767e0ea91b9af7d2432a95775035d1ea1ac1ab51c7ab62930bf0bc78fc57b`.
Use the full item in both inner arrays.

| Variation on q | Standalone result |
|---|---|
| Rename the component or remove a second accepted issuer | Identical bytes |
| Replace the history null with integer 0 | Distinct valid request at Time(0) |
| Replace cutoffs with [[1,0,false],[3,−1,true]] | Valid, accepts timed bodies at −1 or 0 only |
| Reverse those cutoffs or repeat one | invalid-request |
| Replace false with integer 0 in the first cutoff | invalid-request |
| Empty boundary, or index "Body" | invalid-request |
| Replace the key record by a bare Ref, or add context to the body key | invalid-request |
| Change generation to 3 and remove the key, repairing the array count | unsupported |
| Change generation to 3 and truncate the last octet | invalid-encoding |
| Append a null after the complete request | invalid-encoding |

## 2. Evidence bodies

K and J are the two public keys in [the proof cases](proofs.md). K issues C, a complete receipt
with qualification unknown for [response H](typed-bytes.md). Its inner array occupies 125 octets.
C occupies 239 octets.

```text
88747268697a6f6d617469632e617373657274696f6e0269707265766965772e
315820d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f7
07511af6f6f68183737268697a6f6d617469632e636f76657261676583037061
70706c69636174696f6e2f63626f72587d838a727268697a6f6d617469632e72
6571756573740269707265766965772e3141534101415080f664626f64798282
0e81826372656606815820e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18
a2f5e8f42c897c365026550258200582d3b9e6092bc8e7bb1fc696af8e6170e3
367b36306db54fc4722bafbd7c7df6
```

Ref `cf2e0f4546a22b0768e015f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff2`.

J observes exactly C for (q,K) under token 07. The observation O occupies 278 octets.

```text
88747268697a6f6d617469632e617373657274696f6e0269707265766965772e
3158203d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12a
f4660cf6f6f68183767268697a6f6d617469632e6f62736572766174696f6e83
03706170706c69636174696f6e2f63626f7258a1848a727268697a6f6d617469
632e726571756573740269707265766965772e3141534101415080f664626f64
7982820e81826372656606815820e37208280cc02adb1b4aa5bb87ed817ea8e0
b5ca18a2f5e8f42c897c365026555820d75a980182b10ab7d54bfed3c964073a
0ee172f3daa62325af021a68f707511a4107815820cf2e0f4546a22b0768e015
f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff2f6
```

Ref `eeb43e02befda77e90fd2d32bf1568527dfdf24704f5e6109c4efdf75f2c053d`.

In an alternative history J establishes silence for (q,K) under token 08. The observation S
occupies 244 octets. Observation tokens have no implied order.

```text
88747268697a6f6d617469632e617373657274696f6e0269707265766965772e
3158203d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12a
f4660cf6f6f68183767268697a6f6d617469632e6f62736572766174696f6e83
03706170706c69636174696f6e2f63626f72587f848a727268697a6f6d617469
632e726571756573740269707265766965772e3141534101415080f664626f64
7982820e81826372656606815820e37208280cc02adb1b4aa5bb87ed817ea8e0
b5ca18a2f5e8f42c897c365026555820d75a980182b10ab7d54bfed3c964073a
0ee172f3daa62325af021a68f707511a410880f6
```

Ref `0f9756d6f53c186c68067890b42e87569acf34925855ee8b41500072cb346cc1`.

## 3. Offline decisions

Start each row with one component, accepted issuer K, trusted observer J, independent pin to O,
O and C with author proofs, H and body A. U is K's receipt with null answer in place of H's digest.
For deliberate changes to evidence content, rebuild all enclosing bodies, addresses and proofs
and use fresh observation tokens and pins unless the row tests an old pin. Every successful
probe below has qualification unknown.

| Variation | Probe | Strict read |
|---|---|---|
| As given, even with repeated deliveries or another valid signature by K on C | complete | H |
| Drop H or A | complete | incomplete |
| Replace H with the explicit empty relation E | complete | incomplete |
| Omit C, or supply only J's co-signature on C | incomplete | incomplete |
| Supply only K's co-signature on O | incomplete | incomplete |
| Rely solely on the package's choice of J and O | incomplete | incomplete |
| Change requested revision to 02 and keep old evidence | incomplete | incomplete |
| Supply S instead of O at the old pin | incomplete | incomplete |
| Pin S alone | incomplete | incomplete |
| Pin S and add another accepted issuer with an established matching complete receipt for H | complete | H |
| Add an accepted issuer whose observation lookup failed | incomplete | incomplete |
| Receive U later, retain the original pin and O | complete | H |
| Pin a new observation listing only U | unavailable | incomplete |
| Pin a new observation listing C and U in Ref order | incomplete | incomplete |
| Drop U from delivery while that observation still lists it | incomplete | incomplete |
| Repeat C's Ref within O or reverse a two-member array | incomplete | incomplete |
| Put an extra pointer on C or put a byte string around its embedded q | incomplete | incomplete |
| Supply two unequal accepted bodies at C's Ref, even with H absent (symbolic collision) | identity-conflict | identity-conflict |
| Supply the collision at C's Ref and leave another accepted issuer's pin missing | identity-conflict | identity-conflict |
| Supply the collision at C's Ref but omit J's proof on O, the only route to C | incomplete | incomplete |

Both operations follow O's members even if a second pin fails. Without authentication of O,
neither reaches C through it. Files simply present in a package do not establish a lookup.

The added pointer can form a valid ordinary assertion. It cannot make a receipt under this
profile. S establishes an empty receipt set for K. Only another authority can supply the
receipt needed in that evaluation. Neither S nor U establishes zero result rows.

## 4. Which question did the archive answer?

At [Withdraw](handoff.md#4-what-must-travel), the archive A
has no incoming correction to n. M also has none. Can the
reader use M's answer in place of A's? No. Even the same
answer to the same key belongs to a different question.

Use the [handoff bodies and snapshots](handoff.md#1-what-to-trust-for-this-exercise).
The source is one ASCII octet as shown. Revision is hex 02
for M and 01 for R, E and A. Boundary is hex 01 everywhere.
Use history and no cutoffs. Each body, proof or pointers
key is {ref = the indicated Ref}. Each incoming key has
target Target(Ref of the indicated body) and the stated role.
Include context None for measurement and budget. **Omit**
context for negates. These are the 21 distinct requests of
either rule. Asking again for b's header in M repeats a request.

| Source | Index, role if present, body | Octets | SHA-256 of q for transcription |
|---|---|---:|---|
| R | body O1 | 89 | `eda0adf7b8bf5b7e7e425cc8dac18a7f6c7b2328fafe9345650f6b3b13d570c6` |
| R | proof O1 | 90 | `08c373d1b767878fda3c944b2f4fe57d338d17f55ec683ba9a6ecc91a00dea21` |
| R | pointers O1 | 93 | `b2e03e122a59c15ffdae6a6a83ebd3af0749e9148dd5adeae1050344619da17d` |
| E | pointers E | 93 | `66b84b048f886cea7aaddfc318c90ddf9d0d0fdc58aadc54ff72a5297b789679` |
| M | incoming measurement O1 | 130 | `5bd8351c7e47bdfcc303f74b70ceab39d53e3ede4f58322316a1f9f0bbe70ff8` |
| M | incoming budget E | 125 | `b5f7656590094f85aa49df2995769d627fcf046720fe687ca6ca359c4b076c39` |
| M | body a | 89 | `e6fddfae351146bab3be378fb3c1cd63801ba821aa09db0b885e0e12640cc55b` |
| M | proof a | 90 | `e5cff2b8d0f7b15db035ff4cddb18625da7658aec2746dd4722e0c21887fd6f0` |
| M | body b | 89 | `5b978ccfd84f051d187f7cdb57509ada8f1a37152d8c4bedb8e33ba15684fcbf` |
| M | proof b | 90 | `5a338cf72faf9a4c615ab66554fef437bb78362c998bd2efeaa3a93b0dfb1a78` |
| M | body n | 89 | `2ec909e5389645f7730708b287a6aa2f562eb45edf9cf891a9cb79c87772f4a0` |
| M | proof n | 90 | `c0fc5b2243d318124f16379cc14e53184a0097609775238b96ba7d6a82f195f6` |
| M | incoming negates a | 113 | `4d343e34df76144764a50378c006e486d3dbc2a0b96d037d80294fa8526caeaa` |
| M | incoming negates b | 113 | `05224f762ed32b64fa52d89a76b261f35ae3fbebcf5cd99a65a77143a8bf9658` |
| M | incoming negates n | 113 | `ed2677def4d356ba80a19c885b119378646d3e39d4cab5a135dec7056221c023` |
| A | incoming negates a | 113 | `73254cbd30da58078be6569c1ee561a1435f8ca796df917d023dbe83341e63f1` |
| A | incoming negates b | 113 | `c9527e62ade66d969aa50faedcd6858ad20d4e50988e174aea67d52de3ad1607` |
| A | incoming negates n | 113 | `0843eb4cb005c8dd3955d9481e63bf3871ba6d76a4c7f9499886ef265695e052` |
| A | body b | 89 | `37729d2f277622810623e422c0c5a2f2dc134f05336c87f9ed81fc9f417fe3f0` |
| A | body n | 89 | `75bedcb0d33b869ea11169448ca93ddb81ac9c793ee532e3a2f34c7b52204706` |
| A | proof n | 90 | `0501deb296865adc6985d6e0a4e7badb2f755f17676a0cd08fb8d46636e0d8e3` |

Here is A's full question about incoming negates at n.

```text
8a 72 7268697a6f6d617469632e72657175657374 02 69 707265766965772e31
4141 4101 4101 80 f6 68 696e636f6d696e67
82 82 0e 82 82 64 726f6c65 02 82 66 746172676574 0a
82 67 6e656761746573 82 06 5820
edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a
```

Eight responses have zero rows. Encode each empty set with its
[full result type](../../spec/alg2/05-typed-bytes.md#3-commitments-to-rows).
These digests are response commitments.

| Empty at Withdraw | Octets | Response SHA-256 |
|---|---:|---|
| M incoming negates at a,n and A incoming negates at a,b,n | 114 | `a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768` |
| A body at b,n | 130 | `aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948` |
| A proof at n | 82 | `76e5969c58effe6ab6a323d5c8e138e04d7fe508bcc111eb8e7575ff0eada416` |

Five questions share the first digest. Withhold just the
observation for A at n in that row. [Neither rule can decide](handoff.md#5-try-to-get-the-wrong-answer)
from the remaining evidence. Changing the threshold alone
preserves all 21 questions.

### Change the revision

At [Restore](handoff.md#2-run-each-rule), A adds m, which
negates n. A's incoming negates request at **b** still has
an empty answer with the first digest above. Change only
A's revision from 01 to 02. The request still occupies
113 octets. Its SHA-256 for transcription changes from
`c9527e62…` to
`391c91b3969b75cfb260e902c9a01e7aae9d8f4f1639a00ce083d1ef7afa5f63`.

### Change the key

Keep A's coordinates and clock. For incoming use the same
target as in the hex block. K is the [test key](proofs.md),
L the [literal locator](at-references.md#1-source-and-observer).
These are separate encoding cases. They confer no authority
to read A. The all key requires batch access to issue.

| Index and key | Octets | SHA-256 of q for transcription |
|---|---:|---|
| incoming, role negates and context None | 126 | `a6226cdf2aa8d9534cb35afbf95df2a683c6343b4f694ad7cceef262d727752a` |
| incoming, role negates and context Some("") | 127 | `21b8c566901971c93897d3e17f18922728fb38c88ade5da0da1f266505092a78` |
| incoming, target alone | 98 | `9729fef195d038717559bda56d77c978afd3765de57bc6ad5a659936535bbacc` |
| incoming, context None without role | 111 | `3aed78851d4fee052da0180ce2d6fab83efb5f53551123f33476732c182e1455` |
| author, author K | 94 | `2cab6e09c377b1f47e96ac1844d266fe9030fde4210592616be32b89c4cbcd38` |
| location, locator L and scheme "at" | 127 | `39c948206a63f0c6c3d74dcb0d56c247ed74f9aea1069c00127c2f19d4d63e21` |
| all, empty record | 48 | `5576d4cf2fe5320179f5137ed65a07bce62953ff0369f46a79ec9fb555efd9cc` |

For the first two the empty response has 126 octets and
digest `d70fd52f899a680e857f219188af5c51cb77a5f82c12ec0152db99b596bb0bf4`.
Adding the context field changes the schema. Changing its
value preserves the schema and changes q.

For target alone and context None without role see the
[107- and 119-octet empty responses](typed-bytes.md#6-empty-incoming-results-with-different-key-schemas).
For the remaining schemas use these hypothetical empty
sets to check the type independently of the holdings.

| Empty response | Octets | SHA-256 |
|---|---:|---|
| pointers | 104 | `5e34da3baeba06bc890376e7304737b53fcf09e08dbe3ffb78d88f2f82636616` |
| author | 133 | `a608425052dbb92daa2ec47895bf6ce84fa4e5cffa25b7c9dce071a46631fb88` |
| location | 117 | `969feef24da244a9b137072262329beec6a81d1794d754621b104f83f01e695d` |
| all | 124 | `14573c207472f9e34d66782b399eb503cf6393babdbecefbba185f8cc3033407` |

### Change the clock

Start again at [§1](#1-question). Change only the fields shown.
Let D = 2⁶⁴. The last row uses cutoffs
`[[0,1,false],[1,−D−1,false],[1,−1,false],[1,−1,true],[1,0,false],[2,0,true],[3,0,true],[4,0,false]]`.
Keep every triple even when their intersection admits no body.

| Change | Octets | SHA-256 of q for transcription |
|---|---:|---|
| at = 0 | 89 | `5a2e2728deea91341befc26cc94f94121695c221e4548c0f5447c73fd6077e87` |
| The two cutoffs in §1 | 97 | `b36f890d225d906e9126b8b4d3acea9bd2499bf24e97a9e1b8810881840c03c3` |
| at = D and all eight cutoffs | 141 | `0281f5f96d23f19d650862fdc31dc70bf400773fd3d098ef214aa7a9a2229ec6` |

Swap either pair of adjacent unequal times within op 1,
swap false and true at −1, or duplicate any triple. Each
gives invalid-request. Replacing −D−1 by a negative bignum
with a leading zero gives invalid-encoding.

## 5. Did the archive report zero rows?

Take q from the [hex block in §4](#4-which-question-did-the-archive-answer).
It asks A about incoming negates at n at Withdraw. Let D be the
digest `a102b480…` of the 114-octet empty response in that section.
K and J are the [public test keys](proofs.md) used in §2.

Read the two bodies together. **Z** says the response to q is
complete and commits to D. **P** says K issued just Z for q at
observation 01. Compare D with the digest of the empty set at
q's response type to see the claim of zero rows. Qualification
1 concerns other profiles in the inventory. It says nothing
about the number of corrections.

Use the [two assertion forms](../../spec/alg2/06-receipts.md#2-two-ordinary-assertions)
throughout. Embed all 113 octets of q as the first array item.
Z and P have inner lengths 149 and 185. Each body and its
detached author proof occurs once in the [withdrawal file](handoff/withdrawal.cbor).
The other rows in the table are alternatives. Tokens are one octet
in hex and imply no order. In a member list a letter stands
for the raw Ref payload of that body.

| Body | Claimed author | Inner array | Body octets | Ref |
|---|---|---|---:|---|
| Z | K | [q, 1, D] | 263 | `f6b38162f16131bab3d44b5cf77a2a2805e5070e434cb47e1f493dc67aaba96f` |
| P | J | [q, K, 01, [Z]] | 302 | `af3f0549e28d73d1d8e59f0837a2f53e964de880fcafce18e3269b3f1be5ced5` |
| W | K | [q, 1, null] | 230 | `c4663110a9d8172796456701b11d3ec69b28cbff1435b7c17fb7f96eb8b2e78f` |
| T | J | [q, K, 02, [W]] | 302 | `1569668c3e05e58e733850ab1ac03835991a0ae56ffad43e08c8e668f9a09f6d` |
| S2 | J | [q, K, 03, []] | 268 | `30fc3e350e000f7fd2ed03feb409477dd440463df197d4bfe2f778a212739ae8` |
| Both | J | [q, K, 04, [W,Z]] | 336 | `7570c7691d6ccf863e32c594701aca5e5351d11d8445dab98c354f53f005251c` |
| Self | K | [q, K, 05, [Z]] | 302 | `d2d5509a3f08cad9def7c01a978e05fdd846919aa4331a3e93dbabdd6dda36f9` |

For transcription, sign Z with test 1 and P with test 2 as
in [chapter 03](../../spec/alg2/03-proofs.md). Each proof is
167 octets. SHA-256 of the complete proof is
`dbe0ded37b788da9882ca037df2fdea02c48fc17449eaa5e33115e4ca07db2b1`
for Z and
`1baefb6309ac322199b13285daa57ad95de737e67a0e3d77f5151eef75933224`
for P. A co-signature by J on Z preserves Z's Ref and
cannot establish K's authorship.

W reports unavailability. T lists one receipt. S2 reports
silence and lists none. Losing P in transit gives the reader
no such report. Both keeps the contradiction in Ref order.
Self reports K's own set. A reader decides separately which
observer to trust and which observation to pin.

Change just the indicated part of Z. All three are receipts
with a claimed complete answer. The last digest differs from
D and does not commit to this empty response.

| Change | Octets | Ref |
|---|---:|---|
| Qualification 0 | 263 | `c1c0dac12ca7a873854d80da6ccdb2b44752029b78fbd99d5d79fde78a9246d2` |
| Qualification 2 | 263 | `0d5f60c0e6b7a5fb967ce3012ce3ccb70da2c345375ac83c739a988868af2bb6` |
| Answer of 32 zero octets | 263 | `49df1da641fafd6d8a6519a589841209187e9a67e4eaffc5b3786dfecc9035f5` |

### A member that answers another question

For M's incoming negates at n, replace A's source and revision
in q with 4d and 02 (hex). Keep K, qualification 1 and D.
This 263-octet receipt also appears in the withdrawal file.
Its Ref is `0b8ba14f955cc1a5b3aa4d3da4f4c9cacbdf2a3c30aa1c8c563f8f71886ad563`.

In an alternative history change only the member of P to
this Ref. The resulting 302-octet body has Ref
`718528d16f0b4d826e7c1d9b6cab7dbfa66629cb5f120e4c76c32e3dad94edd6`.
It still has the form of an observation. Recognition does
not resolve members. A reader who follows the Ref finds M's
question where A's was required and cannot establish the set.

### When only the assertion survives

Rebuild the enclosing byte string and body after each edit.
These are ordinary assertions. None qualifies as either form
of evidence, even with a valid author proof.

| Edit | Octets | Ref |
|---|---:|---|
| Z with q inside a byte string | 265 | `d220cb7f13afcf4bfd01c9a6fa4d7f895ad0b3015f4ca11be1febaa437b02a67` |
| J observes [q, K, 06, [Z,Z]] | 336 | `fd3adb65498a98c225ed41692d806cc13b837b876dbd3c60435b4233a11f1226` |
| J observes [q, K, 06, [Z,W]] | 336 | `97ce894b9cbf71dc4950bc588ebd1e9b181817ce1e508bff81492eece13338e8` |

The same distinction holds for a second pointer, a present
authored, lower or upper time (each alone), media
"application/octet-stream", an incomplete inner array,
qualification 3, an empty observation token or a 31-octet
member. Adding context "c" to the Bytes pointer violates
the assertion rules themselves and gives
`invalid-body`. Truncating the outer body gives `invalid-encoding`.

## 6. Who agreed that the archive answered?

Keep A's question q, the empty response digest D and the
bodies in [§5](#5-did-the-archive-report-zero-rows). Use **no
response rows**. The reader already knows which issuers to
accept and which observation Ref and observer to trust for
each. These choices come from outside the evidence.

First accept K, observed by J. Then also accept J, observed
by K. The same test keys play opposite roles for the second
issuer. Here are the additional bodies. Each row uses its
own claimed author's detached proof as in §5. Tokens are
one octet in hex. Zero32 means 32 zero octets.

| Body | Claimed author | Inner array | Octets | Ref |
|---|---|---|---:|---|
| ZJ | J | [q, 1, D] | 263 | `aee88d0b732186cde245ebf42e209728b09322a8f5dca66d9b3196b734eeaa7e` |
| WJ | J | [q, 1, null] | 230 | `c052df11a2be267bf9b48234afc1ca551e9229c86b7150d10e93b0fd9cd2cae7` |
| QJ | J | [q, 2, D] | 263 | `d1a07270efd291b8a6238508a908d344c9f6e66672dbb9e3c86d83226eb54b74` |
| DJ | J | [q, 1, Zero32] | 263 | `38373bac57f5c593fbb2d308e1cefb6ad0efbefec27b8395646189addf0441bb` |
| SJ | K | [q, J, 11, []] | 268 | `ed82b9b76d454eba08db087026baca9793bd903fcf1fcd55a3291b1213d060aa` |
| PJ | K | [q, J, 12, [ZJ]] | 302 | `abcf4b41b2908a41b562ebbf49f6429b47cd59360bfb7d6a93c37bc87ec40e16` |
| TJ | K | [q, J, 13, [WJ]] | 302 | `c73f294804b93d1490ad5d7a7415cbd43d898aae6b0bc66d3385144816bebea2` |
| UJ | K | [q, J, 14, [QJ]] | 302 | `f5f879384b8b5051cddc99c1ae88430e0aee8173f2601a9f29a3ad7952e77230` |
| VJ | K | [q, J, 15, [DJ]] | 302 | `de28cc27b7e902b8eb64e3335d276633aa068d9e7ccdace653b258fb413921cf` |

In each row below pin exactly the named observations. A dash
excludes that issuer from the binding. A missing pin leaves
the issuer in the binding. Deliver all required bodies and
author proofs unless varied. On success the qualification
is 1 (none-observed). Complete commits to D. Unavailable
has no digest. List issuers in Key order, J before K.
A silent issuer stays in the evidence.

| K pin | J pin | Decision | Who spoke | Who was silent | Distinct receipts | Distinct author proofs including observations |
|---|---|---|---|---|---:|---:|
| P | — | complete | K | — | 1 | 2 |
| P | SJ | complete | K | J | 1 | 3 |
| P | PJ | complete | J,K | — | 2 | 4 |
| S2 | PJ | complete | J | K | 1 | 3 |
| T | SJ | unavailable | K | J | 1 | 3 |
| T | TJ | unavailable | J,K | — | 2 | 4 |
| S2 | SJ | incomplete | | | | |
| P | missing | incomplete | | | | |
| P | TJ | incomplete | | | | |
| P | UJ | incomplete | | | | |
| P | VJ | incomplete | | | | |
| Both | PJ | incomplete | | | | |

With P and SJ, add PJ, ZJ, TJ and WJ to the delivery.
Nothing changes. Withhold SJ and the result is incomplete
even though P and Z still verify. Pin PJ instead to see
agreement, or TJ to see disagreement. Neither change
requires a different source revision. With no accepted
issuer there is no receipt and the result is incomplete.

With P and PJ, offer only J's co-signature on Z. The
result is incomplete. Adding K's author proof restores
agreement. An invalid extra signature neither supplies nor
removes support. Under the original choice of J as observer
of K, substituting Self and its Ref for P and its Ref
fails even with K's author proof on Self. A reader who
independently pins K as observer and Self as its observation
can use it.

### Whose silence and whose signature?

Start each case afresh. All three give `incomplete`.

- Pin K to (J, P) and J to (J, S2). S2 is signed by J
  and reports silence **for K**. J's set remains unknown.
- Pin K to (J, Self). Include both K's author proof and
  J's valid co-signature on Self. Self still claims K as
  its author.
- Pin K to (J, P) and J to K's observation [q, J, 16, [Z]]
  with token 16 in hex. Include both K's author proof and
  J's valid co-signature on Z. Both lists reach the same
  receipt. Z still claims K as its author. It cannot
  establish J's receipt.

| Item | Octets | SHA-256 |
|---|---:|---|
| J's co-signature on Self | 167 | `e4008592397180abefb44f5ef3b4615396cc66cab59513b59073bd3b62250618` |
| J's co-signature on Z | 167 | `b3a335f26bd882a81c06b561d9ecc36e098cde8a433d9ffe066cb657b672ab4d` |
| K's observation listing Z for J | 302 | `2c5b54b731b5c4efe3a3d320942b0fe552b5e5b1bb46beebf3d81800f24ea1e2` |

### Two proofs of one receipt

Take the deterministic author proof of Z in §5. Keep the
first five fields and replace the signature with these
64 octets. This is an additional verification input under
[03 §3](../../spec/alg2/03-proofs.md#3-checking-one-proof-against-a-body).
The deterministic signing example stays unchanged.

```text
75d4482b07d0e57f3e3aa2727a8e1be995ab0947b0f6033a55d566316db1e876
1ef994856e4648a75f7b36971172c69aa320039257bad3d8ea8de3f8db39c60f
```

The 167-octet proof has SHA-256
`7818b5607623a329bbabbea5a1c53f67bad74aeb2ba5a762a9661c4ebb19a848`
for transcription. It verifies under K and sorts before the
original proof. Either alone authenticates Z. With P alone
pinned and both proofs of Z, keep one receipt and three
author proofs in all. Repeating any delivery changes none
of those counts.

### How far did the reader have to look?

Use [§3's symbolic collisions](#3-offline-decisions).
A collision means two unequal accepted bodies at the
same address. Supplying unrelated bytes with a false
address label does not create a collision.

- Pin Both. Withhold W and put a collision at Z. The
  failure at W does not hide the conflict at Z. The result
  is identity-conflict.
- Withhold J's author proof on Both. Neither member is
  reached through it. The result is incomplete.
- Pin the edited observation in [§5](#a-member-that-answers-another-question).
  Following its member exposes M's receipt for the wrong
  question. The result is incomplete. If instead the
  observation itself names M's question, a reader asking
  about A never follows that list.
- Pin SJ and P. Omit SJ's proof and put a collision at Z.
  The result is identity-conflict. A collision at P itself
  also gives identity-conflict and prevents following P.

### All 21 questions at Withdraw

Use the reader T and the independently stipulated observations
in [handoff §4](handoff.md#4-what-must-travel). For a check
on transcription, take the 21 observation Refs in the order
of the **first table in §4 above**, one per question. The
672 raw octets concatenated in that order have SHA-256
`dc40ac056310fb3baee6956cbb9f7b1cbdb5785fed0ba13e8d7eaee8c237b164`.
This check fixes the order for the example only. The file
cannot choose the reader's pins.

Supply one copy each of the 21 observations, 21 receipts
and 42 detached author proofs. Together they take 18,339
octets. All 21 decisions are complete with qualification 1.
Eight answers commit to the typed empty sets in §4. Withhold
only P's author proof. Only A's question at n about incoming
negates becomes incomplete. Its receipt still verifies.
