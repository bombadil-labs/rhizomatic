# 3.35 · Which pointer did the rule inspect?

**Landed in [PR #327](https://github.com/bombadil-labs/rhizomatic/pull/327) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Can a pointer that never created
a correction decide it? Can a second reader tell which
occurrence each index names, even in a skipped operand?
What can the rule conclude from an explicit empty answer?

Extend [3.30](3-30-matching.md) and [3.32](3-32-endpoints.md)
on supplied Values. Use [discovery §17](../../vectors/alg2/discovery.md#17-which-pointer-did-the-rule-inspect)
with §§5, 8, 12 and 14. Read [08 §§3–5 and 7](../../spec/alg2/08-discovery.md),
[11 §§2 and 4](../../spec/alg2/11-program-bytes.md#4-correction-rules),
[01 §§1–2](../../spec/alg2/01-values.md), [04 §2](../../spec/alg2/04-coverage.md#2-the-exact-question),
[05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload),
[07 §1](../../spec/alg2/07-relations.md#1-relations-and-expressions),
[10 §2](../../spec/alg2/10-observations.md#local-decisions-and-alternatives)
and [binder scope](../../vectors/alg2/program-bytes.md#binder-scope).

## One rule with two inputs for predicates

1. Add ["pointer", predicate] anywhere matching is legal.
   Both are Bool forms on the same pair. Each predicate
   is Bool on the record {p Pointer, pair Pair}. Apply
   3.32's whole-rule resolution inside both, including
   after a winner. Keep one snapshot per syntax appearance,
   one pair type and one set of checked declarations.
   Keep outer local names reserved but unreadable inside
   a predicate. Forbid all four correction forms inside
   either kind of predicate. Keep exists and correlate
   deferred in tests, with the 3.32 early Unimplemented
   rule. Preserve ordinary checking outside rules.
2. Number sites within each test from zero in tree order
   across both kinds together. From a checked plan expose
   the kind at each site and two independent requirements,
   matching and source pointers. Include hidden sites.
   Answer each by direct index or flag before binding,
   without walking syntax. Keep existing inspection shapes.
   The sites counts include both kinds. Only matching
   sets the matching flag.
3. Prepare a reusable source input from a checked Ref n
   and a checked Value of exactly the [pointers response](../../spec/alg2/04-coverage.md#2-the-exact-question)
   type, Set({key {ref Ref}, value Pointer}). Keep the
   Ref even when the Set is empty. Require every key.ref
   and value.ref to equal n. Require nonempty roles,
   integral positions from 0 through 65,535, distinct
   within this input, and the context restriction of
   01 §2. Some needs nonempty Text and an Entity, Ref
   or Occurrence target. Allow every valid role and
   target, gaps and the empty Set. Check in one pass.
   Preserve typed row order. No sort by position.
4. Offer a judgment call with the 3.32 bound rule, pair
   and incoming group, plus this prepared input exactly
   when required and null otherwise. Keep the optional
   meter and lowerable limits. Require n = pair.source
   even on empty. Check the supplied handle and source,
   pair including headers, and entire incoming group
   before any expression runs. Keep the 3.30 nonempty
   group in increasing authored position order, even
   with no matching sites. Never fill either input from
   the other or require them to agree.
5. For each test evaluate every site in order before its
   outer expression. Run a matching predicate on every
   group entry and a pointer predicate on every source
   row in order, binding p to value. Keep all satisfying
   indices, including after a hit. Empty input means
   false and no hits. Keep the ordinary short circuits
   inside predicates and tests. Evaluate every test.
   Select the first true one or the explicit fallback.
6. Keep the landed judgment and its links. Make the site
   kind, Bool and hit list recoverable by (test, site).
   A matching index leads to the original group entry.
   A source index leads to that exact Pointer and row
   of the supplied Set. Expose the prepared input or
   null, its Ref, original Set and row count. Allow direct
   inspection of any entry, including misses. Preserve
   distinctions between no source input, an empty input
   and a predicate with no hits on a nonempty input.
   Retain ignored pairs and losing tests in full.

The caller supplies the rows, coverage, roles and evidence.
This helper judges the actual rows before joint consistency
is known. A failed required read permits no judgment during
exploration. A committed empty answer can give a judgment
even when the incoming evidence will later prove an omission.
No acquisition or final refusal verdict here.

Keep the old judgeRule call for rules without pointer.
For rules needing pointer, that call and the [3.31](3-31-follow.md)
and [3.34](3-34-acquire-endpoints.md) traversals and their
direct rule sessions must throw Unimplemented before reading
the group or slots. Include empty operands. Keep the 3.31
stop on endpoint rules. Existing behavior and charges stay
fixed on supported paths. Replace only obsolete pointer
deferrals in prior tests. Keep a selection hidden inside
a deferred form as a regression using exists or correlate.

## Work and ownership

Share the rule compiler, evaluator, Value checks and budgets.
Keep [3.32's bounds](3-32-endpoints.md#work-and-ownership)
across both kinds. A form and its predicate root are separate
occurrences and levels. During execution charge the form as
one leaf only when reached by the outer expression. Charge
all predicate runs, including at skipped leaves. Share one
allowance each of 1,048,576 steps, comparison components
and arithmetic units per judgment. Keep an internal path
usable with an instruction's shared allowances.

Count preparations and source rows checked separately
from matching entries and evaluation. Report tests, sites,
runs, hits and execution work. For m matching and s source
sites on g and p rows expect m × g + s × p runs on a pass.
A second pair can reuse the prepared input but pays for
all its own tests. Borrow checked payloads. Never validate
the source rows again per pair, copy them per site, or
allocate the product before running. Keep scratch linear
in inputs, tests, sites and actual hits. Explain uncounted
work and storage including the position check.

Seal inputs and results. Keep the existing checks on syntax,
meters, handles, host exceptions, nesting and returned copies.
Use TypeError for misuse including missing or extra source
inputs, RangeError for bad inspection positions and
ExecutionLimit for a local ceiling. Return no partial handle.

## Evidence for merge

1. Before using the witness derive §17's five lengths and
   digests, the environments in §12, orders, outcomes and
   lists by hand or separate encoder. Check them all.
   In the main example expect 57 checked occurrences,
   eight sites, 29 predicate runs, nine hits and 164 steps.
   Verify the two uses of index 2 at test 2 directly.
   Preserve both repeated uses pointers and the skipped
   P(U) list. Run the two single-role cases. Supply each
   subset in the second table. Keep M(C) even when P(O)
   fails. With just quotes and an empty source Set
   every test loses. Require a null winner. Check the
   separate negation rule on the empty and full Sets.
   Distinguish a winning test with no hits from fallback.
2. At d and e of §5 reuse one prepared n. Compare the
   matching and source policies. Then use a source
   predicate comparing p.target with a parameter of type
   Target. Rebind from Ref(d) to Ref(e) on the same plan.
   Also compare extract(6, p.target) to Some(pair.target).
   Expect [4] at d and [0] at e on the same source input.
   Check one preparation, fresh runs and unchanged
   earlier results.
3. Repeat §14's sixteen subsets with direct selections
   inside pointer on the four rows of a. Each such site
   has witnesses [0,1,2,3]. Include the concatenation
   digest. A later pointer selecting
   sourceSigners makes the indirect comparison in §14
   check in either test order. Without that selection
   require invalid-program. Try a constructed field,
   a hidden selection, a shared array under both forms,
   nested forms, wrong types, cycles and the binder
   cases of 3.30 including a Some arm that executes.
   Check each of the four combinations of requirement
   flags, including a lone source site behind true.
4. Reject wrong types, a bare Set(Pointer), a different
   attached key, a different Pointer ref, repeated
   position across contexts, fractions, negative and
   excessive positions, empty role and invalid contexts.
   Accept 65,535, absent context on Text and present
   context on Entity and Occurrence. Try a prepared
   input for the target, even empty. Check forged and
   proxied handles and meters, bad positions, mutations
   of inspection copies, single reads, nested calls and
   the stops on the older entry points.
5. Fit 164 steps and stop at 163. Cross the two kinds
   with M(U) or P(U) on three and four rows. Seven
   Text comparisons fit seven components and stop at six.
   Repeat with predicates comparing 1/1 + 1/1 to 2/1.
   Fit 84 arithmetic units and stop at 83. Keep the
   second site behind a true first operand of or.
   Use fresh allowances on the same meter. Check 128
   levels through pointer, then 129.
6. Probe each fault on a disposable copy. Run one named
   small test alone green on unchanged source, then red
   on its mutant. Restore from a saved copy and compare.
   Report which assertion or exception caught each one.
   - Feed the matching group to pointer. Feed the source
     rows to matching. Filter source rows by roles seen
     in the group. Sort source rows by position. Return
     authored positions as source indices. Merge sites
     sharing syntax. Stop on the first hit. Skip a hidden site.
   - Let pointer set the matching flag. Miss a hidden
     source requirement. Ignore a later endpoint selection
     inside pointer. Capture an outer binder. Permit
     matching inside pointer.
   - Accept an empty input for another source. Accept a
     wrong attached key. Allow a repeated position. Fill
     an omitted pointer from the incoming group. Reuse
     a result across pairs. Reset steps between kinds.
     Reset arithmetic between kinds. Let a pointer rule
     enter 3.34.

Only typescript/src and typescript/test change. One private
TypeScript PR by Opus 5.5. No new dependency. Require
typecheck, the full private suite and all 101 unchanged
claims on Node 24.0.0 and 24.14.0. Follow the branch
safeguards for installs and probes. Use small finite inputs,
time and memory limits, core dumps off and at most four
workers. Leave acquisition, earlier rows, program bytes,
authority, Basis, Replay and other witnesses for later.
