# 3.24 · Which questions leave the reader?

**Landed in [PR #316](https://github.com/bombadil-labs/rhizomatic/pull/316) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Give the reader the incoming
keys and the bound columns M and A. Can it ask each store
only its own questions, keep the caller's choice of pins
and refuse when one store's response is missing, even
if another store holds the same bytes?

Obtain one probe or one strict read through synchronous
keyed callbacks. Use [coverage §11](../../vectors/alg2/coverage.md#11-which-questions-leave-the-reader).
Read [04 §§1–5](../../spec/alg2/04-coverage.md),
[06](../../spec/alg2/06-receipts.md),
[01 §§1–2](../../spec/alg2/01-values.md),
[02](../../spec/alg2/02-assertion-bytes.md),
[03](../../spec/alg2/03-proofs.md),
[05](../../spec/alg2/05-typed-bytes.md),
[08 §§1 and 5](../../spec/alg2/08-discovery.md),
[09 §§2–4](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md#requests-and-evidence),
[13 §2](../../spec/alg2/13-invocations.md#2-source-choices)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Use [coverage §§1–11](../../vectors/alg2/coverage.md),
[receipts](../../vectors/alg2/receipts.md),
[typed bytes](../../vectors/alg2/typed-bytes.md),
[proofs](../../vectors/alg2/proofs.md) and
[handoff §§1–4](../../vectors/alg2/handoff.md).

## One already authorized operation

1. Take probe or strict, the fixed index, checked key Set K,
   the slot's declared access (indexed or batch), one common
   clock (null for history or a bigint Time), an already
   flattened slot and an optional DemandsWork. Use 2 and
   preview.1 throughout. Each column supplies its own
   name, source, revision, boundary, cutoffs and functions
   below. The caller established the binding, permissions
   including key disclosure and combination, batch authority
   where needed and immutable routes and trust choices.
   No program or policy validation here. Batch access
   permits all seven indexes. Reject the all index on
   indexed access even for a probe or empty K.
2. Before any call out, require genuine K and meter, valid
   mode, access, index and exact key schema, permitted index
   and clock shape. Then check the slot array length c,
   then k × c for k keys, before any entry. Require c > 0.
   Read each own entry once, in slot order. Check name as
   Text, then the three coordinates, cutoffs and functions
   in the order below. Require distinct names after the
   entries. Keep exact Text, including empty. Enforce
   [3.16](3-16-requests.md) coordinate, cutoff and time
   rules. Copy mutable inputs as read. Do this even for
   empty K. No per-column clock, revision inferred from
   a reply or caller-supplied question list.
3. Derive the entire sequence of checked requests before
   calling any function. At i × c + j use key i in K order
   and column j in slot order. Include every constraint
   with its exact type, all cutoffs and the full revision.
   Share the request codec. Take each key directly from
   the checked Set. No round trip, new fraction charge,
   rebuilding the whole Set for each key or extra lookup to
   discover which keys might exist. Keep separate positions
   even at identical q. An empty K yields the exact typed
   empty result with no requests. One empty record for all
   needs every column.
4. Use these functions from the same column as the
   coordinates. They are plain synchronous functions.
   Pass exactly the one argument shown, with no receiver.
   A checked q is an immutable Request. Its bytes contain
   only the chapter 06 fields. No other key, slot, name,
   trust choice, pin, meter or other request travels with it.

   | Function | Input | Returns |
   |---|---|---|
   | Caller's pins | q | The [3.18](3-18-coverage.md) issuer roster and pins for this binding and q |
   | Evidence lookup | A fresh Ref copy | One 3.18 reply or null |
   | Strict answer only | q | An object with response and candidates as in [3.19](3-19-response.md) |

   A probe must never even read the strict function
   property. A strict reply supplies a standalone response
   or explicit null in its response field. Its candidates
   are required in either case. Ignore extra properties.
   A missing pin uses the existing null pin. The lookup
   or answer cannot add an issuer or select a pin.
5. Use three passes, each in demand order. First ask for
   pins once per position and take ownership of each roster
   immediately. Then for strict ask for each answer once,
   copying the response before reading candidates and
   owning each reply before the next call. Finally resolve
   evidence with the [3.20 comparison](3-20-demands.md).
   Keep the original per-position lookup order, reached
   addresses and cache, even for two names at one q. The
   order is local to this helper. Never let a later callback
   change earlier inputs. The caller still has to provide
   fixed answers for future calls.
6. Use one joint comparison. Include all strict candidates
   even behind missing pins, unavailable reports or missing
   responses. Reach later evidence despite a semantic failure.
   Return only its refusal reason on failure. On success use
   [3.22](3-22-probe.md) or [3.23](3-23-strict.md) unchanged
   in meaning. The strict path must check implied rows
   before union. Return the existing sealed run on success,
   preserving every position through to the checked q,
   pins and evidence. Never expose a partial result.
   Keep these checks reusable separately. Later discovery
   must still be able to explore individual successes.

## Local limits and work

- This is a private helper. Bad host shapes, forged
  handles, invalid coordinates, a wrong schema or access
  and malformed replies throw TypeError. Preserve exceptions
  from getters and callbacks. A missing page must already
  be represented as a missing response. No transport,
  retry, async adapter or storage scan. A host stop has
  no semantic result.
- Use the 1,024 ceilings for columns and demand positions
  and keep the individual limits. Bound the column snapshot
  even for empty K. Across input columns allow 65,536 cutoff
  triples, counted once per column before reading that list,
  and 16,777,216 octets of canonical request prefixes through
  the common clock, summed once per column. Include the array
  head and fixed binding as in [3.21](3-21-implied.md).
  Charge coordinates before copying. Use running sizes,
  including the clock in each prefix. Share immutable
  cutoffs where useful.
- Across all positions require the sum of full request
  lengths to fit 16,777,216 before the first call out.
  Stop at the first excess. At most one extra individually
  bounded request may be built to discover it. Keep the
  [3.20 ceilings](3-20-demands.md) over the whole operation,
  including every q exactly once in delivered octets.
  Preflight bounds do not subtract twice. An excess throws
  ExecutionLimit. Bound rosters, candidate counts and bytes
  before reading entries or copying views as in 3.20, even
  in any staging step. Keep earlier APIs, charges and
  failure order on direct calls. Reuse the checked paths.
  No entry point that seals unchecked comparison inputs.
- Read each required caller field and array length once per use.
  Preserve view offsets and real lengths. Keep state local
  even when callbacks nest a call on the same meter. Share
  one fraction budget across the comparison. Count columns,
  questions, request octets, pin and answer calls, lookups
  and existing comparison and assembly work by counters
  or probes. Give bounds for temporary copies, rejections
  and costs outside the counters. Charge against the slot,
  keys, requests and reached deliveries only.

## Evidence for merge

1. Derive all [§11](../../vectors/alg2/coverage.md#11-which-questions-leave-the-reader)
   lengths and hashes independently. Test genuine signed
   evidence through keyed callbacks that reject any
   unlisted input. Use the withdrawal file for deliveries
   and independently stipulated pins. Check both slot
   orders, each call's route and exact argument, and all
   retained links. At Withdraw require six pin calls,
   twelve lookups and twelve verifications in either mode.
   Probe uses 6,072 octets and no answers. Strict adds
   six answer calls and six typed response decodes for
   7,002 octets total. Losing the proof at 13 still makes
   all six strict answer calls and eleven lookups.
2. Test both Timed flags with the common clock at zero.
   Require 2,510 charged octets on the first strict run.
   Use Mirror and L to distinguish pins, answers and
   evidence routes. Also give the same column different
   rosters by key. At 13 add J observed silent under an
   independently pinned empty list, keeping K's report.
   Check both issuers there and only K at 12 and 14.
   Require the hidden omissions of §10 to refuse before
   merging. Drop the first pin while supplying its strict
   candidate and an absent response. Check that the
   candidate was decoded and later demands reached.
3. Exercise every index and incoming shape, including
   context None versus omitted, a changed boundary alone,
   different revisions and the eight cutoffs of
   [receipts §4](../../vectors/alg2/receipts.md#change-the-clock).
   Use Number keys whose typed order differs from byte
   order. Check empty K, a body hit on a batch slot,
   batch all at one empty record and rejected indexed
   all. Use the wide fraction of
   [3.22](3-22-probe.md) on a checked K made separately.
   The two embedded questions spend exactly 1,048,576
   units and probe assembly succeeds.
4. Prove the whole slot and question sizes are checked
   before callbacks, including a bad last column. Test
   holes, duplicate names, hostile getters, one read per
   field, offset and shared views, a throwing answer
   getter on a probe, malformed replies and unchanged
   host errors. Mutate the slot, earlier rosters, responses
   and candidate buffers from later callbacks. Nest and
   repeat calls on one meter. Verify the three passes
   and that even a plausible roster, pin or q supplied
   on the answer object is never read.
5. Check c and k × c exactly at 1,024 and one step over.
   Use missing pins or empty rosters to avoid bulk signing.
   Split the cutoff count across two columns at 32,768
   each using [1,i,false] from i = 0 in each. One more
   stops before any entry of the second list. For [§1's body key](../../vectors/alg2/receipts.md#1-question)
   use one column and two distinct Ref keys with revision
   length 8,388,516. Each q takes 8,388,608. With empty
   rosters a probe reaches both pin calls and refuses
   incomplete. One more revision octet stops before either.
   For empty K use two such columns with
   revision length 8,388,566 each. The two prefixes fit
   exactly. One more octet in either stops. Split
   an excess of candidates across two strict replies and
   stop before reading the second list. Also split a
   candidate excess between a strict reply and a later
   evidence lookup. With [D](../../vectors/alg2/coverage.md#one-inventory-two-questions)
   supply A and 4,091 empty byte strings as candidates.
   The two evidence lookups supply O and C with one proof
   each. Exactly 4,096 candidates fit. One extra empty
   string stops before reading either entry for C.
   No large mutant runs.
6. Show small named failures for dropping a column at
   equal q, routing in name order, omitting a cutoff,
   replacing Time(0) by history, losing explicit None,
   sharing one roster across keys, asking for answers on
   a probe, calling answers before pins, trusting reply
   pins, borrowing candidates across names, keeping a
   mutable earlier response, skipping a strict answer at
   a missing pin, stopping after a missing response,
   skipping the implied-row check and revalidating the
   wide key. For each run one small named test alone on
   unchanged source first, then on a disposable mutant.
   Restore from a saved copy and compare. Use time and
   heap limits, core dumps off and at most four workers.
   Follow branch npm safeguards. Run private typecheck,
   suite and unchanged 101 claims on Node 24.0.0 and 24.14.0.

Only typescript/src and typescript/test change. No new
dependency, live service, archive or other witness. Defer
source declarations and flattening, permission decisions,
pages, cross-instruction reuse and comparisons, recursive
closure, program checks and sites, Basis and Replay.
