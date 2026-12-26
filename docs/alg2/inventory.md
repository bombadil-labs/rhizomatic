# Alg 1 archive inventory

Historical comparison of [generation 1](https://github.com/bombadil-labs/rhizomatic/tree/alg1-final)
with generation 2 at `4d2c739b`, 26 December 2026. This records the
disposition of the old test files. It makes no compatibility claim.

This page classifies each of the 76 paths under `vectors/` at the tag `alg1-final` (`86a8440f`).
Read an old file with `git show alg1-final:<path>`. The tag keeps every file after removal.
The tag predates the fixes in [PR #278](#pr-278-in-alg-2). Its readers can mistake a
forged identity for an existing one and accept a noncanonical signature spelling.
Keep this page out of the clean-room packet of the Rust implementer.

## How to read a disposition

- **Kept.** An accepted alg 2 chapter holds the behavior, and the named case or test checks it
  under alg 2 rules. "Kept" means that the question survives. It does not mean that the old case
  and the new case give equal answers: no one ran the old inputs through alg 2.
- **Deferred.** Alg 2 does not have the behavior. Nothing active checks it. Revisit it when a consumer needs it.
- **Retired.** The format or the rule has no place in alg 2.

No alg 1 digest, serialized body, signature or expected byte is an alg 2 expectation.
`V/` is `vectors/alg2/`. `T/` is `typescript/test/`. `§` after a `V/` file is a section of that file.

| Family | Paths | Kept | Deferred | Retired |
|---|---|---|---|---|
| `README.md`, `keys`, `assets` | 3 | 0 | 1 | 2 |
| `l0-delta` | 10 | 9 | 0 | 1 |
| `l0-pack` | 4 | 2 | 0 | 2 |
| `l1-eval` | 16 | 15 | 0 | 1 |
| `l2-reactor`, `l3-schema`, `principal` | 3 | 2 | 1 | 0 |
| `materialization` | 10 | 3 | 0 | 7 |
| `command` | 3 | 0 | 0 | 3 |
| `peer` | 17 | 3 | 9 | 5 |
| `store` | 10 | 2 | 4 | 4 |
| **Total** | **76** | **36** | **15** | **25** |

The 36 include partial matches. Each path counts once, even when only
one question carries over or the new contract gives a different answer.

## Root, keys, assets and `l0-delta` (13 paths)

- `vectors/README.md`: **Retired.** The alg 2 index is `spec/alg2/README.md`. Its checklist for a
  new witness (count the cases, compare each pinned output, mutate each expected value) stays
  useful for Unit 7.
- `keys/keys.json`: **Retired.** The claim protocol names its own published test identities (`V/claim.md`).
- `assets/bonzo.png`: **Deferred** to a later trial of a binary payload.
- The ten `l0-delta` files: see [Claim scope for unit 1B](#claim-scope-for-unit-1b). Nine are
  **Kept** with a changed rule. `set-digest.json` is **Retired**.

## `l0-pack` (4 paths)

| File | Disposition and evidence |
|---|---|
| `pack.json`, `pack-bytes.json` | **Kept:** a set of claims and proofs goes through one file and comes back exact. `V/files.md` §1 and §3, the `file`, `export` and `receive` rows of `V/claim.json`, `T/file.test.ts`. Bytes payloads: rows `empty-bytes` and `no-media`. The pack layout and `packId` are retired. |
| `pack-far-timestamp.json` | **Retired:** the `dt` encoding is pack layout. Exact time is held by rows `time-low` and `time-big`. |
| `invalid-index.json` | **Retired:** the signature index is pack layout. Nearest active check: an invalid proof beside a valid one, and a withheld member, in `V/files.md` §1 and §3 and `T/listed-withdrawal.test.ts`. |

## `l1-eval` (16 paths)

| File | Disposition and evidence |
|---|---|
| `eval-basic.json` | **Kept, rule changed.** Selection is `where`, union is `union`, a negation chain is `correct`. `V/relations.md` §11 (`T/filter-project.test.ts`), `T/union-forms.test.ts`, `V/discovery.md` §10 (`T/standing.test.ts`), `V/corrections.json` (`reinstatement`, `disputed-counter`), `V/values.md` "Comparison" (`T/value.test.ts`). A trust mask is a roster that the reader pins: `V/lab-authority.md` §2. |
| `eval-hview.json` | **Kept, rule changed.** A group is `summarize` over fixed keys, so an empty group stays: `V/relations.md` §5. The HView bytes and `prune` are retired. `docs/alg2/scopes-and-views.md` and `T/scopes.test.ts` show the two-stage reading. |
| `eval-resolve.json` | **Kept, rule changed.** Explicit order with whole-row ties and six reducers: `V/relations.md` §5, `T/summarize.test.ts`, `T/choose.test.ts`, `T/prefer.test.ts`, `T/tally.test.ts`. A conflict is an `ambiguous` refusal of `attach`: `V/relations.md` §4. Retired: ambient "latest", `absentAs`, and `merge-sum-overflow-is-absent` (a sum is an exact rational). |
| `eval-time.json` | **Kept.** Validity includes the lower bound and excludes the upper: `V/coverage.md` §3, rows `lower`, `upper`, `inbound`. An expired correction lets the claim stand again at the same revision (same section, “Expired correction”, `T/store-column.test.ts`). The old creation and validity orders with implicit id ties are retired. For explicit order see `eval-resolve.json` above. The three non-finite `now` rejects are retired: Time is exact (rows `float`, `time-low`, `time-big`). |
| `eval-holes.json` | **Kept, rule changed.** A hole is a declared parameter bound at invocation: `V/programs.md` §1 and §3, `V/invocations.md` §1. |
| `eval-expand.json` | **Kept, rule changed.** A child reading is a call for each hop (algebra §5.4). Nearest active cases: a walk over supplied edges, where a cycle ends (`V/relations.md` §7), and call sites (`V/programs.md` §6). The alg 2 instruction `expand` is a different operation (`V/relations.md` §16, `T/expand.test.ts`). |
| `eval-reflective.json` | **Kept, rule changed.** A roster is data that the reader pins, and a change of roster changes the answer over fixed bodies: `V/lab-authority.md` §2, `T/policy.test.ts`. |
| `eval-relational.json` | **Kept and reversed in part.** The nine constructions: `V/relations.md` §3, §4, §12 (`T/match.test.ts`) and §13 (`T/join.test.ts`). The three rejects of product and join are **retired**: alg 2 has `join`, and a constant key gives a product (`spec/alg2/algebra.PROPOSAL.md` §5.3). |
| `eval-setalgebra.json` | **Kept.** Intersection and difference are the two modes of `match`: `V/relations.md` §4 and §12. Unknown operation: `V/program-bytes.md` §5. `forged-id-rejected`: see [PR #278](#pr-278-in-alg-2). |
| `eval-parse-errors.json`, `eval-strict-keys.json` | **Kept in kind.** A malformed program refuses `invalid-program` at its instruction: `V/program-bytes.md` §4 to §6, the `T/*-forms.test.ts` files. The alg 1 error kinds and JSON Pointer paths are retired. Chapter 09 controls observable refusal order. |
| `eval-distinct.json` | **Retired.** A relation is a set, so equal rows merge without a flag. The reducer `list` keeps repeats (`spec/alg2/07-relations.md`). |
| `eval-bytes.json` | **Kept, rule changed.** Bytes is a typed value with media and octets: `V/typed-bytes.md` §4 and §5, `T/typed-bytes.test.ts`. The merge rules for bytes are retired. |
| `eval-aliased.json` | **Kept, not proven equal.** One-hop alias behavior follows from typed joins and standing (section below; `V/relations.md` §3 and §12, `T/connect.test.ts`, `V/two-tools.md`). No one evaluated the nine old cases against it. |
| `eval-anchored.json` | **Kept by construction; analysis retired.** Each read names an index and exact keys, and `all` is an explicit batch question (algebra §5.2). A read from the store equals a read from supplied rows: `T/store-column.test.ts`. The scope closure S(E) and the static anchor analysis are retired. |
| `schema-deltas.json` | **Kept, rule changed.** A program is a set of declaration assertions with a publication identity: `V/program-assertions.md`, `V/program-bytes.md` §3, `T/program-assertions.test.ts`, `T/publication.test.ts`. |

## `l2-reactor`, `l3-schema`, `principal` (3 paths)

| File | Disposition and evidence |
|---|---|
| `l2-reactor/governed.json` | **Deferred:** the incremental engine and its indexed witnesses. The questions about time and negation are held as fresh evaluation (`eval-time.json` above). |
| `l3-schema/governed-bindings.json` | **Kept, rule changed.** Which declarations and publications stand is a program, not a loader rule: `V/program-assertions.md`, `T/publish.test.ts`. |
| `principal/evidence.json` | **Kept in part.** Unsigned is not evidence, and a claimed key is not a signer: `V/proofs.md`, `verify` and `receive` rows of `V/claim.json`. Authority at one revision: `V/lab-authority.md` §2. A grant fits one withdrawal: `V/discovery.md` §6, `T/grants.test.ts`. **No active counterpart:** key succession, delegation chains with scope prefixes, authority paths, history and `actsFor`. |

## `materialization` (10 paths) and `command` (3 paths)

SPEC-15 and SPEC-16 have no alg 2 successor. The ten large generated files were classified by
their case names and oracle notes. No one compared each old case with an alg 2 case.

| Files | Disposition and evidence |
|---|---|
| `materialization/evidence-envelope.json` | **Kept in kind:** a reader replays the exact evidence offline. `V/replay.md`, `V/basis.md`, `V/files.md` §2, `T/replay.test.ts`, `T/members-withdrawal.test.ts`. |
| `materialization/source-snapshot.json` | **Kept in kind:** a revision fixes membership. `T/store.test.ts` (additive revisions, coordinates that commit to content). |
| `materialization/scoped-source.json` | **Kept in kind:** a narrower source cannot answer for the wider one. `V/invocations.md` §2, `V/program-bytes.md` §11 (`T/restrictions.test.ts`). |
| `materialization/independent-empty-oracles.json`, `description-oracle.py` | **Retired** files. The practice stays: record an independent derivation (AGENTS.md). Empty against incomplete: `V/coverage.md` §1, `V/typed-bytes.md` §2 and §6. |
| `materialization/command-descriptions.json`, `commands.json`, `control-image.json`, `lifecycle.json`, `scoped-commands.json` | **Retired:** command encodings, control images and the install, retire and restore lifecycle. |
| `command/descriptions.json`, `execution.json`, `transport.json` | **Retired:** the command surface. Two behaviors have a nearest active check: strict value decoding (`V/typed-bytes.md` §5) and a crash during a write (`T/store-crash.test.ts`). Caller authorization and retained requests have none. |

## `peer` (17 paths)

The generation 2 store omits peer admission, arrival order, quotas, journals and erasure.

| Files | Disposition and evidence |
|---|---|
| `loose-entry.json` | **Kept in kind:** each body and proof is checked before it counts, and a repeat adds nothing. `file` and `receive` rows of `V/claim.json`, `V/files.md` §1. |
| `atomic-transfer.json` | **Kept in kind:** an import lands whole or not at all, and a second import changes nothing. `T/store.test.ts`, `T/store-crash.test.ts`. |
| `bundle-entry.json` | **Kept, rule reversed.** A whole unit refuses when one member fails (`file` rows `bad-member`, `bad-sig`). Alg 1 let a signed manifest cover an unsigned member of the same author. Alg 2 gives an unsigned body no signer (`receive` rows `unsigned`, `co`). |
| `guarded-transfer.json`, `signed-loose-admission.json`, `single-peer-api.json`, `ordinary-quota.json`, `arrival.json`, `peer-identity.json` | **Deferred.** Revisit peer admission, guards, quotas and arrival order with subscriptions. The old PeerId spelling is retired. |
| `state.json`, `state-invalid.json`, `durable-state.json`, `durable-writer.json`, `ordinary-journal.json` | **Retired:** private images and the ordinary journal. The alg 2 store fails closed on damaged bytes of a body or proof; it has no file check tool. |
| `erasure-filter.json`, `permanent-commit.json`, `permanent-journal.json` | **Deferred.** Provable erasure remains an open requirement. The old journal format is retired. |

## `store` (10 paths)

| Files | Disposition and evidence |
|---|---|
| `scripts.json` | **Kept in part:** append, point reads, immutable snapshots, export. `T/store.test.ts`, chapter 16 export files. Peer admission and erasure are deferred. The old posture protocol is retired. |
| `rounds.json` | **Kept in kind:** a bounded read equals the read over the full input. `T/store-column.test.ts` (store-backed against hand-supplied rows, at four levels). |
| `freshness.json`, `follow.json`, `views.json` | **Deferred:** the change feed, captures and held views. Alg 2 compares two runs (`V/observations.md`); it does not maintain a view. |
| `digest.json` | **Deferred:** a holdings digest for reconciliation. Alg 2 promises none. A revision coordinate is a different digest. |
| `scope.json`, `capture-defects.json`, `capture-interchange.json`, `README.md` | **Retired:** the trim lemma over S(E), the capture format and the script format. |

## PR #278 in alg 2

[PR #278](https://github.com/bombadil-labs/rhizomatic/pull/278) at
`f3ca8c2c` adds `vectors/l2-reactor/ingest.json` outside the 76 tagged paths.
It also edits four tagged files under `vectors/` — `README.md`,
`l1-eval/eval-setalgebra.json`, `peer/bundle-entry.json` and
`principal/evidence.json`. Retire the PR unmerged with the old implementations.
Its regression cases and fixes remain available on the PR. The following
comparison concerns the generation 2 rules only.

| Defect that #278 fixes in alg 1 | Alg 2 state |
|---|---|
| A forged object takes a held id (#276) | A Ref is computed from the body bytes; no input supplies one beside a body. Two unequal bodies at one Ref refuse `identity-conflict` (`V/files.md` §1, symbolic). The store checks body and proof bytes on each read. The store trusts membership and index rows ([open question #429](https://github.com/bombadil-labs/rhizomatic/issues/429)). |
| A signature in a non-canonical spelling gives authority (#275, #272) | Keys and signatures are octets, so no hex spelling is on the wire. A non-canonical scalar is refused: `V/claim.md` "Scalar bound", `V/proofs.md` "Point and scalar checks", rows `order`, `identity-key`, `identity-r`, `mixed-key`. Authoring rejects an uppercase Ref literal in `T/author.test.ts`. |
| An offered copy blocks the true delta (#190, #278) | A proof is detached, so a body has one identity with or without a proof. `receive` rows `pending`, `unsigned`, `shared`. |

Retire two other drafts unmerged. The [earlier proposal](https://github.com/bombadil-labs/rhizomatic/pull/205)
belongs to the [previous design discussion](https://github.com/bombadil-labs/rhizomatic/issues/202).
Its question about erasing a manifest with members remains open for any
future erasure protocol. The [purge draft](https://github.com/bombadil-labs/rhizomatic/pull/99)
would change the old store, its specification and `vectors/store/README.md`.
Neither draft is in the tagged baseline.

## Limits of the comparison

The old erasure and delegation protocols have no equivalents in this
preview. A withdrawal does not erase a delivered file. Readers use
detached proofs and scoped authority. A manifest cannot supply an
unsigned member's authorship. Reconsider erasure and delegation separately
before promising them to consumers. Chapter 07 defines bounded relational
operations even where generation 1 refused the corresponding expression.

## Worked translation of the alias question

The [old alias rule](https://github.com/bombadil-labs/rhizomatic/blob/86a8440f/spec/09-alias.PROPOSAL.md#4-the-aliased-strmatch-l2-extension)
is a useful check on the [new vocabulary](../../spec/alg2/algebra.PROPOSAL.md#5-closed-instructions).
This is an expression of its one-hop behavior on typed inputs. The historical vectors still need
independent evaluation before any claim of full agreement.

The query names the Text employer. The optional concept is Employment. A slot declaration relates
Entity organization to Employment and another relates Entity worker to Employment. Two mappings
name employer and job at organization. A third maps staff to worker. A fourth maps job to a slot
at another concept and a fifth maps position there. Assume all are trusted and standing.

1. Use incoming at Text(employer) with the fragment role. Keep trusted mappings and correct their IDs.
   Apply the same trust rule to candidate declarations and mappings throughout. For the old trusted-set
   behavior, ignore edges from outside that trust set at **every** depth and suppress on admitted edges.
   One expressible rule uses a pinned roster of verified signers. Pin the roster in the invocation.
2. On standing IDs, read pointers. Select the fragment role with Text payloads and the slot role with
   Entity payloads. Join those two relations on the same assertion ID. Keep both positions and the ID.
   This vocabulary expressly pairs every listed fragment with every listed slot. A malformed record with
   no qualifying fragment or no qualifying slot yields no pair.
3. Keep pairs for the original spelling and project to distinct slot IDs. If a concept was requested,
   find trusted standing declarations via those slots and match both typed ends and declaration contexts
   on the same assertion. Keep the slots declared for that concept. The result is {organization}.
4. Use incoming at those Entity keys with the slot role. Repeat the trusted mapping extraction.
   Restrict the resulting pairs to the slots from step 3, project to fragments, and union with the
   singleton input spelling. Stop. The result is {employer, job}. Test role or context membership
   using this output without renaming the candidate.

Staff is on the other end. Position is a second hop through job. Neither is a match, even when
the concept restriction is lifted. One mapping listing {employer, job} and {organization, worker}
produces four pairs under this vocabulary and adds staff. A trusted withdrawal of that mapping
removes all four of its pairs together. A trusted counter-withdrawal restores them.

With no standing mapping for employer the answer is {employer}. An uncovered initial lookup refuses
incomplete. Withdrawing only the declaration for organization gives the same singleton under
Employment while an unrestricted query still finds job. A roster-only change can change the answer
with identical candidate bodies. An offline reader lacking a required roster cannot replay the judgment.

## Claim scope for unit 1B

The [portable claim cases](../../vectors/alg2/claim.md) supply the new expectations.

| File under vectors/l0-delta | Disposition and check |
|---|---|
| cbor-invalid-length.json | Keep length-before-allocation checks in array-length and string-length. Maps now fail the vocabulary check. |
| cbor-nesting.json | Keep bounded traversal in 1B's local parser tests. The old depth cutoff has no portable semantic status. |
| cbor-primitives.json | Replace floating point with exact fractions and integers. See float, time-low, time-big and number-big. |
| deltas-bytes.json | Keep empty contents and media constraints in empty-bytes and no-media. |
| deltas-invalid.json | Replace the old shape. See extra, role, context, interval, tag, bad-ref and wrong-address. |
| deltas-sig-edge.json | Replace the permissive mixed-order outcome with the chapter 03 predicate. See identity-key, identity-r, mixed-key and order. |
| deltas-signed.json | Replace embedded signatures with author and co-signing cases and explicit proof selection. |
| deltas-text.json | Keep exact scalar spelling in bom, decomposed, accent and utf8. |
| deltas.json | Replace body layout, time units and key representation. Keep authored order and multiplicity in b, reversed and repeat. |
| set-digest.json | Retire the old helper. Test the chapter 16 file digest for the selected members. No reconciliation digest is promised. |
