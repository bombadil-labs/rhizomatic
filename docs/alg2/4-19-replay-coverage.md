# 4.19 · Who vouched for each recorded answer?

**Landed in [PR #358](https://github.com/bombadil-labs/rhizomatic/pull/358) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Why does S2 with UJ pass for one question and fail when
the other archive questions return? How can a receipt
with a digest of 32 zero octets pass this check? Which
proof in the two-name example supports just one entry
after z changes its trust choice?

Check the signed coverage of **the entries listed** in
one evaluation. Finish the independent comparison of
issuer sets and pins in [15 §4](../../spec/alg2/15-replay.md#4-what-a-recipient-checks)
and check the coverage evidence of §§1–2. Report exactly
which authenticated statements support each position.
This is a local inspection before repetition. It can
succeed for entries the program never demands. Leave
rows, actual demands, strict flags as inferred from use,
execution and verification of the prior claim for later.

Read [Replay §§1–16](../../vectors/alg2/replay.md),
[receipts §§1–6](../../vectors/alg2/receipts.md),
[handoff §§1 and 4–5](../../vectors/alg2/handoff.md),
[01 §4](../../spec/alg2/01-values.md),
[02 §§2–4](../../spec/alg2/02-assertion-bytes.md),
[03 §§3–5](../../spec/alg2/03-proofs.md),
[04 §§1–4](../../spec/alg2/04-coverage.md),
[06 §§1–4](../../spec/alg2/06-receipts.md),
[10 §3](../../spec/alg2/10-observations.md),
[13 §2](../../spec/alg2/13-invocations.md)
and [15](../../spec/alg2/15-replay.md).

## Inputs and authority

1. Require a genuine [4.18 description](4-18-replay-question.md).
   It supplies the matched evaluation, every recorded request’s
   sealed q and its original recipient column. The caller
   independently authorizes this inspection of the listed
   questions and has local access to the corresponding fixed
   evidence. No permission to query stores, disclose the
   questions or run a program follows from the description.
2. Require a local synchronous function of (recipient column
   position, q) returning the independently accepted roster
   for that binding and question. Use [3.18](3-18-coverage.md)
   roster entries, or null for no established roster.
   The caller has established the trust coordinates’ meanings
   and fixed the pins under 06 §3. Its choices must be stable
   under that binding, including across calls. Stability
   is a caller premise. Repeating (column, q) would repeat
   a triple, which the evaluation reader already rejects.
   Supply just the column position and q. Equal q alone
   never permits borrowing another column’s choice.
3. Require a local synchronous resolver by Ref over one fixed
   authorized collection of observation and receipt bodies.
   Pass just an independent copy of the Ref. Accept an array
   of candidate body views or null for absence. No proof
   input here. Use a free function call for both callbacks.
   No ambient search, network, component route or access
   to the claimed Basis, response rows, context documents,
   indexed proofs or extra files. Keep the four earlier
   items unchanged. No producer record as evidence.

## One check

Use this private order. It does not prescribe execution
order for a program.

1. Check meter, private limits, description and both functions
   in order. Even the empty table needs genuine inputs.
   Misuse throws TypeError. Count the check after preflight.
2. In evaluation order ask for each roster once. Snapshot
   each immediately before another callback. Use the 3.18
   rules including count before entries, real view extents,
   single reads, copies and duplicate issuer rejection.
   Sort by unsigned issuer Key. Compare the count and then
   every (issuer, observer, observation Ref) in order by
   exact bytes. A null or empty roster, missing pin or
   discrepancy fails the comparison. Return the negative
   at the first failed roster comparison, with no further
   roster calls. Otherwise complete every comparison before
   indexing proofs or asking for bodies.
3. Fit the evaluation authentication count, then index its
   proofs once by exact Ref. Keep the original positions
   and complete bytes in wire order within each group.
   A group can include multiple signers. Do not assume
   those positions are adjacent or that a proof has been
   verified. Proofs beside the report never participate.
4. Use a single [3.20 comparison](3-20-demands.md) of the
   entries as probes, including the ones marked strict.
   Pass the matched q and owned roster for each position.
   Use the genuine comparison and [3.18 traversal](3-18-coverage.md)
   without symbolic addresses. On each lookup select
   **only the first recorded proof for that Ref**, or
   none if absent. Use the original address for selection
   before giving the resolver a copy. For a null reply
   pass null. For an array, even an empty one, supply the
   body candidates together with the selected proof if any.
   Let 3.18 validate the body, address, author, proof and
   exact question. When the first proof is invalid or
   a co-signature, no later one can make the exact set
   pass. This shortcut is private to checking a fixed
   report. Leave ordinary acquisition unchanged.
5. Preserve the full traversal. Resolve once per reached
   address within a position, independently again at the
   next position. Follow members only of eligible authenticated
   observations. Check all such members, issuers and entries
   even on a semantic failure. Compare encountered identity
   and inventory qualification across positions. A failed
   comparison gives a negative. Next reject an unavailable
   decision at any strict entry. For false accept either
   disposition. Require no result rows, even for true.
6. Group the established observation and receipt occurrences
   by exact Ref. Use only the bodies accepted in the
   decisions. Silence has an observation and no receipt.
   In a pass each speaker has exactly one receipt. Distinct
   receipts by the same issuer for the same q would differ
   in disposition, qualification or digest (04 §3, 06 §2).
   In evaluation authentication order require each proof
   to have a reached body. For each first proof rely on
   the comparison that accepted it. For each additional
   proof verify once under chapter 03 with that established
   Ref and claimed author. Use the existing predicate and
   require author support. Do not decode or hash the body
   again. Stop on the first unaccounted or invalid proof.
   No receipt, even one with another valid signature,
   replaces its missing observation.

The first proof suffices for the traversal because all
proofs of a given body must authenticate the same author
in a passing report. At two names, one original route may
have supplied X and the other X′. Giving both to both
positions could exceed the producer’s delivery allowance.
A single proof per lookup and one further check of the
other proof suffice. This choice inside the verifier
says nothing about the sender’s deliveries.

## What the caller can keep

A negative has only `ok: false`. No site, reason, partial
evidence or new refusal. Propagate host exceptions and
local stops unchanged without a result. On success return
a sealed description with the original match. Provide
direct positional access in both directions.

- From an entry recover the disposition, qualification,
  complete digest or null, and issuer positions in evaluation
  order. From each issuer reach its observation and receipt
  or silence. Expose the exact body bytes, Ref and claimed
  author for each reached body.
- From that body reach **every** authentication position
  in wire order. From an authentication reach the body
  and all (entry, issuer, observation or receipt) positions
  in entry then issuer order. The evaluation already
  exposes each proof. No invented route links. Do not
  present the internal one-proof traversal as the complete
  proof set.
- Require counts and access by position with constant
  work plus the size of the returned bytes. Share a body’s
  two lists across its occurrences and proofs. No scan,
  callback, decoding, hashing or verification on inspection.
  Copy mutable outputs. Host misuse including forged, proxied
  and wrong-kind handles throws TypeError. Bad positions,
  including a missing receipt on silence when requested by
  position, throw RangeError. Keep constructors, borrowed
  buffers and checked intermediate state private even on
  direct imports.

No verified flag, reusable permission, new wire form,
file reader or change to earlier entry points. A future
verifier must bind afresh and check the actual demands
within that execution.

## Work and limits

- Keep the [3.20 limits](3-20-demands.md) and single
  comparison budget. Fit the count of entries (1,024)
  before the first roster call. Fit the aggregate roster
  count (4,096) as each roster arrives before reading
  entries. Keep the individual 1,024 bound. Charge each
  q once in full, including repeats, and all delivered
  candidates including first proofs and rejected bodies.
  The comparison allows 65,536 followed members, 4,096
  candidates and 16,777,216 octets. Keep the earlier
  per-position limits. Check the joint delivery limits
  after indexing and before the corresponding work in
  3.20. Account for the preflight roster copies if the
  comparison takes a second snapshot.
- Separately allow 4,096 distinct recorded authentications
  before building the index. Every proof retained by 4.17
  came from at least one delivered candidate. A larger
  evaluation can decode under 4.16 and still stop locally.
  Charge the actual extra proof checks independently of
  candidate delivery. All ceilings are inclusive. Allow
  private lowerings only. The first crossing throws
  ExecutionLimit before the crossing work.
- Beyond the earlier work, require linear storage and at
  most O(N log(N+1)) work on N authorities, proof entries
  and body occurrences together, plus linear work on the
  supplied octets. No all-proofs search per Ref or list
  of all proof and occurrence combinations.
- Count checks, positives and negatives, roster calls and
  comparisons, indexed proofs, lookups, the joint work
  including verification, additional proofs checked,
  bodies, links and inspected positions. Document charge
  points and storage outside counters. Count through
  stops. Allowances and indexes are fresh even on reentry.
  Keep local policy in the module comment.

## Evidence

Derive expectations independently before calling the
witness. Use the public test fixtures and exact recipes.
Keep the independent choices separate from the received
claims. Run with all routes closed.

1. Reproduce [§14](../../vectors/alg2/replay.md#14-who-vouched-for-the-archive-answer).
   Check every decision, digest and count, both strict
   choices and all three full tables. Give every observation
   its exact members in the local collection. Test both
   roster orders. In the restored 21-entry S2,UJ case
   change only the recipient’s pin at entry 0. Require
   one roster call, no proof indexing and no body lookup.
   Arm later calls to throw. Repeat with a roster allowance
   that fits just the first entry. With default allowances
   and a mismatch at the last entry alone require 21
   calls and still no body lookup.
   Test the wrong-question member of receipts §5 and
   wrong observer and issuer cases of §6. Check the
   traversal at Both with W missing and with the observation
   proof missing. In the first case still ask for Z. In
   the second ask for neither through Both.
2. Reproduce §15, all 512 decisions, concatenations and
   the two-trust case. Trace every link both ways, including
   the changed issuer positions. Test a valid co-signature
   sorted **after** a valid author proof (K co-signs O),
   an invalid proof after a valid one, and a bad first
   proof followed by a valid one. In §2 insert a copy of Y
   with its first signature octet changed from da to 00
   in hex. Keep Y and X and update the addresses. The bad
   copy sorts first. Require a negative and a resolver log
   containing O’s Ref alone. Verify all 36 successful
   combinations of §9 against independent holdings. Compare
   support with the producer’s route contributions. Also
   use §§1–3 and 8, including an extra recorded proof when
   no bodies are required. A missing row body cannot affect
   this step.
3. Reproduce §16 with the pins derived from handoff §4.
   Check the 84 octets, every digest, both proof positions
   for member 44, the five edits from §5 and Two’s own
   inputs. Follow the §11 observation and receipt columns
   in full. Withhold each of members 21 and 44 separately.
   Give A the member of M, then its whole observation, under
   the appropriate altered pins. Test altered pins against
   the original choices as well. Supply the original proof
   in an unrelated role only. No repair.
4. Test distinct columns in a permuted table, null, empty,
   duplicate, extra and missing rosters or pins, a mismatch
   only at the last octet, an empty candidate array, a
   wrong-address body, repeats and malformed candidates.
   Exercise armed getters, changed views and callback
   arguments, host exceptions, reentry, sealed handles,
   bad positions, copies, direct imports and every changed
   module loaded first in a fresh process. In 4.18 cross
   a context mismatch with an invalid selection and batch flag.
   Require a negative. With matching context require TypeError.
5. Fit and cross each work limit by one using small
   private lowerings. For §15 at masks 15 and 7 give one
   body per lookup. Fit 2 entries, 4 roster appearances,
   4 recorded proofs and 2 followed members. Six body
   lookups and six first proofs cost 12 candidates.
   Including the questions gives 2 × (89 + 244 + 278 +
   239 + 3 × 167) = 2,702 comparison octets. Check one
   further proof outside that total. At the unedited
   withdrawal use 84 candidates and 20,442 comparison
   octets. Cross a pin mismatch with zero proof allowance,
   a proof-count crossing with a throwing resolver, and
   an early failed observation with a later delivery
   crossing. Confirm no allowances carry across checks.
   Show bounded growth for many names sharing a receipt,
   without allocating the product of appearances and proofs.
6. Run single faults in a disposable copy. For each,
   name the isolated test that passes first and fails
   for the intended reason. Restore saved bytes and
   compare. Explain any approximation or survivor.

   - Use the revision position for the column. Reuse the
     first roster for equal q. Accept a proper subset.
     Ignore a changed observer, then a changed Ref. Borrow
     a pin from the report. Start body lookup before the
     last roster comparison. Keep asking after a roster
     mismatch. Reread a roster after lookup.
   - Supply the next proof after a bad first one. Drop
     silence. Follow an unauthenticated list. Skip a second
     member. Ignore the receipt’s q. Use availability from
     a previous position. Ignore inventory disagreement.
     Require complete for false. Accept unavailable for true.
   - Accept an unused authentication. Skip the second
     signature. Accept a valid co-signature as author.
     Group by signer alone. Assign every proof to just
     the first occurrence. Drop a later issuer position.
     Return just the first proof of a receipt. Swap an
     observation and receipt link.
   - Deliver all proofs at each lookup. Charge only
     distinct bodies. Reset a joint allowance per entry.
     Check the proof ceiling after lookup. Leak a mutable
     link. Accept a forged result.
