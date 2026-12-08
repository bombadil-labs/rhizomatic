# ERRATA & Decisions — SPEC-2 (Operator Algebra)

v0 decisions filling gaps SPEC-2 leaves open, pinned by `vectors/l1-eval/`. Same rules as the
SPEC-1 ERRATA: explicit, revisitable, never silently encoded in one implementation.

## E1 — JSON term profile

Folded into SPEC-2 §9 (appendix) (2026-06-11); history in git.


## E2 — Canonical result encoding for DSet-sort evaluations

Folded into SPEC-2 §5 (2026-06-11); history in git.


## E3 — Canonical total order over primitives

Folded into SPEC-2 §3 (2026-06-11); history in git.


## E4 — `trust(Pred)` semantics

Folded into SPEC-2 §4.3 (2026-06-11); history in git.


## E5 — Negation recursion guard

Folded into SPEC-2 §4.3 (2026-06-11); history in git.


## E6 — `group` filing rules

Folded into SPEC-2 §4.4 (2026-06-11); history in git.


## E7 — HyperView canonical form

Folded into SPEC-2 §5 (2026-06-11); history in git.


## E8 — `prune` operates at property granularity (v0)

`prune(keep: StrMatch | all)` retains the HView properties whose **name** matches (`all` = keep
everything, the identity). SPEC-2 §4.6's "drop pointers" reading — trimming pointer lists inside
entries — is **closed as out of `alg: 1`** (decided 2026-06-11): it tensions with SPEC-3 §4's
provenance-completeness ("every HVEntry is a full delta") and no consumer exists to vector it.
Property-level granularity is the law for `alg: 1`; pointer-level pruning, if a consumer ever
materializes (e.g. federation payload minimization), enters as an `alg`-versioned capability.

## E9 — Sorts are checked at evaluation time (v0)

Terms are dynamically sorted in v0: applying `select`/`union`/`mask` to an HView, `group` to an
HView, or `prune` to a DSet is an evaluation error; `group` without an ambient root (supplied by
the evaluation call, later by `fix`) is an evaluation error. Static term sort-checking can arrive
with the schema registry (M1.3+) without changing any vector.

## E10 — Schema registry, `$root`, and SchemaRef

Folded into SPEC-2 §4.8 (2026-06-11); history in git.


## E11 — Expanded HVEntry encoding

Folded into SPEC-2 §4.5 (2026-06-11); history in git.


## E12 — Term canonical CBOR and term hashes

Folded into SPEC-2 §7 (2026-06-11); history in git.


## E13 — SchemaRef gains the pinned mode

Folded into SPEC-3 §6 (2026-06-11); history in git.


## E14 — Annotation metadata does not survive `select`/`union`

Folded into SPEC-2 §4.3 (decided 2026-06-11: consumed-or-dropped is the invariant) (2026-06-11); history in git.


## E15 — Parameterized terms: `hole(name)`, bound at `fix` time

Folded into SPEC-2 §4.8 + §9 (appendix) (2026-06-11); history in git.


## E16 — Reflective predicates: `inView`, stratified at depth 1

Folded into SPEC-2 §3.1 + §9 (appendix) + SPEC-4 §4.1 (decided 2026-07-09). Dynamic trust sets
(negation masks honoring only currently-granted authors; aggregator admission rosters) are views
over the same delta-set, referenced from `select`/`mask(trust)` predicates via `inView(term,
field, extract)`. Pinned: DSet-sort sub-term over the ambient input; depth-1 stratification
rejected at parse time; resolution once per operator application (lowering to `inSet`, mirroring
E15 holes and SPEC-9 alias expansion); reflective terms dispatch conservatively in the reactor.
Vectors: `vectors/l1-eval/eval-reflective.json`.

## E17 — First-class set algebra: `difference` and `intersect` (no `alg` bump)

Decided 2026-07-15. Folds into SPEC-2 §4.2 (note), new §4.9, §5 (monotonicity), §6
(relational completeness), §8 (versioning doctrine), §9 (Term profile). Raised by rhizomatic#16,
driven by Loam's container work (its §24 quarantine / §27 containers): a container's *membership*
is a delta-query `Term` that evaluates to a DSet, and organizing a store into containers — some
**excluded** (the "sandbox" property) — needs read scope = *"the union of the active containers
**minus** the excluded ones."* That is set algebra over delta-sets: `∪`, `∩`, `∖`. The algebra
shipped `union` (§4.2) but left `∩`/`∖` as *derivations*, not operators. E17 promotes both to
first-class, whole-delta, DSet-sort ops, nestable to any depth, symmetric with `union`:

```
{ "op": "difference", "of": Term, "without": Term }    // of.set ∖ without.set, keyed by id
{ "op": "intersect",  "left": Term, "right": Term }    // left.set ∩ right.set, keyed by id
```

**Why the derivations don't suffice.** §4.2 notes `∩`/`∖` are derivable *within one delta set*
(`select(and(p,q))`, `select(and(p, not(q)))`) — true only when both sides are single-delta
predicates. Differencing against *another term* forces the reflective route, `select(not(inView(T,
…)))`, which is fenced three ways (rhizomatic#16): (1) **depth-1 stratification** — `inView.term`
may not itself contain `inView`, so you cannot difference against a term that is itself a
difference; containers-relative-to-containers don't compose. This is the hard blocker. (2)
DSet-sort operand only. (3) keyed on `id`/`author` only. `union` has none of these limits; its
companions shouldn't either.

**Tensions captured (the open questions we stepped through):**

- **Q1 — one op or two?** Two. `difference` is the concretely-blocking one (exclusion / sandbox);
  `intersect` completes the boolean algebra (`∪` shipped; `∖`+`∩` finish it) and is the natural,
  cheap companion — never cheaper to add than alongside its sibling.
- **Q2 — `alg` bump?** No. See the §8 reconciliation below. Additive + parse-visible ⇒ no bump.
  The only real-world hazard is a *predating* witness meeting a term that uses these ops; that
  fails **loud at parse** (fail-closed), never silently — and Loam, the sole current consumer, is
  built in lockstep, so there is no predating witness in the wild regardless.
- **Q3 — operand names.** `difference` is asymmetric → `of`/`without` (reads "of X without Y").
  `intersect` is symmetric → `left`/`right`, matching `union`. Deliberately *not* Loam's `kind`
  discriminator — rhizomatic terms discriminate on `op`.
- **Q4 — mask(annotate) tag channel.** Dropped, exactly as through `select`/`union` (E14): a DSet
  op's result is a plain id array, never the `{ids, negated}` annotate map. Pinned by the
  `difference-drops-annotate-channel` vector.
- **Q5 — the §8 contradiction.** §8 ¶1 ("adding an operator is a major version") contradicted
  §8 ¶2's parse-visible doctrine (added for `inView`/`chain`, which entered *without* a bump). A
  new `op` in the **closed** §9 profile is parse-visible: a predating parser hits an unknown `op`
  and rejects. So ¶1 was over-broad. Reconciled (§8): an `alg` bump is required **iff** the change
  is *not* parse-visible — i.e. it alters the semantics of a form a predating impl already accepts
  (same bytes, new meaning). Additive, parse-visible changes (new operators, mask policies,
  predicate forms, orders) need no bump, **on the now-normative condition that conformant parsers
  MUST fail-closed on any unrecognized tag in a closed enumeration.** The rejection *is* the safety
  the bump used to provide. `difference`/`intersect` enter under this rule, as `inView`/`chain`
  did. The negative parity vectors (`rejects[]` in the set-algebra vector) are the teeth.
- **Q6 — reactor / monotonicity (SPEC-4).** `intersect` is monotone in both operands. `difference`
  is monotone in `of` but **antitone in `without`**: a delta landing in the `without` sub-result
  *removes* an output, so the `without` branch is a retraction source the reactor must track like a
  negation edge (SPEC-4 §4.3). Recorded as a §5 monotonicity clause + a §10 open question; the
  incremental narrowing is L4 work, not gated on E17.
- **Q7 — n-ary / literals.** Kept binary (symmetry with `union`); no `empty`/`all` set literals and
  no variadic forms in `alg` (as-is). Left as a §10 open question should a consumer want them; the
  binary ops compose to any arity today.

**Scope discipline (from rhizomatic#16 "non-goals"), and the one pre-existing gap we did *not*
widen.** E17 adds set difference/intersection and nothing else: no regex/substring matching, no
bytes-target predicates, no delta-intrinsic context/role, no `between` on `timestamp`. Separately,
§8 ¶1 said `alg` "is part of every serialized term" — imprecise: `alg` rides the **HyperSchema
wrapper** once (`{name, alg, body}`, §4.8), not every term node, and term-nodes-serialized-as-deltas
(§7.2) don't repeat it. E17 corrects the §8 prose to say so and records the gap here; it does **not**
reopen the larger "should `alg` be carried/enforced per node at all" question — no consumer forces
it, and it is a separate design conversation.

**Per-node `alg` (considered, declined).** Q asked whether carrying `alg` on every term node
(not just the wrapper) would yield a cleaner skew error. No — and the reason is a direct
consequence of Q2/Q5: since additive operators enter *without* a bump, `alg` does not track
feature availability. `difference` ships at `alg: 1`, identical to the `alg` a witness that
predates it carries, so a per-node `alg: 1` on a `difference` node is indistinguishable from the
`alg` on any other node — it cannot tell "supports difference" from "doesn't." The unrecognized
**tag** is the only signal that carries that information, and §8 now directs the rejection message
to use it (naming the tag + a version-skew hint). Per-node `alg` would add bytes to every node for
zero diagnostic gain. Wrapper-only `alg` stands; this reinforces the §7/§8 correction rather than
reopening it.

**Downstream consistency swept alongside E17:** SPEC-9 §4.2 (alias versioning) previously said an
`aliased` extension adopted "after a released algebra version" would need an `alg` bump — the exact
pre-E17 muddle; corrected to defer to the reconciled §8 (parse-visible ⇒ no bump). And the stale
`alg: 0` phrasing in E8 / ERRATA-REVIEW / PROGRESS (we never shipped `alg: 0`; the base version is
`1`) is corrected to `alg: 1`, with future non-parse-visible capabilities noted as `alg: 2`.

Vectors: `vectors/l1-eval/eval-setalgebra.json` (8 positive oracles over the eval-basic fixture +
3 fail-closed `rejects`), generated by `tools/gen-vectors.ts` (the rejects are verified to reject at
generation time). Both witnesses implement it, byte-exact and at parity: TS `eval.ts` /
`term-json.ts` / `term-io.ts` and Rust `eval.rs` / `term_json.rs` / `term_io.rs`. Also admitted to
`inView.term` deliberately **not** — the reflective allowlist stays `input | select | union | mask`
in `alg: 1` (§3.1); difference/intersect inside `inView.term` reject at parse in both witnesses.

**Superseded in part (2026-12-02):** E24 removes `difference`. `intersect` stays as E17 describes it.


## E18 — `expand` names the child's reading; no parent-Schema fallback (2026-07-18, issue #23)

Normative text folded into SPEC-2 §4.5 / §9 and SPEC-5 §4; recorded here for the decision and its
rationale, pinned by the regenerated `vectors/l1-eval/eval-resolve.json` (`readings` +
`resolve-nested-expansion` + the `legacy-expand-resolve-rejected` reject).

Before #23, an expanded child was resolved with the **parent's own Schema**, threaded down
unchanged — a child's intended reading was unstatable, two parents embedding the same child under
different Schemas silently produced different child views, and downstream reading-keyed machinery
(Loam's binding-level resolvers) had nothing to reference. This worked only by prop-name
coincidence or when everything fell to `default`.

**Decision (Myk, issue #23 thread): the term names both halves of the child's lens** — `schema`
(gather) and `reading` (resolution), `reading` as structural as `schema`, resolved and validated
through the registry identically. The filed proposal's optional-with-parent-fallback was
rejected: the gather side already names the child's program explicitly per role-matching child;
the parent-Schema recursion in resolution was the asymmetry, not a default worth preserving.

The legacy fate: bodies without `reading` parse and gather byte-identically (hashes unmoved — the
key is present-iff-authored), but resolving one of their expansions MUST fail loudly, naming the
missing reading. Migration is unambiguous for all pre-#23 stores: each hyperschema then had
exactly one Schema; re-sign the body naming it. Post-coexistence ambiguity cannot arise in a
legacy body by construction.

Mechanics pinned alongside: the registry holds resolution Schemas by name and by content address
(`schemaHash`, the same multihash construction as `termHash`); reading refs are collected from
bodies and validated at registry build (unknown reading = build error, never mid-eval); the
resolved reading rides the in-memory HVEntry beside its expansion, and the HView canonical form
carries the reading's **content address** on each expanded target (SPEC-3 §4) — the full Schema
body stays out (registry state, dereferenced by hash), but the *name* of the reading must survive
serialization or a rehydrated hview could never be resolved. Pinned by
`eval-expand.json`'s `fix-expand-with-reading` (bytes differ from the legacy twin only by the
reading hash) and by the untouched legacy cases (reading key present iff authored).

## E19 — Fail-closed parsing covers keys and tag multiplicity, not just tags (2026-07-19, issue #25)

Normative text folded into SPEC-2 §8 (and SPEC-1 §4.2 for the L0 claims profile); recorded here
for the decision and its rationale, pinned by `vectors/l1-eval/eval-strict-keys.json` (23 rejects)
and the unknown-key/ambiguous-target additions to `vectors/l0-delta/deltas-invalid.json`.

§8's fail-closed rule was normative for **tags** — an unknown `op`/`cmp`/`policy` must be rejected
— because that rejection is precisely what lets additive forms enter the closed profiles without
an `alg` bump. Two sibling laxities survived it, both silent:

1. **Unknown keys.** Every parser read the keys it knew and ignored the rest, so
   `{"op":"expand", …, "readng":"Post"}` parsed as a *legacy* expand (issue #23), hashed as one,
   gathered happily, and failed far away at resolve time. Worse, this is exactly the version-skew
   case §8 exists to catch: a body authored against a newer vocabulary loses its new field and
   becomes a **different, still-valid** program instead of a rejected one.
2. **Ambiguous tag multiplicity.** One-of nodes resolved by declaration order, so
   `{"exact":"a","prefix":"b"}` silently took `exact`; at L0 a target carrying both `id` and
   `delta` silently became an EntityRef ("first match wins", SPEC-1 §4.2 as written).

**Decision:** both are rejections. A dropped key is *repair* (SPEC-4 §2), and repair is how two
witnesses drift — an old peer doesn't refuse a newer body, it silently reinterprets it, turning a
detectable partition into a silent semantic fork.

**No `alg` bump.** This makes parsers strictly *stricter*: every currently-valid body stays valid.
Bodies that were only accidentally valid (carrying junk keys) start failing, which is the point.

**Two nodes stay open**, because their keys are author-chosen data rather than grammar:
`fix.bindings` (hole names) and a Schema's `props` (property names). Both now say so explicitly at
their call sites, so openness is deliberate and visible rather than accidental — the witnesses
implement this by making the known-key list a **required argument** of the object-parsing helper,
so the type checker (not vigilance) guarantees no node was left lax during the sweep.

**Error text is not normative** — only the rejection is. §8's rejection-message SHOULD extends to
keys: name the offending key, suggest the nearest known one when it is a plausible typo, and point
at version skew otherwise.

**Cross-witness finding — the outsider was already right.** All eight new L0 vectors passed the
**Elixir** witness *before any change was made to it*. Written from spec + vectors alone (#19), it
had been fail-closed on keys by construction since day one (arity guards on claims and pointers,
explicit key-set subtraction per target arm) — it simply never occurred to that implementer to
read keys leniently. TS and Rust, the two witnesses written by the same hand that wrote the spec,
both carried the laxity; the third host did not. This is precisely the experiment #19 was for,
landing in the direction nobody predicted: not "the suite was insufficient to conform to," but
"the authors' shared habit was invisible to the authors, and an outsider's reading was stricter
and better." The gap was a *spec* gap all along (§4.2's "first match wins", §8's tags-only
enumeration), and only a third reading surfaced it.

One genuine defect did surface in Elixir under review: its ambiguity *diagnosis* still reflected
first-match-wins (`{"id":…, "delta":…}` was reported as an entity ref with a stray key rather than
as a target with no kind). Rejected either way — the accept/reject boundary never moved — but the
error named the wrong finding, so it was corrected alongside.

## E20 — `inView` stratification is permanent; the recursive case goes to L7 (2026-07-21, issue #27)

Normative text folded into SPEC-2 §3.1 ("Resolving a recursive trusted set"); the §10 open question
"Reflective depth" is closed by it. **Documentation only** — no witness behavior changes, no vector
moves, no `alg` bump. The depth-1 parse rejection that already shipped is now *the settled answer*
rather than a provisional limit awaiting a consumer.

Raised from Loam, which is building container-scoped trust (its SPEC §27): a store is a container,
tenants are containers within it, containers may nest, and each carries its own trust declaration.
Resolving "whose claims bind inside container C" means walking C's chain toward the root — depth N.
`inView` reaches exactly one link, so that is inexpressible in a lens.

**Decision: depth 1 stays, permanently.** The three candidates and why:

- **Bounded nesting** would be the wrong build. `inView` nesting is *syntactic* — depth 2 means
  literally writing one inside another — so a term nests to a depth fixed when it is authored,
  while a container tree's depth is data. It cannot express the motivating case at any bound.
- **A recursive closure primitive** is Datalog-style recursion, and breaks three properties the
  algebra rests on: §3's "evaluating any `Pred` against any delta is O(|delta|)"; the decidable
  subsumption goal reactor dispatch is designed around; and incremental maintenance under
  negation-aware masks, in the one area (reflective dispatch, SPEC-4 §4.2) still deliberately
  conservative and unoptimized.
- **Route it to L7**, which §3 already mandates for general cross-delta logic. This was sanctioned
  all along and neither side had been reading it as an answer — the finding of the thread.

**Two sanctioned routes, selected by freshness requirement, not preference.** (a) host-flatten to
`inSet`, zero-lag when computed per read, **required** where a change must bind on the very next
read; (b) a derived author emits the closure as signed deltas and a depth-1 `inView` reads them,
costing one derivation cascade of lag and buying provenance and third-party replay verification.
They **compose** — (a) on the binding path, (b) alongside as an auditable artifact — because they
answer different questions.

The freshness qualifier is load-bearing and was Loam's catch: its own §7 states and tests
*"revoking a grant un-binds its author's strikes on the very next read."* An unqualified "derive,
then `inView`" would let a future reader regress that **silently**, since a closure one cascade
behind is indistinguishable from a current one by inspection. Naming the qualifier is the
difference between a doc that helps and one that plants a bug.

Two corrections recorded so they are not relitigated. **The §4.5 shared-reading constraint is
per-body, not per-store**: HyperSchema bodies are content-addressed and publishable as deltas, so
two tenants in *separate* stores that both adopt one published body still share its child readings.
Store isolation does not imply reading isolation; authoring a distinct body does. (Bodies differing
only in `reading` have different `termHash`es, so nothing collides when a store holds both.) And
**extracting a tenant from a commingled store is not merely expensive but evaluation-changing**:
`fork(A, p)` (SPEC-1 §8) leaves negations behind, and `negated(d, D)` ranges over the operand set
(§4.3), so a claim suppressed in the shared store can reappear **un-suppressed** in the extracted
one — pinned by `select-then-mask-scopes-to-operand` in `eval-basic.json`. A migration that splits a
store MUST carry the negation closure along with its targets, or it silently reinstates masked
claims.

## E21 — Relational completeness settled: no ninth operator, the gap is the guarantee (2026-07-30, issue #31)

§6 claimed Codd-completeness as a sketch and flagged ad-hoc product/join "for the formal proof to
confirm or refute"; §10 tracked "confirm derivability or admit a ninth operator." The proof
([NOTE-13](13-relational-completeness.NOTE.md)) resolves both, in three parts:

- **Confirmed:** the selective fragment — σ against constants with boolean closure, ∪, −, ∩, and
  π-with-lineage — is expressed exactly by L2 terms over the tuple-as-delta encoding
  (`dec ∘ eval ∘ enc = E`, NOTE Thm 1), pinned byte-exactly by
  `vectors/l1-eval/eval-relational.json`.
- **Refuted:** ad-hoc Cartesian product (hence θ-join, hence σ comparing two attributes) is
  **inexpressible as a term** — the no-minting lemma (every DSet-sort result is a subset of its
  input; no operator constructs a delta) makes any output-exceeds-input operation unreachable
  (NOTE Thm 2). The negative vectors (`rejects[]`: `op: "product"`, `op: "join"`, nested forms)
  pin that every witness fails closed on product-shaped terms per the §8 rule.
- **Decision — no ninth operator, as a matter of proof rather than taste:** the no-minting lemma
  is the same fact as the §5 complexity envelope and §1's sandboxing-by-construction. An ad-hoc
  product instruction would forfeit both guarantees to buy expressiveness the system already has:
  write-time materialized joins (multi-pointer deltas; `expand` is join navigation), or one L7
  derivation stratum — an identified author asserting the pairs as signed deltas, with
  `rhizomatic.derived.from` provenance and replay verification. Stratified, the *system* is
  relationally complete (NOTE Thm 3).

Also recorded from the proof, for whoever needs them next: set-semantic duplicate elimination is
content addressing (re-asserted projections dedup by id — `DISTINCT` is identity, not an
operator); the boundary-level form, a `distinct` flag on the `all` policy, was designed here and
built the same day (issue #33, ERRATA-5 R9 — additive and parse-visible, no `alg` bump, exactly
as predicted); and ρ never needs algebra support — renames normalize to the View boundary or
into the emitting derivation.

## E22 — Term strings are byte-honest; parse-time NFC normalization removed (2026-07-30, issue #36)

The §9 rule "all strings in terms are NFC-normalized at parse time" is removed alongside the
L1 demotion (SPEC-1 ERRATA D16). It was the right companion to NFC-validated data — NFC-vs-NFC
comparisons — and becomes actively harmful without it: normalizing the term while the data stays
byte-honest makes a term written with a decomposed spelling *silently* match different deltas
than its author tested against. Byte-honest on both sides: the §3 canonical string order is the
bytewise UTF-8 order of what was written, term hashing covers the authored bytes, and hosts
wanting spelling-insensitive matching expand predicates in the term builder (`exact(s)` →
`inSet([spellings…])`), where the evaluated term stays plain enumerated data inside the closed
grammar. Semantically identical *authored* terms still hash identically; two spellings of a term
are two terms, which is D16's honesty applied to programs — programs are data here, after all.

## E23 — Legal reserved map keys must survive JSON bridges (2026-10-05)

The TS serializer assigned legal `__proto__` keys onto ordinary object prototypes in schema props,
fix bindings and the generic CBOR→JSON bridge. Those keys disappeared; Rust preserved them.
This contradicted byte-honest author-chosen keys and the closed/open map distinction. Use own
data-property construction, including nested paths. SPEC-16 records the approved compatibility
exception: previously lossy TS inputs change their broken prior hashes to the lawful encoding;
all unaffected encodings stay exact. Shared reserved-key and bridge/prototype rails cover this.

## E24 — `difference` is removed (2026-12-02, issue #202)

Decision (Myk, in chat, 2026-12-02): remove `difference` between terms from the algebra.

- **Why.** `difference(of, without)` is antitone in `without` (E17 Q6), so the reactor had to track
  that branch as a second source of retraction. The design rule of issue #202 is that an operator
  reads only the delta in hand, and `mask` is the one exception.
- **Replacement.** A per-delta exclusion is `select` with `{"and": [p, {"not": q}]}`. `intersect`
  and `union` stay. Among the DSet operators, only `mask` and a `select` whose predicate reads
  other deltas can now drop a member when a delta is added (§5). Today those predicates use `inView`, `aliased` or
  `actsFor`.
- **Version.** No `alg` bump (§8). A removal gives no accepted form a new meaning. A current
  parser refuses `{"op": "difference", …}` with the `unknown-op` kind at the `op` path. The
  message names the replacement and this issue.
- **Relational completeness holds.** Over the NOTE-13 encoding, every expression of σ, ∪, ∩ and −
  is one `select` (NOTE-13 Lemma 3). So Codd's − is `select(and(p, not(q)))`.
- **Vectors.** `eval-setalgebra.json` drops its five `difference` cases. Its annotate-channel case
  and its two malformed-term rejects now use `intersect`. A new reject refuses `difference`.
  `eval-relational.json` writes Codd's − as `select` with `not`, with the same expected bytes.
  `eval-parse-errors.json` pins the refusal as `unknown-op` at `/op`.

## E25 — The group key `const` is removed (2026-12-02, issue #202)

Decision (Myk, in chat, 2026-12-02): remove the constant key `{"const": s}` from `group`.

- **Why.** A constant key files every delta of the operand under one property, wherever the delta
  points. So the HView is not anchored to its root, and SPEC-17 had to treat it as a special case.
- **Replacement.** Group with `"byTargetContext"` or `"byRole"`. Each files only the deltas that
  point at the root. A delta that points at another entity is read through `expand` or `fix` at
  that entity.
- **Version.** No `alg` bump (§8). A current parser refuses `{"const": …}` in a group key with
  the `unknown-key` kind at the `const` path. The message names the two keys and this issue.
- **What goes with it.** The SPEC-17 row for `group const` and its static anchors are gone. The
  anchor analysis loses the unanchored reason `const-group`. Static anchors come from `inView`
  and `fix` only.
- **Vectors.** `eval-hview.json` drops `group-const-bags-everything`. `eval-anchored.json` drops
  three const-group analysis cases. Its `PinnedByHole` schema and its read of the entity named
  root now pin their anchor with `inView`. `vectors/store/rounds.json` drops one refusal and pins
  its hole-bound anchor with `inView`. The materialization branch cases file by target context.
  The scoped `unanchored_program` uses an unpinned `inView`. `eval-parse-errors.json` and
  `eval-strict-keys.json` pin the refusal.

## E26 — Negation recursion terminates on a finite acyclic graph (2026-12-07, issue #169)

§4.3 said that the `negated(d, D)` recursion is well-founded because the negation graph is
acyclic. That reason is not enough.

- **The gap.** The recursion goes forward, from a delta to the deltas that negate it. An acyclic
  graph on an infinite set can hold an infinite forward chain. So acyclicity alone does not make
  the recursion well-founded.
- **The correction.** `D` is finite and evaluation assumes the negation graph is acyclic, so the
  recursion is well-founded. On a finite acyclic negation graph, each call decreases the longest
  remaining path length. §4.3 and its "Pinned semantics" list now say so. Finiteness is a
  sufficient condition, not a necessary one.
- **Acyclicity is an assumption of evaluation.** The old text said that a delta can only
  reference deltas that existed before it was created. Content addresses give no such order. A
  negator names a target ID. SPEC-4 §2 permits either arrival order. Evaluation assumes acyclic
  negation references among members of `D`. The old text also said that a cycle would require a
  hash collision. A verified cycle would require mutually consistent content addresses around the
  cycle. Evaluation assumes constructing such a cycle is infeasible.
- **The guard.** On revisiting an in-progress delta, both evaluators return 'not negated'. The
  guard does not limit the depth along distinct deltas.
- **Chain length (2026-12-08, issue #211).** Any author can write a chain of negations. Each one
  is an ordinary delta. Both witnesses walked the chain by recursion, one call per delta. Each
  limit below is the length where a chain in order first failed:
  - TypeScript `mask` walk: a `RangeError` at about 2,700 negations.
  - TypeScript negation reader: a `RangeError` at about 3,400 negations.
  - Rust negation reader: a stack overflow aborted the process. It came at about 3,400
    negations on a 2 MiB thread, as the HTTP binding uses, and at about 13,800 on the 8 MiB
    main thread.
  - Rust `mask` walk: an abort at about 41,000 negations on a 2 MiB thread, and at about
    79,000 on the 8 MiB main thread. These are release builds on the test machine.

  §4.3 now says that an evaluator answers for a chain of any length that it holds. Both
  witnesses now walk with their own stack. The memo and the in-progress rule do not change. The
  reader makes the same calls on its source and its suppression rule, in the same order. On
  failure, the TypeScript reader closes each open iterator and clears its mark, innermost first.
  The Rust reader has no error path from its source. After a panic of the source, a second read
  with the same reader reports a cycle, as before this change (a test marked `gap` pins it).
  So every input that the old code answered gets the same answer, and no vector changes. A chain
  longer than the old limits now gets an answer in place of a crash. A test in each witness
  evaluates a chain of 50,001 negations. Another pins the answers of `mask` on a cycle of two
  and of three, from each start.
- **The parity rule.** The old text said "Even-length chains reinstate; odd-length suppress."
  That holds only on an unbranched chain. With branches, any standing direct negator suppresses
  its target. The Lean theorem `negated_reinstatement` also assumes a unique negator.
- **Source.** The Lean 4 model by stevefan found the gap. The structure `BoundedCausal` in
  `formal/Rhizomatic/Core.lean` assumes a bounded causal rank for this reason.
- **Effect of the amendment of 2026-12-07.** No implementation changes. Each store holds a
  finite set, so no witness was wrong. No vector changes. Only the spec text changes. The change
  of 2026-12-08 (chain length, above) does change both witnesses.

## E27 — An HView entry's claims map holds `author`, `pointers` and `timestamp` only (2026-12-07, issue #178)

§5 said that `HVEntry.claims` is the canonical claims map of SPEC-1 §4.1. That map holds
`author`, `pointers`, `timestamp`, `validFrom` and the optional `validUntil`. Both renderers
write only `author`, `pointers` and `timestamp`.

- **Where.** TypeScript: `claimsToCborWithExpansions` in
  `implementations/ts/packages/algebra/src/algebra/hview.ts`. Rust:
  `claims_to_cbor_with_expansions` in `implementations/rust/crates/algebra/src/hview.rs`. The
  two agree key for key. Each pointer is the map `{"role", "target"}`. A target uses the SPEC-1
  §4.1 layout, or the §4.5 replacement form when it is expanded. Each encoder sorts map keys by
  the SPEC-1 §4.1 rule.
- **Decision.** The steward chose option 1 of issue #178: correct the spec to the bytes that both
  witnesses render. §5 now defines `HVClaims` with the three keys.
- **Why.** SPEC-16 MR-01 freezes the existing HView bytes and hashes. Both witnesses agree. The
  other option would change the canonical bytes of every HView that holds an entry, and break
  MR-01.
- **Consequence.** The claims map of an entry is not the full claims of the delta. Two deltas that
  differ only in `validFrom` or `validUntil` give entries with equal `claims` maps when their
  rendered targets are equal. Those entries differ in `id`, and in `sig` when the deltas are
  signed. An entry that holds such a delta inside an expansion shows the difference through the
  nested delta id. The bytes of `HVClaims` are not the bytes that the delta's id hashes. The id
  hashes the full SPEC-1 §4.1 claims map, which always holds `validFrom`. A native entry keeps the
  original delta (§4.5). A reader of the bytes alone gets the full claims from the delta itself,
  by its id, or from the evidence of SPEC-16 MR-05.
- **Known deviation.** Both witnesses retain an earlier reading when a legacy expansion replaces
  the same pointer without naming a reading. This conflicts with SPEC-3 §4 for repeated
  expansion. Issue #212 records it. No vector pins the case. The rule is decided with the SPEC-21
  proposal (issue #202).
- **Effect.** No implementation changes. No vector changes. Every HView expected byte string in
  the vectors already holds the three keys only. Some of them hold a delta with `validUntil`, or
  with a `validFrom` that differs from its `timestamp`. No vector names this rule as its purpose.
- **Open.** Whether an entry should carry the full claims map is decided again when the HView
  shape next changes (issue #202, the SPEC-21 proposal). §10 lists it.
