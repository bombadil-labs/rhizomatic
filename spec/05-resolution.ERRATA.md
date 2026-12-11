# ERRATA & Decisions — SPEC-5 (Resolution, Views & the ABI)

v0 decisions filling gaps SPEC-5 leaves open, pinned by `vectors/l1-eval/eval-resolve.json`.

## R1 — Candidate value extraction

Folded into SPEC-5 §2.1 (2026-06-11); history in git.

## R2 — MergeFn domains and fold order

Folded into SPEC-5 §3 (2026-06-11); history in git.

## R3 — Schema JSON profile (formerly "Policy")

Folded into SPEC-5 §7 (appendix) (2026-06-11); history in git.

## R4 — View shape and canonical form

Folded into SPEC-5 §5 (2026-06-11); history in git.

## R5 — Annotate-tagged entries are candidates

Folded into SPEC-5 §2.1 + §4 (2026-06-11); history in git.

## R6 — Nested resolution

Folded into SPEC-5 §2.1 (2026-06-11); history in git.

## R7 — `resolve` in the term JSON profile

Folded into SPEC-2 §9 (appendix) (2026-06-11); history in git.

## R8 — Expansions resolve through their own reading (2026-07-18, issue #23)

Folded into SPEC-5 §4 (expanded-targets bullet) and SPEC-2 §4.5/E18. Supersedes the implicit
pre-#23 behavior R6 described, where `renderTarget` recursed with the parent's Schema. Pinned by
`vectors/l1-eval/eval-resolve.json`: `resolve-nested-expansion` (the child's reading observably
wins over the parent's policy) and the `legacy-expand-resolve-rejected` reject (no parent-Schema
fallback).

## R9 — `all(order, distinct: true)`: opt-in value-dedup at the boundary (2026-07-30, issue #33)

Identified during the relational-completeness proof (NOTE-13 §4, E21): `group` + `prune` yields
projection *with lineage*; Codd's set-semantic π needs value-keyed duplicate elimination, whose
boundary-level form was designed there and is now built. Normative text folded into §3/§7;
recorded here for the decisions:

- **Order first, dedup second, keep the first occurrence.** The representative is thereby
  meaningful — under `byAuthorRank` the survivor is the most-trusted author's copy, which is what
  `explain` should trace — and the array order is first-occurrence order, so the same value set
  under `asc` vs `desc` can legitimately list in different orders (pinned by vectors).
- **Equality is the View's canonical CBOR bytes** — the equality `conflicts` already uses. No new
  sameness: numeric spellings collapse, bytes leaves dedup by `(mime, bytes)` jointly, mixed types
  never collide, expansions dedup by their resolved child Views.
- **Literal `true` only.** `distinct: false` rejects rather than meaning "omitted" — one spelling
  per meaning (the `-0.0 → +0.0` / `negated`-flag discipline), so schema canonicalization gains no
  normalization rule and byte-identical schemas stay byte-identical.
- **`all` only; everywhere else the key fails closed** (SPEC-2 §8 closed records) — which is the
  versioning story: additive and parse-visible, no `alg` bump; a predating witness rejects loudly.
- Multiplicity is not destroyed, only unsurfaced: the HyperView keeps every entry; pair with
  `merge(count)` when "how many said so" matters.

Pinned by `vectors/l1-eval/eval-distinct.json` (positive: basic dedup, asc/desc representative
order, numeric collapse, bytes-leaf dedup incl. same-bytes-different-mime staying distinct,
mixed types, absentAs composition, and a no-distinct control proving default-off changes nothing;
rejects: `distinct: false`, non-boolean, `distinct` on `pick`).

## R10 — An overflowing `sum` resolves to absent (2026-12-11, issue #257)

Two finite claims can have a sum that is not finite: `1e308 + 1e308` is `+Infinity`. SPEC-1
§2.1 keeps every number finite, so such a View had no canonical bytes. The TypeScript witness
threw when it encoded the View. The Rust witness panicked in its CBOR writer. Normative text is in
§3; this entry records the decisions.

- **The answer is absent.** §2 says that `resolve` is total: every schema MUST produce a defined
  result for every HView. An evaluation error breaks that rule, so the spec chooses a value.
- **Absent, not a clamped number.** A clamp to the largest finite double gives a number that no
  fold produced. Absent is the answer that a MergeFn already gives when it has nothing to
  report.
- **The test reads the pinned fold.** The fold runs in ascending delta-id order. Once a partial
  sum is infinite, it stays infinite, because a finite claim cannot cancel it. So "the result is
  not finite" equals "a partial sum overflowed". The exact sum can be finite while the fold
  overflows. Then the result is absent.
- **A host whose float addition raises on overflow** (the BEAM) catches the raise and gives
  absent. The answer is the same.
- **No other MergeFn has this fault.** `max`, `min` and `concatSorted` return candidate values.
  `count` is at most the number of entries. `and` and `or` give booleans.
- **Not settled here:** whether `absentAs` fills an absent `sum` over a non-empty property. That
  question is the open split between witnesses that issue #263 tracks. No vector here pins it.

Pinned by `vectors/l1-eval/eval-resolve.json`, `merge-sum-overflow-is-absent`: `total` and `debt`
overflow; `net` overflows in fold order though its exact sum is finite; `swing` holds the same
values in an order that stays finite; `small` is an ordinary sum.

## R11 — A reading order has no alias closure (2026-12-11, issue #258)

Decided by the steward on 2026-12-11. Open to the owner's review.

**The rule.** A reading whose order holds a `byPred` predicate with an `aliased` match anywhere
inside it is refused. The refusal is static: it depends on the reading alone. It never depends on
the entries, their number, a short-circuit or the sort. SPEC-5 §3 states it.

**The contradiction it settles.**

- SPEC-9 §4 makes `aliased` legal in every StrMatch position, so in a `byPred` predicate too.
- SPEC-9 §4.1 computes the closure from the ambient evaluation input. A reading has none:
  `resolve` reads an HView, not a delta set (SPEC-5 §2).
- SPEC-2 §3.1 says that policy predicates "are required to be closed".
- SPEC-17 §5 says "`resolve`, every reading order: no source access".

The settlement: a reading order has no alias closure, and `aliased` there is refused.

**Why static.** The first interim reading refused only when the `byPred` compared two entries.
The review of #271 showed three ways that such a refusal is not deterministic across witnesses:

- One entry, or a decisive order before the `byPred`, gave a value, and two entries a refusal.
- A short-circuit hid the alias in one witness. The other witness failed first on an unbound hole
  (issue #259).
- With an alias named after each entry, the first fault named a different alias in each witness,
  because their sorts compare different pairs.

**Where each witness checks.** The grammar still parses the form (SPEC-9 §4 is unchanged), so
the check is at the first use:

- Evaluation of `resolve`: before anything is evaluated, the reading of the `resolve` and the
  reading of each `expand` that the term reaches, through the registry.
- `resolveView`, `applyPolicy` and `firstByOrder` (TS and Rust): before any entry is compared.
- A SPEC-15 command program: the closure validator refuses `invalid-program`, in every profile.
- The anchor analysis (SPEC-17 §5): such a read is unanchored, reason `aliased`. It reads the
  reading of a `resolve` and of each `expand`.

The text is `aliased is not allowed in a reading order (ERRATA-5 R11)`. The vectors pin the
refusal, the `invalid-program` kind of the command case and the `aliased` analysis reason. They
do not pin the text.

**What changed in each witness.**

- TypeScript: a one-entry property, or a decisive earlier order, gave a value. It is refused now.
  A command evaluate was refused `invalid-program` at evaluation; the validator refuses it now.
- Rust: the evaluator panicked (`unreachable!`). It is refused now, as in TypeScript.
- Python, Go, Haskell and Elixir each had their own answer at evaluation. Haskell expanded the
  alias against the input of the read (its GUESSES G37). All four refuse statically now.

**Vectors.** `vectors/l1-eval/eval-resolve.json`: the rejects `aliased-reading-order-one-entry`
and `aliased-reading-order-of-an-expand-that-expands-nothing`. `vectors/l1-eval/eval-anchored.json`:
analysis cases for a `resolve` reading, an `expand` reading, an `expand` reading inside a registered
gather, and for terms with two faults (SPEC-17 §5 gives the order). `vectors/command/execution.json`:
`reading_order_aliased`, `reading_order_aliased_one_entry` and `reading_order_aliased_child_reading`.

**Not decided here.** Whether the parser should refuse the form, as it refuses `inView` in a
policy predicate (SPEC-2 §3.1). That change would make the analysis cases above unparseable. It is
for the owner.
