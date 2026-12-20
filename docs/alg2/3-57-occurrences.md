# 3.57 · Which identical pointer did the reader select?

**Landed in [PR #370](https://github.com/bombadil-labs/rhizomatic/pull/370) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

Assertion a cites f twice in exactly the same way. How can I pick
the second citation and still show the same result? Can I
name a fifth pointer? What does it take to show that there
is no fifth pointer? What if one store never answers?

Start with [Replay §§38–39](../../vectors/alg2/replay.md#38-which-positions-can-a-reader-name),
[discovery §§8 and 17](../../vectors/alg2/discovery.md#17-which-pointer-did-the-rule-inspect)
and [relations §§2 and 16](../../vectors/alg2/relations.md#16-what-did-the-reader-open).
Read [01 §§1 and 3](../../spec/alg2/01-values.md),
[02 §§1–2](../../spec/alg2/02-assertion-bytes.md),
[04 §§2–4](../../spec/alg2/04-coverage.md),
[05 §2](../../spec/alg2/05-typed-bytes.md),
[07 §§1–2 and 6](../../spec/alg2/07-relations.md),
[08 §4](../../spec/alg2/08-discovery.md),
[09 §§2–5](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[11 §§2–4](../../spec/alg2/11-program-bytes.md) and
[12](../../spec/alg2/12-result-bytes.md) through
[15](../../spec/alg2/15-replay.md).

## Form and inspect an address

1. Admit `["occurrence",E,F]`. Check arity three, check
   E then F, then require Ref and Number respectively.
   Infer Option(Occurrence). Evaluate each reached form
   once, E then F. A checked Number n/d is already reduced.
   Give Some((E,n)) exactly for d = 1 and n ≥ 0. Otherwise
   give None. Keep all integer bits. Do no lookup or
   range check against a body, pointer count, machine
   index or time mode. In particular zero is valid.
2. Admit field selectors ref and position on Occurrence.
   Give the original Ref and the exact Number n/1. Keep
   the stored magnitude width, including one for zero.
   Neither a Target nor an Option exposes these fields.
   Use extraction and case or expansion. The host spelling
   address is not a selector. Preserve record fields of
   the same names with their own types and positions.
3. Use the shared checker and evaluator everywhere an
   expression can appear. Keep the syntax pass on rules
   before typing. Keep single reads per appearance,
   static checking of idle instructions and skipped arms,
   binder scope, endpoint selections, paths, demand and
   sparse bindings. Preserve local stops on the valid
   Bytes selectors media and octets. Remove the last
   deferred binary tag and revisit every superseded stop
   test. Assert the new results and faults. Where a local
   stop is itself under test, use a valid deferred Bytes
   selection at the phase where that stop occurs. Check
   actual precedence if a syntax fault precedes typing.
4. Use existing links and inspections on execution and
   calculation from transported bytes. Keep each source
   copy, authored position, union position, argument and
   local element position in its own domain. Never infer
   a contribution by equality with another pointer. Add
   no API, resolution operation, read, wire field or level.

## Work and limits

Keep the limits and counting rules of [3.4](3-4-target-options.md),
[3.5](3-5-filter-project.md), [3.10](3-10-expand.md)
and the enclosing consumer. A scalar tag check spends
no structural visits. Count one expression occurrence
plus the operands. The constructor infers two nodes.
Charge three constructed nodes for None and four for
Some, including the type. Occurrence itself is one
scalar payload node. Count field selection like a scalar
field in [3.56](3-56-reference-prefixes.md).

Use the checked Ref bytes and integer with its width by
reference. No new fraction validation, width measurement,
reduction, arithmetic charge or traversal of digits.
Allow constant extra work and storage per formation and
selection, excluding operand work and the existing
comparison, construction and serialization costs.
Do not convert through host floating point. Preserve
the existing typed order, width charges and stop points
on later use. Report storage outside the meters.

## Evidence for merge

Derive expected bytes, contributor maps and costs first.
Keep hand derivations of private controls with the tests
for the later independent Rust export.

1. Rebuild Addresses byte for byte. Run the 256 masks
   in §38, including the empty relation. Compare all
   six example items, seven concatenations, distinct
   counts and four levels. Verify every report offline.
   Rebuild the positions column twice from actual links,
   once on execution and once after transport. Follow
   each owner to places, expansion, the full Option and
   each input. Also follow None to its empty range and
   all its inputs. Compare the actual values at each hop.
   Check the 4 and 8 cases separately and all edited
   Bases, the selection fault, the constant controls
   and the two inputs that reverse order in formed.
2. Rebuild Pointed and the conjunction control. Check
   the six example items, six concatenations, all nine
   questions, both programs and the example's four levels.
   In both sections compare actual Answer and Candidates
   runs to projections and try wrong-level verification.
   Check each of the four predicate decisions and both
   operands by deriving their values from the linked
   Pointer and arguments. Start at claims on each hit.
   Follow witnesses to the exact seen position, both
   component entries, observations and body evidence
   on execution and after transport. Verify with the
   stores closed. Check that no read of f occurs.
   Exercise the substitution, candidate change, missing
   demands and withheld deliveries. Reverse the slot
   order and check the copy order while claims and
   witnesses stay fixed.
3. Exercise all §38 edits standalone, resolved and on
   empty input. Check one faulty import's prefixed site.
   Include the following controls.
   - Compare the same Occurrence obtained from a checked
     value, a literal, construction and extraction from
     a Target. Round trip through tag 9. At a's position
     3 follow the target to its two components (f,0).
     Check a record with ref Text and position Bool.
   - Check adjacent exact positions 2⁵³ and 2⁵³+1,
     2⁶⁴−1, 2⁶⁴ and U in order. Include negative and
     positive fractions, a negative integer, an exact
     integer from division with case, and a large
     position 2⁸¹⁸⁴. Compare and reuse the projected
     Number in arithmetic. Check (a,0) separately.
   - Check a supplied rule and a program rule with the
     form inside a pointer predicate. Include a collection
     in an operand, and an endpoint selection in an unchosen
     arm. Inspect the item paths. Use the constructor as
     a call argument and the components in a child. Use
     a sparse caller with an unused earlier parameter.
     Keep parameters needed only on skipped arms or on
     empty input. Check both paths, including inspection.
   - Use getters to detect second reads of operands and
     selectors per appearance. Include a repeated subtree.
     A malformed left expression fails before a deferred
     right operand. A well-formed Bool left and a deferred
     right reach the stop before the operand type fault.
     Check fresh process loads and reused meters.
4. Fit and cross by one where there is a limit. Include
   execution and calculation on the two programs.
   - Addresses at mask 255. Four instructions, 27 operand
     rows (8 + 7 + 6 + 6), 122 executed occurrences
     (48 + 14 + 42 + 18). Check the shared program
     allowance at 122 and 121 on both paths. Each
     operation also keeps its own local allowance.
     Results take 25, 37, 23 and 8 nodes separately.
     Each expanded row costs five
     payload nodes. No shared join or summary nodes.
   - Pointed at (a,0). Three instructions, six operand
     rows, two slot positions, two uses, 90 calculation
     key octets. The four predicates spend 44 occurrences,
     then shown spends seven. At (a,4) and (a,−1) only
     the 44 run. At (a,4), allow 43 occurrences on each
     path. The last predicate has constructed its left
     Some when the right Number parameter stops. Expect
     28 constructed nodes so far. At 44, expect 32.
     Open the four predicates on a fresh inspection
     meter for each question on each path. Each query
     gets fresh limits even when the meter is reused.
     For at = 0, 4 or −1 with who = a expect four
     comparisons and 44 occurrences in each case.
     At 0 and 4 expect eight components, 128 compared
     octets, four width units and 32 constructed nodes.
     At −1 expect four components, zero compared octets,
     zero width units and 28 constructed nodes.
   - On a supplied judgment, inspect a test comparing
     two separately formed Some(a,U) for equality.
     With one comparison component, stop before reading
     either Ref. Count one component, zero octets and
     zero widths. With two, spend 32 octets and nine
     widths. With a different Ref f on the right, spend
     one octet and zero widths. Use checked parameters
     and measure only inspection. Also check the limit
     on the seventh step. At six, only the left Option
     has been formed and no comparison has run.
   - In a supplied expression construct a record with
     fields blob List(Bool) from a parameter and maybe
     from the new constructor. Its type takes five nodes.
     With Some, 65,527 Bools fit exactly at 65,536
     nodes and one more stops. With None the larger
     record fits. Reuse the same list payload and bound
     larger products on paper.
5. Probe single faults in disposable copies under time
   and memory limits. Run the named test alone green
   then red, restore saved bytes and compare. Report
   approximations, earlier stops and survivors.
   - Accept an extra operand. Accept Key or Time.
     Unwrap Some implicitly. Skip a fault in spare alone.
     Omit the binary tag from the rule pass. Lose the
     right parameter from demand. Compact sparse bindings.
   - Reject zero. Accept −1 or 3/2. Round through binary64.
     Cap by the local pointer count limit. Return an
     integer with width one for U. Accept address as a
     selector. Read a homonymous record field as a
     component. Swap the two address components.
   - Drop a None producer. Emit a row for None. Use the
     opened position as the asked position. Keep the
     first equal role and target for both positions.
     Use union position in place of authored position.
     Drop a store copy. Accept one missing delivery on
     the negative proposal. Trust the edited candidate.
   - Charge Some like None. Evaluate the right operand
     twice. Order constructed addresses by position
     before Ref. Scan the Ref
     before the inner component check. Forgive the final
     predicate occurrence. Skip formation charges during
     inspection.

Change only `typescript/src` and `typescript/test`. Run
typecheck, the full private suite and all 101 unchanged
claims against the pin on Node 24.0.0 and 24.14.0.
Compare stdout byte for byte. Use NODE_OPTIONS for worker
heap limits and one heavy job at a time. Stop and report
any shared contract conflict.
