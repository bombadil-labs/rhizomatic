# 3.48 · Which grant lets the withdrawal act?

**Landed in [PR #360](https://github.com/bombadil-labs/rhizomatic/pull/360) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

Why do grants 1 and 4 together fail to authorize n?
Which answer does an empty seed set still require?
How can two decisions ask for the same grants and
find different witnesses?

Connect the [earlier row test](3-37-earlier-rows.md)
to pinned programs. Begin with [Replay §§20–21](../../vectors/alg2/replay.md#20-which-grant-lets-the-withdrawal-act),
[discovery §19](../../vectors/alg2/discovery.md#19-which-earlier-rows-support-this-decision)
with §§4, 8 and 16, [program bytes §4](../../vectors/alg2/program-bytes.md#4-syntax-distinctions),
[the handoff](../../vectors/alg2/handoff.md), [Basis §§21–25](../../vectors/alg2/basis.md#21-which-withdrawal-still-acts)
and [Replay §§5, 11 and 17–19](../../vectors/alg2/replay.md).
Read [01 §1](../../spec/alg2/01-values.md), [04](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md), [06](../../spec/alg2/06-receipts.md),
[07 §§1 and 6](../../spec/alg2/07-relations.md),
[08 §§3–7](../../spec/alg2/08-discovery.md), [09](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md), [11 §§1–4 and 6](../../spec/alg2/11-program-bytes.md),
[12 §1](../../spec/alg2/12-result-bytes.md), [13](../../spec/alg2/13-invocations.md),
[14](../../spec/alg2/14-basis.md) and [15](../../spec/alg2/15-replay.md).

## One new form in a program rule

1. Extend [3.46](3-46-handoff.md) through calls and
   [4.20](4-20-verify-replay.md). Admit
   `["exists", A, E, F, predicate]` in a correction test,
   wherever matching is allowed. A selects a relation
   parameter or one earlier result by name and exact
   label in this instance. This includes any correction
   port and any output selected by an earlier call.
   No forward, self, value, unknown or unselected reference.
   The rule uses the full relation from that operand.
2. Keep the two passes. In the syntax pass check arity,
   resolve A as an operand, then visit E, F and predicate
   in order. Snapshot each appearance once. E sees the
   pair, F one earlier row, predicate the record {g, pair}.
   Count direct endpoint selections on the pair only,
   across the whole rule. F cannot add one. Then type
   the rule with that fixed pair. Require equal key types
   and a Bool predicate. All three expressions can use
   value parameters. Keep binder exclusions, fresh locals
   and the ban on nested correction forms from 11 §4.
3. Check idle instructions too. A static fault here gives
   invalid-program at the correct instruction with the
   usual import path. A permitted correlate still stops
   locally in the syntax pass before inspecting its
   operands. As in 3.46 this private stop ends checking,
   even before a fault in a later test or instruction.
   A prohibited nested form is invalid. Preserve first
   faults already found and defer ordinary typing until
   the syntax pass succeeds. Leave the standalone
   supplied-rule APIs and their stops unchanged. Keep
   other deferred instructions and expressions deferred.
4. Keep D and roles as operands 0 and 1. Append one link
   per exists appearance in test order and tree order
   within a test, even for repeated operands. Number
   sites among all kinds as before. From test and site
   recover the operand position, actual declaration or
   instruction and port, and common key type. Preserve
   program names, including names that resemble internal
   labels. No synthetic binding can be confused with a
   user declaration, leak into portable items or change
   the value parameters a caller supplies.

## Follow demand in both directions

- Keep the original binding walk and decisions for
  slots, corrections and flows, even for idle calls.
  Mark every relation operand whenever any correct
  port is needed. Mark value references in E, F and
  the predicate even on no rows. Trace all selected
  child outputs and every argument of a demanded call.
  A candidate can designate an already demanded input.
  It cannot start an instruction. Check demand by
  producer identity, even when Values coincide.
- Run marked producers once in declaration order.
  Bind the actual operand Values in this instance.
  Each earlier read or call can fail at its own site
  before the correction begins. Preserve shared strict
  acquisition, repeated uses, consistency across steps,
  failed-input closure, cycles and standing. A grant
  test alone requires neither matching, a source read
  nor an endpoint. Any resolved endpoint still applies
  to every pair, including when the grant group is empty.
- Reuse the 3.37 evaluation. For each eligible pair
  run every site, including those skipped by the outer
  expression or after a winner. Evaluate E first. On
  first use of this site in this correction, evaluate F
  on every row in typed order and build one index.
  Look up the whole typed key. Test each member of the
  group in order, including after a hit. One row must
  meet the entire predicate. Reevaluate per pair, even
  for a shared key. Preserve short circuits within
  ordinary expressions and first winning test. With
  no eligible pair do no E, F, lookup or predicate work.
- Carry these dependencies through observed runs,
  selected results, root and call identities, Basis,
  retention, offline matching and repetition. In
  [4.11](4-11-basis-inputs.md) require precisely the
  demanded root arguments. In [calculation](4-12-calculation.md)
  bind from the supplied inputs and computed ports.
  Keep sparse root bindings and complete child bindings.
  Use the same rule semantics over the supplied rows,
  including the conditional rows of 4.13–4.15. Give no
  prepared-source handle, signature check or evidence
  claim to a calculation. Retain the original strict
  responses and compare both result records.
- On both successful run and calculation, follow the
  site to its producing instance, operand and Value.
  From a judgment recover E’s typed key, the complete
  group and hits as positions in that relation. Keep
  the key on a miss. By row position recover the row
  and its F key even when never requested. Follow an
  earlier read row to every contributor using existing
  links. Keep ignored and ineffective judgments.
  Direct inspection takes constant work plus requested
  data, with sealed handles and fresh lists. Reject
  forged handles and wrong kinds with TypeError and bad
  positions with RangeError. A site of another valid
  kind may instead give null as in 3.37.
- Verification still returns just the frozen decision.
  Keep separate permission for the entire evidence
  and all four items, including candidates at Answer.
  Check every entry on actual use and reject extras
  before assembly. Never reopen an original route.
  No new wire form or change to the 101 claims.

## Work and stops

Keep the limits and charge points of the existing paths.
Count A as a relation operand at each syntactic use,
including in the static links. At the existing operand
row check before the correction charge the sum of D,
roles and every A’s row count, including repeats, once
per demanded instruction in both run and calculation.
Borrow the relations. Never copy a schema or relation
for every pair. Preserve limits on declarations, type
visits, comparisons, links, values and expression work.
Keep checked plans bounded by syntax and checked types.
Document any new cost outside counters.

Share the existing rule steps, comparison components
and arithmetic allowances across instances within a run
or calculation. Include executed rule expressions once
in program work. Count E lookups, F evaluations, groups,
predicate runs, hits and retained positions. Keep the
3.37 comparison and storage bounds. With n rows and q
lookups per site use O((n+q) log(n+2)) whole-key
comparisons outside expressions. Share each group and
its positions. Pay for each actual predicate evaluation
and hit. Never reserve the product of all sites, pairs
and rows. Keep separate indexes by site and correction
instance. Reusing a meter carries counts alone. Preserve
ExecutionLimit, semantic refusals and host exceptions
as distinct outcomes.

## Evidence for merge

1. Derive Permit and every figure in Replay §§20–21
   from the contracts and fixture bytes before calling
   the witness. Check the program pin, all 128 runs
   through retention, the six concatenations, every
   group, hit and decision against a hand model.
   Decode transported items. Calculate each Basis
   and verify each Replay with original routes closed.
   Use the supplied file for local evidence and the
   handoff for independent choices. Trace both sites
   and every contributing row on the full case. Verify
   the four levels under their own permissions and
   reject cross-level substitutions. Run the actual
   Answer and Candidates projections at their levels.
2. Check the edits, omissions and designations in both
   sections. On the full case omit each of arguments
   0–5 and add 6 separately in Basis. Withhold each
   of the six responses in turn. Compare failed
   verification with a fresh incomplete at 0 for
   body or 1 for incoming. Keep the empty D case,
   also without seen. Drop the hidden read from the
   table, change its row, remove a grant hit, and
   substitute stale results. Distinguish a changed
   Basis with correct results from a false claim.
   Check one extra authenticated entry after an
   actual demand, with no answer for the extra.
3. Run discovery §19 as a pinned program, including
   both S orders, the losing-witness edits, changed
   Key, empty G, unmasked second test and extra seed.
   Compare the full original trace and standalone
   digests with the published tables. Exercise the
   missing-answer table with real addresses. Leave
   symbolic identity collisions to the supplied path.
   Test endpoint selections in E and predicate. Contrast
   Permit’s g.sourceSigners in the predicate with a
   selection of sourceSigners on the grant in F. Neither
   adds a proof request. Include matching, pointer
   and exists in one rule with distinct hit domains.
4. Cover an earlier correction port, two selected ports
   of one call, an unselected port, repeated operands,
   a hidden value parameter in each key and predicate,
   and two calls to one program with different grants.
   Trace a child hit through a restricted slot to the
   correct component. Follow an earlier read used only
   in a hidden test through a prefixed refusal. Compare
   an idle sibling, an empty operand, no roles and an
   equal but undemanded candidate. Check invalid shapes,
   keys, scope, shadowing and stop order, including
   idle sites. Test all [§20 static variations](../../vectors/alg2/replay.md#which-rules-fail-before-any-read)
   for the stated reason and site or valid control.
   Replace superseded program stops in the 3.46 tests.
   Keep the supplied-rule boundaries.

   The positive execution cases for a correction port,
   two selected ports of one call, two calls with different
   grants and a restricted slot are private controls.
   Record independent derivations in the PR. Carry these
   four cases forward for shared vectors before Rust export.

5. On full Permit expect two steps, eight slot positions,
   six uses, 350 embedded key octets, nine operand rows
   and 73 rule steps. The read has one key row. The
   correction charges 1 for D, 1 for roles, 5 for grants
   and 1 for headers. Test 0 costs 2 for E, 10 for F,
   3 × 13 + 8 for predicates and 1 for its outer leaf.
   Test 1 costs 2, 3, 6 and 2 respectively. Fit and
   cross by one on both paths where applicable with
   private lowerings. Cross a shared allowance in a
   later instance, a comparison while indexing and a
   predicate after a hit. Check one site on many pairs,
   one constant key and many misses with modest inputs.
   Compare counts to hand bounds. Test handles, copies,
   direct imports and each changed source module loaded
   first. Extend the 4.20 shadow probe to items, bases
   and request. Check the two item equalities, one
   Basis equality and octets emitted for indexing
   and matching q on their original meters.
6. In disposable copies run a named test alone green
   then red for each single fault. Restore saved bytes
   and compare after each. Explain approximations,
   earlier stops and survivors.
   - Accept an unselected port. Take the first port.
     Use a value parameter as a relation. Infer an
     endpoint from F. Miss a field in E. Capture a
     local from outside the form. Skip an idle fault.
   - Drop a hidden operand during marking. Let a
     designation start an idle producer. Skip an
     earlier read on empty D. Drop a parameter used
     only by F. Accept a missing grant argument in
     Basis. Bind a child to the first instance’s grant.
   - Skip a losing site. Merge witnesses across rows.
     Test one hit only. Reuse hits at a shared key.
     Lose a miss key. Return group offsets as hits.
     Replace an operand link by an equal sibling.
   - Index per pair. Share indexes across calls.
     Charge repeated operands once. Reset rule
     allowances in a child. Skip F’s program charge.
     Skip lookup comparison charges. Take a reported
     decision as computed. Drop the hidden read in
     repetition. Let each of the three shadowed getters
     redirect work in turn.

Run typecheck, full private suite and unchanged claims
on Node 24.0.0 and 24.14.0. Compare stdout with the
agreed pin byte for byte. Keep changes under
`typescript/src` and `typescript/test`. Report costs,
commands, uncertainties and test repairs. Stop and
report any contradiction in the shared contract.
