# 3.61 · Which routes still reach the result?

**Agreed next slice** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

A change can reach d by two routes. How does a reader
know one disappeared when d remains in the answer? Does
an edge back to a seed count? Can the reader tell two
citations for one edge from two selections of one citation
when both stores are closed?

Start with [Replay §§46–47](../../vectors/alg2/replay.md#46-which-routes-still-reach-the-result),
§§39 and 43, [relations §§7–8](../../vectors/alg2/relations.md#7-walk-only-the-given-edges)
and [discovery §§2 and 8](../../vectors/alg2/discovery.md).
Read [01 §1](../../spec/alg2/01-values.md),
[04 §§1–4](../../spec/alg2/04-coverage.md),
[05 §2](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md),
[07 §§1, 5 and 6](../../spec/alg2/07-relations.md),
[09](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md) and
[12](../../spec/alg2/12-result-bytes.md) through
[15](../../spec/alg2/15-replay.md).

## Follow supplied edges

1. Accept exactly `["walk", K, A]` as a supplied operation and
   in programs. Use [3.59](3-59-union.md) for arity, both
   relation operands in order, names, bindings, sites and
   demand. K must have exactly the named field vertex of T.
   A must have exactly from and to, each of that same T.
   Require full structural equality, even for empty relations
   and idle code. T can itself be any legal field type.
   Infer K's Set type. One rows port, no expression spans,
   keys, modes or hidden value reads.
2. Demand both operands even with no seeds. Resolve repeated
   program instances separately. Apply one evaluator to
   supplied relations, execution and calculation from a
   received Basis. Compare whole vertices by chapter 01.
   Return the least closed superset in typed order. Keep
   isolated seeds. Process a vertex once however many
   sources reach it. A self loop and a reachable cycle
   close normally. Never infer a path between a Ref and
   an Occurrence. No read, standing test or correction
   takes place inside the operation.
3. Expose the result as an ordinary checked Set usable
   downstream. Document widened operation and link types
   and new meter fields. Check consumers and report a trial
   break before widening scope. Keep discover, probe,
   batch and all deferred.
   No change to public limits, wire items, authority or claims.

## What a reader can follow

Use the existing operation run with both bound inputs and
complete results, even on empty. Give the same inspection
on the actual execution instance and the calculated instance.
Choose names consistent with the other relation operations.

- From a seed position recover the result position. From a
  result position recover its seed position if any **and**
  every incoming supplied edge whose source was reached.
  Keep those edge positions in increasing input order.
- From an edge position give both source and destination
  result positions when its source was reached. Otherwise
  report no contribution, even if the destination occurs
  in the result. Keep access to the input row either way.
  Supply the bulk links convention too.
- Use positions in the corresponding retained relation.
  A single position lookup takes constant work. Returning
  an incoming list takes at most constant work plus its
  length. Preserve all links at cycles without unfolding
  paths. Include earlier projection and union contributors
  via the existing operand and call links. Never ascribe a
  supplied edge to an equal signed one by value alone.
- Keep existing brand, copy and error conventions. Refuse
  inappropriate expression inspection. A reader must be
  able to query one vertex without recalculating reachability
  or copying the full graph.

## Work and limits

- Apply [3.5](3-5-filter-project.md) check, binding and
  value limits. Count structural type visits on both endpoint
  checks, including identical references. The operation
  executes zero expression occurrences. Charge the m seed
  rows and n edge rows before the operation on both paths,
  including empty results, repeated calls and sparse roots.
- Index the vertex values of type T once, taking them
  from seeds and both endpoints. With N = m + 2n, use
  O(N log(N+1)) whole vertex comparisons and O(N) extra
  positions and references. Count every typed comparison
  including index construction, grouping and final ordering
  under one fresh 1,048,576 component allowance per operation.
  Keep existing octet, width and Number guards. Never order
  by encoded bytes or rely on object identity.
  Long common prefixes in compound vertices may exhaust
  this allowance even on modest inputs. Record comparison
  counts and crossings as local to the chosen algorithm.
  Keep them separate from the expected rows, visits and
  expanded sizes for the later Rust export.
- One possible design assigns integer ids in typed order to
  seeds, sources and destinations together. Build outgoing
  ranges by source. Mark on enqueue and use an iterative
  queue. Emit results by id and fill incoming ranges in
  edge order. Other designs with the same bounds are fine.
  Apart from indexing, typed comparisons, checking, binding
  and requested copies or serialization, take linear work.
  No scan of the edge input per vertex, recursion by path
  length, path enumeration or pair matrix.
- Count actual traversal visits separately from indexing
  and link assembly. On success one visit per reached vertex
  and one per edge from a reached source, even when adding
  nothing. Expose the counts on the existing work meters.
  Bound and document indexing, retained positions and other
  storage outside these counts. Distinguish the complete
  edge operand from the contributing subset.
- Charge the full expanded output against 65,536 nodes,
  including schema, Set and a record and complete vertex
  payload per result. Size the output only once traversal
  completes. A stop then reports every visit. Check stored
  sizes before forming the result rows. Stop with
  ExecutionLimit and no partial run or links. As for
  union, use no shared result nodes.
  Each result has a distinct seed or destination to pay
  for it and can share the vertex payload. There are at
  most m+n results. Keep the operand charges across calls.

## Evidence for merge

Derive expectations before running the witness. Record
private compositions and derivations for the isolated Rust
export. Rebuild both programs by hand and compare pins and
bytes. In each section check the example items, level table
and every column. Run actual Answer and Candidates and check
projections. Verify each success offline and each example
level only at its own level. Check the changes under fresh
digests and distinguish calculation from verification.
Where a later comparison could reject the same report,
show which check decided.

1. **Reach.** Run all 512 cases of §46. Rebuild Positions
   independently, from the run and from the transported
   Basis. Compare actual rows, all seed and edge links in
   both directions and incoming lists. Check the totals
   and every change, including equal results with different
   seed support. No store callback. Include reversed delivery
   and a duplicate edge before Set formation.
2. **ReachCite.** Run all 25 cases of §47. Use the exact
   imports. Repeat the link checks through follow on both
   paths. Rebuild the extra Positions groups via given,
   arcs and picked. At (0,1) start at d, follow both routes
   back to F and locate the edge into F. Follow F → A
   through the projection and union producers, selected
   ports, Pointed decisions, component uses, shared entries,
   signed responses, observations and receipts to the two
   authored positions in a. Compare bytes. Repeat with
   (0,0), (0,4), (2,3) and the extra copy. Check call order,
   exact callbacks, missing deliveries and the empty-seed
   control. No request comes from walk.
3. **Other forms.** Check the static edits standalone and
   resolved, through import with prefix and before any
   source access. Exercise the valid idle controls. Use
   relations §7 and the supplied graphs of discovery §2,
   including the cycle, with no discovery implementation.
   The walk includes f. Compare the other vertices with
   the dependents column after setting the seed aside.
   Include a self loop, two seeds reaching the same vertex,
   typed order against encoded order, distinct compound
   vertices sharing one field, None and Some, and a walk
   feeding a second walk. Call the same child twice with
   different seeds and alternate queries. Include an unused
   value parameter, two ports from one call, empty inputs,
   copies, wrong kinds, forged handles, position errors and
   fresh processes loading each changed module first.
4. **Work.** Check supplied operations where applicable
   and both execution and offline calculation. Derive and
   check the last completed work on each stop.
   - Reach (1,127) charges 8 operand rows, 5 vertex and
     6 edge visits and 14 output nodes (3 type, one Set,
     5 × 2). At 7 operand rows stop before traversal.
     At (0,127) charge 7 rows, no visits and 4 nodes.
     Fit both with zero occurrence and shared node room.
   - For the two calls use Reach with masks (1,127)
     and (3,127). Pass two seed parameters and the same
     edges to both. Select and export both reached ports
     under distinct labels. No other instructions. Charge
     8 argument and 8 child rows per call. Fit at 32 and
     stop at 31 before the second traversal. Check that
     the first contributes 5 and 6 visits, the second
     6 and 7. Repeat with fresh room on the same meter.
   - ReachCite (0,1) costs 37 rows. Count one to Cite,
     12 through Pointed, two for Cite's union, two for
     arcs, 5 + 1 for given, then 7 each to and in Reach.
     Count 3 argument occurrences to Cite, 92 inside it
     and 2 × 8 for arcs (record, three for from, four
     for to). Fit at 111. At 110 stop before the final
     row expression occurrence in arcs on its second
     witness. Neither given nor follow runs. At 36
     operand rows stop in Reach before traversal. The
     idle Cite projection costs nothing.
   - For T = List(Bool), seed the empty list and a list
     of 32,765 false values. Supply just the edge from
     empty to 32,760 true values. Count 4 type nodes,
     one Set and 3 × 2 record and list wrappers, plus
     65,525 elements. Fit exactly and add one true to
     cross. Use supplied values here. Bound larger cases
     on paper. Exercise a comparison crossing in indexing
     with a hand-derived count for the chosen algorithm.
     A private lowered component cap for that check is
     fine. Keep the default and public API unchanged.
   - Under the default Node stack use supplied Text
     vertices v00000 through v21843 in a chain, from
     each to its successor. Seed just v00000. Reach all
     21,844 vertices and visit all 21,843 edges without
     recursion. The edge Set takes 4 type nodes, one Set
     node and 3 per edge, 65,534 in all. Separately add
     v21843 → v21844 and check that makeValue throws
     ExecutionLimit during input construction.
   - Reuse that chain. Add 10,922 distinct isolated seeds
     w00000 through w10921. Complete the traversal. The
     result takes exactly 65,536 nodes (4 + 2 × 32,766).
     Add w10922 as well. Visit 32,767 vertices and 21,843
     edges, then stop with ExecutionLimit at output sizing.
     Use the supplied operation for these large cases.
     Check on paper that indexing fits. For example, at
     most 54,610 scalar positions sorted by balanced merge
     and grouped by adjacent comparison take at most
     54,610 × 16 + 54,609 = 928,369 components.
   - Include a branching graph with repeated convergence
     and a disconnected component. Count index and
     traversal work separately.
     Probe actual table accesses or loop visits so an
     extra scan without typed comparisons is visible.
     Include repeated single-position queries.
5. **Single faults.** Run each named test alone green,
   then red with one fault in a disposable copy. Restore
   from saved bytes and compare. Report earlier stops,
   approximations and survivors.
   - Admit a fourth operand, a value operand, an extra
     field or unequal endpoint types. Skip an idle fault.
     Lose edge demand with empty seeds.
   - Return discovery order, lose an isolated seed, reverse
     the direction, ignore part of the vertex, confuse F
     and O, include a disconnected cycle, refuse a reachable
     cycle, drop a back edge or keep just the first incoming
     edge. Include an edge solely by destination. Use an
     index id as a result position.
   - Merge the two Pointed roles, lose the second authored
     position, give an extra edge a signed producer, reuse
     the first child's links or trust an edited reached
     output. Accept one missing component on empty seeds.
   - Omit edge operand charges separately on execution and
     calculation. Reset row room at a call. Recurse along
     the path. Run that fault on the long chain with the
     default stack. Probe a scan of every edge per reached
     vertex or per incoming query on a small graph.
     Skip charging index comparisons. Charge only the
     first vertex payload.

Change only typescript/src and typescript/test. Use Node
24.0.0 and 24.14.0 for typecheck, the full private suite with
the spec reporter and the 101 unchanged claims against the
pin. Compare stdout byte for byte. Use NODE_OPTIONS for
worker heap limits, at most four workers, one heavy job at
a time. Stop and report a shared contract conflict.
