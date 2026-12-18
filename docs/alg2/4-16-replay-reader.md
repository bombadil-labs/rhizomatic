# 4.16 · Which evidence does the report name?

**Landed in [PR #355](https://github.com/bombadil-labs/rhizomatic/pull/355) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Which of 42 proofs names the archive observation at n?
Can two proofs that share their first 166 octets both travel?
If the reported Basis changes but both results and the
evaluation stay fixed, which bytes tell the recipient?

Implement the two standalone checks of [15 §5](../../spec/alg2/15-replay.md#5-standalone-checks-and-bounds)
under §§1–3. Start with [Replay §§1–7](../../vectors/alg2/replay.md),
[handoff §§1 and 4](../../vectors/alg2/handoff.md),
[Basis §§6–7](../../vectors/alg2/basis.md#6-which-empty-answer-would-be-missing)
and [files §2](../../vectors/alg2/files.md#2-exact-replay-exports).
Use [01 §1](../../spec/alg2/01-values.md),
[02 §§1 and 4](../../spec/alg2/02-assertion-bytes.md),
[03 §§1 and 3](../../spec/alg2/03-proofs.md),
[04 §2](../../spec/alg2/04-coverage.md#2-the-exact-question),
[05](../../spec/alg2/05-typed-bytes.md),
[06 §1](../../spec/alg2/06-receipts.md),
[13 §2](../../spec/alg2/13-invocations.md) and
[14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Read [10 §3](../../spec/alg2/10-observations.md#3-what-replay-adds)
and 15 §4 for what has to wait.

## Two claims

1. Take the expected domain, one byte view and optionally
   an expected SHA-256 and a work meter. Separate entries
   are fine. Return a sealed item of the requested kind
   with its bytes, length, digest and every field in received
   order. Expose the context and keys as checked Values.
   Link each request to the position of its exact name
   in the revision list. Expose each complete authentication and
   its signer, Ref and signature octets.
2. Follow the [4.5 host rules](4-5-invocation-items.md#what-the-recipient-gets).
   Validate host inputs first, including the meter and
   expected digest of 32 octets. Bound the true extent
   before copying. Own the digest separately. Frame, read,
   hash and retain one snapshot even for shared, overlapping
   or shadowed views. Inspect by position with fresh copies
   of exposed bytes, arrays and records. Sealed Values may
   be shared. No decoding, hashing, callback or scan of
   unrelated entries during inspection. Misuse throws
   TypeError, including a wrong kind of handle. Bad positions
   throw RangeError. Keep these guarantees on direct imports.
3. In order require one complete restricted array with the
   expected literal domain (`invalid-encoding`), integer 2
   and Text "preview.1" (`unsupported`), the exact shape
   (`invalid-evaluation` or `invalid-replay`), then the
   supplied digest if any (`address-mismatch`). Return only
   failure and reason. No site, nested refusal or partial
   item. Hash the whole input once after shape succeeds,
   including on mismatch. Compare two items of the same
   kind by length then octets through the first difference
   inclusive. No digest shortcut.
4. Keep the two readers independent. No request to a store,
   signature check, proof search, execution, production,
   authority decision, premise interpretation, grant or
   verified flag. No resolution of named objects or check
   against bindings, the actual demand set or any other
   item. Fixture extraction, cross-item comparisons and
   finding a proof by observer and Ref belong in tests.
   No file intake or constructor from host fields.

## Which checks are local?

- Replay is exactly five fields with domain
  "rhizomatic.replay". Its last two fields are 32-octet
  Bstrs naming evaluation then Basis. Accept even identical
  digests or zero octets throughout both payloads.
- Evaluation is exactly eight fields with domain
  "rhizomatic.evaluation". After the profile require a
  32-octet invocation digest. Revisions, requests and
  authentications are sequences. Each can be empty.
- Require [Text name, nonempty revision Bstr] in strictly
  increasing name order. Text order compares unsigned
  UTF-8 octets. Keep empty Text, U+FEFF and normalization
  differences. Equal revision bytes under different names
  are allowed. Unrequested names can be present.
- Context is one canonical embedded pair for a named
  record, empty or with any valid fields. Read the complete
  context pair before requiring a named record. Preserve
  Bytes verbatim. An application/cbor field can carry h'ff'.
  Apply no relation, result-label or declaration rules.
- Require [name, index, key, strict, authorities]. Check
  membership of name in revisions as soon as read. Use
  the seven indexes and ten exact key schemas of
  [4.9](4-9-basis-reader.md#what-the-bytes-can-decide),
  including all incoming forms. Require strict increase
  by name then index in Text order, then by the unsigned
  octets of the complete encoded key pair. Compare after
  the key checks and before charging its aggregate nodes.
  Require a Boolean strict flag even for an empty key
  record. A changed flag or roster cannot excuse a repeat.
- Authorities is a nonempty sequence of [issuer Key,
  observer Key, observation Ref] with three 32-octet
  Bstrs. Require strictly increasing issuer octets within
  each request. Allow repeated observers and pins. Each
  request has its own issuer order. No spoke flag,
  receipt or qualification travels in this triple.
- Each authentication is a Bstr holding exactly one
  complete 167-octet chapter 03 proof. Check inner
  framing, signature domain, generation, profile, arity
  and the three fields of lengths 32, 32 and 64. A fault
  inside the Bstr gives `invalid-evaluation`, including
  an unsupported inner profile. Require strict unsigned
  order of all 167 octets across the single list. Keep
  distinct signatures for the same signer and Ref.
  No point, scalar, Ref match or authorship test.

## Work and limits

Use inclusive private ceilings. Exceeding one throws
ExecutionLimit without an item. Tests may lower them
privately. Keep every public path at the defaults.

| Quantity per item | Ceiling |
|---|---:|
| Whole input including envelope | 16,777,216 octets |
| Revisions | 17,408 |
| Requests | 1,024 |
| Authorities per request | 1,024 |
| Authority appearances in total | 65,536 |
| Authentications | 65,536 |
| Type levels per embedded pair | 128 |
| Expanded type plus payload nodes per pair | 65,536 |
| Expanded nodes across keys | 262,144 |
| Fraction units across context and keys | 1,048,576 |

- The revision ceiling allows every root component and
  every retained position of 4.5 to add a name. Keep the
  landed pair reader's order and Number comparison guard.
  Each decode has fresh allowances, even on a shared meter.
- Apply the input ceiling before framing. Finish outer
  framing before generation and profile. Within shape
  check exact arity first, then fields and entries in
  order. Check sequence counts against remaining allowances
  before reading or allocating entries. Check a complete
  key, schema and triple order before adding that key's
  nodes. A malformed or repeated crossing key therefore
  refuses. A valid crossing stops before strict. The first
  fault or crossing reached decides.
- Bound work and storage by bytes, expanded nodes and
  integer work. Use adjacent comparisons and a forward
  pass over revisions for the sorted requests, or an
  equally bounded name index. Decide membership exactly
  in both designs. A present name that sorts before the
  previous request's name continues to its key, where a
  crossing still throws. Never rescan all revisions
  for each request, copy a long revision for every use,
  sort received sequences or allocate from unchecked
  lengths. Check length before opening a proof Bstr.
- Count items begun, input and copied octets, framing,
  hashes and hashed octets, sequences and entries by kind,
  context and key pairs, typed and fraction work, proof
  shapes, name matching, ordering and exact equality.
  Include comparisons and octets examined. Document charge
  points, extra scans, temporary storage and inspection
  costs outside counters. Keep updates private.

## Evidence for merge

1. Derive the bytes of Replay §§1–2 before calling the
   witness. Compare the committed file members, both
   literal blocks per domain and all digests. Rebuild
   every decoded item from inspection with a hand encoder.
   Test every standalone row of §4 and all truncations
   of the §2 items. Use §3 to explain which decisions
   need evidence beyond this reader.
2. Reproduce §5 from the withdrawal file. Show the
   request-to-revision links, compare every triple with
   member 52 and follow the two pins to the exact proofs.
   Distinguish the 42 authentications from the two proofs
   in context and the four indexed ones. Check every edit,
   expected digest and first difference. Compare both
   projections for the changed Basis.
3. Derive §§6–7, including both concatenations, before
   running them. Check every individual decision. Test
   all adjacent request swaps, malformed keys for each
   schema, an empty name in a request, near names, a
   proper prefix, U+FEFF and both spellings of é. Try
   altered proof domains, profiles, arities and field
   lengths even with total length 167. Contrast malformed
   outer framing with malformed contents. Cross faults at
   adjacent phases and check hash counts. Include equal
   signer and Ref with the last octet deciding order,
   two signers for one Ref and one issuer repeated with a
   changed observation Ref. Check equal Replay digests.
4. Fit and cross each ceiling by one. Use private
   lowerings for wasteful or unreachable cases, including
   the aggregate key nodes. Put a present name out of order
   before a key that crosses the fraction budget and require
   ExecutionLimit. With an absent name there, require
   `invalid-evaluation`. Cross the per-pair node ceiling
   inside a tuple context and require ExecutionLimit. Include
   aggregate authority use in a later request, a crossing
   key with competing faults, context and Target sharing
   the fraction budget, and the Number guard. Check
   repeated calls after stops, growth on long prefixes,
   repeated names and a long revision. Exercise true
   extents, shared and detached storage, forged and proxied
   handles and meters, wrong positions, copies, direct
   imports and equality counts. Load each changed source
   module first in a fresh process.
5. Carry the 4.15 review control into "two sources at one
   visit read in encounter order" in
   [pointers-controls.test.ts](../../typescript/test/pointers-controls.test.ts).
   Follow each source contributor
   back to its own read and union row. In particular
   (use 8, row 0) gives read 1, union row 1. Check the
   full projected pointers question without a revision
   for the corresponding entry.
6. Probe these single faults in disposable copies. Run
   each named test alone green, then alone red for the
   intended reason. Restore saved bytes and compare.
   Record approximations, survivors and repairs.

   - Dispatch by received domain. Check generation before
     framing. Accept the wrong profile. Hash before shape.
     Ignore the last digest octet. Compare only digests.
     Retain a caller view. Swap Replay fields. Reject
     equal Replay digests. Accept a forged handle.
   - Sort revisions by encoded length. Use UTF-16 order.
     Collapse equal revisions. Accept an empty revision.
     Skip name membership. Treat a present earlier name
     as absent. Return the first revision for
     every request. Require every revision to be requested.
     Treat context as a tuple too. Parse a Bytes document.
   - Order keys by typed value. Compare only key types.
     Let strict separate duplicate triples. Skip probe
     key checks. Accept integer strict. Order authorities
     by observer. Allow repeated issuers with new pins.
     Require an authentication for each listed pin.
   - Read only proof length. Leak inner unsupported.
     Verify a signature. Sort by Ref first. Merge by
     signer and Ref. Accept a duplicate proof. Reset
     fractions at keys. Reset authority totals on each
     request. Use source read 0's inverse for every read.

Run typecheck, the full private suite at four workers
and all 101 claims on Node 24.0.0 and 24.14.0. Compare
claim stdout byte for byte with the pin. Follow the
branch's machine and install rules. Limit changes to
typescript/src and typescript/test. No changes to spec,
vectors, dependencies, claim runner or earlier behavior.
