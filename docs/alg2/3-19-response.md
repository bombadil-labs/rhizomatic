# 3.19 · What backs each row?

**Landed in [PR #311](https://github.com/bombadil-labs/rhizomatic/pull/311) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. At Withdraw the archive reports
zero incoming corrections to n. Does the reader actually
have that answer? At Restore which assertion supports the
new row? Can a signed commitment to the wrong row pass?

Implement the **individual response check** in
[04 §4](../../spec/alg2/04-coverage.md#4-deciding-a-request).
Read §§1–3 there, [01 §§1–4](../../spec/alg2/01-values.md),
[02](../../spec/alg2/02-assertion-bytes.md),
[03 §§3–4](../../spec/alg2/03-proofs.md),
[05](../../spec/alg2/05-typed-bytes.md) and
[06 §§1, 3–4](../../spec/alg2/06-receipts.md).
For the evidence to preserve see
[14 §2](../../spec/alg2/14-basis.md#2-the-request-table) and
[15 §2](../../spec/alg2/15-replay.md#2-the-evidence-used).
Work from [coverage §§1–6](../../vectors/alg2/coverage.md),
[receipts §§1–6](../../vectors/alg2/receipts.md),
[typed bytes §§3 and 6](../../vectors/alg2/typed-bytes.md),
[proofs](../../vectors/alg2/proofs.md) and
[handoff §§1, 2 and 4](../../vectors/alg2/handoff.md).

## One supplied response in one component

1. Take the expected checked q, a successful [3.18](3-18-coverage.md)
   Coverage, one standalone typed response as octets or explicit
   null for missing, and an array of candidate assertion byte
   strings supplied for this demand. The caller has fixed the
   authorized component snapshot and the trust inputs, including
   any batch permission. The array is confined to that component
   and demand. No provider, target resolution or additional
   requests. No fallback to assertions merely held elsewhere.
2. Check encountered identity before returning any semantic
   refusal. Decode the candidates under chapter 02. Compare
   every accepted body by recomputed Ref and full bytes, even
   for unrelated, out-of-time or unused rows. Include the
   pinned observation and receipt bodies in this comparison
   using their checked Refs and exact bytes. They do not supply
   component membership. A refused candidate supplies nothing.
   Equal deliveries agree. Unequal accepted bodies at one
   address give only `identity-conflict`. A Ref mentioned in
   a target adds no body.
3. Require coverage for the entire expected q by exact request
   equality, complete disposition and an explicit response.
   Decode that response under chapter 05 at the full
   [3.16 result type](3-16-requests.md) and compare the digest
   of the standalone bytes to the commitment. Require the
   complete attached key on **every** row. A typed empty set
   still needs its schema, digest and own q. A repeated row
   inside a wire set fails decoding. Transport assembly and
   coalescing repeated deliveries of pages precede this API.
4. Check every row against the body at value.ref in the
   supplied component evidence. Apply history or [lower,upper)
   validity and every authored cutoff from q to that body,
   including for a proof or incoming pointer. Use includeUntimed
   for absent authored time. Apply the exact rule of 04 §2.

| Index | Required match |
|---|---|
| body, author, all | Reconstruct every Header field including generation Number(2), profile, claimed author and all three optional times. Match ref or author where specified. No signature required. |
| pointers | The key names this body. Require a nonnegative integral position in range. Compare role, tagged target and context to the pointer there. Preserve positions of identical pointers. |
| incoming | Same position and field checks. Require target and every supplied constraint on this one occurrence. Omitted context differs from explicit None. Only the containing body's time matters. |
| location | Same position and field checks. Match the External’s scheme and locator literally and keep the exact version from the body. |
| proof | The key names this body. Require media application/cbor and verify the exact proof contents against that body under chapter 03. Match signer and Ref. A valid co-signature supplies a row. Keep every proof identity even for one signer. |

A missing or invalid required item, mismatched question,
unavailable disposition, schema, digest, key, time or row
failure gives only `incomplete` unless a conflict wins.
Never drop a bad row and accept the remainder. Malformed host
inputs and forged handles throw TypeError. Host errors and
ExecutionLimit escape. No partial answer or evidence on refusal.

On success retain the coverage, checked q, checked Set Value,
standalone bytes and digest. Let a reader recover the exact
supporting body by result position without searching the other
rows or decoding the body again. A Pointer row preserves its
position and a Proof row carries its own verification input.
Keep only the distinct supporting bodies as row evidence.
Do not retain a target merely because it was named. Expose
fresh copies or immutable checked handles. Bad positions throw
RangeError. Caller changes and later runs cannot alter a result.

**Stop at individual validity.** In [coverage §4](../../vectors/alg2/coverage.md#4-an-answer-changing-under-inspection)
one supported pointer at B with a matching one-row digest
passes this check. The subsequent consistency check exposes
the omitted second pointer. It will reject the instruction
after completing discovery over individually valid responses.
Never advertise this intermediate result as a successful read.

## Work and ownership

- Check handles first. Validate the candidate count before
  reading entries. Check the response size and copy a supplied
  response before reading the first candidate. Take one
  stable copy per supplied view as read, using its actual
  extent, including shared and offset views. No repeat
  reads of caller slots. Process the bodies for conflicts
  before checking coverage agreement, then the response
  and rows. Host stops give no semantic outcome.
- Keep the [3.2](3-2-typed-bytes.md) response limits and
  existing assertion limits. Separately allow at most 4,096
  supplied body candidates and 16,777,216 total candidate
  octets, including repeats and refused inputs. Charge each
  length before copying. These private limits start afresh
  each call. Share one [fraction budget](2-1-fractions.md)
  across all candidate decodes and the typed response.
  A wide Number costs units in the body and again in each
  copy in the rows. A body that fits on its own can stop a
  pointers response. Prior coverage work is already done.
  A caller reusing a meter keeps its previous charges.
  Compare checked fields without charging fresh reductions
  or rebuilding each row.
- Index accepted bodies by Ref. Decode at most once per
  delivery. Compare with one representative at each address.
  Check time once per supporting body. Reduce the cutoffs
  once to the tightest bounds for timed bodies and the
  conjunction for untimed bodies, or use equivalent bounded
  work. Preserve the original q. Avoid a product of cutoffs
  and bodies. Use direct position access. Never rescan a
  body's pointers, rehash it or reverify coverage per row.
  Check a Proof row against the already accepted body.
- Account for linear traversal of delivered bytes, coverage
  evidence, request, cutoffs, bodies and rows plus keyed
  access and existing comparison, integer and cryptographic
  costs. Count body decodes, hashes, proof checks, cutoffs,
  row checks and retained bodies by counters or probes.
  Include work on refusals, copies and costs outside meters.
  Derive the upper bound on Proof verifications from the
  node limit on paper, without bulk signing.

## Evidence for merge

1. Independently derive the [§6 responses](../../vectors/alg2/coverage.md#6-what-backs-each-response-at-withdraw)
   from the source bodies, keys and detached proofs. Use
   the actual 21 coverage decisions with the pin check in
   receipts §6. Reuse fixture setup where useful. Confirm
   every digest, length and row witness, and the concatenation
   check. No Basis or evaluation decoder is needed. Trace both
   positions of a and b through the measurement and budget
   answers. Show the zero rows, removal and replacement at
   question 17. Feed a checked answer to a landed relational
   operation without rebuilding it.
2. Check the other table and edits in §6. Use real coverage
   for the edited sets so a digest failure cannot mask a bad
   field check. Include wrong fields of each Header option,
   generation and profile, wrong author and body key, negative,
   fractional, huge and past-end positions, swapped Ref and
   Entity tags on the same octets, and a change to just one
   External field. Check all ten Target variants, both equal
   pointers of a repeated pair, all four incoming key shapes
   and a target body absent or excluded by time. Include a
   bad signer, wrong body, invalid signature and co-signature
   alone. C, P and P2 together require three verifications,
   one decode of A and one retained body.
3. Exercise coverage §§1, 3 and 5 in scope, including
   unavailable, omitted, wrong type even when empty, explicit
   miss, lost body and wrong digest. Try a duplicate and a
   descending wire set with commitments to those exact bytes.
   Check all five cutoff ops at, below and above the cutoff,
   conflicting bounds, untimed true and false together,
   history, both validity boundaries and proof exclusion.
   Reverse and repeat body deliveries. Mutate inputs and
   inspected copies, use a later getter to edit an earlier
   view, shadow view lengths and try forged handles.
4. Test symbolic collisions through the real internal
   comparison as in 3.18. Include both arrival orders, an
   unused body, a coverage body, and cases with a missing
   response or a bad digest. A symbolic label alone must
   never produce a checked result. No public override.
5. At 4,096 candidates use A once and empty byte strings for
   the rest. One more stops before any entry read. For the
   octet limit add a refused candidate of 16,777,216 − 78
   zero octets after A, then one more octet. For a body
   request replace A's target by the reduced Number
   X(1023)/(X(1025)+1), where X(w) = 256^(w−1). Checking
   the body takes 1,048,575 units and the Header generation
   takes one. With both widths 1,024 the body fits and the
   Header stops. Use fresh coverage and independent bytes.
6. Give one body 4,096 copies of A's pointer. Check every
   position in one pointers response, one body decode, one
   retained body and 4,096 direct position checks. Expect
   28,745 body and 335,698 response octets. Test 256
   distinct inclusive lower cutoffs against 256 distinct
   unsigned Headers that pass them all. Show a counted
   linear bound. Keep all cases small even if a
   guard is removed. No artificial load.
7. Show named failures for accepting missing as empty,
   ignoring q on an empty answer, relying on the digest
   without checking the attached key, checking a row only
   against its own attached key, taking a coverage body as
   a row witness, accepting a verified proof without its body
   in the component, taking any matching position, ignoring
   an omitted versus explicit context,
   losing the External version, checking validity on the
   target, accepting a bad signature, requiring the author
   as proof signer, ignoring a conflict after a failed
   response and resetting fraction work before the response.
   For each mutant pass one small named test alone on the
   original, run only that test on a disposable copy,
   restore from a saved copy and compare. No large cases on
   mutants. Bound time and heap, disable core dumps and use
   at most four workers. Follow branch npm safeguards. Run
   the private check and unchanged 101 claims on Node 24.0.0
   and 24.14.0.

Only typescript/src and typescript/test change. No new
dependencies or services. Leave binding, store and page
acquisition, failed coverage combined with row evidence,
probe and union assembly, consistency within and across
responses, discovery, program execution, Basis and Replay
for later. No other witness or archive work.
