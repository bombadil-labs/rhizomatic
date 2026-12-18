# 4.6 · Which program did the reader select?

**Landed in [PR #345](https://github.com/bombadil-labs/rhizomatic/pull/345) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5. Why does J's committed
proof for One fail on the edit to Two? Can the author sign a
publication whose program cannot run? How can two paths
reach one program and select different publications?

Use [invocations §§5, 6 and 11–13](../../vectors/alg2/invocations.md),
[program bytes §§1–3, 5 and 6](../../vectors/alg2/program-bytes.md),
[proof cases](../../vectors/alg2/proofs.md) and the
[handoff](../../vectors/alg2/handoff.md). Implement publication
admission under [11 §§5–6](../../spec/alg2/11-program-bytes.md#5-publication)
and the selection checks for a run under
[13 §§1 and 4](../../spec/alg2/13-invocations.md#4-checking-an-identity).
Read [01 §§1, 2 and 4](../../spec/alg2/01-values.md),
[02](../../spec/alg2/02-assertion-bytes.md),
[03](../../spec/alg2/03-proofs.md),
[09 §§1 and 4](../../spec/alg2/09-programs.md),
[12 §1](../../spec/alg2/12-result-bytes.md),
[14 §1](../../spec/alg2/14-basis.md),
[15 §1](../../spec/alg2/15-replay.md) and
[16 §§2 and 4](../../spec/alg2/16-files.md).

## Two checks a caller can make

1. Admit one assertion given its bytes, expected Ref and
   expected program pin. Require both expectations. Use
   the landed assertion reader with the expected Ref.
   Preserve `invalid-encoding`, `unsupported`, `invalid-body`
   or `address-mismatch` unchanged. Only on success inspect
   the pointers in authored order. Count every occurrence
   of the exact Text "rhizomatic.program", whatever its target.
   Require exactly one. On that pointer require null context
   and Bytes with media exactly "application/cbor". Then
   hash the complete contents once, even if empty, and check
   the full expected pin. A shape or pin failure here gives
   `invalid-publication`. All admission refusals have no site
   and give no result item. No decoding of program contents.
2. Resolve a root pin against a supplied program lookup and
   the caller's selected publications. Each choice gives
   an import path, expected Ref, expected pin and assertion
   bytes. The caller supplies already identified bodies.
   Resolving a Ref against conflicting holdings and deciding
   whose proof to rely on are outside this entry. Keep every
   appearance separate. No selection is inferred from a
   received invocation, a program table or another path.
   An empty choice list is valid.
   - After taking the host inputs below, visit choices in
     lexicographic order of mathematical import ordinals,
     proper prefix first. Admit each as above. Stop at the
     first refusal. Even a choice at an impossible path
     participates. Do no program lookup until all admit.
   - Use [3.41](3-41-calls.md)'s resolver unchanged with
     the independent root pin and lookup. The caller may
     explicitly supply contents. No publication silently
     populates, filters or repairs this table. Preserve
     program framing failure without a site, profile or
     structural refusal with its full site, or a local stop.
   - Only after the whole graph checks, follow the selected
     paths in the same order. Start each at body 0 and use
     the declared import edges, including unused ones. []
     reaches the root. Require the pin at the destination
     to equal the pin supplied for that choice. Stop at
     the first missing edge or unequal pin with
     `invalid-binding` at the root, site []. This is the
     publication part of binding only.

Success on the first check gives a sealed publication.
Expose its exact assertion bytes, Ref, claimed author,
designated pointer position (zero based), contents and pin.
A caller can use the bytes with the existing proof checker.
Admission alone establishes no signer or authorization.

Success on the second gives a sealed selection with the
resolved graph and one link per choice in path order.
Expose the exact import path, admitted publication and
destination body number. Permit an independent read of each
link. Keep the publication and the supplied program separately
inspectable. Never substitute one for the other. A refusal
gives only the reason and the site where defined. No partial
graph, selections or program results. Offer an optional work
meter for either entry.

## Host inputs and limits

Use the private witness conventions of [4.5](4-5-invocation-items.md).
These bounds add no wire rule.

- Validate the meter and the lookup function where applicable.
  Snapshot the single entry's inputs in the order above.
  For resolution own the root pin, then the choices in host
  order. Read each choice in the field order above. Finish
  owning each field before accessing the next. Use dense own
  entries for lists and read each length and entry once.
  Require Uint8Array or Buffer and use the true extent.
  Require exactly 32 octets for every Ref and pin. Copy each
  view immediately, including shared and overlapping views.
  Check, hash and retain the same owned bytes.
- Use nonnegative bigint path ordinals. Private ceilings per
  call are 1,024 choices, 16,384 import ordinals in total,
  256 bits per ordinal and 16,777,216 assertion octets in
  total, counting repeats. Check each list length against
  what remains before allocating or reading entries and each
  extent before copying. A crossing throws ExecutionLimit.
  Check ordinal width before sorting. Compare against the
  actual import count before any conversion to Number.
  The 4.5 reader can accept an ordinal wider than 256 bits.
  Such a choice stops here before admission.
- After snapshotting, sort the choices by path. Reject
  duplicate paths even for identical choices. Host misuse,
  including a duplicate path, a negative ordinal, a hole,
  a detached view or a forged handle or meter, throws
  TypeError. The wire reader still refuses duplicate paths
  with `invalid-invocation`. Complete host preflight before
  admission. Lookup replies follow the resolver's own rules
  when requested. Propagate host exceptions unchanged.
- Keep the assertion reader's ceilings including 65,536
  pointers and a fresh 1,048,576 fraction units per body.
  Keep the resolver's separate allowances. Repeated and
  nested entries sharing one meter get fresh allowances.
  No callback can alter a snapshot. Inspection returns fresh
  copies of exposed bytes, records and arrays. Share only
  sealed handles. A bad position throws RangeError.
- Bound ordering work for N choices and P path ordinals by
  O((N + P) log(N + 1)), including prefix comparisons.
  For example, merge sorted runs in balanced rounds.
  Charge a common prefix to the entry taken at that step.
  Walk at most P graph edges. Never expand all routes to a
  shared body, scan unrelated holdings, stringify ordinals
  or allocate by ordinal. Additional storage is linear in
  the supplied choices, paths, bytes and resolved graph.
- Count snapshots and copied octets, choices, ordinals, path
  comparisons and ordinal pairs examined, admissions,
  assertion work including hashes and fraction work,
  pointers inspected for the role, contents hashes and
  their octets, resolver work, path steps attempted and
  destination pins checked. Count a missing edge as one
  attempt and stop before checking that destination pin.
  Keep counts through refusals and stops. Distinguish a zero-length hash from no hash.
  Expose counts by copy. Document any costs outside them.
  Inspection does no parsing, hashing, sorting or lookup.

## Evidence for merge

Derive expected bytes, digests, orders, sites and totals
before calling the witness. Use independent encodings and
the committed examples. Answer the three opening questions.

1. Reproduce every §11 item, the original KP hex and the
   two committed handoff publication and proof files. Check
   the five proofs separately, including the co-signature
   and W. Try J's proof against JTwo. Substitute the program
   pin for the Ref in the signed message while keeping the
   right Ref in the proof. Require `invalid-proof`. Run the
   admission changes, W, S and E0 through both checks where
   applicable. Add an unrelated pointer after the designated
   one and move it before. Both bodies admit with distinct
   Refs at the unchanged pin. Try leading U+FEFF in media,
   a last-octet change to each expected digest and a
   malformed assertion with bad contents and wrong Ref.
2. Run §5 and every §12 case. Check all 24 host orders of
   the four choices. Derive the four invocations from the
   fields, check them through 4.5 and compare each decoded
   publications list with the links. For the full case
   expect four assertion hashes over 1,307 octets, six
   pointer visits, four contents hashes over 693 octets,
   lookups of Branches, H, P in that order, three program
   hashes over 583 octets, three declared edges, five
   path steps, and body links 0, 1, 2, 2. Trace both leaf
   publications to P and back with the lookup armed to
   throw. Also resolve One with its publication, Two with
   none, and each change of selection in §11. Test a
   missing root and a missing policy despite admission.
   Check the wrong Ref on the second copy of KP. For
   [1,1] and [1,0,0] in §12 require five and six attempted
   steps respectively across the four paths. Both cases
   reach three destination pin checks.
3. Check all 4,096 cases of §13 in forward and reversed
   host order. Require the exact first outcome, lookup
   log, admissions, contents hashes, path steps, destination
   pin checks and successful concatenation in each order.
   Cross a bad path with a truncated program, an unsupported
   import and a nested structural fault. Cross an unsupported
   assertion with an unsupported program. Distinguish
   their sites. Compare the two truncations in §5. Both
   give `invalid-encoding` without a site. Require an empty
   lookup log when the assertion is truncated. Check an
   unused import that fails validation and an unrequested
   table entry that would throw. Test a shared graph with exponentially
   many possible paths and only a few selections.
4. Test numeric order at 2 versus 10, neighbours across
   2⁵³ and 2⁶⁴, late differences, proper prefixes and
   sparse impossible paths. Give competing faults so
   order matters. For example, a wrong Ref at [0,0]
   precedes a wrong pin at [1]. Include two different
   paths ending with the same ordinal where only one
   reaches P, such as [0] and [0,0] in Branches. Show
   the work bound by counters on growing inputs with
   long common prefixes. Fit and cross each new limit,
   including a later path and a repeated view. Replace
   the sole import ordinal in C of invocations §1 by
   2²⁵⁶−1 and then 2²⁵⁶. Both decode exactly in 4.5.
   Using the same choices here with KP, require a root
   binding refusal and then ExecutionLimit. Use lowered
   private limits for large cases. Fit a full fraction
   budget in each of two assertions, then cross within
   one. Reuse the
   [heavy fraction](../../vectors/alg2/result-bytes.md#15-the-work-behind-two-digests).
5. Test offset, overlapping, shadowed, shared and detached
   inputs, changing getters, sparse and inherited entries,
   mutation during lookup, nested and successive calls on
   one meter, hostile replies and throws. Check copies,
   forged and proxied handles, bad positions, refusal
   exposure and inspection after every input is changed.
   Include the two shorter-prefix cases from the
   [4.5 review](status.md#45--root-and-call-identities-landed)
   in the invocation tests.
6. For each disposable fault run a named test alone green,
   then red for the intended reason. Restore saved bytes
   and compare after each.
   - Skip the Ref check. Check pointer shape before the
     Ref. Accept a near spelling of the role or media
     (try each). Count only Bytes pointers of the role.
     Take the first duplicate. Take the first CBOR
     contents. Hash the body as the program. Skip the
     empty hash. Ignore the final pin octet. Parse W
     on admission. Require a proof for admission.
   - Follow host order. Order by path length first.
     Compare ordinals as strings. Round large ordinals.
     Merge identical paths. Admit only once per pin.
     Reuse admission for equal bytes despite a changed Ref.
     Start program lookup after the first admission.
     Supply a missing program from an assertion.
     Ignore a nonunique lookup. Check paths before
     program faults. Drop unused choices. Check only
     the terminal ordinal. Accept a pin found elsewhere
     in the graph. Lose the import prefix of a fault.
   - Retain a caller view. Return an internal path.
     Repeat lookup on inspection. Reset the octet
     allowance per choice. Share fraction work across
     bodies. Reset path work per list.

Only private TypeScript source and tests. Keep the 101 claims
unchanged. Run typecheck, full suite and claims on Node 24.0.0
and 24.14.0. Preserve existing entry points. No execution,
authority decisions, invocation construction by the witness,
Basis, Replay, file or AT integration, dependencies or
public package changes.
