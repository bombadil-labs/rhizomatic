# Typed values and response digests · preview.1

[Chapter 05](../../spec/alg2/05-typed-bytes.md) uses the order defined in chapter 01.
Astra assembled the following examples by hand. Each block is one complete standalone item
in hex. Ignore spaces and line breaks. Digests are SHA-256 over the decoded octets.

## 1. Numeric order

The set {2, −1, 1/2} has type Set(Number). Its payload enumerates −1, 1/2, 2.
The first numerator is encoded as 20 hex, which sorts after the other two numerator bytes
if an encoder mistakenly orders by octets. The standalone value occupies 42 octets.

```text
85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31
82 0d 01 83 82 20 01 82 01 02 82 02 01
```

Digest `b8007a3f79cc6addde85f0b7b769cb482152355df605d9b0d092ad7ca4b75e2a`.

## 2. Two relations of the empty record type

No rows, 35 octets

```text
85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31
82 0d 82 0e 80 80
```

Digest `6afb32716ab2541ad3bbfbe02368a42e7c90d31c5b7115f67de1f123e8b470cf`.

One empty row, 36 octets

```text
85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31
82 0d 82 0e 80 81 80
```

Digest `6b941ba86a4c564f31b626b57c7f37f1c1cd3ae8be38aace78bad25d23a9f4b0`.
As key relations for the batch all index, the first issues no requests and the second issues
one per component.

## 3. The body index

Use H and E from the [coverage cases](coverage.md#1-one-request). The key is the named record
{ref = a} where a is the Ref of [body A](assertion-bytes.md#a--one-fact). The row fields are
key and value. In the Header, author precedes authored because it is a proper prefix. The
remaining fields are generation, lower, profile, ref, upper. K occurs once. The Ref occurs twice.
There are three absent times and the generation is Number(2).

H, one result, 251 octets

```text
85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31
82 0d 82 0e 82
82 63 6b6579 82 0e 81 82 63 726566 06
82 65 76616c7565 82 0e 87
82 66 617574686f72 07
82 68 617574686f726564 82 0b 04
82 6a 67656e65726174696f6e 01
82 65 6c6f776572 82 0b 04
82 67 70726f66696c65 02
82 63 726566 06
82 65 7570706572 82 0b 04
81 82 81 5820 e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655
87 5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
80 82 02 01 80 69 707265766965772e31
5820 e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655 80
```

Digest `0582d3b9e6092bc8e7bb1fc696af8e6170e3367b36306db54fc4722bafbd7c7d`.

E, covered empty result, 130 octets

```text
85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31
82 0d 82 0e 82
82 63 6b6579 82 0e 81 82 63 726566 06
82 65 76616c7565 82 0e 87
82 66 617574686f72 07
82 68 617574686f726564 82 0b 04
82 6a 67656e65726174696f6e 01
82 65 6c6f776572 82 0b 04
82 67 70726f66696c65 02
82 63 726566 06
82 65 7570706572 82 0b 04
80
```

Digest `aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948`.
In a scope containing neither A nor B, a request for B's header has the same empty result bytes.
Supplying only the receipt for A to a strict read of B gives incomplete. Changing H's attached
key to B's Ref while keeping A's header gives a well-typed value but fails the index check.

## 4. Embedded pairs

Each row gives a complete [type, payload] pair in hex. The enclosing profile is preview.1.

| Meaning | Pair |
|---|---|
| None of Option(Option(Bool)) | 82 82 0b 82 0b 00 80 |
| Some(None) of that type | 82 82 0b 82 0b 00 81 80 |
| List(Bool) with false twice | 82 82 0c 00 82 f4 f4 |
| Tuple of Text "x" and Time −1 | 82 82 0f 82 02 04 82 6178 20 |
| Record with z = true and aa = false | 82 82 0e 82 82 626161 00 82 617a 00 82 f4 f5 |
| Bytes with media "a/b" and empty contents | 82 03 82 63 612f62 40 |
| Target containing those Bytes | 82 0a 83 03 63 612f62 40 |
| Entity with sole octet 00 | 82 05 4100 |
| External ("s","l","v") | 82 08 83 6173 616c 6176 |
| Occurrence at position 0 of A | 82 09 82 5820 e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655 00 |

The record puts "aa" before "z" under Text comparison. The two payload values in field order
are false and true. Ordering encoded field names by length would reverse the fields.

## 5. Refusals

Use the 29-octet prefix of §1 through the profile text. Append each suffix literally as its
two remaining items. Where given, supply the expected type separately. Start afresh each time.

| Suffix | Reason | Result |
|---|---|---|
| 82 0d 01 82 82 01 02 82 20 01 | Decreasing set | invalid-value |
| 82 0d 00 82 f4 f4 | Equal neighbors | invalid-value |
| 82 0e 82 82 617a 00 82 626161 00 82 f5 f4 | Names in encoded-length order | invalid-value |
| 82 0e 82 82 6178 00 82 6178 00 82 f4 f4 | Duplicate field | invalid-value |
| 82 0f 80 80 | Empty positional schema | invalid-value |
| 82 0e 80 81 f4 | Extra record field | invalid-value |
| 82 0b 00 f6 | Null for None | invalid-value |
| 01 82 02 04 | Unreduced fraction | invalid-value |
| 0a 82 00 00 | Integer in a Bool target | invalid-value |
| 10 80 | Unknown type code 16 | invalid-value |
| 0b 80 | Bare Option constructor | invalid-value |
| 82 00 00 f4 | Bool type given as an array | invalid-value |
| 81 0b 80 | Missing Option child type | invalid-value |
| 82 0b 00 82 f4 f4 | Two payloads under Some | invalid-value |
| 01 83 01 01 01 | Tagged Target payload under Number | invalid-value |
| 82 0d 02 80 | Expected Set(Number) | type-mismatch |
| 82 0d 01 81 82 18 00 01 | Nonminimal integer | invalid-encoding |

Change the prefix's generation to 03 with suffix 10 80. Expect unsupported. Append a trailing
00 to that entire input. Expect invalid-encoding.

## 6. Empty incoming results with different key schemas

In a scope containing only A, ask for incoming at Entity(41 hex). First omit both constraints.
Then explicitly require context None and leave role unconstrained. Both result sets are empty.
In the first, key contains only target. In the second it contains context of type Option(Text)
and target. The Pointer fields in both are context, position, ref, role, target in that order.
Position is a Number in the row. Neither result carries an actual key value.

Unconstrained, 107 octets

```text
85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31
82 0d 82 0e 82 82 63 6b6579 82 0e 81
82 66 746172676574 0a
82 65 76616c7565 82 0e 85
82 67 636f6e74657874 82 0b 02
82 68 706f736974696f6e 01
82 63 726566 06 82 64 726f6c65 02 82 66 746172676574 0a 80
```

Digest `7e5349b80f754488ebb19392de999191b6b47de06bf561f6667465688e69aeff`.

Explicit None, 119 octets

```text
85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31
82 0d 82 0e 82 82 63 6b6579 82 0e 82
82 67 636f6e74657874 82 0b 02
82 66 746172676574 0a
82 65 76616c7565 82 0e 85
82 67 636f6e74657874 82 0b 02
82 68 706f736974696f6e 01
82 63 726566 06 82 64 726f6c65 02 82 66 746172676574 0a 80
```

Digest `50af56825936c0ad27f8a7b67afb18752dd83c203771f2ba1929a6711367073a`.
A key with context Some("c") would have the second schema too. It would have the same empty
result digest as explicit None, and a distinct request.

## 7. Whole mapping keys

Use [the keys m, n, p, b, r and t](values.md#whole-mapping-keys).
An author supplies n, m, p, m. A reader receives the set p, m, n.
The field order is context, filing, role. The first context is None.
The other two are Some with a Text payload. The type occupies 33
octets. The three rows occupy 18, 23 and 23 octets respectively.

The complete set occupies 127 octets.

```text
85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31
82 0d 82 0e 83
82 67 636f6e74657874 82 0b 02
82 66 66696c696e67 02
82 64 726f6c65 02
83
83 80 67 7375626a656374 67 76657264696374
83 81 65 6275696c64 67 7375626a656374 66 737461747573
83 81 64 6465736b 67 7375626a656374 67 76657264696374
```

Digest `3156de081dfa1db59f2efc72f75f695d83a60c9178b3f8c41236ce476a017f5e`.

Replace the payload, starting at zero-based offset 62, with `80`.
The empty set of that type has 63 octets and digest
`41b62c88493db33f5e435154cdba25404a983f07acba640f084da4dc7eb0aaa2`.
With the same schema, b, r and t miss in both sets. Expecting a
schema with plain Text context gives `type-mismatch` on either item.

Start from the nonempty item for each edit. Keep the framing valid.

| Change on receipt | Outcome |
|---|---|
| Swap the last two rows | invalid-value |
| Append the last row again and increase the payload count to four | invalid-value |
| Supply all four original rows in input order, with payload count four | invalid-value |
| Exchange filing and role in the schema and in every row | invalid-value |
| Supply a different expected type and repeat the last row as above | invalid-value |

## 8. Order within order

Use the 29-octet prefix from §1. Each row gives the remaining two
items. The first set contains {"aa", "z"} and {"b"} in that order.
At both levels a shorter CBOR item sorts later in the value order.

| Suffix | Result |
|---|---|
| 82 0d 82 0d 02 82 82 62 6161 61 7a 81 61 62 | Accepted |
| 82 0d 82 0d 02 82 81 61 62 82 62 6161 61 7a | invalid-value, outer order |
| 82 0d 82 0d 02 82 82 61 7a 62 6161 81 61 62 | invalid-value, inner order |
| 82 0d 82 0d 02 82 82 62 6161 62 6161 81 61 62 | invalid-value, inner repeat |

The accepted standalone value occupies 44 octets and has digest
`ce163a1f1498a695c05120dbfd05121c3debed41b65d181fe5784360858e7e7f`.
For an embedded pair replace the full prefix with `82`. All four
schema and payload decisions stay the same.
