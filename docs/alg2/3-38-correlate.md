# 3.38 · Which pointer and grant work together?

**Landed in [PR #330](https://github.com/bombadil-labs/rhizomatic/pull/330) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Can a reader tell why a scope
and a time interval fail to authorize a withdrawal? Can
they trace every successful combination to the grant,
authored occurrence and stores? Which deeper conflict can
a withheld answer hide that a committed omission reveals?

Extend [3.37](3-37-earlier-rows.md) over the source rows
of [3.35](3-35-source-pointers.md) and [3.36](3-36-acquire-pointers.md).
Use [discovery §20](../../vectors/alg2/discovery.md#20-which-pointer-and-grant-work-together)
with [§6](../../vectors/alg2/discovery.md#6-a-grant-must-fit-one-withdrawal),
§§8, 16–19 and [binder scope](../../vectors/alg2/program-bytes.md#binder-scope).
Read [08 §§3–7](../../spec/alg2/08-discovery.md),
[11 §§2–4](../../spec/alg2/11-program-bytes.md#4-correction-rules),
[01 §§1–2](../../spec/alg2/01-values.md), [04 §§2 and 4](../../spec/alg2/04-coverage.md),
[05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload),
[07 §1](../../spec/alg2/07-relations.md#1-relations-and-expressions)
and [10 §2](../../spec/alg2/10-observations.md#local-decisions-and-alternatives).
Keep the earlier contracts except where extended here.

## Check the last correction form

1. Accept ["correlate", A, E, F, predicate] as a Bool
   wherever exists is legal. Use the same relation
   operand and binding rules. For a pair (n,t) take p
   from the value field of a pointers(n) row and g
   from the supplied relation G. E sees {p,pair}, F
   sees g itself and the Bool predicate sees {g,p,pair}.
   These are named records. Require identical E and F
   types. Each argument sees value parameters, has fresh
   locals and reserves enclosing binder names. Forbid
   any of the four forms within any of their argument
   expressions. Keep early deferral for earlier instruction
   operands and deferred expressions where permitted.
2. Resolve direct endpoint selections on row.pair in E
   and the predicate, including in any skipped operand.
   Nothing in F can select an endpoint. Retain one
   snapshot per appearance, one resolved pair type
   before ordinary typing, and the earlier shared limits.
3. Number all four kinds together in tree order. Expose
   correlate as a distinct kind, plus its declaration
   and key type before binding. It requires pointers
   even with empty G, and never sets the matching flag.
   Preserve stops on routes without source inputs.
   Update the site descriptions on `judgeWithSource`
   and `judgmentSite` to cover all four kinds.

## One decision over all combinations

1. Support supplied judgments with a prepared source
   and the 3.36 traversal. Share one pointers(n) read
   across all uses, including ordinary pointer forms and
   other targets. Preserve S order, the endpoint then
   source batch, failed read reuse, blocked pairs,
   conflict priority and the single final row check.
   Each witnessed pair needs its named inputs before
   judgment, even after an earlier winning ignore.
   Queries for the same source still have one use per
   pair. Keep source and incoming evidence separate.
2. After all input checks, run every site in order
   before its outer expression. At this site visit
   every source row i in the prepared Set's typed
   order. Keep all roles and targets. Evaluate E once
   per i per judgment. On the first i of the site's
   first judgment, after that E, evaluate F once per
   G row in input order. Build the stable 3.37 index.
   If that judgment has zero source rows, build it
   anyway, as in [3.6](3-6-match.md) with empty left
   input. Do no key work before the first eligible
   judgment. Share the index only within this site
   and session, including after an empty first use.
3. For each i look up the typed key and run the
   predicate on every row j in the equal group in G
   order. Do this again for repeated keys and a new
   target. Test no other combinations. Every condition
   of one predicate must hold for the same (i,j).
   Keep all hits even after success. The form is true
   iff there is a hit. Preserve ordinary short circuits,
   later tests and first winner as in 3.37. Empty
   source or G gives false. A failed read prevents a
   judgment through that pair.

## Evidence a reader can inspect

- Keep the existing site Bool and numeric witness list.
  For correlate that list gives each source index i
  with at least one hit, once in ascending order. Also
  expose **every (i,j)** in i then j order. A source
  index addresses the prepared Set and j addresses G.
  Neither counts copies in stores or offsets in a group.
- By judgment, test and site expose G, its declaration,
  prepared source and input sizes. By i give the typed
  requested key even on a miss, the whole group of G
  positions including rejects and all hit positions.
  By j give the original g and typed F key even for
  unrequested rows. Allow reading one i without copying
  the lists for any other i.
- Connect each hit through the judgment's source and
  the existing source read to all (demand, local row)
  links and back. Preserve ignored and ineffective
  decisions. No callbacks, scanning other groups,
  verification or evaluation on inspection. Keep
  sealed handles and fresh copies. Preserve 3.37's
  TypeError, RangeError and nullable accessor rules.

## Work and limits

Share 3.37's compiler, grouping, lookup and allowances.
Charge E, F and every predicate, plus the form leaf
only when executed. Share steps, comparison components
and arithmetic units across all sites and pairs. Charge
sorting, grouping and lookup. One site visit per
judgment, one E and lookup per source row, one predicate
run per combination tested, one hit per successful
combination. Count the retained positions and report
temporary work and storage outside the counters.
Preserve earlier charges for rules without correlate.

For one site with n grant rows, q total source row uses
and h hits use the 3.37 comparison bound on n and q
outside expressions. Use O(n + q + h) references and
positions beyond the per-judgment site records and
evaluated keys. Borrow payloads and share equal groups.
A constant key can cost n × q predicate runs. Create
the three-field environments as needed and discard them
after testing. Grow storage only with charged work.
Never allocate the potential product in advance.

## Evidence for merge

1. Derive all §20 bytes, groups, hits and counts before
   calling the witness. Use one plan, both bindings and
   both S orders. Check signed routes, standalone
   judgments, every key, combination, decision, output
   and evidence link. Check both paths from row 3 to
   authored position 2. Arm routes against inspection.
   Cover all §20 variations, including the two changes
   giving two hits for different reasons. Exercise the
   losses in both orders under real and symbolic
   addresses. Check visits, requests, blocked pairs,
   no retries and refusal without partial results.

   | Count | uses | quotes |
   |---|---:|---:|
   | Incoming, endpoint, source demands | 20,0,8 | 20,0,8 |
   | Lookups and verifications of evidence | 56,56 | 56,56 |
   | Candidates, delivered octets | 125,35911 | 125,35911 |
   | Source reads, uses, prepared rows | 4,5,8 | 4,5,8 |
   | Judgments, F evaluations, E lookups | 5,7,10 | 5,7,10 |
   | Predicate runs, hits | 20,5 | 20,2 |
   | Steps | 450 | 430 |
   | Comparison components with landed index | 139 | 135 |

2. Run the delegated withdrawal of §6 on supplied inputs
   for every row with complete inputs. Let u and v
   have Entity octets 75 and 76 hex. Use negates at 0,
   scope u at 1 and the extra pointer at 2 when present,
   all without context.
   Use the stated tuple keys and half-open intervals.
   Trace a role reject, a time reject and a valid hit.
   In the two-grant case t is explicitly admitted for
   both runs. Separately restrict G to u as in [pressure
   test 11](../../spec/alg2/pressure-tests.md#11-can-a-delegate-backdate-a-withdrawal).
   The v pointer then misses. Run the passing v case,
   the unverified author and the missing pointers case
   through signed acquisition too. An empty signer set
   can give ignore while a later site still keeps hits.
3. Mix all four kinds in one test, including a hidden
   correlate and repeated syntax. Require one read and
   one use per pair. Vary a target in E across the two
   uses of c. Check selections on pair in E and in the
   predicate separately, both misleading shapes in F,
   and a later selection fixing an earlier whole-pair
   equality. Test the prior routes' stops. Keep earlier
   tests except obsolete deferrals. Preserve an early
   deferral probe with a two-name operand.
4. Test bad operands and argument types, nesting in both
   directions, capture, shadowing and disjoint binders,
   holes, cycles, single reads and mutation. Check
   forged handles, bad positions, inspection copies,
   host errors, changed bindings, repeated and nested
   calls on one meter. Give an empty input for a wrong
   source. Check zero judgments versus an eligible
   judgment with zero pointers and a later nonempty
   use of that same site.
5. Check 35 occurrences and exact step and component
   ceilings from the table, then stop one short. Derive
   an exact small arithmetic limit split over keys and
   combinations. Check depth through E and the predicate.
   Use a modest constant-key product with all hits and
   again with none. Lower the step limit to stop inside
   the product. Check counts and storage by inspection
   of the code as well as the meter. Bound even faulty
   cases. Keep all earlier demand and delivery limits.
6. Run one named small test alone green on unchanged
   code then red for each fault in a disposable copy.
   Restore from saved copies and compare. Report the
   assertion or exception. Lower private limits on both
   copies where needed.
   - Feed the matching group to correlate. Filter by
     incoming role. Use authored positions as indices.
     Take an offset as j. Count store copies as hits.
   - Stop at the first hit per pointer. Lose a pointer
     with an equal key. Combine facts from different
     combinations. Drop a rejected group member. Lose
     the key of a miss. Reuse hits at another target.
   - Miss a hidden source requirement. Require matching
     for correlate. Skip a site after ignore. Allow a
     failed source as empty. Block on a committed omission.
   - Miss a pair selection in E or in the predicate
     (probe separately). Count a selection in F. Capture
     an outer binder. Permit a nested form in E.
   - Rebuild the index per pair. Skip F on the first
     empty source. Reset steps per pointer. Reset
     arithmetic across predicate runs.

Only typescript/src and typescript/test change. No new
dependency, other witness, archive or live service.
Require typecheck, full private suite and 101 unchanged
claims on Node 24.0.0 and 24.14.0. Bound time and
memory, disable core dumps and use at most four workers.
Follow the branch install safeguards. Use a private
temporary directory and remove only that directory.
Leave earlier instruction outputs, program bytes,
authority, Basis and Replay for later work.
