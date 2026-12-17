# 3.37 · Which earlier rows support this decision?

**Landed in [PR #329](https://github.com/bombadil-labs/rhizomatic/pull/329) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Can a reader distinguish a key
that missed from a group whose rows all failed? Why can
two judgments over the same grants disagree? When does
a signer test require a proof from a store?

Use [discovery §19](../../vectors/alg2/discovery.md#19-which-earlier-rows-support-this-decision)
with §§4, 8, 11 and 16–18, [endpoint or earlier row](../../vectors/alg2/program-bytes.md#endpoint-or-earlier-row)
and [binder scope](../../vectors/alg2/program-bytes.md#binder-scope).
Read [08 §§3–7](../../spec/alg2/08-discovery.md),
[11 §§2–4](../../spec/alg2/11-program-bytes.md#4-correction-rules),
[01 §1](../../spec/alg2/01-values.md), [05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload),
[07 §1](../../spec/alg2/07-relations.md#1-relations-and-expressions)
and [10 §2](../../spec/alg2/10-observations.md#local-decisions-and-alternatives).
Carry [3.35](3-35-source-pointers.md) and [3.36](3-36-acquire-pointers.md)
forward with the changes below.

## Check one more Bool form

1. Accept ["exists", A, E, F, predicate] wherever a
   matching form is legal. As in [3.6](3-6-match.md),
   A is [name] for a declared relation G, a Set of
   records. A value parameter with that type cannot
   supply it. Keep [instructionName, resultLabel] with
   two valid nonempty names deferred. Preserve ordinary
   checking outside rules and all binding checks, even
   for an unused declaration or an empty relation.
2. Check E on the pair itself, F on a G row itself.
   Require identical key types. Check the Bool predicate
   on the named record {g G-row, pair Pair}. All three
   expressions admit value parameters. Start each with
   fresh locals and reserve the outer names. None may
   contain any of the four correction forms. Keep
   correlate deferred where permitted. A prohibited
   form is invalid-program. A permitted deferred form
   or deferred operand throws Unimplemented during the
   syntax pass before ordinary typing, as in [3.32](3-32-endpoints.md).
3. Resolve endpoint selections across the entire rule
   before typing. In E count direct selections on row.
   In F count none, even on a field called pair. In the
   predicate count direct selections on row.pair only.
   Apply the exact shapes in 11 §4 through skipped arms
   and later tests. Snapshot each appearance once,
   including A. Keep existing limits on length, depth,
   occurrences, type nodes and type visits across the
   whole rule, including equality of the key types.
4. Number all three kinds together in tree order within
   each test. Expose the kind exists, the declaration it
   uses by name or checked position, and the key type
   from the checked plan. Two names bound to the same
   Value remain distinguishable. An exists site by itself
   requires neither matching nor pointers.

## Run and explain

1. Use one evaluator for supplied judgments and for
   corrections through 3.31 and 3.36. Preserve each
   route's existing input checks and stops. A supplied
   relation needs no store request. Only the resolved
   requirements can add requests or block a pair.
   Validate supplied inputs before executing expressions.
   No eligible judgment means no key work.
2. Evaluate every site of a test before its outer
   expression, even after a winner. At an exists site
   evaluate E once per judgment. On its first use
   evaluate F once on every row of G in typed order.
   Build one index for this site in this rule session.
   Reuse it across all pairs and visits. Each standalone
   judgment starts a fresh session, as does each new
   correction. Never cache by plan, meter or syntax
   object. Shared syntax still gives separate sites.
3. Look up E by full typed equality in that index.
   Evaluate the predicate once on every member of the
   equal group in G order, including after a hit, and
   on no other rows. Reevaluate on a second pair even
   at the same key. Any hit makes the form true. Keep
   expression short circuits and first winning test as
   before. A skipped outer leaf costs no execution step.
4. From a judgment by test and site expose the bound G,
   typed requested key, complete group and all hits.
   Use zero-based positions in G for both lists.
   Preserve the requested key on a miss. By G position
   expose the original row and its typed F key even if
   never requested. Keep the existing judgment links,
   including for ignored and ineffective decisions.
   Reach this evidence by direct index without rescanning,
   evaluating or calling out. Copy only the requested
   lists or inspection data. Keep handles sealed. Reject
   forged inputs and wrong kinds with TypeError and bad
   positions with RangeError. A nullable accessor may
   use null for a different valid site kind.

## Work and limits

Share one existing rule allowance across the instruction.
Charge every expression including both keys. Charge sort,
grouping and lookup to the same comparison component
allowance, and all arithmetic to the same unit allowance.
Keep existing limits on computed values. Preserve earlier
counts for earlier rules. Count site visits, F evaluations,
groups built, E lookups, predicate runs, hits and retained
positions. Report whole-key comparisons and work outside
the counters, including temporary storage.

Reuse the stable grouping and binary lookup of 3.6 or
equivalent. Per site with n rows and q requests allow
O((n+q) log(n+2)) whole-key comparisons outside expressions
and O(n+q) references and positions plus actual hits,
evaluated keys and expression work. Borrow payloads and
share equal groups. Never serialize keys for comparison.
Grow storage with charged work. Never reserve all sites
times all rows, or all pairs times all rows. A constant
key can require testing every row at every judgment.
Count that work and stop at the existing limits.

## Evidence for merge

1. Derive every §19 length, digest, group, hit and
   decision before calling the witness. Check both S
   orders on both correction routes. Check all ten keys,
   all F keys including row 0, all links to incoming
   occurrences, the three outputs and all variations.
   Use the same plan with new bindings. Contrast the
   two c judgments and the two misses at d. Compare
   standalone judgments with the acquired ones.
2. Run the §19 failure table in both S orders with
   real and symbolic addresses. Check actual requests,
   judgments and the reason alone on refusal. Also run
   the exact §4 signer example in both spellings. Test
   endpoint selection in E, in the predicate and only
   behind a short circuit. Use F on row.sourceSigners
   and on row.pair.sourceSigners in a G with its own
   pair field. Neither adds an endpoint. Let a later
   selection fix an earlier whole-pair equality.
   Cover all three kinds in one test on §18 with
   distinct lists, including a hidden site. Check the
   earlier routes' stops.
3. Compare a typed composite key including an Option
   and a Set, exact rational keys and the empty record
   key. Use two names for one G, one syntax array twice,
   and a key depending on a rebound value parameter.
   Check missing, wrong-kind and wrong-type operands,
   malformed arrays, unequal key types, non-Bool
   predicates, every nesting prohibition, capture and
   shadowing in each argument, and disjoint binders.
   Keep the early deferral test with correlate. Change
   only obsolete deferrals in earlier tests.
4. Test single reads, changed syntax, cycles, holes,
   forged handles and meters, bad indices, inspection
   copies, thrown host errors, repeated and nested calls
   on one meter. An invalid last group entry executes
   nothing. Check zero work on empty D and when the
   first visit is blocked with no later judgment.
5. §19 checks 32 occurrences. Over five judgments
   require 14 F evaluations, ten lookups, 18 predicate
   runs and nine hits. Steps are 28 for F, 20 for E,
   94 and 70 for the predicates, 15 outside. Check
   227 fits and 226 stops, 339 summed over five fresh
   judgments, and 35 in one run on empty G. Derive
   small exact comparison and arithmetic boundaries
   spanning keys and pairs. Check one less stops.
   Exercise the 128-level boundary through a key and
   the shared occurrence limit across sites. Use a
   modest relation with many distinct keys and repeated
   requests. Check comparison counts against derived
   bounds. For the landed grouping with n positive
   and g distinct keys, allow at most n⌈log₂ n⌉ + n − 1
   comparisons to build and ⌈log₂(g + 1)⌉ per lookup.
   An empty index needs no comparisons.
6. Run a named small test alone green on unchanged code
   and red on a disposable mutant for each fault below.
   Restore from saved copies and compare. Lower private
   limits on both copies where needed.
   - Treat F as a test for endpoint selection. Treat F
     as a predicate for selection. Miss a selection in
     E. Miss one on pair in the predicate. Accept a
     value operand. Capture an outer name. Permit a
     nested correction form in a key.
   - Require matching for exists. Skip a hidden site.
     Merge repeated sites. Lose a miss key. Drop a
     rejected group member. Return offsets within
     the group. Stop at the first hit. Combine facts
     from different grants into one witness.
   - Reuse a result by requested key. Reuse an index
     after rebinding. Rebuild it per pair. Skip F for
     unrequested rows. Omit lookup comparison charges.
     Reset steps between pairs. Reset arithmetic
     between key evaluation and predicate evaluation.

Only typescript/src and typescript/test change. No new
dependencies, other witness, archive or live service.
Require typecheck, full private suite and all 101 unchanged
claims on Node 24.0.0 and 24.14.0. Follow branch safeguards
on installs and probes. Bound input, time and memory,
disable core dumps and use at most four workers. Leave
correlate, earlier instruction outputs, program bytes,
authority, Basis and Replay for later work.
