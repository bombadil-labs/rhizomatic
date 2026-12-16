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
