# 3.49 · Which pointer and grant count together?

**Landed in [PR #361](https://github.com/bombadil-labs/rhizomatic/pull/361) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

Why does c → b dispute when a pointer names b and a grant
for c lists K? Why can two hits remove f where four did
not? If a store loses one copy, what can the recipient
still calculate and what can they verify?

Connect [3.38](3-38-correlate.md) to the program operands
of [3.48](3-48-program-grants.md) and the source reads of
[4.15](4-15-source-pointers.md). Start with
[Replay §§22–23](../../vectors/alg2/replay.md#22-which-pointer-and-grant-count-together),
[discovery §20](../../vectors/alg2/discovery.md#20-which-pointer-and-grant-work-together)
with §§8 and 16–19, [program bytes §§4–6](../../vectors/alg2/program-bytes.md#4-syntax-distinctions)
and [Replay §§17–21](../../vectors/alg2/replay.md).
Read [01 §§1–2](../../spec/alg2/01-values.md), [04](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md), [06](../../spec/alg2/06-receipts.md),
[07 §1](../../spec/alg2/07-relations.md), [08 §§3–7](../../spec/alg2/08-discovery.md),
[09](../../spec/alg2/09-programs.md), [10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§1–4 and 6](../../spec/alg2/11-program-bytes.md), [12 §1](../../spec/alg2/12-result-bytes.md),
[13](../../spec/alg2/13-invocations.md), [14](../../spec/alg2/14-basis.md)
and [15](../../spec/alg2/15-replay.md).

## One more rule form

1. Admit `["correlate", A, E, F, predicate]` in correction
   tests wherever exists is permitted. Keep the two passes
   and first faults of 3.48. Check arity, resolve A once
   at this appearance, visit E, F and predicate in order.
   A selects a relation parameter or a named earlier result
   in this instance, including a selected call port.
   Check idle instructions too. Keep other deferrals and
   the supplied rule interfaces and their guards.
2. E sees {p,pair}, F sees the earlier row itself and
   the predicate sees {g,p,pair}. Resolve endpoint fields
   directly on row.pair in E and predicate throughout
   the syntax, even in hidden arms. A field on g, a
   constructed record or F’s row selects nothing. Resolve
   one pair type for the whole rule before ordinary
   typing. Require equal E and F types and a Bool predicate.
   Allow value parameters. Keep fresh inner scopes, binder
   exclusions and the ban on nested forms of 11 §4.
3. Number sites across all four kinds together as before.
   After D and roles append one operand link for each
   exists or correlate in test then tree order, repeats
   included. Preserve operand identity when Values are
   equal. Expose kind, operand and key type. Use no
   synthetic parameter name. Keep binding, marking and
   [Basis input checks](4-11-basis-inputs.md) from 3.48.
   Demand the earlier relation and all referenced values
   even with no pairs, a skipped arm or an earlier winner.
   A designation cannot start an idle instruction.
4. Run marked producers once in instruction order.
   Preserve permissions and refusal paths through calls
   and restricted slots. Bind actual operands per instance.
   Carry the form through every observation level, retention,
   conditional calculation and [offline repetition](4-20-verify-replay.md).
   Keep the four identities, byte formats, 101 claims and
   earlier public behavior except for the superseded stop.

## One read can give different witnesses

- Any correlate site requires pointers(n) in S for
  each candidate n → t, even for empty G, the relation
  selected by A. Share one read with other pointer and
  correlate sites and other targets of n in this correction.
  Keep one use per pair and the earlier sharing of table
  entries across instructions. Keep the whole typed union,
  including other roles, other targets and Occurrences.
  Preserve every contributing copy and completed miss.
  The incoming group is a separate domain.
- Preserve the run’s acquisition batches, blocks, reuse
  of failed reads, consistency across instructions and
  conflict priority. Preserve calculation’s incoming block
  followed by each pair’s fields, pair size check, source
  read and judgment. Keep global use numbers and the
  inverse links of 4.15. Use the actual supplied rows
  in a calculation even when they would fail evidence
  checks. Issue no prepared source or evidence claim there.
- On each eligible pair run every site, including after
  a winner and inside a skipped expression. Follow 3.38.
  Evaluate E on each typed source row i in order. After
  the first E of this site in this correction instance
  evaluate F on every G row j in typed order and build
  one stable index. Build it on the first eligible judgment
  even if its source is empty. With no such judgment do
  no key work. For each i test every j with equal key
  in order, even after a hit. Repeat for every i and pair.
  Require one (i,j) to satisfy the entire predicate.
  Preserve ordinary short circuits and first winning test.
- On both the successful run and the calculated Basis
  follow each decision to its pair, site and actual earlier
  operand, including instance, port and Value. Expose every
  (i,j) hit in i then j order. The site’s pointer list
  gives each successful i once. By i return the typed
  E key even on a miss, all group positions and all hit
  positions in G. By j return g and its F key, including
  unused rows. Follow i through its source read to every
  copy and each copy address back to that read and row.
  Keep ignored and ineffective judgments. Use stored
  positions with no reevaluation, callback or scan of
  unrelated rows. Preserve sealed handles, fresh copies,
  TypeError for misuse, RangeError for positions and the
  existing nullable accessors for sites of another kind.
- Verification privately compares both result records at
  every level and returns only the frozen decision. Require
  separate authority for all four items and evidence.
  Preserve strict flags, rejection of extras before
  assembly and closed routes.

## Work and stops

Keep existing allowances and charge points. Charge each
operand appearance, including repeats, for its link and
its rows as in 3.48. Count source work as in 4.15. Share
rule steps, comparison components and arithmetic across
sites, pairs and instances per run or calculation. Count
ordinary work only when executed, each form leaf when
reached and each site’s internal work even when that leaf
is skipped. Keep 3.38’s counts of indexes, keys, lookups,
predicate runs, hits and positions. Include executed rule
expressions once in program work.

For n earlier rows and q source row visits per site and
instance use O((n+q) log(n+2)) whole-key comparisons
outside expressions. Share equal groups and borrow Values.
Pay for each actual combination tested. Retain positions
for hits without allocating the possible product up front.
Bound and document new storage and costs outside counters.
Keep ExecutionLimit, host exceptions and semantic refusals
distinct. Reusing a meter carries only counts.

## Evidence for merge

Derive expectations from contracts and fixture bytes
before calling the witness. Give independent derivations
in tests and the PR. Use the published cases as anchors.

1. Rebuild Accord, both roles and all 64 runs of Replay
   §§22–23. Check each item against a hand model, all six
   concatenations, both slot orders, every decision, effect,
   group and hit. Retain once per run, transport the bytes,
   calculate each Basis and verify each report with routes
   closed and independent choices. Compare actual Answer
   and Candidates runs to the projections. Check all four
   levels and cross-level refusals. Reproduce discovery
   §20’s key and environment bytes and the three output
   digests per role. Follow the full cases to every grant,
   pointer copy, table entry and source miss in both
   directions where links exist.
2. Check both copy edits as claims and compare them with
   the fresh runs in discovery §20. Check the removal of
   grant 3, empty grants, quotes-only incoming, the real
   address failure table and the final seed-a variations.
   Withhold each source entry in turn, including empty
   responses. Check failed verification and fresh incomplete
   at instructions[0]. Separately drop a source entry from
   Basis, omit each demanded argument, change a grant or
   role against stale results and substitute a wrong result.
   Distinguish input rejection, negative calculation and
   failed verification.
3. Check every static variation of §22 standalone and
   resolved. Convert the superseded program stops to
   controls. Test hidden endpoint selections in E and
   predicate separately, a homonym in F and on g, an
   idle correction, empty D, empty source and no roles.
   Mix all four forms and repeat an operand. Check the
   domains, ordinal links, sparse parameters referenced
   only inside the form and a hidden earlier read failing
   before the correction. Include an ignored pair.
4. Reuse the private controls of 3.48 where applicable.
   One parent calls the same correction twice with
   different grants. Trace **both** instances in the
   authorized run and the calculated Basis. Include a
   restricted slot and earlier ordinary use so a later
   contributor has nonzero offsets. Exercise a selected
   call port and an equal sibling. Verify the transported
   result. Record these program compositions as cases to
   carry into the independent Rust export.
5. Full Accord costs one instruction, six slot positions,
   ten operand rows (1 + 2 + 7), 28 uses and 1,620 embedded
   key octets (10 × (64 + 62) + 8 × 45). Expect five site
   visits, ten E keys, seven F keys and twenty predicate
   runs. For uses and quotes expect 450 and 430 rule steps
   respectively. Count five leaves, four steps per E,
   three per F and 8, 16, 22 or 27 per predicate according
   to the first failed comparison or completed membership.
   The 3.38 index and lookups use 85 comparison components.
   Predicates add 54 for uses and 50 for quotes, giving
   139 and 135 at the existing charge points. These are
   private work figures for this witness.
   Fit and cross by one on both paths where applicable.
   Cross a shared limit in a later child on each path,
   a comparison during indexing and a predicate after a
   hit. Check growth on modest shared groups, all hits
   and all misses. Test handles, copy mutation, guarded
   direct imports, meter reuse and every changed source
   module loaded first in a fresh process.
6. Run these single faults in a disposable copy. Run
   the named test alone green, then alone red for the
   intended reason. Restore from saved bytes and compare
   after each. Report approximations, survivors and repairs.

   - Accept a Set value as A. Accept a forward result.
     Capture an outer local. Allow a nested form. Skip
     an idle fault. Drop an endpoint in E. Infer one in F.
   - Drop a hidden operand. Skip a parameter used only
     inside the predicate. Link an equal sibling. Charge
     a repeat once. Share an index across calls in the
     run, then separately in calculation.
   - Use the incoming group. Filter source rows by role.
     Filter by target. Skip a source read on empty G.
     Skip F on empty source. Stop at the first hit.
     Combine facts from different grants. Reuse hits
     across targets. Skip a site after a winner.
   - Give group offsets for j. Use authored position for
     i. Lose a pointer copy. Count copies as hits. Drop
     a key on a miss. Use a local position as global.
     Reset rule steps per pair. Skip the calculation’s
     operand row charge. Trust the claimed decisions.
     Drop a completed source miss in repetition.

Run typecheck, the full private suite and unchanged claims
on Node 24.0.0 and 24.14.0. Compare claim stdout to the
agreed pin byte for byte. Run one heavy job at a time.
Keep changes under `typescript/src` and `typescript/test`.
Stop and report any contradiction in the shared contract.
