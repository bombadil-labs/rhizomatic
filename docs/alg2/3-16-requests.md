# 3.16 · Which question did the archive answer?

**Landed in [PR #308](https://github.com/bombadil-labs/rhizomatic/pull/308) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Five questions in the withdrawal
snapshot have the same empty incoming response. Reconstruct
each question from the stated inputs and recover it from
bytes. Show what changes when the archive revision changes
and what stays fixed when a reader forks the rule.

Use [06 §§1 and 4](../../spec/alg2/06-receipts.md),
[04 §§1–3](../../spec/alg2/04-coverage.md),
[05 §§1–4](../../spec/alg2/05-typed-bytes.md),
[02 §§1 and 4](../../spec/alg2/02-assertion-bytes.md) and
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison).
The shared cases are [receipts §§1 and 4](../../vectors/alg2/receipts.md),
[coverage §3](../../vectors/alg2/coverage.md#3-exact-keys-and-time)
and [handoff §§1, 2 and 4](../../vectors/alg2/handoff.md).

## One standalone request

- Construct a checked q from explicit generation and profile,
  source, revision, boundary, cutoffs, at, index and a checked
  [3.1 Value](3-1-typed-keys.md) for the key. Supply generation
  and op as small integer numbers, times as bigint, history
  as null, includeUntimed as Boolean and the three coordinates
  as Uint8Array. Require the cutoffs in canonical sequence on
  both paths. Reject repeated or descending triples. Preserve
  redundant and even incompatible restrictions. Never infer
  the clock from the key or simplify the scope.
- Encode q as the exact ten-item array. Decode standalone
  bytes to the same kind of checked request. Expose the
  coordinates, restrictions, clock, binding, index and
  checked key for inspection. Compare requests by their
  entire canonical bytes. No hash is needed. Keep component
  names, trust, program, credentials and transport out of q.
- Enforce all seven index schemas in 04 §2, with independent
  role and context presence for incoming. Check the actual
  named record type including every nested tag. A Target
  carrying a Ref differs from a bare Ref. For location keep
  scheme and locator literally. For all use the empty record.
  Check only the shape of that request here. Batch permission
  belongs to the calling program and binding.
- Derive a fresh ValueType for the full response Set of
  {key, value} for any checked q, even without a response.
  Use the exact key type and Header, Pointer or Proof from
  04 §2. An empty set made at that type in the tests is a
  hypothetical answer. Never infer it from absence.

## Refusals and work

1. Decode in the order in 06 §4. Require one fully framed
   restricted item consuming the input and an array starting
   with the literal domain (invalid-encoding). Next require
   generation 2 and profile preview.1 (unsupported, even if
   missing). Then require exact arity and validate the rest
   in wire order (invalid-request). A framed but bad embedded
   pair or wrong key type gives invalid-request. Construct
   with the same binding and field checks, with the domain
   supplied by the encoder. On construction reject a forged
   key or meter first. Then check the binding and fields in
   wire order. For each cutoff check its shape, then size,
   then order. Refusals return only the reason.
   Forged handles, including a forged Value, are TypeError.
   Let unrelated host errors propagate.
2. Follow [3.2](3-2-typed-bytes.md) for ownership and limits.
   Read caller fields once, take independent copies of
   coordinates as read and keep checked state private. Use
   actual view extents including Buffer offsets. Check input
   size before copying or framing. Parse shared bytes from
   one stable snapshot. No returned array, type or buffer
   can change a later inspection or encoding.
3. Apply the inclusive local 16,777,216-octet limit to the
   whole q on input and construction. Include all headers
   and the embedded pair. Bound output before assembling it.
   Charge entries as visited, including repeated wide times.
   Stop at excess before expanding further entries. Measuring
   one integer at a time and separately encoding a bounded
   pair are fine. No unbounded retained chunks or spreading
   caller arrays into arguments. Limits throw ExecutionLimit
   without a partial result. They set no portable rule.
4. Allow at most 65,536 cutoffs per request. After framing
   on decode, check the count before allocating by it or
   reading entries. Compare adjacent triples once, in order,
   stopping at the first violation. Count comparisons. Do
   no sorting. Beyond integer work, require linear work and
   storage in the item size. Preserve 3.2 key limits and
   [2.1 fraction accounting](2-1-fractions.md) on the supplied
   meter. A second framing pass over the isolated pair is fine.
   Validate a decoded fraction once. Never reduce a checked
   key again. Report supplied, framed, copied and emitted
   octets, integer widths, key work and refusal costs through
   counters or probes. Describe any extra passes, temporary
   storage and costs outside the counters.

## Evidence for merge

1. Independently derive [§1](../../vectors/alg2/receipts.md#1-question)
   and [§4](../../vectors/alg2/receipts.md#4-which-question-did-the-archive-answer).
   Check every published length, hex item and checksum,
   decoded fields and exact re-encoding. Compare all 21 full
   requests and the repeated header lookup. Confirm the
   three empty response digests at the eight indicated sites
   and the two added context cases. Check the complete result
   type and empty digest for every schema, including the
   [two incoming cases](../../vectors/alg2/typed-bytes.md#6-empty-incoming-results-with-different-key-schemas).
   Use 3.2 to check H from [typed bytes](../../vectors/alg2/typed-bytes.md)
   against the §1 result type and refuse it at the proof type.
2. Vary source, revision and boundary separately by one byte.
   Require different q even with identical key and result type.
   Keep q fixed across the two threshold choices. Check the
   unconstrained, explicit-none and same-occurrence keys in
   coverage §3. Round-trip all ten Target variants. Include
   Ref and Key with the same octets, leading U+FEFF, empty
   Text and a reordered declaration of the location key.
   Mutate supplied arrays, input bytes and returned copies.
   Exercise shared storage, offset views and single reads.
3. Pin every §1 and §4 refusal. Include missing binding fields,
   wrong domain with unsupported generation, trailing data,
   a nonminimal integer inside a key under a wrong profile,
   wrong outer arity, empty coordinates, bad cutoff shapes,
   op 5, at false and a wrapped pair. Refuse missing, extra
   or mistyped key fields, bare Ref as target, Text as
   context, version on location, nonempty all, tuple in
   place of a named key, reversed wire fields and a framed
   unreduced Number inside Target.
4. In §1 replace cutoffs with [1,i,false] for i from zero
   through 65,535. The 393,029 octets fit with 65,535
   comparisons on each path. Repeat the first triple at
   position 1 and require just one comparison. One extra
   ordered triple stops before visiting entries. A truncated
   over-count wire item still fails framing. Separately,
   replace revision by 16,777,124 identical octets. The
   whole request fits exactly. One more stops on both paths.
5. Use incoming with target alone carrying Number x/(x+1)
   for x = 2^8184. Its two 1,024-octet widths spend exactly
   1,048,576 units on decode with a fresh meter. Check
   encoding on the same meter and a second decode that
   stops. With x = 2^8192 hand-encode the pair and require
   a stop with zero spent on a fresh meter.
6. Show named failures for checking profile before framing,
   ignoring revision, conflating history and zero, accepting
   unsorted cutoffs, dropping an explicit None, admitting a
   bare Ref as incoming target and assigning Header to proof.
   For each mutant pass one small named test alone first,
   then run that test in a disposable copy. Restore from
   saved copies and compare. Bound time and heap, disable
   core dumps, use at most four workers and keep inputs
   small even without guards. Follow branch npm safeguards.
   Run the private check and unchanged 101 claims on Node
   24.0.0 and 24.14.0.

Only typescript/src and typescript/test change. Keep the
codec separate where practical and reuse restricted framing
and typed pairs. Leave authorization, reads, receipt and
observation checks, response validation, corrections, program
bytes and Replay for later. No dependency, workflow, command,
service, other witness or archive work.
