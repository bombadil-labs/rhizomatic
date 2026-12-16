# 2.4 · Check one bounded getRecord reply

**Landed in [PR #286](https://github.com/bombadil-labs/rhizomatic/pull/286) · historical brief** of [unit 2](atproto.md#unit-2). One private TypeScript PR.
A service can return a perfectly signed claim at the wrong path. It
can also return two values and let a JSON parser silently pick one.
Can a reader detect both before admitting anything?

Work offline on one complete success body from
[getRecord](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/getRecord.json).
The endpoint requires uri and value. Its optional cid is essential to
[chapter 17 §3](../../spec/alg2/17-at-records.md#3-checking-a-candidate).
Keep the rules below local to this reader. There is no new wire format.

## One operation before the existing checks

Take an independently established repository DID, the requested record
key and raw response bytes. This is a read by key in the fixed collection
with no requested version. Expect strings and a Uint8Array. Wrong kinds,
an empty DID or a key outside [17 §1](../../spec/alg2/17-at-records.md#1-one-member-per-record)
are caller errors (TypeError). The caller establishes the DID's syntax
and authority, keeps failed observations and handles transport errors.

1. Allow up to 1,048,576 response octets inclusive. This leaves room for
   the record and wrapper. Above it throw ExecutionLimit before copying
   or parsing. Fix the view extent once. Snapshot shared storage.
2. Require one complete UTF-8 JSON object with the whitespace and BOM
   rules of 17 §2. Accept exactly uri and cid as strings and value as
   one JSON value, in any order. Compare decoded names. Require each
   once, including when spellings differ. Require Unicode scalar strings
   for wrapper names, uri and cid. Any failure of this step gives local
   `unavailable`, including invalid UTF-8 anywhere in the reply, broken
   JSON syntax, a missing, extra, repeated or mistyped wrapper field
   or an unpaired surrogate in a wrapper name, uri or cid.
   This deliberately narrow adapter may reject service extensions.
3. Require the decoded uri to equal
   `at://<DID>/pub.rhizomatic.object2p1/<key>` exactly. Otherwise give
   `unavailable`. No handle resolution, redirects, URI rewriting or
   fallback to the returned path. An unavailable reply supplies no
   delivery and establishes neither absence nor vacancy.
4. Return the inputs to [2.3](2-3-at-json.md) as a Delivery with no
   revision or blob. Use the caller's location, the decoded cid unchanged
   and an owned copy of the exact value token, including any whitespace
   inside it. Exclude the colon and surrounding wrapper whitespace.
   This is an unchecked delivery. Never use a computed CID in place of
   a missing one. A supplied empty or malformed scalar CID string still
   goes to chapter 17. No claim of freshness, repository inclusion or signer.

Inside value check only the [JSON grammar](https://www.rfc-editor.org/rfc/rfc8259#section-2).
Preserve duplicate inner names, unpaired surrogate escapes and numeric
tokens such as 32769.0 for the record reader to reject. A JSON scalar
such as null is a supplied value. Pass it through. Never reserialize
value. Use existing JSON carrier and inspection operations on the
extracted bytes, adding a separately supplied blob when appropriate.
Keep the 524,288-octet record ceiling at that later check. No new batch
or verification API.

## Work and expansion

Use linear work in the reply and bounded storage. No recursion over
caller-controlled nesting. Do not build a generic value tree. Count
the supplied octets once in Work.framed before UTF-8 decoding for each
of the wrapper and record operations, even on malformed UTF-8. Avoid
double counting successful reads within either operation. Count actual
copies and retention separately. Unexpected host failures propagate.

One valid 8 MiB blob can contain over a million small pointers. Bound
object expansion in the shared [assertion codec](../../spec/alg2/02-assertion-bytes.md#4-acceptance-and-cost).
Allow 65,536 pointers per body inclusive, a local ceiling that leaves
every inline body and the largest single-Text blob in range. Check the
count once at the existing nonempty list check in encoding and decoding,
before visiting any pointer. Above it throw ExecutionLimit without a
semantic result. Preserve earlier checks including framing and binding.
Use the checked count throughout. No cumulative quota across bodies.
Carrier-only checks never decode the body. This limits one allocation
source, with no guarantee for a whole batch or peak process memory.

## Evidence for merge

Use [the record cases](../../vectors/alg2/at-records.md) and the examples
below. Astra derived the offsets and lengths from the literal wrapper
and fixture bytes. Do not generate expected results from the witness.

- Let U be the URI above for did:web:lab.example and each fixture's
  key. Use C for its published record CID. Replace V in
  `{"uri":"U","cid":"C","value":V}` with the corresponding JSON fixture
  stripped only of surrounding whitespace. A, P and B start their
  values at byte offset 200 and total 380, 500 and 439 octets respectively.
  Check byte equality after extraction, also with value first, escaped
  wrapper names, escaped slashes and whitespace around the token.
  Recover the 278-octet signed file with P first. Repeat with Large
  and Proof from §5 and a separate blob. Check the missing blob first.
- For each wrapper field try omission and duplication, including
  `"value"` beside `"v\u0061lue"` with a different value and the correct
  value last. Include an extra field, wrong URI under each component,
  non-string cid, `"cid":"\ud800"`, truncated JSON, trailing data and
  an error object.
  All give `unavailable`. A nested string containing braces, a quoted
  field name and a non-ASCII character must survive extraction exactly.
  Check a deeply nested valid value below the ceiling.
- Inside value, try B's size as `032769`, a trailing comma in A,
  mismatched brackets `[}`, `nul`, a bad escape `"\x"` and a raw control
  character inside a string. Each breaks the reply's JSON grammar and
  gives `unavailable`. Supply each value's bytes directly to 2.3 and
  expect `invalid-record` instead.
- Duplicate data inside A and change B's size to 32769.0 in separate
  replies. Extraction succeeds and carrier checking gives `invalid-record`.
  Check null as the value, an empty CID on A and P's CID on A. Expect `invalid-record`
  for null and `record-mismatch` for both CID substitutions.
- Check both byte ceilings at the limit and one above with whitespace.
  Show the wrapper and record charge on an invalid final UTF-8 octet
  after spaces, with no hash or candidate. Change caller storage after
  success. Include a shared input and a simulated host error.
- In A replace its final eight octets by `9a 00010000` then 65,536 copies
  of `83 6178 8200 f5 f6`. Expect 458,827 octets and SHA-256
  `307495435233f23012b7f8056dbd1019559e4a9ba3a42ef7edefae4f9a7c03fb`.
  Increase the count and repeats by one. The 458,834-octet body with Ref
  `bbc0e7922d5c75504908d0f5dcf7d94e976e40b8e683d0ac5019368a1da6b256`
  passes the carrier with correct identifiers but stops inspection.
  Test both codec directions, a throwing first pointer getter above
  the limit, truncation and a foreign generation. The hashes come from
  SHA-256 of these literal constructions.
- Run `npm ci`, `npm run check` and all 101 portable cases on Node 24.0.0
  and local Node 24. Show named failures after separately accepting
  repeated value, skipping the grammar check inside value, skipping
  URI equality and omitting the pointer limit.
  Use disposable copies, a timeout, a bounded Node heap and at most
  four workers. Restore saved copies. Report revision, exits, passes,
  costs, gaps and any disagreement.

Edit only `typescript/src/` and `typescript/test/`. No new dependencies,
shared fixture changes, HTTP client, server, account, upload, retry,
archive or release work. Enforcing limits while streaming a response
and checking actual service behavior belong to the server trial.
