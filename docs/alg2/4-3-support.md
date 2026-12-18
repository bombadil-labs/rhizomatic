# 4.3 · Compare support in a declared unit

**Landed in [PR #342](https://github.com/bombadil-labs/rhizomatic/pull/342) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5. A colleague has two
results and knows which rule each came from. Did the alert lose
a mapping or disappear? How can two acts replace one another
while the number of authors falls? What can a recipient check
about a report without either input?

Use [10 §4 and the cost rule in §5](../../spec/alg2/10-observations.md),
[12 §§1–4](../../spec/alg2/12-result-bytes.md) through representation
checking, [01 §1](../../spec/alg2/01-values.md),
[02 §§1 and 4](../../spec/alg2/02-assertion-bytes.md) and
[05 §§1, 2 and 4](../../spec/alg2/05-typed-bytes.md).
Use [observations §§1–3](../../vectors/alg2/observations.md),
[result bytes §§2–6 and 8–12](../../vectors/alg2/result-bytes.md)
and [handoff §3](../../vectors/alg2/handoff.md#3-what-changed).
Keep [4.2](4-2-result-bytes.md) intact.

## Compute one report

1. Take before and after, in that order. Each side supplies
   an expected program pin, verdict label, support label, unit,
   actual program pin or explicit null and one observation.
   Accept a sealed portable result from 4.2 or an explicit
   missing, withheld or interrupted status. A digest alone
   cannot supply a success. Take a refusal from its result.
   Keep the full reason and site, including large ordinals.
   No store lookup, pin inference, alignment by position or
   execution. This slice checks no disclosure permission.
   The caller answers for each row a report carries.
2. Validate and own both sides before deciding the outcome.
   Require 32-octet pins and well-formed Text, preserving all
   scalar sequences, even empty and conflicting choices. Read
   each required property once per side. Take each pin's
   bytes when read. Use the 4.2 view rules. Reject malformed
   host inputs, bad handles and meters with TypeError. Let
   host exceptions escape. Keep the order and all six side
   fields of 12 §3 on every outcome. Use the exact success
   level and digest.
3. Apply these checks in order, including when faults coexist.
   - If either side lacks a success, give `status`. Never
     inspect successful rows to decide this.
   - If either actual pin is absent or any requested field
     is unavailable at its disclosed level, give
     `insufficient-observation`. Search both records of a
     Candidates success. A present empty relation is available.
   - Otherwise require the two labels on each side to be
     distinct, each actual pin to match its own expectation,
     and both unit names to be nonempty and equal. Require
     exactly the named verdict and support schemas in 10 §4.
     Check Q and V within each side as well as Q, V and W across
     sides, including empty sets. Any failure gives
     `incompatible-comparison`. Different pins and labels
     across sides are allowed. Do no row comparison on any of
     these three outcomes. Expose no change relations on them.
4. On success compute the six typed sets of 10 §4. Use the
   full (question, verdict) key. Classify each triple against
   its own side's verdicts. Keep unmatched rows separately
   even when the same row is unmatched twice. Only continuing
   pairs have support additions or removals. Compare actual
   witnesses even at equal counts. Never infer a cause or
   convert one unit into another. A change of unit requires
   differently supplied inputs if the projection changes.
5. Return one sealed report with the canonical bytes of
   12 §3 and SHA-256 over the whole item. No encoder from
   caller-supplied changes. Write Q, V and W once followed by
   the six Set payloads, including empty arrays. Preserve both
   commitments even when equal. Provide inspection of the
   two side records, outcome, exact types and six checked
   relation Values when present, length, bytes and digest.
   Give independent copies or immutable handles. Report
   inspection exposes no input result, observation, route,
   authority, run or private representation. Do not retain
   unrelated fields through backing storage.

## Receive a report

1. Decode one item with an optional expected digest. Give
   the same report inspection as above. A decoded report
   states a claim. Neither path establishes the intended
   alignment, the authorship of evidence or a verified run.
   No verification flag, lookup by digest or resolution of
   the successes in this slice.
2. Use the 4.2 host, ownership and framing rules with domain
   `rhizomatic.support`. In order give `invalid-encoding`,
   `unsupported`, `invalid-comparison` or `address-mismatch`
   on the corresponding errors of 12 §4. No hash until all
   representation checks pass. Hash that snapshot once, even
   on a mismatch. Return only the error on failure.
3. Check every arity, pin, digest, tag and embedded refusal.
   Check the outcome form against the two side records before
   reading any set payload. A nonsuccess requires status.
   Two successes forbid status.
   With two successes and either actual pin absent, require
   `insufficient-observation`. With two successes and both pins
   supplied, allow any of the three non-status forms even if
   the pins
   disagree with expectations or labels or units conflict.
   Check each of the six payloads under the stated types,
   including strict typed order at every depth. Never repair
   a report. Do no cross-set calculation on receipt. A change
   of J to K in §3 can decode even when the calculation is false.

## Work and limits

- Bound each complete report to 16,777,216 octets in either
  direction, each refusal site to 1,024 steps and each implied
  relation independently to 128 type levels and 65,536 expanded
  type plus payload nodes inclusive. Count Set and named row
  wrappers as in [3.1](3-1-typed-keys.md), even though only the
  field types travel. Reuse the numeric guards and one fraction
  budget across the entire decode, including nested witnesses.
  Keep the landed behavior on a reused Work. Other allowances
  start fresh. Excess throws ExecutionLimit with no report.
- On receipt check true extent before copying, frame before
  binding and apply shape ceilings only after generation and
  profile. Check counts before allocation or descent. On send
  bound the UTF-8 size of host text before materializing its
  bytes. Size the whole report before allocating output.
  Do not copy entire input relations to make this decision.
  Keep validation and sealing safe even under direct imports
  of helpers. Document any preconditions of low-level writers.
- Use the order already checked on the four relations.
  Compare schemas once per alignment, outside row loops.
  Use ordered passes with O(n+1) row comparisons and O(n+1)
  temporary positions for n total supplied rows. For example,
  merge by pair and walk the two witness groups together only
  for continuing pairs. No product, repeated group scan,
  sorting or hashing rows to stand in for typed comparison.
  In addition charge actual nested components, octets, type
  work and integer widths. No global cache.
- Show the number of compared reports or side pairs, inspected
  fields and rows, pair and witness comparisons, six output
  counts, site steps, input and output octets, bytes framed,
  copied and hashed and the existing typed work. Document
  how a row is counted on repeated visits. Report extra passes,
  temporary storage and costs outside the counters. Inspection
  must never recompute or call out.

## Merge evidence

Derive expected items and work independently before using
the witness. Decode every computed report and inspect its fields after
receipt. Compare canonical bytes as well as digests.

1. Run One and Two at all three snapshots. Encode, receive
   and compare the six Candidates successes in all 36 ordered
   pairs. Compare the exact loss and stop files, their reversals,
   the two endpoint snapshots and One to Two at Withdraw.
   Withhold 17 at Withdraw and check status at 24. Check the
   Answer projections too. Arm all routes and decisions to
   throw after each run.
2. Cover observations §§1–3 through portable results, including
   acts versus authors and the unavailable cases. Run result
   bytes §§3–4 through calculation except the verification-only
   row. Match 305 and 311 octets and their digests. Exercise
   every combination of the six side tags, null actual pins
   independently, conflicting alignment and absent fields.
   Check the exact side records and error priority. Distinguish
   an empty relation from an empty record. Include the Connect
   and Loose contrast and both calls of §8.
3. Reproduce §§9–11, every length, digest, ordered row and
   aggregate. Include an identical-input comparison with
   unmatched rows, and both labels as outputs at either level.
   Add empty and unequal schemas, swapped label roles, one
   tuple in place of a named row, an extra field, a Q or V
   mismatch within one result, nested record names, Target,
   Unicode labels and canonically equivalent but distinct
   spellings of a unit name.
4. Decode all comparison cases of §5 and all 576 items of §12.
   Include malformed sides, wrong arity and types,
   all illegal status combinations,
   bad middle site steps, nonminimal ordinals, each set missing,
   repeated and descending rows, and malformed nested values.
   Include well-formed false reports. Cross adjacent error
   phases and assert actual hash work at each. Try every
   truncation of the 305 octets.
5. Test offset, shared, shadowed, detached and mutated views,
   changing getters, reused side objects, malformed replies
   to host reads, forged or proxied handles, inspection copies,
   nested and successive calls on a meter. Fit and cross each
   reachable limit. The level and node limits are reachable
   only on receipt. On calculation test the octet limit.
   Lower the private octet limit in tests for both paths.
   Use the smallest safe prefixes. Cross a site bound under
   a wrong profile. On receipt take Text, Bool
   and List(Bool) for Q, V and W. One triple with 65,525
   Bools fills a set exactly. One more crosses. With two
   successes and one null actual pin, this oversize changes
   claim must give `invalid-comparison` before the set limit.
   Test two separately fitting sets together. Reach 128 levels
   with 125 Lists around Bool in W. Split fraction work between
   sets. Exercise disjoint, overlapping and identical groups
   with many witnesses per pair. State and test a linear
   comparison bound, including the large group on either side.
6. For each fault run a named test alone green, then red on
   a disposable mutant. Restore from a saved copy and compare
   bytes. Require a failure for the intended reason.
   - Infer an actual pin. Put availability before status.
     Check units before availability. Require the same pin
     across sides. Accept equal empty units. Skip a within-side
     schema check. Ignore W on empty sets. Search only outputs.
     Replace a disclosed Candidates digest by Answer.
   - Group by question alone. Lose an unmatched row present
     twice. Skip equal inputs. Report support on a removed
     verdict. Ignore a continuing pair with zero prior witnesses.
     Compare counts alone. Reverse direction. Rescan a group
     per witness.
   - Write a type per set. Omit a side pin from the hash.
     Abbreviate a refusal site. Accept status on two successes.
     Allow changes with a null actual pin. Reject a structurally
     valid false calculation. Sort a received set. Accept a
     duplicate triple. Use encoded witness order. Hash before
     shape. Keep a caller view. Reset fractions between sets.
     Omit the relation wrapper from the node limit.

Only private TypeScript source and tests. Keep the 101 claims
unchanged. Run typecheck, full suite and claims on Node 24.0.0
and 24.14.0. No report verification, invocation, Basis, Replay,
transport, authority, language, dependency or public package
change here.
