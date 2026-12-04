/-
  Rhizomatic Formal Kernel — SPEC-21 (PROPOSAL) Local Algebra, Policy-vs-Gather `mask` Push-Down,
  Monotonicity, Named-Set Program Closure & General `about`-Closure
  (SPEC-21 PROPOSAL on PR #205: https://github.com/bombadil-labs/rhizomatic/pull/205, Issue #202)

  Status: models a **PROPOSAL** (`SPEC-21`, PR #205, not yet on `main`). Covers the three §11
  proof obligations from the first draft plus the §4.5 general `about`-closure theorem (see PR #205
  §11 for the full table, including remaining open items for §3.3 same-ingest and §6 manifest time):

  Part A — SPEC-21 §4.3 Policy-vs-Gather `mask` Push-Down Equivalence:
  1. `struck_buildEntry_iff_govNegatedFuel` — for any held `d ∈ D`, reading `struck(by: p)` solely
     from an `HVEntry`'s `about` tree equals `govNegatedFuel` over `D` whenever `about` carries `"negates"`.
  2. `pushdown_survivor_deltas_eq` & `policy_gather_pushdown_deltaOnly` — proves SPEC-21 §4.3's
     push-down equation for any abstract `DeltaOnlyPolicy` function (a function of the surviving
     entry delta set alone, ignoring `about` trees and expanded sub-views; SPEC-5 `resolve` is
     not modelled directly here) whenever `about` carries `"negates"`.
  3. `pushdown_attested_live_eq` — proves that for `attested(role, by, atLeast)` on a non-`"negates"`
     role, the push-down preserves the exact set of attesting deltas when `attested` counts only
     un-struck (`¬ struck p`) attestations AND the RHS `about` tree is gathered from the masked
     set `maskPred D p` (SPEC-21 §4.3 Condition 4, PR #205 `80624c90`).
  4. `pushdown_fails_when_about_omits_negates` — counterexample showing `about "negates"` is
     a necessary precondition of §4.3 (e.g., `about = none` breaks the equation).
  5. `pushdown_fails_for_raw_attested_on_struck_attestation` — counterexample showing that if
     `attested` counts struck attestations in `about(e)` without checking `¬ struck p`, pushing
     `mask(p)` down into `D` changes `attested`'s result.
  5b. `pushdown_fails_when_ambient_unmasked` — counterexample showing Condition 4 is necessary:
      if the RHS gathers `about` from the unmasked ambient `D` with `about'`, a struck attestation
      survives on the RHS while `liveAttestations` excludes it on the LHS.

  Part B — SPEC-21 §8 & §11 Monotonicity of Every Operator Except `mask`:
  6. `evalLocalMonotone_monotone` — every `DSet` operator of §8 except `mask` (`input`, `select`,
     `union`, `intersect`) is monotone in `D`.
  7. `filesUnder_monotone`, `buildEntry_monotone`, `pruneHView_monotone` — `group` (both top-level
     filed deltas and recursive `about` trees) and `prune` are monotone in `D`.
  8. `maskPred_not_monotone` — counterexample showing `mask` is non-monotone.

  Part C — SPEC-21 §3 & §11 Closure of a Program with Named Sets:
  9. `evalLocalTerm_negation_closed_agree` & `evalLocalTerm_bounded_source_eq` — closure over any
     negation-closed slice covering a term's stated source predicate (supporting arbitrary sources
     per SPEC-21 §3.2 D1: entity-anchored, author, role, time range, or full store).
  10. `evalProgram_closure_sound` & `evalProgram_anchored_sound` — evaluating a `Program` with
      ordered let-bound `SetDecl`s over the negation-closed union of its stated sources equals
      evaluating over the whole store `D`.

  Part D — SPEC-21 §4.5 General `about`-Closure for `group(key, about, D)` & Named-Set Programs:
  11. `buildEntry_about_closed_eq` — over any `about`-closed `S ⊆ D`, the entire recursive
      `HVEntry` tree `buildEntry S about k d` equals `buildEntry D about k d` for every `d ∈ S`.
  12. `groupHView_scopeAbout_eq` — `group(key, about, ScopeAbout about D (targetsAny {root}))`
      equals `group(key, about, D)` as entire `HView`s (including evidence and opinion chains).
  13. `evalProgram_groupHView_about_closure_sound` & `evalProgram_groupHViewAmbient_about_closure_sound` —
      combines ordered named-set programs with general `about`-closed scopes (`ScopeAbout`),
      covering both operand-local `groupHView` and ambient-store `groupHViewAmbient`.
-/

import Rhizomatic.Core
import Rhizomatic.GovernedNegation
import Rhizomatic.AlgebraL2

namespace Rhizomatic.LocalAlgebra

open Rhizomatic.Core
open Rhizomatic.GovernedNegation
open Rhizomatic.AlgebraL2

/-! ### Part A: SPEC-21 §4.1–§4.3 — Policy-vs-Gather `mask` Push-Down Equivalence -/

/-- Filter selecting which pointer roles are gathered into `HVEntry.about` (`StrMatch | none`). -/
abbrev AboutFilter := Role → Prop

/-- `about'` in SPEC-21 §4.3: `about` with the `"negates"` role removed. -/
def aboutWithoutNegates (about : AboutFilter) : AboutFilter :=
  fun r => about r ∧ r ≠ "negates"

/-- Grouping key grammar on `main` (SPEC-2 §4.4 post-PR #204; no constant key). -/
inductive GroupKey where
  | byTargetContext
  | byRole
  deriving DecidableEq, Repr

/-- Whether delta `d ∈ D` files under property `prop` at `root` for `key`. -/
def filesUnder (key : GroupKey) (root : EntityId) (prop : String) (D : DSet) (d : Delta) : Prop :=
  match key with
  | .byTargetContext => D d ∧ ∃ p ∈ d.pointers, p.target = Target.entity root (some prop)
  | .byRole => D d ∧ ∃ p ∈ d.pointers, p.role = prop ∧ ∃ ctx, p.target = Target.entity root ctx

/--
  Assumed bounded causal rank for ALL `DeltaRef` pointers (generalizing `Core.BoundedCausal`
  from `"negates"` to any claim-about-claim role, since every `DeltaRef` is a content address).
-/
structure BoundedDeltaRef (D : DSet) where
  bound : Nat
  id_le_bound : ∀ d, D d → d.id ≤ bound
  ref_acyclic : ∀ c r targetId, D c → ⟨r, Target.delta targetId⟩ ∈ c.pointers → targetId < c.id

def BoundedDeltaRef.toBoundedCausal {D : DSet} (bdr : BoundedDeltaRef D) : BoundedCausal D where
  bound := bdr.bound
  id_le_bound := bdr.id_le_bound
  causal_acyclic := fun n d hDn hNeg => bdr.ref_acyclic n "negates" d.id hDn hNeg

/--
  Extensional `HVEntry` tree (SPEC-21 §4.1), defined by recursion on maximum remaining depth `k`:
  each node carries its `delta` and its gathered `about` children keyed by pointer `Role`.
-/
def HVEntry : Nat → Type
  | 0 => Delta
  | k + 1 => Delta × (Role → HVEntry k → Prop)

def entryDelta : {k : Nat} → HVEntry k → Delta
  | 0, d => d
  | _ + 1, (d, _) => d

/-- Recursively gather `HVEntry` for `d` from `D` under `about` to depth `k` (SPEC-21 §4.1). -/
def buildEntry (D : DSet) (about : AboutFilter) : (k : Nat) → Delta → HVEntry k
  | 0, d => d
  | k + 1, d =>
    (d, fun r child =>
      about r ∧ ∃ c, D c ∧ ⟨r, Target.delta d.id⟩ ∈ c.pointers ∧ child = buildEntry D about k c)

@[simp]
theorem entryDelta_buildEntry (D : DSet) (about : AboutFilter) :
    ∀ (k : Nat) (d : Delta), entryDelta (buildEntry D about k d) = d
  | 0, _ => rfl
  | _ + 1, _ => rfl

/--
  SPEC-21 §4.2 `struck(by: p)` read SOLELY from an `HVEntry`'s `about` tree (no store access):
  true when `about` contains a `"negates"` child `child` whose delta satisfies `p` and which
  is not itself `struck(by: p)`.
-/
def struck (p : Pred) : {k : Nat} → HVEntry k → Prop
  | 0, _ => False
  | _ + 1, (_, about) =>
    ∃ child, about "negates" child ∧ p (entryDelta child) ∧ ¬ struck p child

/-- SPEC-21 §4.3 `mask(p, D)`: single-form mask dropping deltas negated under `p`. -/
def maskPred (D : DSet) (bc : BoundedCausal D) (p : Pred) : DSet :=
  fun d => D d ∧ ¬ govNegated D bc 0 alwaysValidWin (fun n _ => p n) d

/-- Property-level `HView` produced by `group(key, about, D)` at `(root, prop)`. -/
def groupHView (key : GroupKey) (root : EntityId) (about : AboutFilter)
    (D : DSet) (k : Nat) (prop : String) : HVEntry k → Prop :=
  fun e => ∃ d, filesUnder key root prop D d ∧ e = buildEntry D about k d

/-- SPEC-21 §4.2 `keep(ep, ...)` filter over an `HView`. -/
def keepHView {k : Nat} (ep : HVEntry k → Prop) (H : HVEntry k → Prop) : HVEntry k → Prop :=
  fun e => H e ∧ ep e

/-- Top-level deltas carried by an `HView`. -/
def hviewDeltas {k : Nat} (H : HVEntry k → Prop) : DSet :=
  fun d => ∃ e, H e ∧ entryDelta e = d

/--
  **Theorem 1 — `struck` Over `HVEntry.about` Equals Governed Negation Over `D`:**
  Whenever `about` carries `"negates"`, for any held `d ∈ D`, evaluating `struck p` purely on the
  `HVEntry` tree `buildEntry D about k d` agrees identically with
  `govNegatedFuel D 0 alwaysValidWin (fun n _ => p n) k d`.
-/
theorem struck_buildEntry_iff_govNegatedFuel (D : DSet) (about : AboutFilter)
    (hNeg : about "negates") (p : Pred) :
    ∀ (k : Nat) (d : Delta), D d →
      (struck p (buildEntry D about k d) ↔
        govNegatedFuel D 0 alwaysValidWin (fun n _ => p n) k d)
  | 0, _, _ => by
    simp [struck, govNegatedFuel]
  | k + 1, d, hDd => by
    simp only [struck, buildEntry, govNegatedFuel, validDirectNegates, directNegates]
    constructor
    · rintro ⟨child, ⟨_, c, hDc, hPtr, rfl⟩, hp, hNotStruck⟩
      rw [entryDelta_buildEntry] at hp
      refine ⟨hDd, c, hDc, ⟨⟨Nat.zero_le 0, fun u hu => by simp [alwaysValidWin] at hu⟩, hp, hPtr⟩, ?_⟩
      intro hNegC
      exact hNotStruck ((struck_buildEntry_iff_govNegatedFuel D about hNeg p k c hDc).mpr hNegC)
    · rintro ⟨_, c, hDc, ⟨_, hp, hPtr⟩, hNotNegC⟩
      refine ⟨buildEntry D about k c, ⟨hNeg, c, hDc, hPtr, rfl⟩, ?_, ?_⟩
      · rw [entryDelta_buildEntry]; exact hp
      · intro hStruckC
        exact hNotNegC ((struck_buildEntry_iff_govNegatedFuel D about hNeg p k c hDc).mp hStruckC)

/-- Corollary at canonical fuel `bc.bound + 1` for any held `d ∈ D`. -/
theorem struck_buildEntry_iff_govNegated (D : DSet) (bc : BoundedCausal D)
    (about : AboutFilter) (hNeg : about "negates") (p : Pred) {d : Delta} (hDd : D d) :
    struck p (buildEntry D about (bc.bound + 1) d) ↔
      govNegated D bc 0 alwaysValidWin (fun n _ => p n) d :=
  struck_buildEntry_iff_govNegatedFuel D about hNeg p (bc.bound + 1) d hDd

/--
  **Theorem 2a — SPEC-21 §4.3 Survivor-Delta Equivalence (`pushdown_survivor_deltas_eq`):**
  Whenever `about` carries `"negates"`, filtering `group(key, about, D)` by `not(struck(by: p))`
  in Policy yields the exact same surviving top-level deltas as pushing `mask(p)` down into the
  gather `group(key, about', mask(p, D))`.
-/
theorem pushdown_survivor_deltas_eq (key : GroupKey) (root : EntityId) (prop : String)
    (about : AboutFilter) (hNeg : about "negates") (p : Pred)
    (D : DSet) (bc : BoundedCausal D) :
    hviewDeltas (keepHView (fun e => ¬ struck p e) (groupHView key root about D (bc.bound + 1) prop)) =
      hviewDeltas (groupHView key root (aboutWithoutNegates about) (maskPred D bc p) (bc.bound + 1) prop) := by
  funext d
  apply propext
  constructor
  · rintro ⟨e, ⟨⟨d', hFile, rfl⟩, hNotStruck⟩, hEq⟩
    rw [entryDelta_buildEntry] at hEq
    subst d'
    have hDd : D d := by
      cases key with
      | byTargetContext => exact hFile.1
      | byRole => exact hFile.1
    have hNotNeg : ¬ govNegated D bc 0 alwaysValidWin (fun n _ => p n) d := by
      intro hNegD
      exact hNotStruck ((struck_buildEntry_iff_govNegated D bc about hNeg p hDd).mpr hNegD)
    refine ⟨buildEntry (maskPred D bc p) (aboutWithoutNegates about) (bc.bound + 1) d,
      ⟨d, ?_, rfl⟩, entryDelta_buildEntry _ _ _ _⟩
    cases key with
    | byTargetContext => exact ⟨⟨hFile.1, hNotNeg⟩, hFile.2⟩
    | byRole => exact ⟨⟨hFile.1, hNotNeg⟩, hFile.2⟩
  · rintro ⟨e, ⟨d', hFile, rfl⟩, hEq⟩
    rw [entryDelta_buildEntry] at hEq
    subst d'
    have hDd : D d := by
      cases key with
      | byTargetContext => exact hFile.1.1
      | byRole => exact hFile.1.1
    have hNotNeg : ¬ govNegated D bc 0 alwaysValidWin (fun n _ => p n) d := by
      cases key with
      | byTargetContext => exact hFile.1.2
      | byRole => exact hFile.1.2
    have hFileD : filesUnder key root prop D d := by
      cases key with
      | byTargetContext => exact ⟨hDd, hFile.2⟩
      | byRole => exact ⟨hDd, hFile.2⟩
    refine ⟨buildEntry D about (bc.bound + 1) d, ⟨⟨d, hFileD, rfl⟩, ?_⟩, entryDelta_buildEntry _ _ _ _⟩
    intro hStruck
    exact hNotNeg ((struck_buildEntry_iff_govNegated D bc about hNeg p hDd).mp hStruck)

/--
  Abstract property of a function `P` that depends solely on the set of top-level `entryDelta`s
  (ignoring `HVEntry.about` and any expanded nested views).
  Note: this module does not define SPEC-5 `resolve` or model expanded nested views under
  SPEC-5 §2.1 (`spec/05-resolution.md:58`); `policy_gather_pushdown_deltaOnly` applies to any
  function `P` satisfying this abstract hypothesis.
-/
def DeltaOnlyPolicy {k : Nat} {V : Type} (P : (HVEntry k → Prop) → V) : Prop :=
  ∀ H₁ H₂, hviewDeltas H₁ = hviewDeltas H₂ → P H₁ = P H₂

/--
  **Theorem 2b — SPEC-21 §4.3 Push-Down Equation for Abstract `DeltaOnlyPolicy` Functions:**
  For every function `P` satisfying `DeltaOnlyPolicy P` and every `about` carrying `"negates"`:
  `P (keepHView (¬ struck p) (groupHView key root about D)) = P (groupHView key root about' (mask(p, D)))`.
-/
theorem policy_gather_pushdown_deltaOnly {V : Type}
    (key : GroupKey) (root : EntityId) (prop : String)
    (about : AboutFilter) (hNeg : about "negates") (p : Pred)
    (D : DSet) (bc : BoundedCausal D)
    (P : (HVEntry (bc.bound + 1) → Prop) → V) (hDeltaOnly : DeltaOnlyPolicy P) :
    P (keepHView (fun e => ¬ struck p e) (groupHView key root about D (bc.bound + 1) prop)) =
      P (groupHView key root (aboutWithoutNegates about) (maskPred D bc p) (bc.bound + 1) prop) :=
  hDeltaOnly _ _ (pushdown_survivor_deltas_eq key root prop about hNeg p D bc)

/--
  Direct `role`-attestation children of an `HVEntry` matching `byPred`, WITH `¬ struck p` check
  (live attestations only).
-/
def liveAttestations {k : Nat} (p : Pred) (roleMatch : Role → Prop) (byPred : Pred) :
    HVEntry (k + 1) → DSet
  | (_, children) =>
    fun c => ∃ r child, roleMatch r ∧ children r child ∧
      entryDelta child = c ∧ byPred c ∧ ¬ struck p child

/--
  Direct `role`-attestation children of an `HVEntry` matching `byPred`, WITHOUT checking `¬ struck p`
  (raw children as gathered).
-/
def rawAttestations {k : Nat} (roleMatch : Role → Prop) (byPred : Pred) :
    HVEntry (k + 1) → DSet
  | (_, children) =>
    fun c => ∃ r child, roleMatch r ∧ children r child ∧
      entryDelta child = c ∧ byPred c

/--
  **Theorem 3 — SPEC-21 §4.3 Push-Down Equivalence for `attested` (Condition 4: Masked `about` Source):**
  For any non-`"negates"` attestation role filter `roleMatch` (`∀ r, roleMatch r → r ≠ "negates"`)
  and `about` carrying `"negates"`, for every delta `d`:
  the set of **live (`¬ struck p`)** attesting deltas in `buildEntry D about (bdr.bound + 1) d`
  equals the exact set of **all** attesting deltas in
  `buildEntry (maskPred D bdr.toBoundedCausal p) (aboutWithoutNegates about) (bdr.bound + 1) d`.

  **Required Condition 4 (SPEC-21 §4.3, PR #205 `80624c90`):** the right-hand `about` tree MUST be
  gathered from the **masked** set `maskPred D p` (under §4.1 D6 ambient gathering, the push-down
  must mask the ambient set; see `pushdown_fails_when_ambient_unmasked` below).
-/
theorem pushdown_attested_live_eq (D : DSet) (bdr : BoundedDeltaRef D)
    (about : AboutFilter) (hNeg : about "negates")
    (roleMatch : Role → Prop) (hNoNegRole : ∀ r, roleMatch r → r ≠ "negates")
    (p byPred : Pred) (d : Delta) :
    liveAttestations p roleMatch byPred (buildEntry D about (bdr.bound + 1) d) =
      rawAttestations roleMatch byPred
        (buildEntry (maskPred D bdr.toBoundedCausal p) (aboutWithoutNegates about) (bdr.bound + 1) d) := by
  let bc := bdr.toBoundedCausal
  funext c
  apply propext
  constructor
  · rintro ⟨r, child, hRole, ⟨hAboutR, c', hDc', hPtr, rfl⟩, hEq, hBy, hNotStruck⟩
    rw [entryDelta_buildEntry] at hEq
    subst c'
    have hlt : d.id < c.id := bdr.ref_acyclic c r d.id hDc' hPtr
    have hle : c.id ≤ bdr.bound := bdr.id_le_bound c hDc'
    have hpos : 0 < c.id := Nat.lt_of_le_of_lt (Nat.zero_le d.id) hlt
    have h1 : bc.bound - c.id < bc.bound := Nat.sub_lt (Nat.lt_of_lt_of_le hpos hle) hpos
    have h2 : bc.bound - c.id < bc.bound + 1 := Nat.lt_succ_of_lt h1
    have hNotNeg : ¬ govNegated D bc 0 alwaysValidWin (fun n _ => p n) c := by
      intro hNegC
      have hFuel : govNegatedFuel D 0 alwaysValidWin (fun n _ => p n) bc.bound c :=
        (govNegatedFuel_irrel bc 0 alwaysValidWin (fun n _ => p n) bc.bound (bc.bound + 1) c h1 h2).mpr hNegC
      exact hNotStruck ((struck_buildEntry_iff_govNegatedFuel D about hNeg p bc.bound c hDc').mpr hFuel)
    refine ⟨r, buildEntry (maskPred D bc p) (aboutWithoutNegates about) bc.bound c, hRole,
      ⟨⟨hAboutR, hNoNegRole r hRole⟩, c, ⟨hDc', hNotNeg⟩, hPtr, rfl⟩,
      entryDelta_buildEntry _ _ _ _, hBy⟩
  · rintro ⟨r, child, hRole, ⟨⟨hAboutR, _⟩, c', ⟨hDc', hNotNeg⟩, hPtr, rfl⟩, hEq, hBy⟩
    rw [entryDelta_buildEntry] at hEq
    subst c'
    have hlt : d.id < c.id := bdr.ref_acyclic c r d.id hDc' hPtr
    have hle : c.id ≤ bdr.bound := bdr.id_le_bound c hDc'
    have hpos : 0 < c.id := Nat.lt_of_le_of_lt (Nat.zero_le d.id) hlt
    have h1 : bc.bound - c.id < bc.bound := Nat.sub_lt (Nat.lt_of_lt_of_le hpos hle) hpos
    have h2 : bc.bound - c.id < bc.bound + 1 := Nat.lt_succ_of_lt h1
    refine ⟨r, buildEntry D about bc.bound c, hRole, ⟨hAboutR, c, hDc', hPtr, rfl⟩,
      entryDelta_buildEntry _ _ _ _, hBy, ?_⟩
    intro hStruck
    have hFuel : govNegatedFuel D 0 alwaysValidWin (fun n _ => p n) bc.bound c :=
      (struck_buildEntry_iff_govNegatedFuel D about hNeg p bc.bound c hDc').mp hStruck
    exact hNotNeg ((govNegatedFuel_irrel bc 0 alwaysValidWin (fun n _ => p n) bc.bound (bc.bound + 1) c h1 h2).mp hFuel)

/--
  **Theorem 4 (Counterexample) — SPEC-21 §4.3 Requires `about` to Carry `"negates"`:**
  If `about` omits `"negates"` (for example `about = none`), `struck(by: p)` sees no negations
  and keeps a negated claim, whereas `mask(p, D)` drops it.
-/
theorem pushdown_fails_when_about_omits_negates :
    ∃ (D : DSet) (bc : BoundedCausal D),
      let aboutNone : AboutFilter := fun _ => False
      hviewDeltas (keepHView (fun e => ¬ struck (fun _ => True) e)
        (groupHView .byRole "item:1" aboutNone D (bc.bound + 1) "subject")) ≠
      hviewDeltas (groupHView .byRole "item:1" (aboutWithoutNegates aboutNone)
        (maskPred D bc (fun _ => True)) (bc.bound + 1) "subject") := by
  let claim : Delta := {
    id := 1, author := "alice", timestamp := 10
    pointers := [⟨"subject", Target.entity "item:1" (some "val")⟩]
  }
  let retract : Delta := {
    id := 2, author := "alice", timestamp := 20
    pointers := [⟨"negates", Target.delta 1⟩]
  }
  let D : DSet := fun d => d = claim ∨ d = retract
  have bc : BoundedCausal D := {
    bound := 2
    id_le_bound := by intro d h; rcases h with rfl | rfl <;> simp [claim, retract]
    causal_acyclic := by
      intro n d hn hNeg
      rcases hn with rfl | rfl
      · simp [directNegates, claim] at hNeg
      · simp [directNegates, retract] at hNeg; rw [hNeg]; simp [retract]
  }
  refine ⟨D, bc, ?_⟩
  intro aboutNone hEq
  have hInLeft : hviewDeltas (keepHView (fun e => ¬ struck (fun _ => True) e)
      (groupHView .byRole "item:1" aboutNone D (bc.bound + 1) "subject")) claim := by
    refine ⟨buildEntry D aboutNone (bc.bound + 1) claim, ⟨⟨claim, ?_, rfl⟩, ?_⟩, entryDelta_buildEntry _ _ _ _⟩
    · exact ⟨Or.inl rfl, ⟨"subject", Target.entity "item:1" (some "val")⟩, by simp [claim], rfl, some "val", rfl⟩
    · rintro ⟨child, ⟨hFalse, _⟩, _, _⟩
      exact hFalse
  have hInRight : hviewDeltas (groupHView .byRole "item:1" (aboutWithoutNegates aboutNone)
      (maskPred D bc (fun _ => True)) (bc.bound + 1) "subject") claim := hEq ▸ hInLeft
  rcases hInRight with ⟨e, ⟨d', hFile, rfl⟩, hD⟩
  rw [entryDelta_buildEntry] at hD
  subst hD
  apply hFile.1.2
  rw [govNegated_iff]
  refine ⟨Or.inl rfl, retract, Or.inr rfl, ⟨⟨Nat.zero_le 0, fun u hu => by simp [alwaysValidWin] at hu⟩, trivial,
    by simp [directNegates, retract, claim]⟩, ?_⟩
  rw [govNegated_iff]
  rintro ⟨_, m, hm, ⟨_, _, hDir⟩, _⟩
  rcases hm with rfl | rfl <;> simp [directNegates, claim, retract] at hDir

/--
  **Theorem 5 (Counterexample — SPEC-21 §4.2/§4.3 Finding) — Raw `attested` Breaks Push-Down:**
  Suppose a claim `c` is NOT struck, an attestation `a` points to `c` via `"rhizomatic.attests"`,
  and a retraction `n` negates `a`.
  - On the LHS (`group(k, about, D)` followed by top-level `keep(not(struck(by: p)), ...)`):
    `c` survives top-level `keep`, and `a` remains in `about(c)` — so `rawAttestations` is non-empty.
  - On the RHS (`group(k, about', mask(p, D))`):
    `mask(p, D)` already removed `a` from `D` — so `rawAttestations` is empty!
  Therefore `attested` in SPEC-21 §4.2 MUST exclude `struck(by: p)` attestations (as in Theorem 3)
  for the §4.3 push-down law to hold over `attested`.
-/
theorem pushdown_fails_for_raw_attested_on_struck_attestation :
    ∃ (D : DSet) (bdr : BoundedDeltaRef D) (c : Delta),
      let aboutAll : AboutFilter := fun _ => True
      let roleAttest : Role → Prop := fun r => r = "rhizomatic.attests"
      let pAll : Pred := fun _ => True
      D c ∧ ¬ struck pAll (buildEntry D aboutAll (bdr.bound + 1) c) ∧
      (∃ a, rawAttestations roleAttest pAll (buildEntry D aboutAll (bdr.bound + 1) c) a) ∧
      ¬ (∃ a, rawAttestations roleAttest pAll
          (buildEntry (maskPred D bdr.toBoundedCausal pAll) (aboutWithoutNegates aboutAll) (bdr.bound + 1) c) a) := by
  let c : Delta := {
    id := 1, author := "alice", timestamp := 10
    pointers := [⟨"subject", Target.entity "item:1" (some "val")⟩]
  }
  let a : Delta := {
    id := 2, author := "notary", timestamp := 20
    pointers := [⟨"rhizomatic.attests", Target.delta 1⟩]
  }
  let n : Delta := {
    id := 3, author := "notary", timestamp := 30
    pointers := [⟨"negates", Target.delta 2⟩]
  }
  let D : DSet := fun d => d = c ∨ d = a ∨ d = n
  have bdr : BoundedDeltaRef D := {
    bound := 3
    id_le_bound := by intro d h; rcases h with rfl | rfl | rfl <;> simp [c, a, n]
    ref_acyclic := by
      intro x r tid hx hPtr
      rcases hx with rfl | rfl | rfl
      · simp [c] at hPtr
      · simp [a] at hPtr; rw [hPtr.2]; simp [a]
      · simp [n] at hPtr; rw [hPtr.2]; simp [n]
  }
  refine ⟨D, bdr, c, Or.inl rfl, ?_, ?_, ?_⟩
  · -- `c` itself is not struck
    rintro ⟨child, ⟨_, x, hDx, hPtr, _⟩, _, _⟩
    rcases hDx with rfl | rfl | rfl <;> simp [c, a, n] at hPtr
  · -- `a` is present in rawAttestations on the LHS
    refine ⟨a, "rhizomatic.attests", buildEntry D (fun _ => True) bdr.bound a, rfl,
      ⟨trivial, a, Or.inr (Or.inl rfl), by simp [a, c], rfl⟩, entryDelta_buildEntry _ _ _ _, trivial⟩
  · -- No attestation survives in maskPred D on the RHS
    rintro ⟨att, r, child, hRole, ⟨_, x, ⟨hDx, hNotNegX⟩, hPtr, rfl⟩, hEq, _⟩
    rw [entryDelta_buildEntry] at hEq
    subst hEq
    subst hRole
    rcases hDx with rfl | rfl | rfl
    · simp [c] at hPtr
    · apply hNotNegX
      rw [govNegated_iff]
      refine ⟨Or.inr (Or.inl rfl), n, Or.inr (Or.inr rfl),
        ⟨⟨Nat.zero_le 0, fun u hu => by simp [alwaysValidWin] at hu⟩, trivial,
         by simp [directNegates, n, a]⟩, ?_⟩
      rw [govNegated_iff]
      rintro ⟨_, m, hDm, ⟨_, _, hDir⟩, _⟩
      rcases hDm with rfl | rfl | rfl <;> simp [directNegates, c, a, n] at hDir
    · simp [n] at hPtr

/--
  **Theorem 5b (Counterexample — SPEC-21 §4.3 Condition 4, PR #205 `80624c90`):**
  Even when `attested` checks `¬ struck p` on the LHS (`liveAttestations`), if the RHS gathers
  `about` from the **unmasked** ambient store `D` using `aboutWithoutNegates about` (as naive
  §4.1 D6 ambient gathering without masking the ambient set would do):
  - On the LHS (`buildEntry D about`): `a` is negated by `n`, so `liveAttestations` is empty.
  - On the RHS (`buildEntry D (aboutWithoutNegates about)`): `a` is still in unmasked `D`,
    `"negates"` was stripped from `about'`, so `rawAttestations` still contains `a`!
  Thus the RHS `about` tree MUST be gathered from the masked set `maskPred D p`.
-/
theorem pushdown_fails_when_ambient_unmasked :
    ∃ (D : DSet) (bdr : BoundedDeltaRef D) (c : Delta),
      let aboutAll : AboutFilter := fun _ => True
      let roleAttest : Role → Prop := fun r => r = "rhizomatic.attests"
      let pAll : Pred := fun _ => True
      (∀ d, D d → ¬ d.pointers.isEmpty) ∧
      D c ∧ ¬ struck pAll (buildEntry D aboutAll (bdr.bound + 1) c) ∧
      ¬ (∃ a, liveAttestations pAll roleAttest pAll (buildEntry D aboutAll (bdr.bound + 1) c) a) ∧
      (∃ a, rawAttestations roleAttest pAll
          (buildEntry D (aboutWithoutNegates aboutAll) (bdr.bound + 1) c) a) := by
  let c : Delta := {
    id := 1, author := "alice", timestamp := 10
    pointers := [⟨"subject", Target.entity "item:1" (some "val")⟩]
  }
  let a : Delta := {
    id := 2, author := "notary", timestamp := 20
    pointers := [⟨"rhizomatic.attests", Target.delta 1⟩]
  }
  let n : Delta := {
    id := 3, author := "notary", timestamp := 30
    pointers := [⟨"negates", Target.delta 2⟩]
  }
  let D : DSet := fun d => d = c ∨ d = a ∨ d = n
  let bdr : BoundedDeltaRef D := {
    bound := 3
    id_le_bound := by intro d h; rcases h with rfl | rfl | rfl <;> simp [c, a, n]
    ref_acyclic := by
      intro x r tid hx hPtr
      rcases hx with rfl | rfl | rfl
      · simp [c] at hPtr
      · simp [a] at hPtr; rw [hPtr.2]; simp [a]
      · simp [n] at hPtr; rw [hPtr.2]; simp [n]
  }
  refine ⟨D, bdr, c, ?_, Or.inl rfl, ?_, ?_, ?_⟩
  · intro d hd; rcases hd with rfl | rfl | rfl <;> simp [c, a, n]
  · -- `c` itself is not struck
    rintro ⟨child, ⟨_, x, hDx, hPtr, _⟩, _, _⟩
    rcases hDx with rfl | rfl | rfl <;> simp [c, a, n] at hPtr
  · -- On the LHS, `a` is struck by `n`, so `liveAttestations` is empty
    rintro ⟨att, r, child, hRole, ⟨_, x, hDx, hPtr, rfl⟩, hEq, _, hNotStruck⟩
    rw [entryDelta_buildEntry] at hEq
    subst hEq
    subst hRole
    rcases hDx with rfl | rfl | rfl
    · simp [c] at hPtr
    · apply hNotStruck
      refine ⟨buildEntry D (fun _ => True) 2 n,
        ⟨trivial, n, Or.inr (Or.inr rfl), by simp [n, a], rfl⟩,
        trivial, ?_⟩
      rintro ⟨grandchild, ⟨_, m, hDm, hPtrM, _⟩, _, _⟩
      rcases hDm with rfl | rfl | rfl <;> simp [c, a, n] at hPtrM
    · simp [n] at hPtr
  · -- On the unmasked ambient RHS, `a` still appears in `rawAttestations`
    refine ⟨a, "rhizomatic.attests", buildEntry D (aboutWithoutNegates (fun _ => True)) bdr.bound a, rfl,
      ⟨⟨trivial, by decide⟩, a, Or.inr (Or.inl rfl), by simp [a, c], rfl⟩,
      entryDelta_buildEntry _ _ _ _, trivial⟩

/-! ### Part B: SPEC-21 §8 & §11 — Monotonicity of Every Operator Except `mask` -/

/-- Monotone `DSet` operators of SPEC-21 §8 (`input`, `select`, `union`, `intersect`). -/
inductive LocalMonotoneTerm where
  | lmInput
  | lmSelect (p : PurePred) (t : LocalMonotoneTerm)
  | lmUnion (t₁ t₂ : LocalMonotoneTerm)
  | lmInter (t₁ t₂ : LocalMonotoneTerm)
  deriving DecidableEq, Repr

def evalLocalMonotone (D : DSet) : LocalMonotoneTerm → DSet
  | .lmInput => D
  | .lmSelect p t => select (evalPurePred p) (evalLocalMonotone D t)
  | .lmUnion t₁ t₂ => evalLocalMonotone D t₁ ∪ᵣ evalLocalMonotone D t₂
  | .lmInter t₁ t₂ => evalLocalMonotone D t₁ ∩ᵣ evalLocalMonotone D t₂

/--
  **Theorem 6 — SPEC-21 §8 Monotonicity of All Non-`mask` `DSet` Operators:**
  For every term built from `input`, `select`, `union`, and `intersect`,
  `D₁ ⊆ᵣ D₂ → evalLocalMonotone D₁ t ⊆ᵣ evalLocalMonotone D₂ t`.
-/
theorem evalLocalMonotone_monotone {D₁ D₂ : DSet} (hSub : D₁ ⊆ᵣ D₂) :
    ∀ t : LocalMonotoneTerm, evalLocalMonotone D₁ t ⊆ᵣ evalLocalMonotone D₂ t
  | .lmInput => hSub
  | .lmSelect _ t => fun d ⟨h1, hp⟩ => ⟨evalLocalMonotone_monotone hSub t d h1, hp⟩
  | .lmUnion t₁ t₂ => fun d h =>
    h.elim (Or.inl ∘ evalLocalMonotone_monotone hSub t₁ d)
           (Or.inr ∘ evalLocalMonotone_monotone hSub t₂ d)
  | .lmInter t₁ t₂ => fun d ⟨h1, h2⟩ =>
    ⟨evalLocalMonotone_monotone hSub t₁ d h1, evalLocalMonotone_monotone hSub t₂ d h2⟩

/-- **Theorem 7a — `group` Top-Level Filing Is Monotone in `D`:** -/
theorem filesUnder_monotone (key : GroupKey) (root : EntityId) (prop : String)
    {D₁ D₂ : DSet} (hSub : D₁ ⊆ᵣ D₂) :
    filesUnder key root prop D₁ ⊆ᵣ filesUnder key root prop D₂ := by
  intro d hF
  cases key with
  | byTargetContext => exact ⟨hSub d hF.1, hF.2⟩
  | byRole => exact ⟨hSub d hF.1, hF.2⟩

/-- Structural inclusion between `HVEntry` trees (same delta, every `about` child grows monotonically). -/
def entrySub : {k : Nat} → HVEntry k → HVEntry k → Prop
  | 0, d₁, d₂ => d₁ = d₂
  | _ + 1, (d₁, a₁), (d₂, a₂) =>
    d₁ = d₂ ∧ ∀ r c₁, a₁ r c₁ → ∃ c₂, a₂ r c₂ ∧ entrySub c₁ c₂

/-- **Theorem 7b — `group` Recursive `about` Trees Are Monotone in `D` (SPEC-21 §4.1):** -/
theorem buildEntry_monotone (about : AboutFilter) {D₁ D₂ : DSet} (hSub : D₁ ⊆ᵣ D₂) :
    ∀ (k : Nat) (d : Delta), entrySub (buildEntry D₁ about k d) (buildEntry D₂ about k d)
  | 0, _ => rfl
  | k + 1, d => by
    refine ⟨rfl, ?_⟩
    rintro r c₁ ⟨hAbout, c, hD1c, hPtr, rfl⟩
    exact ⟨buildEntry D₂ about k c, ⟨hAbout, c, hSub c hD1c, hPtr, rfl⟩,
      buildEntry_monotone about hSub k c⟩

/-- `prune(keepProp, H)` retains only properties matching `keepProp` (`spec/02-operators.md:240`). -/
def pruneHView (keepProp : String → Prop) (H : String → DSet) : String → DSet :=
  fun prop d => keepProp prop ∧ H prop d

/-- **Theorem 7c — `prune` Is Monotone:** -/
theorem pruneHView_monotone (keepProp : String → Prop) {H₁ H₂ : String → DSet}
    (hSub : ∀ prop, H₁ prop ⊆ᵣ H₂ prop) :
    ∀ prop, pruneHView keepProp H₁ prop ⊆ᵣ pruneHView keepProp H₂ prop :=
  fun prop d ⟨hKeep, h1⟩ => ⟨hKeep, hSub prop d h1⟩

/-- **Theorem 8 (Counterexample) — `mask` Is Not Monotone (SPEC-21 §8):** -/
theorem maskPred_not_monotone :
    ∃ (D₁ D₂ : DSet) (bc₁ : BoundedCausal D₁) (bc₂ : BoundedCausal D₂),
      (∀ d, D₂ d → ¬ d.pointers.isEmpty) ∧
      (D₁ ⊆ᵣ D₂) ∧ ¬ (maskPred D₁ bc₁ (fun _ => True) ⊆ᵣ maskPred D₂ bc₂ (fun _ => True)) := by
  let claim : Delta := {
    id := 1, author := "alice", timestamp := 10
    pointers := [⟨"subject", Target.entity "item:1" (some "note")⟩]
  }
  let retract : Delta := {
    id := 2, author := "alice", timestamp := 20
    pointers := [⟨"negates", Target.delta 1⟩]
  }
  let D₁ : DSet := fun d => d = claim
  let D₂ : DSet := fun d => d = claim ∨ d = retract
  have bc₁ : BoundedCausal D₁ := {
    bound := 1
    id_le_bound := by intro d h; subst h; simp [claim]
    causal_acyclic := by intro n _ hn hNeg; subst hn; simp [directNegates, claim] at hNeg
  }
  have bc₂ : BoundedCausal D₂ := {
    bound := 2
    id_le_bound := by intro d h; rcases h with rfl | rfl <;> simp [claim, retract]
    causal_acyclic := by
      intro n d hn hNeg
      rcases hn with rfl | rfl
      · simp [directNegates, claim] at hNeg
      · simp [directNegates, retract] at hNeg; rw [hNeg]; simp [retract]
  }
  refine ⟨D₁, D₂, bc₁, bc₂, ?_, fun _ h => Or.inl h, ?_⟩
  · intro d hd; rcases hd with rfl | rfl <;> simp [claim, retract]
  · intro hMono
    have hIn1 : maskPred D₁ bc₁ (fun _ => True) claim := by
      refine ⟨rfl, ?_⟩
      rw [govNegated_iff]
      rintro ⟨_, m, hm, ⟨_, _, hDir⟩, _⟩
      subst hm
      simp [directNegates, claim] at hDir
    have hIn2 : maskPred D₂ bc₂ (fun _ => True) claim := hMono claim hIn1
    apply hIn2.2
    rw [govNegated_iff]
    refine ⟨Or.inl rfl, retract, Or.inr rfl,
      ⟨⟨Nat.zero_le 0, fun u hu => by simp [alwaysValidWin] at hu⟩, trivial,
       by simp [directNegates, retract, claim]⟩, ?_⟩
    rw [govNegated_iff]
    rintro ⟨_, m, hm, ⟨_, _, hDir⟩, _⟩
    rcases hm with rfl | rfl <;> simp [directNegates, claim, retract] at hDir

/-! ### Part C: SPEC-21 §3 & §11 — Closure of a Program with Named Sets -/

/-- Named-set environment mapping set names to finite/extensional string sets (SPEC-21 §3.1). -/
abbrev SetEnv := String → (String → Prop)

def emptyEnv : SetEnv := fun _ _ => False

/-- Predicate grammar with named-set references `inSet({set: name})` (SPEC-21 §3.1). -/
inductive LocalPred where
  | lpTrue
  | lpFalse
  | lpAuthorEq (a : AuthorId)
  | lpTargetsEntity (e : EntityId)
  | lpHasRole (r : Role)
  | lpAuthorInSet (name : String)
  | lpIdInSet (name : String)
  | lpAnd (p q : LocalPred)
  | lpOr (p q : LocalPred)
  | lpNot (p : LocalPred)
  deriving DecidableEq, Repr

/-- Pointwise evaluation of a `LocalPred` given a precomputed `SetEnv` (reads only `d` and `env`). -/
def evalLocalPred (env : SetEnv) : LocalPred → Delta → Prop
  | .lpTrue, _ => True
  | .lpFalse, _ => False
  | .lpAuthorEq a, d => d.author = a
  | .lpTargetsEntity e, d => ∃ p ∈ d.pointers, ∃ ctx, p.target = Target.entity e ctx
  | .lpHasRole r, d => ∃ p ∈ d.pointers, p.role = r
  | .lpAuthorInSet name, d => env name d.author
  | .lpIdInSet name, d => env name (toString d.id)
  | .lpAnd p q, d => evalLocalPred env p d ∧ evalLocalPred env q d
  | .lpOr p q, d => evalLocalPred env p d ∨ evalLocalPred env q d
  | .lpNot p, d => ¬ evalLocalPred env p d

/-- SPEC-21 §8 `DSet` term grammar (`input`, `select`, `union`, `intersect`, `mask(p)`). -/
inductive LocalTerm where
  | ltInput
  | ltSelect (p : LocalPred) (t : LocalTerm)
  | ltUnion (t₁ t₂ : LocalTerm)
  | ltInter (t₁ t₂ : LocalTerm)
  | ltMask (p : LocalPred) (t : LocalTerm)
  deriving DecidableEq, Repr

def evalLocalTermSub (D : DSet) (bc : BoundedCausal D) (env : SetEnv) :
    LocalTerm → Subtype (fun A : DSet => A ⊆ᵣ D)
  | .ltInput => ⟨D, fun _ h => h⟩
  | .ltSelect p t =>
    let ⟨A, hA⟩ := evalLocalTermSub D bc env t
    ⟨select (evalLocalPred env p) A, fun d h => hA d h.1⟩
  | .ltUnion t₁ t₂ =>
    let ⟨A₁, h₁⟩ := evalLocalTermSub D bc env t₁
    let ⟨A₂, h₂⟩ := evalLocalTermSub D bc env t₂
    ⟨A₁ ∪ᵣ A₂, fun d h => h.elim (h₁ d) (h₂ d)⟩
  | .ltInter t₁ t₂ =>
    let ⟨A₁, h₁⟩ := evalLocalTermSub D bc env t₁
    let ⟨A₂, _⟩ := evalLocalTermSub D bc env t₂
    ⟨A₁ ∩ᵣ A₂, fun d h => h₁ d h.1⟩
  | .ltMask p t =>
    let ⟨A, hA⟩ := evalLocalTermSub D bc env t
    ⟨maskPred A (boundedCausalOfSubset bc hA) (evalLocalPred env p), fun d h => hA d h.1⟩

def evalLocalTerm (D : DSet) (bc : BoundedCausal D) (env : SetEnv) (t : LocalTerm) : DSet :=
  (evalLocalTermSub D bc env t).val

theorem evalLocalTerm_subset (D : DSet) (bc : BoundedCausal D) (env : SetEnv) (t : LocalTerm) :
    evalLocalTerm D bc env t ⊆ᵣ D :=
  (evalLocalTermSub D bc env t).property

/-- Named set declaration `{ name, from, take }` (SPEC-21 §3.1). -/
structure SetDecl where
  name : String
  fromTerm : LocalTerm
  take : ExtractFacet
  deriving DecidableEq, Repr

/-- SPEC-21 §3.1 Program: an ordered list of named sets and one body term. -/
structure Program where
  sets : List SetDecl
  body : LocalTerm
  deriving DecidableEq, Repr

/-- Evaluate ordered named sets left-to-right; each set sees only earlier sets. -/
def evalSets (D : DSet) (bc : BoundedCausal D) (env : SetEnv) : List SetDecl → SetEnv
  | [] => env
  | decl :: rest =>
    let R := evalLocalTerm D bc env decl.fromTerm
    let s := extractSet decl.take R
    let env' : SetEnv := fun n => if n == decl.name then s else env n
    evalSets D bc env' rest

/-- Evaluate a SPEC-21 `Program` against `(D, bc)`. -/
def evalProgram (D : DSet) (bc : BoundedCausal D) (prog : Program) : DSet :=
  let env := evalSets D bc emptyEnv prog.sets
  evalLocalTerm D bc env prog.body

/--
  Generalized negation-closed scope `ScopeOf D P` for an arbitrary source predicate `P : Delta → Prop`
  (covering entity-anchored sources, author sources, role sources, time ranges, or full store per
  SPEC-21 §3.2 D1):
  - `base`: every delta in `D` matching `P`,
  - `neg`: transitive closure of negators in `D`.
-/
inductive ScopeOf (D : DSet) (P : Delta → Prop) : Delta → Prop where
  | base {d} : D d → P d → ScopeOf D P d
  | neg {x n} : ScopeOf D P x → D n → directNegates n x → ScopeOf D P n

theorem scopeOf_negation_closed (D : DSet) (P : Delta → Prop) :
    NegationClosed (ScopeOf D P) D := by
  constructor
  · intro d hS
    induction hS with
    | base hD _ => exact hD
    | neg _ hDn _ => exact hDn
  · intro x n hSx hDn hNeg
    exact ScopeOf.neg hSx hDn hNeg

/--
  **Theorem 9a — LocalTerm Negation-Closed Agreement (`evalLocalTerm_negation_closed_agree`):**
  For any negation-closed `S ⊆ D`, any precomputed `SetEnv` `env`, any `LocalTerm` `t`, and
  every `x ∈ S`, `evalLocalTerm S bcS env t x ↔ evalLocalTerm D bcD env t x`.
-/
theorem evalLocalTerm_negation_closed_agree {S D : DSet} (bcD : BoundedCausal D)
    (hClosed : NegationClosed S D) (env : SetEnv) :
    ∀ (t : LocalTerm) (x : Delta), S x →
      (evalLocalTerm S (boundedCausalOfSubset bcD hClosed.1) env t x ↔ evalLocalTerm D bcD env t x)
  | .ltInput, x, hSx => by
    simp only [evalLocalTerm, evalLocalTermSub]
    exact ⟨fun _ => hClosed.1 x hSx, fun _ => hSx⟩
  | .ltSelect p t, x, hSx => by
    have ih := evalLocalTerm_negation_closed_agree bcD hClosed env t x hSx
    simp only [evalLocalTerm, evalLocalTermSub, select] at ih ⊢
    exact ⟨fun ⟨h1, hp⟩ => ⟨ih.mp h1, hp⟩, fun ⟨h1, hp⟩ => ⟨ih.mpr h1, hp⟩⟩
  | .ltUnion t₁ t₂, x, hSx => by
    have ih1 := evalLocalTerm_negation_closed_agree bcD hClosed env t₁ x hSx
    have ih2 := evalLocalTerm_negation_closed_agree bcD hClosed env t₂ x hSx
    simp only [evalLocalTerm, evalLocalTermSub, union] at ih1 ih2 ⊢
    exact ⟨fun h => h.elim (Or.inl ∘ ih1.mp) (Or.inr ∘ ih2.mp),
           fun h => h.elim (Or.inl ∘ ih1.mpr) (Or.inr ∘ ih2.mpr)⟩
  | .ltInter t₁ t₂, x, hSx => by
    have ih1 := evalLocalTerm_negation_closed_agree bcD hClosed env t₁ x hSx
    have ih2 := evalLocalTerm_negation_closed_agree bcD hClosed env t₂ x hSx
    simp only [evalLocalTerm, evalLocalTermSub, inter] at ih1 ih2 ⊢
    exact ⟨fun ⟨h1, h2⟩ => ⟨ih1.mp h1, ih2.mp h2⟩, fun ⟨h1, h2⟩ => ⟨ih1.mpr h1, ih2.mpr h2⟩⟩
  | .ltMask p t, x, hSx => by
    let bcS := boundedCausalOfSubset bcD hClosed.1
    let AS := evalLocalTerm S bcS env t
    let AD := evalLocalTerm D bcD env t
    have hASsubS : AS ⊆ᵣ S := evalLocalTerm_subset S bcS env t
    have hADsubD : AD ⊆ᵣ D := evalLocalTerm_subset D bcD env t
    have hClosedA : NegationClosed AS AD := by
      constructor
      · intro y hASy
        have hSy : S y := hASsubS y hASy
        exact (evalLocalTerm_negation_closed_agree bcD hClosed env t y hSy).mp hASy
      · intro y n hASy hADn hNeg
        have hSy : S y := hASsubS y hASy
        have hDn : D n := hADsubD n hADn
        have hSn : S n := hClosed.2 y n hSy hDn hNeg
        exact (evalLocalTerm_negation_closed_agree bcD hClosed env t n hSn).mpr hADn
    have ihx := evalLocalTerm_negation_closed_agree bcD hClosed env t x hSx
    simp only [evalLocalTerm, evalLocalTermSub, maskPred]
    constructor
    · rintro ⟨hASx, hNotNegS⟩
      refine ⟨ihx.mp hASx, ?_⟩
      intro hNegD
      exact hNotNegS ((governed_closure_lemma (boundedCausalOfSubset bcD hADsubD) hClosedA
        0 alwaysValidWin (fun n _ => evalLocalPred env p n) hASx).mpr hNegD)
    · rintro ⟨hADx, hNotNegD⟩
      have hASx : AS x := ihx.mpr hADx
      refine ⟨hASx, ?_⟩
      intro hNegS
      exact hNotNegD ((governed_closure_lemma (boundedCausalOfSubset bcD hADsubD) hClosedA
        0 alwaysValidWin (fun n _ => evalLocalPred env p n) hASx).mp hNegS)

/-- A term `t` is bounded by source predicate `src` if every delta it outputs satisfies `src`. -/
def BoundedBySource (t : LocalTerm) (src : Delta → Prop) : Prop :=
  ∀ (D : DSet) (bc : BoundedCausal D) (env : SetEnv) (d : Delta),
    evalLocalTerm D bc env t d → src d

/--
  **Theorem 9b — Exact Equality Over Any Negation-Closed Slice Containing the Stated Source:**
  If `t` is bounded by `src` and `S` is a negation-closed subset of `D` containing `{d ∈ D | src d}`,
  then `evalLocalTerm S bcS env t = evalLocalTerm D bcD env t` (as entire delta sets).
-/
theorem evalLocalTerm_bounded_source_eq {S D : DSet} (bcD : BoundedCausal D)
    (hClosed : NegationClosed S D) (env : SetEnv)
    (t : LocalTerm) (src : Delta → Prop)
    (hBnd : BoundedBySource t src)
    (hCovers : ∀ d, D d → src d → S d) :
    evalLocalTerm S (boundedCausalOfSubset bcD hClosed.1) env t = evalLocalTerm D bcD env t := by
  let bcS := boundedCausalOfSubset bcD hClosed.1
  funext d
  apply propext
  constructor
  · intro hEvalS
    have hSd : S d := evalLocalTerm_subset S bcS env t d hEvalS
    exact (evalLocalTerm_negation_closed_agree bcD hClosed env t d hSd).mp hEvalS
  · intro hEvalD
    have hDd : D d := evalLocalTerm_subset D bcD env t d hEvalD
    have hSrc : src d := hBnd D bcD env d hEvalD
    have hSd : S d := hCovers d hDd hSrc
    exact (evalLocalTerm_negation_closed_agree bcD hClosed env t d hSd).mpr hEvalD

private theorem evalSets_bounded_source_eq {S D : DSet} (bcD : BoundedCausal D)
    (hClosed : NegationClosed S D) (srcOf : SetDecl → (Delta → Prop)) :
    ∀ (decls : List SetDecl) (env : SetEnv),
      (∀ decl ∈ decls, BoundedBySource decl.fromTerm (srcOf decl)) →
      (∀ decl ∈ decls, ∀ d, D d → srcOf decl d → S d) →
      evalSets S (boundedCausalOfSubset bcD hClosed.1) env decls = evalSets D bcD env decls
  | [], _, _, _ => rfl
  | decl :: rest, env, hBndAll, hCovAll => by
    simp only [evalSets]
    have hTermEq : evalLocalTerm S (boundedCausalOfSubset bcD hClosed.1) env decl.fromTerm =
        evalLocalTerm D bcD env decl.fromTerm :=
      evalLocalTerm_bounded_source_eq bcD hClosed env decl.fromTerm (srcOf decl)
        (hBndAll decl List.mem_cons_self)
        (hCovAll decl List.mem_cons_self)
    rw [hTermEq]
    exact evalSets_bounded_source_eq bcD hClosed srcOf rest _
      (fun d' hd' => hBndAll d' (List.mem_cons_of_mem decl hd'))
      (fun d' hd' => hCovAll d' (List.mem_cons_of_mem decl hd'))

/--
  **Theorem 10 — SPEC-21 §11 Closure of a Program with Named Sets (`evalProgram_closure_sound`):**
  Let `prog = { sets, body }` be any SPEC-21 program where each set declaration `decl ∈ sets` is
  bounded by its stated source predicate `srcOf decl` and `body` is bounded by `bodySrc`.
  Let `allSources d := bodySrc d ∨ ∃ decl ∈ prog.sets, srcOf decl d` and `S := ScopeOf D allSources`.
  Then evaluating `prog` over `S` yields the exact same delta set as evaluating `prog` over the
  entire store `D`.
-/
theorem evalProgram_closure_sound (D : DSet) (bcD : BoundedCausal D)
    (prog : Program)
    (srcOf : SetDecl → (Delta → Prop)) (bodySrc : Delta → Prop)
    (hSetsBnd : ∀ decl ∈ prog.sets, BoundedBySource decl.fromTerm (srcOf decl))
    (hBodyBnd : BoundedBySource prog.body bodySrc) :
    let allSources : Delta → Prop := fun d => bodySrc d ∨ ∃ decl ∈ prog.sets, srcOf decl d
    let hClosed := scopeOf_negation_closed D allSources
    let bcS := boundedCausalOfSubset bcD hClosed.1
    evalProgram (ScopeOf D allSources) bcS prog = evalProgram D bcD prog := by
  intro allSources hClosed bcS
  unfold evalProgram
  have hEnvEq : evalSets (ScopeOf D allSources) bcS emptyEnv prog.sets =
      evalSets D bcD emptyEnv prog.sets :=
    evalSets_bounded_source_eq bcD hClosed srcOf prog.sets emptyEnv hSetsBnd
      (fun decl hMem d hDd hSrc => ScopeOf.base hDd (Or.inr ⟨decl, hMem, hSrc⟩))
  rw [hEnvEq]
  exact evalLocalTerm_bounded_source_eq bcD hClosed (evalSets D bcD emptyEnv prog.sets)
    prog.body bodySrc hBodyBnd (fun d hDd hSrc => ScopeOf.base hDd (Or.inl hSrc))

/--
  **Corollary — Entity-Anchored Named-Set Program Soundness (`evalProgram_anchored_sound`):**
  When every set declaration and the program body are anchored at entities in `E`,
  evaluating `prog` over `Scope D E` equals evaluating over the entire store `D`.
-/
theorem evalProgram_anchored_sound (D : DSet) (bcD : BoundedCausal D)
    (E : EntityId → Prop) (prog : Program)
    (hSetsAnch : ∀ decl ∈ prog.sets, BoundedBySource decl.fromTerm (targetsAny E))
    (hBodyAnch : BoundedBySource prog.body (targetsAny E)) :
    let hClosed := scope_negation_closed D E
    let bcS := boundedCausalOfSubset bcD hClosed.1
    evalProgram (Scope D E) bcS prog = evalProgram D bcD prog := by
  intro hClosed bcS
  unfold evalProgram
  have hEnvEq : evalSets (Scope D E) bcS emptyEnv prog.sets =
      evalSets D bcD emptyEnv prog.sets :=
    evalSets_bounded_source_eq bcD hClosed (fun _ => targetsAny E) prog.sets emptyEnv hSetsAnch
      (fun _ _ d hDd hTgt => Scope.base hDd hTgt)
  rw [hEnvEq]
  exact evalLocalTerm_bounded_source_eq bcD hClosed (evalSets D bcD emptyEnv prog.sets)
    prog.body (targetsAny E) hBodyAnch (fun d hDd hTgt => Scope.base hDd hTgt)

/-! ### Part D: SPEC-21 §4.5 — General `about`-Closure for `group(key, about, D)` & Named-Set Programs -/

/--
  A subset `S ⊆ D` is **`about`-closed** in `D` iff every delta `c ∈ D` pointing at a member
  `x ∈ S` via a `DeltaRef` role accepted by `about` also lies in `S`.
  (Generalizes `NegationClosed S D` from `"negates"` to arbitrary claims-about-claims:
  negations, evidence, and opinions.)
-/
def AboutClosed (about : AboutFilter) (S D : DSet) : Prop :=
  (S ⊆ᵣ D) ∧ ∀ x c r, S x → D c → about r → ⟨r, Target.delta x.id⟩ ∈ c.pointers → S c

/-- If `about₁` implies `about₂`, then `about₂`-closure implies `about₁`-closure. -/
theorem aboutClosed_mono {about₁ about₂ : AboutFilter} {S D : DSet}
    (hImp : ∀ r, about₁ r → about₂ r) (hClosed : AboutClosed about₂ S D) :
    AboutClosed about₁ S D :=
  ⟨hClosed.1, fun x c r hSx hDc hA1 hPtr => hClosed.2 x c r hSx hDc (hImp r hA1) hPtr⟩

/-- Any `about`-closed subset with `about "negates"` is negation-closed. -/
theorem aboutClosed_implies_negationClosed {about : AboutFilter} {S D : DSet}
    (hNeg : about "negates") (hClosed : AboutClosed about S D) :
    NegationClosed S D :=
  ⟨hClosed.1, fun x n hSx hDn hDir => hClosed.2 x n "negates" hSx hDn hNeg hDir⟩

/--
  Inductive scope `ScopeAbout about D P`: every delta in `D` matching `P`, closed transitively
  under every `DeltaRef` role accepted by `about` (negations, attestations, and opinions).
-/
inductive ScopeAbout (about : AboutFilter) (D : DSet) (P : Delta → Prop) : Delta → Prop where
  | base {d} : D d → P d → ScopeAbout about D P d
  | claim {x c r} : ScopeAbout about D P x → D c → about r →
      ⟨r, Target.delta x.id⟩ ∈ c.pointers → ScopeAbout about D P c

theorem scopeAbout_about_closed (about : AboutFilter) (D : DSet) (P : Delta → Prop) :
    AboutClosed about (ScopeAbout about D P) D := by
  constructor
  · intro d hS
    induction hS with
    | base hD _ => exact hD
    | claim _ hDc _ _ => exact hDc
  · intro x c r hSx hDc hAbout hPtr
    exact ScopeAbout.claim hSx hDc hAbout hPtr

/--
  **Theorem 11 — Exact Recursive `HVEntry` Tree Equality Under `about`-Closure (`buildEntry_about_closed_eq`):**
  If `S ⊆ D` is `about`-closed in `D`, then for every depth `k` and every `d ∈ S`,
  `buildEntry S about k d = buildEntry D about k d` — the entire recursive `about` tree
  (every negation, evidence attestation, opinion, and counter-claim) is identical over `S` and `D`.
-/
theorem buildEntry_about_closed_eq {about : AboutFilter} {S D : DSet}
    (hClosed : AboutClosed about S D) :
    ∀ (k : Nat) (d : Delta), S d → buildEntry S about k d = buildEntry D about k d
  | 0, _, _ => rfl
  | k + 1, d, hSd => by
    simp only [buildEntry]
    refine Prod.ext rfl ?_
    funext r child
    apply propext
    constructor
    · rintro ⟨hAbout, c, hSc, hPtr, rfl⟩
      refine ⟨hAbout, c, hClosed.1 c hSc, hPtr, ?_⟩
      exact buildEntry_about_closed_eq hClosed k c hSc
    · rintro ⟨hAbout, c, hDc, hPtr, rfl⟩
      have hSc : S c := hClosed.2 d c r hSd hDc hAbout hPtr
      refine ⟨hAbout, c, hSc, hPtr, ?_⟩
      exact (buildEntry_about_closed_eq hClosed k c hSc).symm

/-- Every delta filing under `key` (`byTargetContext` or `byRole`) at `root` targets `root`. -/
theorem filesUnder_targetsRoot (key : GroupKey) (root : EntityId) (prop : String)
    (D : DSet) (d : Delta) (hFile : filesUnder key root prop D d) :
    targetsAny (fun e => e = root) d := by
  cases key with
  | byTargetContext =>
    rcases hFile with ⟨_, p, hp, hTgt⟩
    exact ⟨p, hp, root, some prop, hTgt, rfl⟩
  | byRole =>
    rcases hFile with ⟨_, p, hp, _, ctx, hTgt⟩
    exact ⟨p, hp, root, ctx, hTgt, rfl⟩

/--
  **Theorem 12 — SPEC-21 §4.5 General `about`-Closure for `group(key, about, D)`:**
  For any `GroupKey` (`byTargetContext` or `byRole`), any `root`, any `prop`, any general
  `about : AboutFilter` (negations, evidence, opinions), and any depth `k`:
  evaluating `group(key, about)` over `ScopeAbout about D (targetsAny {root})` produces the
  EXACT SAME `HView` (top-level entries AND full recursive `about` trees) as over the full store `D`.
-/
theorem groupHView_scopeAbout_eq (key : GroupKey) (root : EntityId) (prop : String)
    (about : AboutFilter) (D : DSet) (k : Nat) :
    let S := ScopeAbout about D (targetsAny (fun e => e = root))
    groupHView key root about S k prop = groupHView key root about D k prop := by
  intro S
  have hClosed : AboutClosed about S D := scopeAbout_about_closed about D _
  funext e
  apply propext
  constructor
  · rintro ⟨d, hFileS, rfl⟩
    have hSd : S d := by cases key <;> exact hFileS.1
    have hFileD : filesUnder key root prop D d := by
      cases key with
      | byTargetContext => exact ⟨hClosed.1 d hFileS.1, hFileS.2⟩
      | byRole => exact ⟨hClosed.1 d hFileS.1, hFileS.2⟩
    exact ⟨d, hFileD, buildEntry_about_closed_eq hClosed k d hSd⟩
  · rintro ⟨d, hFileD, rfl⟩
    have hDd : D d := by cases key <;> exact hFileD.1
    have hTgt : targetsAny (fun e => e = root) d := filesUnder_targetsRoot key root prop D d hFileD
    have hSd : S d := ScopeAbout.base hDd hTgt
    have hFileS : filesUnder key root prop S d := by
      cases key with
      | byTargetContext => exact ⟨hSd, hFileD.2⟩
      | byRole => exact ⟨hSd, hFileD.2⟩
    exact ⟨d, hFileS, (buildEntry_about_closed_eq hClosed k d hSd).symm⟩

/--
  `groupHView` when top-level deltas come from a filtered `DSet` `R` while `about` trees are
  gathered from ambient `D` (or equivalently when `R = D` as in `groupHView`).
-/
def groupHViewAmbient (key : GroupKey) (root : EntityId) (about : AboutFilter)
    (R D : DSet) (k : Nat) (prop : String) : HVEntry k → Prop :=
  fun e => ∃ d, filesUnder key root prop R d ∧ e = buildEntry D about k d

/--
  **Theorem 13a — SPEC-21 §4.5 Program + Operand-Local `group(key, about, ...)` Closure:**
  Let `prog = { sets, body }` be any SPEC-21 program where each set `decl ∈ sets` is bounded by
  `srcOf decl`, and let `aboutAll r := r = "negates" ∨ about r` and
  `allSources d := targetsAny (· = root) d ∨ ∃ decl ∈ prog.sets, srcOf decl d`.
  Let `S := ScopeAbout aboutAll D allSources`.
  Then evaluating `prog` and applying operand-local `groupHView key root about` over `S` yields
  the exact same `HView` as over the full store `D` (with no side-condition on `prog.body`).
  Note: under operand-local `groupHView`, both sides gather `about` solely from `evalProgram`, so
  any retraction dropped by `prog.body` is absent on both sides; use
  `evalProgram_groupHViewAmbient_about_closure_sound` below when `about` trees are gathered from
  the ambient store `D` (SPEC-21 §4.1 D6).
-/
theorem evalProgram_groupHView_about_closure_sound (D : DSet) (bcD : BoundedCausal D)
    (key : GroupKey) (root : EntityId) (prop : String) (about : AboutFilter) (k : Nat)
    (prog : Program) (srcOf : SetDecl → (Delta → Prop))
    (hSetsBnd : ∀ decl ∈ prog.sets, BoundedBySource decl.fromTerm (srcOf decl)) :
    let aboutAll : AboutFilter := fun r => r = "negates" ∨ about r
    let allSources : Delta → Prop :=
      fun d => targetsAny (fun e => e = root) d ∨ ∃ decl ∈ prog.sets, srcOf decl d
    let S := ScopeAbout aboutAll D allSources
    let hAboutAllClosed := scopeAbout_about_closed aboutAll D allSources
    let hNegClosed := aboutClosed_implies_negationClosed (Or.inl rfl) hAboutAllClosed
    let bcS := boundedCausalOfSubset bcD hNegClosed.1
    groupHView key root about (evalProgram S bcS prog) k prop =
      groupHView key root about (evalProgram D bcD prog) k prop := by
  intro aboutAll allSources S hAboutAllClosed hNegClosed bcS
  have hEnvEq : evalSets S bcS emptyEnv prog.sets = evalSets D bcD emptyEnv prog.sets :=
    evalSets_bounded_source_eq bcD hNegClosed srcOf prog.sets emptyEnv hSetsBnd
      (fun decl hMem d hDd hSrc => ScopeAbout.base hDd (Or.inr ⟨decl, hMem, hSrc⟩))
  have hProgAgree : ∀ x, S x → (evalProgram S bcS prog x ↔ evalProgram D bcD prog x) := by
    intro x hSx
    unfold evalProgram
    rw [hEnvEq]
    exact evalLocalTerm_negation_closed_agree bcD hNegClosed
      (evalSets D bcD emptyEnv prog.sets) prog.body x hSx
  have hProgSubS : evalProgram S bcS prog ⊆ᵣ S :=
    evalLocalTerm_subset S bcS _ prog.body
  have hProgSubD : evalProgram D bcD prog ⊆ᵣ D :=
    evalLocalTerm_subset D bcD _ prog.body
  have hAboutProgClosed : AboutClosed about (evalProgram S bcS prog) (evalProgram D bcD prog) := by
    constructor
    · intro x hRSx
      exact (hProgAgree x (hProgSubS x hRSx)).mp hRSx
    · intro x c r hRSx hRDc hAb hPtr
      have hSx : S x := hProgSubS x hRSx
      have hDc : D c := hProgSubD c hRDc
      have hSc : S c := hAboutAllClosed.2 x c r hSx hDc (Or.inr hAb) hPtr
      exact (hProgAgree c hSc).mpr hRDc
  funext e
  apply propext
  constructor
  · rintro ⟨d, hFileS, rfl⟩
    have hRSd : evalProgram S bcS prog d := by cases key <;> exact hFileS.1
    have hRDd : evalProgram D bcD prog d := hAboutProgClosed.1 d hRSd
    have hFileD : filesUnder key root prop (evalProgram D bcD prog) d := by
      cases key with
      | byTargetContext => exact ⟨hRDd, hFileS.2⟩
      | byRole => exact ⟨hRDd, hFileS.2⟩
    exact ⟨d, hFileD, buildEntry_about_closed_eq hAboutProgClosed k d hRSd⟩
  · rintro ⟨d, hFileD, rfl⟩
    have hRDd : evalProgram D bcD prog d := by cases key <;> exact hFileD.1
    have hDd : D d := hProgSubD d hRDd
    have hTgt : targetsAny (fun e => e = root) d :=
      filesUnder_targetsRoot key root prop (evalProgram D bcD prog) d hFileD
    have hSd : S d := ScopeAbout.base hDd (Or.inl hTgt)
    have hRSd : evalProgram S bcS prog d := (hProgAgree d hSd).mpr hRDd
    have hFileS : filesUnder key root prop (evalProgram S bcS prog) d := by
      cases key with
      | byTargetContext => exact ⟨hRSd, hFileD.2⟩
      | byRole => exact ⟨hRSd, hFileD.2⟩
    exact ⟨d, hFileS, (buildEntry_about_closed_eq hAboutProgClosed k d hRSd).symm⟩

/--
  **Theorem 13b — Unconditional Program + Ambient-`about` `group` Closure (Zero Body Side-Condition):**
  For ANY SPEC-21 `Program` `{ sets, body }` (even when `body` selects only top-level deltas and
  drops `about` claims), gathering top-level deltas from `evalProgram` and `about` trees from the
  ambient scope `S := ScopeAbout (negates ∨ about) D (targetsAny {root} ∪ setSources)` produces
  the EXACT SAME `HView` as over the full store `D`.
-/
theorem evalProgram_groupHViewAmbient_about_closure_sound (D : DSet) (bcD : BoundedCausal D)
    (key : GroupKey) (root : EntityId) (prop : String) (about : AboutFilter) (k : Nat)
    (prog : Program) (srcOf : SetDecl → (Delta → Prop))
    (hSetsBnd : ∀ decl ∈ prog.sets, BoundedBySource decl.fromTerm (srcOf decl)) :
    let aboutAll : AboutFilter := fun r => r = "negates" ∨ about r
    let allSources : Delta → Prop :=
      fun d => targetsAny (fun e => e = root) d ∨ ∃ decl ∈ prog.sets, srcOf decl d
    let S := ScopeAbout aboutAll D allSources
    let hAboutAllClosed := scopeAbout_about_closed aboutAll D allSources
    let hNegClosed := aboutClosed_implies_negationClosed (Or.inl rfl) hAboutAllClosed
    let bcS := boundedCausalOfSubset bcD hNegClosed.1
    groupHViewAmbient key root about (evalProgram S bcS prog) S k prop =
      groupHViewAmbient key root about (evalProgram D bcD prog) D k prop := by
  intro aboutAll allSources S hAboutAllClosed hNegClosed bcS
  have hAboutClosed : AboutClosed about S D :=
    aboutClosed_mono (fun _ h => Or.inr h) hAboutAllClosed
  have hEnvEq : evalSets S bcS emptyEnv prog.sets = evalSets D bcD emptyEnv prog.sets :=
    evalSets_bounded_source_eq bcD hNegClosed srcOf prog.sets emptyEnv hSetsBnd
      (fun decl hMem d hDd hSrc => ScopeAbout.base hDd (Or.inr ⟨decl, hMem, hSrc⟩))
  have hProgAgree : ∀ x, S x → (evalProgram S bcS prog x ↔ evalProgram D bcD prog x) := by
    intro x hSx
    unfold evalProgram
    rw [hEnvEq]
    exact evalLocalTerm_negation_closed_agree bcD hNegClosed
      (evalSets D bcD emptyEnv prog.sets) prog.body x hSx
  have hProgSubS : evalProgram S bcS prog ⊆ᵣ S := evalLocalTerm_subset S bcS _ prog.body
  have hProgSubD : evalProgram D bcD prog ⊆ᵣ D := evalLocalTerm_subset D bcD _ prog.body
  funext e
  apply propext
  constructor
  · rintro ⟨d, hFileS, rfl⟩
    have hRSd : evalProgram S bcS prog d := by cases key <;> exact hFileS.1
    have hSd : S d := hProgSubS d hRSd
    have hRDd : evalProgram D bcD prog d := (hProgAgree d hSd).mp hRSd
    have hFileD : filesUnder key root prop (evalProgram D bcD prog) d := by
      cases key with
      | byTargetContext => exact ⟨hRDd, hFileS.2⟩
      | byRole => exact ⟨hRDd, hFileS.2⟩
    exact ⟨d, hFileD, buildEntry_about_closed_eq hAboutClosed k d hSd⟩
  · rintro ⟨d, hFileD, rfl⟩
    have hRDd : evalProgram D bcD prog d := by cases key <;> exact hFileD.1
    have hDd : D d := hProgSubD d hRDd
    have hTgt : targetsAny (fun e => e = root) d :=
      filesUnder_targetsRoot key root prop (evalProgram D bcD prog) d hFileD
    have hSd : S d := ScopeAbout.base hDd (Or.inl hTgt)
    have hRSd : evalProgram S bcS prog d := (hProgAgree d hSd).mpr hRDd
    have hFileS : filesUnder key root prop (evalProgram S bcS prog) d := by
      cases key with
      | byTargetContext => exact ⟨hRSd, hFileD.2⟩
      | byRole => exact ⟨hRSd, hFileD.2⟩
    exact ⟨d, hFileS, (buildEntry_about_closed_eq hAboutClosed k d hSd).symm⟩

end Rhizomatic.LocalAlgebra
