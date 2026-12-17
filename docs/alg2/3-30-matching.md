# 3.30 · Which occurrences satisfied each test?

**Landed in [PR #322](https://github.com/bombadil-labs/rhizomatic/pull/322) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Can a second reader tell when
two conditions need the same occurrence, distinguish a
winning test from an equal fallback, and recover every
witness in a skipped arm or a later test?

Judge one ordered pair on a supplied group. Read
[08 §§3–5](../../spec/alg2/08-discovery.md),
[10 §2](../../spec/alg2/10-observations.md#local-decisions-and-alternatives),
[11 §§2 and 4](../../spec/alg2/11-program-bytes.md#4-correction-rules),
[07 §1](../../spec/alg2/07-relations.md#1-relations-and-expressions)
and [04 §2](../../spec/alg2/04-coverage.md) with
[discovery §§5, 8, 11 and 12](../../vectors/alg2/discovery.md#12-must-the-same-occurrence-satisfy-both-conditions)
and [binder scope](../../vectors/alg2/program-bytes.md#binder-scope).
Keep [3.29](3-29-constant.md) unchanged. A later slice will
use the checked rule during exploration. Running a constant
rule first could lose a branch or ask unauthorized questions.

## Check once, bind, then judge

1. Check a rule in memory with [3.3 declarations](3-3-row-keys.md)
   and no data. Take exactly [tests, fallback], each test
   [E, disposition] in order. Require each disposition and
   the fallback to be primitive Text ignore, dispute or
   suppress. Zero tests is legal. Check declarations first,
   then tests left to right, E before its disposition, then
   fallback. Check every arm and later test on a valid input.
   Return a reusable checked plan or invalid-program.
2. E is Bool on the named pair record {source Ref, target Ref}.
   Use the landed expression forms of 3.3,
   [3.4](3-4-target-options.md), [3.12](3-12-product.md)
   and [3.13](3-13-sensors.md). Add ["matching", predicate]
   wherever a Bool can occur in E. Its predicate is Bool on
   the named record {p Pointer, pair Pair}. No correction
   form inside any such predicate, even in an unused arm.
   No outer option binding is readable inside, and its name
   stays reserved. Allow inner cases with ordinary scope.
   Reserve all parameter names. Disjoint binders may reuse
   names. Other program names wait for program checking.
3. Keep ordinary expression checking unchanged outside rules.
   Reject wrong tags, arities, cycles, types, nested correction
   forms and bad bindings of locals as invalid-program. Keep
   deferred ordinary forms at Unimplemented. Also defer the
   other three outer correction forms and explicit endpoint
   selections on the pair as defined in 11 §4. A selection
   on a constructed record adds no endpoint. This interface
   checks only rules with the fixed pair type above.
   An earlier type fault can hide a later endpoint selection.
   Here `invalid-program` says nothing about the same rule
   under the wider pair type of 11 §4.
4. Bind the plan once to checked Values by name as in 3.3.
   Require exactly the declared bindings with their whole
   types, even unused ones. Only value parameters can occur
   in E or the predicate. Return invalid-binding on mismatch
   or a reusable bound rule. Neither phase executes E.
5. Take that rule, a checked pair Value and a nonempty array
   of checked Pointer Values. The caller establishes complete
   coverage, roles, body identity and membership. Supply one
   Pointer per matching authored position across all stores,
   in strictly increasing numeric position order. Require the
   exact schemas. Check p.ref = source, p.target = Ref(target),
   nonempty role and nonempty text in Some. Require integral
   positions 0 through 65,535 under the local body ceiling.
   Check the whole group before evaluating, even for a
   constant. A malformed group is API misuse (TypeError).
   Never infer absent occurrences from gaps.
6. For each test, number its matching forms from zero in
   tree order, left to right, counting each appearance of
   shared syntax. Evaluate each predicate once on **every**
   group entry in order before running that outer test.
   Keep every satisfying index. The matching Bool is true
   exactly for a nonempty list. Use those results when E
   asks for them. Keep ordinary short circuits, option scope
   and branch selection elsewhere. Run every E once, including
   after the first true result. Select that first true test,
   or the explicit fallback when all fail. Accept no callback
   as a rule or predicate.

## What the reader can recover

- Before binding expose the test count, dispositions,
  fallback, matching counts by test and whether the rule
  uses matching at all. An unreachable form still counts.
  Keep this information available without walking the trees
  again. A later traversal needs it before any response.
- On success retain the bound plan and inputs. Expose the
  selected disposition and winning test index or null for
  fallback, every test Bool, and by (test, form) its Bool
  and ordered list of satisfying group indices. Index back
  to any supplied Pointer, including a miss. Keep parameter
  Values recoverable by position in the checked declarations,
  which are in name order. Use direct links without evaluating
  or scanning unrelated entries.
  The next slice will link these same indices to 3.29's
  contributing stores and local rows.
- Read caller fields and entries once per appearance. Require
  own entries in the group. Take a private snapshot as each
  input is read. Preserve checked handles and immutable parts.
  No mutation through inputs, inspection or later calls.
  TypeError for forged handles or meters, RangeError for bad
  inspection positions. Propagate host exceptions unchanged.
  Return no plan or result from a stopped phase.

## Work and bounds

Share the landed compiler, binding checks, evaluator and
meters. Compile each occurrence once. Use a single allowance
per rule for 65,536 expression occurrences, 65,536 declaration
nodes (parameters and types in none) and 1,048,576 structural
type visits. The two fixed row schemas are internal. Count
matching and its child separately, with 128 levels from
each E at one through its predicates. Bound test count by
65,536 and group length by 65,536 before reading entries.
Keep existing guards on inferred types and constructed Values.

Use one [3.5 operation budget](3-5-filter-project.md#work-and-local-limits)
per judgment with 3.13 arithmetic. Allow 1,048,576 each of
executed occurrences, comparison components in expressions
and arithmetic units. Count each executed ordinary node.
Count matching as one leaf when reached in E, in addition
to predicate work even where E skips the leaf. Give fresh
allowances per call on cumulative meters. Keep the internal
evaluation usable with an instruction's shared allowances.
Stop with ExecutionLimit before exceeding a local bound.

Validate the group once. Borrow pair and pointer payloads
for the environments. Never serialize, reduce, sort or copy
a group per site. For p entries and s sites, p × s predicate
runs each cost at least one step. Store only the actual
hits alongside the inputs, tests and sites. Never reserve
the product in advance. Count group entries, tests, sites,
predicate runs and hits alongside existing work. Report
copies, retained links, Text and wide integer costs and
costs outside meters. The guards do not bound aggregate
octets of already checked inputs.

## Evidence for merge

1. Hand derive [§12](../../vectors/alg2/discovery.md#12-must-the-same-occurrence-satisfy-both-conditions)
   before running the witness. Check every byte count and
   digest, outcome, winner, occurrence and witness list.
   Use the same plan for all bindings and both pairs. Use a
   shared syntax array at both sites of test 4. For a → f
   check 58 expression occurrences once and 21 predicate
   runs per judgment. Expect 132, 127 and 122 executed
   occurrences in binding order. For b → f with "uses" expect
   seven predicate runs and 50 executed occurrences. Include
   every §5 matching case, with the added source test and
   its fallback.
2. Use both inner fields. Check p.ref against pair.source
   and the extracted Ref of p.target against pair.target,
   with swapped endpoints as controls. Check a whole pair
   against a value parameter. Put matching in a record
   field and extract it. Use a pair-only test, an empty
   rule, a hidden site alone and two true tests with the
   same disposition. Test a constructed sourceHeader field.
   Show all three dispositions as test and fallback.
3. Check the scope cases of §12 and a Some arm that executes.
   Reject a wrong row, non-Bool in either place, bad arity,
   omitted fallback, allow, relation reference, all four
   nested forms, a cycle through matching and a bad last
   test after true. Keep ordinary matching invalid outside
   a rule. Check unused, missing, repeated, extra and
   mistyped bindings. Check mutations, single reads, nested
   calls, hostile arrays, holes, changed inspected copies,
   forged inputs, bad positions and a reused meter.
4. Reject each group fault separately. Include wrong source,
   wrong target, Entity with the same octets, Occurrence,
   empty role or Some text, an empty group, reversed and
   repeated positions, −1, 1/2 and 65,536. Accept 65,535.
   Require zero executions with a faulty final entry.
5. Test 128 levels through a predicate and one over. Split
   65,536 occurrences across tests and go one over. Bound
   excess counts on unread entries. With 1,023 positions
   and 1,024 tests each matching literal false, spend
   exactly 1,048,576 steps. Add one ordinary false test
   to stop. Split component and arithmetic charges across
   sites. Test exact fit and one short for each. Small
   private limits that only lower the defaults are fine.
   Show that a skipped ordinary branch spends no arithmetic
   but a predicate in it can exhaust the allowance.
6. Probe these faults separately. Select the last true test,
   conflate a winning test with fallback, stop after a winner,
   skip a hidden site, merge repeated sites, stop at one
   witness, satisfy a conjunction across occurrences, require
   one witness across two sites, report authored positions
   as indices, lose the pair inside a predicate, capture an
   outer binder, allow shadowing across matching, accept
   nested matching, reuse a result after rebinding, omit an
   unused binding check, accept a wrong source, accept a
   duplicate position, reset steps between tests or reset
   arithmetic between sites. For each run one named small
   test alone green on unchanged code and red on a disposable
   mutant. Restore from a saved copy and compare. No large
   cases on mutants. Use finite inputs, heap and time limits,
   core dumps off, at most four workers and the branch npm
   safeguards. Run typecheck, private suite and unchanged
   101 claims on Node 24.0.0 and 24.14.0.

Only typescript/src and typescript/test change. No new
dependencies, other witness, archive or live service.
Leave acquisition, standing, endpoint and source pointer
tests, earlier rows, program bytes, authority, Basis and
Replay to later work.
