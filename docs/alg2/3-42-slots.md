# 3.42 · When does a second slot need another answer?

**Landed in [PR #334](https://github.com/bombadil-labs/rhizomatic/pull/334) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5. Give the runner
the four source slots of the handoff. Why can one answer
from M serve two slots? When is A's empty answer essential,
and which call first needs it? How can two names for the
same question expose a contradiction?

Use [program bytes §10](../../vectors/alg2/program-bytes.md#10-one-store-in-two-slots),
[programs §§2, 4–6](../../vectors/alg2/programs.md),
[handoff](../../vectors/alg2/handoff.md) and
[coverage §§6 and 12](../../vectors/alg2/coverage.md).
Read [01 §1](../../spec/alg2/01-values.md),
[04 §§1–5](../../spec/alg2/04-coverage.md),
[05 §2](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md),
[09 §§1–5](../../spec/alg2/09-programs.md),
[11 §§1–3 and 6](../../spec/alg2/11-program-bytes.md),
[13 §2](../../spec/alg2/13-invocations.md#2-source-choices)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Extend [3.39](3-39-policy.md), [3.40](3-40-computed-reads.md)
and [3.41](3-41-calls.md). Keep the fixed
[3.25 sequence](3-25-reuse.md) working as before.

## Bind the declared slots

1. Support zero to 64 indexed slots per program and per
   expected interface. Check them all in declaration order,
   including unused ones. Preserve the namespace, binder,
   import and fault order rules. Resolve a read to its
   local slot ordinal. Reading all from an indexed slot is
   invalid-program. Keep batch as Unimplemented, comparing
   the actual and expected interfaces before that local
   stop at an import. Keep the other local stops.
2. At a call require exactly one mapping per child slot,
   by name in child declaration order. Each right side
   names a declared caller slot. It can occur more than
   once. Keep both ordinals and both names recoverable.
   A bad mapping gives invalid-program at the call,
   including in a standalone check. Use the full ordered
   slot declarations for interface equality.
3. Add a general run entry taking the same plan or graph,
   arguments, selection, clock and optional meter, with
   one table of [3.24 columns](3-24-acquire.md) and an
   array of named root assignments in any order. Each
   assignment pairs a root slot name with an ordered
   union. Use one column per distinct component name.
   Allow extra columns. The table order is independent
   of both declaration order and union order. Keep the
   previous run entry on zero or one root slot, even
   when a child has several. Preserve its binding faults.
   Stop locally with Unimplemented for a multi-slot root
   given only the old shorthand. Do so after checking
   for unresolved imports and before binding.
4. The caller fixes generation 2, preview.1 and a common
   clock. It has established each component's scope,
   coordinates, trust and routes, resolved any external
   aliases and authorized the whole closure, combinations,
   reuse and all argument and key flows, including at
   skipped sites. There are no restrictions at calls.
   Each mapping passes its immediate caller's flattened
   binding unchanged. Two names at equal coordinates
   still have separate routes. A name has only one
   definition in the table. Keep 3.25's TypeError for
   a malformed table, including duplicate column names.
5. Represent a union by a nonempty array of zero-based
   column positions or further unions. Use [i] for a
   singleton. Walk each root assignment left to right,
   depth first. Keep the first occurrence of each column
   **within that slot**. Still check every branch.
   A completed subtree can recur. An active array cycle,
   empty union at any depth or undefined column gives
   invalid-binding at the slot. A safe integer outside
   the table names an undefined column. A malformed
   host shape or leaf other than a safe integer throws
   TypeError. Treat negative zero as position 0 and
   report it as 0 on inspection.
6. Snapshot and shape-check every assignment before
   deciding any binding fault. Keep 09 §4 order.
   With well-shaped inputs an unknown
   assignment name, excess argument or invalid selection
   fails at root. Check parameters in declaration order,
   then root slots in declaration order, including unused
   slots. Missing, duplicate and invalid assignments fail
   at their slot. Resolve all of this before data access.
   A standalone plan with unresolved imports still fails
   before binding. A refusal gives only reason and site
   under the landed conventions.

## Carry each use through the run

1. Mark demand as in 3.41. Before the first callback
   reserve every demanded read's actual flattened width,
   even for empty keys or a repeated slot, and every
   known key count times its own width. Forwarded root
   arguments keep known size. Reserve computed uses at
   the read before its first callback, including keys
   passed on from a call port. A slot with no demanded
   read contributes no step or width.
2. Preflight every column once in table order as in 3.25.
   Check pins and lookup even on unused columns. Read
   and check answer exactly on columns used by at least
   one demanded read, including a read with no keys.
   Finish checking the table before callbacks. Snapshot
   clock, coordinates, routes, assignments and each reply
   as read. Preserve propagated host exceptions.
3. Run one sequence over the entire call tree. For each
   strict read visit keys in typed order and components
   in that slot's order. Use 3.25's passes and identity
   for reuse, the global column and complete question.
   Keep first-use entry numbers across different slots,
   positions, call sites and returns. Count each use.
   Preserve one identity and inventory comparison and
   check implied rows cumulatively whenever a step adds
   strict answers. Finish a failing step as before.
   Report the first failing instruction with its full
   call path. Never issue a later request.
4. On success navigate directly by position from every
   entered instance and local slot to its immediate
   mapping if any, root slot and ordered component
   positions and names. Include slots with no read and
   calls with no requests. A read links to its local
   slot and step. A step links back to its instance and
   instruction. Preserve key producers, local demands,
   misses, row contributors in both directions and all
   uses of each shared entry. Keep local positions
   distinct from global column and entry numbers.
   Keep inspection free of searches, re-evaluation and
   source access. Return fresh copies where needed.

## Work and ownership

- Allow 128 root assignments and 1,024 columns. Allow
  1,024 raw members over all union arrays in one run,
  before removing repeats. Each nested array counts as
  one member of its parent. Count its own members on
  each appearance. Allow 128 levels with a root array
  at level one. Detect an active cycle at the back edge
  without descending again. Bound lengths and totals
  before reading entries or allocating by them. Apply
  the same own-entry and single-read rules per appearance
  as for other host arrays. Holes and inherited entries
  throw TypeError.
- Keep 16 demanded steps, 1,024 summed widths, 1,024
  logical uses and 16,777,216 logical question octets.
  Keep all other 3.25 and 3.41 ceilings across instances,
  including prefix, cutoff, delivery, candidate, fraction,
  instance, operand row and expression allowances. Only
  lower limits in tests. Throw ExecutionLimit on excess.
- Share flattened bindings down the instance tree.
  Retain at most a link per mapped slot in each entered
  child, plus the root lists and the charged step data.
  Avoid copying the column table per slot or per instance.
  Count raw members, flattened members, mapping links
  and demanded widths alongside the existing work.
  State any uncounted work and temporary storage.
- Protect plans, graphs, runs and meters as before.
  No exported route can supply invented links, continue
  a stopped session or recover partial results. Preserve
  the private guards under every module import order.
  Symbolic comparisons return no handles. Keep the
  behavior of the old entry points within their scope.

## Evidence for merge

1. Independently derive the §10 bytes and counts before
   running the witness. Compare the slot section to both
   handoff files. Use the signed Withdraw answers. On one
   checked graph run all seven nonempty selections, also
   reversing requested label order. Check declaration
   order of results, every callback, site, local slot,
   entry, use, miss and contributor in both directions.
   Follow n from each result through both kinds of key
   producer. Arm the routes to throw during inspection.
   Run every variation, including the split holdings
   with and without A's answer at b and the two copies.
   Reverse changes independently of the column table.
2. Derive these totals for the original all-label run.
   Count both relation arguments and all six child
   operands. The six known uses are reserved first.
   The computed reads add four uses then two.

   | Work | Count |
   |---|---:|
   | Checked programs / declared instances / entered instances | 2 / 3 / 3 |
   | Checked / executed expression occurrences | 2 / 8 |
   | Executed instructions / operand rows | 8 / 16 |
   | Steps / summed widths / assemblies | 4 / 6 / 4 |
   | Uses / logical question octets | 12 / 1,068 |
   | Distinct entries / reuses | 4 / 8 |
   | Cumulative checks / entries across them | 2 / 6 |
   | Evidence lookups / verifications | 8 / 8 |
   | Candidates / delivered octets | 18 / 4,817 |

3. Run [Inspect with two slots](../../vectors/alg2/programs.md#6-a-shared-program-has-distinct-call-sites).
   For equal coordinates require both routes. Check
   isolation, the second call's contradiction at 1/0
   and the separate boundary control. Keep an empty
   pointers step with no questions on a completed miss.
   Share one caller slot across two child slots. Swap
   mappings through two levels with nonlexical names.
   Read in the middle program too, so the second swap
   cannot hide an error in the first.
   Include a no-read child and repeat a direct parent
   read in a child. Change qualification across slots.
   Exercise the [3.41 conflict](3-41-calls.md#evidence-for-merge)
   across slots with a failed answer, both column orders
   and real and symbolic addresses. Check no retry or
   later callback and no reuse across invocations.
4. Check a wrong second interface, later slot collision,
   malformed, missing, extra, repeated, reversed and
   out-of-scope mappings, an unknown read slot and all
   on an indexed slot. Try a case binder that repeats
   the second slot's name. Check the in-scope [binding faults](../../vectors/alg2/programs.md#4-authority-across-calls)
   and their precedence, including duplicate assignments,
   bad later branches, an unused slot, a shared subtree,
   a cycle and the zero-slot case. Check own entries,
   getters read once, changed earlier arrays and routes,
   forged handles and meters, bad positions, changed
   inspection copies, nested runs and rebinding on one
   meter. Include an unused column whose answer getter
   throws and a malformed last column. Check negative
   zero, a malformed later union with an earlier missing
   argument and the old shorthand on a multi-slot root
   with and without unresolved imports.
5. Check exact fits and the first excess for the new
   limits, including 64 slots in an interface and body.
   Use lowered limits for small probes. With empty keys
   and 16 reads of width 64 an unused 65th column costs
   no width. Widen only one read and stop before callbacks.
   In §10 fit every total and stop one short for widths,
   uses, logical octets, entries, candidates and delivered
   octets. Five uses stop before the first pin. Nine
   stop before any archive pin. Eleven stop at 1/2
   after all physical requests. Keep the mixed forwarded
   and computed reservations of 3.41 across unequal slots.
6. Give each fault a named small test. Run that test
   alone green then alone red on a disposable mutant.
   Restore from a saved copy and byte-compare each time.
   - Accept reordered mappings. Resolve by child ordinal.
     Refuse a repeated caller slot. Use the first call's
     mapping again. Ignore a second slot in an interface.
   - Skip an unused assignment. Prefer host order for
     binding faults. Sort a union by table position.
     Keep repeated components. Drop repeats across slots.
     Treat a completed subtree as a cycle. Ignore an
     undefined component in a later branch.
   - Use every column at each read. Read every answer
     getter. Skip the answer check on empty keys. Charge
     the global width. Skip a repeated step's width.
     Reserve a known use late. Reset uses at a call.
   - Reuse by question alone. Ask again on a slot change.
     Lose a repeated use. Substitute a global column
     position for a local demand. Restart comparison on
     entering a new slot. Take a withheld answer as a miss.

Replace only obsolete deferrals and retain batch controls.
Change only typescript/src and typescript/test. Keep the
provisional witness and 101 claims unchanged. Leave call
restrictions, permission decisions, denied flows, batch,
additional operations, invocation bytes, Basis and Replay
for later work. Run typecheck, the full private suite and
the claims on Node 24.0.0 and 24.14.0 under the branch
safeguards.
