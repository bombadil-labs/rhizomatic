/-
  Rhizomatic Formal Kernel — Pure-Derivation Non-Interference & Non-Provisional Batch Admission
  (SPEC-7 `spec/07-derivation.md:45` [supporting issue #182],
   SPEC-6 vNext `spec/06-peer-admission.PROPOSAL.md:44` [PROPOSAL])

  Theorems about a simplified model of derivation replay non-interference and non-provisional
  batch admission (zero `sorry`, zero custom axioms):

  Part A — Pure-Derivation Non-Interference (`spec/07-derivation.md:45`, supporting issue #182):
  1. `replay_sound_iff_noninterfering` — pure derivation replay over `rhizomatic.derived.from`
     succeeds iff the function factors through canonical hashed bytes (`NonInterfering`).
  2. `reading_name_breaks_replay` — counterexample supporting issue #182: a native derivation
     inspecting unhashed host metadata (`readingName`) returns distinct outputs for identical
     `rhizomatic.derived.from` hashes.

  Part B — SPEC-6 vNext §2 Non-Provisional Batch Admission (`spec/06-peer-admission.PROPOSAL.md:44`, PROPOSAL):
  3. `nonprovisional_blocks_unadmitted_grant` — evaluating candidate guards strictly against
     `preAdmitted` ensures a grant delta `g` appearing in the same transfer cannot authorize a
     dependent delta `d` in that transfer.
  4. `provisional_admission_unsound` — counterexample showing provisional batch evaluation lets
     a later-rejected grant authorize a surviving delta.
-/

import Rhizomatic.Core

namespace Rhizomatic.Admission

open Rhizomatic.Core

/-! ### Part A: Pure-Derivation Non-Interference (`spec/07-derivation.md:49`, supporting issue #182) -/

/--
  Host-side invocation input passed to a native pure derivation function (`spec/07-derivation.md:49`):
  carries the normative replay inputs `(fnHash, root, canonicalBytes)` plus unhashed host metadata
  (`readingName`, supporting issue #182).
-/
structure HostView where
  fnHash : String
  root : EntityId
  canonicalBytes : String
  readingName : String
  deriving DecidableEq, Repr

/-- The normative pure-replay projection `(fnHash, binding root, input HyperView canonical bytes)`. -/
def canonicalProj (v : HostView) : String × EntityId × String :=
  (v.fnHash, v.root, v.canonicalBytes)

/-- A derivation function `fn` is non-interfering iff it depends only on `canonicalProj`. -/
def NonInterfering (fn : HostView → String) : Prop :=
  ∀ v₁ v₂, canonicalProj v₁ = canonicalProj v₂ → fn v₁ = fn v₂

/-- `fn` factors through the normative replay inputs iff `fn = g ∘ canonicalProj` for some `g`. -/
def FactorsThroughCanonical (fn : HostView → String) : Prop :=
  ∃ g : String × EntityId × String → String, ∀ v, fn v = g (canonicalProj v)

/--
  **Theorem 1 — Replay Soundness Characterization (`spec/07-derivation.md:49`):**
  A pure derivation function is deterministically replayable from `(fnHash, root, derived.from)`
  (`FactorsThroughCanonical fn`) iff it satisfies `NonInterfering fn`.
-/
theorem replay_sound_iff_noninterfering (fn : HostView → String) :
    FactorsThroughCanonical fn ↔ NonInterfering fn := by
  constructor
  · rintro ⟨g, hg⟩ v₁ v₂ hEq
    rw [hg v₁, hg v₂, hEq]
  · intro hNI
    refine ⟨fun ⟨fh, r, bytes⟩ => fn { fnHash := fh, root := r, canonicalBytes := bytes, readingName := "" }, ?_⟩
    intro v
    exact hNI v { fnHash := v.fnHash, root := v.root, canonicalBytes := v.canonicalBytes, readingName := "" } rfl

/--
  **Theorem 2 (Counterexample, supporting issue #182) — Reading Unhashed Metadata Breaks Replay:**
  A native derivation function that inspects `v.readingName` violates `NonInterfering` and
  produces two distinct outputs for two `HostView`s with identical `(fnHash, root, canonicalBytes)`.
-/
theorem reading_name_breaks_replay :
    ∃ (fn : HostView → String) (v₁ v₂ : HostView),
      canonicalProj v₁ = canonicalProj v₂ ∧ fn v₁ ≠ fn v₂ ∧ ¬ NonInterfering fn := by
  let fn : HostView → String := fun v => "out:" ++ v.readingName
  let v₁ : HostView := { fnHash := "fn:1", root := "entity:a", canonicalBytes := "cbor:abc", readingName := "reading_alpha" }
  let v₂ : HostView := { fnHash := "fn:1", root := "entity:a", canonicalBytes := "cbor:abc", readingName := "reading_beta" }
  refine ⟨fn, v₁, v₂, rfl, ?_, ?_⟩
  · simp [fn, v₁, v₂]
  · intro hNI
    have hEq := hNI v₁ v₂ rfl
    simp [fn, v₁, v₂] at hEq

/-! ### Part B: SPEC-6 vNext §2 — Non-Provisional Batch Admission (`spec/06-peer-admission.PROPOSAL.md:44`, PROPOSAL) -/

/--
  Non-provisional batch admission (`spec/06-peer-admission.PROPOSAL.md:44`):
  Every candidate in `batch` is checked by `guard` against `preAdmitted` only — never
  against other candidates arriving in the same transfer.
-/
def admitBatchNonProvisional (guard : DSet → Delta → Prop) (preAdmitted : DSet)
    (batch : List Delta) : DSet :=
  fun d => preAdmitted d ∨ (d ∈ batch ∧ guard preAdmitted d)

/--
  **Theorem 3 — Non-Provisional Batch Admission Safety (`spec/06-peer-admission.PROPOSAL.md:44`):**
  If a dependent delta `d` requires an admitted grant `g` (`∀ S, guard S d → S g`), and
  `g` is not in `preAdmitted`, then `d` is not admitted by `admitBatchNonProvisional` —
  even if `g` appears alongside `d` in the same incoming `batch`.
-/
theorem nonprovisional_blocks_unadmitted_grant
    (guard : DSet → Delta → Prop) (preAdmitted : DSet) (batch : List Delta)
    {g d : Delta}
    (hRequiresGrant : ∀ S, guard S d → S g)
    (hNotPreG : ¬ preAdmitted g)
    (hNotPreD : ¬ preAdmitted d) :
    ¬ admitBatchNonProvisional guard preAdmitted batch d := by
  rintro (hPre | ⟨_, hGuard⟩)
  · exact hNotPreD hPre
  · exact hNotPreG (hRequiresGrant preAdmitted hGuard)

/--
  Buggy provisional admission: checks `d` against `preAdmitted ∪ {g}` while `g` is still
  provisional, then later rejects `g` while keeping `d` admitted.
-/
def provisionalAdmitWithLateReject (guard : DSet → Delta → Prop) (preAdmitted : DSet)
    (g d : Delta) : DSet :=
  let provisional : DSet := fun x => preAdmitted x ∨ x = g
  fun x => preAdmitted x ∨ (x = d ∧ guard provisional d)

/--
  **Theorem 4 (Counterexample) — Provisional Batch Evaluation Is Unsound:**
  Evaluating a dependent delta `d` against a provisional grant `g` from the same transfer
  allows `d` to enter the admitted set even though `g` is not admitted in the resulting state.
-/
theorem provisional_admission_unsound :
    ∃ (guard : DSet → Delta → Prop) (preAdmitted : DSet) (g d : Delta),
      (∀ S, guard S d → S g) ∧
      let post := provisionalAdmitWithLateReject guard preAdmitted g d
      post d ∧ ¬ post g := by
  let g : Delta := { id := 1, author := "admin", timestamp := 10, pointers := [] }
  let d : Delta := { id := 2, author := "bob", timestamp := 20, pointers := [] }
  let guard : DSet → Delta → Prop := fun S x => x = d → S g
  let preAdmitted : DSet := emptySet
  refine ⟨guard, preAdmitted, g, d, fun S h => h rfl, ?_, ?_⟩
  · exact Or.inr ⟨rfl, fun _ => Or.inr rfl⟩
  · rintro (hEmpty | ⟨hEq, _⟩)
    · exact hEmpty
    · have := congrArg Delta.id hEq
      simp [g, d] at this

end Rhizomatic.Admission
