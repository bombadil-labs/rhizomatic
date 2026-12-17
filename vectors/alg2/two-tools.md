# Can a correct value set hide a wrong mapping?

Run [Connect](connect.cbor), the reader who keeps both answers
in [pressure test 1](../../spec/alg2/pressure-tests.md#1-can-a-stranger-connect-two-tools-without-teaching-them-each-others-vocabulary).
The [earlier example](relations.md#two-tools-on-supplied-rows)
began with local Text labels. Here all three columns of a mapping
come from one signed assertion. A build verdict says ship too.
Adding it by mistake would leave the set of values unchanged.

The [program](../../spec/alg2/11-program-bytes.md) is 5,779 octets,
SHA-256 `80b14c1fd2a8dd55e2aefae4e33acc070e456c4079ff59a9d0097a384a547a34`.
Pin it directly. No imports. Supply entity = Entity(R), dest =
Entity(release) and curator = Key(J). Use the UTF-8 octets of
the indicated names for Entities. Select answer and contributors.
Use history, no cutoffs, all permissions granted.

## 1. Who published what?

Use [assertion bytes](../../spec/alg2/02-assertion-bytes.md)
and [proofs](proofs.md). K, J and L use public Ed25519 test
fixtures 1, 2 and 3 of [RFC 8032 §7.1](https://www.rfc-editor.org/rfc/rfc8032.html#section-7.1).
L is `fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025`.
All times absent. Give each body one author proof except where
explicitly omitted. Each letter below abbreviates its Ref.

| Body | Author | Pointers in authored order |
|---|---|---|
| e | K | subject Entity(R) in build, status Text(ship) |
| s | L | verdict Text(block), subject Entity(R) in desk |
| b | K | subject Entity(R) in build, verdict Text(ship) |
| t | K | subject Text(R) in build, status Text(ship) |
| r | K | reviewer Entity(R) in build, status Text(ship) |
| m | J | filingRole Text(subject), context Text(build), valueRole Text(status), destination Entity(release) |
| n | J | filingRole Text(subject), context Text(desk), valueRole Text(verdict), destination Entity(release) |
| w | J | negates Ref(n) |
| u | J | negates Ref(m) |
| d | K | negates Ref(n) |
| x | K | negates Ref(e) |
| p | J | m's four pointers in reverse order |
| q | J | m with valueRole Text(verdict) instead of Text(status), then an extra context Text(build) at 4 |

Only the words “in build” or “in desk” set a pointer's context.
The mapping's context pointer has no context of its own.
All numbering starts at zero.

| Body | Octets | Ref in hex |
|---|---:|---|
| m | 157 | `42832e882e8103e5e8d48e5782d4aafe47a63f62bb3b41e328947aee34eb0462` |
| n | 157 | `b5aa04ea7133b87ccabb6701a7de88463cfc5522d468c4a507d0676a8f9f38c8` |
| e | 106 | `c960ae71460ecc1e1b5cabfdf4fc5e118668aa67ad917d2d02d97459d7809ce6` |
| s | 107 | `f3c68b5fa4a7e277cc5311d46153e0ebee03c3d66a4317b16fa299097efc2f4e` |
| b | 107 | `1711dcaef33b81e55d4e03db6a01bd0b8940090a1c92a4d256258fe25cc5bf1c` |
| t | 106 | `e6d868660d754926e2c11a9e1771e1f9b45f937a0a967854e3f55b957093b637` |
| r | 107 | `9ad27e6a93657b071d18e133d00394ccee84d087cb314b59915a855a05d368de` |
| w | 117 | `32216aad091321a1d7edfbef76566b1c008b25e48eb22edc1ec51006c71daa1e` |
| u | 117 | `4e0d951a6950d9c35819cefa6926981e053b1735b97a009ffc895f7cba589d1f` |
| d | 117 | `a37806c74e18386e744553e764b1594da4d86609fcd77077a446ba879226e8ee` |
| x | 117 | `2954bee73a47b23fd0c4a07a4fc596b0a16a8536ecfa0fb806abfc7b6887f1aa` |
| p | 157 | `c3f0a7d2b5d03443a7a19ef460e5955d9b33dcc7148b69a5f6d48934be81e875` |
| q | 176 | `6e7fbdbdfaf436c124b459c801d7f844bf5f089247ca1f4282339384a7f6fb23` |

Use three components C, E and S with respective source Entities
tools/C, tools/E and tools/S, boundary byte 01. Bind catalog to
C and tools to the ordered union (E,S). Engineering E revision
01 holds e,b,t,r. Support S revision 01 holds s. The following
numbers are single revision octets in hex for C. Changes from
01 are independent. The last case also changes E.

| C | Holdings in C | Other change | Contributing mappings in output order |
|---|---|---|---|
| 01 | m,n | none | m,n |
| 02 | m,n,w | none | m |
| 03 | m,n,w,u | none | empty |
| 04 | m,n,d | none | m,n |
| 05 | m,n,p | none | m,p,n |
| 06 | m,n,q | none | m,n |
| 07 | m,n | omit n's proof | m |
| 08 | m,n,w | omit w's proof | m,n |
| 09 | m,n | E revision 02 adds x | n |

Use [chapter 06](../../spec/alg2/06-receipts.md) separately
for each question in each component. Issue one complete
receipt by K, qualification 1, and one observation by J of
that receipt with token byte 01. Accept just this issuer and
observer with the exact observation Ref. Sign both as authors.
Use the full committed typed response and one assertion
candidate per distinct returned Ref of a containing body,
in Ref order. A proof travels in its response row.
Omitting a proof in 07 or 08 gives a committed empty proof
answer. Withholding an answer below removes the response
and its body candidates while keeping the coverage evidence.

## 2. Follow the positions

| Instructions | What to check |
|---|---|
| 0–4 | Request one key (destination = release, root = R). Construct the singleton role negates. Read incoming destination at Entity(release) in C. Project distinct mapping Refs. |
| 5–10 | Read bodies and proofs in C. Filter each side to J, match on the same Ref and project the verified Refs. |
| 11–12 | Correct the verified mappings in catalog. Read pointers of the survivors. |
| 13–17 | Count positions for each (Ref, role) before extraction. Keep only roles with exactly one occurrence. Check the destination role and its exact target again. |
| 18–25 | Extract Text. Join the destination to filingRole, context and valueRole on the containing Ref at every join. Project the dictionary with Some of the mapping's context text. |
| 26–30 | Ask both tools for incoming at Entity(R) with no other constraint. Match (context, role) against the dictionary. Ask for pointers once per distinct retained Ref in each component. |
| 31–35 | Pair filings and pointers of the same Ref at different positions. Join on the whole (context, field, role) where field is the value pointer's role. Extract Text. Keep the mapping, source and both positions with the requested destination and root. |
| 36–38 | Correct distinct matched source Refs in tools. Keep rows whose source survived. Export these rows as contributors. |
| 39 | Summarize for the key from 0. Declare values = collect(row.value) and then count = count. Export as answer. |

Both corrections use the same tests with S, H and P bound to
the indicated slot. Suppress if both claimed authors have their
respective proofs and agree. Otherwise dispute if both have their
proofs. Ignore otherwise. Evaluate both tests. A matched tool
record needs no proof merely to contribute. Connect also requires
the target's proof before it honors a correction. This is stricter
than the [example in discovery §4](../../spec/alg2/08-discovery.md#example-policy-for-verified-self-retraction).
Take 09, give E the fresh revision 03 and commit an empty proof
answer for e. x is now ignored and e contributes again. Both
results equal the m,n rows. A reader who wants K's withdrawal
to hold without e's proof uses the discovery §4 rule in a
different program.

At 01, t never enters 27. The four incoming rows there in
order are b,r,e,s. At 28, r misses on role. At 30 the keys
are b,e,s. At 32 the extra build verdict of b remains.
At 33 its (Some(build), verdict, subject) misses. Separate
tests for each field could falsely admit it. Among e,s,b the
unmatched set is {b} here and {s,b} at 02. At 02, s already
misses at 28, so no pointers request for s.

Read contributors in field order destination, filingPosition,
mapping, root, source, value, valuePosition. All rows carry
Entity(release) and Entity(R). The remaining columns are

| Filing position | Mapping | Source | Value | Value position |
|---:|---|---|---|---:|
| 0 | m | e | ship | 1 |
| 0 | p, only at 05 | e | ship | 1 |
| 1 | n | s | block | 0 |

Take just the rows specified in §1. In answer, count counts
these rows. The key is the requested pair. Values are distinct
in Text order. At 01, block comes from contributor 1 and ship
from 0. At 05, block comes from 2 and ship from 0 and 1.
The count rises to three even though only two sources and
two distinct values contributed. At 03 the requested key
still has one answer row with count zero and an empty set.

- At 02 w suppresses n. At 03 u also suppresses m. At 04
  d disputes n and leaves it standing.
- At 06 q's repeated context at positions 1 and 4 makes its
  count two even though the Text is the same. It cannot
  license b. At 07 n never enters 11. At 08 w is ignored.
- At 09 the mapping m survives. The correction at 37
  suppresses e. Block is the only value left.

Two variations test the curator. Give C a fresh revision for each.

- **0a.** Start from 01. Add z by K with q's first four pointers,
  without the repeated context. It has 158 octets and Ref
  `27df1b625fe78abbacea8bd4efdaf8f47a3b8602d89f2215be475c46beb8d166`.
  Supply proofs of z by both K and J. J's co-signature does not
  make J the author. z falls at 7. Both results equal the m,n rows.
- **0b.** Start from 01. Replace J's proof of n with K's.
  n falls at 8. Both results equal the m rows.

These are [standalone typed sets](../../spec/alg2/05-typed-bytes.md).
Each line applies to every case with those contributors.

| Mappings | Item | Octets | SHA-256 |
|---|---|---:|---|
| m,n | answer | 110 | `5908ec3ca1b63be159f3910f5fd70a38ed34264e83c82cdab7eb9cbaed4c7b02` |
| m,n | contributors | 297 | `420c6ca9c9e921152ec7a175781c5f8e68bd53bec37ae5d4f402ed328d6e4ffc` |
| m | answer | 104 | `ea429cca4ffce15d12fd5fe6a0230519df74a0318d598c8fd0b703862b2998f2` |
| m | contributors | 206 | `328abc99ca9b2e8713576a6317ccdbe6c0c446b8689c4f0dd00e2524355f263b` |
| empty | answer | 99 | `f6ccf80e4d8836cd4fcf2cc72cdb8dc2d9adb70646270b46e1e94c24222a266c` |
| empty | contributors | 116 | `839d86667d5d06555e359762c9b88f1b7c814fa2d6a5850479dba0eb40ce5a39` |
| m,p,n | answer | 110 | `59498728bd2c2a7f1c0d93472c18a3a0606dd298256b4db8ca33ad4c9af2f980` |
| m,p,n | contributors | 387 | `ccd8faedc0ab0629c52dc218dd62043d5dbf8a0accab69ffcdc9e8709ddb7772` |
| n | answer | 105 | `d0c73f51ef80a8e5939f8cff8edfb0c2657fa9082298c5516666f077c8ce01b8` |
| n | contributors | 207 | `bd44315ec0451e47a8535f899bf29ea8bf48a32dc3fe5c1a00d2ce1c09a38003` |

## 3. Which questions disappear?

Use the following order for these byte checks. Visit seeds in
Ref order and append newly admitted sources. Within a visit,
take incoming first, then necessary endpoint fields in field
name order, sharing identical reads. Each ordinary read uses
key order then component order. Write I(y) for incoming with
role negates and target Ref(y). The two other incoming keys
are the ones in §2. Each item in the table lists logical uses.
Brackets repeat the enclosed requests for each named Ref.
For tools ask E then S for each key.

| Site | 01 | 02 | 03 |
|---|---|---|---|
| 3 | destination at release | same | same |
| 5 | body m,n | same | same |
| 6 | proof m,n | same | same |
| 11 | I(m), I(n) | I(m), I(n), [body, proof] w,n, I(w) | I(m), [body, proof] u,m, I(n), [body, proof] w,n, I(u), I(w) |
| 12 | pointers m,n | pointers m | none |
| 27 | incoming at R | same | same |
| 30 | pointers b,e,s | pointers b,e | none |
| 37 | I(e), I(s) | I(e) | none |

At 02 the endpoint batch at n uses entries 7,8,2,4.
The last two were already checked at 5 and 6. No new
physical answer for either. At 03 the incoming read at R
still runs, even with an empty dictionary. Both tools
owe complete answers. No matched source needs correction.

Take just the first use of each (component, question).
Concatenate its request bytes, its observation Ref payload
or its response bytes in that order of first use, separately,
without separators.

| C | Items | Octets | SHA-256 |
|---|---|---:|---|
| 01 | requests | 2129 | `e6a06b89224fb6e5de23b61f68edcdd1a5f7988687064c43e453f08c22a2ba71` |
| 01 | observation Refs | 672 | `0099524efe42a2369858569c9c3e88f6ff889dfb7c476d03cdd9273d78d7b41f` |
| 01 | responses | 4820 | `30ae4f36e736c480bee27b6c96adefde8e4f785624222425faff88351b43f6f3` |
| 02 | requests | 1904 | `345aef075498803cb2aa50b28e8740aa6553077e7809d067ab69628d7b6d8feb` |
| 02 | observation Refs | 608 | `24fcfad992d1d4fa27f5b012d88dcac237191f8ae6c5af6483aadfa5acc2bd5c` |
| 02 | responses | 4587 | `ddaecfd6009d8e3b4344c7cf1d106c4db415b468236d67e75b879712ded735f4` |
| 03 | requests | 1481 | `9a8f45ef9b6e24fec2f8cd42b3a91ffb8b7a46e3e9eb9adda4e68dc7a34557cf` |
| 03 | observation Refs | 480 | `25564b9da9b27f7996f25a27a7114870478413c0d416f0184bf7630216505ec3` |
| 03 | responses | 3964 | `e2e42c79e2476b9193911ce136dae9c79f9323226a9fd76dc23f188db4bb4660` |

Withhold any single first answer. Require incomplete at the
instruction in its row above, including I(n) in C at 11.
At 02 withholding the proof of n stops at 6. Withholding
the proof of w stops at 11 and prevents I(w). Either
differs from a committed proof miss. At 01 withholding
S's empty pointers(b) stops at 30 even though b is about
to lose at 33. Withholding E's empty I(s) stops at 37.
Withholding only S's incoming at R in 03 stops at 27.
No refusal returns either output.
