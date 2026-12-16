# 3.20 · What can a failed request still reveal?

**Landed in [PR #312](https://github.com/bombadil-labs/rhizomatic/pull/312) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. A reader has the archive's signed
claim but lacks its response. Another request exposes a
conflict with a body supplied for the failed request. Which
refusal survives? Can two answers agree about the inventory
even when one reports unavailable?

Combine [3.18](3-18-coverage.md) and [3.19](3-19-response.md)
over **a fixed sequence of already demanded component requests**.
Check encountered identity and inventory qualification across
the sequence. Keep the individual results available internally
for later work on [closure](../../spec/alg2/08-discovery.md#5-closure-under-failed-requests).
This step alone establishes neither a successful instruction
nor consistency of the returned rows.

Read [04 §§1–5](../../spec/alg2/04-coverage.md),
[06 §§1–4](../../spec/alg2/06-receipts.md),
[01 §4](../../spec/alg2/01-values.md#4-body-identity-and-evidence),
[02](../../spec/alg2/02-assertion-bytes.md),
[03 §§3–4](../../spec/alg2/03-proofs.md),
[05 §§3–4](../../spec/alg2/05-typed-bytes.md),
[10](../../spec/alg2/10-observations.md),
[13 §2](../../spec/alg2/13-invocations.md#2-source-choices)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Use [coverage §§1–7](../../vectors/alg2/coverage.md),
[receipts §§1–6](../../vectors/alg2/receipts.md),
[proofs](../../vectors/alg2/proofs.md) and
[handoff §4](../../vectors/alg2/handoff.md#4-what-must-travel).

## One comparison over supplied demands

1. Each position supplies the mode probe or strict, the
   caller's expected checked q, independently chosen issuer
   roster with observation pins, and the 3.18 lookup for
   that demand. Strict also supplies its own standalone
   response or explicit null and 3.19 candidates. Never
   read response or candidate fields on a probe. An empty
   sequence passes with zero results and no lookups.
2. As before, the caller has established all bindings,
   including the common clock, permissions and fixed trust
   choices. It supplies the demands to compare and keeps
   their component names and sites by position. Different
   bindings can have byte-identical q. Keep both uses, even
   with identical evidence. Never use q alone to share a
   pin, lookup, claim or candidate pool. Each position gets
   an independent traversal. Reuse within a position follows
   3.18. No cache across positions or calls. The check
   assumes a common clock and does not detect mixed clocks.
3. Check the coverage at each position in input order.
   Apply all the [3.18 rules](3-18-coverage.md#one-decision-inside-a-probe),
   including which members are reached. For strict, check
   **all** supplied body candidates under chapter 02 even
   when coverage failed, reported unavailable or the
   response is absent. Check the typed response and rows
   only with successful complete coverage and a supplied
   response, exactly as in 3.19. Retain individual success
   independently of disagreement elsewhere. A probe with
   established unavailability succeeds. Strict in that
   situation fails. Continue after semantic failures and
   disagreements through the last demand.
4. Compare encountered bodies across **all** uses. This
   includes uses within one demand. When coverage fails,
   also compare that demand's candidates with each other
   and with its reached coverage bodies. No earlier check
   has done so. Include every accepted body at a demanded
   coverage address, even a malformed observation or one
   lacking a proof.
   Exclude a wrong-address delivery there. Include every
   accepted strict candidate regardless of use or time.
   Equal bytes at one address agree. Unequal bytes at one
   address conflict. A conflict already found within one
   traversal also wins. This comparison supplies no body
   to any lookup, component or row check. Do not resolve
   targets or follow a list across demands.
5. Compare the qualifications of established coverage
   decisions, including probes and unavailable reports.
   Group by exact source, revision, boundary, generation
   and profile. Preserve field boundaries. Exclude cutoffs,
   effective time, name, trust, index and key. Require one
   qualification per inventory. Unknown is a qualification,
   never a wildcard. Digest and disposition agreement in
   3.18 remains local to each demand. No inference between
   the returned rows here, even within one component.
6. Return only `identity-conflict` if any conflict was
   encountered. Otherwise return only `incomplete` for
   any failed individual demand or inventory disagreement.
   No public results, partial evidence or failing position
   on refusal. On success give direct positional access
   to the mode and 3.18 Coverage, and for strict the 3.19
   IndividualResponse. Let readers use the existing
   inspections and checked Set without rechecking. Require
   RangeError for bad positions and TypeError for forged
   handles and malformed host inputs. Host errors and
   ExecutionLimit escape without a semantic decision.

The internal joint step returns, on a semantic refusal as
on success, one entry per position in input order. Each
entry has the mode, the checked q, and the Coverage or its
failure. A strict entry also has the IndividualResponse or
its failure. A failed entry supplies no rows. The public
entry point drops all entries on refusal. A host stop
returns none.

Use one implementation of each check. Factor private
traversals as needed. In particular, passing only successful
handles across the comparison loses failed evidence. Avoid
decoding, hashing, verifying or looking up a second time
to recover it. Keep existing entry points, refusal order
and charges. Clarify that 3.19's retained octets exclude
the extra copy of proof contents per row, or count those
copies and document the change. No public label function,
observer of private bytes or unchecked way to seal results.

## Work and ownership

Snapshot the whole input before calling any lookup. Read
each slot and field once. Use real view extents and copy
each supplied byte view as read, response before candidate
entries. Use immutable handles directly. Snapshot each
lookup reply as in 3.18. Call providers with just the copied
Ref and no private receiver. Exceptions propagate unchanged.
Later mutations of inputs, replies and inspection copies
cannot affect any result. A nested call has independent
indexes, limits and evidence.

Keep the individual ceilings. Add these inclusive limits
for one call, fresh even on a reused meter. They bound
private work only. Some individual maxima are intentionally
unreachable here. A 16 MiB response leaves no room for q.
With 4,096 strict candidates there is no room for coverage
deliveries.

| Total | Limit | Charge before |
|---|---:|---|
| Demands | 1,024 | Reading entries |
| Roster entries | 4,096 | Reading each roster's entries |
| Reached member references | 65,536 | Following each eligible list |
| Delivered candidates | 4,096 | Reading each strict candidate array's entries or either array's entries in a lookup reply |
| Delivered octets | 16,777,216 | Copying each charged view |

Count strict body candidates together with coverage body
and proof candidates, even repeats and refused inputs.
Octets include each expected q's wire length, each supplied
strict response and all the candidates above. Charge
checked q by length without copying it first. Roster fields
and lookup arguments are separately bounded fixed widths.
Share one [fraction budget](2-1-fractions.md) across all
decodes, including embedded keys. A reused meter keeps its
charges. No fresh reduction for an already checked q.

Use keyed indexes with one representative per address and
inventory. Compare each repeat with its representative,
never all earlier copies. Count visits, lookups, deliveries,
octets, distinct addresses, inventory groups, body hashes
and signature checks by meters or probes. Report costs of
copies, refusal paths, keys, storage and work outside the
meters. Charge against supplied inputs and reached lookups
only. No storage scan.

## Evidence for merge

1. Independently derive [coverage §7](../../vectors/alg2/coverage.md#7-what-can-a-failed-request-still-reveal).
   Confirm all fourteen lengths and hashes. Run D and V in
   both orders with real author proofs. With Y2 expect two
   demands, one inventory, four lookups and verifications,
   five distinct body addresses, nine delivered candidates
   and 2,188 octets including both q. Recover H and A
   through the strict result and U2 through the probe.
   Check all inventory variants. Also change a complete
   probe to qualification 0 with a different key and new
   evidence. Compare 0 against 1 and 2 separately. Put an
   unrelated inventory between two disagreeing demands.
   Check the same q under separate bindings with different
   dispositions and, separately, different digests.

   Through the internal step check three refusals.

   - D with V under Y1 keeps D's row leading to A and V's
     unavailable Coverage.
   - D with V lacking J's proof keeps D's row and marks V's
     coverage failed.
   - D without H keeps D's Coverage and marks its response
     failed, beside V's success.

   The public call returns only the reason each time.
2. Run every conflict case in §7, reversing demands or
   candidate deliveries where possible. Use the real
   joint comparison with an internal symbolic
   address only there, after local resolution. Require
   the original refusal without the collision where
   appropriate. Check exact reached addresses. Include
   three demands with early inventory disagreement and a
   later collision, a conflict inside one lookup, and an
   out-of-time candidate. The internal test route must
   never issue a sealed result under a symbolic address.
3. Run the [21 Withdraw demands](../../vectors/alg2/coverage.md#6-what-backs-each-response-at-withdraw)
   together, strictly, in table order and reversed. Use
   one copy of each required supporting body per question
   and the [stipulated coverage](../../vectors/alg2/receipts.md#all-21-questions-at-withdraw).
   Expect 16 rows, 15 supporting body deliveries, five
   distinct supporting bodies, 47 distinct addresses in
   all, four inventories, 42 lookups, 46 verifications
   and 27,993 octets. Withhold just response 17. Require
   incomplete even though coverage still succeeds. Change
   only that demand to probe and require success. Withhold
   its observation proof instead and require incomplete
   even for probe, without losing later lookups.
4. Check the four correct-key refusals in §7 and their
   successful controls under the matching requests. Check
   repeated q with separate trust inputs, including
   [P alone and P with SJ](../../vectors/alg2/receipts.md#6-who-agreed-that-the-archive-answered).
   Require both rosters in the successful results. Withhold
   the proof of Z from one delivery only. The other delivery
   cannot repair it. Test
   zero demands, poison strict getters on a probe, one
   lookup changing later pins and response bytes, changed
   replies and returned copies, bad handles, nested calls,
   reused meters and an exception after a semantic failure.
5. At each aggregate limit show an exact fit and one over.
   Use missing pins for roster tests. For members use two
   demands, each with one eligible list, of 1 and 65,535
   absent Refs, then 1 and 65,536. Stop before following
   the second list. Split candidate and octet totals across
   at least two demands, and across strict and coverage
   inputs. Every demand must stay within its individual
   ceilings, so only the joint limit can stop the call.
   Use small empty entries or one refused zero-filled
   delivery for these. Check stops before the offending
   entries or copy. Split fraction work across demands.
   A candidate with numerator and denominator widths
   1,023 and 1,025 from 3.19 leaves one unit for H in D.
   Use the candidate in a separate strict demand with
   missing coverage. Its body still spends those units.
   At widths 1,024 and 1,024 the next unit must stop.
6. Show named failures for dropping encounters on failed
   coverage, skipping candidates without a response,
   ignoring a reached unauthenticated body, ending at the
   first disagreement, comparing bodies only between
   different demands, discarding an individual success
   after a joint refusal, lending a body across demands,
   reusing coverage by q alone, reading rows on a probe,
   requiring one disposition or digest per q across
   demands, ignoring unavailable qualifications, treating
   unknown as a wildcard, including cutoffs in inventory
   identity, concatenating coordinates without boundaries,
   resetting any joint count between demands, resetting
   fraction work between demands and omitting each of
   the four value-to-key checks in §7. Run each small
   named test alone unchanged first. Then run only that
   test on its mutant in a disposable copy. Restore from a
   saved copy and compare each time. No large cases on
   mutants. For the reset mutants use small private test
   ceilings on the same accounting path, with identical
   ceilings for control and mutant. Never enlarge a limit
   or expose a caller override. Keep inputs small even if
   guards are missing. Bound time and heap. Disable core
   dumps and use at most four workers.
   Follow branch npm safeguards. Run the private check
   and unchanged 101 claim cases on Node 24.0.0 and 24.14.0.

Only typescript/src and typescript/test change. No new
dependency or service. Defer implied rows, probe relation
and union assembly, binding, acquisition, recursive reach,
instruction order and sites, Basis and Replay. No other
witness, live account or archive work.
