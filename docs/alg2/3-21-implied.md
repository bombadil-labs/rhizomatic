# 3.21 · Which missing rows can a reader prove?

**Landed in [PR #313](https://github.com/bombadil-labs/rhizomatic/pull/313) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. At Withdraw the archive commits
to zero incoming negations of n. Someone also delivers m,
which negates n. When can a second reader prove a row is
missing? Why can a single returned pointer expose an
omission in its own answer?

Implement the row comparison of
[04 §§1–4](../../spec/alg2/04-coverage.md#consistency-and-refusal)
over the fixed demands of [3.20](3-20-demands.md).
Read [01 §§1–4](../../spec/alg2/01-values.md),
[02](../../spec/alg2/02-assertion-bytes.md),
[03 §§1, 4–5](../../spec/alg2/03-proofs.md),
[05 §§1–3](../../spec/alg2/05-typed-bytes.md),
[06 §§1, 3–4](../../spec/alg2/06-receipts.md),
[08 §5](../../spec/alg2/08-discovery.md#5-closure-under-failed-requests),
[10 §§1–2](../../spec/alg2/10-observations.md),
[13 §2](../../spec/alg2/13-invocations.md#2-source-choices)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Use [coverage §§4–8](../../vectors/alg2/coverage.md),
[receipts](../../vectors/alg2/receipts.md),
[proofs](../../vectors/alg2/proofs.md),
[typed bytes](../../vectors/alg2/typed-bytes.md),
[AT citations §1](../../vectors/alg2/at-references.md#1-source-and-observer)
and [handoff §§1 and 4](../../vectors/alg2/handoff.md).

## One further check

1. Take one genuine successful 3.20 Demands handle. Check
   **all** strict positions together, including each answer
   against itself. Empty sequences and probes alone pass.
   Take no raw demands, pins, provider or new evidence.
   The caller has fixed the authorized requests, common
   clock and permissions including batch access.
2. Group strict questions by source, revision, boundary,
   exact cutoff array, at, generation and profile. Compare
   every coordinate with its boundaries intact. An alias or
   a different trust choice does not separate the evidence.
   Keep different cutoffs separate even if both admit all
   bodies here. The canonical request prefix through at
   works. The [inventory prefix](3-20-demands.md) alone
   ends too early. Mixed clocks remain a binding error
   outside this check.
3. Within each group take every distinct body supporting
   any returned row, keyed by Ref after identity has passed.
   A single Header, Pointer or Proof row establishes the
   whole containing body in this view. Take each verified
   proof from a Proof row by its full identity. Repeated
   copies contribute once. Keep the original rows, proofs,
   demand positions and evidence links intact.
4. Exclude probes, coverage evidence as such, unused
   candidate bodies and targets merely named by pointers.
   A body serving two purposes counts for its actual row.
   A claimed author alone supplies no proof. Never follow
   targets or ask an index for anything else.
5. For each strict question require every row implied by
   the group's witnesses at its exact key. Apply the
   [seven index rules](../../spec/alg2/04-coverage.md#2-the-exact-question).
   One occurrence must meet every supplied constraint.
   Location matches scheme and locator across versions.
   Incoming matches the complete tagged target, including
   an External's version. Distinct positions count even
   when the pointers there are equal. Each verified proof
   counts at its own Ref, including co-signatures.
6. On success return the original Demands handle in a
   success result. On an omission return only
   `{ok:false, reason:"incomplete"}`. No missing row, key,
   position, partial result or diagnostic in that return.
   Forged handles or meters throw TypeError. Host errors
   and ExecutionLimit escape. Inspection copies, repeated
   calls and meter reuse cannot alter any decision.

Preserve the individual and joint APIs, including their
earlier successes on the partial answer at B. A joint
refusal already decides this fixed set. No further row test
can displace an identity conflict or repair a failure.
Later discovery will still need the individual outcomes
for exploration and the joint reason for precedence.
Keep those intact. This slice assigns no instruction site.

## A bounded way to compare

There is no need to build missing rows. For one strict
position let S be its checked set and I the set implied
by **all** strict witnesses in its group for that question.
Every row of S already passed [3.19](3-19-response.md).
Its own evidence contributes to I, so S is a subset of I.
Both are finite sets. Equality of their sizes now suffices.
Comparing two received sizes with each other would miss
disjoint proof sets of equal size.

- Index the distinct strict questions per group. Keep
  every demand position for the final check, even at
  repeated q. Count each distinct supporting body once
  per group toward body, author and all where asked.
  Its pointer count suffices for pointers at its Ref.
  Count distinct verified proofs by Ref within the group.
- Walk the pointers of a supporting body at most once
  per group for matching. Each position supplies at most
  four incoming keys (target, with role, with context,
  with both) and one location key. Include explicit None
  in the forms with context. Index only demanded keys.
  Charge one increment per matching position per distinct
  question. Never fan out to all uses of that question
  during this walk. Equivalent bounded methods are fine.
- Use exact keys with type tags, field boundaries and
  absence preserved. The chapter 02 target bytes are
  canonical for checked inputs. A private index need not
  serialize whole typed values. Avoid unbounded decimal
  conversions, lossy numbers, normalization and delimiter
  collisions. Nest by scope or intern it once. Never
  copy a large scope prefix per row or pointer.
- Use the sealed evidence directly. Work over already
  checked fields or spans of their canonical bytes. A
  structural walk of a retained byte string is fine.
  No fresh body or value validation, fraction reductions,
  hashes, proof verifications, coverage work or provider
  calls. Keep private bytes private. Do not copy a
  supporting body per row through the inspection API.
  If keeping extra data in 3.19, account for it and
  retain it only for supporting bodies. Preserve the
  existing limits and counter meanings.
- Bound work by the 3.20 input. Count strict positions,
  distinct scopes, distinct questions within scopes,
  supporting body uses and distinct bodies per scope,
  verified proof rows and distinct proofs per scope,
  pointer visits and key lookups, through counters or
  probes. Report storage, key construction, copying,
  refusals and costs outside the counters. No product of
  questions and witnesses. No comparison of all pairs.
  No new size ceiling is needed. Derive bounds from
  1,024 demands, 4,096 deliveries and 16,777,216 octets,
  including what happens if an implied answer would be
  too large to construct.

## Evidence for merge

1. Derive all 15 lengths and hashes in
   [coverage §8](../../vectors/alg2/coverage.md#8-which-missing-rows-can-a-reader-prove)
   independently. Exercise every case through genuine
   3.20 handles with real author proofs. Require that
   earlier check to pass before expecting any omission.
   Reverse the demands. Keep the original checked rows
   and trace both copies at 0 and 3 back to T. With all
   nine questions expect 22 rows, eight uses of T as a
   supporting body, one distinct T and six positions
   visited. Here a use means one body in a response's
   distinct supporting bodies.
2. Check the [§4 cases](../../vectors/alg2/coverage.md#4-an-answer-changing-under-inspection)
   in scope, including B alone, plus both orders of a
   complete miss beside a positive answer. Test all seven
   indexes as the question **missing** a row. Give every
   refusal a passing control. Include empty and probe-only
   sequences, a complete and an unavailable probe, repeated
   identical demands, different bindings at the same q
   and an unrelated scope between two disagreeing answers.
   For A compare the separate one-proof answers P and P2,
   then repeat the full three-proof answer. A proof row
   alone can require the body's pointers too.
3. Run all 21 [Withdraw questions](../../vectors/alg2/coverage.md#6-what-backs-each-response-at-withdraw)
   together. Expect four scopes, 21 strict questions, 16
   rows, 15 supporting body uses, five distinct bodies and
   four distinct proofs. Test every archive variation in
   §8. Vary the cutoff op alone as well. For the same
   boundary and different cutoffs a qualification change
   still fails earlier at 3.20. Compare also two validity
   questions at Time(0) about B. Its Header exposes a
   missing pointer. At Time(10) in a separate run both
   empty answers pass.
4. Exercise all ten target variants with matching and
   nonmatching incoming questions. Change one field at a
   time, including Bytes media, External version and a
   large Occurrence position. Include same octets under
   different tags, Number neighbours that round together,
   literal initial U+FEFF, and role and context pairs
   ("ab","c") and ("a","bc") at a common Ref. Keep an
   omitted constraint, explicit None and Some distinct.
   Repeat under changed inspection copies. Reject forged
   handles and meters. Prove no lookup runs after 3.20.
5. Use the [3.19](3-19-response.md#evidence-for-merge)
   4,096 equal pointers and their full pointers answer
   together with 128 distinct empty incoming questions
   for Bool(true) and nonmatching roles. Expect at most
   4,096 pointer visits and 5 × 4,096 pointer-derived key
   lookups, or demonstrate an equivalent bound. Repeat a
   matching question at several positions without another
   walk. Use a separate run with 65,536 copies of A's
   pointer in one body (458,827 octets).
   Supply its Header and an empty pointers answer. This
   gives `incomplete` without ever forming the oversized
   set. Use the 3.19 Header with the 1,023 by 1,025 octet
   fraction on a spent meter from that validation. The
   new step must still pass. Show unchanged fraction,
   hash and verification counts. Test reuse on refusal too.
6. Demonstrate named failures for checking only between
   answers, using all delivered candidates, treating a
   probe as an empty answer, ignoring an alias, merging
   cutoff scopes, comparing only received counts, counting
   repeated bodies twice, collapsing pointer positions,
   treating omitted context as None, matching constraints
   on different occurrences, ignoring the External version
   in incoming, requiring one version for location, counting
   proofs by signer, ignoring co-signatures and rescanning
   pointers for every question. Use a small counted case
   for the last fault. Each small named test runs alone
   unchanged first and then alone on its mutant in a
   disposable copy. Restore from a saved copy and compare
   each time. No large cases on mutants. Bound time, heap
   and inputs even without guards. Disable core dumps and
   use at most four workers. Follow branch npm safeguards.
   Run the private check and unchanged 101 claims on
   Node 24.0.0 and 24.14.0.

Only typescript/src and typescript/test change. Reuse test
fixtures where practical. No new dependency or service.
Defer binding, acquisition, assembly of read and probe
relations, recursive traversal, ordering of instructions,
Basis and Replay. No other witness, archive or live account.
