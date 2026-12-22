# 4.30 · What changes when a store observes another profile?

**Agreed** for [Unit 4](../../ALG2.md#unit-4). One private
TypeScript PR by Opus 5.6. Only typescript/test may change.

A store reports seeing another profile. Should my catalog
grow? If the same store reports otherwise for a key it
cannot supply, can I still use the catalog to answer the
whole question? How much evidence does a complete read
take, even after a successful probe?

Use [Replay §58](../../vectors/alg2/replay.md#58-what-changes-when-a-store-observes-another-profile)
with §§52, 54 and 55 and the existing programs. Read
[02](../../spec/alg2/02-assertion-bytes.md),
[03](../../spec/alg2/03-proofs.md),
[04 §§2–4](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md),
[09 §§3–5](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[12 §1](../../spec/alg2/12-result-bytes.md),
[13 §§1–2](../../spec/alg2/13-invocations.md),
[14](../../spec/alg2/14-basis.md) and
[15](../../spec/alg2/15-replay.md). Keep
[3.65](3-65-census.md)'s access and work rules.
Use only the public test fixtures and test signers.
No new profile decoder, live source, change to limits,
public API or claim edits.

## Evidence for merge

1. Rebuild the changed Census evidence by hand. Derive
   the items, proof order, positions and costs before
   consulting witness output. Keep the derivations by
   the tests for the later Rust export. Use §54 as a
   control. Check both new Refs, the six items and the
   level table. Run Answer and Candidates directly with
   batch permission, produce Basis at Basis and retain
   Replay at Replay. Check the actual levels, selection,
   output bytes and both Basis items. Independently bind
   all four questions. A recipient authorized for the
   full evidence verifies each offline only under its own
   level and pins. For each swapped pin test supply the
   required bodies and proofs. Isolate the roster change.
   Without the batch grant require invalid-binding at
   slots[0] on a fresh run before consulting either source.
   Separately deny the recipient batch permission and
   require verification to fail before evidence access.
2. On execution and after transport start at each output.
   Follow both reports to the probe, component, q and
   table entry. Follow each catalog row to its Header,
   strict use, component row and supporting body. Compare
   actual values at each hop. Reconstruct §54's position
   octets on both paths. Check the unchanged commitments,
   new qualification and which two authentications changed.
   A probe receives no strict rows. Try both Census Basis
   edits in §58 with fresh addresses. Separate calculation
   from checking the prior claim.
3. For changes 1 and 2 under unrestricted L,R run all
   four levels with batch permission and all §55 flows
   allowed. Compare the complete chapter 12 refusal bytes
   and site and require no successful result, Basis or
   Replay. Check both all deliveries, ten pointers
   probes and zero pointers deliveries. Each probe needs
   one pin call and two coverage lookups. Separately deny
   detail's probe flow to R in change 1. Require the same
   site with invalid-binding and zero source callbacks.
   Build each edited conditional claim from §55. Use the
   changed pins, bodies, sorted proofs and recalculated
   digests. Check the report and entry on calculation (R all
   at 6 or R pointers(f) at 9, zero based). Show that
   checking the listed evidence rejects the disagreement
   before repeating the program or asking for strict rows.
   For the positive restriction to L derive all six items
   from §55 by hand. Check the §58 table on execution,
   calculate and verify offline. Poison pointers routes
   to R there while allowing its all question. Check the
   R and R2 refusal control at Replay. Log the routes by
   component name and compare the inventory prefixes of
   the actual questions sent by scan and detail.
4. Close the [Unit 3 cost findings](status.md#unit-3-exit-decision).
   For the new Census use the exact L,R answers in Ref
   order within each response. Count delivered octets and
   candidate entries under the joint limits, separately
   from logical use octets and from the check of listed
   evidence. Each distinct q costs 48 once. Each store
   contributes two coverage bodies of 237 and 198 octets
   and two 167-octet proofs. L adds a 385-octet response
   and bodies of 136, 90 and 114 octets. R adds a 298-octet
   response and two bodies of 115 each.

   | Last work allowed | Joint octets | Joint candidates | Strict bodies copied | Responses decoded |
   |---|---:|---:|---:|---:|
   | Probe step alone | 1634 | 8 | 0 | 0 |
   | Octet limit 2656 | 2359 | 11 | 3 | 0 |
   | Candidate limit 12 | 2657 | 11 | 3 | 0 |
   | Octet limit 2886 | 2772 | 13 | 4 | 0 |
   | Fit at 2887 and 13 | 2887 | 13 | 5 | 2 |

   Use the existing lowered sequence runner with the same
   probe then strict steps and, separately, offline repetition
   of the program with lowered sequence limits. Probe alone
   needs only the supplied sequence. Check the successful
   totals on ordinary program execution too. No interface
   change to lower limits in the public runner. Use fresh
   limits per run. Count two pin calls and four coverage
   lookups. Probe alone asks for no answer. Each two-step
   case asks for both answers in order. At each crossing
   require ExecutionLimit and the indicated partial work.
   The three stops precede copying R's response, reading
   R's first candidate and copying R's last body respectively.
   Use a guarded candidate getter where the caller still
   controls the array. Keep it separate from the charge
   for the whole candidate count.
5. Extend the direct lookup test in batch-limits to cover
   the inventory map alongside the question index and
   strict positions. Use successful unrestricted §55.
   Guard execution, the comparison of listed evidence and
   repetition. Recognize the inventory keys independently
   by the canonical request prefix through the boundary.
   Expect L and R on each path, with repeated lookups for
   the same inventory across keys. Demonstrate separately
   that each path arms the guard. Trap iteration even
   without a comparison or counter change, including
   entries, keys, values, forEach and the iterator. Include
   a positive test that a forbidden walk trips it. Restore
   every hook synchronously in finally. Keep the bounded
   implied-row checks over earlier strict responses intact.
   Document what a probe can miss.
6. Try single faults in disposable copies. Run each named
   test alone green first, require red for the intended
   reason, restore saved bytes and compare after each.
   Report earlier stops, approximations and survivors.
   - Return none-observed for 0. Remove a Header on 0.
     Use the old observation or just the old receipt proof.
     Trust the supplied pin. Trust the reported qualification
     on calculation. Allow a prior batch grant to authorize
     the recipient.
   - Compare across sources. Treat R2 as a new inventory
     because its name differs. Compare only within a key.
     Forget the earlier inventory across calls. Ignore
     unavailable. Move the refusal to the strict read.
     Enforce agreement during Basis calculation. Omit
     agreement in the listed check alone.
   - Charge q twice to delivery. Forgive the last body.
     Reset totals after the probe. Read a candidate before
     the count fits. Decode L before obtaining R. Skip the
     strict delivery after a complete probe.
   - Iterate the inventory map without charging work on
     execution, the listed check or repetition separately.
     Exercise each guarded iteration route.

Follow the branch install and machine rules. Use timeouts
and bounded inputs. Run typecheck, the full suite with the
spec reporter and at most four workers, and the unchanged
101 claims on Node 24.0.0 and 24.14.0. Compare claim stdout
byte for byte with the agreed pin on each. Report any
disagreement with local cost expectations. Stop and report
any shared contract conflict or missing public capability.
