# 3.12 · Did the measurement exceed the budget?

**Landed in [PR #304](https://github.com/bombadil-labs/rhizomatic/pull/304) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Decide the strict threshold in
[both handoff programs](../../vectors/alg2/handoff.md#2-run-each-rule)
on supplied readings. Let a reader trace an empty result to a
failed comparison, a missing numeric reading or too few acts.

Use [01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload),
[07 §§1–4 and 6](../../spec/alg2/07-relations.md),
[09 §§1–2 and 4](../../spec/alg2/09-programs.md) and
[11 §2](../../spec/alg2/11-program-bytes.md#2-expressions).
The new shared cases are [§18](../../vectors/alg2/relations.md#18-did-the-measurement-exceed-the-budget).

## One new expression

1. Support exactly `["mul", E, F]` wherever the landed checker
   accepts ordinary expressions. Check both operands as Number.
   Infer Number. Refuse bad arity or type as invalid-program
   before binding, even in a dead arm or on empty input. Keep
   all other deferred forms at Unimplemented. Preserve the
   [3.3](3-3-row-keys.md) ownership, scope and error rules and
   existing APIs. Check each caller slot once per appearance.
2. Bind all declared arguments before execution. On reaching
   mul, evaluate E once, then F once, even for a zero factor.
   Keep the existing rules for unchosen arms and short circuits.
   Do no arithmetic at check time. Preserve the expression and
   operation allowances including counts on a stopped run.
3. Return the exact reduced rational with positive denominator
   and zero as 0/1. Keep the actual reduced magnitude widths
   for subsequent multiplication and comparison. Use checked
   inputs directly. Support reuse, including in keys, Targets
   and [typed bytes](3-2-typed-bytes.md). An execution limit
   throws ExecutionLimit with no answer or links.

## Local multiplication allowance

Use one fresh allowance of **1,048,576 units inclusive** per
public run of an expression, operation, values item or summary.
All products in that call share it across nested expressions,
rows, both sides of match, join or attach and all roots of values.
Keep the operation step and component limits confined to the
calls that already use them. Standalone expressions gain only
the multiplication allowance.
A separate call gets its own allowance even on the same meter.
Keep counts cumulative there. Preserve [fraction validation](2-1-fractions.md)
and [comparison limits](3-1-typed-keys.md#one-order-and-bounded-work)
separately. A computed product spends no input validation units.

For operands n/m and p/q let a,b,c,d be the stored widths
of n,m,p,q respectively. Width means shortest unsigned
magnitude in octets, ignoring sign, with zero costing one.
Before either integer product, cancellation or reduction,
reserve the entire charge

    a × c + b × d + (a + c) × (b + d)

The first terms cover the two raw multiplications. The sums
bound the two product widths for the reduction, including easy
cases that cancel. Compare safely against the remaining allowance.
If it cannot fit, keep earlier charges and spend nothing on this
product. Report cumulative accepted units on ExpressionWork.
This conservative estimate sets no wire rule or time guarantee.
It leaves other aggregate integer, Text and byte costs open.

## Evidence for merge

1. Reproduce all ten §18 lengths and digests through public
   calls. Hand translate instructions 10–11 and 25–29, using
   relation parameters for earlier results. Use the actual §16
   expansions for trusted and cap and §15 for the domain.
   Stipulate eligibility and survivors. Trace the decisions
   through both thresholds to the original supplied rows,
   including a false decision versus no pair and the two
   different reasons for no elapsed Number. The predicate
   checks nine occurrences, executes nine per pair and spends
   nine multiplication units on the original pair. Run it
   unchanged on the substitutions. Recheck the first run.
2. Check both signs, zero on either side, cancellation and
   nesting. Decode and compare each §18 product with an
   independently constructed Number. Test −256 × 1 and
   256 × (1/256) followed by another product and a comparison.
   Check widths via the charges. Require 0 × 256 to spend nine
   units even though the result is zero. Have two expressions
   yield the same reduced row in values and retain both positions.
   Refuse missing and extra operands, Bool, Time, Text, Target
   and Option operands, a bad dead arm and a bad empty projection.
   Replace the old deferred Bool multiplication test.
3. For w positive write X(w) = 256^(w−1). For s = 1 or 32 use
   L(s) = X(8s)/(X(8s)+1) and R(s) = X(22s)/(X(16s)+1).
   Both are reduced. The four widths are 8s,8s,22s,16s.
   L(s) × R(s) costs 1,024 × s². At s = 32 it fits exactly.
   Increasing the numerator width of R by one costs 1,024
   more and must stop with zero charged. Use a fresh validation
   meter for the inputs. Repeat the fitting run on a shared
   expression meter. An additional × 1 in the same expression
   stops with the full charge retained. Call the wider operand
   R′ = X(705)/(X(512)+1). R′ × (1/R′) would give one but
   requests 2,203,009 units. Stop before cancellation with
   zero spent on this product.
4. Use the oversized product in each operand position. A left
   stop prevents the right operand running. Zero on the left
   still reaches a stopping right operand. Check executed counts.
   An unchosen arm skips that product. A missing unused binding
   gives invalid-binding first. Also square L(32) once, then
   square that result via an option case binding. The first
   costs 393,216 and the next stops. Keep the inputs this small
   even under a weakened guard.
5. Use L(1) × R(1) on 1,024 distinct rows and then 1,025.
   Test a projection, two match keys split over 512 rows each
   with the extra row on the right, a sequence of values roots
   and a summary grouping expression. Require the exact fit
   and a stop with 1,048,576 spent in each path. Ensure grouping
   and type costs fit their own limits. Include equal products
   that coalesce. Report work, storage and unmetered costs.
6. Show named failures for rounding a product, omitting reduction,
   keeping raw widths after cancellation, skipping a zero's
   other operand, resetting the allowance per row or between
   key sides, and charging only the reduced widths. Use one
   named test per mutation after passing that test alone on
   unchanged source. Use disposable copies, saved originals,
   time and heap limits, at most four workers and inputs safe
   even with the guard removed. Follow branch npm safeguards.
   Run the private check and unchanged 101 claim cases on
   Node 24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. Other arithmetic,
remaining reducers, reads, correction, eligibility, program decoding
and full Basis stay open. No new dependency, command, workflow,
service trial or archive change.
