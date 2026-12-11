# Guess log — Haskell witness, Level 0 to Level 1 (clean room, 2026-12-10)

Built by Claude Opus 5.5 from `spec/` and `vectors/` alone, under the clean-room rule of the
2026-12-10 sweep (tracking issue #237). No other witness, no `contracts/`, no `tools/` beyond
`tools/check-all.mjs`, no `docs/` beyond the process files. `FINDINGS.md` is the Level 0 log and
stays as it was. This file logs each place where the spec and the vectors did not decide the
next line of code. Entries are in the order I met them.

### G1: Most `l1-eval` files have no shape description in `vectors/README.md`
- Where: `vectors/README.md`, "Layout" and "Evaluation (`l1-eval/`)"; `test/Eval.hs`.
- The question: which fields of each file are inputs, which are expectations, and which are
  informative.
- What the spec says: the layout lists 4 of the 16 files (`eval-bytes`, `eval-relational`,
  `eval-distinct`, `eval-parse-errors`). The one generic shape names `deltas`, `schemaProgram`,
  `policy`, `rootEntity` and `expectedCanonicalHex`. No file uses `schemaProgram`, `policy` or
  `rootEntity`. Files use `fixture.deltas`, `term`, `root`, `schemas`, `readings`, `rejects`,
  `expected`, `expectedView`, `leafProp`, `termHash`, `expectedClosure`, `signatures`,
  `scopeCases`, `analysisCases`, `readCases`, `expiringDefinitions`, `now`, `input`,
  `expectedIds`, and the top-level keys of `schema-deltas.json`.
- Readings: infer each field from its name and from the spec section that the case cites.
- My choice: infer, and compare only the fields that hold canonical bytes, ids or error kinds.
- What settled it: nothing. Each file needed reading by inference.
- Proposed spec text: give each `l1-eval` file a shape entry in `vectors/README.md`, and name for
  each field whether it is an input, a normative expectation, or informative.

### G2: The evaluation time `now` is absent from most `l1-eval` files
- Where: SPEC-2 §5 ("`now` is a required, finite, caller-supplied number"); SPEC-1 §6;
  `test/Eval.hs`, the case runner.
- The question: which `now` the runner passes for a case that has none.
- What the spec says: "The library MUST NOT supply an ambient clock or a default `now` for a
  validity read." And: "A raw evaluation over all held deltas is permitted for storage and
  federation machinery ... MUST be exposed as a distinct operation."
- Readings: (a) a raw evaluation, with no validity filter; (b) `now` = the largest `validFrom`
  of the fixture; (c) `now` = +Infinity (not finite, so not legal).
- My choice: (a), a raw evaluation, for every file that carries no `now`. In those files no
  delta carries `validUntil`, so (a) and (b) agree on every case.
- What settled it: nothing. Only `eval-time.json` and `eval-anchored.json` carry `now`.
- Proposed spec text: "A vector file without `now` is evaluated raw, with no validity filter.
  Its deltas carry no `validUntil` and no `validFrom` after any other delta's."

### G3: The `expected` field and the canonical bytes have different shapes for a DSet
- Where: SPEC-2 §5 ("DSet result: the canonical CBOR array of member ids"); `eval-basic.json`.
- The question: whether a DSet result is the bare array or the map `{"ids": [...]}`.
- What the spec says: §5 says a bare sorted array. Each case's `expected` is `{"ids": [...]}`,
  while `expectedCanonicalHex` begins `0x8_`, a bare array.
- Readings: `expected` is a debug echo; or the result is a map.
- My choice: the bytes rule. I compare `expectedCanonicalHex` only, and I treat `expected` as
  informative.
- What settled it: vector. The hex of `select-false-is-empty` is `80`, an empty array.
- Proposed spec text: in `vectors/README.md`, "`expected` is an informative JSON echo. Only the
  hex fields are normative. A DSet echo wraps the ids as `{"ids": [...]}`."

### G4: The negation walk on a cycle depends on memo order
- Where: SPEC-2 §4.3, "Pinned semantics"; ERRATA-2 E26; `Rhizomatic.Eval.negatedIn`.
- The question: whether a result computed while another delta was in progress is memoized.
- What the spec says: "On revisiting an in-progress delta, both evaluators return 'not
  negated'." And E26: a test "pins the answers of `mask` on a cycle of two and of three, from
  each start".
- Readings: (a) a shared memo across the whole operand, so the first start decides the cycle;
  (b) a fresh walk from each candidate, so each delta is judged as the start of its own walk.
- My choice: (b), a fresh walk per candidate with an in-progress set. On a two-cycle A↔B, (b)
  keeps both A and B, while (a) keeps one and drops the other by iteration order.
- What settled it: nothing. A cycle needs mutually consistent content addresses, so no vector
  can hold one. The "from each start" answers live only in the other witnesses' tests.
- Proposed spec text: "The walk for each candidate starts fresh. A result reached while another
  delta was in progress is not reused for a later candidate."

### G5: Does a `negates` DeltaRef with a `context` still negate?
- Where: SPEC-1 §7; SPEC-1 §4.2 example `{ "role": "negates", "target": { "delta": "1e20…",
  "context": "audit" } }`; `Rhizomatic.Eval.negatorsOf`.
- The question: whether the negation test reads the context of the DeltaRef.
- What the spec says: §7 writes the pattern without a context. The §4.2 example has one.
- Readings: any DeltaRef under role `negates` negates; or only one with no context.
- My choice: any DeltaRef under role `negates`, whatever its context.
- What settled it: nothing. No `l1-eval` negation carries a context.
- Proposed spec text: "A pointer with role `negates` and a DeltaRef target negates that delta,
  with or without a context."

### G6: `-0.0` and `+0.0` in predicates
- Where: SPEC-2 §3 ("Numbers: IEEE-754 order"); `Rhizomatic.Term.compareCanon`.
- The question: whether `eq 0` matches a target authored as `-0.0`.
- What the spec says: IEEE-754 order. Canonical CBOR writes `-0.0` as `+0.0` (SPEC-1 §4.1).
- Readings: IEEE equality (they are equal); or a total order that puts `-0.0` first.
- My choice: IEEE comparison. Haskell's `compare` on `Double` gives `EQ` for the two zeros.
- What settled it: nothing. No vector holds `-0.0` in an evaluation.
- Proposed spec text: "`-0.0` and `+0.0` compare equal in every predicate and order."

### G7: Is a bytes target a primitive for `targetIsPrimitive`?
- Where: SPEC-2 §3, "Bytes are invisible to predicates"; SPEC-1 §2; `Rhizomatic.Eval.pointerMatches`.
- The question: the value of `targetIsPrimitive` for a pointer whose target is `Bytes`.
- What the spec says: SPEC-1 §2 lists `Primitive = string | number | boolean`, and `Bytes` as a
  separate kind. SPEC-2 §3 says bytes satisfy no value predicate. It does not name
  `targetIsPrimitive`.
- Readings: bytes is not a primitive, so `targetIsPrimitive: true` fails and `false` holds; or
  bytes counts as a literal, so `true` holds.
- My choice: bytes is not a primitive.
- What settled it: spec. SPEC-1 §2 defines `Primitive = string | number | boolean`
  and lists `Bytes` as a separate target kind, so `targetIsPrimitive` is false for bytes. The
  reviewer of PR #241 (GPT-6.2 Sol) showed this; I had read §2 and still logged it as open.
- Proposed spec text: none needed. A one-line note in SPEC-2 §3 beside "Bytes are
  invisible to predicates" would still help: "`targetIsPrimitive` is false for a bytes target".
### G8: Comparisons across types: `neq`, `prefix` and ordering
- Where: SPEC-2 §3 ("Cross-type `eq` is always false; cross-type ordering follows type rank");
  `Rhizomatic.Eval.cmpHolds`.
- The question: the result of `neq` across types, and of `prefix` when one side is not a string.
- What the spec says: §3 gives `eq` and the order. §9: "`prefix` requires string (or hole)
  operands" — a parse rule for the constant. Nothing for a number field (`timestamp`) under
  `prefix`, or for a number target under `vcmp prefix`.
- Readings: `neq` = not `eq`, so true across types; `prefix` false unless both are strings; or
  a parse error for `match(timestamp, prefix, "x")`.
- My choice: `neq` = not `eq`. `prefix` holds only when both sides are strings. I reject a
  non-string `prefix` constant at parse time, and I accept `match(timestamp, prefix, "1")`,
  which then matches nothing.
- What settled it: nothing for `neq` and the timestamp case. `select-value-gt-mixed-types` pins
  the order across types.
- Proposed spec text: "`neq` is the negation of `eq`. `prefix` holds only when both operands are
  strings. A `prefix` on `timestamp` is a parse error."

### G9: A vector pins which of two faults is reported, while §8 says the choice is not normative
- Where: SPEC-2 §8 ("When several faults coexist, which one is reported is not normative;
  conformance cases isolate one fault"); `eval-parse-errors.json`,
  `removed-group-const-key-wins-over-another-field`; `Rhizomatic.Term.pGroupKey`.
- The question: for the group key `{"a": 0, "const": "p"}`, report `/key/a` or `/key/const`.
- What the spec says: §8 says the choice is free and that cases isolate one fault. §9 says a
  `const` group key is refused "with the `unknown-key` kind at its `const` path".
- Readings: report the first unknown key in document order (`/key/a`); or check `const` first.
- My choice: check `const` first, then the other keys.
- What settled it: contradiction. The case holds two faults (`a` and `const`) and pins
  `/key/const`. §8 says cases isolate one fault.
- Proposed spec text: in §8, "Exception: a removed tag (`difference`, group `const`) is reported
  before any other fault of the same node."

### G10: `vcmp` with `cmp: "inSet"`
- Where: SPEC-2 §9 (`vcmp: { cmp: Cmp, value: Primitive | Hole }`; `Cmp` includes `inSet`);
  `Rhizomatic.Term.pValMatch`.
- The question: accept `vcmp inSet` with a scalar value, or reject it.
- What the spec says: `Cmp` lists `inSet`, `value` is one primitive, and "`match` with
  `cmp: inSet` requires an array const". Nothing for `vcmp`.
- Readings: reject (the `inSet` arm of `ValMatch` exists for this); accept as `eq`; accept and
  never match.
- My choice: reject at parse time with `invalid-shape`.
- What settled it: nothing.
- Proposed spec text: "`vcmp` takes every `Cmp` except `inSet`; a `vcmp` with `inSet` is a parse
  error. Use the `inSet` arm."

### G11: How much of an `actsFor` predicate a Level 1 parser checks
- Where: SPEC-14 §5; `eval-parse-errors.json`, the two `...-under-a-valid-actsfor-...` cases;
  `Rhizomatic.Term.pActsFor`.
- The question: which shape checks apply to `root` and `scope`, and what evaluation does
  without a principal resolver.
- What the spec says: "The policy `kind` is `exact` or `prefix`, and `scope` is required." And:
  "Evaluation MUST receive an explicit principal resolver ... Without it, evaluation fails
  loudly." Nothing on the form of `root` (an author id? any string?) or on an empty `scope`.
- Readings: check `root` against the `ed25519:<64 hex>` author form; or accept any string.
- My choice: closed keys, `kind` in {exact, prefix}, `root` and `scope` any strings. Evaluation
  of `actsFor` fails, because Level 1 has no principal resolver.
- What settled it: vector, in part. The two cases need `actsFor` to parse. No case pins a
  malformed `root`.
- Proposed spec text: "`root` is an author id in the SPEC-1 §5 form; any other string is a parse
  error with `invalid-shape` at `/actsFor/root`."

### G12: A `rejects` case can pass for the wrong reason
- Where: `eval-setalgebra.json`, `intersect-hview-operand-rejected`; `test/EvalTests.hs`.
- The question: what a runner asserts for a `rejects` entry.
- What the spec says: the file note says each reject is "verified at generation time". The case
  gives a `reason` in prose only.
- Readings: assert only that the term fails, at parse or at evaluation; or assert the reason.
- My choice: at first, only failure. After review finding 2, the runner pins
  its own expectation for each reject: the stage (parse or evaluation) and, at parse, the §8
  kind (`unknown-op`, `unknown-key` or `invalid-shape`); at evaluation, a phrase of the error.
  A reject with no expectation fails. The shared case still has no root (issue #260), so it
  accepts any evaluation refusal; `intersect-hview-operand-sort`, a check of my own, gives a
  root and expects the sort refusal.
- What settled it: nothing. The case pins no stage and no kind.
- Proposed spec text: give each `rejects` entry a `stage` (`parse` or `eval`) and, for parse, the
  §8 `kind`. Supply a `root` in this case so the sort error is the only fault.

### G13: Order of checks inside one term node
- Where: SPEC-2 §8, §9; `Rhizomatic.Term.pTerm`.
- The question: for `{"op": "select", "in": "input", "junk": 1}` with no `pred`, report the
  unknown key or the missing key.
- What the spec says: "When several faults coexist, which one is reported is not normative."
- Readings: unknown keys first; or required keys first.
- My choice: `op` first, then unknown keys, then required keys, then children in key order.
- What settled it: spec (§8 frees the choice). Logged because G9 shows one vector that pins a
  choice anyway.
- Proposed spec text: none needed beyond G9.

### G14: The reading's wrapper and what its content address covers
- Where: SPEC-2 §4.5 ("The value of `reading` is the content address of the reading Schema");
  SPEC-3 §5.2 ("the Schema pin is `schemaHash(schema)`"); `eval-expand.json` and
  `eval-resolve.json`, `readings`; `Rhizomatic.Eval.buildRegistry`.
- The question: a `readings` entry is `{name, alg, props, default}`. Does the hash cover the
  four keys, or only `{props, default}`?
- What the spec says: SPEC-5 §7 defines a Schema as `{props, default}` only. No text gives a
  reading a `name` or an `alg`, or names the wrapper.
- Readings: hash `{props, default}` (the SPEC-5 §7 Schema); hash the whole entry.
- My choice: `{props, default}`, by analogy with `termHash(body)` for a HyperSchema.
- What settled it: vector. `fix-expand-with-reading` matches only with the narrow hash.
- Proposed spec text: in SPEC-3 §3, "A registry reading is `{name, alg, props, default}`. Its
  content address is `schemaHash({props, default})`. `name` and `alg` are not hashed."

### G15: Does `expand` expand a filing pointer that points back at the root?
- Where: SPEC-2 §4.5 ("a role-matching EntityRef pointer expands"); `Rhizomatic.Eval.expandEntry`.
- The question: when the role matches a pointer whose target is the HView's own root (the
  filing pointer), expand it or leave it.
- What the spec says: every role-matching EntityRef expands. SPEC-5 §2.1 later drops filing
  pointers from candidate values, so an expanded filing pointer changes the HView bytes but not
  the View.
- Readings: expand it (the text read literally); skip filing pointers.
- My choice: expand it, as the text says.
- What settled it: nothing. No case's role matches a filing pointer.
- Proposed spec text: "A filing pointer expands like any other role-matching EntityRef." Or the
  opposite, but say it.

### G16: Hole semantics point at an erratum that holds no text
- Where: SPEC-2 §10 ("Semantics pinned in ERRATA-2 E15"); ERRATA-2 E15 ("Folded into SPEC-2
  §4.8 + §9 ... history in git"); `Rhizomatic.Eval.lowerPred`, `eval` for `TFix`.
- The question: (a) an unbound hole at evaluation; (b) a hole in `targetEntity` bound to a
  number; (c) a nested `fix` with no `bindings` (inherit or clear the environment); (d) a nested
  `fix` with `bindings` (replace or merge); (e) a hole name in `bindings` that the body never uses.
- What the spec says: §4.8: "`fix`'s optional `bindings` introduce the ambient hole environment
  (§6), flowing through `expand` beneath it." §9: "Hole ... Const position only; bound at fix".
  §6 is "Relational Completeness" and says nothing on holes. E15 has no text; it says the
  history is in git. The clean-room rule and the public beta give an implementer no git history.
- Readings: (a) error or match nothing; (b) error or match nothing; (c) inherit or clear;
  (d) replace or merge; (e) ignore or reject.
- My choice: (a) error; (b) error; (c) inherit; (d) replace; (e) ignore.
- What settled it: nothing. `eval-holes.json` binds every hole it uses and nests no `fix`.
- Proposed spec text: restore E15's rules into §4.8, and fix the stale "§6" reference: "An
  unbound hole is an evaluation error. A binding of the wrong type for its position is an
  evaluation error. A `fix` with `bindings` replaces the environment; a `fix` without them keeps
  the enclosing one. Unused bindings are ignored."

### G17: Which term a case's `termHash` hashes
- Where: SPEC-2 §7; `eval-holes.json`, each case's `termHash`; `test/EvalTests.hs`.
- The question: whether `termHash` is the hash of the case's `fix` term (with its bindings) or
  of the named schema's body.
- What the spec says: §10: "a body with holes keeps a single hash however it is later bound."
  The six cases carry six different hashes, two per body.
- Readings: the case term; the body.
- My choice: the case term, with `bindings` serialized with sorted keys.
- What settled it: vector. Six different hashes for three bodies rule out the body.
- Proposed spec text: in `vectors/README.md`, "`termHash` is the content address of the case's
  `term`, as authored."

### G18: A Schema without `props`
- Where: SPEC-5 §7 (`Schema ::= { "props": {...}, "default": Policy }`); `eval-resolve.json`,
  every case term (`{"default": {...}}` with no `props`); `Rhizomatic.Term.pSchema`.
- The question: is `props` required, and does `{"default": P}` hash like
  `{"props": {}, "default": P}`?
- What the spec says: §7 shows `props` with no `?`, while other optional keys carry one
  (`"distinct"?`, `"bindings"?`). SPEC-2 §7: the serializer omits optional fields.
- Readings: (a) `props` required, so these terms are malformed; (b) optional, absent = empty,
  one hash for both spellings; (c) optional, present iff authored, two hashes.
- My choice: (c), present iff authored, the rule SPEC-2 §4.5 states for `reading`. A
  parse∘serialize round trip then keeps the authored bytes.
- What settled it: contradiction for required-ness: SPEC-5 §7 against every `eval-resolve.json`
  case. Nothing for the hash: no pinned hash covers a Schema without `props`.
- Proposed spec text: `Schema ::= { "props"?: {...}, "default": Policy }`, and "an absent
  `props` is the empty map; the serializer omits `props` when it is empty" (or "keeps it iff
  authored" — pick one and add a hash vector).

### G19: A `rejects` entry can carry its own `schemas`
- Where: `eval-resolve.json`, `legacy-expand-resolve-rejected`; `test/EvalTests.hs`.
- The question: which registry a reject case runs against.
- What the spec says: nothing. The README's generic shape has no per-case `schemas`.
- Readings: the case's `schemas` replace the file's; or they add to them.
- My choice: they replace the file's `schemas`. The file's readings stay.
- What settled it: nothing. Both readings reject this case.
- Proposed spec text: in `vectors/README.md`, "A case's own `schemas` replace the file's
  `schemas` for that case; the file's `readings` still apply."

### G20: SPEC-5 §2.1 and §4 disagree on the Schema of an expanded target
- Where: SPEC-5 §2.1 ("an expanded target ... renders as the nested HView resolved recursively
  with the same schema object as the enclosing resolution"); SPEC-5 §4 ("resolves as
  `resolve(reading, childHView)` ... The parent's Schema is never applied"); `Rhizomatic.Resolve.candidate`.
- The question: which Schema resolves the child HView.
- What the spec says: the two sections say opposite things. ERRATA-5 R8 says R8 supersedes the
  §2.1 behavior, but §2.1 was not edited.
- Readings: the parent's Schema (§2.1); the expansion's reading (§4, R8).
- My choice: the reading, and a loud error when the expansion has none.
- What settled it: contradiction, decided by vector: `resolve-nested-expansion` pins the
  reading, and `legacy-expand-resolve-rejected` pins the error.
- Proposed spec text: in §2.1, replace "with the same schema object as the enclosing
  resolution" by "with the reading that the expansion names (§4)".

### G21: `all`, `count` and `concatSorted` over zero candidates
- Where: SPEC-5 §3, §4; `Rhizomatic.Resolve.applyPolicy`, `merge`.
- The question: a property named in `props` with no entries, under `all`, `merge(count)` or
  `merge(concatSorted)`: absent, or `[]` / `0`?
- What the spec says: "`pick` over zero entries yields absent". "A MergeFn with no candidates
  in its domain resolves to absent." `count` "counts all surviving entries regardless of type".
  Nothing for `all` over zero entries.
- Readings: absent for all three; `[]` for `all`, `0` for `count`, `[]` for `concatSorted`.
- My choice: absent for all three, by the MergeFn rule and by analogy with `pick`.
- What settled it: nothing. No case names an empty property under these policies.
- Proposed spec text: "Every Policy over zero candidates yields absent, `count` included."

### G22: When does `absentAs` fire?
- Where: SPEC-5 §3 ("`absentAs(Const, Policy)` // default for empty properties");
  `Rhizomatic.Resolve.applyPolicy`.
- The question: fire when the property has no entries, or whenever `then` yields absent (for
  example `merge(sum)` over strings only, or `conflicts` with one distinct value)?
- What the spec says: "default for empty properties". §4: "`pick` over zero entries yields
  absent ... unless wrapped in `absentAs`."
- Readings: (a) only on zero entries; (b) whenever `then` is absent.
- My choice: (b). A `conflicts` with one value then shows the constant.
- What settled it: nothing. `absent-as-default` has zero entries, where (a) and (b) agree.
- Proposed spec text: "`absentAs(c, P)` yields `c` whenever `P` yields absent, including over
  non-empty candidates."

### G23: The root of a `byPred` predicate, and which values `max`/`min` see
- Where: SPEC-5 §3 (`byPred`; "`max`/`min` take all primitive candidates"); SPEC-5 §2.1;
  `Rhizomatic.Eval.predFn`, `Rhizomatic.Resolve.merge`.
- The question: (a) what `{"var": "root"}` means inside a `byPred` predicate; (b) whether a
  candidate that renders an unexpanded EntityRef or DeltaRef as its id string is a "primitive
  candidate" for `max`, `min` and `concatSorted`; (c) whether the bare-fact `true` is one.
- What the spec says: (a) nothing; (b), (c) §2.1 renders both as strings and `true`, and §3
  speaks of "primitive candidates" without saying whether the rendered value or the target kind
  decides.
- Readings: (a) the HView's id, or no root (matches nothing); (b), (c) the rendered View decides,
  or the target kind decides.
- My choice: (a) the HView's id; (b), (c) the rendered View decides, so ids and `true` count.
- What settled it: nothing. No case uses a root variable in `byPred` or merges reference values.
- Proposed spec text: "Inside a Policy, the root variable is the id of the HView under
  resolution. MergeFn domains test the rendered candidate View, not the target kind."

### G24: `concatSorted` and duplicates; `conflicts` output order
- Where: SPEC-5 §3; `Rhizomatic.Resolve.merge`, `applyPolicy`.
- The question: does `concatSorted` keep equal values twice? Is the `conflicts` array the
  distinct values in Order order, first occurrence kept?
- What the spec says: `concatSorted` "yields all primitive candidates sorted canonically".
  `conflicts(Order)`: "values only if ≥2 distinct survive", and it "dedups by the View's
  canonical hex".
- Readings: keep or drop duplicates; for `conflicts`, all values or distinct values.
- My choice: `concatSorted` keeps duplicates. `conflicts` gives the distinct values in Order
  order, first occurrence kept, as R9 says for `all(distinct)`.
- What settled it: vector for the `conflicts` order (`conflicts-surfaces-disagreement`, two
  distinct values, desc). Nothing for duplicates in either.
- Proposed spec text: "`concatSorted` keeps every candidate, duplicates included.
  `conflicts` lists the distinct values in Order order, keeping the first occurrence."

### G25: A `group` with no root in `eval-time.json`
- Where: `eval-time.json`, cases `creation-order`, `validity-order`, `creation-order-id-tie`,
  `validity-order-id-tie`; ERRATA-2 E9 ("`group` without an ambient root ... is an evaluation
  error"); `test/EvalTests.hs`, the time runner.
- The question: which root these four cases evaluate at. The cases give no `root`, and the
  term has no `fix`.
- What the spec says: E9 makes a rootless `group` an error. The expected View
  `{"value": ...}` can only come from the root `entity:time`.
- Readings: the vectors are malformed (E9); the runner supplies a root from outside the case.
- My choice: the runner passes `entity:time`, the only entity id in the file's fixture.
- What settled it: contradiction. E9 against four cases that need a root and name none.
- Proposed spec text: add `"root": "entity:time"` to the four cases, or write their terms as
  `fix` over a named schema.
- Closed by issue #260: the four cases now name `"root": "entity:time"`, and the runner reads
  it.

### G26: A resolution Schema's `name` and `alg`: in the profile or not?
- Where: ERRATA-3 S6 ("`Schema` gains OPTIONAL `name` and `alg` ... The schema JSON profile
  (SPEC-5 §7) emits `name`/`alg` only when present"); SPEC-5 §7 (closed record `{props,
  default}`); SPEC-2 §8 (every node closed); `schema-deltas.json`, `publishedSchema`;
  `Rhizomatic.Term.pSchema`.
- The question: does the Schema parser accept `name` and `alg`, and do they enter the hash?
- What the spec says: S6 says yes to both. SPEC-5 §7 lists `props` and `default` only, and §8
  makes the record closed.
- Readings: (a) accept and hash them (S6); (b) closed `{props, default}`; `name` and `alg` live
  on the definition delta and on the registry wrapper only.
- My choice: (b). `publishedSchema.schemaJson` carries `name` and `alg`, yet its blob
  `expectedSchemaHex` holds `props` and `default` only, and the reading hashes of G14 match
  only without them.
- What settled it: contradiction, decided by vector: S6 against `publishedSchema` and against
  `fix-expand-with-reading`.
- Proposed spec text: in S6, "A Schema's `name` and `alg` ride its definition delta and its
  registry entry. They are not keys of the SPEC-5 §7 profile and never enter `schemaHash`."

### G27: Which definitions the loader considers, and the fixture of `pinnedRef`
- Where: ERRATA-3 S3, S6; SPEC-3 §5; `schema-deltas.json`, `published`, `publishedSchema`,
  `pinnedRef`; `Rhizomatic.Load`.
- The question: (a) the bootstrap gathers every delta filed under `definition` at the entity.
  Does the HyperSchema loader skip a filed delta that has no `rhizomatic.hyperschema.defines`
  pointer (for example a Schema definition at the same entity)? (b) What does it do with a
  chosen definition that lacks `name`, `alg` or `term`, or carries two of one? (c) Which delta
  set and registry does `pinnedRef` run against? The file has no fixture and no `schemas`.
- What the spec says: S6: "the only difference ... is which roles the loader extracts".
  Nothing for (b) and (c). SPEC-3 §5.2 says a malformed lens binding fails the read.
- Readings: (a) filter by the `defines` role of the kind before choosing; or choose first, then
  fail on the wrong kind. (b) fail; or skip to the next definition. (c) the `eval-expand.json`
  fixture and schemas (its expected bytes show that file's deltas); or nothing.
- My choice: (a) the `defines` pointer itself must target the requested
  entity with context `definition`, the pattern of SPEC-3 §5, and only such entries count (my
  first version accepted any `defines` pointer, review finding 4); (b) fail the load, as §5.2
  does for a binding; (c) the `eval-expand.json` fixture and schemas.
- What settled it: nothing for (a) and (b). For (c), the expected bytes: they decode to
  `movie:matrix` with the `eval-expand.json` deltas.
- Proposed spec text: give `pinnedRef` its own `fixture` and `schemas`. In S3, "The loader
  considers only entries that carry its kind's `defines` pointer. A chosen entry without exactly
  one `name`, `alg` and `term` fails the load."

### G28: Level 1 needs more specs than SPEC-0 §5.1 names
- Where: SPEC-0 §5.1 ("Level 1 — Evaluator: ... pass all evaluation vectors (SPEC-2, SPEC-3,
  SPEC-5)"); the files of `vectors/l1-eval/`.
- The question: which documents a Level 1 witness must implement.
- What the spec says: §5.1 names SPEC-2, SPEC-3 and SPEC-5. The `l1-eval` files also need
  SPEC-9 (`aliased`, a PROPOSAL), SPEC-14 §5 (`actsFor` parsing), SPEC-17 (anchored reads, a
  PROPOSAL), SPEC-1 §6 (validity at `now`) and ERRATA-3 S6 (Schema definitions as deltas).
- Readings: implement only the three named specs and fail four files; or implement what the
  vectors need.
- My choice: what the vectors need, because the brief defines Level 1 as every `l1-eval` file.
- What settled it: contradiction: §5.1 against the contents of `vectors/l1-eval/`.
- Proposed spec text: in §5.1, "Level 1 ... (SPEC-2, SPEC-3, SPEC-5, and the parts of SPEC-9,
  SPEC-14 §5 and SPEC-17 that `vectors/l1-eval/` exercises)." Or promote the two proposals.

### G29: Alias closure details that no vector reaches
- Where: SPEC-9 §2, §3, §4.1; `Rhizomatic.Eval.aliasMappings`, `slotDeclarations`.
- The question: (a) must the `rhizomatic.alias.slot` pointer of a mapping carry the context
  `rhizomatic.alias.mappings`, and the declaration's pointers their contexts? (b) A
  declaration with two slots or two concepts: cross product? (c) A delta that is both a
  mapping and a declaration: does it count as both?
- What the spec says: §3's well-formedness rule names roles and target kinds only. §2 shows
  contexts in the pattern but states no rule. Cross product is stated for mappings only.
- Readings: (a) check contexts or ignore them; (b) cross product or reject; (c) both or neither.
- My choice: (a) ignore contexts; (b) cross product; (c) both.
- What settled it: nothing. Every fixture delta has one slot, one concept, the shown contexts.
- Proposed spec text: "Contexts on alias pointers are conventional and ignored by the closure.
  A declaration pairs each slot with each concept of the same delta."

### G30: Duplicate pairs in a relation signature
- Where: SPEC-9 §5; `eval-aliased.json`, `signatures`; `Rhizomatic.Eval.relationSignature`.
- The question: a delta with two EntityRef pointers that give the same `[role, context]` pair:
  keep both, or one?
- What the spec says: "the array of `[role, context]` pairs ... sorted bytewise by canonical
  CBOR encoding". It does not say set or list.
- Readings: keep duplicates (a sorted list); drop them (a sorted set).
- My choice: keep duplicates.
- What settled it: nothing. No signature case has a duplicate pair.
- Proposed spec text: "Duplicate pairs are kept; the signature is a sorted list."

### G31: The anchor analysis: its output, its reason codes and their order
- Where: SPEC-17 §5; `eval-anchored.json`, `analysisCases`; `Rhizomatic.Anchored.anchorAnalysis`.
- The question: (a) the reason codes and when each applies; (b) which reason wins when a term
  has two faults; (c) the order of `anchors`; (d) whether `anchors` holds the anchors of
  `fix` bodies and of `expand` children reached through the registry.
- What the spec says: §5 gives the rules in a table. It names no reason codes. The vector uses
  `aliased`, `reflection`, `result-sort` and `unknown-schema`. "result-sort" has no rule in §5:
  the table never says that a DSet-sort term is unanchored. `actsFor` is "already refused by
  core/1", with no code.
- Readings: (a) infer the codes from the vector; (b) the first fault in some walk order; (c)
  sorted or discovery order; (d) the top term only, or through the registry.
- My choice: (a) `result-sort` when the top term is DSet-sort; `unknown-schema` when a `fix`
  or `expand` names no registered schema; `aliased` for any `aliased` StrMatch; `reflection`
  for an `inView` without a usable pin; `acts-for` for `actsFor` (my own code). (b) result
  sort first, then a depth-first walk in term order, first fault wins. (c) sorted by UTF-8
  bytes, without duplicates. (d) through the registry: `fix` entities, and the `inView` pins of
  every body that the term can reach, with holes bound by the nearest `fix`.
- What settled it: vector for (a) on four codes, (c) on two cases, (d) on `a hole bound to the
  entity named root`. Issue #258 (2026-12-11) settled (b) and `acts-for`: SPEC-17 §5 now holds the
  closed list and the order, and the vector holds terms with two faults. This changed the code: a
  `resolve` of a DSet-sort term is `result-sort`; an `expand` is checked role, input, reading,
  schema body; an `inView` without a pin fails before its predicate.
- Proposed spec text: add a "Reason" column to the §5 table with the code of each refusal, add
  the row "a DSet-sort result: unanchored, `result-sort`", and state the order of checks.

### G32: What counts as a pinned `inView` conjunct
- Where: SPEC-17 §5, `inView` row; `Rhizomatic.Anchored`.
- The question: (a) is a lone `hasPointer` (no `and`) a "conjunction"? (b) Does
  `hasPointer{role: R, targetEntity: G}` pin, or only a `hasPointer` with `targetEntity` alone?
  (c) Do nested `and`s flatten into one conjunction?
- What the spec says: "a `select` whose predicate is a conjunction with at least one usable pin:
  a conjunct `hasPointer{targetEntity: G}`".
- Readings: strict (only `and` nodes, only the one-field form); lenient (a one-conjunct
  conjunction, any `hasPointer` that sets `targetEntity`, nested `and`s flattened).
- My choice: lenient on all three. Each lenient form still restricts the sub-term to deltas
  that point at G, so the closure lemma holds.
- What settled it: vector for (a) (`a lawful-striker mask names the grants entity` pins with a
  lone `hasPointer`). Nothing for (b) and (c).
- Proposed spec text: "a conjunct is a predicate reached from the top through `and` nodes only.
  A pin is a conjunct `hasPointer` whose `targetEntity` is G, whatever its other fields."

### G33: An anchored read at `now`: the scope over which set?
- Where: SPEC-17 §4, §6; SPEC-2 §5; `eval-anchored.json`, `readCases`, `expectedMembers`.
- The question: is `S(E*)` taken over the admitted set D, or over the effective set `D_now`?
  An expired negator is in the first and not in the second.
- What the spec says: §4 defines `S(E)` over "the deltas the selection admits". SPEC-2 §5
  filters at `now` first. §3 calls a selection pointwise; validity at `now` is pointwise too,
  but the text does not call it a selection.
- Readings: S over D, then evaluate at `now`; or S over `D_now`.
- My choice: S over the admitted set D, then evaluation at `now` over that scope.
- What settled it: nothing. Every fixture delta is valid at the read time 38, so both readings
  give the same members.
- Proposed spec text: "Validity at `now` is part of the selection: `S(E)` of a read at `now` is
  taken over `D_now`." Or the other reading, with a vector that holds an expired negator.

### G34: A bound on discovery rounds
- Where: SPEC-17 §6 ("the number of rounds is at most the expansion depth plus one");
  `Rhizomatic.Anchored.anchoredRead`.
- The question: what a reader does when discovery does not settle.
- What the spec says: the bound follows from the schema DAG. It names no limit and no error.
- Readings: trust the DAG and loop; or stop after a fixed count with an error.
- My choice: at most the expansion depth plus one rounds, as §6 says. The
  depth is computed from the term through the registry; a reference cycle is an error. My first
  version stopped after a fixed 64 rounds and refused a valid chain of depth 65 (review finding 7).
- What settled it: spec. SPEC-17 §6: "the number of rounds is at most the
  expansion depth plus one". The check `anchored/depth-70-chain` builds a chain of 70 schemas;
  the anchored read equals the whole-set read.
- Proposed spec text: none for the bound. §6 could add: "Past that bound the
  reader fails loudly; with a valid registry it never does."
### G35: Choices that Haskell forced
- Where: SPEC-1 §2.1, SPEC-2 §3, SPEC-5 §3; `Rhizomatic.Term.compareCanon`, `Rhizomatic.Resolve`.
- The question: number type, string order, map order, and the type of `count`.
- What the spec says: one number type, IEEE-754 doubles; strings ordered by UTF-8 bytes; map
  keys sorted by encoded bytes.
- Readings: none that differ on the vectors, given the spec.
- My choice: every number is a `Double` (the L0 witness already had no integer constructor), so
  `count` is a `Double` built from an `Int` and `sum` folds `Double`s from the first candidate.
  Strings are `Data.Text` (text-2.0, UTF-8); its `compare` is by code point, which equals the
  UTF-8 byte order, so no custom comparator is needed. Delta sets are `Data.Map` keyed by the
  hex id, so iteration is ascending by id; no operator result depends on it except the
  `merge` fold order, which the spec pins to ascending id anyway. Map keys of every CBOR output
  are sorted by the L0 encoder.
- What settled it: spec (SPEC-2 §3 and SPEC-5 §3). Logged as the brief asks.
- Proposed spec text: none.


### G36: The `expected` echo has two HView shapes
- Where: `vectors/README.md` (describes no echo); `eval-hview.json` and `eval-aliased.json`,
  each case's `expected`; `test/EvalTests.hs`, `normalizeEcho`.
- The question: how a runner compares the `expected` echo of an HView result.
- What the spec says: nothing. `eval-hview.json` writes each entry as `{"id": ...}`.
  `eval-aliased.json` writes each entry as a bare id string. Neither echo shows the `negated`
  flag, even for `group-threads-annotate-tags`, whose note says the entry carries it.
- Readings: compare both shapes as entry ids; or treat the echo as prose and skip it.
- My choice: compare it. The runner turns each echo entry into its id, so both shapes compare.
  DSet echoes are `{"ids": [...]}`; annotate echoes add `negated`. The review asked for it.
- What settled it: nothing.
- Proposed spec text: one echo shape for every file, written in `vectors/README.md`, with the
  `negated` flag when the entry has it.

### G37: A reading order can read the source, while SPEC-17 says it cannot
- Where: SPEC-17 §5 (table row "`resolve`, every reading order: no source access"); SPEC-5
  §3 (`byPred(Pred, then)`); SPEC-9 §4.1 (an `aliased` closure reads the ambient input);
  `Rhizomatic.Anchored.anchorAnalysis`.
- The question: is a read anchored when a Policy orders by `byPred` with an `aliased` role?
- What the spec says: the SPEC-17 table says reading orders read nothing. A `byPred` predicate
  may hold an `aliased` StrMatch (SPEC-2 §3.1 bans only `inView` there), and its closure reads
  the alias mappings of the ambient input, which lie outside the root's scope.
- Readings: (a) anchored, as the table says; (b) unanchored, `aliased`, like an aliased role in
  a gather.
- My choice: (b). Under (a) the review's counterexample picks a different value: the
  whole-set read picks `older`, the anchored read picked `newer`, because the scope held no
  mapping. The check `anchored/alias-reading-order` now refuses the read as unanchored. The
  analysis also walks the reading of each `expand`, since resolution applies it to the child.
- Also open: what "the ambient input" of an alias closure is at the `resolve` boundary. SPEC-9
  §4.1 defines it for gather terms only. I use the input of the enclosing read.
- What settled it: contradiction: the SPEC-17 §5 row against SPEC-9 §4.1 and SPEC-5 §3. The
  steward settled it on 2026-12-11 (issue #258, ERRATA-5 R11): a reading order has no alias
  closure, so evaluation refuses such a reading before any entry is compared, and the analysis
  calls the read unanchored. The properties are read in ascending name order, then the default.
  The vectors pin both (`eval-resolve.json` rejects, `eval-anchored.json` analysis cases).
- Proposed spec text: in the SPEC-17 §5 table, "`resolve`, reading orders: no source access,
  except a `byPred` predicate that holds `aliased`, which makes the read unanchored". In SPEC-9
  §4.1, "inside a Policy, the ambient input is the input of the read that resolves".

## Harness

I read `.github/workflows/ci.yml` and `tools/check-all.mjs`, as the rules allow.

### H1: A level raise needs an edit in `contracts/` that a clean-room builder cannot make
- Where: CI run 48700715331, job "Contracts, inventories and harness tests";
  `contracts/materialization/validate.mjs`, lines 215 to 220.
- What happened: the job failed with `AssertionError: witness level changed haskell, 0 !== 1`.
  The log names `validate.mjs`. I read lines 195 to 236 of that one file at `HEAD`, by
  `git show`, as the rules allow.
- What I learned: the validator reads `towers.witnesses` from a data file of the
  materialization packet. For each witness it asserts `witness.level ==
  witness.json.conformanceLevel`. So the packet keeps a copy of each witness's level, and a
  level raise in `witness.json` turns this job red until the copy changes too.
- Why I did not fix it: the copy lives under `contracts/`. The clean-room rule forbids me to
  read that directory, and the brief forbids me to restore its removed files. I did not open
  the data file, so I do not know its name.
- What it needs: the steward changes the Haskell `level` in the packet's `towers.witnesses`
  from 0 to 1, in this pull request.
- Resolved: the steward changed the copy to 1 in commit `0e826588`. I moved my branch onto it
  with index plumbing, so the removed file stayed off my disk.
- Proposed spec text: in `vectors/README.md`, "Bringing up a new witness": "A level raise also
  edits the level copy in `contracts/materialization/`." Better: the validator reads the level
  from `witness.json` alone and keeps no copy.

## Summary

Every file of `vectors/l1-eval/` passes: 16 files, 214 checks. The witness declares Level 1. Since
the review, the runner also compares every `expectedView` and `expected` echo, and 15 checks of
my own (`l1/review-rails`) cover the seven review findings.

Count by "What settled it", over G1 to G37 (after the review of PR #241):

| Settled by | Count | Entries |
|---|---|---|
| nothing | 19 | G1, G2, G4, G5, G6, G8, G10, G12, G15, G16, G19, G21, G22, G23, G27, G29, G30, G33, G36 |
| vector | 7 | G3, G11, G14, G17, G24, G31, G32 |
| contradiction | 7 | G9, G18, G20, G25, G26, G28, G37 |
| spec | 4 | G7, G13, G34, G35 |
| blocked | 0 | — |

The review moved G7 and G34 from `nothing` to `spec`: the spec decided both, and I misread it.

G16 is close to `blocked`. ERRATA-2 E15 says its rules are in git history. That history is not
on the forbidden list, but the public beta ships no history, so I did not read it.

The five guesses most likely to make two honest witnesses disagree:

1. **G22, when `absentAs` fires.** On zero entries only, or whenever the inner Policy is
   absent. `absentAs(c, conflicts(...))` over one value gives `c` under one reading and absent
   under the other. No vector separates them.
2. **G21, a Policy over zero candidates.** `all` and `merge(count)` can give absent, `[]` or
   `0`. A named property with no deltas is common, so two witnesses will meet this soon.
3. **G18, a Schema without `props`.** The vectors omit `props` while SPEC-5 §7 requires it.
   Whether `{"default": P}` hashes like `{"props": {}, "default": P}` is open, so two witnesses
   can give one reading two content addresses.
4. **G33, the scope of a read at `now`.** `S(E)` over the admitted set or over `D_now`. An
   expired negator is in one and not in the other, so membership digests differ.
5. **G37, an alias inside a reading order.** The SPEC-17 table calls the read anchored, and
   then the anchored read and the whole-set read pick different values. A witness that follows
   the table gives a wrong answer with no error.
