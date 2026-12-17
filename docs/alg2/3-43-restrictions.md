# 3.43 · What may a child learn?

**Landed in [PR #335](https://github.com/bombadil-labs/rhizomatic/pull/335) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5. Check declared
access before running a pinned program. Which parent
component authorized a narrower read? Can the child learn
a key absent from its store? Why can a call that never
runs prevent even the first request?

Use [program bytes §11](../../vectors/alg2/program-bytes.md#11-which-keys-may-reach-a-narrower-store),
[programs §§2–4 and 6](../../vectors/alg2/programs.md),
[invocations §2](../../vectors/alg2/invocations.md#2-pass-one-narrowed-source)
and [coverage §§2 and 12](../../vectors/alg2/coverage.md).
Read [04 §§1–5](../../spec/alg2/04-coverage.md),
[06 §§1–3](../../spec/alg2/06-receipts.md),
[09 §§3–6](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[11 §§1–3 and 6](../../spec/alg2/11-program-bytes.md),
[13 §§1–3](../../spec/alg2/13-invocations.md)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Extend [3.42](3-42-slots.md) with the same programs,
operations and static checks. Keep the old entries for
their existing callers with established permissions.

## One supplied context

1. Add a run entry for one checked root or resolved graph.
   Use 3.42's arguments, selection, column table, named
   root unions and meter. Take one clock, component
   declarations, restrictions and a trusted local decision
   function. This is a host interface. Use declaration
   ordinals from the checked programs throughout.
   A standalone plan with imports still fails before
   binding. The caller has matched the exact pins and
   established any publication choices.
2. Use one declaration per column, with generation, profile
   and the trust pair of 13 §2. Require two nonempty
   byte strings, authority and choice. A table position
   fixes the entire meaning of one name including revision
   and routes. A repeated use refers to that position.
   Keep the distinct-name host check of 3.42. Two
   competing definitions of one name cannot be supplied
   in this table. Permit the same derived column in
   different slots when each derivation checks. Enforce
   generation 2 and preview.1 at each bound slot, unused
   slots included. Keep a common history or validity
   clock. Represent a missing clock explicitly on this
   entry and refuse it at root. Include a way to report
   an attempted time override on a restriction and
   refuse it at the child slot. Never apply it.
3. Each host restriction gives a path of call
   instruction ordinals from the root, a child slot
   ordinal and a retained list. Allow any input order.
   Use [i] to keep immediate parent position i and
   [i,j] to narrow it to table column j. This supplies
   the name, boundary and complete cutoff list of 13 §2
   plus the coordinates needed to check inheritance.
   Use safe integer positions. Negative or absent
   positions in the addressed list are out of range.
   Treat an empty path as an unrecognized call path.
   An out-of-range parent or destination fails at the
   addressed child slot.
4. Use 3.42's rules for host shapes, own entries, lengths,
   exceptions and snapshots. Malformed host inputs throw
   TypeError. Keep well-shaped binding faults for their
   sites below. Read the column identities, coordinates,
   cutoffs and trust choices once and own them. Reuse
   [3.24](3-24-acquire.md) prefix checks and storage.
   Keep declared routes separate from the authority
   decision. Check each column's pins and lookup once.
   As in 3.42, read answer only for components of
   demanded reads, including on empty keys. Finish
   preflight before calling any source route. The new
   entry may check column metadata before binding and
   defer checking route fields until after binding.
   Keep the column objects whose metadata was checked.
   Never fetch them again from the supplied table.
5. The caller supplies decisions already established
   for this exact run, including the chosen material,
   inputs, scopes, trust choices, order and flows.
   Use a synchronous local lookup by kind and site.
   Supply the call path of the current program and the
   local declaration ordinal where applicable. For a
   slot identify the effective columns and their parent
   positions. The caller has fixed the exact table used
   to interpret those positions, including trust and
   scope. For a read identify its effective slot.
   Pass only immutable data or isolated copies. Send
   no computed rows, routes or mutable internal
   state. A true answer establishes the whole decision
   specified below. False or absent permission denies.
   Reject a malformed reply. Propagate thrown errors.
   Never cache an answer across sites or runs.

The lookup is the trusted caller's input. It establishes
facts such as whether one opaque boundary is contained
in another and whether the actual accepted issuers
implement the stated trust choice. Neither coordinate
equality nor a successful run proves those facts. No
policy language, credential discovery or publication
rights follow from this entry.

## Decide before demanding data

1. Keep 09 §4 order. Bound the 3.41 expansion before
   allocating instances. Check the entire declared call
   tree, including calls and reads skipped by demand.
   An uncalled import creates no instance. Walk every
   restriction path against the graph first. A missing
   instruction or a non-call anywhere on a path is a
   root fault. Index valid paths for the declaration
   walk. A missing child slot at a valid path is a
   fault at the call. Duplicate restrictions on an
   existing slot fail at that slot. Host order cannot
   choose among faults.
2. Require one execution decision at root covering the
   pinned closure and requested selection. Missing
   execution permission, bad clock, unknown path and
   3.42 root faults precede all parameter faults. Check
   root parameters then slots in declaration order.
   Visit instructions in order. At each call require
   one decision covering disclosure of **all** arguments,
   including unused parameters, computed relations and
   value expressions. Require the decision even for
   a call with no arguments. A denial belongs to that call.
   Then check the child there before the next sibling.
   At each read require one decision covering the flow
   of its keys to **every** component, including keys
   yet to be computed. A denial belongs to that read.
   Check even a site that will issue no question or
   only reuse an answer. No conditional permission
   based on the rows a computation would produce.
3. Check each root and child slot in order. A child
   starts from its mapped slot in its immediate caller,
   after ancestor restrictions. Without a restriction
   pass it unchanged. Otherwise require a nonempty
   list of strictly increasing in-range parent positions.
   Every resulting name must be distinct in the slot.
   Reject explicit retention of the entire unchanged
   slot. Keep shorter subsequences in the given order.
4. For a narrowing require a different name, identical
   source, revision and trust pair, and a change of
   boundary or cutoffs by exact comparison. Use the
   child's complete scope. Do not append cutoffs or
   deduce permission from their spelling. Require one
   positive slot decision for the entire result, including
   each component, each particular derivation and the
   combination. This includes unchanged and unused slots.
   The trusted decision must establish actual narrowing
   and no recovery of excluded access. A new name alone
   cannot narrow a component. Even with permission, reject
   violations of the structural requirements above.
5. Stop at the first binding fault with invalid-binding
   at the original site prefixed by call instructions.
   Return no partial state. No expression, question,
   pin, lookup of evidence or answer before binding
   succeeds. Do not fall back to a smaller slot or
   drop an argument to make a denial pass.

## Run and inspect

- Run the demanded instructions as in 3.42, using the
  effective bindings throughout preflight and execution.
  Preserve all selected ports and arguments at each
  demanded call. Never filter an argument through a
  child's slot. Reserve known uses with the effective
  widths and computed uses at the read. Keep one
  comparison, reuse index and set of allowances. Use
  each narrowed component's own requests and evidence.
  Preserve the original refusal paths. Symbolic runs
  remain private and return no handles.
- Keep one sealed run with the existing executed
  instance numbering. Separately address every declared
  instance by path, with links both ways for those
  entered. A skipped call has a binding and no executed
  instance, actual arguments, step or result. Keep
  the checked site decisions recoverable on success,
  including decisions about unused sites. The slots
  of an executed instance must agree with the bindings.
- Reach each effective slot, mapping and restriction,
  each component's name, coordinates, cutoffs, trust
  choice and immediate parent position, and the root
  of its derivation. Default inheritance keeps ordinal
  i at i. Preserve a chosen parent even if another
  could authorize the same narrowing. Follow each
  shared entry back through all uses to these paths.
  Allow path and ancestry walks proportional to depth,
  and copies proportional to the requested lists or
  bytes. No searches through other sites, new decisions,
  evaluation or source access on inspection. Preserve
  3.42's host, private guard and ownership guarantees.

## Work

- Keep prior ceilings, including 256 declared instances
  with the root, 64 slots and 64 instructions per body,
  1,024 columns and 1,024 raw root union members.
  Share unchanged lists and use implicit identity links
  for unchanged slots. Store one parent link per retained
  member of a changed list. Use one instance record per
  declared path and direct links for restrictions.
  Do not expand the component list per read, decision
  or inherited slot. Frozen lists can be shared.
- Per run allow 1,024 restriction entries, 16,384 call
  ordinals summed over supplied paths, 16,384 retained
  members in total and 1,048,576 trust octets over
  the table. Keep the 3.24 aggregate prefix budgets.
  Bound comparisons of potentially wide coordinates.
  Before checking each [i,j], charge the sum of the two
  full encoded request prefix lengths and the four trust
  byte string lengths against 67,108,864 octets per run.
  Include repeats. This charge bounds even repeated
  exact comparisons of large cutoff times.
- Count declarations visited, decisions by kind, path
  positions, restrictions, retained members, trust and
  comparison octets. Document other work and storage,
  including paths, route snapshots and inspection copies.
  Bound lengths before entries and extents before copies.
  Excess throws ExecutionLimit. Only lower limits in
  tests. Nested calls on one meter have independent
  budgets. Keep the existing execution counters about
  demanded work, distinct from binding.

## Evidence for merge

1. Derive §11 before using the witness. Reproduce all
   bytes and the entire table. Check original alone,
   limited alone and both orders of both outputs.
   Record the input of every decision. Compare all
   twenty in order with a hand-derived list of kind,
   call path, ordinal, effective columns and parent
   positions. Make one lookup permit only those exact
   inputs. Check the effective local slot at each read.
   Trace entry 5 both ways through the two derivations
   and the argument containing b through both calls.
   Original alone binds the same four declared instances
   but enters just the root. Deny each site in turn even
   for that selection. Require zero source calls and
   zero execution. Check mixed faults in both host orders.
   Run every variation including both withholding sites.
   Omit the restriction on maps and change the parent
   position at [2,1] to 1. The first Compare now reads
   (A,M) then D. Both A questions are already covered.
   The six distinct entries and both output values stay
   fixed. Inspect the new immediate parent position of D.

   | Work with both outputs | Count |
   |---|---:|
   | Programs / declared instances / entered instances | 3 / 4 / 4 |
   | Execution / slot / argument / key decisions | 1 / 11 / 3 / 5 |
   | Restrictions / path ordinals / retained members | 3 / 4 / 3 |
   | Trust octets over five columns / comparison octets | 10 / 164 |
   | Checked / executed expression occurrences | 4 / 10 |
   | Instructions executed / operand rows | 11 / 20 |
   | Reads / summed widths / uses | 5 / 6 / 11 |
   | Logical question octets / entries / reuses | 979 / 6 / 5 |
   | Cumulative checks / entries across them | 2 / 10 |
   | Evidence lookups / verifications | 12 / 12 |
   | Candidates / delivered octets | 27 / 7,195 |

2. Run programs §§2–4 within the indexed operations,
   including Inspect's undemanded pointers key, Echo's
   unused argument, an unauthorized combination, missing
   time mode, override, independent miss and absent child
   coverage. Two columns defining Lab differently are
   host misuse in 3.42. For the child slot refusal use
   [i,j] with j the parent column itself. Distinguish
   this case from the same-name boundary change in §4,
   which the table cannot represent.
   Deny the value argument of a [policy call](../../vectors/alg2/program-bytes.md#9-the-same-policy-at-two-call-sites).
   Check [invocation E](../../vectors/alg2/invocations.md#2-pass-one-narrowed-source)
   at the binding level with no reads. Include revision
   drift, inherited trust, no-op retention and the
   grandchild. Exercise the 3.42 two-name contradiction
   and a separate boundary. Run §10 unchanged through
   the new entry with no restrictions.
3. Check active and skipped paths through a shared
   import, a call with no arguments, a genuinely
   uncalled import, key denial on a later reused read,
   empty keys, reordered or duplicate retained positions,
   unknown columns, duplicates after narrowing and two
   possible parents for one derived column. Include
   source, revision, generation, profile, trust authority
   and trust choice changes separately. Change only the
   name, only the cutoffs, and only the boundary. Test
   replacement of cutoffs at two levels and check the
   signed question. Give a structurally possible widening
   a negative decision. Check a refusal after a passing
   child and keep the one comparison across calls.
4. Check single reads, holes, inherited entries, changed
   earlier replies and arrays, altered decision inputs,
   byte views, exceptions, forged handles and meters,
   invalid positions, re-entry, reuse and fresh inspection
   copies. Replace a table entry during a decision and
   require the original column's route. Arm all decision
   and data functions during inspection, including the
   older accessors. Check exact fits and one over with
   lowered bounds for each new limit. Mix known and
   computed keys across calls with a width reduced by
   a restriction. Preserve the old preflight and limits
   on earlier entries.
5. Give each fault a small named test. Run it alone green
   then alone red on a disposable mutant. Restore from
   a saved copy and byte-compare each time.
   - Skip an unused call, slot, argument or read (test
     each). Check one instance per pin. Decide by import
     ordinal. Visit a later sibling before a descendant.
     Accept an unknown path. Blame a missing child slot
     on the root. Let host order choose a fault.
   - Index from the root slot. Sort retained positions.
     Allow a repeated resulting name. Permit renaming
     alone. Ignore a changed revision or trust choice
     (test each). Append the parent's cutoffs. Discard
     the chosen parent. Pass an unapproved combination.
   - Give a slot decision the columns or positions from
     before its restriction. Test each fault separately.
     Give a key decision the caller's slot.
   - Filter the argument by the child's boundary. Ask a
     store before a later denial. Borrow a parent's
     coverage. Reuse one site's permission at another.
     Reserve the parent's width. Count a skipped call
     as entered. Reset comparison octets per restriction.

Change only typescript/src and typescript/test. Keep the
provisional witness and 101 claims unchanged. No batch,
new operations, publication admission, policy engine,
invocation bytes, Basis or Replay. Run typecheck, the
full private suite and claims on Node 24.0.0 and 24.14.0
under the branch safeguards.
