# 3.41 · Can two calls share evidence and disagree?

**Landed in [PR #333](https://github.com/bombadil-labs/rhizomatic/pull/333) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5. Run the actual lab
policy call from the start of both handoff programs.
Which roster did each call use? Why can an output the
parent never returns still require a response? Which
declaration first exposes a bad import or missing answer?

Use [program bytes §9](../../vectors/alg2/program-bytes.md#9-the-same-policy-at-two-call-sites)
and [programs](../../vectors/alg2/programs.md).
Read [09](../../spec/alg2/09-programs.md),
[11](../../spec/alg2/11-program-bytes.md),
[02 §§1 and 4](../../spec/alg2/02-assertion-bytes.md),
[04](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md),
[07 §§1–3](../../spec/alg2/07-relations.md),
[10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Extend [3.39](3-39-policy.md) and
[3.40](3-40-computed-reads.md). Keep their behavior on
programs without imports or calls.

## Check one program and resolve a root

1. Extend the standalone checker to imports and call.
   Keep zero or one indexed slot per program, the landed
   operations and expressions, and their other local
   stops. Use 11 §§1–3 and 6 exactly. Check even unused
   expected interfaces, including parameter and slot
   namespace, kinds, modes, complete types, distinct ports
   and at least one port. Include imports in the local
   namespace and binder checks. Programs have separate
   namespaces. A standalone check uses the declared
   interfaces and never requires the child bytes.
2. At each call require a local import. Supply arguments
   and slot mappings exactly once in imported declaration
   order, with the required names, kinds and types.
   Map the child's slot, if any, to the caller's slot.
   Check each value expression in the caller with no
   current row, under the landed standalone expression
   limits per argument. Keep its span at [2,i,2] in
   the operation and its value parameter references.
   A relation argument can use any earlier result in
   scope or a relation parameter. Allow only a nonempty
   subsequence of the imported ports in declared order.
   Only those labels become results. Two labels on one
   call can supply different operands of the same later
   instruction, even with the same type. Check each link
   by producer and label.
3. Add a check taking a 32-octet root pin and a supplied
   table indexed by pin. A synchronous lookup on a fresh
   copy of the pin returns an array of candidate byte
   views, empty for missing. The caller supplies the
   table before evaluation. No discovery or source access.
   Snapshot the root pin and each answer as read. Look up
   each reached pin once, including missing ones. Compare
   the bytes of copies, collapse equals and recompute the
   pin. A single mismatched item or any unequal copies
   give no resolution. Never pick a winner. Leave unrelated
   holdings untouched. No lookup during binding or execution.
4. Follow 11 §6 and 09 §4 in order. Frame all uniquely
   matching reachable items before reporting a profile
   fault. An encoding refusal has no site. For supported
   prefixes find imports structurally at index 5, even
   in wrong-length programs, malformed entries or unused
   imports. Only the second item of an entry array can
   supply its 32-octet pin. Skip descent at unsupported,
   missing, mismatched and nonunique items. A matching
   unsupported item itself counts, even at a wrong
   interface. Preserve the first profile fault in depth
   first import order. Never let a structural fault or
   a locally deferred operation preempt these passes.
5. Now check structure in declaration order. Missing,
   mismatched and nonunique pins fail at the import
   or at root for the root pin. Check the expected
   interface and compare the child's actual interface
   before descending. Apply the 11 §6 distinction between
   a missing interface and a bad reference in a well-shaped
   output. Extract the interface once per body. Compare
   lengths before bytes. Test each import edge, even to
   a shared body. For a well-formed expected interface
   with batch or multiple slots, resolve the pin and
   compare interfaces before the local stop.
   Reject an active path cycle at its closing import.
   Check each body once at first visit. Prefix child
   failures with import ordinals. Keep the earlier
   declaration rule for local stops. Do not expand
   paths through an already checked subgraph.
6. Seal the resolved graph. Retain each checked program
   with its own exact bytes and pin, each ordered import
   with the expected interface and link to its target,
   and every call with its import, mappings, argument
   links, selections and result types. No exported helper
   can attach a different child. Running an unresolved
   standalone item with imports against no table must
   fail as with the child missing. Keep the standalone
   and resolved checks distinct.

## One authorized execution

1. Use the same root inputs as 3.40 on a resolved graph.
   The caller authorizes the whole closure, every site,
   argument flow, key flow, combination and reuse before
   execution. No restrictions in this slice. Pass the
   mapped slot unchanged with the same clock, routes,
   order, names and coordinates. Do all root binding
   checks, including unused arguments and slots.
2. Distinguish a checked program from its instances.
   Every call instruction gives a distinct child in its
   parent instance, even through a shared import. Bound
   expansion first. Mark backwards per instance from
   the root selection. A demanded call requires every
   argument producer, even for an unused child parameter,
   and **all** ports selected at that call. Other child
   outputs add no demand. A skipped call evaluates no
   arguments and issues no questions.
3. Preflight one sequence for all demanded reads.
   Reserve the slot width per read and all known uses
   before callbacks. A relation parameter forwarded
   through any number of calls from a root argument
   still has known size. A key set from an instruction
   counts as computed even when passed as a child
   parameter. Keys taken from a call's port are computed,
   even when the child exports a root argument directly,
   and stay computed when passed on. Reserve those uses
   at the read. Preserve empty steps and all 3.40
   budgets across instances.
4. Execute once per marked instruction in declaration
   order. At a call evaluate its value arguments once
   in order, bind all arguments and execute the child
   there before continuing. Keep the same comparison
   through parent, siblings and descendants, including
   identity, inventory, implied rows and question reuse.
   A refusal reports just the reason and full path
   with call instruction prefixes. No later request,
   partial run or child handle escapes. Keep symbolic
   comparisons internal and return no handles from them.
5. Retain a sealed run with one sequence. Navigate
   directly by position from an instance to its program,
   parent and call site, actual arguments, source mapping,
   requested and returned labels, local instructions,
   executed children and results. Distinguish each port,
   including a selected one unused by the caller.
   Reach each read's step and each step's instance and
   original instruction. Keep all landed inspection
   paths within each instance, including rejected rows,
   misses, shared entries and local contributors.
   Allow walking a path by its length. No search of
   the graph, callback or recomputation on inspection.

## Work and ownership

- Keep earlier local ceilings per body and per operation.
  Allow 64 imports per body and the same parameter, slot
  and port limits on an interface as on the corresponding
  declarations. Per resolution allow 256 distinct pin
  lookups including the root, 256 candidate views total,
  16,777,216 supplied octets counting every copy and
  65,536 framed program items summed over distinct
  matching bodies. Check counts before entries, extents
  before copying and framing counts before building
  trees. Bound traversal by pins and edges. Index by
  whole pin. Avoid repeated expansion of inferred types.
- Allow 256 declared call instances including the root
  per run, unused call sites included. Count by adding
  child sizes per call in the checked graph, saturating
  above the ceiling before allocating instances. Count
  only instances rooted at the requested program. An
  uncalled import alone contributes none. Keep 16
  demanded steps across the run, with all earlier
  sequence ceilings. Local excess throws ExecutionLimit,
  never a semantic refusal. Only lower limits in tests.
- Per run allow 67,108,864 executed expression occurrences
  and 8,388,608 operand rows, summed over marked instructions
  in every instance, value arguments included. Charge operand
  rows before each operation. Count each relation operand
  position, including read keys, each relation argument at
  a call and both sides of a self match. Value arguments
  spend expression occurrences. Excess throws ExecutionLimit.
  Keep these totals local to the run even on a shared meter.
- Count lookups, copies and bytes, framing, bodies checked,
  import edges, declared and executed instances, argument
  work, marked and executed instructions, steps, distinct
  requests, reuse and retained links. Keep the expression
  and acquisition counts. State any extra copies, type
  work, path storage and temporary allocations. No
  multiplication of retained plans by call count.
- Apply the 3.39 host rules throughout. Malformed host
  inputs throw TypeError, bad positions RangeError.
  Propagate exceptions. Read own entries once per
  appearance. Protect against later mutation, forged
  handles and nested runs on one meter. Keep the
  incremental comparison private under every import order.

## Evidence for merge

1. Independently derive [program bytes §§1–2, 5–7 and 9](../../vectors/alg2/program-bytes.md)
   before running the witness. Check both filter parents,
   the six §9 pins and the unchanged first two instructions
   from each handoff file. Use the signed Withdraw answers.
   Run Gate, Twice and Outer and their forks. For Twice
   check all seven selections at every pair of editions.
   Trace both w rows to their argument, membership test,
   match, strict reads and same entries. Check all steps
   in both directions. Repeat with requests armed to throw
   on inspection. Withhold each answer and check exact
   paths and callback prefixes, including the changed Outer.
2. For Twice at 01 and 02 with all labels, derive these
   totals. Count the root as an instance and the call
   itself as an instruction. Include the two value argument
   expressions. The two reads use 179 question octets
   per child, paid twice logically and delivered once.

   | Work | Count |
   |---|---:|
   | Distinct programs / declared instances / executed instances | 2 / 3 / 3 |
   | Checked / executed expression occurrences | 41 / 78 |
   | Executed instructions / reads / assemblies | 15 / 4 / 4 |
   | Logical question octets / distinct requests / reuse | 358 / 2 / 2 |
   | Cumulative checks / entries across them | 2 / 3 |
   | Lookups of evidence / verifications | 4 / 5 |
   | Candidates / delivered octets | 10 / 2,944 |

   With next at 03 execution takes 62 occurrences.
   Before alone takes 40 at 01. At 01 and 02 Outer
   checks three programs and runs four instances. Its
   three argument expressions bring the totals to 44
   checked and 81 executed.
3. Run [Inspect, Echo and shared calls](../../vectors/alg2/programs.md#2-evidence-for-an-additional-output)
   within scope, including the unused argument, a child
   with no slot and the missing marker. Check the four
   §9 contradictions and isolated controls. Change an
   inventory qualification across calls. Reuse the
   [3.40 conflict](3-40-computed-reads.md#evidence-for-merge)
   across a call with a failed answer, both column
   orders and real and symbolic addresses. Put a local
   stop before a later read, then skip that instruction.
   Check a call result as computed keys and two ports
   of one call as both operands of a match. Call Body
   twice in one parent with {O1} then a different
   singleton. Require two distinct questions, each
   instance's own argument and key, a hit then a
   completed miss. Use the [two calls to Body](../../vectors/alg2/program-bytes.md#two-calls-to-body).
4. Cover [static order](../../vectors/alg2/programs.md#5-static-checks-precede-binding-and-data)
   and 11 §6. Include an unrelated malformed holding,
   equal and unequal copies in both orders, wrong root,
   late truncation after an unsupported sibling, an
   unsupported descendant under a malformed import,
   no descent through an unsupported body, shared
   imports with a wrong second interface and a diamond
   with a faulty leaf. Test a cycle only with symbolic
   pins in a private check that cannot produce a plan.
   Exercise every argument, mapping and selection fault,
   including nonlexical declarations, a complex value
   expression with a literal and option binder, capture,
   shadowing and a caller name reused in a child.
5. Check hostile views, lengths and getters, altered
   pin arguments and earlier replies, one lookup per pin,
   fresh inspection copies, reused plans and meters,
   nested checks and runs. Check exact fits and one
   beyond for the new ceilings, using lowered bounds
   and small cases. For expansion use two calls per
   level sharing the next program. Test an unused call
   and an uncalled import separately. Check global
   read, use, question, delivery and candidate limits
   across instances. Mix computed keys first and root
   keys forwarded twice later. With one use for two
   one-key reads, stop before the first pin. Now take
   the second key set from Echo's kept port returning
   a root argument directly. The first read completes
   before the second stops. Repeat with that port passed
   to Body. Test both run-wide expression and operand
   row limits with lowered bounds across two calls.
6. Give each fault a named small test. Run that test
   alone green then alone red on a disposable mutant.
   Restore from a saved copy and byte-compare each time.
   - Pick the matching copy among unequal entries. Skip
     an unused import. Check profile before all framing.
     Ignore a pin in a malformed declaration. Check a
     child before its interface. Skip the second interface
     for a shared child. Count the same body twice.
   - Accept reordered arguments or reversed selected
     ports (test each). Allow an unselected port.
     Capture a caller name. Conflate two result labels.
   - Drop an unused argument producer. Demand only
     caller-used outputs. Run an unmarked call. Reuse
     a result at another call with different arguments.
     Reuse the first call's relation argument. Lose a
     call prefix. Prefix execution by the import.
   - Restart identity, inventory or implied checks at
     a call (test each). Forget a child's evidence on
     return. Ask twice for one question. Drop the second
     use. Reserve a forwarded root key too late. Reset
     the use allowance per child. Count one instance per
     pin. Expose a child run after a later refusal.

Replace only obsolete deferrals and retain deferred
controls. Change only typescript/src and typescript/test.
Leave publication, authority decisions, restrictions,
multiple slots, additional operations, Basis and Replay
for later work. Keep the provisional witness and 101
claims unchanged. Run typecheck, the full private suite
and the claims on Node 24.0.0 and 24.14.0 under the
branch safeguards.
