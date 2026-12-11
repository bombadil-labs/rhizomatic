# SPEC-21 proposal: the local algebra

Status: PROPOSAL, draft, for Myk's and stevefan's read. Nothing here is built, except the two
removals of §2. It changes SPEC-1, SPEC-2, SPEC-4, SPEC-5, SPEC-7 and SPEC-17 if adopted. Issue #202
holds the discussion. Issue #193 holds the evidence question.

Amended 2026-12-07, after a review by Gemini 4 Neon: decision D6 has a new option and a changed
recommendation, §6.1 and decision D7 are new, and §9 proposes a pause after step 4.

## 1. The rule

Myk, 2026-12-02: decomplect in ways that minimize implicit complexity before it is processed.

Applied to the algebra, the rule gives three statements.

1. An operator reads only the delta in hand.
2. A question that needs other deltas enters the program as a named input, declared in the program.
3. The algebra gathers. A Policy decides.

Today three constructs break statement 1 or 3:

- `inView` and `aliased` read the whole store from inside a predicate (SPEC-2 §3.1, SPEC-9 §4).
- `mask` decides whose negations count, one layer below the reader (SPEC-2 §4.3).
- `mask(annotate)` passes a tag that only `group` can receive.

This proposal replaces each of them. It also settles how a claim about a claim is carried, because
negation is one case of that.

## 2. Already decided and in work

- `difference` between terms is removed (#203).
- `group` with a constant key is removed (#204).
- Let-bound sets replace `inView` and `aliased`. Myk approved the shape. §3 gives the detail.
- Negation is applied by Policy. Myk set the direction. §4 gives the detail.
- A delta does not need a signature in the fundamentals. The author stays on each delta.
- `0` is not a neutral time. A member of a transaction leaves its time absent. §6 gives the detail.

## 3. Named sets

### 3.1 Shape

A program is an ordered list of named sets and one body.

```
Program ::= { sets: [SetDecl...], body: Term }
SetDecl ::= { name: string, from: Term, take: Extract }
Extract ::= field(author | id) | role(string)          // unchanged, SPEC-2 §3.1
```

A predicate refers to a set by name, in each place that takes a constant set today.

```
Cmp      ::= ... | inSet(Set<Const> | SetRef)
ValMatch ::= ... | inSet(Set<Primitive> | SetRef)
StrMatch ::= ... | inSet(Set<string> | SetRef)
SetRef   ::= { set: name }
```

- `from` is a term of sort DSet or HView. `take` extracts a set of strings from its deltas.
- A set term can use a set that an earlier line declares. It cannot use its own name or a later
  name. The parser refuses both.
- A set is computed one time for each evaluation, before the body.
- The body then contains only plain constants. Per-delta evaluation and subsumption do not change.

`inView(t, f, x)` becomes a set `{from: t, take: x}` and the predicate `match(f, inSet, {set})`.
`aliased(concept)` becomes a set over the alias claims of that concept (SPEC-9), used in a
`StrMatch`.

### 3.2 A set states its source

Today the sub-term of `inView` reads the full delta set, and the term does not say so. The fault is
that the read is implicit. The size of the read is not the fault.

Rule: `from` is a DSet term. Its `select` states which deltas the set reads. Each predicate over
the delta in hand is legal. Examples:

- The deltas that point at one entity. The entity is a constant, a hole, or the root variable.
- The deltas that assign a value under the role `bar`, on each entity.
- The deltas in a time range.
- The deltas of one author.
- Each delta that the peer holds (`input`).

Dispatch is exact in each case. The reactor tests a new delta against the predicate of the set. No
ambient dependency stays.

Cost is a different question, and the store answers it.

- A store serves a source from an index when it has one: by entity, by role and value, by author,
  by time.
- A store serves each other source by a scan.
- SPEC-17 keeps its two classes. They now state cost. They do not state what is legal.
- A store reports the class of a program before it evaluates. A host can budget or refuse a scan
  (SPEC-16).

An earlier draft refused a set with no root entity. Myk objected (2026-12-02): a set over a role, a
time range or the whole peer is an ordinary question. The draft mixed two things: a read that is
explicit, and a read that is small. Only the first is a rule of the algebra.

**Decision D1.** Who permits a scan.

- Option A: the algebra accepts each source. The store reports the cost class. The host decides.
- Option B: a program must mark a scan source with an explicit word, and the parser refuses one
  that has no mark.
- Recommendation: A. The cost class depends on the indexes of the store. A term cannot know them.

### 3.3 Order in one ingest

No reader sees a view that was computed with a stale set.

- The reactor treats each set as a materialization with its own dependencies.
- In one ingest, it refreshes the sets in declared order, then the views that use them.
- A revocation therefore binds on the next read. A lag here would be a security defect.
- This rule needs a conformance vector: revoke a grant, read in the same ingest, see the change.

### 3.4 What stays out

A trusted set whose depth is data stays out of the algebra (SPEC-2 §3.1, issue #27). A program has
a fixed number of sets. A chain of data-dependent length is a derivation (SPEC-7), as today.

The limit is now a consequence of the form. It is not a separate rule of depth 1.

## 4. Negation by Policy

### 4.1 The gather keeps claims about a delta

A delta that points at another delta is a claim about it. A negation is one kind.

`group` gets one parameter that names the kinds to carry.

```
group : (key: GroupKey, about: StrMatch | none) → DSet → HView

HVEntry ::= { id, claims, sig?, about?: [HVEntry...] }
```

- For each filed delta `d`, `about` holds each delta in the input that has a pointer with a matching
  role and the target `DeltaRef(d.id)`.
- The rule repeats for each entry in `about`. A negation of a negation is under the negation.
- The chain ends, because a `DeltaRef` is a content address (SPEC-2 §4.3).
- `about` is a required parameter. `none` is a legal value. Nothing is implicit.
- The `negated` flag of the HVEntry is removed. The `about` list replaces it.

**Decision D6.** Where `group` reads the `about` claims from.

- A negation points at a delta, not at the root. So a body such as `select(points at root)` drops
  each negation before `group` sees it.
- Option A: `group` reads `about` from the ambient set, the set that the evaluation received.
  `expand` already reads its children that way (SPEC-2 §4.5).
- Option B: `group` reads `about` from its operand. Each gather must then keep the claims itself. A
  gather that forgets shows a retracted claim as live, with no error.
- Under A, closure holds for each program and each entry has its claims
  (`evalProgram_groupHViewAmbient_about_closure_sound`).
- Under B, the Lean theorem (`evalProgram_groupHView_about_closure_sound`) proves only that the
  scoped store and the full store give the same view. Both views can omit the same retraction. The
  theorem does not show that B is safe.

Gemini 4 Neon reviewed this decision on 2026-12-07 and found two faults in option A.

- **A cut by time does not reach `about`.** SPEC-2 §3 gives time travel as a filter:
  `select(match(timestamp, lte, T), input)`. Under A, the operand holds only deltas up to `T`, and
  `group` still reads `about` from the full ambient set. A negation that was written after `T` then
  enters a view of the past.
- **A `mask` in the term does not reach `about`.** `group(k, about', mask(p, select(root, input)))`
  masks only the operand. `group` reads `about` from the ambient set, which is not masked. That is
  the failure of condition 4 in §4.3.

Both faults have one cause. Under A the read of `about` is implicit, and §3.2 names an implicit read
as the fault of `inView`.

- Option C: `about` states its source, as a named set does (§3.2).

```
group : (key: GroupKey, about: About | none) → DSet → HView
About ::= { roles: StrMatch, from: Term }        // from is a DSet term
```

- `from: input` is option A. A cut by time is
  `from: select(match(timestamp, lte, T), input)`. A push-down is `from: mask(p, input)`.
- The reactor tests a new delta against the predicate of `from`, as it does for a named set.
- The risk of C: a `from` that is too narrow hides a retraction, as option B does. The difference
  is that the term states the read. No check can find a source that is too narrow.
- A hop reads the deltas of its child in the same way (SPEC-2 §4.5). The proposal of §7.2 must give
  a hop the same rule.
- Recommendation, changed on 2026-12-07: C. The Lean proofs cover the case `from: input`. Closure for
  a general `from` is still to prove (§11).

Without `mask`, the gather is monotone: a new delta only adds to a HyperView. Two HyperViews of one
root merge by union.

### 4.2 The Policy decides

SPEC-5 gets one filter form and one entry predicate.

```
Policy    ::= ... | keep(EntryPred, Policy)
EntryPred ::= struck(by: Pred)
            | attested(role: StrMatch, by: Pred, atLeast: n)
            | and(EntryPred, EntryPred) | or(EntryPred, EntryPred) | not(EntryPred)
```

- `struck(by: p)` is true for an entry `e` when `about(e)` has a delta `n` with the role `negates`,
  `p(n)` is true, and `n` is not itself `struck(by: p)`. This is the `negated` rule of SPEC-2 §4.3,
  read from the entry and not from the set.
- `attested` counts the claims about an entry that have a matching role and pass `by`. It counts
  only a claim that is not itself struck under the negation rule of the Schema. A retracted
  attestation supports nothing.
- `struck` reads negations from the `about` list. So the gather must carry the role `negates` in
  `about`. The registry refuses a Schema that uses `struck` over a gather that does not.
- `by` can use a named set of the program. Then the trusted authors are data.

The usual reading is `keep(not(struck(by: p)), pick(...))`.

**Decision D2.** What a Schema does when it names no negation rule.

- Option A: each Schema states one `honor` rule at its top. The parser refuses a Schema without it.
- Option B: a default of `struck(by: true)`. Each negation counts unless the Schema says otherwise.
- Recommendation: A. A default is an implicit rule. A reader must say whose retraction it honors.
- The cost of A: one Schema has one negation rule. A reader that trusts different authors for two
  properties writes two Schemas. Condition 3 of §4.3 needs this limit.

### 4.3 `mask` is a push-down

`mask` stays in the algebra with one form.

```
mask : Pred → DSet → DSet        // mask(p) is today's mask(trust(p)); drop is mask(true)
```

Its meaning is defined by the Policy:

```
resolve(keep(not(struck(by: p)), P), group(k, about, D))
  = resolve(P, group(k, about', mask(p, D)))
```

where `about'` is `about` without the role `negates`.

The equation has four conditions. stevefan proved it under the first three in Lean
(`formal/Rhizomatic/LocalAlgebra.lean`, #198), and proved that it fails without conditions 1 and 3.

1. `about` carries the role `negates`. Without it, `struck` sees nothing and keeps a negated claim.
2. `P` reads only the top-level deltas of the entries, or reads `attested`. A Policy that renders a
   nested view of an expanded entry (SPEC-5 §2.1) does not meet this condition. It needs its own
   proof.
3. `attested` counts only claims that are not struck (§4.2). If it counts each claim, the two
   sides differ: `mask` removes a struck attestation from the gather, and the Policy side still
   counts it.
4. On the right side, `group` reads its `about` claims from the masked set. Under decision D6
   option A, the push-down must mask the ambient set, not only the operand. If it masks only the
   operand, the ambient set still supplies a retracted attestation, and `about'` hides its
   retraction. The Lean proof builds the right side from the masked store, so it agrees. The review
   of #198 found this condition. Under option C of D6, a term can state the condition: the right
   side is `group(k, {roles: about', from: mask(p, S)}, mask(p, D))`, where `S` is the source of
   `about` on the left side.

- A host can apply `mask(p)` in the gather when the Schema's rule is known in advance.
- A term can state `mask(p)` directly. That is the same choice, made by the author of the gather.
  The term must mask the source of `about` too. A mask of the operand alone is not the push-down:
  it fails condition 4. Under option A of D6 a term cannot mask the ambient set, so only a host can
  apply the push-down.
- `mask(annotate)` is removed. An entry with its `about` list is the general form.
- The proofs are `policy_gather_pushdown_deltaOnly` and `pushdown_attested_live_eq`. The two
  counterexamples are `pushdown_fails_when_about_omits_negates` and
  `pushdown_fails_for_raw_attested_on_struck_attestation`.
- Condition 3 needs one negation rule for the whole Schema. That supports option A of D2.

### 4.4 The cost

History stays in a HyperView unless a push-down removes it.

- A property that is replaced `k` times holds `2k + 1` deltas: `k` struck, `k` negations, 1 live.
- With `mask` pushed down, it holds 1.
- A periodic writer that replaces one record each hour gives 49 deltas for one day.
- So a materialization that serves one known Schema should use the push-down.
- A HyperView that serves several Schemas with different rules must hold the history.

The one real store that I may read has 51 deltas and almost no negations. It gives no useful
number. A measurement on a store with real history is owed before §4 is built.

### 4.5 Effects

- **Reactor.** A view over a gather with no `mask` only grows. Retraction logic stays only where a
  push-down is used.
- **Derivation.** A function reads a View that a Policy resolved, or a HyperView with `about` lists.
  The receipt hash covers the `about` lists. So a new claim about an input starts the function
  again.
  The `about` parameter is the control: a gather with `about: none` ignores opinions.
- **SPEC-17.** The closure rule holds by construction. A read of a root includes the claims about
  what it gathers. The scope of a read must close over each role in `about`, not only `negates`.
  `groupHView_scopeAbout_eq` proves that this scope gives the same HyperView as the whole store.
- **Erasure.** This proposal changes no purge rule. A gather that carries more deltas reads more. It
  deletes nothing.

## 5. Claims about claims

Three kinds, one channel. Each is an ordinary delta with a `DeltaRef` pointer.

| Kind     | Role of the pointer  | Effect                                |
| -------- | -------------------- | ------------------------------------- |
| Negation | `negates`            | A Policy can drop the target (§4.2).  |
| Evidence | `rhizomatic.attests` | A Policy can require it (`attested`). |
| Opinion  | any other role       | None, unless a Policy names the role. |

- Evidence is how a signature after the fact is carried. "I checked this signature" and "I saw
  this delta at time T" are attestations. Each is signed by its own author.
- A reader chooses whose attestations count, with the same `by` predicate as for negations.
- An unsigned delta stays legal. Its `author` is a claim. An attestation can support it.

**Decision D3 (#190).** One id, two copies, and only one copy has a signature.

- The signature is outside the hash, so both copies are the same delta.
- Recommendation: a store keeps the copy with the valid signature, in each arrival order.
- A store never drops a valid signature that it holds.

## 6. A function call returns a transaction

Today a pure derived delta has `timestamp: 0`, so that the same input gives the same id. `0` is a
value, and it is false.

Proposed:

- A function call returns zero or more members and one manifest.
- The manifest is a delta. It points at each member. It carries the time of the call and the
  signature of the derived author. It carries `rhizomatic.derived.from`, `.by` and `.under`.
- A member has no `timestamp` and no `validFrom`. The fields are absent from its claims.
- So the id of a member depends only on its content. The same result has the same id on each run.
- A reader takes the time of a member from a manifest that covers it.
- The author stays on each member. Two authors that assert the same claims make two deltas.

SPEC-1 changes: `timestamp` and `validFrom` become optional in the claims. A delta with an absent
time is valid in a read only when a covering manifest supplies the time.

**Decision D4.** Two manifests cover one member, with different times.

- Each manifest is one act of assertion. Both are true.
- Recommendation: the member is valid while one covering manifest is valid. For an order by time,
  the member takes the earliest valid manifest. A Policy that needs each act reads the manifests.

**Open, and Myk's to decide.** A member needs its manifest. If erasure removes the manifest, the
member has no time. One option purges the members with the manifest. That option widens what
erasure purges. I do not build it without Myk's word.

### 6.1 Three faults in this section

Gemini 4 Neon reviewed §6 on 2026-12-07 and found three faults. Each one holds.

1. **A time predicate cannot test a member.** §3.2 lists "the deltas in a time range" as a predicate
   over the delta in hand. A member has no `timestamp`.
2. **The validity sentence is not local.** "Valid in a read only when a covering manifest supplies
   the time" makes the validity of one delta depend on another delta. That breaks statement 1 of §1.
   It also changes SPEC-17: the scope of an anchored read must hold each covering manifest, or the
   read drops a valid member with no error.
3. **Erasure of the last manifest has no good result.** Under D4, a member survives the erasure of
   one of two manifests. After the erasure of the last one, the store holds bytes that no read
   shows, or erasure must also purge the member.

**Decision D7.** How a member gets its time and its validity.

- Option A: the sentence above stays. The validity rule of SPEC-1 §6 reads the manifests.
- Option B: the manifest is a claim about each member, and §5 already carries such a claim. The
  manifest points at each member with the role `rhizomatic.txn.member` (SPEC-1 §9).
  - A gather carries the manifests of a member in `about`, under that role.
  - A Policy decides: `keep(attested(role: "rhizomatic.txn.member", by: p), …)`. A member counts
    when a manifest that passes `p` covers it, is valid at `now` and is not struck.
  - D4 is then the ordinary rule of `attested`. A Policy that orders by time reads the earliest
    such manifest.
  - SPEC-17 does not change. The scope of a read already closes over each role in `about` (§4.5).
  - A predicate over an absent field is false. A program that selects members by time declares a
    named set over the manifests in the range, takes the member ids, and matches `id` against it.
  - The validity filter of SPEC-1 §6 has no interval to test on a member, so it passes the member.
    A Schema that reads derived data must therefore state its manifest rule. To state the rule one
    time, as `honor` does in D2, the Schema gets one more top-level rule, and the parser refuses a
    Schema that reads a delta with no time and states none.
- Recommendation: B. It keeps statement 1 of §1 and adds no rule to SPEC-17.
- Option B does not answer fault 3. After the erasure of the last manifest, no Schema with a
  manifest rule shows the member, and the store still holds it. Whether erasure also purges the
  member stays Myk's decision.
- No form of §6 is built before it has a Lean model (§11).

## 7. Schema references

### 7.1 Pinned on the wire

- Each schema reference in a stored or sent term is a content hash.
- A name resolves to a hash one time, at the boundary where a person or a host writes the term.
- A derivation receipt names the view that it read. A view has a meaning only with its exact Schema.

The reason (Myk, 2026-12-03): a schema is published as deltas. So "which schema has this name now"
is itself a view, with its own Policy. It can change, and it can be retracted.

- If the algebra read that view while it ran, the algebra would have to decide negations to learn
  which program it is. That breaks statement 3 of §1.
- So the algebra never takes a live schema. It takes a snapshot: one exact schema, named by hash.
- A host resolves a name to a snapshot before evaluation, by an ordinary Policy.
- A schema change gives a new hash. A running view does not change. The host resolves the name
  again and starts a view for the new hash.
- The chain has a fixed end. The two bootstrap schemas are constants with published hashes:
  `rhizomatic.HyperSchemaSchema` (SPEC-3 §5) and `rhizomatic.SchemaSchema` (SPEC-3 erratum S6).
  Each other schema is read through them.

This is the rule of §3 again: a question that needs other deltas is answered first and enters as a
plain value.

### 7.2 Gather and expansion apart

This part is a sketch. It needs its own round before a build.

```
HyperSchema ::= { alg, sets, gather: Term, hops: [Hop...] }
Hop         ::= { role: StrMatch, child: Hash<HyperSchema> }
```

- `gather` is flat: `select`, `mask`, `group`, at one root.
- `hops` says which pointers to follow, and with which child program. `expand` and `fix` as nested
  operators go away.
- Composition through one HyperView stays (SPEC-7 §5, "Several sources"). A child change still
  starts the root's binding.

**Decision D5.** Where the reading of a child lives.

- Today it is in the HyperSchema (`expand.reading`). Two Schemas over one gather must then agree
  about each child. SPEC-2 §4.5 names this tension.
- Recommendation: move it to the parent Schema. The Policy of a property names the Schema that
  reads its expanded targets. The gather then says nothing about reading.

## 8. What the language is after this

```
DSet operators   select, union, intersect, mask (push-down only)
HView operators  group (with about), prune
Boundary         resolve
Program          named sets, one gather, hops
```

- Each DSet operator except `mask` is monotone and reads one delta at a time.
- `mask` has a meaning that a Policy defines.
- Each program states each read that it makes. A store knows the cost before it evaluates.
- The closure lemma of #198 (`AlgebraL2.anchored_pure_term_sound`) covers each program whose sources
  are anchored. For another source, the scope of the read is the predicate of the source.

## 9. Order of work

1. The two removals (#203, #204). In review.
2. Named sets, with the same-ingest vector. `inView` and `aliased` are removed in the same step.
3. Pinned schema references (§7.1).
4. `about` on `group`, `keep` and `struck` in SPEC-5, `mask` in one form, `annotate` removed.
5. Transactions and absent time (§6), after Myk decides D7 and the erasure question, and after the
   Lean model of §6.
6. The split of §7.2, from its own proposal.

Each step is one pull request for each implementation tier, with vectors. Loam and rhizomatic-atp
move after step 4. A break in them is not counted as a cost (Myk, 2026-12-02).

Proposed after the review by Gemini 4 Neon: the algebra holds still after step 4. One consumer
moves onto it and gives the size of real history (§4.4). Steps 5 and 6 start after that.

## 10. Decisions asked

|     | Question                             | Recommendation                                     |
| --- | ------------------------------------ | -------------------------------------------------- |
| D1  | Who permits a scan source            | The store reports the cost. The host decides.      |
| D2  | A Schema with no negation rule       | Refuse it. Each Schema states `honor`.             |
| D3  | Signed and unsigned copies of one id | Keep the signed copy.                              |
| D4  | Two manifests for one member         | Valid while one is valid. Earliest time for order. |
| D5  | Where a child's reading lives        | In the parent Schema.                              |
| D6  | Where `group` reads `about` from     | A source that the term states (option C).          |
| D7  | How a member gets time and validity  | The manifest is a claim in `about`. Policy decides. |
| —   | Erasure of a manifest with members   | Myk decides. Not built before that.                |

## 11. Proofs

stevefan proved the three obligations of the first draft in `formal/Rhizomatic/LocalAlgebra.lean`
(#198, commit `505b26aa`). The build is clean on Lean v4.36.0, with no `sorry` and no added axiom.

| Obligation                                        | Theorem                                                                                           | State                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| The equation of §4.3                              | `policy_gather_pushdown_deltaOnly`, `pushdown_attested_live_eq`                                   | Proved, under the three conditions of §4.3.          |
| Monotonicity of each operator of §8 except `mask` | `evalLocalMonotone_monotone`, `filesUnder_monotone`, `buildEntry_monotone`, `pruneHView_monotone` | Proved. `maskPred_not_monotone` shows the exception. |
| Closure of a program with named sets              | `evalProgram_closure_sound`, `evalProgram_anchored_sound`                                         | Proved for DSet programs, for each stated source.    |
| Closure of `group` with a general `about` (§4.5)  | `groupHView_scopeAbout_eq`, `evalProgram_groupHViewAmbient_about_closure_sound`                   | Proved (commit `abf89323`).                          |

Two findings of that work changed this document: the rule for `attested` in §4.2, and the three
conditions in §4.3.

Still to prove:

- The rule of §3.3: in one ingest, no view is computed with a stale set.
- The time rule of §6, when it has a decided form (D7).
- Closure of `group` when `about` states a source other than `input` (D6, option C).

Credit: the simplifications of #202 items 1 to 5 are stevefan's, from the Lean work in #198. The
faults in D6 and §6.1 are from the review by Gemini 4 Neon (2026-12-07).
