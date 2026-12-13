# Rhizomatic Specification — SPEC-2: The Operator Algebra (L2)

**Status:** Draft
**Layer:** L2 — instruction set
**Depends on:** SPEC-0, SPEC-1

---

## 1. Purpose

L2 is the assembly language of the system: a **small, closed, serializable, decidable** set of operators over delta sets and hyperviews. Every schema, query, index subscription, and federation filter in the system MUST compile to a term in this algebra. Nothing above L1 may require shipping arbitrary computation between instances; instances exchange **terms, not code** (P4).

This closure property simultaneously delivers:

- **Schemas as data** — terms have a finite grammar, so they serialize as deltas (SPEC-3 §5). Arbitrary functions do not.
- **Incremental indexing** — terms are *inspectable*, so a reactor can decide cheaply, per incoming delta, which materializations it affects (SPEC-4 §4). Opaque predicates force full re-evaluation.
- **Safe federation** — a received term can only do what the algebra can do. Sandboxing by construction.
- **Optimization** — terms admit algebraic rewrites (predicate pushdown, common-subterm sharing), exactly as relational algebra underwrites SQL optimizers.

Excluded from the instruction set, deliberately: arbitrary predicates, user-defined functions, recursion at the term level, arithmetic beyond comparison, string manipulation beyond equality and prefix. **The exclusions are the design.** A Turing-complete escape hatch would mean shipping trust instead of terms. Arbitrary computation is not banished from the system — it is relocated to the derivation layer (SPEC-7), where it runs with an identity, by consent, and its outputs re-enter L1 as signed deltas. The kernel stays closed; the userland stays open.

## 2. Sorts (the type system)

The algebra is many-sorted. Every operator's signature is fixed.

```
DSet    — a set of deltas                            (the L1 unit)
HView   — a hyperview: { id: EntityId,
                          props: Map<string, HVEntry[]> }
HVEntry — a delta whose pointers may have been
          recursively expanded into nested HViews
Pred    — a predicate term (restricted grammar, §3)
Schema  — a resolution schema term (defined in SPEC-5,
          referenced here for `resolve`)
View    — a plain resolved value/object (SPEC-5)
```

Closure: every operator maps these sorts to these sorts. Composition can never leave the algebra.

## 3. Predicate Grammar (`Pred`)

Predicates are first-order, quantifier-free formulas over **delta fields only**:

```
Pred  ::= match(Field, Cmp, Const)
        | hasPointer(PPred)
        | and(Pred, Pred) | or(Pred, Pred) | not(Pred)
        | inView(Term, Field, Extract)       // reflective, stratified — §3.1
        | true | false

Extract ::= field(author | id) | role(string)

PPred ::= ppred(role?: StrMatch,
                targetEntity?: EntityId,
                targetDelta?: Hash,
                context?: StrMatch,
                targetIsPrimitive?: bool,
                targetValue?: ValMatch)

ValMatch ::= vcmp(Cmp, Primitive)            // compare primitive pointer targets
           | between(Primitive, Primitive)   // inclusive range (numbers, lex strings)
           | inSet(Set<Primitive>)

Field ::= author | timestamp | id
Cmp   ::= eq | neq | lt | lte | gt | gte | prefix | inSet
Const ::= Primitive | Hash | AuthorId | Set<Const>

StrMatch ::= exact(string) | prefix(string) | inSet(Set<string>)
```

Normative properties:

- **Total and terminating:** evaluating any `Pred` against any delta is O(|delta|). No recursion, no fixpoints, no data dereference — a predicate sees one delta at a time, never the rest of the set (this preserves context-freeness at the instruction level), with the single stratified exception of `inView` (§3.1), which is resolved to a constant set *before* per-delta evaluation. Anything requiring general cross-delta logic (e.g., "select only corroborated claims") remains inexpressible here by design; it belongs at L7 (SPEC-7), where a derived author can compute corroboration and assert it as a delta that *then* becomes selectable. `inView` carves out exactly one cross-delta question — *membership in a view over the same set* — because trust rosters and grant lists are views, and freezing them into predicate constants forfeits the always-current property that makes them data (P3).
- **Value predicates are single-delta:** `targetValue` compares the primitive sitting on a pointer of *this* delta; comparison across primitives of different deltas is cross-delta logic and excluded. Mixed-type comparisons resolve by the canonical type order of SPEC-5 §4.
- **Bytes are invisible to predicates:** value predicates (`targetValue`/`ValMatch`) see only *primitive* payloads; a `bytes` target (SPEC-1 §2) satisfies no value predicate, and bytes never appear as a term `Const` or a hole binding — predicate constants stay `string | number | bool`. This is why the `bytes` kind grows the L2 grammar by exactly zero (SPEC-1 ERRATA D12). Pointer predicates (`hasPointer`) still see a bytes pointer's `role` like any other.
- **Value predicates are indexable:** `ValMatch` over `(role, value)` pairs is the contract behind the reactor's value index (SPEC-4 §3), making range queries (`releaseYear between 1990–1999`) sublinear. (Primitive targets carry no context — SPEC-1 §2 — so the pointer's role is what names a primitive payload.)
- **One total order everywhere:** comparisons (`ValMatch`, `match` ordering, and SPEC-5 §4 mixed-type resolution) use a single canonical order — **type rank first (bool < number < string), then value**. Booleans: false < true. Numbers: IEEE-754 order (finite only, by L1 validation). Strings: **bytewise order of the UTF-8 encoding** (byte-honest, ERRATA D16 — no normalization is applied on either side of a comparison) — not UTF-16 code-unit order, which diverges for astral-plane characters. This matches CBOR map-key ordering; implementations whose native string comparison is UTF-16 must compare encoded bytes. Cross-type `eq` is always false; cross-type ordering follows type rank.
- **Decidable subsumption (goal):** for the reactor's dispatch optimization, implementations SHOULD be able to test `Pred₁ ⊑ Pred₂` (every delta matching 1 matches 2). The grammar is kept within a decidable fragment for this reason; extensions MUST preserve it.
- `timestamp` comparisons enable time-travel as a filter (`match(timestamp, lte, T)`); per SPEC-1 §6 these range over *claimed* time.

### 3.1 Reflective predicates (`inView`)

`inView(t, f, x)` tests a facet of the candidate delta against a set computed from the **same
delta set** the enclosing evaluation received. It is the trust-set-as-view primitive: "honor
negations from authors currently holding a surviving, operator-rooted grant" is a view over the
grant deltas, and this predicate lets masks and selects reference that view without freezing it
into static policy data.

```
inView(t, f, x)(d) over ambient input I  =  f(d) ∈ extract(x, eval(t, I))
```

Normative semantics:

- **The sub-term `t`** MUST be one of the reflection-free DSet-sort roots `input` | `select` |
  `union` | `mask`; any other root operator is rejected at parse time. This is an explicit
  allowlist, not "any DSet-sort term": `intersect` (§4.9), though DSet-sort, is deliberately
  **not** admitted as a reflective sub-term in `alg: 1`. Adding it later is an additive,
  parse-visible extension (§8, no bump). It is evaluated against the **ambient input** — the full
  delta set the enclosing evaluation received, *not* the enclosing operator's operand — with the
  same ambient root and hole bindings. (A grant landing anywhere in the set may flip a negation's
  standing, even when the enclosing mask's operand is a narrow selection.) A `mask(annotate)`
  sub-result contributes its member set; the tag channel is dropped, consistent with §4.3.
- **`extract`** produces a set of strings from the sub-result's deltas. `field(author)` /
  `field(id)` take that facet of each delta. `role(r)` takes, for every pointer with role `r`:
  an EntityRef's entity id, a DeltaRef's delta id, a primitive string as itself; primitive
  non-strings contribute nothing.
- **The candidate test** compares the candidate delta's `Field` (`author` | `id`) for membership
  in the extracted set, under the canonical string equality of §3.
- **Stratified, depth 1 — permanently:** `inView` MUST NOT appear anywhere within `t` — rejected at
  parse time. The sub-evaluation is therefore one nested pass of the reflection-free algebra: total,
  terminating, and inside the §5 complexity envelope. This is a **settled decision, not a
  provisional limit** (issue #27): recursive and nested trusted sets — a container tree whose every
  level carries its own trust declaration, resolved by walking the chain toward a root — are
  deliberately not expressible inside a lens, and will not become so. Bounded syntactic nesting
  could not express them regardless: a term nests to a depth fixed when it is *authored*, while a
  container tree's depth is *data*.

#### Resolving a recursive trusted set

The recursive case is general cross-delta logic, which §3 already routes out of the algebra — it
"belongs at L7 (SPEC-7), where a derived author can compute [it] and assert it as a delta that
*then* becomes selectable." Two routes are sanctioned, and **the choice between them is a freshness
requirement, not a preference**:

- **(a) Flatten in the host.** Resolve the chain in the host language and supply the result as a
  plain `inSet` predicate. Computed per read, it is **zero-lag** — the set is as current as the
  request. **Required wherever a change MUST bind on the very next read**, revocation being the
  motivating case: un-binding a revoked grant's authority cannot wait. It carries no provenance,
  and a host that *caches* the flattened set reintroduces staleness — so do not cache it.
- **(b) Derive, then `inView` at depth 1.** A derived author (SPEC-7) walks the chain to any depth,
  handling cycles once inside one function rather than in every host, and emits the closure as
  ordinary signed deltas; a depth-1 `inView` over those is live with respect to them. It costs
  **one derivation cascade of lag** — the emission re-enters as an ordinary ingest — and buys
  provenance: `rhizomatic.derived.from` pins the input view's canonical hash, `explain` (SPEC-4 §7)
  traces the trusted set to function → input snapshot → underlying deltas → their authors, and pure
  derivations are replay-verifiable by any third party (SPEC-7 §4).

> **A stale trusted set is well-formed.** A closure one cascade behind is indistinguishable from a
> current one by inspection, so applying (b) to a revocation path regresses a zero-lag guarantee
> **silently**. Where such a guarantee is stated, (a) is the required route.

The two **compose**, and for a tenancy model that is the expected shape rather than a hedge, because
they answer different questions: (a) answers *"does this claim bind, right now?"* on the binding
path, while (b) answers *"why did this author bind, and can a third party verify it independently?"*
alongside, as an auditable artifact. Running both is normal.
- **Sites:** `inView` is legal only where predicates meet the data — `select`'s predicate and
  `mask(trust)`'s predicate. It MUST be rejected at parse time inside SPEC-5 policy predicates
  (`byPred`) and inside `aliased` trust predicates (SPEC-9), which are required to be closed.
- **Resolution timing:** the reflected set is computed **once per operator application**, before
  per-delta evaluation. Implementations SHOULD lower `inView` to the equivalent `inSet` form at
  that point (mirroring hole substitution and alias expansion); the lowered predicate is inside
  the §3 fragment, so per-delta evaluation and subsumption reasoning are unchanged. Evaluation
  stays a pure function of `(term, I)`: same deltas ⇒ same reflected set ⇒ same result, on every
  machine — content-addressed convergence is untouched.
- **Reactor impact:** a term containing `inView` depends on deltas outside its operand's scope;
  dispatch MUST treat it conservatively (SPEC-4 §4.2). Narrowing that is future work, not license
  to under-match.

## 4. The Instruction Set

Nine operators. Each entry: signature, semantics, notes.

### 4.1 `select : Pred → DSet → DSet`

```
select(p, D) = { d ∈ D : p(d) }
```

The σ of the system. Defines relevance boundaries; every schema begins here. Commutes with union; composes by predicate conjunction: `select(p, select(q, D)) = select(and(p,q), D)`.

### 4.2 `union : DSet → DSet → DSet`

Set union by `id`. Its companion `intersect` (∩) is a first-class operator too — see §4.9. The
algebra has no set difference between terms (ERRATA-2 E24). A per-delta exclusion is
`select(and(p, not(q)))`.

### 4.3 `mask : MaskPolicy → DSet → DSet`

Negation-awareness. Given the conventional negation vocabulary (SPEC-1 §7):

```
negated(d, D) = ∃ n ∈ D : n has pointer {role:"negates", target: DeltaRef(d.id)}
                ∧ ¬ negated(n, D)            // well-founded: see below
```

Negation chains terminate under two conditions. First, the "negates" graph is acyclic. A negator names a target ID. SPEC-4 §2 permits either arrival order. Evaluation assumes acyclic negation references among members of `D`. Second, `D` is finite. The recursion goes forward, from a delta to the deltas that negate it. An acyclic graph on an infinite set can hold an infinite forward chain. So acyclicity alone is not enough. On a finite acyclic negation graph, each call decreases the longest remaining path length. `D` is finite and evaluation assumes the negation graph is acyclic, so the recursion is well-founded (ERRATA-2 E26). On an unbranched chain, an odd number of edges suppresses the starting delta. An even number leaves it standing. With branches, any standing direct negator suppresses its target.

```
MaskPolicy ::= drop            // remove negated deltas
             | annotate        // keep, tagged as negated (audit views)
             | trust(Pred)     // only negations matching Pred count
```

`mask` is the only operator whose evaluation of one delta consults other deltas; it is therefore the unit the reactor tracks most carefully (SPEC-4 §4.3).

Pinned semantics:

- `mask(trust(p), D)` behaves exactly like `mask(drop, D)` computed over the restricted negation candidate set `{ n ∈ D : p(n) }`: only trusted negations negate, and negation-of-negation chains are walked within the trusted set only.
- The `negated(d, D)` recursion is well-founded because `D` is finite and evaluation assumes the negation graph is acyclic (ERRATA-2 E26). A verified cycle would require mutually consistent content addresses around the cycle. Evaluation assumes constructing such a cycle is infeasible. Sets verify every id on insert, before they look the id up. An object whose id does not recompute from its claims is refused, also when the set already holds that id; only a second valid copy is a duplicate (issue #276). On revisiting an in-progress delta, both evaluators return 'not negated'. An evaluator gives the answer for a chain of any length that it holds. A long chain must not make the evaluation fail (ERRATA-2 E26, issue #211).
- `mask(annotate)`'s tag channel is a property of the **immediate operand only**: it is consumed by the next operator (`group` threads tags into HVEntries) or dropped — it does not survive `select` or `union`. The audit idiom is therefore `group(key, mask(annotate, …))` with no DSet operator between. (Threading the channel through set-preserving operators would be an `alg`-versioned addition.)

### 4.4 `group : GroupKey → DSet → HView`  *(for a given root entity)*

```
group(key, D) @ root =
  HView{ id: root,
         props: partition D by key(d, root) }

GroupKey ::= byTargetContext     // default: the pointer targeting `root`
                                 // files d under that pointer's `context`
           | byRole              // file under the role of the root-targeting pointer
```

This is the π-flavored operator: it imposes the property structure of an object onto a flat set of edges. The default `byTargetContext` is exactly the legacy `Reference.context` behavior, now one choice among a closed set rather than a baked-in rule.

Filing rules (normative):

- Only pointers whose target is an `EntityRef` with `id == root` are **filing pointers**.
- `byTargetContext`: the delta files under each filing pointer's `context`; a filing pointer without a context files nothing (a property needs a name), and a delta with no filing pointer is excluded from the HView entirely.
- `byRole`: the delta files under each filing pointer's `role` (roles are always present).
- There is no constant key (ERRATA-2 E25, issue #202). A `group` files only deltas that point at
  its root.
- A delta may file under several properties (one per distinct filing key); within one property a delta appears once (entries are unique by delta id).
- The empty result is `HView{id: root, props: {}}` — present id, empty props, never null (SPEC-3 §7).

### 4.5 `expand : (role: StrMatch, program: SchemaRef, reading: SchemaRef) → HView → HView`

For each delta in each property of the hyperview, for each pointer whose role matches: replace the pointer's `EntityRef` target with the HView produced by evaluating `program` rooted at that entity, **against the same DSet the enclosing evaluation received**.

- `SchemaRef` is a *name or pinned hash* (resolved through the schema registry, SPEC-3 §5), not an inline lambda — this is what keeps the term grammar finite and the DAG constraint checkable.
- **`reading` names the child's resolution Schema** — the other half of the child's lens (issue #23). The term states both halves explicitly: `schema` is how the child *gathers*, `reading` is how the child *resolves* when the expansion later crosses the `resolve` boundary (SPEC-5 §4). `reading` refs resolve against the registry's resolution-Schema index and are validated at registry build exactly as gather refs are (SPEC-3 §5). A pinned reading is `{pinned: <schema content address>}` — Schemas are content-addressed, same multihash as terms.
- `reading` is **required in the current vocabulary**. A *legacy* body (predating this field) still parses and its gather evaluates unchanged, but resolving one of its expansions is a loud error — there is deliberately **no fallback to the parent's Schema** (SPEC-5 §4). Applying the parent's resolution program to a child's hyperview was the pre-#23 behavior and only ever read sensibly when prop names collided harmlessly; it is a defect, not a default. Migration for legacy stores is unambiguous: every legacy body predates reading-coexistence, so each hyperschema had exactly one Schema — re-sign the body naming it.
- `reading` lives in the hyperschema body, so all sibling readings over a gather share the *child's* reading — "what a post *is* when embedded here" is part of the gather program's identity, not of any particular parent lens. **This is in deliberate tension with coexistence** (many resolution Schemas over one HyperSchema), which motivated this field in the first place: two lenses that disagree about the parent must nonetheless agree about the child. The tension is resolved by construction rather than by mechanism — a gather whose children need a different reading *is a different gather program*, and publishing a body variant is one delta, since bodies are content-addressed data. If a consumer ever needs one gather to serve per-lens child readings, the pre-designed escape is parameterization, not a new rule: `reading: {hole: <name>}` bound at `fix` time by the existing hole mechanism (§6, E15), which is additive and shape-distinguishable. Until a consumer demands it, the shared reading is the honest default — it keeps the child's meaning pinned in the program that embeds it.
- Expansion termination is guaranteed by SPEC-3's DAG requirement on schema references, not by anything in L2; L2 merely demands that `SchemaRef` resolution be acyclic at validation time. (Readings cannot recurse — a resolution Schema references no schemas — so they add no edges to the DAG.)
- Joins, in relational terms, are *already materialized* in delta pointers; `expand` is join-navigation, not join-computation.

Replacement form: `expand` replaces a matching pointer's `EntityRef` target with the HView evaluated at that entity, **against the same delta set the enclosing evaluation received**. In the canonical HVEntry encoding the replaced target is the nested HView map, in place of the EntityRef map. It holds `id` and `props`. It also holds `reading` exactly when the expansion names a reading. Both witnesses retain an earlier reading when a later expansion of the same pointer omits `reading` (ERRATA-2 E27, issue #212). The value of `reading` is the content address of the reading Schema, as a text string (SPEC-3 §4). The discriminator is the presence of `"props"`. The delta's true id and claims are never re-hashed with replacements — expansion is view structure, not data; provenance stays intact, with the in-memory entry keeping the original delta plus an expansion table keyed by pointer index (authored pointer order is hash-significant and stable, SPEC-1 §4.1). Pointers whose target is a primitive or DeltaRef never expand; a role-matching EntityRef pointer expands; everything else passes through as written (SPEC-3 §7 graceful degradation).

### 4.6 `prune : (roles: StrMatch | all) → HView → HView`

Drop pointers (or whole property entries) not matching. Projection's other half: `group` shapes, `prune` narrows. Guarantees that schemas can produce *minimal* hyperviews, which matters for federation payloads and index footprints.

### 4.7 `resolve : Schema → HView → View`

The boundary instruction — the only way out of the algebra into application space. Collapses each property's delta superposition into a value (or values) according to a `Schema` term (SPEC-5). Deterministic given (HView, Schema).

`resolve` is *in* the instruction set so that views, too, are specifiable as data and reproducible across instances; but its output sort `View` is terminal — no operator consumes a `View`.

### 4.8 `fix : SchemaRef → EntityId → DSet → HView`

The invocation instruction: evaluate the named schema program at the given root over the given set. (Named `fix` for "fix a perspective," not fixpoint — there are no fixpoints in this algebra.) Top-level queries are `fix` applications; `expand` is internal `fix`.

Registry and the root variable:

- A **HyperSchema** is `{name, alg, body}` where `body` is an HView-sort term (SPEC-3 §2). The **registry** is an explicit evaluation input mapping references to schemas; `refs` are derived from the body (every `expand`/`fix` schema reference), not separately declared — equally static and checkable. Registry construction rejects duplicate names, unresolved refs, and reference cycles (SPEC-3 §3); *data* cycles remain legal and terminate because the schema chain terminates.
- Schema bodies are functions of their root: predicates may use the **root variable** (`targetEntity: {"var": "root"}`), resolved against the ambient root at evaluation time. A root-variable predicate evaluated with no ambient root matches nothing.
- `fix` sets the ambient root to its entity explicitly (ignoring any enclosing root); `expand` sets it to each expanded target entity. `fix`'s optional `bindings` introduce the ambient hole environment (§6), flowing through `expand` beneath it.

### 4.9 `intersect` — the companion of `union`

```
intersect : DSet → DSet → DSet        intersect(left, right)  = { d ∈ left : d.id ∈ ids(right) }
```

`intersect` is whole-delta, keyed by content-addressed `id`, DSet-sort in and out, and nestable to
any depth (ERRATA-2 E17).

Pinned semantics:

- **Keying is by `id` only.** Membership in `right` is decided by delta id, the content address.
  Identical claims from the same author collapse to one member (SPEC-1 §4.1). The operator does
  not inspect claims.
- **`intersect` is symmetric** and mirrors `union`'s `left`/`right`.
- **The annotate tag channel does not survive** (§4.3, E14): if an operand is a
  `mask(annotate, …)`, its `negated` tags are dropped. The result is a plain DSet, never the
  `{ids, negated}` map. The audit idiom stays `group(key, mask(annotate, …))` with no DSet op
  between.
- **Empty operands are ordinary:** `intersect` with an empty operand is `∅`. No set literals
  exist in the algebra (E17 Q7).
- **No difference operator.** The algebra has no `difference` between terms (E24, issue #202).
  So a set operator never drops a member when a delta is added. Among the DSet operators, only
  `mask` and a `select` whose predicate reads other deltas can do that (§5). A per-delta
  exclusion is `select(and(p, not(q)))`.

## 5. Evaluation Semantics

Evaluation is a pure function:

```
evalAt : Term × DSet × now → (DSet | HView | View)
```

`now` is a required, finite, caller-supplied number. `evalAt(t, D, now)` first forms the
effective set `D_now = {d ∈ D | d.validFrom <= now ∧ (d.validUntil is absent ∨ now < d.validUntil)}`
and evaluates the entire term against that set. Every nested term, alias lookup, and negation
walk uses the same `D_now`. This is a read-time filter: the stored delta set and delta ids stay
unchanged. In particular, a negation with `validUntil = T` ceases to negate at exactly T; a still
valid target reappears unless another effective negation suppresses it. A raw evaluation over all
held deltas is permitted for storage and federation machinery, but it does not assert current
validity and MUST be exposed as a distinct operation. The library MUST NOT supply an ambient
clock or a default `now` for a validity read. A creation cutoff (`timestamp <= T`) is a separate
selection axis (SPEC-1 §6), never inferred from `now`.

A **governed delta slice** takes a delta set, explicit `now`, and a caller-supplied set of author
keys or pure author predicate. It retains exactly the deltas valid at `now` whose author passes that
selection. It does not apply a negation mask, rank claims, or infer a governing key from an entity
id. A caller may then apply a term, a suppression query (SPEC-4 §3.1), or a Schema Policy to this
slice. Equal entity-id strings still co-refer across peers; the governing keys are inputs to the
read.

- **Deterministic (P5):** same term, same set, same `now` ⇒ identical canonical output. Conformance vectors test this byte-for-byte.
- **Order-blind:** no operator may observe delta-set ordering or pointer ordering (SPEC-1 §4.1).
- **Monotone where claimed:** `select`, `union`, `group`, `expand`, and `intersect` are monotone in `D` (more deltas in ⇒ superset of deltas out). `mask` and `resolve` are **not** monotone (a new negation can remove; a new claim can change a resolved value). This split is normative: it tells the reactor exactly which operators need retraction logic (SPEC-4 §4.3). A `select` whose predicate reads only the candidate delta is monotone. A `select` whose predicate reads other deltas is not guaranteed to be monotone: a new delta can change what the predicate reads and remove a previously selected delta. Three predicate forms read other deltas today: `inView` (§3.1, a revocation negating a grant shrinks the reflected set), `aliased` (SPEC-9, a new negation of an alias mapping stops a spelling from matching) and `actsFor` (SPEC-14 §5, a new negation of a delegation removes an authority). No other form in the §3 grammar reads other deltas.
- **Complexity envelope:** for a term `t` and set `D`, evaluation MUST be achievable in O(|D| · |t|) without indexes; the entire point of L4 is to do far better incrementally.

Canonical result encodings (what the conformance vectors compare, byte for byte):

- **DSet result:** the canonical CBOR array of member ids as text strings, sorted lexicographically. A top-level `mask(annotate, …)` result is instead the map `{"ids": [...], "negated": [...]}` (both sorted; `negated` ⊆ `ids`).
- **HView result:**

```
HView   = CBOR map { "id": tstr(root), "props": map { propertyName: [HVEntry...] } }
HVEntry = CBOR map { "id": tstr(deltaId), "claims": HVClaims,
                     "sig"?: tstr, "negated"?: true }
HVClaims = CBOR map { "author": tstr, "pointers": [Pointer...], "timestamp": float }
```

Map keys sort canonically; entries within a property sort by delta id. The `negated` flag appears only when true and only when the grouped operand was a `mask(annotate)` result. Expanded entries replace targets per §4.5.

`HVClaims` is not the canonical claims map of SPEC-1 §4.1 (ERRATA-2 E27). It holds exactly three keys: `author`, `pointers` and `timestamp`. It never holds `validFrom` or `validUntil`, even when the delta has them. Its keys sort by the SPEC-1 §4.1 map-key rule, so the order is `author`, `pointers`, `timestamp`. Each value uses its SPEC-1 §4.1 encoding. The `pointers` array keeps the authored order. Each `Pointer` and each target uses the SPEC-1 §4.1 layout, except a target that §4.5 replaces. SPEC-16 MR-01 freezes these bytes.

So the claims map of an entry is not the full claims of the delta. Two deltas that differ only in `validFrom` or `validUntil` give entries with equal `claims` maps when their rendered targets are equal. Those entries differ in `id`, and in `sig` when the deltas are signed. An entry that holds such a delta inside an expansion shows the difference through the nested delta id. The bytes of `HVClaims` are not the bytes that the delta's id hashes. The id hashes the full SPEC-1 §4.1 claims map, which always holds `validFrom`. A native entry keeps the original delta (§4.5). A reader of the bytes alone gets the full claims from the delta itself, by its id, or from the evidence of SPEC-16 MR-05.
- **View result:** SPEC-5 §5.

## 6. Relational Completeness

**Settled** (2026-07-30, issue #31, ERRATA-2 E21): the proof lives in
[NOTE-13](13-relational-completeness.NOTE.md) and is pinned by
`vectors/l1-eval/eval-relational.json`. The statement is exact — fix the tuple-as-delta encoding
(NOTE §2: one delta per tuple, a relation-marker filing pointer plus one pointer per attribute,
encoding author/timestamp constant so id-equality is tuple-equality); a term `T` expresses an
algebra expression `E` when `dec(eval(T, enc(db))) = E(db)` for every instance. Then:

| Relational | L2 encoding |
|---|---|
| Selection σ (attr θ const) | `select` over `hasPointer`/`targetValue`, boolean closure via `and/or/not`; `between`/`inSet`/`prefix` exceed Codd's θ-set. Provenance fields (`author`, `timestamp`, `id`) are three extra queryable columns Codd doesn't have |
| Selection σ (attr θ attr) | **inexpressible as a term** — cross-pointer comparison is the arbitrary predicate §3 excludes; same routes as product below |
| Projection π_A | `group` + `prune(A)` — projection *with lineage*; set-semantic duplicate elimination is content addressing itself when re-asserted, or a View-boundary dedup (NOTE §4) |
| Cartesian product × / Join ⋈ | **inexpressible as a term — proven** (NOTE Thm 2, from the no-minting lemma: every DSet-sort result ⊆ its input; no operator constructs a delta). Expressed by the system: joins are **materialized at write time** as multi-pointer deltas with `expand` as join *navigation*, and ad-hoc ×/⋈ is one L7 derivation stratum — an identified author emitting the pairs as signed deltas (NOTE Thm 3) |
| Union ∪ | `union` |
| Difference − | `select(and(p, not(q)))`: over the encoding, every expression of σ, ∪, ∩ and − is one `select` (NOTE-13 Lemma 3) |
| Intersection ∩ | `intersect(left, right)` (§4.9); `= R − (R − S)` with − as `select` and `not`, pinned as a vector |
| Rename ρ | absorbed at the boundaries — Schema prop naming and alias mapping at L5; product-side renames live inside the emitting derivation (NOTE Thm 3) |

The former "honest open edge" is now a theorem with a defense: the no-minting lemma that makes ×
inexpressible is the same fact as the §5 complexity envelope (product output is Ω(|D|²)) and §1's
sandboxing-by-construction (no received term can amplify). The gap is load-bearing twice over —
pure L2 is exactly as complete as a read-only, provenance-preserving algebra can be, and
**Rhizomatic-the-system is relationally complete by stratification** (L2 terms + L7 derivations
whose outputs re-enter as signed, content-addressed deltas). The `rejects[]` half of
`eval-relational.json` pins the negative side: a product-shaped term MUST fail closed in every
witness (§8).

## 7. Serialization of Terms

Terms have a finite grammar and therefore canonical encodings:

1. **As CBOR** — for transport and hashing: serialize the term AST to its normalized JSON-profile structure (a deterministic serializer — optional fields omitted, strings NFC, bindings keys sorted), interpret that structure in the generic CBOR data model (object→map, array→array, string→tstr, number→float, bool→bool), and encode under the SPEC-1 §4.1 rules. Parse∘serialize is identity on the AST, so semantically identical terms hash identically regardless of authored JSON spelling.
2. **As deltas** — the normative at-rest form (SPEC-3 §5): each term node is an entity; each edge (operator → operand) is a delta. Terms are thereby queryable, forkable, negatable, and federated like everything else (P3: the stored-program property).

A term's content address is the hash of its canonical CBOR; `SchemaRef` MAY pin a specific term hash (immutable reference) or name an entity whose current definition is itself resolved through evaluation (evolvable reference). Both modes are normative; SPEC-3 §6 defines their interaction.

## 8. Versioning the Instruction Set

The algebra version (`alg`) is carried **once, by the HyperSchema wrapper** (`{name, alg, body}`,
§4.8) — the current value is `1`. It is *not* restated on every term node; a bare term, and a term
serialized as deltas (§7.2), do not repeat it. (Earlier prose here said `alg` "is part of every
serialized term"; that was imprecise — the version rides the wrapped program, ERRATA-2 E17.)

**What forces a bump.** An `alg` bump (major) is required **if and only if** the change is *not
parse-visible* — i.e. it alters the meaning of a form a predating implementation already accepts
(same bytes, new semantics). There, and only there, an old witness would *silently* produce a
different result, which on an instruction set is corruption; the version number is the guard.
Implementations MUST reject terms whose `alg` they do not implement, and MUST NOT partially
evaluate them.

**What does not force a bump — and the fail-closed rule that makes that safe.** Additive,
parse-visible changes — a new operator, a new mask policy, a new predicate form, a new order —
need **no** bump. The profiles in §9 and SPEC-5 §7 are **closed enumerations**, so a conformant
implementation that predates the extension meets an unrecognized tag and rejects it *at parse
time, loudly, before any evaluation*. That rejection **is** the safety a bump would have provided,
so the bump would be redundant. This holds only because rejection is mandatory:

> **A conformant parser MUST fail closed on any unrecognized tag in a closed enumeration** — an
> unknown `op`, `policy`, `key`, `cmp`, `extract`, order, or predicate constructor. It MUST NOT
> ignore, skip, or best-effort a term it does not fully recognize.

The rule governs **three** kinds of unrecognized input, not one — tags were merely the first to be
written down (ERRATA-2 E19, issue #25). All three are the same failure: input the witness silently
ignores, which is *repair* in the SPEC-4 §2 sense.

> **1. Unknown tags** (above). **2. Unknown keys:** every object node in the §9 term profile and
> the SPEC-5 §7 schema profile is a **closed record** — a parser MUST reject any key outside that
> node's declared set. **3. Ambiguous tags:** a one-of node (`StrMatch`, `ValMatch`, `Pred`,
> `Order`, `Policy`, `SchemaRef`, `inView.extract`) carries **exactly one** arm;
> two or more present is ambiguous and MUST be rejected, never resolved by declaration order.

Exactly two nodes in the whole profile are **open**, because their keys are author-chosen data
rather than grammar: `fix.bindings` (hole names, §6) and a Schema's `props` (property names,
SPEC-5 §7). Every other object node is closed. An implementation SHOULD make this structural — if
the key set is a required argument of the object-parsing helper, the compiler, not vigilance,
guarantees no node is left lax.

Why keys matter as much as tags: the whole no-bump story rests on an old witness *refusing* what
it does not understand. A dropped key does the opposite — it silently reinterprets a newer body as
an older, still-valid program. Two peers on different versions then produce different results from
the same term with neither erroring, which is a silent semantic fork rather than a detectable
partition (the same hazard, one layer up, that SPEC-1 §5.1 pins for signatures).

**Rejection message (SHOULD).** Because additive operators enter *without* an `alg` bump, an
unrecognized tag most often means **version skew** — the term was authored by a newer witness.
Implementations SHOULD name the offending tag and point at that possibility rather than emit a bare
parse error, e.g. *"unknown operator `intersect` — this term may have been generated by a newer
rhizomatic/loam; check whether support for it shipped in a release you haven't installed."* Note
the `alg` number **cannot** carry this diagnosis: an additive feature shares the `alg` of the
witnesses that predate it (§4.9 entered at `alg: 1`, unchanged), so a per-node `alg` would not
distinguish "supports `intersect`" from "doesn't." The **tag name** is the actionable signal;
this is also why `alg` stays on the wrapper and is not restated per node (ERRATA-2 E17).

**Structured parse diagnosis (MUST, issue #39).** A Term or Pred JSON parser MUST expose a
machine-readable failure alongside its human message. The stable `kind` is `unknown-op` when a
Term's `op` is absent or not recognized, `unknown-key` when a closed object carries a key outside
its declared set, and `invalid-shape` for other malformed values (including ambiguous one-of
nodes). The stable `path` is an RFC 6901 JSON Pointer into the submitted JSON. For `unknown-op`
it names the `op` field; for `unknown-key` it names the unrecognized key. For `invalid-shape` it
MAY name the malformed node or the root (`""`), but MUST NOT name a different, valid node. An implementation MAY also expose the
offending field separately. The message text and any spelling suggestion remain non-normative.
When several faults coexist, which one is reported is not normative; conformance cases isolate
one fault. A parser MUST still reject before evaluation. Shared diagnostics are pinned in
`vectors/l1-eval/eval-parse-errors.json`.

This reconciles a contradiction in the prior text, which said both "adding an operator is a major
version" *and* (for `inView`/`chain`) that parse-visible additions need no bump. The first was
over-broad: an operator added to the closed §9 profile **is** parse-visible — an old parser hits an
unknown `op` and rejects — so it enters under the parse-visible rule like any other closed-grammar
extension. `inView` (§3.1), `chain` (SPEC-5 §3), and `intersect` (§4.9) all enter this way. The
negative conformance vectors (`rejects[]` in `vectors/l1-eval/eval-setalgebra.json`) pin the
fail-closed behavior across both witnesses — it is a parity requirement, not merely a
consumer-protection one.

**A removal is parse-visible too.** A removal gives no accepted form a new meaning. A current
parser refuses the removed tag before evaluation, so a removal needs no `alg` bump. The message
SHOULD name the replacement. `difference` is refused this way, with the `unknown-op` kind
(ERRATA-2 E24). The group key `const` is refused this way, with the `unknown-key` kind at its
`const` path (ERRATA-2 E25).

## 9. Appendix: Term JSON Profile (Normative)

The JSON spelling of terms and predicates — the authoring surface, and the form the conformance
vectors and the canonical CBOR pipeline (§7) consume:

```
Term ::= "input"                                          // the delta set under evaluation
       | { "op": "select",     "pred": Pred, "in": Term }
       | { "op": "union",      "left": Term, "right": Term }
       | { "op": "intersect",  "left": Term, "right": Term }   // §4.9
       | { "op": "mask",    "policy": MaskPolicy, "in": Term }
       | { "op": "group",   "key": "byTargetContext" | "byRole", "in": Term }
       | { "op": "prune",   "keep": "all" | StrMatch, "in": Term }
       | { "op": "expand",  "role": StrMatch, "schema": SchemaRef, "reading": SchemaRef, "in": Term }
         // "reading" required in the current vocabulary (§4.5); omitted only by legacy bodies,
         // which keep byte-identical hashes and whose expansions refuse to RESOLVE (SPEC-5 §4)
       | { "op": "fix",     "schema": SchemaRef, "entity": EntityId,
           "bindings"?: { name: Primitive, ... } }        // the hole environment (§6)
       | { "op": "resolve", "schema": Schema, "in": Term }   // Schema: SPEC-5 §7

MaskPolicy ::= "drop" | "annotate" | { "trust": Pred }
SchemaRef  ::= name | { "pinned": "<term hash>" }            // SPEC-3 §6

Pred ::= "true" | "false"
       | { "match": { "field": "author"|"timestamp"|"id", "cmp": Cmp, "const": Const } }
       | { "hasPointer": PPred }
       | { "and": [Pred, Pred] } | { "or": [Pred, Pred] } | { "not": Pred }
       | { "inView": { "term": Term, "field": "author"|"id", "extract": Extract } }   // §3.1

Extract ::= { "field": "author"|"id" } | { "role": string }

PPred ::= { "role"?: StrMatch, "targetEntity"?: string | {"var":"root"} | Hole,
            "targetDelta"?: string, "context"?: StrMatch,
            "targetIsPrimitive"?: boolean, "targetValue"?: ValMatch }
          // at least one field; all given fields must hold on the SAME pointer

StrMatch ::= { "exact": string } | { "prefix": string } | { "inSet": [string...] }
ValMatch ::= { "vcmp": { "cmp": Cmp, "value": Primitive | Hole } }
           | { "between": [Primitive, Primitive] }        // inclusive, canonical order (§3)
           | { "inSet": [Primitive...] }
Cmp  ::= "eq"|"neq"|"lt"|"lte"|"gt"|"gte"|"prefix"|"inSet"
Hole ::= { "hole": "<name>" }                             // Const position only; bound at fix (§6)
Const ::= Primitive | Hole | [Primitive...]               // array form only with cmp inSet
```

Parse-time validation: the profile is a **closed enumeration** — an unrecognized `op` (or any
unrecognized `policy` / `key` / `cmp` / `extract` / order / predicate tag) MUST be **rejected**,
loudly, before evaluation (§8 fail-closed rule); never ignored or best-effort. `intersect` requires
`left`/`right`. A term with `"op": "difference"` is refused; the message names `select` with `not`
as the replacement (E24). A group key `{"const": …}` is refused; the message names
`"byTargetContext"` and `"byRole"` (E25). `prefix` requires string (or hole) operands; `match`
with `cmp: inSet` requires an array const; `and`/`or` take exactly two operands; an empty `PPred`
is rejected.
`inView.term` must parse as a DSet-sort term (`"input"` | `select` | `union` | `mask`) and must
not itself contain `inView` (§3.1 stratification); `inView` is rejected inside SPEC-5 policy
predicates and inside `aliased` trust predicates.
Term strings pass through byte-honest — no parse-time normalization (ERRATA D16 / ERRATA-2
E22): a normalized term would silently change which data it matches. Authors SHOULD write terms
in NFC like all vocabulary (SPEC-5 §6); hosts wanting spelling-insensitive matching expand the
predicate (`exact(s)` → `inSet([spellings…])`) in the term builder, where the term that
evaluates stays plain enumerated data. `resolve`'s operand must be HView-sort; its View result is terminal —
no operator consumes a View.

## 10. Open Questions (L2)

- **Aggregation:** count/sum/min/max as `resolve` policies (current position) or as algebra-level operators (needed if aggregates must feed back into selection)? Leaning policy-level until a counterexample forces otherwise.
- ~~**Ad-hoc join:**~~ **Closed (2026-07-30, issue #31, E21).** Not derivable — proven (NOTE-13
  Thm 2) — and deliberately not admitted as an operator: a product-shaped instruction would break
  the §5 complexity envelope and §1's sandboxing-by-construction, which are corollaries of the
  same no-minting lemma that makes it inexpressible. Ad-hoc ×/⋈ is write-time materialization or
  one L7 derivation stratum (§6).
- **Predicate subsumption algorithm:** specify the exact decidable fragment and its complexity; needed for reactor dispatch guarantees.
- **Parameterized terms:** queries want runtime parameters ("movies with actor *X*"). `hole(name)` leaves in Const position, bound by an optional `bindings` object on `fix`; terms stay first-order and a body with holes keeps a single hash however it is later bound. Semantics pinned in ERRATA-2 E15; vectors in `vectors/l1-eval/eval-holes.json`.
- **Cost annotations:** should terms carry optional optimizer hints, or is that strictly an L4 concern?
- **Reflective dispatch:** terms containing `inView` (§3.1) currently dispatch conservatively (every ingest may change the reflected set — SPEC-4 §4.2). Narrowing this — e.g., indexing the sub-term's own select predicates so only deltas relevant to the *reflected view* re-trigger — is an optimization awaiting a workload that needs it.
- ~~**Reflective depth:**~~ **Closed (2026-07-21, issue #27).** Stratification at depth 1 is permanent, and the recursive case has two sanctioned routes selected by freshness requirement — see §3.1, "Resolving a recursive trusted set."
- **N-ary set algebra / literals (E17 Q7):** `union`/`intersect` are binary, matching one another; there are no `∅`/`all` set literals and no variadic forms. Binary composes to any arity today. A variadic spelling or explicit literals would be an additive, parse-visible extension (no `alg` bump, §8) if a consumer ever wants the ergonomics.
- **Full claims in an HView entry (§5, E27, issue #178):** an entry's `claims` map holds `author`, `pointers` and `timestamp` only. Whether it should carry the full SPEC-1 §4.1 claims map is decided again when the HView shape next changes (issue #202, the SPEC-21 proposal).
- **Per-lens child readings (§4.5, issue #23):** `reading` is fixed in the gather body, so sibling resolution Schemas over one HyperSchema necessarily share the child's reading. The escape, if a consumer ever needs it, is a `hole` in reading position bound at `fix` time (parameterization, above) — additive and shape-distinguishable. Deliberately not built until a real workload asks: a differing child reading is currently expressed as a different gather body, which is one delta.
