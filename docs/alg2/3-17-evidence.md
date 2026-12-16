# 3.17 · Did the archive report zero rows?

**Landed in [PR #309](https://github.com/bombadil-labs/rhizomatic/pull/309) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Recover what the issuer and
observer each claimed about the same question at Withdraw.
Can a second reader distinguish a commitment to zero rows,
unavailability, reported silence and missing evidence?

Use [06 §§1–4](../../spec/alg2/06-receipts.md),
[01 §§1–2](../../spec/alg2/01-values.md),
[02](../../spec/alg2/02-assertion-bytes.md),
[03](../../spec/alg2/03-proofs.md),
[04 §3](../../spec/alg2/04-coverage.md) and
[05 §3](../../spec/alg2/05-typed-bytes.md).
The shared cases are [receipts §§1–5](../../vectors/alg2/receipts.md),
[proofs](../../vectors/alg2/proofs.md) and
[handoff §4](../../vectors/alg2/handoff.md#4-what-must-travel).

## One body at a time

- Construct either assertion in 06 §2 from a checked
  [3.16 request](3-16-requests.md) and explicit fields.
  Use the chapter 02 encoder. Return the exact body bytes
  and Ref. Embed q directly as the first inner item.
  Use raw Uint8Array payloads for Keys, Refs, tokens and
  digests. Length suffices for the structural Key check.
- For a receipt supply claimed author K, integer number
  qualification 0, 1 or 2 and a 32-octet digest or null.
  Normalize a host qualification of `-0` to 0.
  Even 32 zero octets claim a complete response. Null
  reports unavailability. No receipt can encode silence.
- For an observation supply claimed author J, issuer K,
  a nonempty token and an array of member Refs in strictly
  increasing octet order. Allow J = K. Keep every member,
  including contradictory receipts. An empty list claims
  silence. Never infer that list from missing input. Do
  no sorting, deduplication, token generation or lookup.
- Decode a supplied assertion with an optional expected
  Ref. On success expose its exact bytes and Ref. Report
  receipt, observation or ordinary assertion. For the
  first two expose the checked q and all fields above,
  including the claimed author. For ordinary assertions
  return no coverage fields. Keep the distinction even
  when a proof verifies. Reuse chapter 03 in tests for
  signing and verification. The codec grants no authority.

## Checks and work

1. Follow 02 §4 through the address check first. Keep
   its refusals with no body or address. For an accepted
   body check all outer requirements of 06 §2 before
   interpreting contents. Require one fully framed
   restricted item consuming the contents, then the exact
   inner arity, then q and the remaining fields in wire
   order. Any failure of these additional rules, including
   an unsupported or invalid q, leaves an ordinary assertion.
   A host stop still throws ExecutionLimit with no result.
2. Find the end of q by its item framing. Reuse the
   iterative restricted scanner and the request decoder.
   No recursive generic tree, fixed offsets or search
   for suffixes. Further linear passes for the first
   item, isolated q and typed key are fine. Keep existing
   standalone framing and refusal order.
3. On construction check handles first, then the author
   and the supplied inner fields in order. Refuse malformed
   fields with a private `invalid-fields` diagnostic and no
   body. Forged handles or meters are TypeError. Propagate
   unrelated host errors. Read caller fields once and own
   bytes as read. Use actual view extents, including Buffer
   offsets. Decode and hash the same private snapshot.
   Caller code during key checking must never separate
   retained identity from inspected fields. Keep checked
   data private and return independent arrays and bytes.
4. Limit the whole assertion here to 16,777,216 octets
   inclusive on both paths. On decode check before copying
   or framing. On construction count every header and
   payload before assembling the inner and outer outputs.
   One bounded q copy is fine. Check token size before
   copying it. Check member count before allocating by it
   or visiting entries, after full framing on decode.
   Allow up to 65,536 members. Check room for their fixed
   encodings before copying entries. Compare each adjacent
   pair once and stop on the first violation. These are
   local limits. Leave 02 and 3.16 standalone limits alone.
5. Share the supplied work meter through the assertion
   and request, including [fraction checks](2-1-fractions.md).
   Check each decoded fraction once. Never reduce a checked
   q again. Hash the outer body once per successful codec
   call. Keep work and storage linear in the expanded
   input beyond existing integer and key costs. Report
   octets framed, hashed, copied and emitted, members
   visited, comparisons, fraction work and refusal costs
   with counters or probes. Account for extra passes,
   temporary storage and any work outside the meters.

## Evidence for merge

1. Independently derive C, O and S from [§2](../../vectors/alg2/receipts.md#2-evidence-bodies)
   and every body in [§5](../../vectors/alg2/receipts.md#5-did-the-archive-report-zero-rows).
   Check lengths, hex, Refs, classifications, fields
   and exact reconstruction. Derive D from the typed
   empty set. Substitute M's question about n, keeping
   D, and require a different receipt. Decode the edited
   observation that lists it for A. Compare the two
   checked requests separately in the test. Check that
   host qualifications `-0` and 0 produce identical bytes
   and both inspect as 0. Sign Z and P with
   the public fixtures, check both proof lengths and
   hashes, verify authorship and find all four exact
   items in the withdrawal file. Test J co-signing Z
   and a proof offered against a changed body.
2. Exercise every §5 edit, both construction and decode
   where applicable. Add wrong role or target, wrong
   inner arity, trailing data inside contents, nonminimal
   qualification, unsupported and malformed q, a q digest
   in place of q, an empty digest, short issuer and long
   member. Verify an author proof on the wrapped-q body.
   Check outer framing, unsupported profile, invalid body
   and address mismatch in 02 order. As q try 32,768
   nested one-item arrays around null. The body stays
   ordinary without exhausting the stack.
3. Change supplied and inspected buffers, member arrays
   and returned copies. Check single reads, shared input,
   offset views and a key meter prototype trap changing
   the caller's clock octet during decode. The returned
   Ref, body bytes and checked q must still agree.
4. With §5 q, J observing K and token 01, use the first
   65,536 unsigned integers starting at zero as 32-octet
   big-endian members. Expect 2,228,499 body octets and
   65,535 comparisons on each path. Duplicate the first
   entry at position 1 and require one comparison. One
   extra ordered member stops with no entries visited.
   Truncate that last member inside otherwise valid
   assertion bytes and require ordinary data instead.
   Separately replace S2's token with 16,776,942 copies
   of octet 01. It fits exactly. One more stops on both
   paths. Also try enclosing a q at its own size limit.
5. Take the incoming Number case x = 2^8184 from
   [3.16](3-16-requests.md#evidence-for-merge). Decode a
   receipt with that q at exactly 1,048,576 units. Rebuild
   it on that meter without more fraction work. Changing
   only the media type gives ordinary data on that meter.
   A second decode of the original on that meter stops.
   A wrong expected Ref still wins before key checking.
6. Show named failures for accepting wrapped q, conflating
   null with an all-zero digest, losing an empty observation,
   swapping observer and issuer, accepting duplicate or
   descending members separately, refusing an ordinary
   assertion for bad contents and resetting the fraction
   allowance inside q. Pass one small named test alone on
   the original first for each mutant. Run just that test
   in a disposable copy. Restore from a saved copy and
   compare. Skip large cases on mutants. Limit time and
   heap, disable core dumps and use at most four workers.
   Follow branch npm safeguards. Run the private check
   and unchanged 101 claims on Node 24.0.0 and 24.14.0.

Only typescript/src and typescript/test change. Keep the
codec separate where practical. If editing the request
decoder, document the copy cost on key refusal. Defer
pin checking, member resolution, truth of the response,
coverage decisions, reads, program evaluation and Replay.
No dependency, workflow, service, other witness or archive
work.
