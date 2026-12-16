# 3.13 · Are the sensors within tolerance?

**Landed in [PR #305](https://github.com/bombadil-labs/rhizomatic/pull/305) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Answer [pressure test 12](../../spec/alg2/pressure-tests.md#12-can-two-labs-disagree-by-less-than-a-rounding-error)
through the tolerance and ratio cases. Show why a boundary passes,
why a ratio can be absent and which readings share a result.
Leave the mean and ordering parts for the reducers.

Use [01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload),
[07 §§1–2 and 6](../../spec/alg2/07-relations.md),
[09 §§1–2 and 4](../../spec/alg2/09-programs.md),
[11 §2](../../spec/alg2/11-program-bytes.md#2-expressions)
and the new [§19 cases](../../vectors/alg2/relations.md#19-are-the-sensors-within-tolerance).

## Check and run

1. Accept the three-item forms with tag add, sub or div everywhere
   ordinary expressions are checked. Two Numbers give Number for
   add and sub and Option(Number) for div. Only sub also accepts
   two Times, producing Number in microseconds. Subtract right
   from left. No mixed operands or implicit conversions. Wrong
   arity or types give invalid-program even under a constant
   condition or on an empty relation. Keep other deferred forms
   at Unimplemented. Update the former deferred tests for these
   three tags, including those in operation and summary tests.
2. Preserve [3.12](3-12-product.md) scope, ownership, single
   reads, exactness and failure order. After all bindings pass,
   evaluate each reached binary form once per occurrence, left
   before right. Respect short circuits and unchosen arms.
   Do no arithmetic at check time. Keep the written grouping.
3. Return None for division exactly when the right operand
   has numerator zero. Otherwise return Some
   of the exact quotient, including Some(0). Normalize signs
   and reduce every result. Keep zero as 0/1. Store actual
   reduced widths. Support reuse through case, expand, comparison
   and typed bytes. Reuse the existing Option size accounting.

## Local allowance

Extend the [3.12 allowance](3-12-product.md#local-multiplication-allowance)
to **all arithmetic together**, still 1,048,576 units inclusive
per public run. Keep the same sharing within each call and fresh
allowance on each call, including nested calls on a shared meter.
Keep productUnits for mul alone and report cumulative accepted
units for all four tags together. Preserve existing APIs,
comparison limits, validation charges and operation limits.

For two Numbers n/m and p/q use their stored magnitude widths
a,b,c,d in that order. Time widths also use unsigned magnitude
with zero costing one octet. Reserve the whole charge after
operands and before computing any intermediate integer, even
when inputs are equal or terms will cancel. Testing p for zero
to select the division charge is allowed.

| Form | Charge |
|---|---|
| mul | a×c + b×d + (a+c)×(b+d), unchanged |
| div with p ≠ 0 | a×d + b×c + (a+d)×(b+c) |
| div with p = 0 | 1 |
| Number add or sub | a×d + b×c + b×d + W + W×(b+d), where W = max(a+d,b+c)+1 |
| Time sub, widths i,j | max(i,j)+1 |

For addition and subtraction form n×q ± p×m over m×q.
W allows a carry beyond the longer cross product. Charge for
three products, combining the terms and reducing that pair.
Division uses the reciprocal widths before sign normalization.
Time subtraction needs one possible carry and no reduction.
This conservative charge is local to the witness.

Use exact safe comparisons against the remaining allowance.
In particular Time width has no fraction check on input. Stop
with ExecutionLimit before doing work that cannot fit. Keep
earlier charges and add nothing for that operation. Return
no result or links. A stop must never supply None. Report
intermediate sizes, costs outside the meters and storage.
Aggregate Text, byte and comparison costs remain open.

## Evidence for merge

1. Run [§19](../../vectors/alg2/relations.md#19-are-the-sensors-within-tolerance)
   through public calls. Check all eleven standalone lengths and
   digests, decisions in whole-row order, selections, groups and
   links back to the inputs. Reverse and repeat deliveries.
   Reuse the checked plans on empty and after a change of inputs.
   In the projection use literals for 1/1000 and 1/50. Expand
   each abbreviation at each use. Check 28 occurrences and run
   28 per distinct input. Expect 432 mul units and 1,408 total.
2. Include [values](../../vectors/alg2/values.md#comparison)
   and [§2](../../vectors/alg2/relations.md#2-options-targets-and-empty-rows)
   in scope. Test both signs on each side, 1/10 + 2/10, carry
   at 255 + 1, large cancellation, negative time differences
   and 2^64+1. Check signed numerators, positive denominators
   and widths by subsequent use. Include −1 × 1/2 from the
   3.12 review. Open a division result both by case and expand.
   Check bad arity, mixed or optional types, both sides of
   a stopping operation, a skipped arm, an invalid dead arm
   and a missing unused binding before execution.
3. Put X(w) = 256^(w−1). For both add and sub take
   X(1023)/(X(256)+1) and X(252)/(X(256)+1). Even with equal
   denominators, W = 1,280 and the cost is exactly 1,048,576.
   Replacing 252 by 253 adds 256 units and stops with zero
   charged. Repeat the fit and the stop for both tags with the
   two operands exchanged. The costs are the same.
   Repeat a fit on the same meter. For division use
   L(32) divided by the reciprocal of R(32) from 3.12 for
   the exact fit and widen R's numerator by one octet for
   the stop. Also divide the exact fitting product from 3.12
   by zero. Its mul charge remains and the division must stop.
4. X(254) + 1 costs 1,024 units. Project it over 1,024
   distinct rows, coalescing equal answers. One extra row
   must stop. Repeat with Time(X(1023)) minus itself.
   Also require exactly 1,024 units for Time(0) − Time(X(1023))
   and for the exchange. In a match use L(1) × R(1) for each
   left key and L(1) divided by the reciprocal of R(1) for
   each right key, opening the result by case. With 512 rows
   on each side all match and the call spends 524,288 mul
   units and 1,048,576 total.
   One extra right row must stop. Verify a nested public run
   during binding cannot pool its charges with the outer call.
5. Demonstrate named failures for rounding near a boundary,
   reversing subtraction, accepting a mixed Time and Number,
   using a signed gcd for −1 × 1/2, confusing Some(0) with
   None, omitting the carry in W, taking W or the Time width
   from the left operand alone, charging only after cancellation
   and resetting the allowance between tags. Run one named test
   per mutation after passing it alone on unchanged source.
   Use disposable copies and saved originals, time and heap
   limits, core dumps off and at most four workers. Keep inputs
   safe even with the guard removed. Follow branch npm safeguards.
   Run the private check and unchanged 101 claim cases on
   Node 24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. No reducers,
other new forms, source reads, program decoding, dependencies,
commands, workflow, service trials or archive changes.
