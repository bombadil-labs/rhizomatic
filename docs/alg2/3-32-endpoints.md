# 3.32 · Which endpoints does the whole rule need?

**Landed in [PR #324](https://github.com/bombadil-labs/rhizomatic/pull/324) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Can another reader tell which
headers and signer sets every pair needs before seeing a
single answer? Why can a later test change the type of
the first? When do equal claimed authors still lead to
an ignore?

Extend [3.30](3-30-matching.md) on supplied Values.
Read [11 §§2 and 4](../../spec/alg2/11-program-bytes.md#4-correction-rules),
[08 §§3–5](../../spec/alg2/08-discovery.md#4-one-decision-per-pair),
[04 §2](../../spec/alg2/04-coverage.md#2-the-exact-question),
[05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload),
[07 §1](../../spec/alg2/07-relations.md#1-relations-and-expressions)
and [10 §2](../../spec/alg2/10-observations.md#local-decisions-and-alternatives).
Use [discovery §§3–4, 8, 12 and 14](../../vectors/alg2/discovery.md#14-which-endpoints-does-the-whole-rule-need),
[program bytes §4](../../vectors/alg2/program-bytes.md#endpoint-or-earlier-row)
and [binder scope](../../vectors/alg2/program-bytes.md#binder-scope).

## One pair type before checking expressions

1. Extend checkRule, binding and judgeRule. Keep the
   3.30 syntax, including checked Values for literals,
   and all its tests and predicates. Support all sixteen
   subsets of the four endpoint fields. A plan with
   none selected still has the two-field pair.
2. Check declarations first. Read the rule once per
   appearance and resolve the whole pair type before
   ordinary typing. Inspect all tests, branches and
   predicates, including skipped syntax and tests after
   a winner. Use exactly the two shapes in 11 §4.
   In a test count field(row, name). In a matching
   predicate count field(field(row, "pair"), name).
   Only sourceHeader, sourceSigners, targetHeader and
   targetSigners add fields. Count the selection even
   under another field access. No inference from aliases,
   record shapes, parameters or names used as data.
3. Give every test that same named record and every
   predicate that same pair in {p Pointer, pair Pair}.
   Use exact Text order. Source and target are Refs.
   Each header is Option(Header) using the whole 04 §2
   record. Each signer field is Set(Key). Keep sources
   and targets separate even for equal Refs. A direct
   selection anywhere can make an indirect use valid
   everywhere. Without it, an indirect use requiring
   that field gives invalid-program.
4. Expose the exact pair schema and the selected endpoint
   names in field order from the checked plan before
   binding, without scanning syntax or tests again.
   Keep the matching requirement independent. Allow
   inspection without changing the existing result shape
   of inspectRule. A later reader will use the names
   to ask body(source), proof(source), body(target)
   or proof(target) even for unselected arms.
5. Use the landed compiler, binder and evaluator. Keep
   3.30's scope and invalid-program, invalid-binding,
   TypeError and Unimplemented distinctions. The syntax
   pass can find shape faults, reach a local limit or
   encounter a host exception before earlier type faults.
   If that pass meets a deferred expression or correction
   form where the grammar permits it, throw Unimplemented
   before ordinary typing. The form can hide a selection,
   so an earlier type fault cannot give invalid-program.
   Deferred scalar components can wait for typing because
   the pass already reads their operands. Check ordinary
   types in test order once the schema is fixed. No order
   is required between independent faults in malformed
   syntax. Preserve single reads, snapshots,
   host exceptions and ordinary expressions outside rules.
   Keep pointer, exists and correlate deferred in a test,
   invalid inside matching. No new expression forms.

## Judge a supplied pair

- Require a checked Value of exactly the resolved type,
  even for fields no test will evaluate. Check each Some
  header's ref against its own endpoint, then validate
  the group against source and target by their actual
  field positions. TypeError before execution on misuse.
  Never fill a missing field or infer an empty answer.
  None and the empty Set(Key) are ordinary supplied values.
- The caller supplies complete observations, valid headers
  and distinct signers from verified proofs, and establishes
  coverage, identity and consistency. This helper checks
  no body or proof. Even when source and target coincide
  it does not compare their headers or signer sets with
  each other. A missing response cannot be presented
  as a completed miss. Retain the exact pair, all group
  entries, the bound rule, results, winner and witnesses
  through the existing inspection paths.
- [3.31](3-31-follow.md) has no H or P route yet. On a
  genuine bound rule selecting any endpoint, throw
  Unimplemented before reading the slot or issuing a
  judgment from the group alone, even on empty operands.
  Apply this to direct helper calls too. No fabricated
  narrow pair. Preserve endpoint-free runs and their
  charges, including 3.29 constant calls.

## Work and ownership

Keep [3.30's allowances](3-30-matching.md#work-and-bounds).
Resolve and compile in linear passes over expression
occurrences apart from the existing name, type and text
work. No trial compilation over candidate subsets.
Count a checked occurrence once. Count the resolution
work separately. Neither pass executes a test.

Bound the first pass too. Limit a rule to 65,536 tests
and 65,536 expression occurrences together across all
tests, including predicates. Keep 128 levels, 65,536
declaration nodes across parameters and none types and
1,048,576 structural type visits as before. Internal
row schemas stay outside declaration counts. Check
lengths before reading variable sequences. Bound cycles
on the active path. Read shared syntax once per appearance.
Preserve each appearance as read, including nested type
inputs. A later getter may change a previous array.
Do not enumerate arbitrary host properties or recursively
copy literal handles. Report temporary and retained
storage, including any snapshot. Keep allowances local
on a reused meter.

Borrow the pair payload for all environments. No copies
of a signer set per occurrence or test, new hashes, wire
round trips or repeated fraction checks. Charge whole-pair
comparisons and membership to the ordinary expression
budget. Report validation separately. No stopped phase
produces a partial handle.

## Evidence for merge

1. Derive every §14 length and digest before running the
   witness. Reproduce the changed assertion, all pairs,
   the wider environment and the concatenation. Run all
   32 header and signer combinations under the same plan.
   For the two option tests expect 14 + 13 checked
   occurrences. With both headers present expect 23
   executed occurrences. With SH absent expect eight,
   with only TH absent fourteen. Check both Bools even
   when ignore wins. Use the exact group for each source.
2. Run the four W cases on one plan. Check 44 occurrences,
   51 steps, three predicate runs, each witness and its
   link to the original Pointer, and the retained pair.
   Try 51 steps and 50. Repeat with a second binding on
   one meter. Try every shortened and mistyped variant.
   For all sixteen subsets use both selection locations.
   Verify exact plan fields, matching flag, whole-row
   equality, outcomes, witnesses and group checks. Supply
   pairs differing by just one extra or missing field.
3. Cover all direct and indirect cases in §14, including
   disjoint and nested header binders from program bytes.
   Check selections in a tuple, a record field, an
   untaken case arm and a test after a true literal.
   Use the same eq(row, row) array in the outer test
   and inside matching. Also share an endpoint
   selection that is legal only in the outer context.
   Reject the inner use. Keep a parameter and
   a constructed lookalike from adding a field. Exercise
   a time inside a present header. Check a symbolic
   self-pair. Reject a wrong Header schema, a List(Key),
   a Set(Ref), a wrong Header ref on either side and a group
   with the wrong target when all four fields are present.
   Reject a missing or mistyped expected binding before
   judgment.

   Take the indirect sourceSigners test on the conditional
   in §14. Follow it with a pointer form whose predicate
   compares pair.sourceSigners directly to itself. Require
   Unimplemented in both test orders. Without the pointer
   test require invalid-program. Inside matching the pointer
   form remains invalid-program.
4. Check forged handles, hostile getters, mutations of
   syntax, inspection copies and nested types, nesting
   on one meter and a cycle through a field. Arm the
   slot to throw on access and try endpoint rules through
   3.31 and its group-only evaluator. Check all prior
   endpoint-free paths. Replace only obsolete expectations
   of endpoint deferral in the existing tests.
5. Compare sourceSigners directly to itself 13,107 times
   in separate tests and add one true literal test.
   Expect 65,536 checked occurrences. Wrap that literal
   in not and stop. Put 65,536 fields behind one record
   node and stop before reading field zero. Use a sparse
   array with a throwing getter. Fit 128 levels through
   matching and an endpoint selection, then stop at 129.
   In 16,384 tests compare two None expressions, each
   declaring Option(Bool). Their types fill 65,536
   declaration nodes. Add one unused Bool parameter
   and stop. For W compare the whole row to itself
   twice, then each endpoint field to itself once, all
   in separate tests. Fit 75 comparison components and
   stop at 74, excluding validation.
6. Probe the faults below separately. Run one small named
   test alone green on unmodified code then red alone on
   a disposable mutant. Restore each file from a saved copy
   and compare. For limit mutants lower the same limit
   on both copies. Keep any such override private.
   No large cases on mutants. Use finite inputs, time and
   heap limits, core dumps off, four workers at most and
   the branch npm safeguards. Require typecheck, full
   private suite and unchanged 101 claims on Node 24.0.0
   and 24.14.0.

   - Fix the pair type from the first test alone. Stop at
     a true literal. Skip a matching predicate. Add all
     four fields for one selection.
   - Infer an endpoint from an indirect selection, a
     constructed record or a parameter, each separately.
     Give the predicate a narrower pair. Use the old
     target offset in group validation.
   - Skip the source or the target header Ref check,
     separately. Accept an extra field. Substitute target
     signers for source signers. Discard a witness after
     a winner. Reuse a judgment across bindings.
   - Read syntax again during typing. Reset the occurrence
     allowance per test. Reset comparison work per test.
     Let a rule needing endpoints enter 3.31. Postpone
     a deferred pointer form until ordinary typing.

Only typescript/src and typescript/test change. No new
dependency, other witness, archive or live service. Leave
acquisition of headers and proofs, source pointer and
earlier row forms, authority checks, program bytes, Basis
and Replay for later slices.
