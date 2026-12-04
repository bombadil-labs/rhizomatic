/-
  Rhizomatic Formal Kernel — L2 Operator Algebra, Optimizer Rewrites,
  Stratified `inView` Reflection & Full-Grammar SPEC-17 Anchored Soundness
  (SPEC-2 `spec/02-operators.md:40-285`, SPEC-17 `spec/17-anchored-reads.PROPOSAL.md:60-111`)

  Theorems about a simplified model of the L2 DSet-sort algebra.
  Not modelled here: `mask(annotate)`, `match`/`ValMatch`, and the `role(r)` extract
  (`spec/02-operators.md:104-107,178`). `difference` was removed from SPEC-2 in E24 (PR #203).

  Machine-checked theorems (zero `sorry`, zero custom axioms):
  1. `subsumes_refl`, `subsumes_sound` — reflexive, sound syntactic predicate implication check
     (`Pred₁ ⊑ Pred₂`, `spec/02-operators.md:40`; sound for dispatch optimization, not a complete
     decision procedure).
  2. `select_inter`, `select_strat_comp` — safe algebraic pushdown rewrites (`spec/02-operators.md:164,260`),
     including `select` composition under ambient `inView` (`InViewRootTerm` + independent
     `(candField, ex)` facets, `spec/02-operators.md:95-108`).
  3. `local_inView_breaks_select_comp` — counterexample evaluating an actual `StratPred.spInView`
     under operand-local semantics, showing why `inView` reads the ambient input `I` rather than
     the enclosing operator's operand (`spec/02-operators.md:99-101`).
  4. `maskDrop_union_not_distributive` — counterexample showing pushing `mask(drop)` inside
     `union` is unsound (`spec/02-operators.md:178`).
  5. `unstratified_inView_no_fixpoint` — liar-paradox proof forbidding self-referential negative
     reflection (`S d ↔ D d ∧ ¬ S d`). Note: nested stratified `inView` has no liar paradox;
     SPEC-2 §3.1 (`spec/02-operators.md:110-117`) imposes depth 1 for separate architectural reasons.
  6. `evalPureTerm_negation_closed_agree` & `anchored_pure_term_sound` — DSet-Fragment SPEC-17
     Anchored Soundness (`spec/17-anchored-reads.PROPOSAL.md:73,104`) by structural induction over
     the 6 modelled DSet operators of `PureTerm` (`input`, `select`, `union`, `intersect`,
     `mask(drop)`, `mask(trust)`; `mask(annotate)`, `group`, and `expand` are outside this model).
-/

import Rhizomatic.Core
import Rhizomatic.GovernedNegation

namespace Rhizomatic.AlgebraL2

open Rhizomatic.Core
open Rhizomatic.GovernedNegation

/-! ### 1. Reflection-Free L2 Predicate & Term AST (SPEC-2 §3–§4) -/

/-- Reflection-free L2 predicate grammar (SPEC-2 §3). -/
inductive PurePred where
  | pTrue
  | pFalse
  | pAuthorEq (a : AuthorId)
  | pTargetsEntity (e : EntityId)
  | pHasRole (r : Role)
  | pAnd (p q : PurePred)
  | pOr (p q : PurePred)
  | pNot (p : PurePred)
  deriving DecidableEq, Repr

def evalPurePred : PurePred → Delta → Prop
  | .pTrue, _ => True
  | .pFalse, _ => False
  | .pAuthorEq a, d => d.author = a
  | .pTargetsEntity e, d => ∃ p ∈ d.pointers, ∃ ctx, p.target = Target.entity e ctx
  | .pHasRole r, d => ∃ p ∈ d.pointers, p.role = r
  | .pAnd p q, d => evalPurePred p d ∧ evalPurePred q d
  | .pOr p q, d => evalPurePred p d ∨ evalPurePred q d
  | .pNot p, d => ¬ evalPurePred p d

/-- Structural size of a `PurePred` (termination measure for `subsumes`). -/
def PurePred.size : PurePred → Nat
  | .pTrue | .pFalse | .pAuthorEq _ | .pTargetsEntity _ | .pHasRole _ => 1
  | .pNot p => 1 + p.size
  | .pAnd p q | .pOr p q => 1 + p.size + q.size

/--
  Sound, reflexive syntactic predicate implication check (`Pred₁ ⊑ Pred₂`, `spec/02-operators.md:78`).
  Used conservatively by Reactor dispatch: `true` guarantees semantic implication (`subsumes_sound`),
  and `subsumes p p = true` (`subsumes_refl`). This is NOT a complete decision procedure for
  semantic implication (e.g., `subsumes (pNot (pNot p)) p = false`); `false` is conservative.
-/
def subsumes (p q : PurePred) : Bool :=
  if p == q then true
  else match p, q with
    | .pFalse, _ => true
    | _, .pTrue => true
    | p, .pAnd q₁ q₂ => subsumes p q₁ && subsumes p q₂
    | .pOr p₁ p₂, q => subsumes p₁ q && subsumes p₂ q
    | .pAnd p₁ p₂, .pOr q₁ q₂ =>
      subsumes p₁ (.pOr q₁ q₂) || subsumes p₂ (.pOr q₁ q₂) ||
      subsumes (.pAnd p₁ p₂) q₁ || subsumes (.pAnd p₁ p₂) q₂
    | .pAnd p₁ p₂, q => subsumes p₁ q || subsumes p₂ q
    | p, .pOr q₁ q₂ => subsumes p q₁ || subsumes p q₂
    | _, _ => false
termination_by p.size + q.size
decreasing_by all_goals (simp [PurePred.size]; omega)

/-- **Theorem 1a — Reflexivity of Syntactic Predicate Subsumption:** `subsumes p p = true` for all `p`. -/
theorem subsumes_refl (p : PurePred) : subsumes p p = true := by
  unfold subsumes
  simp

/--
  **Theorem 1b — Soundness of Syntactic Predicate Subsumption (`spec/02-operators.md:78`):**
  Whenever `subsumes p q = true`, every delta matching `p` also matches `q` (never under-matches).
-/
theorem subsumes_sound (p q : PurePred) (hSub : subsumes p q = true)
    (d : Delta) (hd : evalPurePred p d) : evalPurePred q d := by
  suffices h : ∀ n p q, p.size + q.size = n → subsumes p q = true →
      evalPurePred p d → evalPurePred q d from h (p.size + q.size) p q rfl hSub hd
  intro n
  induction n using Nat.strongRecOn with
  | ind n ih =>
    intro p q hSize hSub hd
    by_cases hEq : p = q
    · subst hEq; exact hd
    · unfold subsumes at hSub
      have hBeq : (p == q) = false := beq_false_of_ne hEq
      simp only [hBeq, Bool.false_eq_true, ↓reduceIte] at hSub
      cases p with
      | pFalse => exact False.elim hd
      | pAnd p₁ p₂ =>
        cases q with
        | pTrue => exact trivial
        | pAnd q₁ q₂ =>
          simp only [Bool.and_eq_true] at hSub
          exact ⟨ih _ (by simp [PurePred.size] at hSize ⊢; omega) (.pAnd p₁ p₂) q₁ rfl hSub.1 hd,
                 ih _ (by simp [PurePred.size] at hSize ⊢; omega) (.pAnd p₁ p₂) q₂ rfl hSub.2 hd⟩
        | pOr q₁ q₂ =>
          simp only [Bool.or_eq_true] at hSub
          rcases hSub with ((h1 | h2) | h3) | h4
          · exact ih _ (by simp [PurePred.size] at hSize ⊢; omega) p₁ (.pOr q₁ q₂) rfl h1 hd.1
          · exact ih _ (by simp [PurePred.size] at hSize ⊢; omega) p₂ (.pOr q₁ q₂) rfl h2 hd.2
          · exact Or.inl (ih _ (by simp [PurePred.size] at hSize ⊢; omega) (.pAnd p₁ p₂) q₁ rfl h3 hd)
          · exact Or.inr (ih _ (by simp [PurePred.size] at hSize ⊢; omega) (.pAnd p₁ p₂) q₂ rfl h4 hd)
        | _ =>
          simp only [Bool.or_eq_true] at hSub
          rcases hSub with h1 | h2
          · exact ih _ (by simp [PurePred.size] at hSize ⊢; omega) p₁ _ rfl h1 hd.1
          · exact ih _ (by simp [PurePred.size] at hSize ⊢; omega) p₂ _ rfl h2 hd.2
      | pOr p₁ p₂ =>
        cases q with
        | pTrue => exact trivial
        | pAnd q₁ q₂ =>
          simp only [Bool.and_eq_true] at hSub
          exact ⟨ih _ (by simp [PurePred.size] at hSize ⊢; omega) (.pOr p₁ p₂) q₁ rfl hSub.1 hd,
                 ih _ (by simp [PurePred.size] at hSize ⊢; omega) (.pOr p₁ p₂) q₂ rfl hSub.2 hd⟩
        | _ =>
          simp only [Bool.and_eq_true] at hSub
          rcases hd with h1 | h2
          · exact ih _ (by simp [PurePred.size] at hSize ⊢; omega) p₁ _ rfl hSub.1 h1
          · exact ih _ (by simp [PurePred.size] at hSize ⊢; omega) p₂ _ rfl hSub.2 h2
      | _ =>
        cases q with
        | pTrue => exact trivial
        | pAnd q₁ q₂ =>
          simp only [Bool.and_eq_true] at hSub
          exact ⟨ih _ (by simp [PurePred.size] at hSize ⊢; omega) _ q₁ rfl hSub.1 hd,
                 ih _ (by simp [PurePred.size] at hSize ⊢; omega) _ q₂ rfl hSub.2 hd⟩
        | pOr q₁ q₂ =>
          simp only [Bool.or_eq_true] at hSub
          rcases hSub with h1 | h2
          · exact Or.inl (ih _ (by simp [PurePred.size] at hSize ⊢; omega) _ q₁ rfl h1 hd)
          · exact Or.inr (ih _ (by simp [PurePred.size] at hSize ⊢; omega) _ q₂ rfl h2 hd)
        | _ => cases hSub

/-- Reflection-free L2 DSet-sort operator model (the 6 modelled DSet operators of SPEC-2 §4 on main; `mask(annotate)` is not modelled and `difference` was removed in E24 / PR #203). -/
inductive PureTerm where
  | tInput
  | tSelect (p : PurePred) (t : PureTerm)
  | tUnion (t₁ t₂ : PureTerm)
  | tInter (t₁ t₂ : PureTerm)
  | tMaskDrop (t : PureTerm)
  | tMaskTrust (p : PurePred) (t : PureTerm)
  deriving DecidableEq, Repr

/-- Trivial always-valid window used to reuse `GovernedNegation.govNegated` for `mask(trust(p))`. -/
def alwaysValidWin : Delta → ValidityWindow :=
  fun _ => { validFrom := 0, validUntil := none }

/-- `mask(trust(p), A)` per SPEC-2 §4.3 (`spec/02-operators.md:178`): negation chains walked strictly within `{n ∈ A : p(n)}`. -/
def maskTrust (A : DSet) (bcA : BoundedCausal A) (p : PurePred) : DSet :=
  fun d => A d ∧ ¬ govNegated A bcA 0 alwaysValidWin (fun n _ => evalPurePred p n) d

/-- Every `PureTerm` evaluates to a subset of its ambient input `D`, bundled with its subset proof. -/
def evalPureTermSub (D : DSet) (bc : BoundedCausal D) : PureTerm → Subtype (fun A : DSet => A ⊆ᵣ D)
  | .tInput => ⟨D, fun _ h => h⟩
  | .tSelect p t =>
    let ⟨A, hA⟩ := evalPureTermSub D bc t
    ⟨select (evalPurePred p) A, fun d h => hA d h.1⟩
  | .tUnion t₁ t₂ =>
    let ⟨A₁, h₁⟩ := evalPureTermSub D bc t₁
    let ⟨A₂, h₂⟩ := evalPureTermSub D bc t₂
    ⟨A₁ ∪ᵣ A₂, fun d h => h.elim (h₁ d) (h₂ d)⟩
  | .tInter t₁ t₂ =>
    let ⟨A₁, h₁⟩ := evalPureTermSub D bc t₁
    let ⟨A₂, _⟩ := evalPureTermSub D bc t₂
    ⟨A₁ ∩ᵣ A₂, fun d h => h₁ d h.1⟩
  | .tMaskDrop t =>
    let ⟨A, hA⟩ := evalPureTermSub D bc t
    ⟨maskDrop A (boundedCausalOfSubset bc hA), fun d h => hA d h.1⟩
  | .tMaskTrust p t =>
    let ⟨A, hA⟩ := evalPureTermSub D bc t
    ⟨maskTrust A (boundedCausalOfSubset bc hA) p, fun d h => hA d h.1⟩

def evalPureTerm (D : DSet) (bc : BoundedCausal D) (t : PureTerm) : DSet :=
  (evalPureTermSub D bc t).val

theorem evalPureTerm_subset (D : DSet) (bc : BoundedCausal D) (t : PureTerm) :
    evalPureTerm D bc t ⊆ᵣ D :=
  (evalPureTermSub D bc t).property

/-! ### 2. Safe vs. Unsafe Query Optimizer Rewrites (SPEC-2 §1, §4) -/

/-- **Theorem 2 — Safe Pushdown Over `intersect` (`spec/02-operators.md:164,260`):** -/
theorem select_inter (p : Pred) (A B : DSet) :
    select p (A ∩ᵣ B) = (select p A ∩ᵣ select p B) := by
  funext d; apply propext
  constructor
  · rintro ⟨⟨hA, hB⟩, hp⟩; exact ⟨⟨hA, hp⟩, ⟨hB, hp⟩⟩
  · rintro ⟨⟨hA, hp⟩, ⟨hB, _⟩⟩; exact ⟨⟨hA, hB⟩, hp⟩

/--
  **Theorem 3 (Counterexample) — Pushing `mask(drop)` Into `union` Is Unsound (`spec/02-operators.md:178`):**
  A negation in `B` suppresses a claim in `A` (all witness deltas carry non-empty pointers per
  SPEC-1 §2.1, `spec/01-delta.md:63`), so `maskDrop (A ∪ᵣ B) ≠ maskDrop A ∪ᵣ maskDrop B`.
-/
theorem maskDrop_union_not_distributive :
    ∃ (A B : DSet) (bcA : BoundedCausal A) (bcB : BoundedCausal B)
      (bcAB : BoundedCausal (A ∪ᵣ B)),
      (∀ d, (A ∪ᵣ B) d → ¬ d.pointers.isEmpty) ∧
      maskDrop (A ∪ᵣ B) bcAB ≠ (maskDrop A bcA ∪ᵣ maskDrop B bcB) := by
  let claim : Delta := {
    id := 1, author := "alice", timestamp := 10
    pointers := [⟨"subject", Target.entity "item:1" (some "note")⟩]
  }
  let retract : Delta := {
    id := 2, author := "alice", timestamp := 20
    pointers := [⟨"negates", Target.delta 1⟩]
  }
  let A : DSet := fun d => d = claim
  let B : DSet := fun d => d = retract
  have bcA : BoundedCausal A := {
    bound := 1
    id_le_bound := by intro d h; subst h; simp [claim]
    causal_acyclic := by intro n _ hn hNeg; subst hn; simp [directNegates, claim] at hNeg
  }
  have bcB : BoundedCausal B := {
    bound := 2
    id_le_bound := by intro d h; subst h; simp [retract]
    causal_acyclic := by
      intro n d hn hNeg; subst hn; simp [directNegates, retract] at hNeg; rw [hNeg]; simp [retract]
  }
  have bcAB : BoundedCausal (A ∪ᵣ B) := {
    bound := 2
    id_le_bound := by intro d h; rcases h with rfl | rfl <;> simp [claim, retract]
    causal_acyclic := by
      intro n d hn hNeg
      rcases hn with rfl | rfl
      · simp [directNegates, claim] at hNeg
      · simp [directNegates, retract] at hNeg; rw [hNeg]; simp [retract]
  }
  refine ⟨A, B, bcA, bcB, bcAB, ?_, ?_⟩
  · intro d h; rcases h with rfl | rfl <;> simp [claim, retract]
  · intro hEq
    have hInRight : (maskDrop A bcA ∪ᵣ maskDrop B bcB) claim := by
      left
      refine ⟨rfl, ?_⟩
      rw [negated_iff bcA claim]
      rintro ⟨n, hn, hDir, _⟩
      subst hn
      simp [directNegates, claim] at hDir
    have hInLeft : maskDrop (A ∪ᵣ B) bcAB claim := hEq.symm ▸ hInRight
    apply hInLeft.2
    rw [negated_iff bcAB claim]
    refine ⟨retract, Or.inr rfl, by simp [directNegates, retract, claim], ?_⟩
    rw [negated_iff bcAB retract]
    rintro ⟨m, hm, hDir, _⟩
    rcases hm with rfl | rfl <;> simp [directNegates, claim, retract] at hDir

/-! ### 3. Stratified Depth-1 `inView` Reflection (SPEC-2 §3.1, `spec/02-operators.md:81-158`) -/

inductive ExtractFacet where
  | exAuthor
  | exId
  deriving DecidableEq, Repr

/-- Extract the reflected string set from a `DSet` (`spec/02-operators.md:104-107`; `role(r)` not modelled). -/
def extractSet (ex : ExtractFacet) (R : DSet) : String → Prop :=
  match ex with
  | .exAuthor => fun s => ∃ d, R d ∧ d.author = s
  | .exId => fun s => ∃ d, R d ∧ toString d.id = s

/--
  SPEC-2 §3.1 (`spec/02-operators.md:95-98`) reflective sub-term root allowlist:
  the **root** operator MUST be one of `input | select | union | mask(drop) | mask(trust)`
  (a top-level `intersect` is excluded), while child operands may be any reflection-free `PureTerm`
  (including `intersect`, e.g. `select(true, intersect(input, input))`).
-/
inductive InViewRootTerm where
  | ivInput
  | ivSelect (p : PurePred) (t : PureTerm)
  | ivUnion (t₁ t₂ : PureTerm)
  | ivMaskDrop (t : PureTerm)
  | ivMaskTrust (p : PurePred) (t : PureTerm)
  deriving DecidableEq, Repr

def InViewRootTerm.toPureTerm : InViewRootTerm → PureTerm
  | .ivInput => .tInput
  | .ivSelect p t => .tSelect p t
  | .ivUnion t₁ t₂ => .tUnion t₁ t₂
  | .ivMaskDrop t => .tMaskDrop t
  | .ivMaskTrust p t => .tMaskTrust p t

/--
  Depth-1 stratified predicate grammar (`spec/02-operators.md:95-117`):
  `spInView` takes an `InViewRootTerm` (reflection-free root in `input | select | union | mask`),
  an independent candidate field `candField`, and an extracted facet `ex` (`spec/02-operators.md:108`).
-/
inductive StratPred where
  | spPure (p : PurePred)
  | spInView (sub : InViewRootTerm) (candField : ExtractFacet) (ex : ExtractFacet)
  | spAnd (p q : StratPred)
  | spOr (p q : StratPred)
  | spNot (p : StratPred)
  deriving DecidableEq, Repr

/-- Evaluate a `StratPred` against candidate `d` using the ambient input `(I, bcI)`. -/
def evalStratPred (I : DSet) (bcI : BoundedCausal I) : StratPred → Delta → Prop
  | .spPure p, d => evalPurePred p d
  | .spInView sub candField ex, d =>
    let reflected := extractSet ex (evalPureTerm I bcI sub.toPureTerm)
    match candField with
    | .exAuthor => reflected d.author
    | .exId => reflected (toString d.id)
  | .spAnd p q, d => evalStratPred I bcI p d ∧ evalStratPred I bcI q d
  | .spOr p q, d => evalStratPred I bcI p d ∨ evalStratPred I bcI q d
  | .spNot p, d => ¬ evalStratPred I bcI p d

/--
  **Theorem 4 — `select` Composition Preserved Under Ambient `inView` (`spec/02-operators.md:99-101`):**
  Because `evalStratPred` evaluates `inView` sub-terms against the ambient input `I` (never
  the local operand), `select(p, select(q, X)) = select(and(q, p), X)` holds identically.
-/
theorem select_strat_comp (I : DSet) (bcI : BoundedCausal I)
    (p q : StratPred) (X : DSet) :
    select (evalStratPred I bcI p) (select (evalStratPred I bcI q) X) =
      select (evalStratPred I bcI (.spAnd q p)) X := by
  funext d; apply propext
  constructor
  · rintro ⟨⟨hX, hq⟩, hp⟩; exact ⟨hX, hq, hp⟩
  · rintro ⟨hX, hq, hp⟩; exact ⟨⟨hX, hq⟩, hp⟩

/--
  **Theorem 5 (Counterexample) — Evaluating `inView` Against Local Operand Breaks Composition (`spec/02-operators.md:90,99-101`):**
  Uses a concrete SPEC-2 §3.1 `inView(select(hasRole "role.grant", input), author, author)` over
  admissible deltas (all with non-empty pointers): if the outer `select` evaluated `inView`
  against its local operand `select (hasRole "role.note") D` instead of ambient `D`, the inner
  `select` drops the grant delta and causes `select` composition to fail.
-/
theorem local_inView_breaks_select_comp :
    ∃ (D : DSet) (bcD : BoundedCausal D) (p : PurePred) (sub : InViewRootTerm)
      (candField ex : ExtractFacet),
      (∀ d, D d → ¬ d.pointers.isEmpty) ∧
      let bcLocal := boundedCausalOfSubset bcD (fun _ h => h.1)
      let inViewPred := StratPred.spInView sub candField ex
      select (evalStratPred (select (evalPurePred p) D) bcLocal inViewPred)
        (select (evalPurePred p) D) ≠
      select (evalStratPred D bcD (.spAnd (.spPure p) inViewPred)) D := by
  let grant : Delta := {
    id := 1, author := "bob", timestamp := 10
    pointers := [⟨"role.grant", Target.entity "org:1" (some "grants")⟩]
  }
  let claim : Delta := {
    id := 2, author := "bob", timestamp := 20
    pointers := [⟨"role.note", Target.entity "item:1" (some "notes")⟩]
  }
  let D : DSet := fun d => d = grant ∨ d = claim
  have bcD : BoundedCausal D := {
    bound := 2
    id_le_bound := by intro d h; rcases h with rfl | rfl <;> simp [grant, claim]
    causal_acyclic := by
      intro n _ hn hNeg; rcases hn with rfl | rfl <;> simp [directNegates, grant, claim] at hNeg
  }
  let p : PurePred := .pHasRole "role.note"
  let sub : InViewRootTerm := .ivSelect (.pHasRole "role.grant") .tInput
  refine ⟨D, bcD, p, sub, .exAuthor, .exAuthor, ?_, ?_⟩
  · intro d h; rcases h with rfl | rfl <;> simp [grant, claim]
  · intro bcLocal inViewPred hEq
    have hRight : select (evalStratPred D bcD (.spAnd (.spPure p) inViewPred)) D claim := by
      refine ⟨Or.inr rfl, ?_, ?_⟩
      · exact ⟨⟨"role.note", Target.entity "item:1" (some "notes")⟩, by simp [claim], rfl⟩
      · refine ⟨grant, ?_, rfl⟩
        exact ⟨Or.inl rfl, ⟨"role.grant", Target.entity "org:1" (some "grants")⟩, by simp [grant], rfl⟩
    have hLeft : select (evalStratPred (select (evalPurePred p) D) bcLocal inViewPred)
        (select (evalPurePred p) D) claim := hEq.symm ▸ hRight
    rcases hLeft.2 with ⟨g, ⟨⟨hDg, hNote⟩, hGrant⟩, _⟩
    rcases hDg with rfl | rfl
    · rcases hNote with ⟨ptr, hPtr, hRole⟩
      simp [grant] at hPtr
      rw [hPtr] at hRole
      simp at hRole
    · rcases hGrant with ⟨ptr, hPtr, hRole⟩
      simp [claim] at hPtr
      rw [hPtr] at hRole
      simp at hRole

/--
  **Theorem 6 — Liar Paradox / No-Fixpoint Proof for Self-Referential Negative Reflection:**
  Self-referential negative reflection (`d ∈ S ↔ D d ∧ ¬ S d`) has no solution on any
  non-empty delta set `D`. This rules out unstratified self-reference; note that acyclic
  multi-level stratification has no liar paradox, and SPEC-2 §3.1 (`spec/02-operators.md:110-117`)
  fixes depth 1 for separate architectural reasons (data-dependent nesting depth).
-/
theorem unstratified_inView_no_fixpoint {D : DSet} (hNonEmpty : ∃ d, D d) :
    ¬ ∃ S : DSet, ∀ d, S d ↔ (D d ∧ ¬ S d) := by
  rintro ⟨S, hFix⟩
  rcases hNonEmpty with ⟨d, hDd⟩
  have h := hFix d
  by_cases hS : S d
  · exact (h.mp hS).2 hS
  · exact hS (h.mpr ⟨hDd, hS⟩)

-- Sanity check (definitional): `spInView` lowers directly to membership in `extractSet`.
example (I : DSet) (bcI : BoundedCausal I) (sub : InViewRootTerm)
    (candField ex : ExtractFacet) (X : DSet) :
    let reflected := extractSet ex (evalPureTerm I bcI sub.toPureTerm)
    select (evalStratPred I bcI (.spInView sub candField ex)) X =
      select (fun d => match candField with | .exAuthor => reflected d.author | .exId => reflected (toString d.id)) X :=
  rfl

/-! ### 4. DSet-Fragment SPEC-17 Anchored Read Soundness Over the 6 Modelled `PureTerm` Operators -/

/--
  **Theorem 7 — DSet-Fragment Closure Lemma (`evalPureTerm_negation_closed_agree`, `spec/17-anchored-reads.PROPOSAL.md:73`):**
  For any negation-closed subset `S ⊆ D` (`NegationClosed S D`), any `PureTerm` `t` built
  from the 6 modelled DSet operators (`input`, `select`, `union`, `intersect`, `mask(drop)`,
  `mask(trust)`), and every `x ∈ S`:
  `evalPureTerm S bcS t x ↔ evalPureTerm D bcD t x`.
-/
theorem evalPureTerm_negation_closed_agree {S D : DSet} (bcD : BoundedCausal D)
    (hClosed : NegationClosed S D) :
    ∀ (t : PureTerm) (x : Delta), S x →
      (evalPureTerm S (boundedCausalOfSubset bcD hClosed.1) t x ↔ evalPureTerm D bcD t x)
  | .tInput, x, hSx => by
    simp only [evalPureTerm, evalPureTermSub]
    exact ⟨fun _ => hClosed.1 x hSx, fun _ => hSx⟩
  | .tSelect p t, x, hSx => by
    have ih := evalPureTerm_negation_closed_agree bcD hClosed t x hSx
    simp only [evalPureTerm, evalPureTermSub, select] at ih ⊢
    exact ⟨fun ⟨h1, hp⟩ => ⟨ih.mp h1, hp⟩, fun ⟨h1, hp⟩ => ⟨ih.mpr h1, hp⟩⟩
  | .tUnion t₁ t₂, x, hSx => by
    have ih1 := evalPureTerm_negation_closed_agree bcD hClosed t₁ x hSx
    have ih2 := evalPureTerm_negation_closed_agree bcD hClosed t₂ x hSx
    simp only [evalPureTerm, evalPureTermSub, union] at ih1 ih2 ⊢
    exact ⟨fun h => h.elim (Or.inl ∘ ih1.mp) (Or.inr ∘ ih2.mp),
           fun h => h.elim (Or.inl ∘ ih1.mpr) (Or.inr ∘ ih2.mpr)⟩
  | .tInter t₁ t₂, x, hSx => by
    have ih1 := evalPureTerm_negation_closed_agree bcD hClosed t₁ x hSx
    have ih2 := evalPureTerm_negation_closed_agree bcD hClosed t₂ x hSx
    simp only [evalPureTerm, evalPureTermSub, inter] at ih1 ih2 ⊢
    exact ⟨fun ⟨h1, h2⟩ => ⟨ih1.mp h1, ih2.mp h2⟩, fun ⟨h1, h2⟩ => ⟨ih1.mpr h1, ih2.mpr h2⟩⟩
  | .tMaskDrop t, x, hSx => by
    let bcS := boundedCausalOfSubset bcD hClosed.1
    let AS := evalPureTerm S bcS t
    let AD := evalPureTerm D bcD t
    have hASsubS : AS ⊆ᵣ S := evalPureTerm_subset S bcS t
    have hADsubD : AD ⊆ᵣ D := evalPureTerm_subset D bcD t
    have hClosedA : NegationClosed AS AD := by
      constructor
      · intro y hASy
        have hSy : S y := hASsubS y hASy
        exact (evalPureTerm_negation_closed_agree bcD hClosed t y hSy).mp hASy
      · intro y n hASy hADn hNeg
        have hSy : S y := hASsubS y hASy
        have hDn : D n := hADsubD n hADn
        have hSn : S n := hClosed.2 y n hSy hDn hNeg
        exact (evalPureTerm_negation_closed_agree bcD hClosed t n hSn).mpr hADn
    have ihx := evalPureTerm_negation_closed_agree bcD hClosed t x hSx
    simp only [evalPureTerm, evalPureTermSub, maskDrop]
    constructor
    · rintro ⟨hASx, hNotNegS⟩
      refine ⟨ihx.mp hASx, ?_⟩
      intro hNegD
      exact hNotNegS ((closure_lemma (boundedCausalOfSubset bcD hADsubD) hClosedA hASx).mpr hNegD)
    · rintro ⟨hADx, hNotNegD⟩
      have hASx : AS x := ihx.mpr hADx
      refine ⟨hASx, ?_⟩
      intro hNegS
      exact hNotNegD ((closure_lemma (boundedCausalOfSubset bcD hADsubD) hClosedA hASx).mp hNegS)
  | .tMaskTrust p t, x, hSx => by
    let bcS := boundedCausalOfSubset bcD hClosed.1
    let AS := evalPureTerm S bcS t
    let AD := evalPureTerm D bcD t
    have hASsubS : AS ⊆ᵣ S := evalPureTerm_subset S bcS t
    have hADsubD : AD ⊆ᵣ D := evalPureTerm_subset D bcD t
    have hClosedA : NegationClosed AS AD := by
      constructor
      · intro y hASy
        have hSy : S y := hASsubS y hASy
        exact (evalPureTerm_negation_closed_agree bcD hClosed t y hSy).mp hASy
      · intro y n hASy hADn hNeg
        have hSy : S y := hASsubS y hASy
        have hDn : D n := hADsubD n hADn
        have hSn : S n := hClosed.2 y n hSy hDn hNeg
        exact (evalPureTerm_negation_closed_agree bcD hClosed t n hSn).mpr hADn
    have ihx := evalPureTerm_negation_closed_agree bcD hClosed t x hSx
    simp only [evalPureTerm, evalPureTermSub, maskTrust]
    constructor
    · rintro ⟨hASx, hNotNegS⟩
      refine ⟨ihx.mp hASx, ?_⟩
      intro hNegD
      exact hNotNegS ((governed_closure_lemma (boundedCausalOfSubset bcD hADsubD) hClosedA
        0 alwaysValidWin (fun n _ => evalPurePred p n) hASx).mpr hNegD)
    · rintro ⟨hADx, hNotNegD⟩
      have hASx : AS x := ihx.mpr hADx
      refine ⟨hASx, ?_⟩
      intro hNegS
      exact hNotNegD ((governed_closure_lemma (boundedCausalOfSubset bcD hADsubD) hClosedA
        0 alwaysValidWin (fun n _ => evalPurePred p n) hASx).mp hNegS)

/--
  **Theorem 8 — DSet-Fragment SPEC-17 Anchored Soundness (`anchored_pure_term_sound`, `spec/17-anchored-reads.PROPOSAL.md:104`):**
  For any `PureTerm` `t` (arbitrarily nested `select`, `union`, `intersect`, `mask(drop)`,
  `mask(trust)`), evaluating `select (targetsAny E) (evalPureTerm (Scope D E) t)` produces the
  exact same `DSet` as evaluating over the entire store `D`.
  (`HView` `group` and `expand` are outside this fragment; see `LocalAlgebra.lean` for `group`
  closure over general `about` scopes.)
-/
theorem anchored_pure_term_sound (D : DSet) (bcD : BoundedCausal D)
    (E : EntityId → Prop) (t : PureTerm) :
    let hClosed := scope_negation_closed D E
    let bcS := boundedCausalOfSubset bcD hClosed.1
    select (targetsAny E) (evalPureTerm (Scope D E) bcS t) =
      select (targetsAny E) (evalPureTerm D bcD t) := by
  intro hClosed bcS
  funext d
  apply propext
  constructor
  · rintro ⟨hEvalS, hTgt⟩
    have hSd : Scope D E d := evalPureTerm_subset (Scope D E) bcS t d hEvalS
    exact ⟨(evalPureTerm_negation_closed_agree bcD hClosed t d hSd).mp hEvalS, hTgt⟩
  · rintro ⟨hEvalD, hTgt⟩
    have hDd : D d := evalPureTerm_subset D bcD t d hEvalD
    have hSd : Scope D E d := Scope.base hDd hTgt
    exact ⟨(evalPureTerm_negation_closed_agree bcD hClosed t d hSd).mpr hEvalD, hTgt⟩

end Rhizomatic.AlgebraL2
