# 3.58 · Which positions supplied the same octet?

**Landed in [PR #374](https://github.com/bombadil-labs/rhizomatic/pull/374) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

Two inputs have the same alphabet. Which value repeats, at
which positions and in which clip? What distinguishes an
empty clip from a missing one? When the bytes carry a proof,
which store supplied it and which assertion does it cover?

Start with [Replay §§40–41](../../vectors/alg2/replay.md#40-where-did-each-repeated-octet-come-from),
[§25](../../vectors/alg2/replay.md#25-whose-verdict-counts-after-checking-the-author)
and [two tools §§1–3](../../vectors/alg2/two-tools.md).
Read [01 §1](../../spec/alg2/01-values.md),
[02 §§1–3](../../spec/alg2/02-assertion-bytes.md),
[03](../../spec/alg2/03-proofs.md),
[04 §§2–4](../../spec/alg2/04-coverage.md),
[05 §2](../../spec/alg2/05-typed-bytes.md),
[07 §§1–2 and 6](../../spec/alg2/07-relations.md),
[08 §4](../../spec/alg2/08-discovery.md),
[09 §§2–5](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[11 §§2–4](../../spec/alg2/11-program-bytes.md) and
[12](../../spec/alg2/12-result-bytes.md) through
[15](../../spec/alg2/15-replay.md).

## Select the two components of Bytes

1. In field, keep the arity check, check the operand and
   resolve the exact selector on its type. On Bytes, media
   gives Text and octets gives List(Number). Preserve every
   media scalar, even when the contents are empty. No decoding,
   normalization or media validation beyond the input contract.
   Reject contents and every other selector there. Homonymous
   record fields keep their types. No implicit extraction from
   Option or Target. Keep the existing rule syntax pass before
   typing and single reads per written appearance.
2. Evaluate the operand once. Use the checked media directly.
   For octets give one exact n/1 per contents octet in order,
   0 ≤ n ≤ 255, both widths one, including zero. Keep all
   copies and the empty List. No host Text conversion, CBOR
   envelope, ordering pass or implicit Set. Share immutable
   values where convenient. Copies returned to callers must
   remain independent.
3. Use the shared checker and evaluator everywhere, including
   rule tests, call arguments and inspection of one reached
   root at a time. Keep skipped arms and empty inputs in static
   demand. Follow existing expand and project links to the
   correct field and offset. A component selection introduces
   no List constructor site and no authored Occurrence.
4. Retire the last scalar deferral. Revisit every test that
   uses a Bytes selection as a local stop. Check the actual
   result or first fault now, including later bad instructions,
   operands and rule sites. Keep precedence tests meaningful.
   There is no deferred expression to substitute. Preserve
   stops for pending instructions and unsupported entry points.
   Change no wire format, observation, access rule or claim.

## Work and local limits

Keep [3.4](3-4-target-options.md), [3.5](3-5-filter-project.md),
[3.10](3-10-expand.md) and [3.52](3-52-collection-items.md).
Each field costs one executed occurrence plus its operand.
A scalar tag check spends no structural visits. Media costs
no inferred or constructed nodes. For octets count the inferred
List and Number as two inferred nodes at checking. For length n
charge n + 3 constructed nodes at completion, even inside a
comparison. Retain the payload size n + 1. An enclosing value
counts the payload again at every appearance. Creating these
Numbers requires no reduction, comparison or arithmetic units.

One Bytes payload takes a single node. A short predicate can
therefore build a long List on every row, compare only the first
element and retain nothing. Bound conversion separately from
comparisons, expression steps and retained result size.

- Give one program execution **1,048,576 octets of conversion**
  inclusive, shared by all reached octets selections across
  rows, instructions, arguments, children and corrections.
  Each execution and each Basis calculation starts with
  its own fresh allowance, including during verification.
  Keep [4.20](4-20-verify-replay.md)'s independent execution.
  Verification does not require a conditional calculation.
  Outside programs give one such allowance per standalone
  expression, operation, values run, summary or rule budget
  (including all pairs using that budget). A single inspection
  preparation starts fresh. Reusing a meter never shares room.
  This is a TypeScript resource limit only. No new wire field
  or caller option. A named local constant is sufficient.
- After the operand, check n + 3 against 65,536 nodes, then
  reserve n against the remaining conversion allowance in one
  step. Stop before reading an element or allocating by n on
  either excess. Charge neither a partial List nor a partial
  conversion. Zero fits with no room left. Charge every reached
  appearance even on shared storage. Reading media, binding,
  comparing, copying and serializing are separate work.
- Throw ExecutionLimit with no partial result or semantic
  refusal. Report conversion work via the existing construction
  totals and the lengths in the tests. Keep O(1) work outside
  the operand for media and O(1+n) time and at most O(1+n)
  additional storage for octets. Explain storage outside the
  counters and any sharing. The limit does not bound later
  repeated serialization or comparison of a retained List.

## Evidence for merge

Derive expected values, bytes, links and costs before calling
the witness. Keep the derivations of private controls beside
the tests for the independent Rust export.

1. **Alphabet.** Rebuild the program, six items, seven columns
   and level table of §40. Check counts, lengths and digests.
   Run all 32 masks, actual Answer and Candidates as well as
   Replay. Verify offline with no store. Check each level under
   each claim at 31. Build the positions stream by hand and
   twice from actual links, on execution and from transported
   Basis. Start at each alphabet row. Follow every contributor
   through sites, its left row, input id, selected List, range
   and local position. Compare the actual values at each hop.
   Check every empty selection too. Include repeated and
   reversed input delivery, the equal Answers, the substituted
   Basis, both result edits, omitted argument and bad designation.
2. **Unpack.** Rebuild the program and all five §41 items.
   Use the existing synthetic two-tools fixtures. Compare
   Answer and Candidates runs to the projections and verify
   Replay after transport. Count uses, entries and authentications.
   Start from each evidence row, follow 47 to 41 and both
   component requests, naming the actual contributor, entry,
   response, observation and receipt. Compare every Number to
   the corresponding detached proof octet. Follow both ship
   offers and the block via 43 and 42 back to the same matching
   proofs, including the author match. Check both paths.
   Test the edit and withheld delivery. Separately deny root
   execution when the selection includes evidence. Require
   invalid-binding at the root before any store request.
   Permission to disclose stays with the caller. Keep
   conditional calculation separate from verification.
3. **Forms.** All selector edits of §40, including spare,
   standalone and resolved, empty input and an imported fault
   with the import prefix. Test the output mismatch and valid
   control. Cover all 256 values in one List, zero and repeats,
   non-ASCII media, empty contents, literal Bytes, homonymous
   record fields, a Target case with a local and a wrong arm.
   Check a rule predicate and a child argument through execution,
   calculation and inspection. Include an unused earlier
   parameter leaving a hole, one read per appearance, demand
   only inside a skipped arm or on no rows, and a nested real
   List constructor beside a selection with zero sites. Check
   a comparison with a literal List of all 256 Numbers (512
   width units from the elements alone). Check returned
   copies, repeated preparations, reused meters and loading
   each changed module first in a fresh process.
4. **Work.** Fit and cross by one on execution and calculation
   where applicable. Check the work completed at each stop.
   - At 31 Alphabet needs 17 operand rows and 99 occurrences
     (5 × 3 then 12 × 7). The two results take 80 and 17 nodes.
     Only the first draws on shared result nodes. The five
     Lists charge 27 constructed nodes and the twelve records
     charge 72. Preparing the five expand expressions once
     costs 15 occurrences and 27 constructed nodes.
   - At 05 Unpack adds two operand rows and 30 occurrences
     to Choose. Its final Set takes 352 nodes. Per proof,
     prepare the projection in 15 occurrences with 170 nodes
     for the List and 178 for the enclosing record.
   - Select octets on a standalone Bytes of length 65,533.
     It fits exactly. One more stops after the operand with
     zero constructed nodes. Media still works. A one-field
     record containing the List takes n + 5 nodes. At 65,532
     octets only the List completes. At 65,531 both fit. Check a skipped
     selection of the oversized value.
   - Run a child where over 16 distinct rows twice. Use the
     same 32,768-octet parameter each time. Test an empty
     List(Number) literal less than the selected List in the
     predicate. All rows pass. Demand both results. A third
     call takes a List(Number) argument from a separate Bytes
     parameter's octets and returns it in a values record.
     With length zero it fits, with one it stops in the
     argument before the child body. The first two calls
     convert exactly 1,048,576 octets and construct 1,048,672
     nodes in the predicates. Pass the first two Bytes arguments
     by parameter copy. Give the third call no other argument.
     Calculate the fit from transported Basis and verify it
     offline. Set just the tail to length one in a copy of
     that Basis and require the same stop in the argument
     on calculation. In a second copy lengthen the shared
     32,768-octet input by one, keeping the tail empty. Rebuild
     digests. The predicates still hold and the results would
     be identical. Calculation must throw ExecutionLimit in the
     second child on row 15 (zero-based), with no result.
     The first 31 conversions take 1,015,839 octets. A stopped
     execution cannot supply this test's Basis.
     Check a fresh run after the stop and repeated inspection
     of one predicate 33 times on the same meter. Also cross
     within one supplied operation (32 full rows then a
     one-octet tail, choosing by row from two parameters).
   - Cross at a correction. In [Accord §22](../../vectors/alg2/replay.md#22-which-pointer-and-grant-count-together)
     with role uses, prepend a demanded where, exporting and
     selecting its rows too. Use the same comparison on 32
     rows, selecting from Bytes parameters of lengths 32,768
     on 31 rows and 32,767 on the last. This spends 1,048,575.
     Append a rule test with disposition dispute (the fallback).
     At a → f only, compare the empty List literal with the
     octets of a third Bytes parameter as above. Else return
     false. One octet fits, two stop at that test. Use the
     fitting Basis with just that argument enlarged for the
     calculation crossing. Check which test stopped and that
     the excess selection built no List.
   - Cross on the second pair of one supplied rule budget.
     For example, judge a → f then b → f from discovery §8.
     Use 16 tests, each comparing the empty List literal with
     a selected List as above. Select 32,768 octets each time
     except in the last test on b, where a separate parameter
     has 32,768 or 32,769. The first pair spends 524,288.
     Both fit in the first case. In the second, the final
     selection stops even with a new meter for the second pair.
     Check the second pair alone with a fresh budget too.
   - Use an independent bounded read probe on the per-List
     size stop and the shared conversion stop. It must trip
     on a deliberate early access. Isolate selection from
     binding and transport. Instrument a disposable
     copy if necessary. Explain what the guard cannot see.
     Never allocate a large product to demonstrate the bound.
5. **Single faults.** In a disposable copy under time and
   memory limits run each named test alone green first, then
   red under one fault. Restore from saved bytes and compare.
   Report approximations, earlier stops and survivors.
   - Accept contents. Admit a Target implicitly. Infer Text
     for octets. Read a record homonym as a Bytes component.
     Skip the spare fault. Lose demand in an idle arm. Compact
     a sparse binding.
   - Decode contents as text. Sign-extend ff. Drop the second
     zero. Sort the List. Give zero width zero. Read the operand
     twice. Fabricate a constructor site. Merge equal clips by
     contents. Give an opened position as a local offset.
   - Use only the signature in place of a proof. Attribute s
     to E. Skip the check on the edited result List.
   - Charge only the List wrapper. Skip the size check on
     an intermediate. Read before checking room. Charge one
     shared payload only once. Reset the conversion allowance
     per row, at a call, at a correction or per pair of one
     rule budget. Omit the charge on calculation.
     Reuse an exhausted allowance across inspections.

Change only `typescript/src` and `typescript/test`. Run
typecheck, the full private suite and all 101 unchanged claims
against the pin on Node 24.0.0 and 24.14.0. Compare stdout
byte for byte. Use the spec reporter, NODE_OPTIONS for worker
heap limits and one heavy job at a time. Stop and report any
shared contract conflict.
