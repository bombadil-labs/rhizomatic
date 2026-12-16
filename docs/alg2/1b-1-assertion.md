# 1B.1 · Identify one assertion

**Next slice for review** under [unit 1B](03-signed-claim.md). One PR
to `alg2`. A reader holding just an unsigned assertion must be able to
recover its exact fields, reproduce its bytes and check its address
without any external state. This is the foundation for signing later.

## Contract

Use [01 §§1–2](../../spec/alg2/01-values.md) for the scalar, pointer
and body rules, [02](../../spec/alg2/02-assertion-bytes.md) for body
bytes, Ref and refusal order, and [the body cases](../../vectors/alg2/claim.md)
for the neutral result format. Only generation 2 and profile preview.1
are supported. No compatibility path, target resolution or point check.

Expose two named pure functions in `typescript/src/assertion.ts` with
exported types. Keep these internal to the private witness. Use a typed
record for each body and pointer, a discriminated union for the ten Target
variants, bigint for unbounded integers, Uint8Array for octets and null
for absent times and context. Represent the fixed binding as generation 2 (integer literal) and
profile "preview.1" (Text literal).
No fixture tuples or decimal strings in the production model.

- `encodeAssertion(body)` validates the supplied fields then yields
  canonical bytes and the 32-octet SHA-256 Ref. Require explicit generation
  and profile before checking the remaining fields, including extra or
  missing fields. An absent or wrong binding gives `unsupported`. Other invalid bodies
  give `invalid-body`. This includes unpaired surrogates and unreduced
  fractions. Do not repair inputs.
- `decodeAssertion(bytes, expectedRef?)` accepts an octet sequence and
  optionally a 32-octet Ref. On success yield the typed body and recomputed
  Ref. Check the full restricted CBOR framing and domain first
  (`invalid-encoding`), then binding (`unsupported`), layout and values
  (`invalid-body`), then the optional pin (`address-mismatch`).
  Frame the whole input even if an early field already looks wrong.
- Use a discriminated result. A semantic refusal returns only its reason,
  with no usable body or digest. A host limit yields no semantic result.
  No mutable output may alias caller-owned input bytes. Preserve pointer
  order, multiplicity, exact Unicode including U+FEFF, and opaque bytes.
  A structural Key is just 32 octets. Hash the complete assertion once
  per operation. No signing messages or proof, file or evaluator work.

Validate definite lengths against remaining bytes before allocation or
narrowing to host indexes. Make framing work proportional to bytes plus
explicit integer and fraction work. Avoid recursion on arbitrary input
depth, repeated buffer concatenation and per-byte growing bigint shifts
on large payloads. A small boundary test suffices. No load benchmarks.

## Portable test entry point

Keep changes under `typescript/src/` and `typescript/test/`. Use existing
Node 24, strict TypeScript, Node built-ins and CI. No dependency, package,
workflow, archive, provisional correction or vector edits. Share only what
the slice needs. No general CBOR package API.

From `typescript/` the test command is

    node test/claim-runner.ts <suite-path>

For this slice accept a complete claim-1 suite containing only body rows.
Follow the [runner contract](../../vectors/alg2/claim.md#run-the-suite),
including input and expected shape validation. Reject every other operation
with nonzero exit, even mixed into an otherwise valid suite. No implicit
filter, fallback suite, test ID dispatch or skipped row. For well-formed
suites emit all actual rows in order even on mismatch, identify mismatched
IDs on stderr and exit nonzero. Expected values never enter the operation.

The CI test separately reads the original [corpus](../../vectors/alg2/claim.json).
Pin its **raw** SHA-256 and six operation counts from the reviewed
[inventory](../../vectors/alg2/claim.md#corpus-inventory) in the test.
Check these before taking the ordered projection of all 47 body rows
into a temporary claim-1 file. Only the test prepares this subset.
Run the command on it and independently compare its full output. Report
47 body cases out of 101, never full suite success. A shortened valid
suite can run in isolation but cannot pass the distributed inventory.

## Evidence required for merge

1. From `typescript/`, run `npm ci` and `npm run check`. Preserve existing
   checks. Expect 17 successes, 13 invalid encodings, 3 unsupported,
   13 invalid bodies and 1 address mismatch. Re-encode every success from
   the decoded fields, compare all bytes and the Ref. Independently
   construct [A and B](../../vectors/alg2/assertion-bytes.md) from typed
   values and compare exact bytes and addresses. A is 78 octets and B is 89.
2. Include the three [supplementary body checks](../../vectors/alg2/claim.md#checks-beyond-the-json-suite).
   Test constructed inputs with absent or wrong binding plus another fault,
   extra and missing fields, equal bounds, unsupported contexts, isolated
   surrogates and invalid fractions. Test mutating input buffers after
   success. Keep structural validity separate from current time.
3. Check A with a nonminimal integer and a wrong pin, and a truncated
   generation-3 item. Both give invalid-encoding. Replacing A's target (`82 00 f5`) with
   4,096 singleton wrappers around false (`81` × 4,096 then `f4`) gives
   invalid-body. Truncating that input gives invalid-encoding.
   Exercise the two huge advertised lengths in the corpus without allocating
   from them. Keep tests bounded.
4. Exercise the actual command on missing, empty, truncated, wrong-shaped,
   duplicate-ID, invalid-hex, unknown-outcome and mixed-operation suites.
   Change only A's expected digest to another valid 32-octet value in a
   temporary copy. Require a mismatch for a, the original actual digest and
   nonzero exit. Remove one row and demonstrate the inventory failure.
5. Prove a bounded mutation that ignores the expected Ref fails
   wrong-address. Use a disposable copy, a timeout, a bounded Node heap
   and at most four test workers. Report commands, exits, tested head,
   unresolved questions and limits. Any disagreement with the accepted
   rules goes back to Astra. Never regenerate expectations from code.

After merge check which validation paths duplicated work, whether malformed
input and host limits stayed distinct, and what the proof slice actually
needs to reuse. Revise the roadmap before writing its brief.
