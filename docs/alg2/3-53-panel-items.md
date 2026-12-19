# 3.53 · Which pair supplied the first result?

**Landed in [PR #365](https://github.com/bombadil-labs/rhizomatic/pull/365) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

At 05 two written requests name the mixed panel. Which item
of each request names Engineering? Two pairs give identical
verdict Sets. Which pair supplied the first List position, and can that
change without changing a single answer byte? Where did the two
blocks come from after the tools closed?

Start with [Replay §§30–31](../../vectors/alg2/replay.md#30-which-pair-supplied-the-first-result)
and §§24–25 and 28–29 there. Read [two tools](../../vectors/alg2/two-tools.md),
[relations §§3–5 and 21](../../vectors/alg2/relations.md) and
[3.52](3-52-collection-items.md) for the existing local links.
Use [01 §1](../../spec/alg2/01-values.md), [05](../../spec/alg2/05-typed-bytes.md),
[07 §§1–4 and 6](../../spec/alg2/07-relations.md),
[09](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md) and
[12](../../spec/alg2/12-result-bytes.md), [13](../../spec/alg2/13-invocations.md),
[14](../../spec/alg2/14-basis.md) and [15](../../spec/alg2/15-replay.md)
for the four levels.

## One expression on one input

Panel already runs and verifies. This change lets the reader
open the local item links that explain it. Support supplied
operations and the same operations in a program and in a
calculation from a received Basis. Keep the original 3.52
entry point, including its refusal of other operation kinds.
Choose additional typed accessors. No new syntax, observation
fields, authority, execution instructions or wire data.

| Root to inspect | Coordinates within a successful run |
|---|---|
| values | Written expression position, including each copy behind a coalesced row. No current row. |
| where | Input position, including a rejected row |
| match, join, supplied attach | Left or right key and position in that role's input. Include misses and right keys nobody looked up. |
| summarize grouping | Position in A, including unrequested keys |
| summarize value | Reducer ordinal in declaration order and position in A. Covers collect, list, sum and mean. |
| summarize order | Reducer ordinal, written term ordinal and position in A. Covers list and first, winners and losers. |

- Use zero-based coordinates. Each query identifies its root
  even when both inputs are one relation or equal syntax
  appears twice. Give the constructor sites in tree order,
  their chapter 11 paths **relative to that expression**,
  kind, reached state and sizes as in 3.52. Recover the typed
  collection and both directions of its item links. A root
  with no constructors has zero sites. A skipped constructor
  has no collection. An evaluated empty one has a collection
  and zero elements.
- Grouping sees each A row. A reducer sees only rows whose
  grouping key occurs in the domain K. For a valid value or
  order coordinate on an unrequested row return null without
  evaluating anything. Validate all coordinates first. In
  summary queries check the A position, then the reducer
  ordinal where applicable, then its kind, then the order
  term position if requested. An empty requested group
  has no A position of its own. Never
  substitute the K ordinal, result position, group offset
  or List position for the A position.
- A count has no value or order. First has no value expression.
  An empty order has no terms. Reject a wrong run, role,
  reducer kind or meter, and forged or proxied handles with
  TypeError. Reject out-of-range or malformed positions with
  RangeError, including a term of an empty order. Preserve
  3.52's RangeError on a link query at a skipped site.
  Return fresh copies of arrays.
- Compose existing row and element links with the selected
  expression. The grouping key and order term explain
  membership and position. The reducer value supplies each
  inner item. Follow the chosen value arm, binders, copies,
  child instances and result ports as in 10 §2. Include every
  producer of a collected value. Do not infer another producer
  from equality. Leave inspection inside call argument and
  correction rule expressions for later. Keep program attach
  and other deferred operations at their existing stops.

## Work and storage

Reuse 3.52's evaluator and item tracing. Open only the checked
root and its own row and bound inputs. Keep holes in sparse
bindings. No host syntax, tables, callbacks, decoding, new
reads or rerunning the operation. Each preparation uses fresh
3.52 allowances and an optional cumulative ExpressionWork.
Count the selected expression's actual executed occurrences,
construction, comparison and arithmetic, including repeated
items. No evaluation of siblings outside that root. Leave
ordinary run and calculation charges unchanged.

A summary may keep one membership mark per A position. Build
it in linear work from the existing groups and requests.
Equivalent bounded indexing is fine. Decide membership in
constant work per query. No scan of a group, re-sort, search
by value, or matrix of A positions by requests, reducers
or terms. Bound preparation by the declarations, selected
expression tree and its own evaluation, including typed
work and 3.52's Set merge. Keep paths shared by prefix.
After preparation read a position in constant work plus the
returned data. Document charges, indexing work and storage
outside the counters. Bound large cases on paper.

## Evidence for merge

Derive the answers first from the shared cases. Use independent
expectations for row order, local links, work and bytes. Record
private compositions and their derivations for the Rust export.

1. Rebuild Panel and both edits. Exercise all 32 reports,
   six items at mask 7, level table and all seven concatenations.
   Derive the positions column again through actual links on
   execution and after byte transport. Check both directions
   for each root and item, including all false predicates,
   both key roles, coalesced requests and every skipped
   reducer. Follow every inner item of line and unique.
   At masks 3 and 6 in variant 0 check the equal Answers
   and trace the different mixed pairs to the offers.
   Verify each report offline. Require its own level and pin.
   Run Answer and Candidates too. Both edits keep both results
   on all masks. Check their changed links and published
   digests. Change one inner Set in line, then remove a
   repeated List position, each alone under fresh addresses.
   Calculation and verification must fail.
2. Rebuild PanelSigned. Check §31's seven holdings, callback
   order, uses, entries, proofs, result bytes and offline
   verification. At 05 trace the grouping key items as well
   as the verdicts to their pairs, mappings, component bodies
   and author proofs. Check both directions of each constructor
   link on execution and on the transported calculation.
   Check whole rows and received entry positions. Test
   both withheld deliveries at 01.
3. Use §30’s other roots. Supply match in both modes and
   attach with a miss, unused right rows and an empty left.
   Use differing input sizes and distinct key expressions, then a self match.
   Include a program match. In a summary inspect a second
   order term, a losing first alternative, a singleton,
   a collect and an ordered list, plus constructors inside
   numeric terms. Mix reducer declaration and field order.
   Open inner elements through a subsequent expansion.
   Repeat a child on different inputs. Include equal unrelated
   values, chosen and skipped arms, an evaluated empty site,
   a local binder and shared syntax. Exercise sparse bindings
   with an absent earlier parameter and a later one used only
   inside a constructor. Check sealed handles, bad coordinates
   including those on an unrequested row, returned copies,
   the old inspection guard and fresh process module loads.
4. At mask 7 fit and cross by one on execution and calculation.
   Four instructions, 21 operand rows (6 + 9 + 0 + 6), 216
   shared result nodes (172 join and 44 summary) and 213
   occurrences fit. The values result has 15 nodes on its
   own. Board takes 11 type nodes and 33 payload nodes,
   including both copies of D in line. Pin inspection cost
   on a reused meter, independent of run and calculation.

   | Root | Occurrences per preparation | Preparations in one complete visit |
   |---|---:|---:|
   | Left and right join keys | 5 and 3 | 3 each |
   | Predicate | 10 | 9 |
   | Panels | 4, 4, 4, 3 in written order | 1 each |
   | Grouping | 7 | 3 |
   | Unique value, line value and line order | 7 each | 3 each |

   Variants 1, 2 and 3 take 163, 181 and 135 occurrences.
   A null result adds zero. Supply A with one row (key =
   true) and group by row.key. Collect a List of two copies
   of a 32,768-element List(Bool) parameter. An empty domain
   runs just the two grouping occurrences. Requesting true
   needs 65,542 nodes for the List and stops on the second
   item after five occurrences in all. Check fresh
   allowances on repeated preparations after a full operation,
   with no new work on later link queries. Exercise a large
   group and many small groups. Count or probe row visits
   so a scan that does no typed comparison is visible.
5. Apply named single faults in a disposable copy. Run the
   named test alone green, then alone red for the intended
   reason. Restore saved bytes and compare after each.
   Report survivors, earlier stops and approximations.
   - Inspect the first values contributor only. Confuse
     expression and output position. Skip rejected rows.
     Use the left key on the right. Use left size for right.
     Skip an unrequested right key.
   - Drop unrequested grouping keys. Evaluate an unrequested
     value or order (one fault each). Use a group offset
     as an input. Use the domain position as the A position
     in the mixed group. Use field order as reducer order. Use the
     first order term throughout. Skip losing rows. Return
     the order expression for the value. Drop a collect
     contributor. Ignore the line permutation.
   - Alias equal sibling sites. Reuse a previous child's
     trace. Compact sparse bindings. Trace both arms.
     Accept a forged handle. Skip term validation on
     an unrequested row.
   - Run every sibling expression. Scan the group per query.
     Charge no work for inspection. Carry an exhausted
     allowance across preparations. Trust a changed line.

Change only `typescript/src` and `typescript/test`. Run typecheck,
the full private suite and all 101 unchanged claims against
the pin on Node 24.0.0 and 24.14.0. Compare stdout byte for
byte. Use NODE_OPTIONS for worker heap limits and one heavy
job at a time. Stop and report any shared contract conflict.
