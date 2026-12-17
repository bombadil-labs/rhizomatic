# 3.45 · One comparison across reads and corrections

**Landed in [PR #337](https://github.com/bombadil-labs/rhizomatic/pull/337) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5. Run supplied
strict reads and corrections in order. Which uses of
b's header and n's proof share an answer? Why can the
last operation change the decision without asking
anything new? When can a missing archive response
hide a conflict deeper in the withdrawal?

Use [discovery §21](../../vectors/alg2/discovery.md#21-which-answer-served-both-the-reader-and-the-withdrawal),
§§8, 10, 16 and 18–20 of that file, [coverage §§6–8 and 12](../../vectors/alg2/coverage.md)
and [the handoff](../../vectors/alg2/handoff.md).
Read [04 §§1–5](../../spec/alg2/04-coverage.md),
[05 §§2–3](../../spec/alg2/05-typed-bytes.md),
[06 §§1–4](../../spec/alg2/06-receipts.md),
[08 §§3–7](../../spec/alg2/08-discovery.md),
[09 §§4–5](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains),
[11 §4](../../spec/alg2/11-program-bytes.md#4-correction-rules)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).

## Supplied operations

1. Give the private witness one entry for a clock, an
   ordered column table, an ordered sequence of steps
   and an optional DemandsWork. The caller has authorized
   every use, including recursive key disclosure, combination
   and reuse. A step is either an indexed strict read with
   index, checked key Set and slot, or a correction with
   checked D and roles, bound rule and slots S, H and P.
   Accept the full [3.38 rule set](3-38-correlate.md).
   Supply all operands directly. No dependency on a prior
   output or callback to choose the next operation.
2. Use [3.25](3-25-reuse.md) preflight. Check the meter,
   clock and arrays, then every step in order, before any
   column entry. Validate the index and exact keys or
   the rule handle and exact seed and role types. An
   indexed read of `all` throws TypeError. Check
   each slot in order, S then H then P even when unused.
   Each is a nonempty list of distinct table positions.
   Slots may overlap, differ in width or repeat in full.
   Allow empty sequences, empty Sets and zero roles.
3. Apply the reservations below. Snapshot each column
   once in table order, including its answer function
   exactly when some step names it in any slot. Require
   distinct names. Complete all checks before any route.
   Read each field, length and own entry once per appearance.
   Reject holes, inherited entries and forged handles with
   TypeError. Propagate host exceptions. Own the inputs
   before later callbacks can change them.

## One step can take several batches

1. Share the [3.40 stepper](3-40-computed-reads.md)
   with the landed sequence and program paths. Keep one
   exact question index, comparison and set of delivery
   totals. Reuse the traversal behind correctEndpoints,
   including grouping, rule sessions, links and standing.
   Keep earlier APIs, probe behavior, limits and results.
   Do not replay a step against simulated stores or feed
   checked responses back through the evidence validators.
2. A read is one batch in key then slot order, followed
   on success by [strict assembly](3-23-strict.md).
   A correction is one step. Start its own frontier,
   endpoint and source read indexes and rule session.
   Visit in [3.34](3-34-acquire-endpoints.md) and
   [3.36](3-36-acquire-pointers.md) order. One incoming
   batch per visit, then one further batch if needed.
   All new endpoint reads precede all new source reads
   there. A field or pointer use of an existing local
   read adds a link and no new component demands.
3. Size, charge and build the whole batch before its
   first pin. Number entries in first-use order across
   steps, by global column and complete q. Give equal
   coordinates under distinct names separate entries.
   For new entries only, ask all pins, then all answers,
   then check evidence in order. Reuse the original
   checked response and coverage on each hit, including
   a miss. Keep every local demand in order. Never
   reuse a judgment, standing result or group index
   across corrections. Reversing a slot can move a
   contributor even when every answer is reused.
4. Carry all encounters and inventory comparisons
   through every batch. At the end of a batch a known
   identity conflict wins, including one with an earlier
   step or an accepted body on a failed request. Otherwise
   finish the step's exploration. A failed incoming
   component contributes no rows. Other valid components
   still witness pairs and demand all rule inputs. Block
   judgments only as in 08 §5. A failed endpoint or
   source read stays failed. A committed omission or
   qualification disagreement never blocks a pair.
5. After exploration refuse incomplete for any failed
   request or inventory disagreement. Otherwise, once
   per step adding entries, check implied rows over
   every distinct entry so far, including aliases.
   Refuse incomplete on contradiction. No extra cumulative
   pass for an all-reuse step. Run standing only after
   these checks, preserving cycle refusal. Stop at the
   first refusing step. Return only failure, reason and
   zero-based step. No later question, partial result
   or continuation escapes. Keep symbolic comparison
   private, limited to the comparison outcome and site,
   with no handles or standing required there.

## Follow an answer in both directions

1. Seal a success with the original step order. Give
   each read its strict result and local demands, each
   correction its genuine Correction with all three
   relations, rule evidence and existing links. Retain
   the step's global column positions in each slot.
   Preserve zero-based local numbering separately for
   ordinary read, incoming, endpoint and source demands.
2. From (step, kind, demand) reach the entry directly.
   From an entry reach its column and every such use
   in batch order. Keep the exact question, response
   and evidence reachable through those uses. Follow
   a contributor to a local row and back even when the
   same entry appears at another position. Inspection
   does no search, re-evaluation or callback. Return
   copies of mutable results, TypeError on misuse and
   RangeError on bad positions. No way to seal supplied
   links, extract unfinished steps or resume after
   a refusal, host limit or exception.

## Work and ownership

- Apply 3.25's 16 steps, 1,024 columns, 1,024 summed
  slot positions and 1,024 logical uses. A correction
  costs one step and all three widths even on empty
  inputs. Check lengths before entries or allocation.
  Reserve all fixed key counts times widths and every
  seed count times role count times S width in preflight.
  Reserve another role count times S width when queuing
  a new target. Reserve the relevant width once per
  new local endpoint or source read. Reuse across
  steps still costs the logical uses. Never reserve
  a use twice.
- Limit logical q bytes to 16,777,216 including repeats.
  Charge 3.20 demands and delivered q bytes only for
  new entries. Reserve those during batch construction.
  Keep all prefix, roster, member, candidate, delivery
  and fraction bounds across the sequence. Use the
  existing exact index. No scan of previous questions
  per demand or rehashing deliveries on hits.
- Preserve per-Value, pair and standing limits. Share
  one allowance each of 1,048,576 executed rule steps,
  comparison components and arithmetic units across
  corrections. Keep the grouping indexes local to a
  correction. Scope limits to a run independently of
  accumulated counts, retaining the landed fraction
  accounting on the shared ValueWork. Private tests
  may only lower limits. ExecutionLimit gives no
  semantic result.
- Count physical work once. Show logical uses by kind,
  distinct entries, reuses and cumulative checks.
  Distinguish assembly checks. Preserve the traversal
  and judgment counts. Document work and storage
  outside counters. Keep links linear in the uses,
  reached rows and local evidence. Borrow payloads.
  Never allocate a product before its bound is checked.

## Evidence for merge

1. Derive every §21 length, digest, use, visit, miss,
   contributor, judgment and count before calling the
   witness. Use signed Withdraw evidence. Trace entries
   0, 2, 6, 7 and 8 both ways with routes armed after
   success. Verify all four steps in all 24 orders
   against a separate first-use model. Vary table order
   independently. Confirm the original order below.

   | Work | Total |
   |---|---:|
   | Steps / summed widths | 4 / 14 |
   | Ordinary / incoming / endpoint / source uses | 4 / 10 / 12 / 0 |
   | Uses / logical q octets | 26 / 2,560 |
   | Entries / reuses | 14 / 12 |
   | Pins / answers / typed response decodes | 14 / 14 / 14 |
   | Evidence lookups / verifications | 28 / 30 |
   | Candidates / delivered octets | 62 / 17,142 |
   | Cumulative checks / entries across them | 3 / 29 |
   | Strict assemblies / standings | 2 / 2 |
   | Judgments / executed rule steps | 2 / 50 |

2. Check every §21 change, and withhold each distinct
   answer alone. Verify exact callback prefixes, no retry
   or later step and refusal alone. Exercise the note
   conflict across steps with real and symbolic addresses.
   Withhold 18 and 19 separately in place of 20. Both
   changes block the pair and hide the conflict. Withhold
   the response at 17 while still delivering its candidates.
   The symbolic conflict there must win.

   Separately, use only question 6 at step 0, with fresh
   evidence changing its qualification to unknown. Keep
   the original step 1. Each passes alone. Together they
   refuse incomplete at step 1, after asking 14 and 17.
   Assert both requests. Include a matching-dependent
   block and a changed boundary. An equal-coordinate
   alias with a contradictory miss must be asked and
   compared in both step orders. Check cycles at the
   standing layer with the existing graph cases.
3. Around a correction from discovery §18 or §20 read
   incoming and pointers keys it also needs. Trace both
   kinds of witness to the shared entries. Repeat the
   correction with a changed binding and check fresh
   judgments. Include unequal slots, a shared failed
   source read, unused H and P, a constant rule, zero
   roles, empty D, signed effective time and a cutoff.
   Compare standalone results where the steps pass alone.
4. Verify preflight, ownership, inspection copies, forged
   handles, changed replies and routes, throws, and both
   repeated and genuinely nested runs on one meter.
   Fit and stop one short on §21 steps, widths, uses,
   logical bytes, entries, candidates, delivery and rule
   steps. At 11 uses stop before columns. At 17 stop
   before any endpoint pin. At 25 stop in the last
   correction with all physical calls already made.
   Split fraction work across a read and correction.
   Test comparison and arithmetic allowances across two
   corrections. Use lowered limits and small operands.
5. Run a named small test alone green then red for each
   fault below. Restore from saved copies and compare.
   - Index by local column position. Merge aliases. Ask
     again on a hit. Drop a reused miss. Use the wrong
     local demand. Drop the reverse use. Number source
     demands as endpoints. Reuse the first disposition.
   - Restart identity, inventory or implied checks at
     the correction (three faults). Check only new rows
     after it. Stop at a failed incoming sibling. Treat
     a failed endpoint as empty. Block on disagreement.
     Retry a shared failed source read. Ask a later step
     after refusal.
   - Charge hits as new entries. Skip their logical bytes.
     Drop H or P width. Reset delivered octets, rule
     steps, comparison components or arithmetic units
     at a step (four faults). Reuse an earlier run's
     entries.

Change only typescript/src and typescript/test. No
program instruction or permission changes, new probes
in the mixed entry, batch access, Basis or Replay.
Leave the provisional witness and 101 claims unchanged.
Run typecheck, full private suite and claims on Node
24.0.0 and 24.14.0 under the branch safeguards.
