# 3.46 · Run One and Two through the withdrawal

**Landed in [PR #338](https://github.com/bombadil-labs/rhizomatic/pull/338) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5. Run the original
4,311-octet programs with their pinned policy. Why does
One keep its verdict while Two loses it? Why do the same
outputs at Start and Restore have different causes?
Which missing archive answer prevents either conclusion,
and where does the reader find out?

Start with [program bytes §13](../../vectors/alg2/program-bytes.md#13-which-withdrawal-changed-the-alert)
and §§7–12 there. Use the [handoff](../../vectors/alg2/handoff.md),
[discovery §§10, 16–18 and 21](../../vectors/alg2/discovery.md),
[coverage §§6–8 and 12](../../vectors/alg2/coverage.md) and
[programs §§2–6](../../vectors/alg2/programs.md).
Read [04 §§1–5](../../spec/alg2/04-coverage.md),
[05 §§1–3](../../spec/alg2/05-typed-bytes.md),
[06 §§1–4](../../spec/alg2/06-receipts.md),
[07 §1](../../spec/alg2/07-relations.md),
[08 §§1 and 3–7](../../spec/alg2/08-discovery.md),
[09 §§1–5](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md),
[11 §§1–4 and 6](../../spec/alg2/11-program-bytes.md),
[13 §§1–2](../../spec/alg2/13-invocations.md) and
[14 §2](../../spec/alg2/14-basis.md).

## Check the instruction from bytes

1. Extend the [pinned runner](3-44-threshold.md), including
   standalone checks and resolution. Accept exactly
   `["correct", D, S, roles, H, P, rule]`. D and roles
   each name a relation parameter or a port of an earlier
   instruction, including a selected call port. Require
   Set({ref Ref}) and Set({role Text}) respectively.
   Resolve S, H and P individually to declared indexed
   slots, even on a constant rule. Any may coincide.
2. Use the existing two passes for the rule. Resolve the
   exact pair fields across all tests and arms before typing.
   Support constant rules, the landed ordinary expressions,
   value parameters, matching and pointer, with the
   [3.36](3-36-acquire-pointers.md) distinction between
   incoming occurrences and source rows. Decode literal
   pairs and type items as elsewhere in the runner. Preserve
   binder scope and the complete program namespace including
   later declarations. No shadowing, nested correction forms
   or capture from outside a predicate. Keep the exact test
   order, fallback, site kinds and requirements.
3. During the first pass, reject a nested correction
   form. On reaching exists or correlate in a test,
   stop locally with Unimplemented before resolving
   its relation operand. A fault already found still
   wins. A type error in an earlier test that only the
   second pass can detect has yet to be checked.
   Connecting those sites to earlier producers, including
   several ports of one call, is a separate step.
   Preserve all four forms on supplied rules. Keep
   other existing local stops. Never convert
   a local stop into a semantic refusal. Reject unknown
   forms and malformed supported declarations, including
   unused ones, as invalid-program at their declaration
   with import prefixes. Keep framing and profile priority.
4. Declare exactly survivors, causes and decisions with
   the types in 08 §6. Each is a relation operand wherever
   its type fits, independently of the other two. No rows
   port. Check references and output types at the consumer.
   Expose the checked rule, value parameter references,
   both input links, three local slot ordinals and all
   port types by instruction. Preserve type sharing and
   expanded charges. Do not manufacture source-level names
   that can collide with a program declaration.

## Authorize, mark and run

1. Apply [3.43](3-43-restrictions.md) before execution.
   At each declared correct ask for one additional decision
   covering the entire recursive key flow, combinations
   and reuse. Give it a distinct kind, the call path,
   instruction ordinal and the three bindings in S,H,P
   order. For each include the local slot ordinal and its
   effective ordered table columns after restriction. Keep
   all three roles even when they coincide. The authority
   has the exact pinned rule and context. Send no rows,
   mutable state or callbacks. Share frozen lists, with
   constant space per binding reference.
2. Ask in the instruction walk even in a skipped call,
   with empty inputs or on a rule needing no endpoints.
   A missing or negative decision gives invalid-binding
   at that instruction, with call prefixes, before any
   data route. Apply the same host checks as to other
   decisions. Keep ordinary read decisions unchanged.
   Earlier entries without a decision lookup retain
   their explicit caller authorization premise.
3. Mark a correct once if any port is needed. Demand
   both producers, even if one result will be empty.
   A demanded call still demands all selected child
   outputs and all arguments. Run in declaration order
   through calls and returns. Bind the rule with the
   values of this instance. Use the actual D and roles.
   Compute all three results once, even for a single
   selected port. Preserve empty D and zero roles,
   including causes for standing seeds with no edges.
4. Carry the [3.45 shared comparison](3-45-shared-evidence.md)
   through the entire run. One step per demanded read or
   correction in execution order. Use one question index
   by global column and complete q across instances.
   Reuse checked entries, never the previous judgment.
   Keep traversal, failed-input closure, per-batch conflict
   priority, cumulative row checks and standing as in
   3.45. Do not reissue, copy through a simulated store,
   or validate the same delivery a second time.
5. On failure return only the reason and the original
   instruction site prefixed by every enclosing call.
   Stop before the next instruction. Keep cycle after
   identity-conflict and incomplete. Preserve the private
   symbolic comparison for collisions. It may use real
   rows to drive later steps, never return a run or
   expose a partial result. No new cycle construction
   with real hashes is required.

## Follow one result back to the stores

Keep the established check, run and inspection paths on
programs without corrections. Add inspection for mixed
runs. Document how to request it. Each step identifies
its entered instance and declaration. Each instruction
identifies its step, operands, results by port, and its
strict read or genuine Correction when applicable.
Keep the declared binding path distinct from execution.

Use the 3.45 entry and use links in both directions.
Identify the kind before interpreting a demand position.
Show each demand's local slot position, global column,
name, question, checked answer and evidence. Keep the
links from a pair to matching rows, field projections
and source witnesses through contributors and misses.
A reused local field read keeps every field use. A hit
in the global index keeps every local demand.

Prefer one sealed shared run for mixed inspection.
The old Sequence and the older accessors that require
a single slot or unqualified demand cannot describe
a correction. Explicitly reject incompatible queries
and document them. Never silently return a read-only
subset with different step or entry numbers. Use direct
indices, fresh inspection copies, TypeError for misuse
and RangeError for bad positions. No callback, search
over previous steps, recomputation, public construction
of links or way to resume an unfinished run.

## Work

- Keep the 3.39–3.44 limits on framing, graph, instances,
  binding, types, operations and accumulated work.
  Count reads and corrections together against 16
  declarations per body and 16 demanded steps per run.
  Reserve all widths before data routes, including all
  three slots per correction, even with no demands.
  Snapshot answer functions for every component of
  every demanded slot, including proof-only columns.
- Keep the 1,024 summed positions and 1,024 logical
  uses of 3.45. Reserve ordinary known uses as before.
  When D and roles both come unchanged from root
  arguments, reserve |D| × |roles| × |S| in preflight.
  Forwarding an argument preserves that fact. Any
  instruction result, including an echo through a call
  port, counts as computed. In that case reserve the
  product at the correction before its first pin.
  Check products before allocation. Charge later targets
  and additional reads exactly as in 3.45. Preserve the
  logical byte limit and all joint physical limits.
- Charge both operand sizes before the correction.
  Preserve rule checks and one private 3.45 rule
  allowance for the whole program across calls and
  corrections. Include rule steps once in the run's
  overall executed expression allowance too. Apply
  the remaining ceiling when entering a rule. Check
  before any later batch or instruction can call out. Report
  ordinary and rule counts separately or show the
  split. A host limit throws ExecutionLimit. Never use
  an accumulating meter as the remaining allowance.
  Keep the existing result-node charge on expand,
  join and summarize. Standing keeps its own bounds.
- Keep declarations, entered instances, steps, visits,
  requests, uses and output links proportional to the
  work they describe. No path expansion, scan of
  unrelated holdings or per-pair copy of a slot or
  checked response. List work and storage omitted
  from the counters. Preserve the shared fraction
  accounting and fresh run allowances on one meter.

## Evidence for merge

1. Derive the §13 pins, concatenations, batches, links
   and work table before using the witness. Match all
   nine discovery §10 results, the relevant §12 rows
   and the published program bytes. Count only the
   necessary assertion candidates once per answer.
   Use the signed Withdraw evidence. Sign fresh coverage
   for the changed snapshots as in handoff §4.

   | Both outputs, edition 01 | Start | Withdraw | Restore |
   |---|---:|---:|---:|
   | Ordinary expression steps, One / Two | 312 / 312 | 284 / 267 | 312 / 312 |
   | Rule steps, either | 0 | 25 | 50 |
   | Operand rows, One / Two | 65 / 65 | 60 / 57 | 65 / 65 |
   | Visits / judgments | 2 / 0 | 3 / 1 | 4 / 2 |
   | Uses / entries | 14 / 14 | 22 / 21 | 28 / 27 |
   | Cumulative checks / entries across them | 8 / 48 | 8 / 55 | 8 / 61 |
   | Lookups / verifications | 28 / 31 | 42 / 46 | 54 / 59 |
   | Candidates / delivered octets | 68 / 19,588 | 99 / 27,993 | 126 / 35,328 |

   Each graph checks 199 ordinary occurrences and 29 in
   the rule. Each full run enters two instances, executes
   38 instructions, takes eight steps with summed width 13,
   and charges 122 result nodes under 3.44. Check the full
   decision inputs and order, including one execution,
   five slot, one argument, seven read and one correction
   decision through the context entry.
2. Run both pins at all three snapshots, each label
   alone and both input orders, with permuted table
   positions. Repeat with changes reversed, deriving new
   local positions. Use the context and fixed-slot paths.
   Trace §13 from verdict to witnesses and both correction
   decisions with every route and decision armed after
   success. Assert the actual incoming occurrence rows,
   proof contributor rows, misses and inverse links for
   both orders, including the ineffective pair. Trace
   the measurement through the call to the roster and
   proof. Run Trace and every §13 variation. Withhold
   each of 21 responses singly. Require the exact first
   site, callback prefix, no retry and no partial output.
3. Put a correction inside a child called twice. Exercise
   different input relations and value arguments, multiple
   selected ports, a read before and after a call, a
   restriction changing the proof slot, and reuse between
   parent and child in both directions. Check a skipped
   child's denial and an executed child's withheld answer
   at their full paths. Include a collision across a read
   and correction and an omission exposed by the later
   step. Check a second rule over the same evidence.
4. Use small programs for empty inputs, a constant rule,
   hidden matching and pointer sites together, later
   field selection fixing an earlier whole-pair type,
   slots of unequal widths and a proof-only component.
   Follow source and matching witnesses to different
   positions. Include a single-slot root, a validity time
   and cutoff, and a repeated run with unreachable extra
   holdings. Test static faults even when skipped, binder
   collisions, deferred controls, binding order, hostile
   host inputs, fresh copies, throws, forged handles and
   bad indices. Keep earlier tests except obsolete stops
   and necessary inspection shape updates.
5. Fit and stop one short on Restore for steps, widths,
   uses, logical bytes, entries, deliveries, candidates,
   operand rows, rule and combined expression steps.
   Test the known and computed reservations against a
   later fixed read. Split rule allowances across calls.
   Nest a run from a correction callback on the same
   meter. Exercise stops before later independent reads.
   Use lowered ceilings and small inputs.
6. For each fault below run a small named test alone
   green then red. Restore saved copies and byte-compare.
   - Skip a role producer. Accept a wrong D type. Lose a
     selected correction port. Accept rows. Skip a hidden
     signer selection. Allow a binder to shadow a later name.
   - Omit the skipped correction decision. Send parent
     columns after narrowing. Confuse H and P. Skip the
     proof-only column. Reuse a child's first argument.
   - Restart comparison at a call. Retry entry 6. Lose
     a reused demand. Ask twice for n's header inside
     the correction. Swap incoming contributor demands
     only on the shared path. Do the same for proof rows.
     Lose an ineffective decision. Count d in place of
     survivors. Apply only the first withdrawal.
   - Block on failed 16. Use a missing proof as an empty
     answer. Compress a failure site. Continue after refusal.
     Reserve computed seeds early. Reserve known seeds late.
     Reset rule steps at a call. Omit rule work from the
     overall allowance. Reset delivered bytes at correction.

Change only typescript/src and typescript/test. No new
dependencies, provisional changes, claim changes, batch
access, discover, publication or roster verification,
Basis, comparison reports or Replay. Keep authority
premises explicit. Run typecheck, the full private suite
and 101 claims on Node 24.0.0 and 24.14.0 under the
branch safeguards.
