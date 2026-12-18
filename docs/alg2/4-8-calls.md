# 4.8 · What did the child actually receive?

**Landed in [PR #347](https://github.com/bombadil-labs/rhizomatic/pull/347) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

How can Echo return the same answer after receiving different
rows? Which refusal happened before entry and which inside
the child? What distinguishes two grandchildren at instruction
2 with identical arguments?

Implement [13 §§3–4](../../spec/alg2/13-invocations.md) on the
authorized root of §§1–2. Read [09 §§3–6](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[02](../../spec/alg2/02-assertion-bytes.md), [05](../../spec/alg2/05-typed-bytes.md),
[11](../../spec/alg2/11-program-bytes.md), [12 §§1–2](../../spec/alg2/12-result-bytes.md),
[14 §1](../../spec/alg2/14-basis.md), [15 §1](../../spec/alg2/15-replay.md)
and [16 §4](../../spec/alg2/16-files.md).
Use [invocations §§1–4, 6–8 and 14–18](../../vectors/alg2/invocations.md),
[programs §§2–3 and 6](../../vectors/alg2/programs.md),
[program bytes §§9, 11 and 13](../../vectors/alg2/program-bytes.md),
[observations §10](../../vectors/alg2/observations.md)
and [result bytes §2](../../vectors/alg2/result-bytes.md).

## One authorized execution

1. Add one local entry for a trusted caller permitted to
   inspect the arguments of every entered call, including
   on failure. Take [4.7's inputs](4-7-root.md) with
   [4.1's context columns](4-1-observed-outputs.md) for
   execution. Require the caller's own sealed [selection](4-6-publications.md).
   No bare graph, previous binding, supplied identity or
   lookup of programs here. Keep all earlier entries intact.
2. Follow 4.7 through preflight and binding once. The one
   frozen execution decision carries `recordCalls: true`
   for this entry only. A strict `true` reply grants the
   request, including retention of the diagnostic on refusal.
   Ask no extra decision. On inspection of a successful run
   preserve recordCalls, batch, publications, requested level
   and both label lists. Keep other decisions unchanged,
   including permissions at skipped sites. A denial of the
   execution request gives invalid-binding at the root.
3. After the last permission, reconstruct the genuine 4.7
   root from that snapshot, with all its checks. Continue
   in the same invocation. No second walk of the inputs,
   binding, root marks or permissions. Never read a route
   getter before the root is complete. Keep execution's
   existing reservations and route preflight, argument
   costs, in-place call order, correction checks and shared
   evidence. Do not change which routes are required or
   the order of requests.
4. Return the [4.1 outcome](4-1-observed-outputs.md) and a
   **separate local diagnostic**. On success give the
   usual run and observation. For Answer expose Answer.
   For Candidates, Basis and Replay expose Candidates here.
   For the last two this is only the lower projection. Use
   the actual request in the decision and root. No claim
   of having produced Basis or Replay. The old observed
   entry still stops locally on those two levels.
5. On a semantic refusal keep only the reason and full site
   in the outcome and its sealed refusal observation. No
   partial answer, candidate, run handle, decision log or
   other results. A binding refusal gives no diagnostic.
   After binding, even a refusal before the first call
   gives the authorized root in the diagnostic. Never put
   the diagnostic in an observation or portable result.
   Grant no permission to disclose it. A host exception
   or local stop propagates unchanged and returns nothing.

## At each entry

- Record each demanded call when all arguments have been
  produced and charged, before the first instruction in
  the child. Include a child with no instructions. Record
  nothing for an idle site or a child whose argument
  producer refused. On execution refusal keep exactly the
  entries reached, in order, including completed siblings,
  ancestors and the refusing instance if already entered.
  No speculative entry at binding, marking or reservation.
- Emit the entire 13 §3 item once. Use the immediate
  caller's invocation digest and the call instruction's
  ordinal in that caller. Give every actual argument in
  child parameter order, full embedded type and payload,
  including ignored arguments, empty relations, computed
  values and relations forwarded across several calls.
  No reevaluation or reconstruction from the final answer.
  No merging by body, import, argument, evidence or digest.
- Seal the diagnostic. Expose the genuine root binding,
  number of entered children and the following by entry
  position, counting from zero in entry order. Give the
  parent position or root, local instruction, full call
  path, bytes, length and SHA-256. On success link in both
  directions with the run's entered instances. Follow the
  existing argument and operand links back to the caller.
  A skipped declaration has no entered instance.
- Check a received [4.5 call](4-5-invocation-items.md)
  against the caller's chosen position by **byte equality**.
  Compare lengths first, then octets through the first
  difference. No search, hash shortcut or new evaluation.
  Use 4.7 for a root claim. A mismatch returns false and
  leaves the run intact. A bad position throws RangeError,
  including every position when no child was entered. Wrong domains,
  forged or proxied handles and bad meters throw TypeError.
- No public constructor from bytes, fields, a callback or
  an earlier trace. Keep owned views private through direct
  helper imports too. Inspection gives independent copies
  of mutable data. No route, decision, hash, execution or
  re-encoding on inspection or comparison.

## Work and local stops

- Keep all program limits and 4.7's separate root limits.
  Use the invocation reader's defaults for each call,
  including 16,777,216 octets with envelope, 64 arguments,
  128 type levels, 65,536 expanded nodes per pair and
  262,144 across its pairs. Use one fresh allowance of
  1,048,576 fraction units per item, shared by its arguments.
  Charge each appearance even for the same Value. Check
  actual Set neighbours under the portable Number guard.
  Every emitted item must pass the default 4.5 reader.
- Also cap the **sum of call item octets** at 16,777,216
  per execution, excluding the root. The declared instance
  limit of 256 already includes the root. These are private
  witness limits. Lower them privately for tests. Check at
  entry, in order of execution. No reservation for future
  call bytes. An earlier semantic refusal still decides.
- Include the remaining aggregate allowance when sizing
  each complete item. Follow 4.7's bounded sizing and
  repeated-value checks. Stop with ExecutionLimit before
  allocating the crossing output buffer, writing or hashing
  it or running that child. No later instruction or source
  callback. Keep already incurred work in the meter.
- Reuse the program and root counts. Separately show entry
  attempts, completed items, path work, argument pairs,
  expanded nodes, fraction work, measured, written, hashed
  and compared octets. Count a sizing stop as an attempt.
  Private updates, independent snapshots, fresh allowances
  on successive and nested invocations sharing a meter.
  Document storage, inspection copies and uncounted work.
  Beyond the existing run, bound work by actual paths,
  expanded arguments and item sizes subject to typed
  comparison costs. No repeated scan of earlier entries.

## Evidence for merge

Derive expectations independently before using the witness.
Read each emitted item back with its digest. Rebuild from
inspected fields. Check the three opening questions.

1. Reproduce §§16–18 from signed deliveries. Give every
   byte count and digest including both concatenations.
   Check each of the 216 cases on decisions, logical uses,
   physical requests, entry prefix, full paths, arguments,
   outcome and projected observation. Try reversed answer
   order. Run Queue with and without pointers and deny its
   key flow. Check the exact 80-octet refusal. Deny the
   last flow in Pair under left alone. Deny execution on
   recordCalls alone. Check all nine result items at the
   end of §18, including the Scan variation requesting
   Candidates. Check every entry link both ways on success.
   Arm every route and decision after the run, including
   after a refusal.
2. Reproduce D, E's child and all child rows of §§6 and 8.
   Run One and Two at Start, Withdraw and Restore. Change
   just publication, then edition. Withhold 17 at Withdraw.
   Check the child survives the later refusal at 24.
   Run Window with the restrictions supplied in reverse
   order as well as given, under both selections. Require
   identical decisions and bytes for each permutation,
   including at the older 4.7 entry. Test the impossible
   grandchild position. Compare the two Compare items
   against each other and a claim naming Window as parent.
3. Use §§4, 7 and 14 as controls. Include no calls, a
   skipped call, a published import, two sites at 2 and 7,
   zero arguments, a computed value and an unused typed
   empty relation. Pass a previous call's port as an
   argument. Include the cross-call contradiction and a
   correction inside a child. Compare successful outputs,
   local links, earlier work and request order against the
   existing runner at the available levels. Check mixed
   designations at every level. A projection changes no
   identity. Vary only batch, a publication and a candidate
   in turn and deny each in the execution decision.
4. Cross faults in binding, sizing, execution and route
   access. Include changing getters, mutation during
   decisions, deep freezing, holes, host throws, nested
   calls on one meter and all inspection boundaries.
   Check lengths, first and last octet differences where
   possible, a wrong parent, site, type and argument, and
   selection of a different entry carrying the same values.
5. Fit and cross the per-item and aggregate allowances.
   Pair at (2,1) takes 509 call octets and at (2,2) takes
   544. Stop in a first child, a grandchild and a later
   sibling. Check the exact prefix of work and callbacks.
   Use repeated Values, shared types, fraction work across
   two arguments then across siblings and a filtered Set
   with newly adjacent Numbers. Use small lowered limits
   for unreachable or wasteful cases. Show growth with
   repetitions.
6. For each fault below run a named test green alone then
   red alone for the intended reason in a disposable copy.
   Restore from saved bytes and compare after each fault.
   - Bind twice. Omit recordCalls. Drop publications, batch
     or recordCalls on inspection, separately. Read a route
     before binding ends. Skip a denial in an idle call.
     Emit restrictions in host order.
   - Record at marking. Record only on success. Drop an
     earlier sibling on refusal. Continue after a refusal.
     Merge sites by import. Merge entries on an answer hit.
   - Use the root digest at depth two. Use the program pin
     as parent. Use import ordinal or entered position as
     instruction, separately. Drop an ignored argument.
     Replace a computed relation by its input. Swap two
     arguments. Supply the first site's value at the second.
   - Compare by digest only. Skip the last octet. Search
     every position for a match. Expose an owned view.
     Lose a call prefix in a refusal. Expose designated
     rows at Answer. Seal a Basis request at Basis. Return
     a run after refusal. Give a diagnostic on a binding
     refusal. Attach the diagnostic to the observation.
   - Reset the aggregate at a child. Count a shared argument
     once. Reset fraction work per argument. Share it across
     siblings. Skip the neighbour check. Charge after the
     child's first read.

Only private TypeScript source and tests. Typecheck, full
suite with four workers and the unchanged 101 claims on
Node 24.0.0 and 24.14.0. No new program forms, portable
diagnostic format, Basis or Replay production, export,
file or AT work, dependency or public package changes.
