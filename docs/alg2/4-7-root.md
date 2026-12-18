# 4.7 · Did we authorize the same question?

**Landed in [PR #346](https://github.com/bombadil-labs/rhizomatic/pull/346) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

How can One ask the same question after a withdrawal?
Which parent authorized C if either could pass on exactly
that scope? Why does a restriction on a call that never
runs still change the question?

Use [invocations §§1–2, 4–8, 12 and 14–15](../../vectors/alg2/invocations.md),
[the handoff](../../vectors/alg2/handoff.md),
[Window and the original roots](../../vectors/alg2/program-bytes.md)
and [observation cases §§8–10](../../vectors/alg2/observations.md).
Implement the root part of [13 §§1–2 and 4](../../spec/alg2/13-invocations.md).
Read [09 §§1 and 3–6](../../spec/alg2/09-programs.md),
[10 §1](../../spec/alg2/10-observations.md),
[11 §§5–6](../../spec/alg2/11-program-bytes.md),
[01](../../spec/alg2/01-values.md), [02](../../spec/alg2/02-assertion-bytes.md),
[04 §1](../../spec/alg2/04-coverage.md), [05](../../spec/alg2/05-typed-bytes.md),
[06 §1](../../spec/alg2/06-receipts.md),
[14 §1](../../spec/alg2/14-basis.md) and [15 §1](../../spec/alg2/15-replay.md).

## Bind once, stop before execution

1. Take the caller's own sealed [4.6 selection](4-6-publications.md),
   including for direct supply with no publications. This fixes
   the checked graph and every publication choice. No bare plan
   or graph, received identity, second program table or search
   for publications. Keep the earlier admission, resolution and
   path failures at that entry. None gives a selection.
2. Take [4.1's](4-1-observed-outputs.md) other inputs and an
   explicit Boolean batch permission. Allow the four requested
   levels `answer`, `candidates`, `basis`, `replay`. This records
   a request only. Keep the indexed program subset and all
   existing stops on the older entries. Check the meter,
   selection handle and batch flag first. Then use the existing
   context preflight in order, including the clock, arguments,
   answer labels, candidate labels, level, table length,
   assignments, restrictions, decision function and column
   metadata. Other levels and malformed host inputs throw
   TypeError. Propagate host exceptions unchanged.
3. Reuse the [3.43 binding walk](3-43-restrictions.md) with
   [correction permissions](3-46-handoff.md) and 4.1's one
   root demand walk. Share the implementation with execution.
   Read the supplied entries and fields once as there, owning
   inputs before the decisions. Do not read even a getter for
   pins, lookup or answer. Require only the metadata of a
   context column. A caller can omit all routes.
4. As in 3.43 the trusted caller supplies decisions established
   for these exact inputs, including the clock, arguments,
   components, revisions and trust choices. The execution
   decision covers the full choice. Give it 4.1's fields,
   with both label lists in caller order, the requested level,
   and additionally the batch flag and every selected
   publication in path order. Give each import path as bigint
   ordinals and the Ref as lowercase hex. Deeply freeze the
   decision. Give no assertion contents. Keep all other sites
   and replies as before. Never infer a grant from a pin,
   proof, component, digest or earlier decision.
5. Execution permission first. A missing clock, unknown
   restriction path or other root fault, including a bad
   designation even at Answer, precedes parameter faults.
   Derive demand from answers alone. Check parameters and
   slots in declaration order and visit every declared site
   in 3.43 order, descending at each call. An unused import
   has no instance. Require permission even for skipped
   instructions. A false or absent permission denies. On the
   first binding failure return only `invalid-binding` with
   its full site, including the empty path for the root.
   No identity, observation or decision prefix escapes.
6. The authorized binding is phase 3 of the run in 09 §4.
   Stop at successful binding, before execution reservations,
   route checks, operation evaluation or call entry. No dry
   run and no second binding. Build from that very snapshot.
   Keep the point of separation usable for later execution
   within a single invocation. A binding grants no reusable
   right to run, disclose or publish.

## Reconstruct and compare

- Write the complete canonical 13 §1 item. Use the resolved
  root pin and every selected [import path, Ref], including
  unused paths and separate paths to the same program.
  Include all argument pairs in parameter order with full
  types, including empty relations and ignored values.
  Emit the two selections separately in increasing output
  ordinal order. Keep designations even at Answer. Include
  the requested level, exact signed time or null and batch
  flag even without a batch slot.
- Visit root slots in declaration order. Use the checked
  [flattened order](3-42-slots.md), keeping each name's
  first occurrence within a slot. Include each component's
  exact name, source, boundary, complete ordered cutoffs
  and both trust fields. Revisions constrain binding but
  stay out of the item. Leave out unbound table entries,
  route data, keys accepted for a request and evidence.
- Emit changed bindings in lexicographic call instruction
  path order, proper prefix first, then child slot order.
  A declaration walk already visits them in this order.
  Include unused calls. Resolve positions against the
  immediate mapped parent after ancestor restrictions.
  Keep [i] for an unchanged member of a reduced list.
  For a narrowing keep [i, name, boundary, cutoffs] with
  the entire resulting scope. Preserve i even when two
  parents permit the same result. Check all inheritance
  and permission rules before omitting inherited fields.
  Reject an explicit unchanged full list at its child slot.
- Return an opaque local binding with access to the original
  selection, root bytes and SHA-256 digest. Give fresh copies
  of bytes. Only successful binding can issue this handle.
  No constructor from host data or from a parsed claim.
  Local callers can inspect the item via [4.5](4-5-invocation-items.md).
- Separately compare the binding against a sealed 4.5 root
  identity. Give a Boolean for exact byte equality. Check
  length first, then compare up to and including the first
  difference, or to the end. No digest shortcut. No lookup,
  new decision, re-encoding or run. Reject forged handles,
  reversed kinds and call items with TypeError. A mismatch
  leaves the claim unverified and the binding intact.
  Equality establishes the same bound question under the
  supplied decisions. It proves no execution, revision,
  evaluation, result or right of access.

## Work and limits

- Keep the existing per-entry program and binding ceilings.
  After binding apply the [4.5 item ceilings](4-5-invocation-items.md#work-and-limits)
  to the emitted form. Count each appearance, including
  arguments sharing one Value, components shared across slots
  and cutoffs repeated in narrowings. Combine both kinds of
  path for the ordinal total. Combine both selections for
  the output total. The 256-bit limit on supplied import
  ordinals at 4.6 remains local to selection.
- Measure before allocating the final buffer, writing it
  or hashing. Stop with ExecutionLimit and no item when a
  limit would be exceeded. Bound intermediate work too.
  Check expanded node counts before expanding shared types.
  Bound Text before allocating encoded copies and use exact
  UTF-8. Avoid repeated materialization of large components
  or values to discover their cost. Stop at the crossing
  prefix. Check the complete envelope. Hash the item once.
  Every emitted item must pass the default 4.5 reader.
- Use the [portable sizing checks](4-3-support.md) for
  argument pairs, including the Number comparison guard
  for actual neighbours within Sets. Allow 1,048,576
  fraction units shared across the item. Charge a shared
  value at every use. Start fresh per binding, including
  nested bindings on one meter. No global cache.
- Reuse the program work counts. Show binding visits,
  decisions, marks, edges and zero execution work. Also
  show selected paths and ordinals of each kind, argument
  pairs and expanded nodes, fraction work, selections,
  slots, components, restrictions, retained entries,
  cutoffs, sizing, written and hashed octets and the exact
  number of octets compared. Count work on stops. Keep
  new meter updates private. Document storage and costs
  outside the counts. Beyond preflight and binding, keep
  work linear in the selected paths, checked data and
  output, subject to the existing typed comparison costs.
  No enumeration of import paths, all-pairs name search
  or scan of a store.

## Evidence for merge

Derive expected bytes, digests, decisions, sites and work
independently before using the witness. Read every emitted
item back with its digest. Check the inspected fields
against those derivations. Keep the three opening answers
in the evidence.

1. Reconstruct every root of §§1–2 and 6–8 that can bind.
   Include §2's variations, both tool orders, all three
   lab snapshots, One's exact member 53 and all four §12
   roots. Compare against separately built claims, including
   every pair within each table. Show which equal answers
   hide different questions. Use the existing signed fixtures
   for the choices. Arm all routes and program lookups after
   selection. Check each decision, including the original
   fifteen for One and all the skipped sites of Window.
2. Run every §14 case and the full §15 grid. Require the
   exact bytes and concatenation. On success the decisions
   are execution, root slot, argument at 1 and child slot
   at [1]. On a grid refusal only execution is asked.
   Require 6,880 decisions. Repeat with reversed supply of
   arguments and both label lists, a permuted column table
   with positions adjusted and a different union spelling.
   Check both parents and a denial through only one. Make
   execution permission depend on the chosen publication,
   batch flag and requested level separately.
3. Cross decoded claims with independently chosen bindings.
   Use §4's decodable wrong roots, §5's earlier failures,
   Window's impossible position under both selections and
   Relay's wrong path. Exercise [Twin and the call parents](../../vectors/alg2/observations.md)
   for a direct parameter, an unused argument producer,
   a selected child port and an idle call of the same pin.
   Include duplicate or overlapping labels, unknown slots,
   a bad parameter, an invalid restriction, a denied
   correction and competing faults. Check first site,
   decision prefix and absence of any success handle.
4. Vary fields independently, including exact Unicode names
   with a leading U+FEFF and both spellings of é, equal
   coordinates under distinct names, both trust fields,
   signed times beyond 64 bits, cutoff flags, narrowing
   that replaces a parent's cutoffs, an unrelated column
   and a revision change with and without inheritance.
   Compare equal length through a last-octet difference,
   a first differing pin octet and different lengths.
   Test inspection copies, caller mutation during decisions,
   omissions, holes, malformed replies, nested and successive
   use on one meter, forged and proxied handles and meters.
5. Fit and cross the new aggregate limits. Lower private
   ceilings where earlier checks prevent crossing or large
   inputs would be wasteful. Show a combined path crossing,
   repeated cutoffs, repeated full pairs, a large shared
   type and a repeated long component. Use a full fraction
   budget once and then twice. Exercise the Set neighbour
   guard on a filtered argument and a near case that fits.
   Give an oversized root and deny the final binding
   decision. Require `invalid-binding` there. Allow that
   decision and require ExecutionLimit. Neither case emits
   or hashes a root. Check linear work as repetitions grow.
   Keep probes within the machine rules.
6. For each disposable fault run a named test alone green,
   then red for the intended reason. Restore from saved
   bytes and compare after each mutation.
   - Use a publication pin for its Ref. Drop an unused
     selection. Merge selections by destination. Use the
     call ordinal in the import path. Drop an unused argument.
     Use host argument order. Sort answers by label. Give
     candidates in host order. Drop candidates at Answer.
     Demand a candidate. Omit batch or force it false.
     Encode history as time zero.
   - Keep a duplicate union member. Sort by table position.
     Include the revision. Omit the trust choice. Normalize
     a name. Drop a skipped restriction. Use root positions
     at the grandchild. Replace the parent with the first
     possible derivation. Append inherited cutoffs.
   - Omit publications from the execution decision. Separately
     omit batch from that decision. Skip the idle child's
     permission. Ask twice. Read a route
     getter. Size before the last decision. Let a parsed
     root serve as a local binding. Compare only digests.
     Ignore the last octet.
   - Reset the path allowance at restrictions. Count a
     repeated argument once. Reset fraction work per
     argument. Skip the neighbour check.

Only private TypeScript source and tests. Keep the 101
claims unchanged. Run typecheck, full suite at four workers
and claims on Node 24.0.0 and 24.14.0. No program execution
in the new entry, child identity construction, new program
forms, Basis or Replay production, export, file or AT work,
dependency or public package changes.
