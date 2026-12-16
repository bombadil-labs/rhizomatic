# 3.2 · Can another reader recover the same keys?

**Landed in [PR #294](https://github.com/bombadil-labs/rhizomatic/pull/294) · historical brief** of [unit 3](../../ALG2.md#unit-3). One private TypeScript PR.
Send the set from [3.1](3-1-typed-keys.md). A recipient checks
the exact spelling, recovers the same membership answers and
can distinguish a typed empty response from one empty row.

Use [chapter 05](../../spec/alg2/05-typed-bytes.md) in full,
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison) for
the order, and [02](../../spec/alg2/02-assertion-bytes.md) for
restricted CBOR, scalar constraints and host limits. Expected
bytes and digests come from the [shared cases](../../vectors/alg2/typed-bytes.md).

## Private operations

- Encode a checked 3.1 Value as standalone bytes and their SHA-256.
  For unchecked input use makeValue first. Its `invalid-value` ends
  the operation. Derive the encoding entirely from the checked type
  and contents. Do no further sorting, deduplication or reduction.
  A caller passing a forged checked value gets TypeError. Keep the
  unchecked constructor and live payload buffers private.
- Decode standalone bytes to a checked Value and SHA-256 of the
  supplied bytes. Optionally take an expected 3.1 ValueType. Use
  the whole type, including under None and every empty collection.
  Accept differently ordered declarations of the same named type.
  Treat an invalid caller-supplied expectation as API misuse
  (TypeError). A well-formed but different expectation is an
  ordinary `type-mismatch`. No example payload is needed to specify
  a type.
- Encode and decode the embedded pair in 05 §1 under a supplied
  preview.1 binding. For this slice the caller assumes the binding
  and passes exactly the pair bytes. Use the same checked values,
  expected type and type/payload rules. Return no digest for the
  pair. A future enclosing reader will supply the binding.
- Keep outputs independent of caller storage and each other. Use
  the actual extent of a Uint8Array or Buffer and one stable
  snapshot of shared storage. Hash the exact bytes once per
  standalone success. A refusal returns only its reason. A host
  stop throws ExecutionLimit. Let unexpected errors escape.

The response commitment for an already supplied single-component,
single-key relation is just the standalone digest. Check both the
attached key and the row schema in the examples. This operation
establishes no coverage, index consistency, signature or authority.
There is no input value for an omitted response.

## Acceptance and cost

1. Check and copy any expected type before reading or snapshotting
   the input. Its TypeError or ExecutionLimit comes first. Compare
   it only after the item passes, and report `type-mismatch` last.
   For a standalone input check full framing and literal domain,
   then binding, then arity, schema and payload, then expected
   type, exactly as [05 §4](../../spec/alg2/05-typed-bytes.md#4-conformance).
   For the isolated pair require one complete restricted item
   (`invalid-encoding` otherwise), then the two-item array and
   its contents (`invalid-value`), then the expected type.
2. Check received fields and set elements in strictly increasing
   order as encountered, at every depth. Use the 3.1 comparator.
   Check adjacent entries once. A repeated or descending entry
   refuses immediately. Do not pass unchecked wire order through
   a constructor that sorts it. Lists preserve order and repeats.
   Preserve the distinction between Target and its payload type.
3. Keep the [3.1 limits](3-1-typed-keys.md#one-order-and-bounded-work)
   on construction and decoding. Count the expanded schema once,
   each payload node once and each fraction reduction once. A
   separate expected schema has its own depth and node allowance.
   Bound counts before allocating or descending. Finish restricted
   framing before applying typed limits to the wire item. A local
   stop supplies neither a smaller value nor a digest.
4. Use a local **16,777,216 octet inclusive** limit per input
   or output item, standalone or pair. This keeps even the valid
   [over-carrier Text](../../vectors/alg2/at-records.md#2-inline-and-blob-boundaries)
   in reach. Check the input extent before copying or parsing.
   Bound expanded output before allocating it. Include every
   repeat, header and wrapper. For a negative integer z measure
   the CBOR argument −1−z. A checked list can reuse one large
   string or byte view thousands of times. Stop before materializing
   all those copies. This private ceiling sets no wire rule. A pair
   gains 28 octets in standalone form and may then exceed the limit.
5. Keep the existing Work counters and ValueWork usable. Show
   supplied and emitted sizes, bytes hashed, type and value nodes,
   depth, adjacent comparisons, text and byte work and integer
   costs in tests or probes. Include refusal costs. Account for
   any unmetered passes, copies and temporary storage in the PR.
   No content-keyed text cache. Avoid a full scan of the schema per
   payload node or sorting at decode. Charge for visited components
   within each comparison.

## Evidence for merge

- Independently construct every successful example in §§1–4 and
  §§6–8 of the shared cases. Check full bytes, all published digests,
  checked type and contents, then re-encode from the decoded value.
  Exercise each §4 pair also as a standalone with the 29-octet
  prefix replacing its initial 82. Check all §5 refusals and
  prefix edits, and all edits in §§7–8. Probe all six mapping keys
  after decoding. Repeat the 24 input orders on the author side.
- Check all ten Target variants and their untagged scalar forms
  against literal payloads. Include U+FEFF, unsigned UTF-8 field
  order across U+E000 and U+10000, and integer arguments on both
  sides of the bignum boundary for both signs. Reject missing,
  extra or mistyped components, invalid tag and scalar lengths,
  negative position, empty media and an invalid child schema
  under an empty container. Check a wrong domain, a one-item
  array holding only the domain, a wrong binding with bad arity,
  a trailing item and nonminimal framing despite a wrong expected
  type. Corrupt a pair at each check. Zero octets give
  `invalid-encoding`. Missing input gives TypeError.
- For both decoders, start with Bool false. Reading the expected
  type’s kind changes the input’s last octet from f4 to f5 and
  returns "bool". Require true. The standalone result must have
  digest `958692e999b07ebf350401bc08bd16c6187a45b35dc3e94add549655991cd6b5`.
  Mutating the input again afterwards leaves the result unchanged.
  With truncated input, an invalid expectation gives TypeError.
  An expectation of 128 Options around Bool gives ExecutionLimit.
  With a valid but different expectation the truncation still gives
  `invalid-encoding`.
- For adjacent checks use 4,096 increasing Time values in a set.
  Require 4,095 element comparisons. Swapping the first two
  values or duplicating the first stops at one comparison.
  Check the text charge in both orders for equal and prefix
  comparisons of "a" followed by U+10000 against itself or that
  string extended by "x". Each comparison charges 10 octets.
- At the 3.1 depth and node boundaries use Options and List(Bool).
  A huge truncated declared count gives `invalid-encoding`.
  For x = 2^8184 decode Set(Number) with rows 1/x, x/1.
  Both reductions together cost 2,048 units and the comparison
  fits exactly. For x = 2^8192 the comparison stops. Separately,
  decoding Number x/(x+1) for x = 2^8184 spends the full reduction
  budget once. Re-encoding that checked value spends no more.
- Standalone Text of 16,777,181 ASCII x characters has header
  `7a 00ffffdd` after type 02, reaches the local ceiling exactly
  and hashes to `782b6ebb14800d6c49bf1ad858e086e2f3dc440288c628fc8669a894d8ea52a1`.
  One more character stops on both write and read. Show a stop
  expanding a list of 257 copies of one 65,536-octet string.
  Use modest fixtures and bounded probes. No timing assertions.
- Show named failures for accepting equal set neighbors, ignoring
  field order, skipping the expected type on empty results and
  hashing just the embedded pair. Use disposable copies, a timeout,
  a bounded Node heap and at most four workers. Follow the branch
  npm safeguards. Run the private witness check and unchanged 101
  claim cases on Node 24.0.0 and 24.14.0. Report costs and limits.

Change only `typescript/src` and `typescript/test`. Preserve earlier
APIs and cases. No new dependencies, command or runner. Defer
file and AT member dispatch, source reads, receipt checks,
expressions, joins, trial runs and archive work.
