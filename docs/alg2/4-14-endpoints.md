# 4.14 · Which proof changed the withdrawal?

**Landed in [PR #353](https://github.com/bombadil-labs/rhizomatic/pull/353) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Why can the archive supply the only proof row for n even
when it reports no body for n? Which change makes both
incoming questions at n disappear? When one signer has
two proofs and one proof has two copies, which rows
explain the decision?

Extend [4.13](4-13-incoming.md) through **correct** rules
that use endpoint fields. Reproduce the full lab handoff
and tool examples on their supplied rows. Work from
[Basis §§25–27](../../vectors/alg2/basis.md#25-which-change-makes-the-archive-question-disappear).
Read [14 §§1–3](../../spec/alg2/14-basis.md),
[08 §§1 and 3–7](../../spec/alg2/08-discovery.md),
[11 §§1–4](../../spec/alg2/11-program-bytes.md),
[09 §§4–5](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[04 §2](../../spec/alg2/04-coverage.md#2-the-exact-question),
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison)
and [05](../../spec/alg2/05-typed-bytes.md). Keep the
previous contracts except where extended below.

## What the recipient can decide

1. Use the same entry, inputs, meter, sealed success and
   single negative answer. Keep permission as a premise.
   [4.11](4-11-basis-inputs.md) already checked attached
   keys, indexed fields and a single Header per Ref
   across the table. Calculate on every supplied strict
   row admitted there. An absent entry fails immediately
   when asked. Leave extras until the end, before comparing
   both results. Keep cycle and local stops as in 4.13.
2. In the scan before execution keep Unimplemented on
   a marked correction with a **source pointer test**,
   including when it also selects endpoint fields, even
   under a winning constant or with no seeds. Skip idle
   corrections. An ordinary pointers read and a matching
   occurrence test remain in scope. Leave exists and
   correlate at the existing program boundary.
3. Use the checked pair type of 11 §4. Each pair needs
   exactly the selected fields anywhere in the rule,
   including in hidden arms, later tests and matching
   predicates, even without a hit. A same-named field on
   a constructed record adds nothing. Supply the whole
   resolved pair to all tests, including the pair inside
   each matching environment. Preserve sparse root bindings,
   full child arguments, all test outcomes, hits and the
   first winner. Include ignored and ineffective pairs.
4. No signature check, proof decoding, body inference,
   coverage, authority or consistency test. An impossible
   Header, an opaque proof and a completed body miss in
   the very component returning that proof are possible
   here. No new route to a validated response, judgment,
   rule binding or run through inspection or direct helper
   imports. Keep the authorized runner and its checks.

## At a visit

Take incoming uses and group rows as in 4.13. Keep the
following order for this private witness so the first
missing use and the work before a local stop are testable.
It adds no traversal order to Basis equality.

1. Finish the visit's incoming lookups and grouping first.
   In first source encounter order take each pair n → t.
   Process its selected fields in the order below, skipping
   absent fields. Finish this pair's reads, assembly,
   judgment and offer of an admitted source before taking
   the next pair. An already reached source still needs
   the decision. If no pair exists, ask no endpoint question.

   | Field | Slot | Strict question | Value |
   |---|---|---|---|
   | sourceHeader | H | body(n) | Option(Header) |
   | sourceSigners | P | proof(n) | Set(Key) |
   | targetHeader | H | body(t) | Option(Header) |
   | targetSigners | P | proof(t) | Set(Key) |

2. Within this one executed correction, share a read by
   (index, Ref), even across visits, opposite endpoints
   or a self-pair. H and P are fixed here. Record every
   field use. Only the first needs component lookups.
   Number endpoint reads from zero per correction on first
   use. A new correction starts over. An ordinary read,
   another correction or a sibling call can share the
   table entry but takes its own component uses.
3. A fresh read takes one use per slot position in order,
   including misses and names with equal coordinates. Use
   the exact embedded {ref Ref} key pair and table index
   of [4.12](4-12-calculation.md). Reserve the whole width
   first. Charge and look up each component successively.
   After all are present form the typed one-key response
   union and project once. Merge only equal whole rows.
   Keep every contributing component and local row.
4. A complete body miss gives None, an identical Header
   from several components one Some. Keep the full Header.
   For proof, form a Set of distinct signer **fields**,
   ordered by unsigned key octets. A complete miss gives
   the empty Set. Preserve the entire Proof rows in their
   own typed order, even rows with the same signer.
   In §26 the order K,J,K comes from opaque Bytes. The
   [3.33](3-33-endpoint-rows.md) fast path relies on a
   property of verified inputs that does not hold here.
   Keep that path's existing behavior on direct calls.
5. Use these Values when assembling the pair, then apply
   4.13 judgment, standing and all three ports unchanged.
   Continue through calls and the remaining instructions.
   No later result, occurrence, matching signer or entry
   for another component can supply a missing response.

## Inspection

- Keep ordinary read numbers and correction numbers.
  Give every component use one global number in execution
  order. Distinguish ordinary, incoming and endpoint uses.
  A wrong use kind throws TypeError. Recover instance,
  instruction, slot, position, projected component, entry,
  response size and full question without revision.
  Preserve the reverse use list of each table entry.
- A correction's first use and count cover **all** its
  component uses. A vertex's first use and count still
  cover just its incoming block. An unvisited vertex has
  the correction's first use and count zero. Endpoint
  uses may separate incoming blocks. Keep exact pair
  ranges even at an empty visit. Recover each incoming
  contributor and its inverse after the intervening reads.
- From each pair recover the resolved record and its
  selected fields with read numbers. From a read recover
  every (pair, field) in encounter then field order,
  including two uses on a self-pair. Keep the decision
  row link in both directions. Distinguish an unselected
  field from one answered by None or an empty Set.
- From an endpoint use recover its correction and read.
  From the read reach its index, Ref, slot, global use
  range, completed misses, response union and projected
  Value. In both directions follow an element (Some at
  position zero, or a Key in Set order) to every union
  row and each union row to all (global use, local row)
  contributors. No element on a miss. Order row lists
  by union position and copies by use then local row.
  Use direct links. No repeated sort, projection, table
  lookup or scan of unrelated rows at inspection. Preserve
  owned copies, sealed Values, TypeError on misuse and
  RangeError on bad positions.

## Limits and costs

- Keep the shared limits and charges of 4.12 and 4.13.
  Each correction costs one step and the widths S, H and
  P once, even if equal or unused. Endpoint reads cost
  no further steps or slot widths. Reserve each **new**
  read's width against the same 1,024 uses as incoming
  reservations and ordinary reads, before its first
  lookup. Charge 45 embedded key octets per such component
  use against 16,777,216 before its lookup. A field using
  an existing read spends neither again. Each new visit
  still needs its incoming reservation on first reach.
- Count field uses, fresh reads, reservations, actual
  lookups, received rows, union work, projection,
  elements, ordering and links, including work through
  a failure or stop. Preserve program and rule budgets.
  Keep the 65,536 expanded node limit on each one-key
  union and resolved pair. Count a shared field at each
  appearance in a pair. Check the union before projection,
  the pair before judgment. Allow small private lowerings
  only. Never combine all reads into one Value.
- Index fixed-width Refs and signers or use bounded
  comparison sorting. Allow at most logarithmic ordering
  rounds over the proof rows of a read. No all-pairs
  grouping, digest substitute, fresh fraction check,
  repeated scan of proof contents to find a signer or
  copy of a whole signer Set per field. Share exact Values
  and sizes. Charge actual rule work on each pair. Keep
  storage linear in inputs, uses, rows, links and results.
  Document counters, temporary storage and other costs.

## Evidence for merge

1. Derive §§25–27 before calling the witness. Resolve
   programs from bytes. Check every published length,
   digest, count, selection, prerequisite and decision.
   For all 1,024 cases compare the actual lookup sequence
   and counts against a separate model, including the
   unused-entry failures. Check the three standalone
   values, every row link and both fields sharing read 1
   in true 777. Trace both shortened tables. Show that
   adding an opaque proof can change the Basis alone.
2. For [§§11–12](../../vectors/alg2/basis.md#11-what-returned-with-the-second-mapping)
   compare the six lab and three tool successes with
   the 4.10 runs after transport, routes closed. Match
   both results, visits, judgments, standing and entries
   by actual use. Follow both directions through the
   [Restore decisions](../../vectors/alg2/program-bytes.md#13-which-withdrawal-changed-the-alert)
   and their reused header. Reproduce member 52 exactly.
   Check every §16 edit at the right stage and both
   Loose omissions. Test the first missing use and the
   extra entries before the wrong support in §25.
3. Cover all 16 field subsets on a witnessed pair.
   Include an indirect use after a direct selection in
   a later test, a constructed name, a skipped arm,
   a parameter only there and a hidden matching site.
   Use the relevant controls of [discovery §§14–16](../../vectors/alg2/discovery.md#14-which-endpoints-does-the-whole-rule-need)
   for a co-signer, repeated proof, missing Header and
   shared target. Test a self-pair under ignore and
   dispute. Give two sources one target at one visit.
   Reverse unequal H and P slots. Include a Header of
   generation 1/2 and a proof whose Bytes contain no
   proof item. Preserve the verified path's signer check.
4. Put an ordinary read before corrections on a shared
   answer. Use two corrections in different instances,
   including a narrowed child with slot position distinct
   from component. Trace nonzero offsets, a later pair,
   a repeated field read and a later incoming hit in
   both directions. Include no roles after an earlier
   use. Replace superseded endpoint stops with positive
   controls. Keep the source pointer stop alone and
   combined, including a marked child after an earlier
   read and an idle child. Check handles, positions,
   copies and direct imports. Load every source module
   first in a fresh process.
5. Fit and cross allowances by one with small lowerings.
   True 777 uses one step, five slot positions, fifteen
   component uses and 717 key octets. Fit and cross in a
   later visit, in a child and within an endpoint read.
   Cross an absent component with that read's reservation,
   a later key charge and a later pair's reservation.
   Check shared rule work, union and pair sizes, including
   a self-pair. Show bounded growth on interleaved signers
   and many pairs sharing one target. Reuse the meter
   after a negative and after a stop.
6. In disposable copies run a named test green alone,
   then red alone on each fault. Restore saved bytes and
   compare after every probe.
   - Skip a later field. Skip matching's pair field.
     Infer a field from a constructed record. Use S for H.
     Use H for P. Swap source and target. Drop an ignored
     pair's fields. Treat an absent answer as a miss.
     Reject proof rows without a local Header. Decode
     proof contents. Use the issuer as signer.
   - Project only adjacent signers. Sort signer positions
     as proof rows. Discard a second proof by one signer.
     Drop a copy. Confuse None with an unselected field.
     Key reads by Ref alone. Repeat a shared target read.
     Drop a self-pair field use. Share reads across calls.
     Forget the earlier ordinary use.
   - Lose a visit offset after endpoint reads. Return
     a local use as a global one. Reverse the wrong row.
     Use slot position for component. Omit a completed
     miss. Charge a reused read twice. Charge a key once
     per read. Skip a reservation. Count a shared Set
     once in a pair. Reset rule work in a child. Stop on
     an idle rule. Ignore the source pointer stop.
     Expose a mutable link.

Run typecheck, the full private suite and the unchanged
101 claims on Node 24.0.0 and 24.14.0. Compare stdout
with the base. Only typescript/src and typescript/test
change. No spec, vector, dependency, claim, new operator,
source pointer test execution, Replay, file or AT work.
