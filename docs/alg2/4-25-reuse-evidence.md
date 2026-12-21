# 4.25 · Which request supplied the finding?

**Landed in [PR #383](https://github.com/bombadil-labs/rhizomatic/pull/383) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5. Only typescript/test
may change.

A reader opens Survey after both stores close. They can see
f’s body and L’s promise of a complete answer. Can they
recover f’s finding by narrowing detail to L? Which part
of Split helps? Does a byte-identical response under a
later revision give the same permission to reuse it?

Use [files §§6–7](../../vectors/alg2/files.md),
[Replay §§52–55](../../vectors/alg2/replay.md#52-who-said-the-rows-were-available)
and [discovery §9](../../vectors/alg2/discovery.md).
Read [04 §§2–5](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md),
[09](../../spec/alg2/09-programs.md),
[13](../../spec/alg2/13-invocations.md),
[14 §§2–3](../../spec/alg2/14-basis.md),
[15 §4](../../spec/alg2/15-replay.md#4-what-a-recipient-checks)
and [16 §§1–2 and 4–5](../../spec/alg2/16-files.md).

## The trial

Use the existing [sender](4-24-export-replay.md) and
[verifier](4-20-verify-replay.md) through public modules.
Exercise the six named cases and small controls below. Keep
a private test helper for these holdings. Reuse applicable
file and response helpers from the handoff trial unchanged.
Use independent choices here. No general reader,
new API, file convention, live access or AT work. If a public
operation cannot do its part, report the gap with the smallest
case. Do not substitute a private implementation.

1. Run each program with its independent inputs and fixture
   stores. Use runReplay. Close the stores and use exportReplay
   on that record. Keep the sender in a trusted environment.
   Give the recipient a fresh copy of only the resulting bytes.
   Keep expected exports out of both paths until comparison.
2. Supply the recipient's own question, expected Replay digest,
   clock, bindings, authority, roster and permissions independently.
   The signed coverage bodies, retained authentications, programs,
   row witnesses and typed responses must come from these file
   members. No access to sender records, signing material, fixture
   routes or expected results. Index the received members by digest,
   keeping unequal candidates and checking the required domain
   and bytes at each use. Resolve each claim from its own file.
   Check the four items with verifyReplay. Separately calculate
   from the transported Basis to inspect links.
3. For a new evaluation use verified Survey and at most one
   independently verified supplement. For this trial reuse
   only on an explicit grant for the source and the same binding,
   exact q, authority and pinned observation. Match before taking
   any response from the supplement. Keep Survey's coverage.
   Supply row bodies in the candidates field of each strict
   answer callback. Restore the typed response from the
   embedded pair even for an empty Set.
   No joining response fragments, inferring rows from assertions
   or choosing by program, Ref, key or digest alone.
4. Use fixed small inputs. Admit at most two files of at most
   32,768 octets each in the new evaluation helper. These are
   test bounds only. Build the member and request indexes once
   per input. Count builds, lookups and response selections.
   Allow work linear in input and visited candidate bytes plus
   sorting. No scan of a file or table per question. Keep source
   identity and entry position in the test log. Add no wire data.

## Evidence

1. Rebuild all six files. Derive each expected walk from the
   programs, bindings and typed rows before using the sender.
   Compare every selection with its actual member bytes, position
   and reason, including the two coverage bodies of an unavailable
   probe. Check §7's files byte for byte, digests, positions,
   member intersections, use and delivery sequences, and both new
   six-item tables. Check selections, rows, entries, selected and
   distinct octets, framing, one decision and copy per member and
   hashing of all members once plus the file. Deny f by its own
   digest. Ready and Wide still succeed. Split, Survey, Local
   and Later stop at positions 7, 19, 14 and 19 respectively
   after 8, 20, 15 and 20 decisions with no output or copies.
   Follow each denial with a fresh grant.
2. Verify each export offline. Check the actual answer callback
   log against §7. Separate table order, first probe, first strict
   delivery and file order. Trace from outputs through actual
   contributors on execution and calculation to entry, component
   row, body member, observation and receipt. Check the proof
   inputs for both coverage bodies. Keep completed misses visible.
   - Wide has no contributor at f. In Split follow the finding
     through left only. Check both probes at entry 1 and one
     strict delivery there, after the strict uses of 0 and 2.
   - Survey needs member 19 for the header alone. Local needs
     member 14 in both roles. Follow a's citation and the new
     finding. In Later follow all six appearances of a to member
     32, including the different header positions at L and R.
3. Reframe after each single removal. Lose Survey's f, L's
   observation at pointers(f), R's receipt of unavailability
   or the Ready program. Each time the prior claim cannot be
   established. Distinguish failure to resolve a required input
   from a failed verification. Separately change the expected
   digest, withhold batch permission or deny the catalog flow.
   Show which check stops each attempt and that no unauthorized
   answer is requested. Add the valid f body to Wide. The prior
   claim still verifies and the file no longer equals the exact
   export. The probe supplies no delivery.
   Compare the invocation and Basis restrictions of Wide
   and Split. Run §7’s edited Wide with the idle restriction
   copied into its Basis. Check the edited file digest and
   standalone Basis acceptance. Show that calculation fails
   on the extra restriction. With the rebuilt Replay digest
   expected, use the verification meter to show that the
   evaluation matches and the comparison stops at the Basis.
4. Run the narrower question afresh with its own permissions,
   clock, restriction and context. Keep Local and its expected
   results inaccessible to this helper. Log the seven questions,
   the source of every answer and the first missing delivery.
   - Survey alone has six of the seven responses. Show the
     complete probe and the absent delivery for f separately.
     Expect incomplete at instructions[1]/instructions[3] and
     no record. Repeat with Wide, with Later, and with Split
     verified but reuse denied. Grant reuse to Wide and to Later
     for their own source and binding. Only the denied-Split
     control lacks a grant. Log the check that refuses each one.
     For Later compare the two questions, observations and
     equal response bytes outside the selection step.
   - Permit just Split's entry 1 for the matching question.
     Check the §7 pins and the 196 standalone response octets
     (168 in the embedded pair). Assert the logged source and
     member or entry position of every body, coverage item and
     response. For f require Survey members 19, 8 and 25 for
     body, observation and receipt. Check entry 3 in the new
     table and the full sequence of 14 uses. Check the
     changed call identities, both typed empty deliveries and
     the finding at row 2. Export the new success with fresh
     disclosure decisions, compare to Local and verify again
     from the generated file alone. Recheck both originals.
5. Run single faults in disposable copies. Each named test
   passes alone first, then fails for the intended reason.
   Restore from saved bytes and compare each time. Include
   faults in the test helper's actual choices, keeping the
   expectations fixed. Report approximations, earlier stops,
   equivalents and survivors.
   - Use first-use order for export. Omit probe-only coverage,
     lose the second selection of f or charge disclosure per row.
     Keep only the first strict contributor for a at Later.
   - Ask for a response at the first probe. Forget the upgrade
     at Split. Skip a typed empty answer. Treat extra f as a
     required selection. Trust the file's own Replay digest.
   - Supply a missing delivery from the known body. Accept
     Wide's commitment as rows. Ignore the reuse grant. Take
     Later's response by equal digest alone. Use the destination
     ordinal in Split. Supply Split's body instead of Survey's.
     Scan the request table for every lookup. Guard actual
     accesses after indexing so an unmetered scan is visible.

Files §7 is the portable derivation for the Rust export. The
test's own derivation stays private to TypeScript. Follow the
branch machine rules. Run typecheck, the full private suite with
the spec reporter and at most four workers, and the unchanged
101 claims on Node 24.0.0 and 24.14.0.
Compare claim stdout byte for byte with the agreed
pin on both. Stop and report a shared contract conflict.
