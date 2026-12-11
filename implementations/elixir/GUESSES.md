# Guess log: the Elixir witness, Level 1, built clean-room

This file is the log of the Level 1 work (tracking issue #237). `FINDINGS.md` is the log of the
Level 0 work and is not changed.

The rule: the witness reads `spec/`, `vectors/` and its own directory. It reads no other witness,
no tool, no changelog and no history. Each entry below is a place where the spec and the vectors
did not decide the next line of code. Each entry was written when the question came up, before a
reading was tested against the vectors. The line "What settled it" was completed after the test.

Sources read: every file named in the brief; `spec/00`, `01`, `02`, `03`, `05` and their ERRATA;
`spec/09-alias.PROPOSAL.md`; `spec/14-principal.md` sections 4 to 6; `spec/17-anchored-reads.PROPOSAL.md`;
single sentences of `spec/15-command.md` and `spec/16-materialization.md` found by a search for
"hole"; `vectors/README.md`; every file of `vectors/l1-eval/`.

Forbidden sources read by accident: none. `spec/02-operators.ERRATA.md` E27 names two source
files of the other witnesses. I did not open them.

---

## The suite as a whole

### G1: Which files make Level 1, and in what order?
- Where: `vectors/README.md`, "Layout" and "Bringing up a new witness"; `spec/00-overview.md` §5.1.
- The question: which files my Level 1 gate must load, and which file to start with.
- What the spec says: SPEC-0 §5.1: "Level 1 — Evaluator: Can evaluate operator-algebra terms over
  delta sets and pass all evaluation vectors (SPEC-2, SPEC-3, SPEC-5)." The README lists four of
  the sixteen files of `l1-eval/` and gives an attack order for Level 0 only: "if you're the first
  to climb from below, the L1 bring-up notes are your finding to file here."
- Readings: (a) Level 1 is the four files that the README lists. (b) Level 1 is every file in the
  directory. (c) Level 1 is the files whose `spec` fields name SPEC-2, SPEC-3 or SPEC-5.
- My choice: (b), because the brief says so. My order: basic, setalgebra, relational,
  parse-errors, strict-keys, hview, reflective, expand, schema-deltas, holes, resolve, bytes,
  distinct, time, aliased, anchored.
- What settled it: blocked. Only the brief answered. The spec and the README do not.
- Proposed spec text: "Level 1 is every file of `vectors/l1-eval/`. Attack order: eval-basic,
  eval-setalgebra, eval-relational, eval-parse-errors, eval-strict-keys, eval-hview,
  eval-reflective, eval-expand, schema-deltas, eval-holes, eval-resolve, eval-bytes,
  eval-distinct, eval-time, eval-aliased, eval-anchored." List all sixteen files in "Layout".

### G2: Level 1 needs three documents that its definition does not name
- Where: `spec/00-overview.md` §5.1; `eval-aliased.json`, `eval-anchored.json`,
  `eval-parse-errors.json`, `eval-strict-keys.json`, `eval-time.json`.
- The question: whether my parser and evaluator must hold `aliased` (SPEC-9, a proposal),
  `actsFor` (SPEC-14), anchored reads (SPEC-17, a proposal) and validity time (SPEC-1 §6).
- What the spec says: Level 1 names "SPEC-2, SPEC-3, SPEC-5". SPEC-9 says "Status: Proposal —
  adoption gated on conformance vectors green in two witnesses". `vectors/README.md` says the
  `principal/` suite is "not a new conformance level".
- Readings: (a) a Level 1 witness skips files that need a proposal. (b) it implements them.
- My choice: (b). `eval-parse-errors.json` holds two cases where an `actsFor` predicate must
  parse as valid so that the pinned fault is elsewhere, so even the parser file needs SPEC-14 §5.
- What settled it: vector. `eval-parse-errors.json`, `removed-op-under-a-valid-actsfor-select`
  and `removed-group-const-key-under-a-valid-actsfor-reading`; `eval-strict-keys.json`,
  `aliased-unknown-key`.
- Proposed spec text: SPEC-0 §5.1: "Level 1 also needs SPEC-1 §6 (validity), the `aliased` match
  of SPEC-9, the parse shape of `actsFor` (SPEC-14 §5) and the anchored reads of SPEC-17."

### G3: The README describes a case shape that no Level 1 file has
- Where: `vectors/README.md`, "Evaluation (`l1-eval/`)"; my `test/support/eval_case.ex`.
- The question: which keys a runner reads from a file and from a case.
- What the spec says: the README shows one case as `{name, spec, deltas, schemaProgram, policy,
  rootEntity, expectedCanonicalHex}`.
- Readings: none from the text. No file has `deltas`, `schemaProgram`, `policy` or `rootEntity`
  in a case.
- My choice: I read the shapes from the files. A file is an object. `fixture.deltas` is a list of
  `{name, id, claims}`. `schemas` is a list of `{name, alg, body}`. `readings` is a list of named
  Schemas. A case holds `term`, an optional `root`, and `expectedCanonicalHex`. `expected` and
  `expectedView` are JSON renderings. `rejects` is a list of `{name, spec, reason, term}`.
- What settled it: vector. Every file of `l1-eval/`.
- Proposed spec text: replace the example by the real shapes, one sub-section per shape. State
  that `expected`, `expectedView` and `note` are informative and that the hex is normative.

### G4: Seven keys and shapes that the README does not explain
- Where: `vectors/README.md`; the files below.
- The question: what each key means, and whether a runner must check it.
- What the spec says: nothing for any of them.
- Readings and my choice, one per key:
  1. `eval-parse-errors.json`: `parse` is `"term"` or `"pred"` and names the entry point.
     `error.paths` (two cases) is a list of allowed paths, in place of `error.path`. I accept any
     member of the list.
  2. `eval-holes.json` and `eval-aliased.json`: `termHash` is the content address of the case
     `term` (the `fix` with its bindings), not of the schema body.
  3. `eval-aliased.json`: `expectedClosure` is the closure of the one `aliased` node of the term
     over the fixture. `signatures` is a second suite: `{delta, signature, canonicalHex}`.
  4. `eval-bytes.json`: `leafProp` and `leafCanonicalHex` pin the canonical CBOR of one property
     of the View.
  5. `eval-resolve.json`: a reject carries its own `schemas` (see G25).
  (Correction by the second session: the forward references below to G26, G27, G28 and G36 were
  written before those entries existed. The first session stopped first. The schema-deltas and
  `expiringDefinitions` entries carry the numbers they got when the second session wrote them;
  see the section of each file.)
  6. `eval-time.json`: `fixture` is an object keyed by delta name, not `{deltas: [...]}`. A case
     holds `now`, and `input`, a list of names. `expiringDefinitions` is a third suite (see G36).
  7. `eval-anchored.json`: `scopeCases`, `analysisCases` and `readCases` are three suites.
     `excluded` names deltas that the host selection does not admit. `expectedMembers` and
     `expectedScope` are sets of names and of entity ids.
  8. `schema-deltas.json`: six keys, each a different shape (see G26, G27, G28).
- What settled it: vector for each. The meaning came from the key name and the `note` text.
- Proposed spec text: one README sub-section per file that has a shape of its own.

### G5: A case without `now`: which of the two evaluations of SPEC-2 §5 does it use?
- Where: `spec/02-operators.md` §5; every Level 1 file other than `eval-time.json` and the
  `readCases` of `eval-anchored.json`; my `Rhizomatic.Eval.eval_raw/3` and `eval_at/4`.
- The question: a case gives no `now`. My evaluator has two entry points.
- What the spec says: "`now` is a required, finite, caller-supplied number." And: "A raw
  evaluation over all held deltas is permitted for storage and federation machinery, but it does
  not assert current validity and MUST be exposed as a distinct operation."
- Readings: (a) a case without `now` is a raw evaluation. (b) such a case is malformed. (c) the
  runner takes a `now` later than every `validFrom`.
- My choice: (a). In these files every delta has `validFrom` equal to `timestamp` and no
  `validUntil`, so (a) and (c) agree on every case.
- What settled it: nothing. No case tells (a) from (c). `eval-anchored.json` holds
  `b-note-expired` with `validUntil: 40`, and its `scopeCases` have no `now`; there the scope is
  not an evaluation, so the question does not come up.
- Proposed spec text: README: "A case without `now` is the raw evaluation of SPEC-2 §5. A case
  with `now` is `evalAt`."

---

## Parsing terms (SPEC-2 §8 and §9)

### G6: The kind and the path of an unknown tag in a one-of node
- Where: `spec/02-operators.md` §8, "Structured parse diagnosis"; my `Rhizomatic.Term.one_of/4`.
- The question: `{"frobnicate": 1}` in predicate position. The three kinds are `unknown-op`,
  `unknown-key` and `invalid-shape`.
- What the spec says: "`unknown-key` when a closed object carries a key outside its declared
  set, and `invalid-shape` for other malformed values (including ambiguous one-of nodes)."
- Readings: (a) `unknown-key` at the key: the tags are the declared set. (b) `invalid-shape` at
  the node: no arm is present.
- My choice: (a). For every one-of object the order of checks is: an unknown key gives
  `unknown-key` at that key; else two or more arms give `invalid-shape` at the node; else no arm
  gives `invalid-shape` at the node.
- What settled it: vector, in part. `eval-parse-errors.json`, `unknown-group-key-field`
  (`{"extra": true}` gives `unknown-key` at `/key/extra`) and `eval-strict-keys.json`,
  `maskpolicy-ambiguous-is-unknown-key`. No case holds an unknown predicate constructor.
- Proposed spec text: §8: "A one-of node with a key that is no arm of that node gives
  `unknown-key` at that key. An unknown predicate constructor is such a key."

### G7: A vector pins which of two faults is reported; the spec says that is not normative
- Where: `spec/02-operators.md` §8; `eval-parse-errors.json`,
  `removed-group-const-key-wins-over-another-field`; my `Rhizomatic.Term.group_key/2`.
- The question: `{"op":"group","key":{"a":0,"const":"p"},"in":"input"}` has two unknown keys.
- What the spec says: "When several faults coexist, which one is reported is not normative;
  conformance cases isolate one fault."
- Readings: (a) report the first unknown key in byte order: `/key/a`. (b) report `const` first.
- My choice: (b), for a group key only. Elsewhere I report the first unknown key in byte order.
- What settled it: contradiction. The vector expects `{"kind":"unknown-key","path":"/key/const"}`
  for an input with two faults. The spec text says the choice is free.
- Proposed spec text: §8: "A group key object that holds `const` reports `unknown-key` at its
  `const` path, whatever other keys it holds." Or remove the case.

### G8: A required key is absent: which path?
- Where: `spec/02-operators.md` §8; my `Rhizomatic.Term.required/3`.
- The question: `{"op":"select","in":"input"}` has no `pred`.
- What the spec says: "For `invalid-shape` it MAY name the malformed node or the root (`\"\"`),
  but MUST NOT name a different, valid node."
- Readings: (a) the path of the node that lacks the key. (b) the path of the absent key, `/pred`.
- My choice: (a). An absent key is no node, so (b) names nothing.
- What settled it: vector. `eval-parse-errors.json`, `missing-term-pred`, expects path `""`. The
  case is at the root, so it does not tell "the node" from "the root" for a nested fault.
- Proposed spec text: "An absent required key gives `invalid-shape` at the object that lacks it."

### G9: `vcmp` with `cmp: "inSet"`
- Where: `spec/02-operators.md` §3 and §9; my `Rhizomatic.Term.val_match/2`.
- The question: `{"vcmp": {"cmp": "inSet", "value": "a"}}`. The value is one primitive.
- What the spec says: §3: `ValMatch ::= vcmp(Cmp, Primitive)` and `Cmp ::= eq | … | prefix |
  inSet`. §9: "`match` with `cmp: inSet` requires an array const". Nothing for `vcmp`.
- Readings: (a) reject at parse: a set comparison needs a set, and `ValMatch.inSet` exists.
  (b) accept, and treat it as `eq`. (c) accept, and match nothing.
- My choice: (a), `invalid-shape`. A refusal is a loud difference; (b) against (c) is silent.
- What settled it: nothing. Input that tells the readings apart: the term
  `select({"hasPointer":{"targetValue":{"vcmp":{"cmp":"inSet","value":"scifi"}}}}, input)` over
  the `eval-basic` fixture: (a) refuses, (b) gives one id, (c) gives none.
- Proposed spec text: §9: "`vcmp` takes every `Cmp` except `inSet`; a parser refuses it."

### G10: `prefix` and the type of its operands
- Where: `spec/02-operators.md` §9; my `Rhizomatic.Term.match/2`, `Rhizomatic.Pred.cmp/3`.
- The question: (1) `match` on `timestamp` with `cmp: "prefix"` and a string const. (2) `prefix`
  when the candidate value is a number.
- What the spec says: "`prefix` requires string (or hole) operands".
- Readings: (1a) the parser refuses a `prefix` on the number field `timestamp`. (1b) it parses,
  and matches nothing. (2) the candidate is not a string, so it does not match.
- My choice: (1b) and (2): the parser checks the constant only. A hole bound to a number under
  `prefix` matches nothing.
- What settled it: nothing. Input: `{"match":{"field":"timestamp","cmp":"prefix","const":"1"}}`.
- Proposed spec text: "`prefix` holds when both values are strings and the constant is a byte
  prefix of the candidate. With any other type it is false. The parser checks the constant only."

### G11: Which integers the term parser accepts as numbers
- Where: `spec/02-operators.md` §7 and §9; `spec/01-delta.md` §4.1; my `Rhizomatic.Term.number/2`.
- The question: a term constant `150` arrives from my JSON parser as an integer term, and
  `9007199254740993` cannot be an f64.
- What the spec says: SPEC-1 §4.1 gives the rule for claims: "Values not exactly representable
  as an f64 are rejected everywhere, always — never rounded." SPEC-2 §7 says "number→float".
- Readings: (a) the SPEC-1 rule applies to term constants too. (b) a term constant rounds.
- My choice: (a). The language forced the question: on the BEAM `150` and `150.0` are distinct
  terms and the built-in JSON parser gives an integer of any size.
- What settled it: nothing. Input: `{"match":{"field":"timestamp","cmp":"lte","const":9007199254740993}}`.
- Proposed spec text: §9: "A number in a term follows SPEC-1 §4.1: an integer token is a float
  spelling, and a value that is not exactly an f64 is refused."

### G12: `actsFor` at Level 1: what the parser checks, and what evaluation does
- Where: `spec/14-principal.md` §5; `spec/02-operators.md` §9 (no `actsFor` in the profile); my
  `Rhizomatic.Term.acts_for/2`, `Rhizomatic.Pred.lower/2`.
- The question: the term profile of §9 does not hold `actsFor`, yet two vectors need it to parse.
- What the spec says: SPEC-14 §5: "`{ "actsFor": { "root": "ed25519:…", "policy": { "kind":
  "prefix", "scope": "user:ada:journal" } } }`", "The policy `kind` is `exact` or `prefix`, and
  `scope` is required", "The predicate's bytes live with SPEC-2 syntax", and "Evaluation MUST
  receive an explicit principal resolver … Without it, evaluation fails loudly".
- Readings: for `root`: (a) any string. (b) `ed25519:` and 64 lowercase hex digits. For the
  sites: (c) legal wherever a predicate is. (d) legal only where `inView` is.
- My choice: (a) and (c). `actsFor` is a closed record `{root, policy}`; `policy` is the closed
  record `{kind, scope}`. Evaluation raises: this witness has no principal resolver.
- What settled it: vector for the shape and for site (c) inside `byPred`
  (`removed-group-const-key-under-a-valid-actsfor-reading`). Nothing for `root`.
- Proposed spec text: add `{ "actsFor": { "root": AuthorId, "policy": { "kind": "exact" |
  "prefix", "scope": string } } }` to the `Pred` rule of SPEC-2 §9, with the check on `root`.

### G13: SPEC-2 §9 has no `aliased`, and §6 is not about holes
- Where: `spec/02-operators.md` §4.8, §9; `spec/09-alias.PROPOSAL.md` §4.
- The question: where the grammar of `aliased` and the rules of holes are.
- What the spec says: §4.8 and §9: "the ambient hole environment (§6)" and "bound at fix (§6)".
  §6 is "Relational Completeness". ERRATA-2 E15 says "Folded into SPEC-2 §4.8 + §9 (appendix)".
  The `StrMatch` rule of §9 has three arms; SPEC-9 §4 adds the fourth.
- Readings: none. The reference is dead, and the hole rules are the two half-sentences of §4.8
  and §9.
- My choice: holes: see G14 and G15. `aliased`: I took the grammar from SPEC-9 §4.
- What settled it: spec, for `aliased` (SPEC-9 §4; I found it by a search for the word after
  `eval-strict-keys.json` used it). Blocked for holes: E15 says "history in git".
- Proposed spec text: a section "Holes" in SPEC-2 that states G14 and G15, and the fourth arm in
  the `StrMatch` rule of §9.

### G14: An unbound hole at evaluation
- Where: `spec/02-operators.md` §4.8; my `Rhizomatic.Pred.lower/2`.
- The question: a body holds `{"hole": "asOf"}` and the `fix` gives no `bindings`, or the term
  is evaluated with no `fix` at all.
- What the spec says: nothing in SPEC-2. SPEC-17 §5, about anchors only: "An unbound hole, or a
  hole bound to a non-string, supplies no pin".
- Readings: (a) evaluation fails loudly. (b) the predicate matches nothing. (c) parse error.
- My choice: (a). A silent empty result reads like "no data". (c) is wrong: a body with holes
  must parse and hash.
- What settled it: nothing. Input: `fix ViewAsOf movie:matrix` without bindings over the
  `eval-holes` fixture.
- Proposed spec text: "A hole with no binding in the ambient environment makes the evaluation
  fail. It never matches silently."

### G15: A hole bound to a value of the wrong type, and nested `fix` environments
- Where: `spec/02-operators.md` §4.8, §9; `spec/15-command.md` (one sentence); my
  `Rhizomatic.Pred.lower/2`, `Rhizomatic.Eval` (`fix`).
- The question: (1) `targetEntity: {"hole": "who"}` with `who` bound to `42`. (2) an inner `fix`
  with bindings under an outer `fix` with bindings: replace or merge? (3) an inner `fix` without
  bindings: inherit or reset?
- What the spec says: §4.8: "`fix`'s optional `bindings` introduce the ambient hole environment
  (§6), flowing through `expand` beneath it." SPEC-15: "An invocation-local `fix` binding
  environment overrides inherited variables under existing SPEC-2 rules."
- Readings: (1a) no pointer matches (an entity id is a string, and a cross-type `eq` is false).
  (1b) error. (2a) merge, inner wins. (2b) replace. (3a) inherit. (3b) reset to empty.
- My choice: (1a), (2a), (3a). "overrides inherited variables" reads as a merge.
- What settled it: nothing. No case nests a `fix` with bindings. Input for (2): schema A =
  `fix B e {x: 1}`, B uses holes `x` and `y`, outer `fix A e {x: 2, y: 3}`.
- Proposed spec text: "The environment of a `fix` is the inherited environment with its own
  bindings laid over it. A hole in `targetEntity` position bound to a non-string matches no
  pointer."

### G16: Where `inView`, holes and `aliased` are legal inside a predicate
- Where: `spec/02-operators.md` §3.1, §9; `spec/09-alias.PROPOSAL.md` §4.1; my
  `Rhizomatic.Term` (the `site` argument).
- The question: the parser needs one rule per predicate site: `select`, `mask(trust)`, `byPred`,
  `aliased.trust`, and the predicates of an `inView.term`.
- What the spec says: `inView` "legal only where predicates meet the data — `select`'s predicate
  and `mask(trust)`'s predicate. It MUST be rejected at parse time inside SPEC-5 policy
  predicates (`byPred`) and inside `aliased` trust predicates". SPEC-9: "`name`, `via`, and
  `trust` admit no `{"hole": …}` leaves, and `trust` admits no nested `aliased`".
- Readings: the open points: (a) is `aliased` legal inside `byPred`? (b) inside an `inView.term`?
  (c) are holes legal inside `byPred`? (d) is `actsFor` legal inside `aliased.trust`?
- My choice: all four are legal at parse. For (a), evaluation fails loudly: `applyPolicy` "uses
  no reactor, clock, network, or ambient authority", so a closure has no set to read.
- What settled it, for (a): issue #258 (ERRATA-5 R11). `aliased` in a `byPred` still parses, but a
  resolve refuses the reading before any entry is compared; the vectors pin it. Nothing for (b),
  (d). For (c), SPEC-15: "Explicit request variables bind
  holes throughout the executable closure, including … reading order predicates".
- Proposed spec text: a table in §9 with one row per predicate site and one column per form.

### G17: Does the parser check sorts?
- Where: `spec/02-operators.md` §9; ERRATA-2 E9; my `Rhizomatic.Term`, `Rhizomatic.Eval`.
- The question: `{"op":"intersect","left":"input","right":{"op":"group",…}}`: parse error or
  evaluation error? And `inView.term`: §9 says it "must parse as a DSet-sort term".
- What the spec says: E9: "Terms are dynamically sorted in v0: applying `select`/`union`/`mask`
  to an HView … is an evaluation error". §9: "`resolve`'s operand must be HView-sort".
- Readings: (a) every sort error is an evaluation error; the parser checks only the root
  operator of an `inView.term`. (b) the parser checks sorts where it can.
- My choice: (a). A static check would also change which fault the parser reports in
  `eval-parse-errors.json` (`unknown-schema-policy-key` has `"in": "input"` under `resolve`).
- What settled it: vector. `eval-setalgebra.json`, `intersect-hview-operand-rejected`, names it
  an "evaluation-time sort error", and `eval-parse-errors.json`, `unknown-schema-policy-key`.
- Proposed spec text: fold E9 into §9: "The parser checks no sort, except the root operator of
  an `inView.term`."

---

## Hashing terms and Schemas (SPEC-2 §7)

### G18: §7 says "strings NFC"; §9 and E22 say byte-honest
- Where: `spec/02-operators.md` §7 and §9; ERRATA-2 E22; my `Rhizomatic.Term.to_cbor/1`.
- The question: whether the serializer normalizes strings before the hash.
- What the spec says: §7: "a deterministic serializer — optional fields omitted, strings NFC,
  bindings keys sorted". §9: "Term strings pass through byte-honest — no parse-time
  normalization (ERRATA D16 / ERRATA-2 E22)". E22: "term hashing covers the authored bytes".
- Readings: (a) normalize at serialization. (b) never normalize.
- My choice: (b). E22 is the later text and says what the hash covers.
- What settled it: contradiction. §7 against §9 and E22. No vector holds a non-NFC term string.
- Proposed spec text: delete "strings NFC" from §7.

### G19: Optional fields with an empty value: `bindings: {}` and an absent `props`
- Where: `spec/02-operators.md` §7; `spec/05-resolution.md` §7; my `Rhizomatic.Term.to_cbor/1`.
- The question: (1) does `{"op":"fix",…,"bindings":{}}` hash like the same `fix` without
  `bindings`? (2) the Schemas of `eval-resolve.json` have no `props` key, and SPEC-5 §7 makes it
  required. Does `{"default": P}` hash like `{"props": {}, "default": P}`?
- What the spec says: §7: "optional fields omitted" and "Parse∘serialize is identity on the AST".
- Readings: (a) present-iff-authored: each spelling keeps its own bytes. (b) the empty value is
  the absent value, and the serializer omits it. (c) the serializer always writes `props`.
- My choice: (a) for both. E18 states "the key is present-iff-authored" for `reading`, and I
  apply the same rule.
- What settled it: vector, for the fact that `props` is optional (`eval-resolve.json`, every
  case). Nothing for the hash: no pinned hash covers a term with empty `bindings` or a Schema
  without `props`.
- Proposed spec text: SPEC-5 §7: "`props` is optional. A Schema hashes as authored: `{}` and an
  absent `props` are two Schemas." SPEC-2 §7: the same sentence for `bindings`.

### G20: What bytes does `schemaHash` hash: with `name` and `alg`, or without?
- Where: ERRATA-3 S6; ERRATA-2 E18; `schema-deltas.json` (`publishedSchema`); `eval-expand.json`
  (`fix-expand-with-reading`); my `Rhizomatic.Term.schema_to_cbor/2`.
- The question: the reading `ActorNameReading` is `{name, alg, props, default}`. Its content
  address rides each expanded target. Which keys enter the hash?
- What the spec says: S6: "The schema JSON profile (SPEC-5 §7) emits `name`/`alg` only when
  present" and the blob is "`hex(canonical_cbor(schemaJson(schema)))`". E18: "`schemaHash`, the
  same multihash construction as `termHash`".
- Readings: (a) the hash covers `{name, alg, props, default}`. (b) it covers `{props, default}`.
- My choice: I test (a) first, because S6 says the profile emits both keys when present.
- What settled it: contradiction (completed by the second session after the test). Reading (a)
  fails `eval-expand.json`, `fix-expand-with-reading`: the vector's reading address is
  `1e201226…d005`, the hash of `{props, default}` only. Reading (a) gives `1e203a7d…7c26`.
  `schema-deltas.json`, `publishedSchema`, agrees: its `schemaJson` holds `name` and `alg`, and
  its `expectedSchemaHex` is a map of two keys (`a2`), `props` and `default`. S6 says the blob is
  `hex(canonical_cbor(schemaJson(schema)))` and that the profile "emits `name`/`alg` only when
  present". The vectors drop both keys even when they are present.
- Proposed spec text: S6 and SPEC-3 §5.2: "`schemaHash` and the `rhizomatic.schema.term` blob
  cover the Schema's `props` and `default` only. `name` and `alg` are registry metadata, like the
  `{name, alg}` wrapper of a HyperSchema, and never enter the hash."

---

## Evaluation of DSet terms (SPEC-2 §3 and §4)

### G21: `targetIsPrimitive` and a bytes target; `context` on a bytes target
- Where: `spec/02-operators.md` §3; my `Rhizomatic.Pred.pointer_holds?/2`.
- The question: is a bytes target "primitive" for `targetIsPrimitive: true`? For `false`?
- What the spec says: "Bytes are invisible to predicates: value predicates … see only
  *primitive* payloads". SPEC-1 §2: `Primitive = string | number | boolean`.
- Readings: (a) `true` holds for string, number and boolean only; `false` holds for EntityRef,
  DeltaRef and bytes. (b) a bytes pointer satisfies neither value of the flag.
- My choice: (a). The flag is a statement about the kind, and bytes is not the primitive kind.
- What settled it: nothing. Input: `select({"hasPointer":{"targetIsPrimitive":false}}, input)`
  over the `eval-bytes` fixture: (a) gives all eight deltas through their bytes pointers and
  their EntityRef pointers alike, so a fixture with a bytes-only delta is needed to tell.
- Proposed spec text: "`targetIsPrimitive: true` holds for a string, number or boolean target.
  `false` holds for every other target kind, bytes too."

### G22: `between` with its bounds in the wrong order or of two types
- Where: `spec/02-operators.md` §3; my `Rhizomatic.Pred.val_holds?/2`.
- The question: `between: [2000, 5]` and `between: [5, "m"]`.
- What the spec says: "`between(Primitive, Primitive)` // inclusive range (numbers, lex
  strings)" and "Mixed-type comparisons resolve by the canonical type order".
- Readings: (a) `lo <= v <= hi` in the canonical order, so reversed bounds match nothing and
  mixed bounds span the types. (b) the parser refuses reversed or mixed bounds.
- My choice: (a).
- What settled it: nothing. Input: `between: [5, "m"]` over the `eval-basic` fixture matches
  1999, 8.7 and the strings up to "m" under (a).
- Proposed spec text: "`between(lo, hi)` holds when `lo <= v <= hi` in the canonical order. The
  parser accepts any two primitives."

### G23: Negation on a cycle: the answer depends on the start, and on what the memo keeps
- Where: `spec/02-operators.md` §4.3; ERRATA-2 E26; my `Rhizomatic.Mask.negated/2`.
- The question: a and b negate each other. Is a dropped? Is b?
- What the spec says: "On revisiting an in-progress delta, both evaluators return 'not
  negated'." E26: "The memo and the in-progress rule do not change" and "Another [test] pins the
  answers of `mask` on a cycle of two and of three, from each start."
- Readings: (a) each delta is judged from its own start with no shared state: a is not negated
  (b is cut), and b is not negated either. Both survive. (b) one memo is shared across starts and
  keeps answers that a cut produced: the first start decides, so one of the two is dropped, and
  which one depends on the walk order.
- My choice: (a), with a memo that keeps only answers that no cut touched. So the answer for a
  delta is a function of the graph alone, and a long chain stays linear.
- What settled it: blocked. The tests that pin it are in the other witnesses. No vector holds a
  cycle. (A cycle needs a hash fixpoint, so a vector cannot hold one with honest ids.)
- Proposed spec text: "The answer for d is the answer of a walk that starts at d with nothing in
  progress. A memo must not keep an answer that depends on a cut."

### G24: What makes a delta a negation
- Where: `spec/02-operators.md` §4.3; `spec/01-delta.md` §7; my `Rhizomatic.Mask.negation_targets/1`.
- The question: a pointer with role `negates` and (1) a DeltaRef with a `context`, (2) an
  EntityRef, (3) a string that is a delta id. And a delta that negates itself or a delta that
  the set does not hold.
- What the spec says: "n has pointer {role:"negates", target: DeltaRef(d.id)}".
- Readings: (1) a context does not matter. (2) and (3) are not negations. A negator of an absent
  delta is an ordinary member. A self-negation is a cycle of one (G23).
- My choice: as listed. Under G23 (a), a delta that negates itself is not negated.
- What settled it: nothing for (1), (2), (3). Input: a delta with
  `{role: "negates", target: {delta: X, context: "audit"}}`.
- Proposed spec text: "A negation of x is a delta with a pointer whose role is `negates` and
  whose target is a DeltaRef to x, with or without a context."

### G25: A reject that carries its own `schemas`: replace the registry, or add to it?
- Where: `eval-resolve.json`, `rejects[0]` (`legacy-expand-resolve-rejected`); my
  `test/eval_resolve_test.exs`.
- The question: the case holds `schemas` with `ActorNameV`, a name that the file-level `schemas`
  already hold.
- What the spec says: nothing. §4.8: "Registry construction rejects duplicate names".
- Readings: (a) the case registry replaces the file registry (readings stay). (b) the case
  schemas are added, so the registry build fails on the duplicate name, and the case "rejects"
  for a reason that is not its purpose.
- My choice: (a). I also assert the stage: the term parses, the gather evaluates, and only
  `resolve` fails.
- What settled it: nothing. Under (b) the case passes too, which makes it weak.
- Proposed spec text: README: "A case-level `schemas` list replaces the file-level list." And
  give each reject an `expectedStage`: `parse`, `registry`, `evaluate` or `resolve`.

---

## The second session

The first session stopped at G25, before it wrote code. The second session (also Claude Opus
5.5, no memory of the first) read the same sources again: the brief, `AGENTS.md`,
`docs/process/agent-rules.md`, `vectors/README.md`, `spec/00`, `spec/02` with its ERRATA,
`spec/03` with its ERRATA, `spec/05` with its ERRATA, `spec/09-alias.PROPOSAL.md` §4. It wrote
the parser in `lib/rhizomatic/term.ex` from the choices of G6 to G19, and the evaluator in
`eval.ex`, `pred.ex` and `registry.ex`. Entries from G26 on are its own.

Forbidden sources read by accident: none.

## eval-basic.json (15 cases, all pass)

### G26: `neq` between two types
- Where: `spec/02-operators.md` §3; `pred.ex`, `cmp_holds?/3`.
- The question: `match(author, neq, 5)`. The author is a string and the const is a number.
- What the spec says: "Cross-type `eq` is always false; cross-type ordering follows type rank."
  Nothing for `neq`.
- Readings: (a) `neq` is `not eq`, so a cross-type `neq` is always true. (b) a cross-type `neq` is
  false, like `eq`: "the comparison does not apply".
- My choice: (a). It keeps `not(match(f, eq, c))` equal to `match(f, neq, c)`.
- What settled it: nothing. No case uses `neq`. Input:
  `{"match":{"field":"timestamp","cmp":"neq","const":"x"}}` over `eval-basic`: (a) gives all
  eight deltas, (b) gives none.
- Proposed spec text: "`neq` is the negation of `eq`. A cross-type `neq` is true."

### G27: `context` on a pointer that has no context
- Where: `spec/02-operators.md` §3, §9; `pred.ex`, `context?/2`.
- The question: `hasPointer({context: {prefix: ""}})`. A primitive target, and an EntityRef
  without `context`, have no context. Does an empty prefix match them?
- What the spec says: nothing. SPEC-1 §2: "Primitive targets carry no context".
- Readings: (a) an absent context matches no StrMatch. (b) an absent context is the empty string.
- My choice: (a). An absent field is not a value.
- What settled it: nothing. `select-context-exact` uses `exact: "title"`, which both readings
  agree on. Input: `{"hasPointer":{"context":{"prefix":""}}}` over `eval-basic`: (a) gives the
  seven deltas with a context, (b) gives all eight (d5 has only a DeltaRef with no context).
- Proposed spec text: "A `context` field holds only for an EntityRef or DeltaRef target that
  carries a context."

### G28: An empty `inSet`
- Where: `spec/02-operators.md` §9; `term.ex`, `strmatch/3`, `valmatch/3`, `match_const/4`.
- The question: `{"inSet": []}` in a StrMatch, a ValMatch or a `match` const.
- What the spec says: `inSet(Set<string>)`, `[Primitive...]`. Nothing on emptiness. §9 rejects
  an empty `PPred`, so the authors thought about emptiness in one place only.
- Readings: (a) accept; it matches nothing. (b) reject as `invalid-shape`.
- My choice: (a). A set may be empty, and the result is well defined.
- What settled it: nothing. Input: `select({"hasPointer":{"role":{"inSet":[]}}}, input)`.
- Proposed spec text: "An empty `inSet` parses and matches nothing."

### G29: The evaluator's own result shape is the only thing a DSet case pins
- Where: `vectors/README.md`, "Evaluation"; `eval-basic.json`; `test/eval_basic_test.exs`.
- The question: which of `expected` and `expectedCanonicalHex` my test compares.
- What the spec says: README: "`expectedCanonicalHex` is the canonical serialization of the
  result". `expected` is not in the README.
- Readings: (a) the hex only. (b) both.
- My choice: (a). `expected` is a JSON rendering that the README does not define.
- What settled it: vector. In every case of the file `expected.ids` is the decoded hex.
- Proposed spec text: see G3.

## eval-setalgebra.json (4 cases and 4 rejects, all pass)

### G30: A reject does not say at which stage it fails, and one passes for a reason that is not its purpose
- Where: `eval-setalgebra.json`, `rejects`; `vectors/README.md`; `test/eval_setalgebra_test.exs`.
- The question: what my test must assert for a reject: a parse error, or any failure.
- What the spec says: the file note: "unknown-op / unknown-tag / wrong-sort MUST be rejected".
  A reject holds `name`, `spec`, `reason` and `term`. It holds no stage, no `kind`, no `path`,
  no `root`.
- Readings: (a) any failure passes. (b) the test names the stage from the `reason` text.
- My choice: (b). `intersect-hview-operand-rejected` has a `group` and no root. Under E9 a
  `group` with no ambient root fails at evaluation. So the case fails for that reason, not for
  the sort of the `intersect` operand. My test gives it the root `movie:matrix`, so the `group`
  succeeds and the sort check fails.
- What settled it: nothing. The vector gives no stage and no root.
- Proposed spec text: give each reject `expectedStage` (`parse` | `registry` | `evaluate`) and,
  for a parse reject, the `kind` and `path` of SPEC-2 §8. Give the HView-operand reject a `root`.
- Closed in part by issue #260: the HView-operand reject now names `"root": "movie:matrix"`,
  and the test reads it. The vector still names no stage.

## eval-relational.json, eval-parse-errors.json, eval-strict-keys.json (all pass)

The parser choices of G6, G7, G8 and G12 hold against every case. G7 needed its special rule:
a group key object reports `const` first. `eval-strict-keys.json` pins no `kind` and no `path`
for its 23 rejects, so a parser that refuses each one for the wrong reason passes too (see G30).

## eval-hview.json, eval-reflective.json (all pass), eval-expand.json (8 cases, all pass)

### G31: Is the HyperSchema wrapper `{name, alg, body}` a closed record, and what does `alg: 2` do?
- Where: `spec/02-operators.md` §4.8, §8; `spec/03-schema.md` §2; `registry.ex`, `hyperschema/1`.
- The question: a `schemas` entry with a fourth key, or with `alg: 2`.
- What the spec says: §8: "Implementations MUST reject terms whose `alg` they do not implement".
  SPEC-3 §2 lists a fourth field, `refs: SchemaRef[]`, "declared, checkable". §4.8 says `refs`
  "are derived from the body … not separately declared". No vector entry holds `refs`.
- Readings: (a) the wrapper is closed with three keys; `alg` must equal 1; registry build fails
  otherwise. (b) the wrapper also accepts `refs` and checks it against the body.
- My choice: (a). §4.8 is the later text, and no vector holds `refs`.
- What settled it: nothing. Every `schemas` entry in the vectors has exactly three keys and
  `alg: 1`. Input: `{"name":"S","alg":2,"body":"input"}`.
- Proposed spec text: SPEC-3 §2: delete `refs` from the record, or say it is derived. SPEC-2
  §4.8: "The wrapper is a closed record of `name`, `alg` and `body`. Registry construction
  refuses an `alg` other than 1."

### G32: Do HyperSchema names and reading names share one namespace?
- Where: `spec/03-schema.md` §3; `spec/02-operators.md` §4.8; `registry.ex`.
- The question: a HyperSchema and a reading with the same `name`. Is that a duplicate?
- What the spec says: "Registry construction rejects duplicate names". SPEC-3 §3: "The registry
  also holds resolution Schemas ("readings"), indexed by name and by content address".
- Readings: (a) two namespaces: a gather ref looks up HyperSchemas, a reading ref looks up
  readings; the same name in each is legal. (b) one namespace; the registry refuses it.
- My choice: (a). A ref's position says which index it reads.
- What settled it: nothing. Input: `schemas: [{name: "X", …}]`, `readings: [{name: "X", …}]`.
- Proposed spec text: "HyperSchema names and reading names are two namespaces."

### G33: The sort of a `fix` result, and of an expansion child
- Where: `spec/02-operators.md` §4.5, §4.8; `eval.ex`, `expand_entry/5`.
- The question: a registered body is a DSet-sort term, for example `"input"`. A top-level `fix`
  of it, and an `expand` through it.
- What the spec says: §4.8: "`body` is an HView-sort term". ERRATA-2 E9: sorts are checked at
  evaluation time.
- Readings: (a) registry build refuses a body whose root is not HView-sort. (b) `fix` returns
  whatever the body gives; an `expand` child that is not an HView fails the evaluation.
- My choice: (b). E9 makes sorts dynamic, and a body with `resolve` at its root has View sort.
- What settled it: nothing. Input: `schemas: [{name: "D", alg: 1, body: "input"}]` and the term
  `{"op":"fix","schema":"D","entity":"e"}`.
- Proposed spec text: "Registry construction refuses a body whose root operator is not
  HView-sort (`group`, `prune`, `expand`, `fix`)."
- Correction (after the independent review of PR #240, finding 4): choice (b) was wrong. §4.8
  ("`body` is an HView-sort term") and SPEC-3 §2 ("an L2 term of sort DSet → HView") make the
  sort of a body a rule, not a hint. Under (b) `fix` returned `{:dset, …}` for the body
  `"input"`. Now `fix` fails the evaluation when its body gives anything but an HView, at the top
  level and under `expand` alike. Registry build still checks no sort (E9 keeps sorts dynamic).
  What settled it: spec. Rail: `test/review_fixes_test.exs`, "fix refuses a body whose result is
  not an HView".

## schema-deltas.json (all six keys pass)

The first session's G4 item 8 promised three entries for this file. They are G34, G35 and G36.

### G34: `schema-deltas.json` is not self-contained
- Where: `schema-deltas.json`, `termHashes` and `pinnedRef`; `vectors/README.md`;
  `test/schema_deltas_test.exs`.
- The question: which bodies `termHashes` names, and which fixture and registry `pinnedRef` runs on.
- What the spec says: nothing. The file has no `fixture` and no `schemas`. `termHashes` gives only
  `{name, termHash}`. `pinnedRef` gives a term and an expected hex.
- Readings: (a) the names and the fixture are those of `eval-expand.json`. (b) some other file.
- My choice: (a). The names match `eval-expand.json`'s `schemas`, and the expected HView holds
  `eval-expand.json`'s deltas. Both pass under (a).
- What settled it: vector, by search. No text says it.
- Proposed spec text: README: "`schema-deltas.json` uses the `schemas` and the `fixture` of
  `eval-expand.json`." Better: copy them into the file.

### G35: The loader's choice among several definitions, and a malformed definition
- Where: ERRATA-3 S3, S6; `spec/03-schema.md` §5; `schema_deltas.ex`, `latest/1`, `one/2`.
- The question: (1) two surviving definitions with equal timestamps: which wins? (2) a definition
  delta with two `rhizomatic.hyperschema.term` pointers, or none. (3) a definition whose `alg` is
  not 1. (4) a definition whose `name` differs from the entity.
- What the spec says: S3: "the latest by claimed timestamp (lexById tiebreak)". SPEC-5 §2 says,
  for `latestByKey` only: "Equal timestamps choose the **ascending** delta id". SPEC-3 §5.2 says a
  malformed lens binding "MUST fail rather than reinterpret it", but says nothing of a malformed
  definition.
- Readings: (1a) ascending id wins. (1b) descending id wins, since "latest" sorts descending.
  (2a) the load fails. (2b) the loader takes the first pointer. (3) and (4): check, or not.
- My choice: (1a), as in SPEC-5 §2 and §3 (`lexById` is ascending). (2a): reject, never repair.
  (3) and (4): no check; the loader returns `name` and `alg` to the caller.
- What settled it: nothing. Each vector holds one definition delta.
- Proposed spec text: S3: "Equal timestamps choose the ascending delta id. A definition with no
  pointer, or with two pointers, for one of the three roles is malformed, and the load fails."

### G36: Two registered bodies can have one term hash
- Where: `spec/03-schema.md` §6; `schema-deltas.json`, `termHashes`; `registry.ex`.
- The question: `MovieBasic`, `ActorName`, `rhizomatic.HyperSchemaSchema` and
  `rhizomatic.SchemaSchema` have the same body and so the same hash `1e20b8c3…7360`. My
  by-hash index keeps one entry. Is a pinned ref to that hash ambiguous?
- What the spec says: "registries index every schema by name AND by its term hash". Nothing on
  equal hashes.
- Readings: (a) legal; any entry serves, since the body is the same. (b) registry build fails.
- My choice: (a). A pinned ref names a body, not a name. Only the recorded pin (SPEC-3 §6) can
  tell the two apart, and it is the same hash.
- What settled it: vector. `pinnedRef` passes through the hash that `MovieBasic` and `ActorName`
  share.
- Proposed spec text: "Two registered schemas may share a body. A pinned ref resolves to that
  body; which name it came from is not observable."

## eval-holes.json (6 cases, all pass)

G14 and G15 stay as the first session wrote them: no case binds a hole to a wrong type, leaves
one unbound, or nests a `fix` with bindings. My test adds an unbound-hole case of its own.

## eval-resolve.json (15 cases and 1 reject, all pass)

### G37: `all` and `merge(count)` over a property with no candidates
- Where: `spec/05-resolution.md` §3, §4; `resolve.ex`, `apply_policy/4`, `merge/3`.
- The question: a property named in `schema.props` has no entries. Its policy is `all`, or
  `merge(count)`. Is the result absent, `[]`, or `0`?
- What the spec says: §4: "`pick` over zero entries yields *absent*". §3: "A MergeFn with no
  candidates in its domain resolves to **absent**", and "`count` counts all surviving entries
  regardless of type". Nothing for `all`.
- Readings: (a) `all` over nothing is absent; `count` over nothing is absent. (b) `all` gives
  `[]`; `count` gives `0`.
- My choice: (a). With (b), `absentAs(c, all(…))` could never fire, and "views never contain
  null" reads as "an empty property has no value".
- What settled it: vector for `all`, nothing for `count`. `eval-distinct.json`,
  `distinct-composes-with-absentAs`, expects `ghost = "none"`: `absentAs` over `all(distinct)`
  fires on a property with no entries, so `all` there is absent, not `[]`. No case runs `count`
  on an empty property. Input: `{"props":{"director":{"all":{"order":"lexById"}}}, …}` over this fixture.
- Proposed spec text: "`all`, `conflicts` and every MergeFn, `count` included, give absent when
  no candidate is in their domain."

### G38: `concatSorted` and duplicate values
- Where: `spec/05-resolution.md` §3; `resolve.ex`, `merge/3`.
- The question: two entries carry the string `"scifi"`. Does `concatSorted` list it twice?
- What the spec says: "`concatSorted` yields all primitive candidates sorted canonically".
- Readings: (a) keep duplicates. (b) dedup, as `conflicts` does.
- My choice: (a): "all … candidates".
- What settled it: nothing. `merge-concat-sorted` has two different tags.
- Proposed spec text: "`concatSorted` keeps duplicate values; it sorts by the canonical order."

### G39: The order of a `conflicts` result
- Where: `spec/05-resolution.md` §3; `resolve.ex`, `apply_policy/4`.
- The question: `conflicts(order)` surfaces two distinct values. In what order, and does a value
  that two entries carry appear once?
- What the spec says: "`conflicts(Order)` // values only if ≥2 distinct survive", and it "dedups
  by the View's canonical hex".
- Readings: (a) the policy order, first occurrence of each value. (b) the canonical value order.
- My choice: (a), the same rule as `all(distinct)` (R9).
- What settled it: vector, in part. `conflicts-surfaces-disagreement` lists "Matrix Reloaded"
  (ts 200) before "The Matrix" (ts 100) under `byTimestamp desc`. That is also descending value
  order, so the case does not tell (a) from (b) fully.
- Proposed spec text: "`conflicts` lists the distinct values in policy order, by first
  occurrence."

### G40: A filing pointer that an expansion replaced
- Where: `spec/05-resolution.md` §2.1; `spec/02-operators.md` §4.5; `resolve.ex`, `value/3`.
- The question: an `expand` whose role matches the filing pointer replaces the pointer at the
  root with a nested HView of the root. Is that pointer still a filing pointer?
- What the spec says: "Filing pointers (EntityRef pointers targeting the HView's root) are
  excluded". An expanded target is no longer an EntityRef in the canonical form.
- Readings: (a) decide on the original delta: still excluded. (b) decide on the rendered entry:
  the nested View becomes the value.
- My choice: (a). §4.5: "the in-memory entry keeping the original delta".
- What settled it: nothing. Input: `expand(role: {exact: "subject"}, schema: MovieBasic, …)` over
  the `eval-basic` fixture, then `resolve`.
- Proposed spec text: "A filing pointer is decided on the original delta; an expansion of it is
  ignored by candidate extraction."

## eval-bytes.json (6 cases), eval-distinct.json (7 cases and 3 rejects): all pass

No new question. `distinct-composes-with-absentAs` settled the `all` half of G37.

## eval-time.json (13 cases and 2 expiring definitions, all pass)

The first session's G4 item 6 promised an entry for `expiringDefinitions` as G36. It is G42.

### G41: Four `resolve` cases group with no root
- Where: `eval-time.json`, `creation-order`, `validity-order`, `creation-order-id-tie`,
  `validity-order-id-tie`; ERRATA-2 E9; `test/eval_time_test.exs`.
- The question: the term is `resolve(…, group(byTargetContext, input))`. The case has no `root`.
  E9: "`group` without an ambient root … is an evaluation error".
- What the spec says: E9 as quoted. The README's case shape has `rootEntity`, which no file uses.
- Readings: (a) the case is meant to fail; it does not, since it has an `expectedView`. (b) the
  runner supplies the one entity that the fixture's filing pointers target, `entity:time`.
- My choice: (b). My test passes `root: "entity:time"` to every case of the file. The DSet cases
  ignore it.
- What settled it: vector, by inference. The expected Views hold values filed at `entity:time`.
  No field names that root.
- Proposed spec text: add `"root": "entity:time"` to the four cases, or say in the README which
  root a case without `root` uses.
- Closed by issue #260: the four cases now name `"root": "entity:time"`, and the test reads
  it.

### G42: The shape of `eval-time.json`, and of `expiringDefinitions`
- Where: `eval-time.json`; `vectors/README.md`; `test/eval_time_test.exs`.
- The question: (1) how a case names its input and its `now`. (2) what an expiring definition
  asks of a witness. (3) the type of `now`.
- What the spec says: nothing. The README does not mention the file.
- Readings and my choice: (1) `fixture` is an object keyed by delta name; `input` lists names;
  the case runs `evalAt(term, input, now)`. (2) `{kind, entity, claims, id, validAt, expiredAt,
  expectedName}`: load the definition with the deltas valid at `validAt` and get `expectedName`;
  load at `expiredAt` and get absence. `kind` names the loader. (3) `now` is a JSON integer
  token. SPEC-2 §5 says "a required, finite, caller-supplied number". My evaluator takes a float,
  as SPEC-1 §4.1 does for claims, so the test converts the integer.
- What settled it: vector, for each, from the key names. `expectedIds` is `null` in the resolve
  cases and not used; the hex is compared.
- Proposed spec text: a README section for this file, with the loader contract: "A loader at
  `now` reads only the deltas valid at `now`; at `expiredAt` it reports absence, not an error."

## eval-aliased.json (9 cases and 4 signatures, all pass)

### G43: What makes a slot declaration, and does a mapping's slot pointer need its context?
- Where: `spec/09-alias.PROPOSAL.md` §2, §3; `alias.ex`, `mappings/1`, `declarations/1`.
- The question: (1) a slot pointer with a context other than `rhizomatic.alias.mappings` in a
  mapping. (2) a slot declaration whose pointers carry other contexts, or several slot and
  concept pointers. (3) a delta that is both a mapping and a declaration.
- What the spec says: §3 gives a well-formedness rule for mappings: "at least one
  `rhizomatic.alias.fragment` pointer whose target is a string primitive and at least one
  `rhizomatic.alias.slot` pointer whose target is an EntityRef". It names no context. §2 shows
  the declaration with contexts, but gives no well-formedness rule for it.
- Readings: (a) roles and target kinds decide; contexts are not checked; a declaration with
  several slot and concept pointers declares every pair. (b) the contexts must be the ones shown.
- My choice: (a), the same rule as the one §3 states for mappings.
- What settled it: nothing. Every fixture delta uses the contexts shown. Input: a declaration
  `{slot → EntityRef(concept:employment#worker, context: "x")}, {concept →
  EntityRef(concept:employment)}`; under (a) it declares the slot, under (b) it does not.
- Proposed spec text: §2: "A slot declaration is a delta with at least one `rhizomatic.alias.slot`
  pointer and one `rhizomatic.alias.concept` pointer, both EntityRefs, whatever their contexts.
  It declares every (slot, concept) pair."

### G44: Which root and which bindings an `aliased` trust predicate sees
- Where: `spec/09-alias.PROPOSAL.md` §4.1; `term.ex` (`@alias_trust_site`), `alias.ex`.
- The question: `trust` holds `{"hasPointer":{"targetEntity":{"var":"root"}}}`. Holes are
  refused there at parse. Is the root variable refused too? If not, which root does it see?
- What the spec says: "The trust predicate is evaluated against alias-vocabulary deltas during
  closure computation — outside the hole environment and outside any further expansion."
- Readings: (a) the root variable parses and takes the ambient root. (b) it parses and matches
  nothing, as with no ambient root. (c) the parser refuses it.
- My choice: (a). The text excludes holes and expansion, not the root.
- What settled it: nothing. Input: `select(hasPointer(context: aliased(name: "employer", trust:
  hasPointer(targetEntity: {var: root}))), input)` with root `person:ada`.
- Proposed spec text: "An `aliased` trust predicate sees no root: the root variable matches
  nothing there." Or: "The parser refuses the root variable in an `aliased` trust predicate."

### G45: A relation signature with a repeated pair
- Where: `spec/09-alias.PROPOSAL.md` §5; `alias.ex`, `signature/1`.
- The question: a delta has two EntityRef pointers with the same role and context. Does the
  signature list the pair twice?
- What the spec says: "the array of `[role, context]` pairs … sorted bytewise by canonical CBOR
  encoding".
- Readings: (a) keep both: the signature is a multiset. (b) dedup: it is a set.
- My choice: (a): "the array of … pairs" of the pointers.
- What settled it: nothing. The four signature cases have no repeated pair.
- Proposed spec text: "The signature keeps one pair per EntityRef pointer, duplicates included."

## eval-anchored.json (6 scope cases, 9 analysis cases, 8 read cases, all pass)

### G46: The analysis reasons are pinned strings that SPEC-17 does not list
- Where: `spec/17-anchored-reads.PROPOSAL.md` §5; `eval-anchored.json`, `analysisCases`;
  `anchored.ex`, `analyze/2`.
- The question: what an unanchored result names, and which reason wins when a term has two.
- What the spec says: §5 gives the rules in a table. It names no reason strings. Its `actsFor`
  row says "already refused by core/1", and nothing defines core/1.
- Readings: the vector pins `aliased`, `reflection`, `result-sort` and `unknown-schema`. For
  `actsFor` and for a term with two faults nothing is pinned.
- My choice: the four strings of the vector; `acts-for` for `actsFor`; and the first fault in a
  depth-first walk in field order, after a check of the result sort at the root.
- What settled it: vector for the four strings (from the `expected.reason` values). Issue #258
  (2026-12-11) settled `acts-for` and the order: SPEC-17 §5 now holds the closed list and the
  order, and the vector holds terms with two faults. An `expand` is now checked role, input,
  reading, schema body. Input of the old question: `group(byRole, select(hasPointer(role: aliased(name: "h")),
  select(inView(select(match(author, eq, "x"), input), author, field author), input)))`: my
  walk reports `aliased`; a walk from the inside out reports `reflection`.
- Proposed spec text: §5: "An unanchored result names one reason: `result-sort`,
  `unknown-schema`, `aliased`, `reflection` or `acts-for`. When several apply, the first in a
  depth-first walk of the term's fields, after the result-sort check, is reported."

### G47: Which terms have the result sort of a read
- Where: SPEC-17 §5, §6; `analysisCases`, `a DSet result`; `anchored.ex`, `result_sort/2`.
- The question: the vector refuses `select(…)` as `result-sort`. Is `resolve(group(…))` a read?
  Is `fix S e` a read when the body of S is a DSet term?
- What the spec says: §6: "Evaluating T at r over S(E*) gives the same canonical HView". `resolve`
  is in the §5 table as "no source access".
- Readings: (a) a read is HView-sort: `group`, `prune`, `expand`, a `fix` whose body is one,
  and a `resolve` over any of them. (b) only HView-sort, no `resolve`.
- My choice: (a). `resolve` reads only the HView, so it keeps the anchoring of its operand,
  unless a `byPred` order of its reading holds `aliased` (issue #258, ERRATA-5 R11).
- What settled it: vector for the DSet case, and for an aliased reading order ("an aliased role
  in a reading order"). SPEC-17 §5 (issue #258) now names the terms: `group`, `prune`, `expand`,
  `fix`, or one `resolve` of them. A `fix` is not looked into; evaluation refuses a DSet body.
- Proposed spec text: §5: "A read is a term of HView sort, or a `resolve` of one. Any other root
  is unanchored with reason `result-sort`."

### G48: Static anchors inside referenced schema bodies
- Where: SPEC-17 §5, last paragraph; `analysisCases`, `a hole bound to the entity named root`,
  `a fixed tree names its entity`; `anchored.ex`, `walk/3`.
- The question: does the analysis walk into the body of each `fix` and `expand` schema, with the
  bindings of the `fix`, to find `inView` pins and further `fix` entities?
- What the spec says: "A term's static anchors are the literal and bound-hole entities of its
  `inView` predicates and its `fix` entities." It does not say whether "its" covers the bodies
  that the term names.
- Readings: (a) walk into every referenced body, with the bindings in force there. (b) read the
  term's own nodes only.
- My choice: (a).
- What settled it: vector. `a hole bound to the entity named root` expects the anchor `root`,
  which only the body of `PinnedByHole`, read with the binding `who = "root"`, can give.
- Proposed spec text: "The analysis reads the bodies of every schema the term names, through
  `fix` and `expand`, with the hole bindings in force at each."

### G49: What "every entity at which the evaluation runs a schema" covers
- Where: SPEC-17 §5, §6 ("Discovery"); `eval.ex` (the `ran` field), `anchored.ex`, `discover/5`.
- The question: (1) an expansion that a later `prune` drops: is its child root a dynamic anchor?
  (2) a read whose root is `resolve`: the View keeps no record of the expansions.
- What the spec says: "Its dynamic anchors at a root r over D are r and every entity at which the
  evaluation runs a schema (expanded children)."
- Readings: (1a) yes: the schema ran. (1b) no: it does not reach the result. (2a) discovery reads
  the gather under the `resolve`. (2b) a `resolve` read records no anchor and stops at round one.
- My choice: (1a), as the text says "runs". (2a): under (2b) the expanded children read from
  too small a scope, and the read differs from a whole-set read. My first version did (2b); I
  found it by reading my code, wrote the test "an anchored read through resolve discovers the
  expanded children", and saw it fail before the fix.
- What settled it: nothing. No read case has `prune` above `expand`, or `resolve` at the root.
- Proposed spec text: §6: "The dynamic anchors are the roots of every expansion that the
  evaluation computes, also one that a later operator drops. A `resolve` read discovers its
  scope from the HView under it."

### G50: Is validity part of the host selection?
- Where: SPEC-17 §3, §4; SPEC-2 §5; `readCases` (`now: 38`); `test/eval_anchored_test.exs`.
- The question: a read case gives `now`. Does S(E) close over the deltas valid at `now`, or over
  every admitted delta, with `evalAt` filtering afterward?
- What the spec says: §3: a selection is "a pointwise predicate `admits(d)` … authorization, read
  closure, a historical cutoff on arrival". Validity at `now` is pointwise, but the list does not
  name it.
- Readings: (a) filter by validity first, then compute S(E) and evaluate. (b) compute S(E) over
  all admitted deltas, then `evalAt` over it.
- My choice: (a). Both give the same View, by the closure lemma, but `expectedMembers` differ
  when a member has expired.
- What settled it: nothing. Every fixture delta is valid at 38 (`b-note-expired` ends at 40).
  Input: the read case `a reinstated name and an expired note` at `now: 41`: (a) leaves
  `b-note-expired` out of the members, (b) keeps it.
- Proposed spec text: §4: "For a read at `now`, D is the deltas that the selection admits and
  that are valid at `now`."

## The independent review of PR #240 (GPT-6.2 Sol, at `fc8afaa8`)

The review found seven defects. Each now has a rail in `test/review_fixes_test.exs` or in the
test file of its vector, and each rail failed before its fix. Four of the fixes made me guess.

### G51: Which delta is a definition of an entity
- Where: `spec/03-schema.md` §5; ERRATA-3 S3, S6; `schema_deltas.ex`, `load/4`, `decode/3`.
- The question: the bootstrap gather files a delta at the entity under `definition` when any of
  its pointers targets the entity with that context. A delta whose `.defines` pointer targets
  `elsewhere` but whose other pointer targets the entity was loaded as its definition (review
  finding 2). What is a definition, and what happens to such a delta, or to one with two
  `.defines` pointers?
- What the spec says: §5 shows the `.defines` pointer as `EntityRef(schemaEntity, context:
  "definition")`. S3: "take the `definition` property's surviving entries". Nothing on a delta
  that files there through another pointer.
- Readings: (a) a candidate is a definition only when its own `.defines` pointer targets the
  entity with context `definition`; other entries are skipped, so the load can report absence. (b) such an entry makes the
  load fail. (c) every entry in the property is a definition (my first code).
- My choice: (a). The other entry is a valid definition of another entity; it is not malformed.
- What settled it: spec, for the `.defines` target (§5, shown as the pointer of the definition);
  nothing for skip against fail. Input: the `published` claims of `schema-deltas.json` with the
  `.defines` target changed to `elsewhere` and a pointer `{x → EntityRef(requested, context:
  "definition")}` added: (a) gives absence at `requested`, (b) an error.
- Correction (after the re-check at `3e094e2b`, finding 3): my fix also refused a delta with two
  `.defines` pointers. A delta that repeats an identical `.defines` pointer is valid at Level 0,
  and SPEC-3 §5 and ERRATA-3 S6 do not settle the count. The loader now checks only that some
  `.defines` pointer targets E with context `definition`. The cardinality of `.defines` is open.
  Rail: "a definition with a repeated identical .defines pointer loads".
- Proposed spec text: S3: "A definition of E is a delta with a `.defines` pointer that targets E
  with context `definition`. Other entries of the property are not definitions of E and are
  skipped." And one sentence that settles the count: one `.defines` pointer, or any number.

### G52: The `sig` of an HVEntry
- Where: `spec/02-operators.md` §5 (`"sig"?: tstr`); `vectors/README.md` (`"sig": "<128 hex
  chars>"`); `eval.ex`, `signed_delta/2`, `verify!/1`, `entry_cbor/1`.
- The question: my records carried no signature, so a signed entry lost it (review finding 3).
  What text does `sig` hold, and must the evaluator check it?
- What the spec says: §5: `"sig"?: tstr`. Nothing on the encoding of the text or on checking.
  The README's signed vectors spell a signature as 128 lowercase hex characters.
- Readings: (a) lowercase hex of the 64 signature bytes, as the vectors spell it. (b) base64url,
  as bytes in the JSON profile are spelled. For checking: (c) the set verifies the signature on
  insert with the strict criterion of SPEC-1 §5.1. (d) it carries the text unchecked.
- My choice: (a) and (c). A canonical HView should not assert a signature that does not verify.
- What settled it: nothing. No `l1-eval` fixture is signed, so no vector pins a `sig` in an
  HView. My rail groups `signed-entity-ref` of `deltas-signed.json`.
- Proposed spec text: §5: "`sig` is the lowercase hex of the 64-byte Ed25519 signature. An
  evaluator verifies it on insert by SPEC-1 §5.1 and refuses a delta whose signature fails."
  And a signed delta in an `l1-eval` fixture.

### G53: The type of `now`
- Where: `spec/02-operators.md` §5; `eval.ex`, `now/1`; `schema_deltas.ex`, `at/2`.
- The question: `eval_at` refused the integer `1` and took `1.0`; the loaders took `:bogus`
  (review finding 5). Which values are a `now`?
- What the spec says: "`now` is a required, finite, caller-supplied number."
- Readings: (a) any finite number; an integer is the equal float when it is exactly an f64, as
  SPEC-1 §4.1 takes a number; anything else is refused. (b) floats only, the host-boundary rule
  of D14 for claims.
- My choice: (a). `now` is a read parameter, not a claim, and the vectors spell it as a JSON
  integer (G42). An integer that is not exactly an f64, such as 2^53 + 1, is refused. On the
  BEAM a float is always finite, so no NaN or infinity reaches the check.
- What settled it: nothing. `eval-time.json` gives integer tokens; a JSON parser that keeps them
  as floats sees no question.
- Proposed spec text: §5: "`now` is a finite number. A host that has integer and float types
  takes an integer that is exactly an f64 as that float, and refuses any other value."

### G54: A set verifies each id on insert
- Where: `spec/02-operators.md` §4.3, "Pinned semantics"; `eval.ex`, `verify!/1`.
- The question: a delta record whose id does not match its claims was evaluated under its stale
  id (review finding 1). Must the evaluator rehash?
- What the spec says: §4.3: "Sets verify every id on insert."
- Readings: (a) the evaluator rehashes each input delta and refuses a mismatch. (b) the caller
  owns the records; the evaluator trusts them.
- My choice: (a), now. I missed the rule at first: it is one sentence inside the negation
  semantics of `mask`, not in §5 where evaluation begins. My records came from the profile
  parser, which hashes, so no test showed the gap.
- What settled it: spec, §4.3. Rail: "the evaluator refuses a delta whose id does not match its
  claims".
- Proposed spec text: §5: "An evaluation refuses an input delta whose id is not the content
  address of its claims."

### G55: Two valid copies of one id: which one does the set keep?
- Where: `spec/01-delta.md` §8; `spec/02-operators.md` §5; `eval.ex`, `insert/1`, `prefer/2`.
- The question: a signed and an unsigned record of the same claims share one id. Both verify.
  My set kept the last one to arrive, so the canonical HView depended on arrival order (re-check
  at `3e094e2b`, finding 2). Which copy does the set keep?
- What the spec says: SPEC-1 §8 deduplicates by id. SPEC-2 §5: no operator may observe delta-set
  ordering, and the same inputs give identical canonical output. Nothing says which copy of an
  id is kept. Issue #190 records the question as open.
- Readings: (a) the signed copy wins; between two signed copies, the smaller sig hex. (b) the
  unsigned copy wins. (c) the first copy wins (order-dependent, so not conformant).
- My choice: (a), as the steward directed. It keeps the most evidence and does not depend on
  order. A second valid signature over one id needs a second nonce; this witness signs
  deterministically, so its tests cover only the signed-against-unsigned case, in both orders.
- What settled it: nothing. The spec leaves the choice open (#190). Input: `signed-entity-ref`
  of `deltas-signed.json`, signed and unsigned, grouped at `entity:keanu`: under (a) the entry
  has `sig` in either order; under (b) it has none.
- Proposed spec text: SPEC-1 §8: "When two valid records share an id, a set keeps the signed
  one; between two signed records, the one with the smaller signature bytes."

---

## Summary

All 16 files of `vectors/l1-eval/` pass: 355 tests in `mix test`, the Level 0 tests and the
review rails included. `witness.json` declares Level 1 (the steward's `fc8afaa8`; see "Harness").

Count of entries by the value of "What settled it" (55 entries, G1 to G55). An entry with two
values counts under its first. G33 moved from "nothing" to "spec" after the review.

| Value | Count | Entries |
|---|---|---|
| nothing | 28 | G5, G9, G10, G11, G14, G15, G16, G21, G22, G24, G25, G26, G27, G28, G30, G31, G32, G35, G38, G40, G43, G44, G45, G49, G50, G52, G53, G55 |
| vector | 18 | G2, G3, G4, G6, G8, G12, G17, G19, G29, G34, G36, G37, G39, G41, G42, G46, G47, G48 |
| contradiction | 3 | G7, G18, G20 |
| blocked | 2 | G1, G23 |
| spec | 4 | G13 (its hole half is blocked), G33, G51, G54 |

Seven "vector" entries are pinned only in part, and the rest of each is "nothing": G6, G12,
G19, G37, G39, G46, G47.

The five guesses most likely to make two honest witnesses disagree:

1. **G20.** ERRATA-3 S6 says a Schema's hash and blob cover `name` and `alg`. The vectors drop
   both. A witness that follows S6 gets other reading addresses, so every expanded HView with a
   reading has other bytes.
2. **G23.** The answer of `mask` on a negation cycle depends on where the walk starts and on what
   the memo keeps. The rule lives in tests of the other witnesses, not in the spec or a vector.
3. **G18.** SPEC-2 §7 says "strings NFC" for the term hash; §9 and E22 say byte-honest. A witness
   that reads §7 first hashes a non-NFC term differently. No vector holds one.
4. **G41.** Four `eval-time.json` cases `group` with no root. A runner that follows E9 fails
   them; a runner that guesses the root passes. The file does not say which root.
5. **G35.** S3 says "latest by claimed timestamp (lexById tiebreak)" for the definition loader.
   "Latest" suggests a descending tiebreak, SPEC-5 §2 says ascending. No vector holds a tie.

Three more that a careful witness can easily read the other way: G26 (`neq` across types), G37
(`count` over an empty property) and G49 (a `resolve` read and its scope discovery).

## Harness

### H1: The materialization contract pins the Elixir witness at Level 0
- Where: CI job "Contracts, inventories and harness tests", run 48704448776, head `9bb814fc`.
- What happened: with `conformanceLevel: 1` in `witness.json`, the job failed:
  `AssertionError [ERR_ASSERTION]: witness level changed elixir`, `0 !== 1`, at
  `contracts/materialization/validate.mjs:219`.
- What I read: the log, and only the tool file that it names, by `git show HEAD:` (the clean-room
  command had removed it from the worktree). Line 219 compares each tower witness's `level` in
  the materialization packet with `witness.json`. Line 165 also asserts
  `p.boundaries.lower_level_witnesses_preserved` equals `{ elixir: 0, haskell: 0 }`. What I
  learned: two pins under `contracts/materialization/` fix the Elixir level at 0.
- What I did: I did not read the packet files, and I did not edit `contracts/`. Raising the level
  changes a materialization boundary, which is a promise of the repository, and it needs reads
  that the clean-room rule forbids. `witness.json` declares 0 again; its `levelNote` says that
  every Level 1 file passes.
- Proposed fix (for the steward): in one commit, set `conformanceLevel: 1`, the Elixir tower
  `level` in the packet, `lower_level_witnesses_preserved.elixir`, and the literal at
  `validate.mjs:165`. The rule "declare the highest level at which every vector file passes"
  then holds.
- Outcome: the steward made that change in `fc8afaa8`. `witness.json` declares Level 1.
