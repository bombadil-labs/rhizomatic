# Rhizomatic — Lean 4 Formal Model (`formal/`)

A zero-dependency, zero-`sorry` Lean 4 formalization of a model of Rhizomatic's core invariants
(CRDT delta sets, governed negation, L2 operator algebra, L3 DAG schema expansion, SPEC-5 resolution
ordering, admission/replay non-interference, and SPEC-21 local algebra push-down & closure).

> **Scope:** These are machine-checked theorems about an idealized **model** of the specifications,
> not proofs about the TypeScript or Rust implementations.

## Model Simplifications & Omissions

All modules share the following modelling assumptions and omissions:

- **Causal rank (`BoundedCausal` / `BoundedDeltaRef`):** Real delta IDs are opaque content hashes
  and carry no numeric order (`spec/01-delta.md:108`). On a finite store, acyclicity of `DeltaRef`
  pointers induces a finite topological rank; the model assumes such a bounded rank directly by
  taking `DeltaId := Nat` with `d.id ≤ bound` and `targetId < refDelta.id`.
- **Extensional sets (`DSet := Delta → Prop`):** Delta sets are modelled extensionally without
  wire encoding, CBOR canonicalization, signatures, or physical storage layouts.
- **L2 (`AlgebraL2.lean`):** `mask(annotate)`, `match`/`ValMatch`, and the `role(r)` extract
  (`spec/02-operators.md:104-107,178`) are not modelled. `difference` was removed in SPEC-2 E24
  (PR #203). `anchored_pure_term_sound` covers reflection-free `PureTerm`s (not `inView`).
- **L3 (`SchemaL3.lean`):** Part C models `spec/09-alias.PROPOSAL.md` (**PROPOSAL**). Part A's
  `unanchored_groupConst_unsound` documents the counterexample motivating SPEC-2 E25 (PR #204,
  which removed `group(const)`).
- **L5 (`Resolution.lean`):** `byPred` and `byValidFrom` (`spec/05-resolution.md:70`) are not
  modelled.
- **Admission (`Admission.lean`):** Part B models `spec/06-peer-admission.PROPOSAL.md` (**PROPOSAL**).
- **Local Algebra (`LocalAlgebra.lean`):** Models the SPEC-21 **PROPOSAL** on
  [PR #205](https://github.com/bombadil-labs/rhizomatic/pull/205) (`spec/21-local-algebra.PROPOSAL.md`,
  not yet on `main`). `HVEntry` trees are depth-indexed by `bound + 1` (sufficient by `BoundedDeltaRef`).

## Build & Axiom Verification

```bash
cd formal
lake build
lake env lean CheckAxioms.lean
```

Builds in a few seconds using only Lean 4's standard library (`leanprover/lean4:v4.36.0`, no Mathlib).
Because a `sorry` emits a warning while still exiting `0`, [`CheckAxioms.lean`](CheckAxioms.lean)
inspects every declaration under `Rhizomatic.*` via `Lean.collectAxioms` and fails with a non-zero
exit code if any `axiom`, `sorryAx`, or non-standard axiom appears. Every theorem depends only on
standard Lean axioms (`propext`, `Quot.sound`, `Classical.choice`).

## Modules & Machine-Checked Theorems

### 1. [`Rhizomatic/Core.lean`](Rhizomatic/Core.lean) *(SPEC-1, SPEC-2, SPEC-17)*
- `union_comm`, `union_assoc`, `union_idem` — grow-only set CRDT laws (`spec/01-delta.md:335`).
- `select_union`, `select_comp` — pointwise selection laws (`spec/02-operators.md:164`).
- `negated_iff`, `negated_reinstatement` — well-founded negation fixpoint and even-chain
  reinstatement under `BoundedCausal` (`spec/02-operators.md:178`, supporting issue #169).
- `closure_lemma` — **SPEC-17 §4 Closure Lemma** (`spec/17-anchored-reads.PROPOSAL.md:73`): for any
  negation-closed `S ⊆ D` and `x ∈ S`, `negated S x ↔ negated D x`.
- `anchored_maskDrop_sound` — anchored `mask(drop)` read soundness (single-operator special case of
  SPEC-17 §6, `spec/17-anchored-reads.PROPOSAL.md:104`; see `AlgebraL2.anchored_pure_term_sound` for
  the DSet-fragment theorem).
- `naive_entity_lens_unsound` — counterexample supporting issue #156: entity-only selection without
  negation closure drops retractions and diverges from full-store evaluation.

### 2. [`Rhizomatic/GovernedNegation.lean`](Rhizomatic/GovernedNegation.lean) *(SPEC-1, SPEC-2, SPEC-4, SPEC-17)*
- `govNegated_iff`, `missing_target_not_negated` — well-founded fixpoint for governed,
  validity-windowed (`[validFrom, validUntil)`) negation under suppression rule
  `rule : Delta → Delta → Prop`, requiring the target to be held in `D` (`spec/02-operators.md:178,286`,
  `spec/04-reactor.md:68-72`).
- `expired_negation_never_suppresses`, `expired_target_still_negatable` — an invalid/expired
  negation never suppresses its target, while an expired historical held target remains negatable
  (`spec/04-reactor.md:68-72`).
- `outsider_negation_never_suppresses` — under `selfRetractOnly` or any rule `rule`, unpermitted
  negations cannot suppress `d`.
- `governed_closure_lemma` — SPEC-17 §4 Closure Lemma (`spec/17-anchored-reads.PROPOSAL.md:73`)
  generalized to arbitrary suppression rules and validity windows at any `now`.

### 3. [`Rhizomatic/AlgebraL2.lean`](Rhizomatic/AlgebraL2.lean) *(SPEC-2, SPEC-17)*
- `subsumes_sound` — decidable syntactic predicate subsumption (`Pred₁ ⊑ Pred₂`) never under-matches
  (`spec/02-operators.md:40`).
- `select_inter`, `select_strat_comp` — safe optimizer pushdowns (`spec/02-operators.md:99-101,164,260`).
- `maskDrop_union_not_distributive`, `local_inView_breaks_select_comp` — counterexamples showing
  pushing `mask(drop)` into `union` is unsound (`spec/02-operators.md:178`) and local-operand
  `inView` breaks `select` composition (`spec/02-operators.md:99-101`).
- `unstratified_inView_no_fixpoint` — liar-paradox proof ruling out self-referential negative
  reflection (acyclic multi-level stratification has no liar paradox; depth 1 in
  `spec/02-operators.md:110-117` is a separate architectural choice).
- `InViewSubTerm` — restricts `spInView` sub-terms to the SPEC-2 §3.1 allowlist
  (`input | select | union | mask`, `spec/02-operators.md:95-98`).
- `evalPureTerm_negation_closed_agree`, `anchored_pure_term_sound` — **DSet-Fragment SPEC-17 §6
  Anchored Soundness** (`spec/17-anchored-reads.PROPOSAL.md:73,104`) across the 6 modelled DSet
  operators (`input`, `select`, `union`, `intersect`, `mask(drop)`, `mask(trust)`; `mask(annotate)`,
  `group`, and `expand` are outside this fragment).

### 4. [`Rhizomatic/SchemaL3.lean`](Rhizomatic/SchemaL3.lean) *(SPEC-1, SPEC-2, SPEC-3, SPEC-9 PROPOSAL, SPEC-17)*
- `contextless_pointer_excluded_from_byTargetContext` — backpointer consent (`ctx = none` excluded
  from `group(byTargetContext)`, retained by `group(byRole)`, `spec/01-delta.md:75`,
  `spec/02-operators.md:203`).
- `unanchored_groupConst_unsound` — counterexample motivating SPEC-2 E25 (PR #204, removing
  `group(const)`).
- `hview_depth_le_schema_rank`, `cyclic_data_terminates_under_dag_schema` — termination and static
  depth bound `treeDepth ≤ reg.rank s` on cyclic data graphs under an acyclic schema DAG
  (`spec/03-schema.md:58`).
- `alias_preserves_slot_orientation`, `untrusted_mapping_and_negation_ignored`,
  `aliased_breaks_anchored_scope` — **SPEC-9 (PROPOSAL, `spec/09-alias.PROPOSAL.md:28-159`)**
  oriented-slot separation, untrusted immunity, and unanchored scope counterexample
  (`spec/17-anchored-reads.PROPOSAL.md:85`).
- `governed_schema_immune_to_unselected_negation` — author-governed schema and lens binding
  isolation (`spec/03-schema.md:117-158`).

### 5. [`Rhizomatic/Resolution.lean`](Rhizomatic/Resolution.lean) *(SPEC-5)*
- `cmpResolved_trichotomy`, `cmpResolved_irrefl`, `cmpResolved_antisymm`, `cmpResolved_trans` —
  every modelled SPEC-5 §3 `Order` (`byTimestampDesc`, `byTimestampAsc`, `byAuthorRank`, `chain`,
  `lexById`) finished by structural `lexById` forms a strict total order on unique-ID deltas
  (`spec/05-resolution.md:70`).
- `pickBest_perm_invariant` — `pickBest o xs = pickBest o ys` for any two lists containing the same
  unique-ID deltas in any order (`spec/05-resolution.md:18,131`).
- `omitting_lexById_breaks_determinism` — counterexample showing omitting `lexById` breaks
  permutation invariance on equal-timestamp claims.

### 6. [`Rhizomatic/Admission.lean`](Rhizomatic/Admission.lean) *(SPEC-7, SPEC-6 vNext PROPOSAL)*
- `replay_sound_iff_noninterfering`, `reading_name_breaks_replay` — pure derivation replay factors
  through `(fnHash, binding root, input HyperView canonical bytes)` iff non-interfering
  (`spec/07-derivation.md:49`, supporting issue #182).
- `nonprovisional_blocks_unadmitted_grant`, `provisional_admission_unsound` — **SPEC-6 vNext §2
  (PROPOSAL, `spec/06-peer-admission.PROPOSAL.md:44`)** non-provisional batch admission safety and
  provisional-admission counterexample.

### 7. [`Rhizomatic/LocalAlgebra.lean`](Rhizomatic/LocalAlgebra.lean) *(SPEC-21 PROPOSAL on [PR #205](https://github.com/bombadil-labs/rhizomatic/pull/205), Issue #202)*
Covers the three initial SPEC-21 §11 proof obligations plus the §4.5 general `about`-closure theorem
(see PR #205 §11 for the full table including remaining open items):
- **§4.3 Policy-vs-Gather `mask` push-down:**
  - `struck_buildEntry_iff_govNegatedFuel`, `pushdown_survivor_deltas_eq`,
    `policy_gather_pushdown_deltaOnly` — proves `resolve(keep(not(struck(by: p)), P), group(k, about, D)) = resolve(P, group(k, about', mask(p, D)))`
    for every delta-only SPEC-5 policy `P` (`pick`, `all`, `merge`, `conflicts`, `absentAs`;
    `spec/05-resolution.md:75-81`) whenever `about` carries `"negates"`.
  - `pushdown_attested_live_eq` — proves the push-down preserves `attested(role, by, atLeast)` on
    non-`"negates"` roles when `attested` counts only un-struck (`¬ struck p`) attestations.
  - `pushdown_fails_when_about_omits_negates` — counterexample showing `about "negates"` is
    necessary.
  - `pushdown_fails_for_raw_attested_on_struck_attestation` — counterexample showing that if
    `attested` counts struck attestations in `about(e)` without checking `¬ struck p`, pushing
    `mask(p)` into the gather changes `attested`'s result.
- **§8 Monotonicity:** `evalLocalMonotone_monotone`, `filesUnder_monotone`, `buildEntry_monotone`,
  `pruneHView_monotone`, and counterexample `maskPred_not_monotone`.
- **§3 Named-set program closure:** `evalLocalTerm_negation_closed_agree`,
  `evalLocalTerm_bounded_source_eq`, `evalProgram_closure_sound`, and `evalProgram_anchored_sound`.
- **§4.5 General `about`-closure (`ScopeAbout`):** `buildEntry_about_closed_eq`,
  `groupHView_scopeAbout_eq`, `evalProgram_groupHView_about_closure_sound`, and
  `evalProgram_groupHViewAmbient_about_closure_sound` — exact `HView` equality (including recursive
  negation, evidence, and opinion `about` trees) over `about`-closed scopes.

## Notes Surfaced by Formalization

1. **Negation well-foundedness (supporting issue #169):** Because `negated(d, D)` recurses forward
   from `d` to its negator `n`, acyclicity alone does not yield a decreasing measure on infinite
   sets; finiteness of `D` (captured here by `BoundedCausal.bound`) is required.
2. **Naive entity selection without negation closure (supporting issue #156):** `select (targetsAny E) D`
   drops `targetDelta` negations (`naive_entity_lens_unsound`).
3. **SPEC-21 §4.2/§4.3 `attested` push-down interaction:** For `mask(p)` push-down to preserve
   `attested(role, by, atLeast)`, `attested` must exclude `struck(by: p)` attestations (or
   `keep(not(struck(by: p)), ...)` must filter `about` recursively); otherwise a struck attestation
   survives in `about(e)` on the policy side but is removed by `mask(p, D)` on the gather side
   (`pushdown_fails_for_raw_attested_on_struck_attestation`).
