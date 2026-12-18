# 4.4 · Did the colleague check the right report?

**Landed in [PR #343](https://github.com/bombadil-labs/rhizomatic/pull/343) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5. Someone sends a report
saying One lost a. Can a colleague show the wrong mapping
was named? Which change of direction can the colleague reject
without Start? Why might a report of a refusal still need
a successful result from the other side?

Use [12 §§1–4](../../spec/alg2/12-result-bytes.md),
[10 §§4–5](../../spec/alg2/10-observations.md),
[02 §§1 and 4](../../spec/alg2/02-assertion-bytes.md),
[05 §§1–2](../../spec/alg2/05-typed-bytes.md) and the
[resolution rule of 16 §2](../../spec/alg2/16-files.md#2-members).
Start from [result bytes §§13–15](../../vectors/alg2/result-bytes.md#13-did-the-colleague-check-the-right-report),
their earlier examples and [handoff §3](../../vectors/alg2/handoff.md#3-what-changed).
Keep [4.2](4-2-result-bytes.md) and [4.3](4-3-support.md) as
the readers and calculator. No new wire form.

## What the recipient supplies

1. Take a sealed 4.3 report, the two independently established
   side records in order, a synchronous lookup in one fixed
   local table and an optional work meter. A received and a
   locally computed report undergo exactly the same checks.
   The caller chooses the inputs and authorizes their use.
   The verifier must never take its expectation from the claim.
2. On each side require the expected program pin, verdict
   label, support label, unit, actual pin or explicit null,
   then the observation. For a success take Answer or Candidates
   and the exact 32-octet result digest. A sealed success
   handle as an expectation throws TypeError. Only the lookup
   supplies success bytes. For a refusal take a
   sealed 4.2 refusal with the full reason and site. Otherwise
   take missing, withheld or interrupted. No implicit defaults.
   A digest cannot substitute for a refusal. Keep conflicting
   alignments and empty Text as in 4.3.
3. Validate the host handles, meter and lookup function. Own
   both expectations before deciding any mismatch. Read before,
   then after, in the order above, with level before digest.
   Read each required property once per appearance. Copy each
   pin and digest when read. Use the 4.2 byte view rules and
   4.3 Text rules. A malformed host input throws TypeError.
   Propagate host exceptions unchanged.

## One check, in order

Return only one of `verified`, `failed`, `unverified` or
`identity-conflict`. These are private answers about the
comparison. They confer no authority and change no evaluation
outcome. Do not attach a flag to a report or cache a decision.

1. Compare all six fields per side exactly, before to before
   and after to after. Include every scalar of both labels and
   the unit, pin presence, every pin and digest octet, the
   level or status, reason and every step of a refusal. The
   first mismatch gives `failed` before any lookup. This can
   disprove a substitution even when a result is unavailable.
2. Request only the success digests of the matching sides.
   Ask once per distinct digest in first-use order, including
   for status, absent actual pins and incompatible units.
   Never ask for a program or a refusal. Pass a fresh copy
   of each digest. Take a dense array of candidate byte views,
   possibly empty. Read its length once and each own entry
   once in order. Snapshot each view immediately. Finish both
   requests even when the first looks empty.
3. The replies together are the supplied candidates for this
   check. Hash every complete snapshot with SHA-256, including
   duplicates and malformed bytes. Match by the actual digest
   against either requested address, independently of which
   reply carried the view. Ignore unrelated items. At each
   requested address collapse only byte-equal copies. Unequal
   matches give `identity-conflict` before any decoding, even
   if the other digest is missing. Never use a domain tag or
   a level to pick among matches.
4. If any requested digest has no match, give `unverified`.
   Do no result decoding or recomputation. This is a check
   of the whole report, even when a unit or a claimed change
   already looks wrong. No partial deductions from the outcome
   or inference from familiar digests. A failed retrieval
   cannot change a claimed success to a missing observation.
5. With all matches available, decode each distinct success
   once in first-use order. Pass the expected digest to the
   4.2 reader. Require a valid success at the exact level
   named at **every** use. Finish each use, decode then level,
   before starting the next. A fault at the before use decides
   before the after item is decoded.
   A matching item that fails decoding, a refusal
   or a wrong level gives `failed` at the first such use.
   No projection, upgrade or substitution. Keep separate
   alignment, pin and level checks even at one shared digest.
6. Recompute once with 4.3 from the independent records and
   the resolved results, including for two nonsuccesses.
   Compare lengths, then all canonical bytes in order up
   to the first difference. Give `verified` exactly on full
   equality and `failed` otherwise. No shortcut on a shared
   digest, on identical sides, on outcome tags or row counts.
   No result or recomputed report escapes the check.

Verification says the specified comparison follows from
these inputs. It cannot tell Start from Restore when their
supplied records are identical. It cannot authenticate a
run or establish the meaning of "person".

## Work and limits

- Use one fresh budget per check. Bound the six host Texts
  together to 16,777,216 UTF-8 octets. Check UTF-16 lengths
  against remaining space before measuring UTF-8. Use 4.2
  and 4.3 limits on sealed inputs. At most two lookups,
  64 candidate views and 33,554,432 supplied octets total,
  each view at most 16,777,216 octets. Charge every appearance.
  Check the remaining count before reading any entry of an
  array and true extent before copying. Lower limits privately
  for tests. A local excess throws ExecutionLimit with no
  verification answer, including during recomputation.
- Give each distinct result its own fresh 4.2 reader including
  its fraction budget. A reused verification meter accumulates
  counts only. No shared allowance between items, checks or
  nested calls. Keep the 4.3 calculation and sizing guards.
  One report can fit a reader while the calculation itself
  exceeds a comparison limit.
- Count checks, side fields examined, lookups, views, supplied
  and hashed octets, equality work on copies, distinct result
  decodes, recomputations and report bytes compared. Expose
  the 4.2 and 4.3 work too, including their own hashes.
  Account for copies, temporary storage and work outside the
  counters. Compare each matching view with one representative,
  bound storage by reached inputs and retain no candidate pool
  after return. No pairwise scan of copies or ambient search.
- Test collision handling with an internal symbolic address
  case through the same resolution code. Bind labels to exact
  byte strings. No substitute hash in the real entry, no way
  to verify symbolically and no forged report or result handle.
  A detector exercised in isolation must also be exercised at
  the decision between conflict, absence and decoding.

## Evidence for merge

Derive expectations independently before calling the witness.
Use real digests except for the explicit collision test.

1. Reproduce §13, each byte count and digest. For the handoff
   use the committed items and derive One's after result from
   the published rows. Also run both rules at all three
   snapshots, arm every route after the runs and check the
   36 ordered pairs after transport. Include the two known
   reports with each success omitted, repeated, projected
   and replaced by the other after item. Check the substituted
   a, the reversed comparison and a correct reverse against
   the original expectation. Include Start against Restore
   with one returned item. Explain the three opening questions.
2. Reproduce §14 from the independent choices of §12. Check
   each of the 1,216 decisions and its exact lookup log.
   For one view per available digest, expect 848 lookups,
   424 views, 352 result decodes and 828 recomputations.
   Check the same report successively with different tables
   and different expectations. Exercise the local report too.
3. Use §9 with different programs, labels, records and levels.
   Check all seven reports and X against X with both unmatched
   sets falsely empty. Alter a single row in each of the six
   sets of X to Y in turn while preserving strict order. Also
   use §10's typed witnesses. Check status with §8's large
   ordinals. Independently change each side field, the last
   digest octet, a pin between null and present, a call prefix,
   a section, an ordinal above 2^53, and composed versus
   decomposed Text. A wrong expectation makes no request.
4. Cover every retrieval case in §13. Include a wrong profile
   at its true digest, the same digest requested at both levels,
   a complete miss then a conflict, and a conflict then a miss.
   Mix unrelated and equal copies, deliver both items in one
   reply, and reverse delivery order. Prove that a conflict
   or absence prevents decoding. Supply a refusal, a wrong
   profile and an item beyond a reader limit at one digest
   while the other is absent. Expect `unverified`, with no
   decode and no ExecutionLimit. Then supply V where Candidates
   is named before and a 65-field result after, each at its
   true digest. Expect `failed` with one decode. Reverse the
   sides and expect ExecutionLimit. Check exact compared octets
   on equal bytes, a last-octet difference and unequal lengths.
   In X to Y change only the final octet of the last unmatched
   Key from 33 to 34 hex. The two questions still sort the rows.
5. Test changing getters, holes, inherited entries, forged
   and proxied handles and meters, shadowed, shared, offset and
   detached views, altered earlier entries, mutation of the
   digest argument, host throws and nested calls on one meter.
   Fit and cross each new limit, including aggregate limits
   across replies. Use small lowered limits and named tests.
   A large unrelated table costs nothing. Repeat equal views
   and show linear byte work.
6. Reproduce all six §15 items. Resolve two distinct results
   each filling its own fraction allowance. Make their heavy
   rows disappear in the comparison.
   Also use a before verdict at 1/2^8184 and an after verdict
   at 2^8192 with no supports. The report with one removed
   and one added verdict decodes. Verification stops at the
   comparison guard. With an absent result it stays unverified.
   With mismatched sides it fails before lookup.
7. For each fault run one named test alone green, then red
   on a disposable mutant for the intended reason. Restore
   saved bytes and compare.
   - Trust the report's alignment. Swap sides. Ignore the
     actual pin, one label, the unit, a success level or
     digest, a status, a refusal prefix or a large ordinal.
     Ask before comparing the second side.
   - Skip a success on status. Skip lookup on a null pin.
     Ask twice for one digest. Trust the bucket. Pick the first
     match. Drop a malformed collision. Stop at the first miss.
     Treat an equal copy as a conflict. Decode on a missing
     result. Use a projection. Check only the first level of
     a shared digest.
   - Accept a false change after checking only the sides.
     Skip recomputation for X against X. Accept equal counts.
     Compare only report digests (check the compared-octets
     counter). Cache an earlier success.
     Keep a caller view. Reset the byte limit per reply.
     Share the two reader fraction budgets. Turn a calculation
     stop into a verification answer.

Only private TypeScript source and tests. Keep the 101 claims
unchanged. Run typecheck, full suite and claims on Node 24.0.0
and 24.14.0. No invocation, Basis, Replay, file or AT integration,
execution, permission decision, dependency or public package change.
