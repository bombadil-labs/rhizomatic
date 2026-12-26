# 02 · Assertion bytes, address and signing input

**Accepted · Generation 2, profile preview.1.** Given one
[well-formed body](01-values.md) in this profile, two implementations must produce the same bytes, Ref and
message for a given signer. Given bytes, they must agree on acceptance before computing a Ref.
The [examples](../../vectors/alg2/assertion-bytes.md) include complete inputs and refusals.

This chapter chooses a single representation per value. The preview fixes the hash and key format
by profile. A reader needs no algorithm negotiation or application vocabulary to check an address.
A later profile can choose differently. Alg 1 addresses and signatures are outside this profile.

## 1. Byte vocabulary

Use [CBOR core deterministic encoding](https://www.rfc-editor.org/rfc/rfc8949.html#section-4.2.1)
with the following restrictions. Brackets denote arrays. Quoted literals are CBOR text strings.
Bstr denotes a CBOR byte string. Each diagram specifies exact field order and arity.

- Permit only integers, Bstr, text, arrays, false, true and null. Use definite lengths. Every
  argument, including lengths, must use its shortest form. Text must be well-formed UTF-8.
  Preserve the scalar sequence exactly, including any initial U+FEFF.
- For integer z let m be z for nonnegative z and −1−z otherwise. If m is less than 2⁶⁴, use
  major type 0 for nonnegative z and 1 otherwise. For larger m use [bignum tags 2 and 3](https://www.rfc-editor.org/rfc/rfc8949.html#section-3.4.3)
  respectively with the shortest unsigned big-endian Bstr for m. Reject leading zeroes, a tag for a
  smaller magnitude, any other tagged value and all floating-point encodings.
- A stored byte string is opaque even if it contains more CBOR. A program payload has its own
  validation step when a reader requests that program. Do not rewrite it while checking a claim.

## 2. One assertion

The complete representation is one array of eight items with no trailing bytes.

    ["rhizomatic.assertion", 2, "preview.1", author, authored, lower, upper, pointers]

The fixed generation Number(2) uses the single CBOR integer 2 here. Author is a Key.
Each time field is null for None or an integer count of microseconds for Some.
Pointers is a nonempty array in authored order, with every repeat preserved. Each entry is exactly

    [role, target, context]

Role is nonempty text. Context is null or nonempty text under the restrictions in chapter 01.
This fixed wire layout is independent of the order for comparing pointer records. A reader must
never sort the pointer list, even when a particular application reads only a set of targets.

Each target is one array. Its first integer identifies the variant. In these diagrams all names
other than literal values stand for a single CBOR item.

| Variant | Array | Payload |
|---|---|---|
| Bool | [0, b] | CBOR false or true |
| Number | [1, n, d] | Integers in reduced form with d positive. Zero requires n = 0 and d = 1. |
| Text | [2, s] | Text, possibly empty |
| Bytes | [3, media, contents] | Nonempty text and a Bstr, possibly empty |
| Time | [4, t] | Integer microseconds |
| Entity | [5, name] | Nonempty Bstr, compared verbatim |
| Ref | [6, address] | Bstr of 32 octets as defined in §3 |
| Key | [7, key] | Bstr of 32 octets |
| External | [8, scheme, locator, version] | Three Text values, each possibly empty, preserved verbatim |
| Occurrence | [9, address, i] | Ref payload followed by a nonnegative integer |

A Key throughout this profile is the 32 octets claimed as an
[Ed25519 public key](https://www.rfc-editor.org/rfc/rfc8032.html#section-5.1.5).
Length suffices for this structural check. Proof verification must independently validate the key.
Likewise, a Ref needs no local referent. An External commits to the supplied strings. A scheme contract
decides whether a triple is usable as a native reference. No scheme lookup, parsing or normalization
may alter the address. A reader can preserve an assertion referring to a scheme it does not know.

## 3. Identity and signature message

For the exact accepted bytes B, the Ref payload is the 32 raw output octets of
[SHA-256](https://csrc.nist.gov/pubs/fips/180-4/upd1/final) applied once to B.
The first three array items separate this domain, generation and profile. B includes no Ref of itself,
signature, transport record or evidence of delivery. A supplied expected address must match the
recomputed payload before use. Apply chapter 01's conflict rule even after matching the address.

For a signing Key K, form a second deterministic CBOR array using the same rules.

    ["rhizomatic.proof", 2, "preview.1", K, Ref payload of B]

This entire array encoding is the message. K and the Ref payload are each a Bstr of 32 octets.
Use raw bytes throughout. No hex text, additional prehash, trailing newline or transport metadata
enters the message. Changing K changes the message and leaves B and its Ref unchanged.
A proof by K can support authorship only if K equals the claimed author and verification succeeds.
The verification chapter will define admissible keys, signature bytes, verification and proof identity.
This chapter alone licenses no conclusion about signature validity.

## 4. Acceptance and cost

An encoder first applies chapter 01 to its typed input, then checks the profile constraints in §2.
Preserve `unsupported` for generation or profile failure. Other structural failures give `invalid-body`.
Emit only the unique bytes in §§1–2 on success.

A decoder takes a finite octet sequence, optionally accompanied by one expected Ref. Apply the following
checks in order. The first failure decides. A refusal returns no decoded body or usable address.

1. Require a single complete CBOR item in the restricted vocabulary of §1 consuming the entire input.
   Require an array whose first item is the literal assertion domain. Otherwise refuse `invalid-encoding`.
2. Require the second and third items to be the integer 2 and the exact text "preview.1".
   Missing, mistyped or different values give `unsupported`. No fallback to another profile.
3. Require the exact layout, types and constraints in §2 and chapter 01. Any violation gives
   `invalid-body`. This includes unreduced fractions. Never repair a received representation.
4. Compute the address. If an expected Ref was supplied and differs, refuse `address-mismatch`.
   Otherwise return the typed body and Ref.

The byte parser checks framing before it can apply chapter 01 to a candidate body. A complete
well-framed array with the wrong generation and an empty pointer list is unsupported. Truncation
or a nonminimal integer anywhere in that array gives invalid-encoding first. This refusal concerns
the vocabulary of this profile alone. It says nothing about validity under a different profile.

A complete assertion encoding of length at least 2⁶¹ octets lies outside the SHA-256 message domain. Treat an attempt
to process an input that large as an execution limit before step 1. The same limit applies to an
encoder. Other host ceilings may also halt execution without a semantic outcome. Bound declared lengths
against remaining input before allocation. Charge all bytes examined, nesting, pointer count, integer
sizes and fraction reduction, including on refusal. A reader must never round to fit a host number.

The layout is injective before hashing. The domain and positions select one grammar. Each variant
has a distinct tag and each integer, string, optional field and list has a unique accepted spelling.
A reduced fraction uniquely represents its value. Thus every accepted input re-encodes byte for byte.
This argument establishes uniqueness of the input to the digest. It makes no assumption that a
finite digest is injective.
