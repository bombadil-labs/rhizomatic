# Assertion bytes · preview.1

[Chapter 02](../../spec/alg2/02-assertion-bytes.md) uses deterministic CBOR. Hex below describes
the octets directly. Ignore spaces and line breaks. Each block is complete. Astra derived the
layouts by hand and evaluated the hashes with sha256sum and OpenSSL. K is the public test value
from [RFC 8032 §7.1, test 1](https://www.rfc-editor.org/rfc/rfc8032.html#section-7.1).
These examples require no private key or signature.

## A · One fact

Generation 2, profile preview.1, author K, no times. The single pointer has role "x", Bool true
and no context. Expect success. The array begins with its eight-item header, a 20-octet domain,
generation and a nine-octet profile. K has a two-octet byte-string header.

Body, 78 octets

```text
88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
f6 f6 f6 81 83 6178 82 00 f5 f6
```

Ref payload

```text
e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655
```

Message for K, 97 octets

```text
85 70 7268697a6f6d617469632e70726f6f66 02 69 707265766965772e31
5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
5820 e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655
```

For another signing key, replace only the 32 payload octets in the first Bstr of this message.
The assertion and address above remain fixed.

## B · Order, context and exact values

Same generation, profile and author. Authored at −1 microsecond, valid on [0,10).
The first pointer has role "x", Number −3/5 and no context. The second has role "to",
Entity with the single octet 41 and context "c". Expect success. CBOR negative integers encode
−1 with argument 0 and −3 with argument 2.

Body, 89 octets

```text
88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
20 00 0a 82 83 6178 83 01 22 05 f6 83 62746f 82 05 4141 6163
```

Ref payload

```text
66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36
```

Message for K, 97 octets. Fable derived it independently and Astra checked it against the
message for A by replacing the final 32 octets with the digest of B.

```text
85 70 7268697a6f6d617469632e70726f6f66 02 69 707265766965772e31
5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
5820 66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36
```

## Target fragments

Each row is the complete target array only. For a body test substitute it for A's target
`82 00 f5`, leaving the final context null. The resulting body must be accepted. Adjacent groups
of hex digits concatenate.

| Target | Expected octets |
|---|---|
| Text U+00E9 | 82 02 62 c3a9 |
| Bytes with media "a/b" and no octets | 83 03 63 612f62 40 |
| Time −2⁶⁴ | 82 04 3b ffffffffffffffff |
| Time −2⁶⁴−1 | 82 04 c3 49 01 0000000000000000 |
| Number 2⁶⁴ | 83 01 c2 49 01 0000000000000000 01 |
| Ref of B | 82 06 5820 66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36 |
| Key K | 82 07 5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a |
| External ("s","l","v1") | 84 08 6173 616c 627631 |
| External ("","","") | 84 08 60 60 60 |
| Occurrence at position 1 of B | 83 09 5820 66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36 01 |

## Refusals

Start each row afresh. Replacements are literal octets. No expected Ref is supplied except where stated.

| Input | Result |
|---|---|
| A followed by 00 | invalid-encoding |
| A missing its final f6 | invalid-encoding |
| A with generation 02 replaced by 18 02 | invalid-encoding |
| A with role 6178 replaced by 61ff | invalid-encoding |
| A with target 82 00 f5 replaced by 82 04 c2 41 01 | invalid-encoding |
| A with target 82 00 f5 replaced by 82 04 c2 4a 00 01 0000000000000000 | invalid-encoding |
| A with target 82 00 f5 replaced by 82 04 f9 0000 | invalid-encoding |
| A with target 82 00 f5 replaced by a0 | invalid-encoding |
| A with target 82 00 f5 replaced by 9f 00 f5 ff | invalid-encoding |
| A with domain's first character 72 replaced by 73 | invalid-encoding |
| A with generation 03 and final f6 missing | invalid-encoding |
| Only 81 74 7268697a6f6d617469632e617373657274696f6e | unsupported |
| A with final profile character 31 replaced by 32 | unsupported |
| A with generation 03 and entire pointer list replaced by 80 | unsupported |
| A with entire pointer list replaced by 80 | invalid-body |
| A with initial 88 replaced by 89 and one f6 appended | invalid-body |
| A with target 82 00 f5 replaced by 83 01 00 02 | invalid-body |
| A with target 82 00 f5 replaced by 83 01 01 00 | invalid-body |
| A with context f6 replaced by 6163 | invalid-body |
| A with target 82 00 f5 replaced by 82 0a 00 | invalid-body |
| A with target 82 00 f5 replaced by 82 06 40 | invalid-body |
| B with fraction 83 01 22 05 replaced by 83 01 25 0a | invalid-body |
| B with upper bound 0a replaced by 00 | invalid-body |
| A with B's Ref supplied as expected | address-mismatch |
