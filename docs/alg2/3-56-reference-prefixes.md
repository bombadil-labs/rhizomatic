# 3.56 · Which versions support this locator?

**Landed in [PR #369](https://github.com/bombadil-labs/rhizomatic/pull/369) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

The lab drops one version. Why can the same locator still
appear? At masks 1 and 2 even the contributor positions
agree. Where can a reader see the difference? In the signed
case, which pointers match the new stem and who supplied
the selector?

Start with [Replay §§36–37](../../vectors/alg2/replay.md#36-which-versions-support-this-locator)
and §§22, 34–35 there. Read [relations §2](../../vectors/alg2/relations.md#2-options-targets-and-empty-rows),
[discovery §20](../../vectors/alg2/discovery.md#20-which-pointer-and-grant-work-together),
[01 §1](../../spec/alg2/01-values.md),
[02 §2](../../spec/alg2/02-assertion-bytes.md),
[05 §2](../../spec/alg2/05-typed-bytes.md),
[07 §§1–2 and 6](../../spec/alg2/07-relations.md),
[08 §4](../../spec/alg2/08-discovery.md),
[09 §§2–5](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[11 §§2–4](../../spec/alg2/11-program-bytes.md) and
[12](../../spec/alg2/12-result-bytes.md) through
[15](../../spec/alg2/15-replay.md).

## Select Text and test its beginning

1. Admit scheme, locator and version through the existing
   field form on External. Each gives Text. Use the exact
   selector and the checked operand type. A record field
   with one of these names still has its own type and
   position. A Target or Option requires the existing
   extraction or case steps. Preserve every supplied scalar,
   including empty strings. No normalization, URL handling,
   scheme interpretation, resolution or fetch.
2. Admit `["prefix",E,F]`. Require arity three, check E
   then F as for a binary comparison, then require both
   to have type Text. Infer Bool. Evaluate E then F once
   each. Accept exactly when F's scalar sequence starts
   at the beginning of E, including equality and empty F.
   Keep the existing first fault and local stop order,
   including the rule syntax pass before typing. Read
   caller properties once per appearance.
3. Use the shared checker and evaluator everywhere an
   expression is admitted. Preserve binder scope, endpoint
   detection, both operand paths, parameter demand and
   sparse bindings. Include repeated uses, hidden arms and
   idle instructions in their existing static checks.
   Preserve the consumer's own allowances, including during
   inspection. Support supplied expressions, operations and
   rules, programs, calculation and offline repetition.
   The existing row, call and item links suffice. Add no
   wire fields, new observation or inspection API.
4. Keep the local stops for occurrence construction and
   component access on Occurrence and Bytes. Keep unknown
   selectors invalid. Revisit each superseded stop test.
   Assert the newly specified result or fault. Where the
   test needs a deferred form, keep its purpose with a
   remaining stop. Retain every unrelated assertion.

## Work and limits

Keep the existing type, depth, occurrence, comparison and
construction limits of [3.4](3-4-target-options.md),
[3.5](3-5-filter-project.md) and each enclosing operation.
Component selection costs one expression occurrence plus
its operand. Borrow the selected Text without validating
or copying it again. No walk of the other components.

A prefix test costs one occurrence plus its operands.
Use the same charges as one Text comparison. Count one
comparison and one component even on empty or identical
operands. Where an ordinary comparison shares a component
allowance, spend it before examining the strings. Stop
before an excess visit. Standalone expressions and call
arguments keep their existing treatment of ordinary
comparisons outside Set construction. Keep
[the wider cost question](https://github.com/bombadil-labs/rhizomatic/issues/366)
separate.

Count both UTF-8 widths through the first unequal pair of
scalars, or twice the common prefix width if one side ends.
Stop there. Use constant additional space and work linear
in the scalars compared plus one. Avoid whole-string encoding,
slicing or a length rejection that skips the common part.
For already checked operands these are comparison octets
alone. Do not count binding, ordering or encoding in the table.

| E | F | Result | Octets |
|---|---|---|---:|
| "" | "" | true | 0 |
| "" | "a" | false | 0 |
| "éclair" | "" | true | 0 |
| "éclair" | "e" | false | 3 |
| "éclair" | "é" | true | 4 |
| "é/A" | "é/AB" | false | 8 |
| "é/🧪" | "é/A" | false | 11 |
| "🧪" | "🧫" | false | 8 |
| "🧪" | "🧪" | true | 8 |

## Evidence for merge

Derive expected results before running the witness. Record
private controls and their derivations for the Rust export.

1. Rebuild Series byte for byte. Check all 40 reports, all
   seven concatenations, the example and level table. Check
   actual Answer and Candidates against their projections.
   Calculate from transported bytes. Verify offline at the
   requested level, rejecting each other level. No store
   callback may run. Check the edited Bases and selections.
   Recover positions from real links on execution and again
   on calculation. Start at each locator, follow **every**
   contributor through kept and parts to its exact External.
   Also check each rejected parts row. Compare against a
   separate model of the input and both permutations.
2. Rebuild RoleSeries and check §37's three reports, controls,
   both substitutions and withheld deliveries. Compare the six
   items with the published figures. On the v2 substitution
   under use v1 check the first failure. Evaluation agrees
   over 14,448 octets. The first difference is the last
   character of the version, Basis octet 1,007 counting
   from one. Expect two comparisons and 15,455 octets.
   Count 66 through the arguments array header, then
   50, 30, 804, 38 and 19 for the five entries. For
   grants take discovery §19's 830 octets, remove the
   28-octet standalone prefix and add two octets for
   the entry array header and ordinal.
   For use v1 also check all four levels as in §35 under
   the new question. Start at each decision on both paths.
   Check the C, M, P and X groups where applicable,
   every predicate's written items
   including rejects and both components of each hit at
   a → f. Trace the signed responses through their entries,
   observations and proofs. Trace the selector to parameter
   4 in the received Basis. When reusing the §34 helpers
   read the actual calculation site kinds via calculationSite
   and check the grant count against the supplied mask.
   Keep the earlier grids green.
3. Check all static edits and valid controls of §§36–37,
   standalone and as a resolved root. Include a faulty
   import with the prefixed site. Check the scalar cases
   above, the decomposed spelling, embedded NUL, a strict
   interior substring, a record with homonymous fields of
   other types, Target extraction with case and a local,
   and the empty triple. Use a supplied rule and a program
   rule with a hidden sourceHeader selection. Use case
   on the Option and prefix on the Header's profile. Check a
   prefix used in an order term and as a call argument,
   including inspection on both paths. Include a sparse
   root with an unused parameter before stem. Check demand
   with no rows and with a stem used only on a skipped arm.
   Use getters that fail on a second read of a selector
   or prefix operand within one appearance. Repeated
   appearances of the same syntax each get their own read.
   A Bool on the left and a deferred occurrence on the
   right reach the local stop before the final type check.
   A malformed left expression fails first.
   Check fresh process loads and meter reuse.
4. Fit and stop one below each work figure on execution and
   calculation where the corresponding limit exists.
   - Series example. Three instructions, 18 operand rows
     (8 + 8 + 2), 152 executed occurrences. Parts spends
     8 × 10, kept 6 × 9 + 2 × 6, names 2 × 3. Results
     separately take 38, 14 and 6 nodes. Neither project
     nor where spends the shared join and summary node
     allowance. Inspect all eight predicates on one fresh
     meter. Expect 66 occurrences, 14 comparisons and
     components, 74 octets (38 scheme and 36 locator).
   - RoleSeries use and quo. Keep 17 operand rows. Add
     one field step to each of 20 C, 7 M and 10 P predicate
     evaluations in [3.55](3-55-rule-items.md). Expect
     1,195 rule steps. Opening each of those predicates
     separately takes 29, 19 and 19 steps respectively.
     Show a component crossing in a rule and fresh
     allowances on repeated inspections.
   - On a supplied where over one row, bind two independently
     built equal Lists of 16,383 Bools each. Combine 64
     equalities of the two parameters with and. In the true
     arm of an if use prefix with two empty Text operands.
     The equalities spend 64 × 16,384 components. The prefix
     must stop before its first component. For the last
     equality alone use another independently built pair
     of equal Lists, each one element shorter. The whole
     predicate now fits exactly.
     Check every scalar table row on already checked values.
     Assert one comparison and one component per row along
     with the octets. Bound larger products on paper and
     report unmetered costs.
5. Probe these single faults on disposable copies. Run
   each named test alone green, then red for the intended
   reason. Restore saved bytes and compare after each.
   Name all survivors, earlier stops and approximations.
   - Accept a fourth operand. Accept Bool on the left.
     Unwrap Some implicitly. Accept the idle fault. Omit
     prefix from the rule pass. Lose the right operand's
     parameter in demand. Compact sparse bindings.
   - Swap scheme and locator. Return the locator as the
     version. Treat a homonymous record field as a scalar
     selector. Reverse prefix. Require equality. Accept
     an interior substring. Reject the empty stem. Fold
     case. Normalize both operands.
   - Keep one version per locator in parts. Drop the
     second project contributor. Use kept order as parts
     positions. Compare the pointer role by equality in
     C alone. Skip M in the hidden arm. Reuse the use
     hits on the quo Basis. Skip comparison of the rebuilt
     Basis against the received one on the v2 substitution.
   - Skip the component charge on empty. Compare UTF-16
     units for the octet charge. Charge the complete text
     on an early mismatch. Reset the component allowance
     at prefix. Double-evaluate the right operand. Skip
     the prefix charge on inspection.

Change only `typescript/src` and `typescript/test`. Run typecheck,
the full private suite and all 101 unchanged claims against
the pin on Node 24.0.0 and 24.14.0. Compare stdout byte for
byte. Use NODE_OPTIONS for worker heap limits and one heavy
job at a time. Stop and report any shared contract conflict.
