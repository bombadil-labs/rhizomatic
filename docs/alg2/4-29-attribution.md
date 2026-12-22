# 4.29 · Which versions have evidence of authorship?

**Agreed** for [Unit 4](../../ALG2.md#unit-4). One private
TypeScript PR by Opus 5.6. Only typescript/test may change.

A colleague receives three claims naming K and two versions
at L. Which assertion did K sign? Which citations of that
assertion remain visible at time 1? When can a signed report
of a complete response still hide an omission?

Use [Replay §57](../../vectors/alg2/replay.md#57-which-versions-have-evidence-of-authorship)
and [the two versions](../../vectors/alg2/at-references.md#1-source-and-observer).
Read [01 §§1–3](../../spec/alg2/01-values.md),
[02](../../spec/alg2/02-assertion-bytes.md),
[03](../../spec/alg2/03-proofs.md),
[04](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md),
[09 §§1–5](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md),
[12 §1](../../spec/alg2/12-result-bytes.md),
[13 §§1–2](../../spec/alg2/13-invocations.md),
[14 §§1–3](../../spec/alg2/14-basis.md) and
[15 §§1–4](../../spec/alg2/15-replay.md). Keep the exact
questions and their independent authorizations separate.
Use only public test fixtures and the test signers. No
live lookup, new API, changed limit or claim edit.
Keep batch access and call restrictions separate.

## Evidence for merge

1. Rebuild Attribution and compare its bytes and pin.
   Derive each body, key, q, typed response, issuer statement,
   observation and proof independently before consulting
   witness outputs. Compare O1's proof to the published bytes.
   Derive every result, position and item of §57 and keep
   the reasoning with the tests. Report anything a future
   Rust builder would need added to the shared vectors.
   Check the example items and every concatenation.
2. For both selections at all three times run Answer and
   Candidates directly, produce Basis at Basis and retain
   Replay at Replay. Check actual levels, labels, empty
   candidate record where disclosed, exact bytes, time,
   output order and demanded instructions. Compare the two
   Basis items. Bind each of the 24 questions independently
   and verify each claim offline. Check a wrong level, time
   and selection separately for each. Require failure before
   execution. Include history versus zero. A recipient with
   permission to inspect all evidence can verify even a
   claim bound at Answer as in [§19](../../vectors/alg2/replay.md#19-what-survives-a-change-in-disclosure).
   Check the execution grant and indexed access decisions.
   At Reports make every answer callback throw. Require no
   deliveries of strict rows even with complete commitments.
3. On execution and on calculation after transport, start
   at every output row. Follow it to the actual instruction,
   use, key, component and table position, comparing values
   at each hop. Include every key without a result, including
   proof at R2. Check the second use of a shared entry and
   both response forms. Use existing inspection links where
   available. Join separately to the retained evidence by
   exact entry and Ref. Say which joins the reader makes.
   - Follow location rows to versions, bodies and authored
     positions. For each Header follow the separate proof
     question. Compare proof bytes, signer and body. Check
     that the proof row stays out of the 36 authentications.
   - Follow all four incoming keys to O3's exact positions,
     then check the four distinct empty responses at 1.
     Contrast rt and ct, whose row counts and key lengths
     agree. Retain the R3 key at 1, including its body miss.
   - Follow every probe report through the issuer flags,
     observer pins, observations and receipt. Check silence
     and qualification. Record the exact callback order
     during execution. Check that both uses share each
     strict entry and offline inspection reopens no route.
4. Reproduce every withheld delivery, missing observation
   and shortened response in §57. Assert the first refusal
   and full site on fresh runs, no partial results and the
   verification outcomes. At the O2 omission show that the
   location read passed before the author read exposed it.
   Check the purported Full claim at its fresh address,
   including the successful calculation and the failed
   repetition under the replacement pins. With r1Out alone
   added to Reports, require success with just the author
   response delivered. Separately use Full with the original
   coverage but drop O2.0 from the delivered rows. Now
   refuse incomplete at instructions[8]. Supplying the
   other empty incoming response bytes cannot replace
   the missing crt answer at 1.

   Derive the expired pointer case independently. Select
   Reports plus r7Out only. At 1 deliver the crt response
   from 0 with O3 and fresh coverage for its digest at 1.
   Check the receipt and observation before requiring
   incomplete at instructions[15]. Keep this the only
   strict read so a second index cannot mask the fault.
5. Check these local counts at 0. Per pass the twelve key
   pairs occupy 79, 48, six times 45, 50, 63, 63 and 76
   octets. The corresponding q sizes are 127, 94, three
   times 89, three times 90, 98, 111, 111 and 124. Count
   each use at full size. All operands are parameters.

   | Selection | Steps | Operand rows and uses | q octets | Calculation key octets | Unions on calculation |
   |---|---:|---:|---:|---:|---:|
   | Reports | 8 | 12 | 1202 | 649 | 0 |
   | Full | 16 | 24 | 2404 | 1298 | 8 |

   Each selection needs twelve pin calls and 36 coverage
   lookups. Full adds twelve answers. On execution fit and
   stop one short for operand rows, uses and q octets.
   The uses ceiling stops before any callback. The other
   two stop before the final pin at Reports or the final
   answer at Full. Check calculation similarly with key
   octets in place of q octets. Each calculation stop leaves
   11 or 23 request table lookups respectively and zero or
   seven unions.
6. Try single faults in a disposable copy. Run the named
   test alone green first, require red for the intended
   reason, restore saved bytes and compare after each.
   Report earlier stops, approximations and survivors.
   - Merge location rows by locator or version. Drop an
     unsigned Header. Treat an issuer proof as the author's
     proof of O2. Omit a proof miss or an empty delivery.
   - Ignore role or context. Treat omitted context as None.
     Use incoming output order as authored positions. Key
     the lookup by target or by encoded size alone.
   - Treat time zero as history when forming q. Include
     the upper bound when admitting a delivered row.
     Test the target's validity instead of the validity
     of the body containing the pointer.
   - Ignore silence. Change unknown to none-observed.
     Deliver rows for probes. Use a digest for strict rows.
     Pin twice. Reuse one visit as both logical uses.
   - Skip the cross-index implication. Require the location
     rows even when only the author response is strict.
     Trust the conditional calculation. Accept the wrong
     level. Omit repeated q or key charges. Read past the
     last fitting use.

Follow the branch install and machine rules. Use timeouts
and bounded inputs. Run typecheck, the full suite with the
spec reporter and at most four workers, and the unchanged
101 claims on Node 24.0.0 and 24.14.0. Compare claim stdout
byte for byte with the agreed pin on each. Report any
disagreement with local cost expectations. Stop and report
any shared contract conflict or missing public capability.
