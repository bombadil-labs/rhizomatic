# 4.20 · Can the recipient reproduce the report?

**Landed in [PR #359](https://github.com/bombadil-labs/rhizomatic/pull/359) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Why can a report list two fully authenticated answers
and still fail without the recipient asking for either
response? When can a hit and a miss for the same key
coexist? Why check support when the original request
asked only for Answer?

Finish [15 §4](../../spec/alg2/15-replay.md#4-what-a-recipient-checks)
for the programs the private witness runs. Starting
from the recipient’s independent choices, repeat once
on fixed local evidence and compare all four items.
Keep the current program checker and its stops. Every
actual use in scope is strict. Leave program probes,
transport, export and the policy fork to later slices.

Read [Replay §§1–19](../../vectors/alg2/replay.md),
[handoff §§1–5](../../vectors/alg2/handoff.md),
[Basis §§6, 11–12, 16, 25](../../vectors/alg2/basis.md),
[discovery §18](../../vectors/alg2/discovery.md#18-one-source-read-behind-two-judgments),
[04 §§1–5](../../spec/alg2/04-coverage.md),
[05 §3](../../spec/alg2/05-typed-bytes.md),
[06 §§1–4](../../spec/alg2/06-receipts.md),
[09 §§3–6](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[13](../../spec/alg2/13-invocations.md),
[14](../../spec/alg2/14-basis.md)
and [15](../../spec/alg2/15-replay.md).

## One local question

Give the trusted caller a single verification entry. It
returns a frozen `{ok: true}` only on full agreement,
otherwise a frozen `{ok: false}` alone. No site, reason,
new refusal, partial record, run handle or reusable grant.
Neither result changes the original items. A semantic
refusal during repetition leaves the report unverified.
An exception from the host or a local stop propagates
unchanged with no result. Never catch an exception by its
message or treat an arbitrary thrown value as a mismatch.

The trusted caller independently identifies the report
and establishes the trust coordinates, pins and exact
premises. Require permission to repeat the invocation
at the original level and separate permission to inspect
all the evidence and all four claimed items, including
the Basis graph and designated candidates. A pass confirms
those candidates even at Answer. Permission to see only
the Answer is insufficient. State these caller obligations
in the public module comment. Keep the decision and work
counters within that trust boundary.

This check cannot establish who issued the report, when,
or the honesty of observers. It gives no permission to
disclose any part of the record.

Take the following inputs together.

- The [4.18 inputs](4-18-replay-question.md#two-independent-inputs),
  including the expected Replay digest, four decoded items
  and recipient’s own selection, binding, decisions and
  context. All four original levels are possible when the
  holder independently retained the entire record.
- The [4.19 roster and resolver](4-19-replay-coverage.md#inputs-and-authority)
  over one fixed local collection. Both are required.
- One synchronous free function of **the zero-based
  evaluation position only**. It returns a [3.24](3-24-acquire.md)
  strict answer for that position, with a standalone
  response view or explicit null and an array of candidate
  row bodies. Require this function even with no requests.
  The caller knows the evaluation table and fixes these
  holdings independently of the outputs. It can share
  physical bytes and can supply a response reconstructed
  from an embedded pair as in [files §2](../../vectors/alg2/files.md#2-exact-replay-exports).
  An empty Set needs its typed bytes. A missing response
  or supporting body at one position cannot be taken
  from another position or filled in from the claim.

No previous match, coverage description, producer record,
calculation or recorded grant as input. Read no original
route property, even on an unused column. No online lookup,
ambient collection, alternative proof beside the evaluation,
or program or body search by scanning a store.

## Repeat once

Use this private order. Factor the earlier paths where
necessary. Keep their entry points and behavior intact.

1. Check the meter and private limits, then the roster,
   resolver and answer functions in order. Misuse throws
   TypeError. Then use 4.18 from its first input check.
   Check the four addresses and the complete context
   before reading the binding inputs. Bind **once**
   through 4.7 with the original requested level, no
   recordCalls, and every permission, including idle
   flows. On that same snapshot emit and byte-compare
   the root, check revisions and recover the listed q.
   Stop at the first mismatch or denial. Pass no evidence
   or context to the decision callback.
2. Before execution run the full 4.19 check on that match,
   in its own order and under its own limits. A mismatch
   ends verification. The external roster and resolver
   calls end here. Retain the checked evidence privately
   for this call. An extra listed entry can require pins
   and coverage here. It never causes a row request.
3. Continue the authorized invocation from the same
   binding, without another snapshot of caller inputs,
   decision walk or root emission. Use the existing
   program runner, including its reservations, calls,
   computed keys, corrections, cycles, reuse and normal
   order of acquisition. Only the evidence supply changes.
   Never run the 4.15 conditional calculation as the
   verifier. Never take arguments, demands, relational
   values, results or defaults from the claimed Basis.
4. In the runner’s pin pass for a new entry, require the
   original recipient column **and the entire actual q**
   to match a listed entry. Each bound name has its own
   recipient column. Within that column a complete q
   identifies at most one entry. Select by exact bytes, even
   with equal coordinates, long shared prefixes or
   different names for identical q. Require strict true
   at that position. A miss or false flag ends the check
   immediately, before asking for that group’s answers.
   The group here is the runner’s own batch of pin calls
   before its next answer pass. Do not change the grouping
   of reads inside a correction. Never issue a new roster
   call to fill a gap.
5. In the answer pass ask once for each new strict
   position, in execution order. Preserve 3.24’s single
   reads, real view extents, copies and bounds before
   another callback. Process explicit null and malformed
   evidence bytes through the existing strict path.
   Reuse an entry on every later use in that column.
   Require all of [04 §4](../../spec/alg2/04-coverage.md#4-deciding-a-request),
   including body and proof evidence, identity, inventory
   and implied rows across aliases. Preserve the existing
   completion of a correction’s exploration after an
   individual response fails. A refusal ends repetition
   as usual. No later instruction can ask for a response.
6. Require success and every listed position used. Reject
   extras before assembly. From this run rebuild Basis,
   evaluation and Replay by [4.10](4-10-produce-basis.md)
   and [4.17](4-17-retain-replay.md), in that order.
   Use the emitted root, actual entries and issuer
   decisions, the recipient’s checked context and the
   full accepted proof set. Use both actual result records,
   even for Answer. Keep designated fields private at
   that level. Never promote a decision to Replay or
   relax the public producer’s level checks. After
   assembly compare the evaluation, Basis and Replay
   by length and exact octets in that order, stopping at
   the first difference. With the earlier root comparison
   this checks all four. Digest equality never replaces
   a byte comparison.

## How to supply the proofs

Use the checked issuers and pins of each position and
resolve only the exact bodies reached by 4.19. For this
witness use a private adapter to the runner’s existing
strict acquisition. Keep the ordinary runner’s per-position
traversal and verification intact. Use a fresh schedule
per check. No external callback supplies proofs.

For a body Ref with d listed occurrences and k checked
author proofs, use its 4.19 lists. Each occurrence belongs
to a different entry. A body fixes its role and issuer,
and issuers are unique within an entry. Count lookups of
this Ref across the entire execution in actual order.

- On its first internal lookup deliver the body with
  the first max(1, k − d + 1) proofs in evaluation order.
- On each later lookup supply the body and the next
  unused proof, or its first proof if none remain.

A successful check uses d body deliveries and max(d,k)
proof deliveries, the minimum to cover every occurrence
and include every proof. In §9 the two names get one
receipt proof each. In §16 member 44 gets both on its
sole lookup. No original success could have delivered
fewer under the same evidence. This gives the 4.17
emitter the entire set without multiplying proofs by
positions. The allocation says nothing about the sender’s
actual routes. No part of the internal delivery log or
retained record may escape.

## Work and stops

- Use the existing per-stage limits with fresh allowances
  even on reentry. Count one binding and one actual run
  together as in 4.17. Keep the separate 4.18 question
  allowance and the entire 4.19 comparison. The runner
  has its own sequence and joint totals, including every
  internal delivery above, plus the standalone responses
  and row candidates. Preserve per-request bounds.
  Check before the crossing work. A local limit throws
  ExecutionLimit. No silent truncation or retry.
- Allow private lowerings for tests. Include question,
  listed, root, program, sequence (including joint),
  Basis and retained-item limits. No raised ceiling.
  Keep the limits of the earlier entries unaltered.
- Use keyed indexes over the columns, q bytes and Refs.
  Beyond the earlier work, linear storage and at most
  O((N+B) log(N+1)) work on N entries, proofs and
  occurrences and B question and evidence octets.
  No product of proofs and occurrences or full scan
  per lookup. Do not recopy a long prefix per comparison.
- Count checks, results, stage starts and item comparisons
  including compared octets, distinct positions matched,
  answer calls, internal body and proof deliveries,
  and index work. Expose the existing stage work through
  meters, including logical uses, reuse, both comparisons’
  candidate and octet charges, hashes and signatures.
  Keep counts through stops. Document charge points and
  storage outside counters in the public module comment.
- Guard private transitions, including continuation
  from binding and any change of routes or level handling,
  even against direct imports. No forged or proxied
  handles or meters. Use internal meter state throughout.
  No file format, dependency, claim or earlier API change.
  Confine edits to typescript/src and typescript/test.

## Evidence

Derive expectations before running the witness. Use independent
recipient inputs. Arm all original routes to throw.

1. Rebuild [§17](../../vectors/alg2/replay.md#17-which-answers-did-the-program-need)
   by hand. Check all 108 reports, 972 decisions, counts
   and concatenations. Confirm all pass 4.18 and 4.19.
   Check the actual row callback log. With one key and
   digits 22, (z, aa) asks positions 1 then 0 and the
   reversed slot asks 0 then 1. Missing H or A never earns
   an answer from the other name. With no key, no answer
   call even with two fully signed extras. Verify all
   36 original successes of §9. Test the changed Ref
   of §17 with a throwing answer function. In §15
   resolve all four proofs in the two-trust case.
   Check both the stale Basis and the corrected one in
   §17. Use counters and callback logs to check where
   failures occur. Return no explanation.
2. Rebuild [§18](../../vectors/alg2/replay.md#18-can-both-answers-be-right).
   Check every digest, both individual responses and
   the first joint contradiction. Vary order, omit E,
   omit A and offer a wrong body. Include [§§1–3, 8](../../vectors/alg2/replay.md#3-check-the-original-claim)
   within scope. Test both valid receipt proofs, one
   omitted from the report without updating the expected
   address, an invalid proof inside and unrelated proofs
   alongside. Check the difference from a fresh read.
3. Rebuild [§19](../../vectors/alg2/replay.md#19-what-survives-a-change-in-disclosure)
   with the premises from handoff §1. Check all levels
   against each other, every digest, both omissions and
   false flags, all 36 missing deliveries, the duplicate
   body control and the altered Basis at each level.
   At Withdraw trace 22 uses to 21 positions. Entry 7
   serves uses 6 and 16. Entry 4 is last. Check §§5, 14
   and 16 with the full tables, including both ways
   to supply the changed indexed proof of §5 and both
   proofs of member 44. Contrast an unverifiable claim
   with the fresh refusal at
   instructions[24]. Verify Two under its own inputs.
4. Repeat the six lab runs, three tool runs and signed
   W of discovery §18 after transport as in the 4.17
   fixtures. Check the roster log against independent q
   and the positions asked for on first use against the
   program. Check both results through exact Basis agreement
   and by editing each result independently.
   Keep the same evidence under two distinct names and
   under a derived name. Include an idle restriction,
   denied idle flow, selected unused publication, changed
   premise, a second read whose key depends on the first,
   and a later missing entry in a correction. Test
   4.18’s context mismatch before a throwing argument
   getter. Exercise the original level guards and a
   4.10 and 4.17 run with ordinary routes.
5. Exercise every boundary with small lowerings, both
   orders of mismatches against crossings, reused meters
   including reentry, mutated views, malformed host
   replies, propagated exception identity and direct
   imports. Load each changed module first in a fresh
   process. For §9’s four-proof example derive 12
   candidates and 2,702 octets at 4.19. The separate
   execution needs 14 candidates and 3,360 octets
   (the same lengths for coverage plus twice H with A).
   The original Withdraw with one copy per distinct
   body per response takes 99 candidates and 27,993
   octets in execution. Supplying member 50 twice at 19
   raises this to 100 and 28,211. Fit each and cross by
   one. Check linear deliveries with many positions
   sharing a body. Derive larger products on
   paper. Check comparisons by counters even when a
   final difference cannot occur without a collision.
6. In a disposable copy run a named test alone green,
   then red for each single fault below. Restore from
   saved bytes and compare after each. Explain any
   approximation, earlier stop or surviving fault.
   - Skip the expected digest. Skip the context. Bind
     twice. Promote Answer. Ignore an idle denial.
     Read an original route. Consult a roster twice.
     Skip a bad additional signature. Run after a failed
     coverage check.
   - Match by q alone. Use the revision ordinal as column.
     Match a key by its first octets. Accept strict false.
     Ask for every listed response. Use slot position as
     evaluation position. Borrow the other name’s row body.
     Substitute the claimed response for an absent one.
     Ask again on reuse. Skip the implied-row check.
   - Drop a second proof. Deliver all proofs at every
     lookup. Reset the schedule at each column. Carry
     the first-lookup mark across runs.
     Omit a completed miss. Ignore extra entries.
     Use the claimed candidates. Compare only the Answer.
     Skip each of the three final comparisons in turn.
   - Reset joint totals inside a correction. Let a shadowed
     property redirect work. Accept a forged transition
     key. Allow the ordinary 4.17 entry to retain Answer.
