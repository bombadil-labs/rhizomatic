# Portable coverage evidence · preview.1

Astra assembled these bytes by hand from [chapter 06](../../spec/alg2/06-receipts.md).
Ignore whitespace inside hex. Each block is one complete item. The last three are ordinary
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
