# 3.23 · Who supplied each row of a strict read?

**Landed in [PR #315](https://github.com/bombadil-labs/rhizomatic/pull/315) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. A second store acquires a copy of
a withdrawal. The read result stays fixed. Can a reader
identify both contributions, find every completed miss and
tell when an apparently complete union must refuse?

Assemble one [strict read](../../spec/alg2/04-coverage.md#strict-read)
from the compared demands for that operation. Read
[04 §§1–5](../../spec/alg2/04-coverage.md),
[01 §§1–2](../../spec/alg2/01-values.md),
[02](../../spec/alg2/02-assertion-bytes.md),
[03 §§1 and 4](../../spec/alg2/03-proofs.md),
[05](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md),
[08 §§1 and 5](../../spec/alg2/08-discovery.md),
[09 §§1–2](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md#requests-and-evidence),
[13 §2](../../spec/alg2/13-invocations.md#2-source-choices)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Use [coverage §§1–10](../../vectors/alg2/coverage.md),
[receipts](../../vectors/alg2/receipts.md),
[proofs](../../vectors/alg2/proofs.md),
[typed bytes](../../vectors/alg2/typed-bytes.md),
[Basis §§2–3](../../vectors/alg2/basis.md#2-a-strict-read-and-a-probe)
and [handoff §§1–2](../../vectors/alg2/handoff.md).

## One read, in order

1. Use the inputs and caller premises of [3.22](3-22-probe.md).
   Take a fixed index, checked key relation K, the distinct
   names in one flattened slot and a genuine passed
   [3.20 comparison](3-20-demands.md) for exactly this read.
   An optional DemandsWork meter can be shared. The caller
   has established permissions including any batch access,
   pins, binding and the common clock across columns. The
   caller assigns each demand to its name. Equal coordinates
   can conceal a swap. No acquisition or evidence supplied
   separately to this helper.
2. Share the checks for the two operations. Check genuine
   handles and meter, index and exact key Set type, names,
   product, count and positions in that order. Keep the
   3.22 input rules, including single reads, distinct Text
   names and both local limits of 1,024. For k keys and c
   names, require exactly k × c **strict** positions. In
   increasing demand order require at i × c + j the index
   and exact typed key i, with the first scope of column j
   fixed through the effective time. A probe fails this
   interface even if complete. Misuse throws TypeError.
3. Run [3.21](3-21-implied.md) once over the whole comparison
   before merging or sizing any result rows. A Demands
   handle alone cannot show this check ran. On a provable
   omission return only `{ok:false, reason:"incomplete"}`.
   Include the case where another response supplies every
   omitted row. No partial run. An earlier 3.20 refusal
   already ends the attempt with its own reason. Do not
   reclassify it or reconstruct a comparison from successes.
4. For each key in K order take the union of its c checked
   [individual responses](3-19-response.md). Return an
   ordinary checked Set of {key, value}, ordered and
   distinct by whole typed row. Use the existing response
   schema of that index and exact key type, even when K
   has no rows. Empty K and one empty-record key for all
   can yield the same bytes and different demands.
5. On success return a sealed run retaining the index,
   K, names in slot order, comparison and result. Keep a
   direct half-open result range per key, empty at the
   current insertion position for a key with no rows.
   Allow access by key and slot position to the original
   demand and its response size, zero included. A reader
   can enumerate completed misses without scanning result
   rows. Keep all uses even at equal q under two names.
6. For each result position expose the full group of
   (demand position, row position in that response) in
   ascending demand order. Every received row occurs
   exactly once across groups. Permit following each pair
   through the original decision to the exact question,
   commitment, receipts, silence, pins, proofs and
   [row evidence](3-19-response.md). No copies of a proof
   in the index may collapse by signer alone. Preserve
   positions of repeated identical pointers. Keep the Set
   usable by project and other checked operations.

## Work and ownership

- Share the existing schema and ordering rules. Keep
  inspection separate from construction. No revalidation
  of payloads or fractions, serialization, decoding,
  new hashes, proof checks or lookups. Use checked Sets
  directly. Avoid copying a complete response per row.
  A lower-level exported constructor must independently
  preserve Value invariants and limits, even on direct
  calls. Ensure strict order between nonempty key ranges
  as well as within each range. Count any extra boundary
  comparisons separately from the merge. No private states
  or unchecked constructor access.
- Each response is already ordered and unique. Across
  different keys the order is known. Within one key merge
  its sorted sequences, retaining ties in slot order. A
  balanced merge of adjacent runs of components can combine
  ties as it goes. Another bounded approach is fine.
  Compare by chapter 01, never by digest or encoded order.
  Keep existing Number comparison limits. Do not build a
  new Set from raw copies of the received payloads.
- Let s count received rows across all positions, u count
  distinct result rows. Beyond the shared 3.22 checks and
  3.21 work, allow O(k × c + s log(c+1)) work in whole
  rows and O(k × c + s) scratch positions. Retain O(c +
  k × c + s + u) positions in addition to the handles.
  No scan of all components per output row, repeated linear
  search for links or growing copies of a long tie group.
  Charge the underlying comparisons. Account separately
  for variable size fields. The 3.20 octet limit already bounds s.
- Keep the 65,536 combined node limit. Charge the exact
  result type once, one Set payload node and the expanded
  size of each distinct row once. Charge shared keys per
  emitted appearance. Check room before admitting each
  distinct row to the result. Reuse cached sizes correctly.
  Never reject just because all response sizes added
  together exceed the ceiling. Host errors and local
  ExecutionLimit stops escape with no run.
- Count received rows, whole row comparisons in the merge,
  output rows, result nodes, contributor pairs and misses
  by counters or probes. Report retained storage including
  name references, ranges and groups, and costs outside
  these counts. Keep earlier APIs and counter meanings.
  Give direct access to a range, demand or group, with
  copying proportional to the answer requested. Inspection
  gives fresh copies or immutable handles. Bad positions
  throw RangeError. Forged handles throw TypeError.

## Evidence for merge

1. Derive the 11 lengths and hashes in
   [coverage §10](../../vectors/alg2/coverage.md#10-who-supplied-the-same-row)
   independently. Use genuine signed evidence and 3.20
   throughout. Check all rows, groups, ranges, misses and
   projections. Repeat with the slot reversed and the
   demands rearranged. Deliver permuted and repeated
   keys. Compare the evidence at the same position
   before and after Zed loses P.
2. At Withdraw use the six questions and signed evidence
   in the file. Require 12 lookups, 12 verifications,
   six response decodes and 7,002 charged octets. Keep
   those counts fixed during assembly. Require ranges
   [0,1), [1,1), [1,1) and 23 nodes. At Copy require
   [0,1), [1,1), [1,2) and 33 nodes. At Start require
   13 nodes. Compare missing with explicit empty at
   questions 16 and 17. Check an unavailable report
   and a lost observation proof. Each fails in strict
   mode before assembly. A valid probe for unavailable
   still works.
3. For the inconsistent proofs and missing pointers in
   §10 require 3.20 to pass before testing the read.
   Check that refusal does no merge work. Also use the
   single partial pointers response for B in §6. Test all
   seven indexes and all incoming shapes with empty and
   nonempty keys. Include both versions at the location
   of §8 across sources. Split the §6
   author and all answers between sources in reverse
   result order. Keep both attached keys in a body
   read at B and A. Use both zero keys and one empty
   record with all misses. Reuse one result and one row
   in a constructor against equal rebuilt values.
4. Pin failure order for both helpers with a names proxy
   that throws on access. A forged handle or meter and
   a wrong index or schema must fail before touching it.
   Otherwise propagate its exception. Test wrong mode,
   short and extra comparisons, swapped keys, changed
   revision and cutoff within a column, hostile arrays,
   bad positions, mutated inspection copies and a reused
   meter. Arm lookups to throw after comparison. Repeat
   the [3.19](3-19-response.md) body read with widths
   1,023 and 1,025. Assembly still succeeds on the meter
   whose fraction allowance the body and Header spent.
5. Ask incoming at Target(Entity 41 hex) alone. Give each
   of two sources one body by K with absent times and
   3,640 pointers to that target. Use role x throughout
   one and y throughout the other. In each, positions
   0 and 1 have context Some("c"), all others None.
   Both responses fit. The union has 12 fixed nodes
   and 7,280 rows of nine nodes plus four Some payloads.
   Require exactly 65,536. Give position 2 in the second
   body that context too, rebuild its evidence and stop
   at 65,537. Repeat the fitting case with a third name
   supplying the first response again. Require 10,920
   contributor pairs and the same 65,536 nodes.
6. For the same incoming key use 16 distinct components.
   Each has one such body with 16 pointers, no contexts
   and a different nonempty role per body. The 256 rows
   interleave by position then Ref. Require at most
   1,024 whole row comparisons in the merge and check
   every link. Also use 16 copies of one response.
   Expect 16 groups of 16 in slot order.
7. Show small named failures for skipping 3.21, checking
   only within each response, accepting a probe, losing
   a completed miss, concatenating components, retaining
   just one contributor, ordering ties by component name,
   using a union position for a local row, collapsing
   proofs by signer, merging equal pointers at different
   positions, charging duplicate rows twice, forgetting
   a repeated key in sizing and revalidating the spent
   fraction. For sizing use small exact node counts.
   For each mutation run one named test alone first on
   unchanged source and then on a disposable mutated
   copy. Restore from a saved copy and compare after each.
   Keep inputs safe with guards removed, core dumps off,
   time and heap limits and at most four workers. Follow
   branch npm safeguards. Run the private typecheck,
   suite and unchanged 101 claims on Node 24.0.0 and
   24.14.0.

Only typescript/src and typescript/test change. Reuse the
hand fixtures. No new dependency, service, archive, other
witness or live account. Defer acquisition, slot binding,
program checks and sites, recursive closure, cross-instruction
comparison, Basis and Replay. This is one fixed read.
Document that a later instruction can still expose a
contradiction under chapter 04 §4. Discovery must still
explore individual successes on other branches even
when a whole read would refuse.
