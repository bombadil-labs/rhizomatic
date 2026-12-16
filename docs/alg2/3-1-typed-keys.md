# 3.1 · Does this whole key belong to the set?

**Landed in [PR #293](https://github.com/bombadil-labs/rhizomatic/pull/293) · historical brief** of [unit 3](../../ALG2.md#unit-3). One private TypeScript PR.
Can a reader distinguish a build status and a desk verdict from
a build verdict? Use supplied values only. The three fields must
agree on one mapping. The same equality must later work for rows,
grouping, joins and the order in which a set travels.

Use [01 §1](../../spec/alg2/01-values.md#1-types-and-comparison)
for types, membership and order, [02 §2](../../spec/alg2/02-assertion-bytes.md#2-one-assertion)
for preview scalar constraints and [05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload)
for the type distinctions. This slice constructs abstract values.
A later decoder must check the order and uniqueness of received
fields and sets before any constructor can sort or collapse them.

## Private interface

Expose these pure operations and their types under `typescript/src`.
Keep the representation private to the witness. Give the tests a way
to inspect the full checked type and ordered contents without giving
callers mutable access to the checked value.

- `makeValue(type, input)` checks the fully expanded type and
  constructs one value of it. Return success with that checked
  value or a refusal `invalid-value` with no partial result.
- `sameType(a, b)` on checked values returns a boolean for exact
  type equality. Inspect the full types even when both sets are
  empty or both options are None.
- `compareValues(a, b)` on checked values of the same type returns
  less, equal or greater. Different types give `ill-typed`.
- `memberOf(x, s)` on checked values returns true or false for
  x of T and s of Set(T). Every other type combination gives
  `ill-typed`, including a mismatch on an empty set. Keep this
  outcome distinct from false. These are local operations. Program
  validation will later reject an ill-typed comparison before use.

Use explicit types for all containers and a distinct type for Target.
Reuse the existing ten tagged scalar shapes of `Target` as inputs.
For a scalar require its own tag. Under Target accept any of the ten.
Keep bigint components and ordered octets. Reuse the existing fraction
check. A Key is structural and Ref and Occurrence need no lookup.
External parts and ordinary Text may be empty. Reject unpaired
surrogates everywhere, including field names. Preserve U+FEFF.

Use distinct None and Some cases, sequences for lists, set inputs
and tuples, and sequences of name/value pairs for named records.
The schema also represents named fields as pairs so duplicates can
be rejected. Require exact arity, all and only the declared names
and the correct payload at every position. Check even a type under
None or an empty collection. Reject unknown or mixed constructors,
duplicates of a field name in either schema or data and malformed
scalar payloads. A declaration and its input may order names
independently. Allow any Text name, including the empty string,
`__proto__` and `0`. Positional and named fields are distinct.
Normalize the empty tuple to the empty named record.

Copy mutable inputs, including nested bytes and schema fields.
Later changes to an input or an inspected result must never change
a comparison or membership decision. Accept ordinary finite data.
A repeated reference to the same subtree is legal. Reject a cycle
as `invalid-value` when encountered within the local limits.

## One order and bounded work

Use one value order for comparison, set construction and lookup.
Order named fields by unsigned UTF-8. Compare records in that
order and tuples by position. For a Target compare variant before
payload. Compare Numbers exactly. Lists preserve repeats. For sets
check all elements, sort by value and keep one of each equal group,
also inside another value. Do not sort the caller’s arrays.

Construct once. Order n set elements in O(n log n) element
comparisons and remove adjacent equals. A membership probe on a
checked set takes O(log(n+1)) element comparisons after checking
types. Never rebuild the set or scan it to validate the same schema
on each probe. Charge separately for the type check, actual element
comparisons, visited components, text and byte work and integer
widths. Show counts in tests. Account for costs outside the counts
in the PR. No global cache or timing threshold.

Use the [fraction budget](2-1-fractions.md) across the whole
construction, including duplicates. For this private witness, bound
each Number comparison before either cross product. Each of the two
numerator by opposite denominator width products must fit 1,048,576
units inclusive, using the same magnitude widths. This per-comparison
guard is separate from the cumulative reduction budget. It covers
pairs that are cheap to validate individually but expensive together.
There is no aggregate comparison budget in this slice. The input
order may change which pairs a sort compares and whether it hits
a local limit. Every successful permutation gives the same set.

Limit a construction to 128 type levels and 65,536 expanded nodes
inclusive. Count a scalar or Target as one type level. Each container
or record adds one above its deepest child, with an empty record at
one. Count one node for each type occurrence plus one for each input
value occurrence, before coalescing, including each container itself.
Field names, positions and scalar components add no nodes. For
example Set(Bool) from [true,true] costs two type and three value
nodes. Charge shared inputs per appearance. Check limits before
descending or allocating from a supplied count. A local limit throws
`ExecutionLimit` with no value, ordering or membership answer.
Unexpected host errors propagate. These are local limits for supplied
data. They imply no general bound on the size of an octet string.

## Evidence for merge

1. Exercise the [comparison table](../../vectors/alg2/values.md#comparison)
   in both directions. For rational and time use the already computed
   3/10 and −3. Expression evaluation waits. Use X of 32 zero octets,
   and pad L and H on the right with zeros to 32 octets for Key.
   Check [the additional cases](../../vectors/alg2/values.md#more-comparison-cases)
   and the [whole mapping keys](../../vectors/alg2/values.md#whole-mapping-keys).
   Try every permutation of the four mapping inputs. Assert the
   ordered contents and all six membership results, including r
   and b. Also check the stated order when all six are in the set.
2. Include every Target tag in order and an unequal pair within
   each tag. Test UTF-8 order on field names, two named schemas
   permuted independently of the values, a nested set used as a
   key, None versus Some(None), and a tuple where positions 2 and
   10 would give opposite orders if sorted as Text. Check reflexivity,
   reversal, transitivity and agreement between membership and a
   direct expected list on small independently ordered examples.
3. Cover each invalid shape above. Include a bad final element after
   two equal rows, an invalid type under an empty set, mutated input
   buffers and shared subtrees. Accept 127 nested Options around Bool,
   stop at 128 wrappers. Set(Bool) with 65,533 repeated elements fits,
   one more stops. A short shared binary tree whose expansion exceeds
   the limit must also stop. Exercise a cycle and a thrown host error.
4. Let x = 2^8184 and y = 2^8192. Comparing x/1 with 1/x gives
   greater. Comparing y/1 with 1/y stops although each input alone
   fits. Constructing a set from two copies of x/(x+1) stops on
   the second reduction before coalescing. On a checked set of
   4,096 distinct integer Numbers require at most 14 element
   comparisons for each of a first, middle, last and absent lookup.
5. Show named failures after substituting UTF-16 order, ignoring
   the role in a mapping key and comparing Numbers as floating
   point. Use disposable copies, timeouts, a bounded Node heap
   and at most four workers. Verify the project and use an absolute
   npm prefix per the branch instructions. Run the private witness
   check and the unchanged 101 claim cases on Node 24.0.0 and
   24.14.0. Report commands, counts, costs and remaining limits.

Change only `typescript/src` and `typescript/test`. Keep existing
APIs, refusals and wire bytes. No new dependency, command, codec,
expression evaluator, join, source, server trial or archive work.
