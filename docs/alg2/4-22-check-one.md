# 4.22 · Can I check the alert with the lab offline?

**Landed in [PR #372](https://github.com/bombadil-labs/rhizomatic/pull/372) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Give Myk a short runnable rehearsal in a prepared checkout. Which
mapping supports the alert? Why does a signed empty answer from M
fail to replace the one from the archive? What did I have to decide
before I opened the file? Keep the fork for the next slice.

Read [handoff §§1–6](../../vectors/alg2/handoff.md),
[files §§2–5](../../vectors/alg2/files.md), [Basis §§6 and 11](../../vectors/alg2/basis.md)
and [Replay §§5, 11, 13, 16 and 19](../../vectors/alg2/replay.md).
Start from [16 §§1–2 and 4](../../spec/alg2/16-files.md),
[15 §§1–4](../../spec/alg2/15-replay.md), [06 §§1–4](../../spec/alg2/06-receipts.md)
and [21 §§1–3](../../spec/alg2/21-lab-authority.md). Follow their links
for identity, proofs, coverage, demand, program and result bytes.
Keep [4.20](4-20-verify-replay.md) and [4.21](4-21-file-members.md).

## What the reader can try

From the repository root, with the existing TypeScript runtime
dependencies, run

    node typescript/trials/handoff/one.ts
    node typescript/trials/handoff/one.ts --without-archive-observation
    node typescript/trials/handoff/one.ts --without-archive-observation --run-again

1. Verify One. Show the budget comparison, the surviving mapping a
   and the withdrawal of b by n. Name the references so the reader
   can find these acts. Show why the archive's empty response at n
   matters. Distinguish a verified prior decision from a conclusion
   about the world. The measurement is synthetic.
2. Same question and authority, missing observation. The prior report
   is unverified. Give no verdict, claim of absence or refusal site.
3. Same gap. In addition, grant a separate execution using only this
   reduced evidence. Show the fresh refusal at instruction 24 apart
   from the verification result. No automatic retry.

Give concise, deterministic stdout with a short guide in the same
directory. Include setup in a clean checkout, input origins, how to
read each result and what it cannot establish. Explain what happens
if a local limit or deferred form interrupts inspection. Use status
0 for a completed check that verifies, 1 for unverified and 2 for
usage or a local interruption. Never report a local stop as a
negative verification. Reject unknown or repeated options before
reading evidence. Keep the experiment on these fixed local inputs.
A Node type-stripping warning on stderr is outside the output check.

For completed checks the exit status reports verification only.
With `--run-again` also print the fresh outcome on a separate line.
Show the Replay digest on success or the digest of the 66-octet
refusal on the reduced file. Both reduced-file commands exit 1.
On the complete file, the fourth command

    node typescript/trials/handoff/one.ts --run-again

must exit 0 and reproduce the full §4 Replay digest `ef150741…`.
Test each fresh outcome line and its absence without authorization.

Keep preparation separate from the consumer. The second and third
commands can build the reduced file first using public file operations,
omitting the exact observation by Ref. Then pass only that new file
to the same consumer. No original file, cached success, scenario name,
omission flag or alternate copy in the consumer. Test the reduced file
directly too. Keep the additional authorization explicit. Do not infer
it from missing evidence.

## What the reader brings

Use two distinct inputs to the check. One is a fixed local collection
of file bytes. The other is T's independent choices and permissions.
Keep the latter in a small, inspectable exercise configuration with
the [table from §6](../../vectors/alg2/handoff/withdraw-pins.json).
A user running these commands adopts the synthetic choices for this
exercise only. Avoid a general policy language.

- Supply the expected Replay digest of §4, One and its import pins,
  root publication Ref and J's role, the exact O1 and E Refs and
  T's decisions about them. Stipulate the §1 use, roster issuer and
  edition by Ref, J's mapping role and the precise premises including
  terms. For the context use the exact roster, roster proof and
  publication proof of §§1 and 4 from their independent fixture files.
  The publication proof occupies 167 octets at
  `7b5c32a66748e3739ffab70be1ba1d93a0998ce0f915b604e0aa6feb70413c6a`.
  The terms occupy 367 ASCII octets. Compare the complete context.
- Give each role a separate constant in T's configuration, using the
  [public test keys](../../vectors/alg2/proofs.md). Choose K as the
  sole coverage issuer and J as observer for every question. Separately
  choose J as roster issuer, J as mapper and J as publisher. Record K
  as the expected sole eligible member under edition 01. Check that
  expectation against the authenticated roster. Never derive coverage
  authority from roster membership or a delivered signature. Account
  for each role separately in the guide.
- Check the signed roster under 21 §2 for the intended use and
  construct g. Authenticate J's publication against the selected
  body from the file. Check authorship separately from admission.
  A rejected premise gives no verified claim or fresh authority.
  Never accept a recorded argument or a signature alone as T's choice.
- Bind the Withdraw revisions, scope, trust, clock, slots, arguments,
  labels, level and permissions of §§1–4 including the repeated M.
  T permits inspection of all items and evidence, disclosure in this
  exercise and repetition of this particular bound invocation.
  Separate consent for a fresh execution covers the same inputs.
  Denying use of an input must work even with all the right bytes.
- Match the exact component and canonical q under the independently
  fixed binding. Establish the issuer, observer and observation Ref
  from T's choices. Refuse missing or ambiguous choices. An absent
  pin is never learned from the evaluation. Keep the eight empty
  responses and their individual evidence.
- In the guide account for each independent input, including size,
  origin, decision maker and work to obtain it. Count pins separately
  from q and supporting bytes. Distinguish stipulations, inputs that
  need actual bytes, and material available from the file that must
  still be checked. Explain how the example obtains the 21 pins
  without receiving the report. The pins already commit through
  receipts to response digests for the stipulated holdings. A pass
  confirms signatures, binding and repetition under those assumptions.
  It cannot establish the original inventory independently. Obtaining
  equivalent authority in a real deployment is an open question.

## What comes from the delivery

Use public top-level modules of `typescript/src` and Node built-ins.
No internal imports, test helpers, borrowed test models, signing,
direct CBOR handling, fixture offsets or private keys. The only
fixture reads for the commands are the supplied file, the independent
table and the three context files above. All other choices can be
explicit constants. No lookup of loose program, publication, row,
coverage or result files. No test dependency in the consumer.

1. Open each envelope and inspect the members under 4.21. Combine
   exact copies across files. Resolve by the digest of the original
   bytes before testing domain. Keep unequal candidates, with no
   first or last winner. Preserve original candidates for the
   consuming check, including refused program bytes. Use 16 §2,
   including body conflicts and exact proof identity. Do not scan
   the file for a likely root. Resolve the four linked items from
   T's expected digest and supply the complete standalone program
   closure and selected publication. Enforce the two program pins.
   A commitment to the exact file is unnecessary for this decision.
2. Use the inspection handles. Recover each strict response from its
   embedded pair in the Basis via the public Value encoder. For each
   distinct row Ref there, supply the corresponding file candidates
   at that request. Use the named coverage bodies and recorded
   authentications in their own roles. Preserve component identity
   and the whole question, including omission versus None. Never
   take the answers or candidates **outputs** as inputs to repetition.
3. Use `verifyReplay` itself. Its private result remains Boolean.
   Only on success project Answer and Candidates and explain the
   received Basis. Use actual links through the calculation and
   received evidence. Trace the selected support to a, the two
   incoming mapping keys, J's author evidence and the decision
   involving n and b. Link the readings at O1 position 1 and E
   position 0 to their bodies. Show evidence for both empty answers
   at n. Print a short human explanation derived from these results.
   Keep the detailed hops testable. No claim about Start or Restore.
4. For a fresh run use the same local evidence with a new binding
   and decision walk. Resolve coverage by the fixed pins and Ref,
   proofs by their exact identity in the evaluation, strict answers
   by component column and full q. Rebuild q from T's binding and
   the entry's index and key via `makeRequest`. An evaluation ordinal
   alone cannot select a fresh answer. No held response for one
   question can fill a gap in another. Use an existing authorized run entry.
   With file member 21 missing, keep its independent pin, the
   receipt and both proofs. Let the actual lookup fail during the
   run. Do not predict the site from an inventory check.

For this exercise accept up to four files and 262,144 file octets
in all, inclusive. Bound the byte input before intake. Existing file
framing bounds the possible member count. Use only the small fixed
fixtures for the local authority inputs. Include all file deliveries
in the limits, even duplicates. Use one intake Work across deliveries
in a check. Keep replay and run limits unchanged.
Index once per fixed snapshot by digest and exact
question, with work proportional to the input, sorting, lookups,
candidate comparisons and actual evidence use. No pass over the whole
delivery per question. State storage and costs outside meters.
Give the consumer its own work record. Count deliveries, file octets,
members inspected, index entries built, digest lookups, candidates
compared during lookup and question lookups. Separate construction
work from lookup work. Count each candidate visited during a search
even if no typed comparison is made. No new general quotas, wire
limits or host service.

## Evidence for merge

1. Run the documented commands in a clean export without tests or
   developer dependencies, with only the five named fixture files
   available. Check text, status and source of every reported value.
   Exercise usage and interruption separately. Typecheck the trial
   with the witness, including the entry file. If extending the
   compiler inputs, include only `trials/handoff` under `trials`.
   Ensure the normal private suite tests the commands and the consumer.
2. Match §§3–4's Answer and Candidates, all four item identities,
   and §6's observation positions. Test every §6 file edit, digests
   included, and the restorations in both orders. Remove each of
   the 54 members in turn. Each single removal leaves One unverified.
   Verify with an unrelated second Replay alongside One, and a
   refused unrelated member. Exercise an interrupted inspection
   separately. Prove unequal candidates survive the index with a
   symbolic collision at its insertion boundary in tests only.
   The commands always use SHA-256. Add a separate file of unrelated
   well-formed members alongside the original, such as `files/filter.cbor`.
   Only intake and indexing costs may rise. Check unchanged digest
   lookups, candidates compared and question lookups. Probe access
   to the delivery after indexing so that a scan which omits counter
   updates is also visible.
3. Check 22 uses and the 21 distinct entries in Basis §11 first-use
   order. Table entry 7 (run entry 6) serves uses 6 and 16, counting
   from zero. Recover the Replay §11 concatenations and the §16
   coverage positions.
   Check 4 and 12 through their own observation and receipt proofs.
   At 19 both pointers lead to member 50. Check the two mapping
   authors, standing and threshold, including n's suppressing link.
   A separately authorized complete run must reproduce One. With
   member 21 missing, check the absent lookup by Ref and the §3
   refusal bytes. Without fresh permission no second run begins.
4. Hold the complete file fixed. Vary T's expected digest, coverage
   issuer, observer, revision, roster choice (edition 02 also lists K),
   intended use, publication proof, terms, disclosure permission
   and execution permission separately. None may verify. Exercise
   both §6 pin controls and a missing pin. Distinguish a failure
   before repetition from a stopped fresh run. Test the premise
   check alone too. With a changed publication or roster signature
   it must fail before the verifier can compare the context. With
   the original edition and a different intended use, fail before
   using g. Show that an extra loose proof cannot stand in for a
   missing body or change the authentication list. Check the file
   count and byte limits at equality and one beyond. For the byte
   limit add a file containing one unrelated member filled with
   220,263 zero bytes, then 220,264. Its 34 framing octets include
   a five-octet Bstr header. Prove intake work accumulates across
   files by reading a file containing just 4.21's Number 1/1 twice.
   Expect two attempts and two units for one distinct member.
   No result from partial intake.
5. Run single faults in disposable copies. Each named test must
   pass alone, fail for the intended reason, then pass on restored
   bytes. Compare saved bytes after each change. Report survivors,
   approximations and earlier stops.
   - Trust the file's Replay digest. Let the evaluation supply a
     missing pin. Take the coverage issuer from the roster members.
     Look up by ordinal alone. Reuse M's observation
     for A. Adopt the roster use from the offered body. Skip
     publication proof verification. Ignore denied disclosure.
   - Choose the first program. Extract One from the publication.
     Drop a differing candidate. Require exact export equality.
     Skip the row body of O1. Use the claimed verdict on failure.
   - Run again on verification failure without consent. Report
     instruction 24 without a lookup. Resolve the absent observation
     from the original file. Take the first mapping in Ref order.
     Skip the second use of entry 7. Reset intake work per file.
     Scan the delivery on each lookup.

Change only `typescript/trials/handoff`, `typescript/test` and, if
needed to include the trial, `typescript/tsconfig.json`. No new
dependencies. If a public operation is missing or the contracts
conflict, stop and report the smallest reproducer. Do not extend
the witness, build a general exporter, run Two or touch a service.
Run typecheck and the full suite on Node 24.0.0 and 24.14.0, then
compare all 101 unchanged claims with the pin byte for byte on
both. Use NODE_OPTIONS for worker heap limits. One heavy job at a time.
