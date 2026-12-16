# 2.3 · Recover the same signed claim from AT JSON

**Landed in [PR #285](https://github.com/bombadil-labs/rhizomatic/pull/285) · historical brief** of [unit 2](atproto.md#unit-2). One private TypeScript PR.
A reader gets an inline proof as JSON and the body from a second account,
possibly by blob. Can the reader recover the same signed file, even if
the service changed field order or omitted base64 padding? A duplicate
field or a rounded size must never become an accepted delivery.

Use [chapter 17](../../spec/alg2/17-at-records.md) §§1–3 and 5, the
[Lexicon](../../spec/alg2/pub.rhizomatic.object2p1.json), the
[record cases](../../vectors/alg2/at-records.md) and the landed
[binary operations](2-2-at-binary.md). Work offline on the record value
alone. A later transport must preserve that value's raw bytes.

## One representation change

Keep the binary API and behavior. Provide equivalent preparation,
carrier check and delivery inspection for JSON. Names are local.

1. Prepare from one exact member. Return the same facts, binary record,
   outcome and optional blob as binary preparation, plus a UTF-8 JSON
   record as Uint8Array. Emit padded standard base64. Do not prescribe
   field order or whitespace. A blob stays separate from the descriptor.
2. Check one delivery with raw JSON bytes replacing the binary record.
   Require the same argument kinds and metadata. Never guess the format.
   Check location first. At step 2 validate the JSON and reconstruct
   the exact binary record. A fault here gives `invalid-record`.
   Compare the advertised CID against the binary record at step 3.
   Use the same checks, order, reasons and results as binary intake
   through the member digest. No failed carrier supplies a candidate.
3. Inspect from raw inputs. Check the carrier once, then apply chapter
   16 §2. Keep the candidate on member refusal. Preserve the separate
   carrier check when inspection throws. Keep the per-operation budget,
   unproven inclusion and ownership rules of 2.2. No re-signing.

Share binary construction and checks. Never use a caller's prior parse
or check. In particular, whole-object JSON.parse alone loses duplicate
names and the difference between 32769 and 32769.0. Reject unknown or
repeated decoded fields at every level. A decoder that discards base64
whitespace, substitutes another alphabet or ignores pad bits cannot
establish the exact spelling. Check the raw link's own spelling and
codec at step 2, even when the blob is missing.

## Bounds

For this private witness allow up to 524,288 raw JSON octets per
record, after location and before snapshot or parse. Above that throw
`ExecutionLimit` with no outcome. This local ceiling accommodates even
a 43,692-character data string spelled entirely with six-octet JSON
escapes and leaves room for whitespace. Whitespace itself has no wire
limit. The separate blob keeps its chapter 17 limits.

Use linear work in the supplied record and at most one blob plus
existing member costs. Bound decoded sizes before allocation. The
largest padded inline base64 and the first overlong one both have
43,692 characters. Check the actual octet count. No recursion over
arbitrary nesting or generic data tree is needed. Keep input bytes
stable across checks, including shared storage. Report passes, copies
and any unmetered work. Defer limits on a server response as a whole.

## Evidence for merge

- Read the three JSON fixtures and match their binary records, keys,
  CIDs and outcomes. For B check carrier success and deferred inspection.
  Check emission against the values of A and P. Exercise §5 boundaries
  in both directions, including Large's exact descriptor, Inline,
  Maximum and Over's preparation refusal. Use independent expected
  values. Recover the 278- and 32,970-octet files with pending proof
  first, repost, reversal and a mixed binary and JSON delivery. Check K.
- Cover all applicable §3 JSON decisions and §6, including the four
  binary regressions. Check duplicate decoded names with *different*
  values as well, correct value last. Include extra fields. For every
  permitted field at every object level, test its omission and a repeated
  name separately. Include invalid escapes, a trailing comma, a wrong
  raw link codec and an oversized inline payload. Pin precedence from
  bad location through malformed JSON, wrong CID, wrong key, absent
  or substituted blob and inner refusal. A correct B with no blob gives `blob-unavailable`.
- Test an exact-budget fraction and a host stop through JSON. Check
  a valid A padded with spaces to the exact local ceiling, then one
  more space. A bad location still wins. Include deeply nested invalid
  input below the ceiling and shared storage. Modify caller bytes
  after return and check retained evidence.
- Run `npm ci`, `npm run check` and the 101 portable claim cases on
  Node 24.0.0 and local Node 24. Show named failures when separately
  allowing duplicate names, accepting nonzero base64 pad bits,
  accepting 32769.0 for size and ignoring the descriptor's `mimeType`.
  Use disposable copies with a timeout, bounded Node heap and at most
  four workers. Restore saved copies.
  Report revision, commands, exits and gaps. Return disagreements to Astra.

Edit only `typescript/src/` and `typescript/test/`. No new dependency,
fixture edits, general JSON library, network, server, account, retry,
repository proof, archive or release work.
