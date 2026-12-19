# 3.55 · Which check failed?

**Landed in [PR #368](https://github.com/bombadil-labs/rhizomatic/pull/368) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

Two grants for c both give {false,true} at c → b. Which
condition failed for each? Why can one of those same grants
support c → a? Why did a predicate still run when
the Set containing its existence test never ran?

Start with [Replay §§34–35](../../vectors/alg2/replay.md#34-which-check-failed)
and §§22–23 there, [discovery §§19–20](../../vectors/alg2/discovery.md#19-which-earlier-rows-support-this-decision)
and §§8, 16 and 18 there. Read [07 §1](../../spec/alg2/07-relations.md),
[08 §§3–6](../../spec/alg2/08-discovery.md),
[09 §§4–5](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§2–4](../../spec/alg2/11-program-bytes.md)
and [12](../../spec/alg2/12-result-bytes.md) through
[15](../../spec/alg2/15-replay.md). Carry the item links of
[3.52](3-52-collection-items.md), [3.53](3-53-panel-items.md)
and [3.54](3-54-call-items.md) through the judgments of
[3.48](3-48-program-grants.md) and [3.49](3-49-program-correlate.md).
Keep all earlier behavior, limits, checks and bytes.

## Select one evaluation

Start from a decision. On execution use its RuleJudgment,
also available for supplied judgments. On a successful
Basis calculation use the correction and pair in the
numbering of calculationPair. Expose typed inspection on
both paths. Keep the checked expression and its environment
private. Choose the names and document the coordinates,
errors, storage and any widened public types.

1. Identify a test by position. For its outer expression
   treat the four special forms as Bool leaves. Use the
   stored outcomes of the sites, including in a test after
   the winner. A site's outcome is whether it has any hit.
   Do not revisit its rows. The outer expression still
   follows its usual choice of arms.
2. Separately name a site by its position among **all**
   four kinds in that test in tree order. Open one of
   the following roots, with the same row it actually saw.
   Coordinates count from zero. Use each existing row
   order, even when the same pointer has several positions.

   | Form | E | F | Predicate |
   |---|---|---|---|
   | matching | — | — | incoming member m |
   | pointer | — | — | source union row i |
   | exists | pair | grant j | grant j in the pair's group |
   | correlate | source union row i | grant j | i and grant j in i's group |

   Here grant means any earlier operand row. Always use
   its full relation position j. E and F are separate
   roots. Keep E on a miss. F belongs to the site's one
   index in this correction instance. It can be opened
   through any judgment using that index, even for rows
   no key requested or when the source was empty. No
   judgment means no such inspection.
3. Validate the handle and optional ExpressionWork meter,
   then the correction and pair where applicable, test,
   site, compatible root and coordinates in the table's
   order. Use TypeError for a wrong kind, role, arity or
   handle and RangeError for an invalid position. Check
   both i and j before deciding membership. For an
   in-range j outside the equal group return null without
   evaluation or charge. A predicate that ran and rejected
   its input opens normally. A matching or pointer predicate
   ran on every row of its own domain.
4. Return the sealed ItemInspection or an equally guarded
   view with the same accessors. Name the selected root
   and its coordinates. Use paths relative to that root.
   Keep all constructor sites in tree order, including
   nested and equal siblings, with reached status, collection
   and both directions of every item link. Preserve the
   distinction between a skipped arm, an empty collection,
   a root with zero sites and a predicate outside the group.
   Retain fresh copies and the 3.52 guards.
5. Use the actual pair, member or source, grant and value
   bindings of this instance, including resolved endpoint
   fields and sparse root bindings. On calculation use the
   received inputs. Continue through existing contributor,
   source, operand and call links. Equal values at other
   positions add no links. Keep this a local explanation.
   Add no rule forms, endpoint demands, verification path
   or wire fields.

## Work and storage

Prepare one root by one bounded evaluation. Give it fresh
rule allowances for steps, comparison components and
arithmetic, with Set comparisons on the same component
allowance as ordinary comparisons. Charge the inspection
meter alone for the work performed. Preserve the original
run and calculation charges. Reading the prepared links
runs nothing. No host calls, decoding, standing calculation,
other judgments, index construction or sibling evaluation
during preparation.

Bound preparation by the selected tree, its own evaluation
and the bound declarations. Allow the site's group number
for each grant position to be recorded once while building
the index. Decide membership in constant work. Reuse the
existing links to the selected member, source row and grant.
Never scan a group, hit array, operand or other pairs to
find them. Keep any additional persistent storage linear
in sites, indexed rows and existing judgments and their
inputs. No new trace or table per tested combination.
Document storage outside the meters. Keep large products
on paper.

## Evidence for merge

Derive expectations before running the witness. Record
private control derivations for the Rust export.

1. Rebuild Reasons and the edit. Check all 128 reports,
   all §35 columns, §23's unchanged output columns, the
   full examples and the level table. Compare actual
   Answer and Candidates runs too. Verify after transport
   with the original routes closed. Reject a different
   level or pin. Rebuild the positions stream from actual
   links on both execution and calculation. Check each
   root, constructor path, collection and both directions
   of its links, including the two tests, every key, each
   predicate reject and all in-range nonmembers.
2. In the full example start at each decisions row.
   Assert the hop to the pair and its test and site before
   using an inspection. For c → b and c → a follow the
   false and true items to the actual condition, source
   row and grant. Check the operand appearance even though
   C and X read equal relations. For a → f follow the
   incoming and source copies back to both component
   entries and their signed evidence. Use the edited
   condition order, the switch to quotes and §34's two
   edited Bases. From the original full case withhold
   L's pointers(a) at entry 12 and L's completed miss
   for pointers(b) at entry 10 separately. Require failed
   verification and a fresh incomplete at instructions[0].
3. Exercise a supplied judgment and the two program paths.
   Include a resolved endpoint field, a local case binder,
   equal sibling sites, an ignored pair, a missed lookup,
   empty source and grants separately, an earlier hole in
   the value bindings and one child called with different
   grants. Alternate queries on the two instances. Use §34's
   control that chooses the other arm of test 1. Require its Set
   to reflect all three actual site results, including
   mixed results. For the full case under uses and K,
   c → b gives [true,true,false] and c → a gives three
   true items even after test 0 won. Check the changed
   decisions, standing, causes and request table in §34.
   Cover malformed coordinates, forged and proxied handles,
   direct imports, copies and each changed module loaded first.
4. Fit and stop one below on execution and calculation for
   the full case. Expect 17 operand rows (1 + 2 + 7 + 7)
   and 1,158 rule steps. Count two indexes, 14 F keys,
   15 lookups and 45 predicate runs. Use the following
   counts for either role and either order of conditions.
   Inspect every root once, including F only once per
   indexed row and site. Check each charge and the 1,158
   total on a reused meter on each path.

   | Root | Evaluations | Occurrences each |
   |---|---:|---:|
   | Outer test 0, outer test 1 | 5 each | 5 |
   | C E, C F | 10, 7 | 5, 4 |
   | X E, X F | 5, 7 | 3, 3 |
   | C predicate | 20 | 28 |
   | M predicate, P predicate | 7, 10 | 18 |
   | X predicate | 8 | 16 |

   The four checks of C cost 7 + 7 + 5 + 5. The Set,
   literal, membership and negation add four. For M and
   P the two checks cost 5 + 9. At test 1 count if, no,
   member, yes and the empty Set. The three hidden forms
   have separate work even though their leaves are skipped.

   On a small input guard the actual row reads on hits
   and nonmembers, independently of work counters. Include
   aliases through bound Values, retained groups and hits.
   Prove the guard trips on intentional reads. Test fresh
   allowances on repeated preparations with substantial
   comparison work. Use the smallest safe crossing. Report
   what each guard sees and misses.
5. Probe these single faults in disposable copies. Run
   each named test alone green, then red for the intended
   reason. Restore saved bytes and compare after each.
   Report all survivors, earlier stops and approximations.
   - Use the winner for every test. Use site zero's Bool
     for every leaf. Skip predicates in an unchosen arm.
     Skip sites after a winner. Open both arms. Treat
     the reached empty Set as skipped.
   - Use source rows for matching. Use incoming members
     for pointer. Use authored position as i. Use a group
     offset as j. Use the wrong operand appearance. Reuse
     c → a's pair at c → b. Reuse the first child index.
     Compact sparse bindings.
   - Suppress E on a miss. Suppress F on an unused row.
     Inspect hits only. Evaluate a predicate outside the
     group. Return null on a miss before checking j.
     Accept a forged meter on a nonmember. Accept a
     forged judgment or calculation.
   - Lose a producer of true. Cache by equal Set value.
     Read the original pointer after a Basis edit. Run
     a sibling predicate. Scan a group per query. Scan
     the grant input. Charge no inspection work. Carry
     an exhausted allowance to the next preparation.

Change only `typescript/src` and `typescript/test`. Run typecheck,
the full private suite and all 101 unchanged claims against
the pin on Node 24.0.0 and 24.14.0. Compare stdout byte for
byte. Use NODE_OPTIONS for worker heap limits and one heavy
job at a time. Stop and report any shared contract conflict.
