# 05 · Typed values and response digests

**Draft for independent review · Generation 2, profile preview.1.** A reader must be able to
check a commitment to an answer, including an empty answer, from the declared type and rows.
This chapter gives the canonical bytes for every [chapter 01 value](01-values.md) in the preview
and the exact digest used by [coverage receipts](04-coverage.md#3-coverage-evidence).
See the [worked bytes](../../vectors/alg2/typed-bytes.md).

## 1. One value

Use the restricted [CBOR vocabulary of chapter 02](02-assertion-bytes.md#1-byte-vocabulary).
A standalone typed value is exactly one five-item array.

    ["rhizomatic.value", 2, "preview.1", type, payload]

Here and below brackets denote CBOR arrays and numeric codes denote unsigned CBOR integers.
Every type and payload occupies one item. The first three items are constants. The two remaining
items can also be carried together as the pair [type, payload] inside a structure that explicitly
specifies this pair and binds the same generation and profile. Standalone hashing always includes
the full five-item array.

Write the fully expanded type once. No type aliases, field defaults, shared references to type
definitions or type inference from data occur on the wire. Recursion below is structural on finite
types. A Ref in a value never expands into a type or a body.

## 2. Schema and payload

For a scalar the type is the integer code in the first column. Its payload follows the constraints
of the corresponding [chapter 02 target](02-assertion-bytes.md#2-one-assertion). The table shows
the exact array boundaries. Type 10 carries the entire tagged target, including its variant code.

| Type | Meaning | Payload |
|---|---|---|
| 0 | Bool | false or true |
| 1 | Number | [n,d] in reduced form |
| 2 | Text | Text |
| 3 | Bytes | [media,contents] |
| 4 | Time | Integer microseconds |
| 5 | Entity | Nonempty byte string |
| 6 | Ref | 32-octet byte string |
| 7 | Key | 32-octet byte string |
| 8 | External | [scheme,locator,version] |
| 9 | Occurrence | [Ref payload,nonnegative integer] |
| 10 | Target | Exactly one of the ten target arrays from chapter 02 §2 |

For a constructed type the type item itself is an array. T stands for a type item.
Encode nested payloads under their declared type, without repeating T.

| Type | Meaning | Payload |
|---|---|---|
| [11,T] | Option(T) | [] for None, [x] for Some with payload x |
| [12,T] | List(T) | Array of T payloads in sequence order with repeats |
| [13,T] | Set(T) | Array of T payloads in strictly increasing value order |
| [14,fields] | Record with named fields | Array of field payloads in schema order |
| [15,types] | Nonempty tuple | Array of field payloads in positional order |

The fields item is an array of [name,T] pairs with Text names in strictly increasing chapter 01 Text
order. The types item is a nonempty array of type items in increasing position order from zero.
Both record forms require one payload per field. The empty tuple and empty record have exactly
one type spelling [14,[]] and payload []. A relation has type [13,T] with T a record type
of either form. An empty relation still carries the full row type.

Compare set elements by [chapter 01 §1](01-values.md#1-types-and-comparison) at their declared
type. Sorting encoded octets can reverse the order of two numbers or of strings with different
lengths. Use the abstract order at every nesting depth. A received set must have distinct values
and a named record schema must have distinct names. Lists retain repeated values.

Assertion bytes have a separate domain and layout. For example, the generation in the fixed
prefix above is the integer 2. The generation in a returned Header is a Number and its payload
is [2,1]. An absent authored time in the body uses CBOR null. In a Header the same absence is
Option(Time) with payload []. A program returning assertion data cannot issue a new assertion by
serializing that data as a typed value.

## 3. Commitments to rows

For one component request q compute the response digest as SHA-256 of the standalone encoding
of its result relation. Use the schema for the exact [index and key](04-coverage.md#2-the-exact-question),
including every requested constraint field. The row is the named record with fields key and value.
Use the source's complete result for that **one key in one component**, with the key attached to each
row. Digest before union with other components, subsequent projection or presentation.

The digest covers the typed set. Source coordinates, clock, index, query key and scope are bound
by q in the receipt. A zero-row relation contains no key value. Two empty answers with identical
row types have identical digests even at different keys. Their receipts cannot be substituted.
An omitted response supplies no payload. Never synthesize the empty relation from a missing page.
A digest by itself establishes neither coverage nor authorization.

Record distinct Proof rows with their complete [proof identities](03-proofs.md#1-the-evidence-record),
including the media type. Coalescing on signer alone before hashing would conceal a change in
support. A duplicate of a row already in a mathematical set has no effect. Duplicate entries in
the encoded set violate §2.

## 4. Conformance

An encoder checks the declared type, exact fields, payload constraints and chapter 01 membership
before producing bytes. An invalid schema, missing or additional field or value outside the type
gives `invalid-value`. Enumerate fields and sets in their canonical order. A decoder of a standalone
item checks in this order.

1. Require one complete chapter 02 §1 item consuming the input, an array and the literal domain
   as first item. Otherwise refuse `invalid-encoding`.
2. Require the integer 2 followed by the text "preview.1" in the next two positions.
   Missing, different or mistyped values give `unsupported`.
3. Require exactly five items, a valid schema and an exact payload under §2. Reject any violation
   as `invalid-value`, including unsorted sets, repeated field names, unknown types or unreduced fractions.
   Never sort, collapse or normalize a received representation.
4. If an expected type was specified, require chapter 01 type equality. A mismatch
   gives `type-mismatch`. Return the type and value only on success.

For an embedded pair the enclosing structure checks its framing and profile. Apply the same schema,
payload and expected type checks. A row response failing validation or its digest comparison cannot
support a strict read. The caller applies chapter 04's refusal rules to that read.

Charge bytes, expanded schema size, nesting depth, comparisons and numeric work. A set of n
elements can be ordered with O(n log n) comparisons. A decoder can check adjacent elements in
a single pass, charging for each actual comparison. Apply the [chapter 02 length and host limits](02-assertion-bytes.md#4-acceptance-and-cost)
to a standalone item. A cost limit cannot change an answer into a smaller set.

Uniqueness follows by induction. Each schema selects exactly one payload grammar. Scalar values
have unique spellings, children do by induction, and the prescribed orders fix every sequence of
fields or set members. The schema survives even when a container is empty. Consequently equal
typed values round-trip to equal bytes and unequal typed values have unequal encodings.
