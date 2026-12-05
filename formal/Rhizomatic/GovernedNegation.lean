/-
  Rhizomatic Formal Kernel — Governed & Validity-Windowed Negation
  (SPEC-1 `spec/01-delta.md:291`, SPEC-2 `spec/02-operators.md:178,286`,
   SPEC-4 `spec/04-reactor.md:57`, SPEC-17 `spec/17-anchored-reads.PROPOSAL.md:73`)

  Generalizes `Rhizomatic.Core`'s unconditional negation to the model with:
  - Validity windows `[validFrom, validUntil)` evaluated at an explicit `now : Nat`.
  - Caller-supplied suppression rules `rule : Delta → Delta → Prop` (e.g. self-retraction
    `n.author = d.author` or `inView` trusted-roster masks).

  Machine-checked theorems (zero `sorry`, zero custom axioms):
  1. `govNegated_iff` — well-founded fixpoint equation (`spec/02-operators.md:178`, `spec/04-reactor.md:57`).
  2. `expired_negation_never_suppresses` — an expired/not-yet-valid negation cannot suppress `d`
     (`spec/04-reactor.md:57`).
  3. `expired_target_still_negatable` — per SPEC-4 §3.1 (`spec/04-reactor.md:57`), an expired target
     `d` can still be queried as negated by a valid negator `n`.
  4. `outsider_negation_never_suppresses` — under self-retraction (or any rule `rule`),
     unpermitted outsider negations cannot suppress `d`.
  5. `governed_closure_lemma` — SPEC-17 §4 Closure Lemma (`spec/17-anchored-reads.PROPOSAL.md:73`)
     holds under any suppression rule `rule` and validity window assignment at any `now`.
-/

import Rhizomatic.Core

namespace Rhizomatic.GovernedNegation

open Rhizomatic.Core

/-- Validity interval `[validFrom, validUntil)` (SPEC-1 §2, SPEC-2 §5). -/
structure ValidityWindow where
  validFrom : Nat
  validUntil : Option Nat
  deriving DecidableEq, Repr

/-- A delta with window `w` is valid at `now` iff `validFrom ≤ now` and `now < validUntil` (if set). -/
def validAt (now : Nat) (w : ValidityWindow) : Prop :=
  w.validFrom ≤ now ∧ ∀ u, w.validUntil = some u → now < u

/--
  Effective direct negation edge at `now` under suppression rule `rule`:
  - `n` is valid at `now` (SPEC-4 §3.1: every negation edge MUST be valid at `now`),
  - `rule n d` permits `n` to suppress `d`, and
  - `n` carries `{role: "negates", target: DeltaRef(d.id)}`.
-/
def validDirectNegates (now : Nat) (winOf : Delta → ValidityWindow)
    (rule : Delta → Delta → Prop) (n d : Delta) : Prop :=
  validAt now (winOf n) ∧ rule n d ∧ directNegates n d

/--
  Fuel-indexed governed negation over `D` (`spec/04-reactor.md:68-72`):
  per SPEC-4 §3.1, the target `d` MUST be held in `D` (missing or erased targets return `False`),
  while `d`'s own validity window is not checked.
-/
def govNegatedFuel (D : DSet) (now : Nat) (winOf : Delta → ValidityWindow)
    (rule : Delta → Delta → Prop) : Nat → Delta → Prop
  | 0, _ => False
  | k + 1, d =>
    D d ∧ ∃ n, D n ∧ validDirectNegates now winOf rule n d ∧
      ¬ govNegatedFuel D now winOf rule k n

/-- Fuel irrelevance once fuel exceeds `bc.bound - d.id`. -/
theorem govNegatedFuel_irrel {D : DSet} (bc : BoundedCausal D)
    (now : Nat) (winOf : Delta → ValidityWindow) (rule : Delta → Delta → Prop) :
    ∀ k₁ k₂ d, bc.bound - d.id < k₁ → bc.bound - d.id < k₂ →
      (govNegatedFuel D now winOf rule k₁ d ↔ govNegatedFuel D now winOf rule k₂ d) := by
  intro k₁
  induction k₁ with
  | zero =>
    intro _ _ h1
    omega
  | succ k₁ ih =>
    intro k₂ d h1 h2
    cases k₂ with
    | zero => omega
    | succ k₂ =>
      simp only [govNegatedFuel]
      constructor
      · rintro ⟨hDd, n, hDn, hVNeg, hNot⟩
        refine ⟨hDd, n, hDn, hVNeg, ?_⟩
        have hlt : d.id < n.id := bc.causal_acyclic n d hDn hVNeg.2.2
        have hle : n.id ≤ bc.bound := bc.id_le_bound n hDn
        have hsub : bc.bound - n.id < bc.bound - d.id :=
          Nat.sub_lt_sub_left (Nat.lt_of_lt_of_le hlt hle) hlt
        have hk1 : bc.bound - n.id < k₁ := Nat.lt_of_lt_of_le hsub (Nat.lt_succ_iff.mp h1)
        have hk2 : bc.bound - n.id < k₂ := Nat.lt_of_lt_of_le hsub (Nat.lt_succ_iff.mp h2)
        intro h2'
        exact hNot ((ih k₂ n hk1 hk2).mpr h2')
      · rintro ⟨hDd, n, hDn, hVNeg, hNot⟩
        refine ⟨hDd, n, hDn, hVNeg, ?_⟩
        have hlt : d.id < n.id := bc.causal_acyclic n d hDn hVNeg.2.2
        have hle : n.id ≤ bc.bound := bc.id_le_bound n hDn
        have hsub : bc.bound - n.id < bc.bound - d.id :=
          Nat.sub_lt_sub_left (Nat.lt_of_lt_of_le hlt hle) hlt
        have hk1 : bc.bound - n.id < k₁ := Nat.lt_of_lt_of_le hsub (Nat.lt_succ_iff.mp h1)
        have hk2 : bc.bound - n.id < k₂ := Nat.lt_of_lt_of_le hsub (Nat.lt_succ_iff.mp h2)
        intro h1'
        exact hNot ((ih k₂ n hk1 hk2).mp h1')

/-- Canonical governed & validity-windowed negation over a bounded causal `D`. -/
def govNegated (D : DSet) (bc : BoundedCausal D) (now : Nat)
    (winOf : Delta → ValidityWindow) (rule : Delta → Delta → Prop) (d : Delta) : Prop :=
  govNegatedFuel D now winOf rule (bc.bound + 1) d

/--
  **Theorem 1 — Governed Negation Fixpoint (`spec/02-operators.md:178`, `spec/04-reactor.md:68-72`):**
  `d` is governed-negated at `now` iff `d` is held in `D` and there exists a held, valid,
  rule-permitted direct negator `n` of `d` that is not itself governed-negated at `now`.
-/
theorem govNegated_iff {D : DSet} (bc : BoundedCausal D) (now : Nat)
    (winOf : Delta → ValidityWindow) (rule : Delta → Delta → Prop) (d : Delta) :
    govNegated D bc now winOf rule d ↔
      D d ∧ ∃ n, D n ∧ validDirectNegates now winOf rule n d ∧ ¬ govNegated D bc now winOf rule n := by
  unfold govNegated
  simp only [govNegatedFuel]
  constructor
  · rintro ⟨hDd, n, hDn, hVNeg, hNot⟩
    refine ⟨hDd, n, hDn, hVNeg, ?_⟩
    have hlt : d.id < n.id := bc.causal_acyclic n d hDn hVNeg.2.2
    have hle : n.id ≤ bc.bound := bc.id_le_bound n hDn
    have hpos : 0 < n.id := Nat.lt_of_le_of_lt (Nat.zero_le d.id) hlt
    have h1 : bc.bound - n.id < bc.bound := Nat.sub_lt (Nat.lt_of_lt_of_le hpos hle) hpos
    have h2 : bc.bound - n.id < bc.bound + 1 := Nat.lt_succ_of_lt h1
    intro hN
    exact hNot ((govNegatedFuel_irrel bc now winOf rule bc.bound (bc.bound + 1) n h1 h2).mpr hN)
  · rintro ⟨hDd, n, hDn, hVNeg, hNot⟩
    refine ⟨hDd, n, hDn, hVNeg, ?_⟩
    have hlt : d.id < n.id := bc.causal_acyclic n d hDn hVNeg.2.2
    have hle : n.id ≤ bc.bound := bc.id_le_bound n hDn
    have hpos : 0 < n.id := Nat.lt_of_le_of_lt (Nat.zero_le d.id) hlt
    have h1 : bc.bound - n.id < bc.bound := Nat.sub_lt (Nat.lt_of_lt_of_le hpos hle) hpos
    have h2 : bc.bound - n.id < bc.bound + 1 := Nat.lt_succ_of_lt h1
    intro hN
    exact hNot ((govNegatedFuel_irrel bc now winOf rule bc.bound (bc.bound + 1) n h1 h2).mp hN)

/-- **Missing or Erased Target Returns False (`spec/04-reactor.md:68,72`):** -/
theorem missing_target_not_negated {D : DSet} (bc : BoundedCausal D) (now : Nat)
    (winOf : Delta → ValidityWindow) (rule : Delta → Delta → Prop) (d : Delta)
    (hMissing : ¬ D d) :
    ¬ govNegated D bc now winOf rule d := by
  intro hNeg
  exact hMissing ((govNegated_iff bc now winOf rule d).mp hNeg).1

/--
  **Theorem 2 — Expired Negation Never Suppresses (`spec/04-reactor.md:68-72`):**
  If every direct negator of `d` in `D` is invalid (not yet valid or expired) at `now`,
  then `d` is NOT negated at `now`.
-/
theorem expired_negation_never_suppresses {D : DSet} (bc : BoundedCausal D) (now : Nat)
    (winOf : Delta → ValidityWindow) (rule : Delta → Delta → Prop) (d : Delta)
    (hAllExpired : ∀ n, D n → directNegates n d → ¬ validAt now (winOf n)) :
    ¬ govNegated D bc now winOf rule d := by
  rw [govNegated_iff]
  rintro ⟨_, n, hDn, ⟨hVal, _, hDir⟩, _⟩
  exact hAllExpired n hDn hDir hVal

/--
  **Theorem 3 — Expired Historical Target Remains Negatable (`spec/04-reactor.md:68-69`):**
  A held target delta's own validity window does NOT block negation queries: even when
  `¬ validAt now (winOf d)`, a valid un-negated negator `n` still negates `d`.
-/
theorem expired_target_still_negatable :
    ∃ (D : DSet) (bc : BoundedCausal D) (now : Nat) (winOf : Delta → ValidityWindow) (d : Delta),
      D d ∧ ¬ d.pointers.isEmpty ∧ ¬ validAt now (winOf d) ∧
        govNegated D bc now winOf (fun _ _ => True) d := by
  let d : Delta := {
    id := 1, author := "alice", timestamp := 10
    pointers := [⟨"subject", Target.entity "item:1" (some "note")⟩]
  }
  let n : Delta := {
    id := 2, author := "alice", timestamp := 20
    pointers := [⟨"negates", Target.delta 1⟩]
  }
  let D : DSet := fun x => x = d ∨ x = n
  let winOf : Delta → ValidityWindow := fun x =>
    if x.id == 1 then { validFrom := 10, validUntil := some 50 }
    else { validFrom := 20, validUntil := none }
  have bc : BoundedCausal D := {
    bound := 2
    id_le_bound := by
      intro x hx
      rcases hx with rfl | rfl <;> simp [d, n]
    causal_acyclic := by
      intro a b ha hNeg
      rcases ha with rfl | rfl
      · simp [directNegates, d] at hNeg
      · simp [directNegates, n] at hNeg
        rw [hNeg]
        simp [n]
  }
  refine ⟨D, bc, 100, winOf, d, Or.inl rfl, by simp [d], ?_, ?_⟩
  · intro hVal
    have hLt := hVal.2 50 (by simp [winOf, d])
    omega
  · rw [govNegated_iff]
    refine ⟨Or.inl rfl, n, Or.inr rfl, ⟨⟨by simp [winOf, n], fun u hu => by simp [winOf, n] at hu⟩, trivial,
      by simp [directNegates, n, d]⟩, ?_⟩
    rw [govNegated_iff]
    rintro ⟨_, m, hDm, ⟨_, _, hDir⟩, _⟩
    rcases hDm with rfl | rfl <;> simp [directNegates, d, n] at hDir

/-- Self-retraction suppression rule. -/
def selfRetractOnly (n d : Delta) : Prop :=
  n.author = d.author

/--
  **Theorem 4 — Outsider Anti-Griefing Under Governed Negation:**
  Under any suppression rule `rule` (including `selfRetractOnly`), if no held direct negator
  of `d` satisfies `rule n d`, then `d` is never suppressed.
-/
theorem outsider_negation_never_suppresses {D : DSet} (bc : BoundedCausal D) (now : Nat)
    (winOf : Delta → ValidityWindow) (rule : Delta → Delta → Prop) (d : Delta)
    (hNoPermitted : ∀ n, D n → directNegates n d → ¬ rule n d) :
    ¬ govNegated D bc now winOf rule d := by
  rw [govNegated_iff]
  rintro ⟨_, n, hDn, ⟨_, hRule, hDir⟩, _⟩
  exact hNoPermitted n hDn hDir hRule

private theorem govNegatedFuel_closure_eq {S D : DSet} (hClosed : NegationClosed S D)
    (now : Nat) (winOf : Delta → ValidityWindow) (rule : Delta → Delta → Prop) :
    ∀ k x, S x →
      (govNegatedFuel S now winOf rule k x ↔ govNegatedFuel D now winOf rule k x) := by
  intro k
  induction k with
  | zero =>
    intro _ _
    simp [govNegatedFuel]
  | succ k ih =>
    intro x hSx
    simp only [govNegatedFuel]
    constructor
    · rintro ⟨_, n, hSn, hVNeg, hNotS⟩
      refine ⟨hClosed.1 x hSx, n, hClosed.1 n hSn, hVNeg, ?_⟩
      intro hD
      exact hNotS ((ih n hSn).mpr hD)
    · rintro ⟨_, n, hDn, hVNeg, hNotD⟩
      have hSn : S n := hClosed.2 x n hSx hDn hVNeg.2.2
      refine ⟨hSx, n, hSn, hVNeg, ?_⟩
      intro hS
      exact hNotD ((ih n hSn).mp hS)

/--
  **Theorem 5 — SPEC-17 Closure Lemma for Governed & Validity-Windowed Negation (`spec/17-anchored-reads.PROPOSAL.md:73`):**
  For any negation-closed subset `S ⊆ D`, any timestamp `now`, any validity window map
  `winOf`, and any suppression rule `rule`, governed negation over `S` agrees identically
  with governed negation over the full store `D` for every `x ∈ S`.
-/
theorem governed_closure_lemma {S D : DSet} (bcD : BoundedCausal D)
    (hClosed : NegationClosed S D) (now : Nat)
    (winOf : Delta → ValidityWindow) (rule : Delta → Delta → Prop)
    {x : Delta} (hSx : S x) :
    govNegated S (boundedCausalOfSubset bcD hClosed.1) now winOf rule x ↔
      govNegated D bcD now winOf rule x := by
  unfold govNegated
  exact govNegatedFuel_closure_eq hClosed now winOf rule (bcD.bound + 1) x hSx

end Rhizomatic.GovernedNegation
