# 4.32 · Which failure can I send?

**Landed in [PR #390](https://github.com/bombadil-labs/rhizomatic/pull/390) · historical brief** for [Unit 4](../../ALG2.md#unit-4). One private
TypeScript PR by Opus 5.6. Change only typescript/src and
typescript/test.

A reader reports `unsupported`. Can the recipient tell whether
the publication was admitted? Which unused import prevented
a run? Can two different failures give identical result bytes?

Use [Result bytes §§8 and 16](../../vectors/alg2/result-bytes.md#16-which-failure-can-i-send)
and the cited programs and publications. Read
[09 §4](../../spec/alg2/09-programs.md#4-validation-binding-and-sites),
[10 §1](../../spec/alg2/10-observations.md),
[11 §§5–6](../../spec/alg2/11-program-bytes.md),
[12 §§1–2 and 4](../../spec/alg2/12-result-bytes.md),
[13 §4](../../spec/alg2/13-invocations.md#4-checking-an-identity),
[14 §1](../../spec/alg2/14-basis.md) and
[15 §3](../../spec/alg2/15-replay.md). Keep the order and
bounds of [4.6](4-6-publications.md) and [4.2](4-2-result-bytes.md).

## Give a colleague the refusal

[Selection](../../typescript/src/publication.ts) already
returns the whole site of a program or binding refusal.
[Result encoding](../../typescript/src/result.ts) takes an
Observation from an observed run. These failures happen
before one can ask to run the selection at any level.

Add `encodeSelectionRefusal(failure, meter?)` in result.ts.
It takes the failed selectPublications return value itself,
narrowed to the alternative with a site, and an optional
ResultWork. Return a PortableResult through the same refusal
writer as encodeObservation. Keep the existing call signatures
and return shapes. A genuine site-bearing refusal qualifies
with or without selected publications.

- Preserve the exact reason, outer root or whole ordered
  site and ordinals from that selection. The cases are
  unsupported and invalid-program from resolution, and
  invalid-binding at [] from checking publication paths.
  Handle an empty site. Admission and framing errors have
  no site and cannot use this entry.
- Check the meter first. Reject misuse with TypeError
  before charging anything. Check origin by identity,
  including through internal imports. Keep a private WeakSet
  of issued, deeply frozen refusals in `internal/publication.ts`.
  Export only a membership test for this set. Do not
  read properties of an unrecognized value. Register
  only actual failures with sites. No exported registration,
  general constructor, acceptance of a caller's reason and
  path, or conversion to a local Observation. Keep the
  entry independent of mutable inputs and any earlier call.
- No repeated admission, resolution, lookup, execution,
  signature work or implied authority. Keep no graph or
  caller input alive for this purpose. The result gives
  the same information at all four levels. It supplies
  no Invocation, Basis, Evaluation or Replay. Do not
  invent four executions to test a single validation.
- Use the existing result limits, error types, inspection,
  projection, hashing and copy rules. No change to wire
  formats, claims or selection work counts. Document the
  new path, its storage and its limits. Keep selection
  independent of result production until asked to encode.

## Evidence for merge

1. Derive the result items by hand from the shared text
   before comparing with any witness output. Rebuild H,
   its edited imports and the selected assertions. Check
   the existing fixture pins. Record the byte and order
   derivations by the tests for the Rust export. Check
   every individual §16 pin, all 48 cases in order,
   all 39 emitted items and the column independently.
   Compare the selection's own reason and complete site
   with the hand answer before encoding. Require no
   selection on failure. Decode the actual result with
   the expected digest. Compare form, reason, full site,
   exact bytes, digest and length. Projection preserves
   the refusal. No fields can be inspected.
2. Check the actual work at the boundary. In the opening
   cases the unsupported assertion causes zero program
   lookups. The supported assertion naming P3 needs one,
   even when P3 is absent. In the grid expect five distinct
   lookups in order, root, H, P, parent of X, X. Missing
   entries count too. Only the KP choice with P present
   checks a path, two steps and one destination. Check
   the three successful selections. Check the original
   [two paths](../../vectors/alg2/invocations.md#12-two-paths-to-p)
   too, including a missing edge and an unequal destination
   at an unused path. Both give the same root refusal.
   Cross a bad path with a bad publication and separately
   with a faulty import. Require the earlier check to win.
3. Close the table and change caller buffers after selection.
   Interleave two failures with different result bytes.
   Re-encode each twice on a reused meter. Mutate returned
   bytes, digests and sites.
   The next inspection and encoding still agree. Try a
   spread copy, inherited object, hostile proxy, standalone
   check and resolution failures, successful selection,
   publication admission and program framing errors,
   a received result, a forged or proxied meter and direct
   imports of changed internals. Check fresh process loads
   starting at each affected public module. Keep the
   unsupported assertion, unsupported program and unknown
   result profile separate. A changed, still legal site
   decodes under its own digest and fails under the old
   one. Repeat selection to expose the wrong site.
4. Count one encoding, one visit per site step, the whole
   output once and the same octets hashed once. No fields,
   label comparisons, decoding or input octets. Work and
   temporary space are linear in the site and output.
   Use the existing private lowering convention. At j = 24
   the instruction fault fits at 3 steps and 91 octets.
   At 2 steps stop before a site visit. At 90 octets
   stop after three visits. Each stop counts the attempt
   but leaves output and hashing untouched. Check zero
   steps at the root. Reuse each failure after the stop.
   Keep the observed refusal path covered too.
5. Probe single faults on disposable copies. Each named
   test must pass alone first, fail for the intended
   reason and have its saved source restored and compared.
   Report approximations, earlier stops and survivors.
   - Give the site-less unsupported error a root site.
     Reject a real empty site. Admit a structural copy
     or proxy. Read a hostile getter before checking
     identity. Reuse the last failure.
   - Skip unused imports. Prefer a missing import over
     a later unsupported child. Use publication contents
     for a missing pin. Check the chosen path before
     structure. Attribute the malformed declaration to
     the output or the bad operand to the import.
   - Drop an outer step. Use the call section for an
     import. Change 24 to 23. Omit the reason from
     the hash. Expose a mutable site or bytes. Charge
     after the wrong limit or emit before checking size.

Run typecheck, the full suite with the spec reporter and
the 101 unchanged claims on Node 24.0.0 and 24.14.0.
Compare claim stdout byte for byte with the agreed pin on
each. Apply the branch install and machine rules, private
temporary files, timeouts, bounded probes, at most four
workers and one heavy job at a time. Stop and report any
conflict with the shared contract. Leave symbolic execution
failures and the Unit 4 exit review separate.
