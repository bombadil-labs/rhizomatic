# 4.26 · Can a repost restore the evidence behind the alert?

**Landed in [PR #384](https://github.com/bombadil-labs/rhizomatic/pull/384) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5. Only typescript/test
may change.

A lab sends One after the stores close. The reader counts
54 records and the expected number of member octets. Why
can't they verify One yet? A second account posts the missing
observation. Who signed it? Can the reader change the rule
without asking either account another question?

Use [AT records §8](../../vectors/alg2/at-records.md#8-can-a-repost-restore-the-evidence-behind-the-alert)
and §§1–3 and 6, [files §§5–6](../../vectors/alg2/files.md),
[handoff §§1–7](../../vectors/alg2/handoff.md) and
[Replay §11](../../vectors/alg2/replay.md#11-which-receipt-backs-the-archive-miss).
Read [17](../../spec/alg2/17-at-records.md) with its Lexicon,
[16](../../spec/alg2/16-files.md), [15 §§3–4](../../spec/alg2/15-replay.md),
[06 §§2–4](../../spec/alg2/06-receipts.md) and the
[local trial](atproto.md#local-carrier-trial).

## The exchange

1. Generate One at Withdraw from the [4.24](4-24-export-replay.md)
   fixture and exportReplay with disclosure granted. Give the AT
   sender only a copy of this file and local publication choices.
   Use readFile and the public binary and JSON preparation
   operations. Compare both encodings of each member. Require
   separate approval of the exact selection for each DID and
   check all selected members before releasing any record.
   Grant X the whole file. For Y give the sender a separately
   framed file of just 24 and 21 with its own grant. Never wrap
   the envelope itself.
   Treat these as trusted local steps. No external writes.
2. Pass copies of only the individual record deliveries.
   X and Y are distinct synthetic DIDs. Stipulate the collection
   and reported revision for each. Permission to use a DID
   in this trial tests a local policy on a supplied label.
   It does not authenticate the label. Use inspectDelivery and
   inspectJsonDelivery on raw bytes with fresh Work per delivery.
   Preserve the position and result of each attempt including
   failures. Keep location, revision, key, CID, carriage and
   unproven inclusion separate from coverage and signatures.
   Inspect independently of permission to use a location in
   a particular recovery. Keep candidates on member refusal
   for the resolution rule of 16 §2. Admit no refused member.
3. Give the reader the key list and expected file digest of §8
   independently. Use exact keys, permitted locations and
   original bytes. Keep all contributing positions for equal
   copies. Retain unequal candidates at one key and leave that
   choice unresolved. No first or last winner. Keep the list
   of missing or unresolved keys. Recover with encodeFile only
   for a complete selection and compare its digest. In a separate
   control authorize encoding just the available subset. Never
   label that file the complete selection.
4. Give [checkOne](4-22-check-one.md) and
   [forkCheck](4-23-fork-two.md) fresh copies of the recovered
   bytes and their own inputs. Respect each permission. Close
   access to deliveries before these calls. No expected export,
   sender record, route, fixture signing key or store in recovery
   or the fork. Keep expected bytes outside the path under test
   until comparison. Exercise the exchange in a fresh process
   with reads of withdrawal.cbor blocked from module load,
   following the export guard. Keep T's independent inputs
   available. Record the inputs and sizes including the key list.

Use the existing public operations unchanged. No new API,
format, command, network, PDS, repository proof, retry system
or generalized reader. No extra grade of trust for a DID.
If an operation cannot do its part, report the smallest case.

## Work

Keep private limits of 64 deliveries and 262,144 supplied
record and blob octets combined per trial, counting copies.
Check before intake. At most 64 requested keys. Bound the
sender to one file of at most 262,144 octets and 64 members
per selection. Reject excess locally with no completed
outcome. Test each bound with a lowered limit. Keep all
domain limits and the existing reader limits.

Account for preparation, grants, intake attempts and bytes,
member inspections, bucket insertions and lookups, candidate
visits and compared bytes, selection and file work. Keep the
underlying Work meters. Explain copies outside them. Build the
index once, retaining exact candidates by key with their
locations. One bucket lookup per selected key. Charge each
visited candidate and each position returned. Bound lookup
work by the keys and their buckets. Account separately for
ordering and writing the file. No scan of all deliveries per
key. After indexing, remove access to the delivery list and
guard visits to unrelated buckets independently of counters.
Probe the guard itself. Name any route left unobserved.
Do not claim a sandbox against arbitrary JavaScript.

## Evidence for merge

Derive the answers, positions, costs and failure order before
witness runs. Keep the derivations for the Rust export.

1. Check every member, key, CID and carrier fact. Reproduce
   §8's three file-order strings and mixed stream. Check the
   inline decision per member despite the file length. Deny
   publication of 21 at X with file disclosure still granted.
   Stop before any release. A separate authorized Y selection
   still works. Following §2, include B in a separate selection
   and check its raw CID and descriptor. Try X of §2 (the
   oversized member, distinct from account X) through the
   existing at.test.ts control in the full suite only.
2. Check all four prefixes in §8 and both directions of the
   links from actual deliveries. Derive both position streams
   from those links. Run again with reversed key choices and
   with reversed arrivals, retaining each delivery's own
   representation. Check all locations of 21 and 24, including
   which arrived first. Deny Y as a source, then allow it.
   Check the recovered bytes and missing keys in each case.
   Remove 21 from the key list but keep all arrivals. Expect
   only the authorized subset, even if 21 was delivered.
   Give the wrong expected file digest for a complete set.
   The records still pass but the exact file check fails.
3. Exercise every change at arrival 54 and the extra blob
   cases of §8. Preserve the first refusal and stage, the
   earlier successes and the later valid delivery. Test an
   unrelated extra key and a selected refused candidate
   (include the generation 3 key in a separate selection).
   Check that this key is unresolved with its refusal and
   that no file is encoded for the enlarged selection.
   Neither supplies 21. Probe a synthetic shared bucket of
   unequal bytes in both orders at the index boundary alone.
   Do not alter a digest check or claim a real collision.
4. At 54 arrivals use the authorized subset. Check One’s
   failed verification and the separate fresh refusal of
   handoff §6. At 54 also run forkCheck on the subset with
   Two granted. Expect One unverified, Two refused as in
   handoff §7 row 5, no comparison and status 1.
   At 55 and 56 recover the exact file. Check One
   and fork to Two with separate permission. Compare the 21
   entries and 22 uses, the answer and candidate digests and
   the One to Two comparison in handoff §7. Both keep a at
   the threshold. Check the first different result at 28.
   Trace entries 4 and 12 from both explanations to the
   actual observation and receipt members, their proof inputs
   and the deliveries above. Check the same signers at 55,
   at 56 and on recovery from X alone, as in AT records §8.
   Trace O1 through entries 18–20.
   Exchange the pin at 4 as in §8. Separately deny Two.
   Neither successful carriage nor verification authorizes it.
5. Run single faults in disposable copies. Pass the named test
   alone before each change. Require failure for the expected
   reason. Restore saved bytes and compare each time. Change
   actual choices, keeping expectations fixed. Report early
   stops, approximations, equivalents and survivors.
   - Reuse the file grant. Release before the last decision.
     Apply the inline limit to the file. Hash JSON for the CID.
   - Ignore the permitted DID. Mark inclusion proven. Count
     arrivals as distinct. Keep only the last location. Take
     the first unequal candidate. Drop a member refusal.
     Admit a descriptor without its blob. Stop all recovery on
     a bad record. Scan deliveries or every bucket per key.
   - Take the selected keys from arrivals. Trust the recovered
     digest. Supply 24 for 21. Use the original file for the
     reduced check. Run Two without its grant.

Follow the branch machine and install rules. Run typecheck,
the full private suite with the spec reporter and at most four
workers, and the unchanged 101 claims on Node 24.0.0 and
24.14.0. Compare claim stdout with the agreed pin byte for
byte on both. Stop and report a shared contract conflict.
