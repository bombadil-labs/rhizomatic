/-
  Rhizomatic Formal Kernel — Pure-Function Non-Interference & Non-Provisional Batch Admission
  (SPEC-7 `spec/07-derivation.md:49` [supporting issue #182],
   SPEC-6 vNext `spec/06-peer-admission.PROPOSAL.md:44` [PROPOSAL])

  Theorems about a simplified model of pure-function non-interference and non-provisional
  batch admission (zero `sorry`, zero custom axioms):

  Part A — Pure-Function Non-Interference (`spec/07-derivation.md:49`, supporting issue #182):
  1. `output_factors_iff_noninterfering` — a native function's output depends solely on
     `(fnHash, binding root, input HyperView canonical bytes)` iff it satisfies
     `NonInterfering`. The canonical bytes are this model's input and a stronger condition than
     SPEC-7 §4: the spec names the input HyperView, and a native function can see data that
     the bytes omit (issue #182). (Full SPEC-7 §4 replay verification also checks the
     `rhizomatic.derived.from` pointer, rebuilds emitted claims, compares content addresses,
     and verifies the signature — those checks are outside this model.)
  2. `reading_name_breaks_noninterference` — counterexample supporting issue #182: a native
     function inspecting unhashed host metadata (`readingName`) returns distinct outputs for
     identical `(fnHash, root, canonicalBytes)`.

  Part B — SPEC-6 vNext §2 Non-Provisional Batch Admission (`spec/06-peer-admission.PROPOSAL.md:44`, PROPOSAL):
  3. `nonprovisional_blocks_unadmitted_grant` — evaluating candidate guards strictly against
     `preAdmitted` ensures a grant delta `g` appearing in the same transfer cannot authorize a
     dependent delta `d` in that transfer.
  4. `provisional_admission_unsound` — counterexample over admissible deltas (non-empty pointers)
     where `g` genuinely fails `guard preAdmitted g`, `d` is not pre-admitted and requires `g`,
     yet evaluating `d` against `preAdmitted ∪ {g}` admits `d` even though `g` is rejected.
-/

import Rhizomatic.Core

namespace Rhizomatic.Admission

open Rhizomatic.Core

/-! ### Part A: Pure-Function Non-Interference (`spec/07-derivation.md:49`, supporting issue #182) -/

/--
  Host-side input to a native pure derivation function (`spec/07-derivation.md:49`).
  SPEC-7 §4 names the inputs `(fnHash, binding root, input HyperView)`.
  The HyperView is the view as the host holds it.
  This model stands for that view by its canonical bytes, `canonicalBytes`.
  `readingName` is host metadata that the canonical bytes omit (supporting issue #182).
-/
structure HostView where
  fnHash : String
  root : EntityId
  canonicalBytes : String
  readingName : String
  deriving DecidableEq, Repr

/--
  The model's input projection `(fnHash, binding root, input HyperView canonical bytes)`.
  SPEC-7 §4 names the HyperView that the host holds, not its canonical bytes.
  So factoring through this projection is a stronger condition than the spec asks (issue #182).
-/
def canonicalProj (v : HostView) : String × EntityId × String :=
  (v.fnHash, v.root, v.canonicalBytes)

/-- A derivation function `fn` is non-interfering iff it depends only on `canonicalProj`. -/
def NonInterfering (fn : HostView → String) : Prop :=
  ∀ v₁ v₂, canonicalProj v₁ = canonicalProj v₂ → fn v₁ = fn v₂

/-- `fn` factors through the model's projection iff `fn = g ∘ canonicalProj` for some `g`. -/
def FactorsThroughCanonical (fn : HostView → String) : Prop :=
  ∃ g : String × EntityId × String → String, ∀ v, fn v = g (canonicalProj v)

/--
  **Theorem 1 — Pure-Function Output Factoring (`spec/07-derivation.md:49`):**
  A native function's output is a pure function of `(fnHash, binding root, input HyperView canonical bytes)`
  (`FactorsThroughCanonical fn`) iff it satisfies `NonInterfering fn`.
  (Note: full SPEC-7 §4 replay verification additionally checks `derived.from`, claim rebuild,
  content address equality, and signature verification, which are outside this model.)
-/
theorem output_factors_iff_noninterfering (fn : HostView → String) :
    FactorsThroughCanonical fn ↔ NonInterfering fn := by
  constructor
  · rintro ⟨g, hg⟩ v₁ v₂ hEq
    rw [hg v₁, hg v₂, hEq]
  · intro hNI
    refine ⟨fun ⟨fh, r, bytes⟩ => fn { fnHash := fh, root := r, canonicalBytes := bytes, readingName := "" }, ?_⟩
    intro v
    exact hNI v { fnHash := v.fnHash, root := v.root, canonicalBytes := v.canonicalBytes, readingName := "" } rfl

/--
  **Theorem 2 (Counterexample, supporting issue #182) — Reading Unhashed Metadata Breaks Non-Interference:**
  A native function that inspects `v.readingName` violates `NonInterfering` and produces two
  distinct outputs for two `HostView`s with identical `(fnHash, root, canonicalBytes)`.
-/
theorem reading_name_breaks_noninterference :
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
  provisional, and independently checks `g` against `guard preAdmitted g` (so if `g` fails
  its guard, `g` is rejected while `d` has already passed provisionally).
-/
def provisionalBatchAdmit (guard : DSet → Delta → Prop) (preAdmitted : DSet)
    (g d : Delta) : DSet :=
  let provisional : DSet := fun x => preAdmitted x ∨ x = g
  fun x => preAdmitted x ∨ (x = g ∧ guard preAdmitted g) ∨ (x = d ∧ guard provisional d)

/--
  **Theorem 4 (Counterexample) — Provisional Batch Evaluation Is Unsound:**
  Over admissible deltas `g`, `d` (both carrying non-empty pointers per SPEC-1 §2.1):
  - neither `g` nor `d` is in `preAdmitted`,
  - `d` requires `g` (`∀ S, guard S d → S g`),
  - `g` genuinely fails `guard preAdmitted g` and is rejected (`¬ post g`),
  - yet `d` is newly admitted (`post d`) by evaluating against provisional `preAdmitted ∪ {g}`.
-/
theorem provisional_admission_unsound :
    ∃ (guard : DSet → Delta → Prop) (preAdmitted : DSet) (g d : Delta),
      ¬ g.pointers.isEmpty ∧ ¬ d.pointers.isEmpty ∧
      ¬ preAdmitted g ∧ ¬ preAdmitted d ∧
      (∀ S, guard S d → S g) ∧
      ¬ guard preAdmitted g ∧
      let post := provisionalBatchAdmit guard preAdmitted g d
      post d ∧ ¬ post g := by
  let g : Delta := {
    id := 1, author := "rogue", timestamp := 10
    pointers := [⟨"role.grant", Target.entity "org:1" (some "grants")⟩]
  }
  let d : Delta := {
    id := 2, author := "bob", timestamp := 20
    pointers := [⟨"subject", Target.entity "org:1" (some "note")⟩]
  }
  -- Guard: grants must be authored by "admin" (so rogue `g` fails); `d` requires `g` in state `S`.
  let guard : DSet → Delta → Prop := fun S x =>
    if x = g then x.author = "admin"
    else if x = d then S g
    else False
  let preAdmitted : DSet := emptySet
  have hNe : g ≠ d := by
    intro hEq
    have := congrArg Delta.id hEq
    simp [g, d] at this
  have hGuardFailG : ¬ guard preAdmitted g := by
    simp [guard, g]
  refine ⟨guard, preAdmitted, g, d, by simp [g], by simp [d],
    fun h => h, fun h => h, ?_, hGuardFailG, ?_, ?_⟩
  · intro S hGuardD
    have hNeDG : d ≠ g := Ne.symm hNe
    simp [guard, hNeDG] at hGuardD
    exact hGuardD
  · right; right
    refine ⟨rfl, ?_⟩
    have hNeDG : d ≠ g := Ne.symm hNe
    simp [guard, hNeDG]
  · rintro (hEmpty | ⟨_, hG⟩ | ⟨hEq, _⟩)
    · exact hEmpty
    · exact hGuardFailG hG
    · exact hNe hEq

end Rhizomatic.Admission
