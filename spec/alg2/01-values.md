# 01 · Values and assertions

**Accepted · Abstract semantics.** This chapter specifies the abstract inputs to an alg 2 read.
It covers [design §2](algebra.PROPOSAL.md#2-values-occurrences-and-equality) and, from §5.1,
exact arithmetic, variant extraction, component access and Occurrence construction.
The remaining expressions belong to the program chapter.
The [cases](../../vectors/alg2/values.md) use mathematical notation.
No spelling on this page defines a wire encoding.

The key question is which distinctions a reader can still observe. A pointer can address one occurrence
among equal values. Two copies of a claim can supply different evidence of authorship. A computed result
can recur in different acts. An implementation must preserve each distinction until a reader explicitly
projects it away.

## 1. Types and comparison

All values are finite. A type is one of the scalar types below, Target, or a finite construction from
these using Option, List, Set and Record. Recursive type definitions are invalid. A Ref is atomic.
Its value does not depend on resolving it. A collection has one element type even when empty.

Two types agree exactly when their constructors and all component types agree. For records, compare
the field names and their associated types independent of declaration order. Named aliases abbreviate
their definitions. There is no conversion on comparison.

For a fixed type T, compare two values by the rules below. The answer is less, equal or greater.
Equality is precisely the equal outcome. A comparison of different types is ill-typed, including
an equality test. A program containing one is invalid before any source read. Comparisons within
Target can distinguish different variants.

For sequences, compare successive items until the first difference. A proper prefix sorts first.
For a product use the first unequal component in the order specified. Octets compare as integers
from 0 through 255. No comparison consults a locale, display string or insertion order.

### Scalars and Target

The table order is also the ascending order of **Target variants**. A Target contains exactly one
of these values together with its variant. Compare the variants first. For equal variants compare
the payloads. Extracting a particular variant yields Some(payload) on a match and None otherwise.

| Type | Members and comparison |
|---|---|
| Bool | false precedes true. |
| Number | The rationals, ordered by mathematical value. Each has one reduced pair (n,d) of integers with d positive and gcd(abs(n),d) = 1. Zero is (0,1). |
| Text | Sequences of Unicode scalar values, compared by their unsigned UTF-8 octets. No normalization, case folding or replacement of invalid input. |
| Bytes | A nonempty Text media type followed by a sequence of octets. Compare media type first, then contents. The empty sequence is permitted. |
| Time | An integer count of microseconds since the Unix epoch, ordered numerically. Negative times are valid. |
| Entity | An opaque entity name, compared by its canonical octet sequence. |
| Ref | An assertion address, compared by its canonical octet sequence. |
| Key | A verification key identifier, compared by its canonical octet sequence. |
| External | A triple of Text values (scheme, canonical locator, exact version), compared in that order. |
| Occurrence | A pair (Ref, nonnegative integer position), compared in that order. |

For this chapter the opaque inputs are already canonical. The byte and transport contracts define
which opaque names, addresses, keys and scheme-specific external references can be admitted.
External equality never fetches a record or guesses an equivalent locator. The exact version
participates even if the same content is currently available at a different location.

Number has no signed zero, infinity or NaN. Arithmetic on Numbers is exact. Addition, subtraction
and multiplication produce Number. Division produces None for zero divisor and Some(quotient)
otherwise. The difference between two Times is the Number of microseconds given by first minus
second. Substituting a rounded, saturated or wrapped value is forbidden. Exhausting a host limit
is an execution failure. A host must not turn it into a value, an empty answer or a semantic refusal.

Component access is total. Bytes exposes media as Text and octets as a List(Number) of integers
from 0 through 255. External exposes scheme, locator and version as Text. Occurrence exposes its
Ref and its position as a Number. Entity, Ref and Key expose no components.

### Constructed values

- Option(T) contains None and Some(x) for x of type T. None sorts first. Compare two Some values
  by their contents. None is a value. It conveys no evidence about the availability of a source.
- List(T) is a sequence, preserving order and repeats. Compare as a sequence of T.
- Set(T) contains each distinct T once. Compare the ascending sequences of distinct elements.
  Sets can contain constructed values, including sets. A relation is a set of records.
- A Record has a fixed finite set of distinct Text field names. A value supplies exactly one value
  of the specified type for each name. The empty record is permitted. Compare field values in
  ascending Text order of the names. Tuple notation denotes a record with positional fields ordered
  by increasing integer position starting at zero. Positional fields are distinct from Text names.
  A tuple has only positional fields. The empty tuple and empty record coincide.

These rules yield a total order at each type. Scalar comparisons are total. A tagged choice first
compares its tags, and a product or sequence has a unique first difference or agrees everywhere.
Induction on finite type structure therefore also determines the order used to enumerate a set.
For a fixed type the result of equality must agree across grouping, membership, joins and ordering.

## 2. Authored bodies

A body has exactly the following fields. A pointer is a Record with the Text field names role,
target and context. The order in which this page lists them has no significance. Under §1 pointer
comparison examines context first, then role, then target.

| Field | Requirement |
|---|---|
| Generation and profile | Generation is Number(2) and profile is Text("preview.1"). Any other value or type is unsupported. |
| Claimed author | One Key. |
| Authored time | Option(Time). |
| Lower and upper validity bounds | Two independent Option(Time) values. When both are present the lower must be strictly less than the upper. |
| Pointers | A nonempty List of pointers in authored order. |
| Pointer role | Nonempty Text. |
| Pointer target | Target. |
| Pointer context | Option(Text). Some requires nonempty text and an Entity, Ref or Occurrence target. |

The last three rows specify the components of each pointer. Absent optional data is represented
by None at the value level. There is no default clock, author, role or context.
Authored time is independent of validity. An assertion is valid at t exactly when its lower bound
is absent or ≤ t, and its upper bound is absent or > t. A history read ignores these two bounds.

Given a candidate abstract body, first require the supported generation and profile together.
If either is absent or unsupported, reject as unsupported. Then reject a missing or additional field,
or a violation of any remaining requirement, as an invalid body.
Accept a well-formed body without requiring that the reader hold
its targets, know its author or have a signature. This check establishes structure alone.
Byte decoding, proof checking, admission to a particular source and the disposition of a read over
unavailable evidence are separate contracts.

## 3. Positions and references

For a body at r with k pointers, its occurrences are exactly (r,i) for integer i in [0,k).
The constructor from a Ref and Number returns Some(Occurrence(r,i)) for any nonnegative integer i,
otherwise None. Construction has no dependency on the body or on k.

To resolve the address, require the complete pointer response for r in the chosen scope and time mode.
If unequal bodies are present at r in that scope, resolving any Occurrence of r refuses
`identity-conflict`, even where those bodies agree at that position. Otherwise an incomplete
response refuses `incomplete`. A present position yields its pointer. If the complete response has
no such position, the address is dangling for that scope and time mode. This holds whether the body
is absent, excluded by its validity bounds, or has too few pointers.

An operation excluding a selected filing must remove exactly that occurrence. All other occurrences
remain eligible, including identical pointers at other positions and pointers to the same entity as
the filing. A role, target and context constraint on one occurrence must hold at one position.
Counting occurrences, collecting distinct targets and listing targets in authored order can therefore
produce three different answers. A reader must name which operation it intends.

## 4. Body identity and evidence

Two bodies agree exactly when every field above agrees, including each pointer in order. Compare the
entire typed values. Swapping two identical pointers leaves the sequence unchanged. Permuting unequal
pointers changes the body. A role, context, claimed key or time change can change identity even when
a particular reader ignores that field.

The canonical body representation must preserve and distinguish exactly these bodies, including the
generation and profile. A Ref commits to that representation in the assertion domain. The next chapter
must specify the bytes and digest. Distinct canonical inputs must never be treated as the same body
merely because their digests agree. If unequal bodies are encountered at one address, retain the
conflict. A lookup at that address refuses `identity-conflict` regardless of arrival order.

Detached signatures, transport events, verification outcomes and computed judgments are outside
body equality. Verification under the claimed key supports authorship. An invalid proof supplies
no support for authorship. A co-signature under another key supplies evidence of that signature only.
Neither a publisher nor a co-signer inherits authorship.
A new proof can change the support for an answer while the body, its Ref and the answer stay fixed.

Holdings are sets of bodies and evidence records. Merge is set union, including conflicting inputs.
It is associative, commutative and idempotent. A fork takes a subset. These laws do not imply that
two judgments can be merged by union, or that a subset retains coverage. An author who needs two
distinct acts with otherwise identical content must distinguish their bodies, for example with an
occasion token in a pointer. A retry of one act reuses the same body.
