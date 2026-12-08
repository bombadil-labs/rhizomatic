# ERRATA & Decisions — SPEC-7 (Derivation)

> The portability layer this file defers is now drafted:
> [07-derivation-abi.PROPOSAL.md](07-derivation-abi.PROPOSAL.md) (status: proposal, not adopted).

## G1 — v0 derived authors are native functions

SPEC-7 §7 already concedes that host-language-native functions are "conformant locally but not
portable claims-of-identity". v0 implements exactly that tier: a derived function is a host
closure `(HView, root) -> [substantive pointer lists]`, identified by a declared `fnId` entity
(the content-addressed WASM artifact replaces the declared id when the ABI lands). Everything
else in the lifecycle is implemented for real: binding installation, provenance emission,
emission policies, budgets, the loop guard, and pure-replay verification.

## G2 — The derivation host wraps the reactor

Folded into SPEC-7 §6 (2026-06-11); history in git.

## G3 — Provenance pointers and deterministic timestamps

Folded into SPEC-7 §5 (2026-06-11); history in git.

## G4 — Emission policies

Folded into SPEC-7 §5 (2026-06-11); history in git.

## G5 — Pure-replay verification

Folded into SPEC-7 §4 (2026-06-11); history in git.


## G6 — `rhizomatic.derived.from` is a hash, not the view (issue #168)

- §4 said that replay compares `rhizomatic.derived.from` with the input view's canonical hex.
- §5, SPEC-2 §3 and the ABI proposal say that the pointer carries a content hash.
- Both implementations followed §4. The pointer held the canonical hex of the queued snapshot.
- When an earlier binding in the same drain had changed the watched view, that snapshot was not
  the view that the function read. In each other case, the two were the same view.
- Each derived delta held the content of each input delta as the HView renders it: its id,
  author, pointers, timestamp and signature.
- Decision: the pointer is the content address of the canonical HView bytes of the view that the
  function read.
- §4 now says "content hash". No migration ships.
- The id changes for each derived delta that carries `rhizomatic.derived.from`.
- The id also changes for each delta that the host builds to name such a delta, for example a
  policy negation.
- A suspension delta keeps its id.
- The Lean 4 kernel of GitHub user stevefan found this (finding 3).

## G7 — Reserved roles in a function output (issue #177)

- A function could return a pointer with the role `rhizomatic.derived.from`. The host then
  appended the genuine pointer with the same role, and the signed delta held two.
- The TypeScript verifier read the first match. It refused a receipt that its own host signed.
- The Rust verifier accepted the receipt when any match was correct.
- Decision (Myk, in chat, 2026-11-30): `rhizomatic.derived.from` is one reference to one input
  view. A function must not write a role of the host's provenance family.
- Decision (Myk, in chat, 2026-11-30): a function output can use a `rhizomatic.` role only from
  a named allow-list. The list starts with the `rhizomatic.alias` family (§8).
- §9 now states the allow-list and the refusal. §4 now requires exactly one
  `rhizomatic.derived.from` pointer in a receipt.
- On a refusal, the host suspends the binding and names the refused role with
  `rhizomatic.derived.refused` on the suspension annotation.
- A function that wrote another `rhizomatic.` role now suspends its binding. No function in the
  code, tests, demos or vectors wrote one.

## G8 — Policy negations carry provenance (issue #180)

- §5 requires the three provenance pointers on every derived emission, supersede negations
  included.
- Both hosts wrote a policy negation with only the `negates` pointer.
- Decision (Myk, in chat, 2026-11-30): each policy negation carries `rhizomatic.derived.by`,
  `rhizomatic.derived.from` and `rhizomatic.derived.under`.
- Decision (review of PR 185): the three provenance pointers come first, then `negates`.
- A function output can hold a `negates` pointer. With `negates` first, a function emission
  could equal the policy negation of the same prior in the same trigger.
- Ingest then answered `duplicate`. The host did not record the function emission as live, and
  no later trigger negated it.
- A function emission ends with `rhizomatic.derived.under`. A policy negation ends with
  `negates`. So a policy negation never equals a function emission.
- `rhizomatic.derived.from` on a negation names the view that the function read in that
  trigger.
- §5 said that a second negation of a negated prior dedupes to the same id. For a fixed
  binding, author and prior, the negation id changes only when the view hash differs.
- The hosts negate each prior at most once during a single host run. They remove a prior from
  the record of live emissions before they write its negation. §5 now says this.
- The TypeScript host removed the prior after the write. A subscriber that ingested during the
  write caused a second negation with another view hash. The review of PR 185 found this.
- The id of each policy negation changes. No migration ships.
- Gap (closed): the record of live emissions was in memory. It started empty when a binding was
  installed. After a restart, the host did not negate the emissions of the earlier run.
- Decision (Myk, in chat, 2026-12-01): resolve the restart gap.
- At install, the host now rebuilds the record from the store. The rebuild writes nothing.
- On a second install, the binding delta has the same id and dedupes.
- It reads the target index for the binding name. It does not scan the store.
- A delta goes into the record when its signature verifies for the derived author. It must
  also end with `rhizomatic.derived.under` to the binding.
- A policy negation removes a delta from the record only when its signature verifies for the
  derived author. A negation by another author, or a function emission that holds `negates`,
  does not.
- The reactor admits an unsigned delta that names the derived author. The rebuild ignores it.
  The review of PR 188 found this.
- The host kept the record this way before, without a restart. §5 now says how it rebuilds it.
- The host computes the key of a recorded emission from its pointers before the three
  provenance pointers. That is the key that the host computed when it wrote the emission.
- Gap: a running host does not record an emission of its own derived author that arrives
  from another host. After a restart, the rebuilt record holds it. So the two records differ
  for a deployment that shares one seed between hosts.
- Gap: an unsigned copy of a policy negation can arrive before the host writes the signed
  one. The store keeps the unsigned copy (issue #190). A running host has dropped the prior
  from its record. A rebuilt record holds the prior, and the host negates it one more time.
- Gap (closed, G10): install did not read a `rhizomatic.derived.suspended` annotation. After a
  restart, a suspended binding ran again, and its trigger count started at zero.
- `verifyPureDerivation` and `verify_pure_derivation` do not verify a policy negation. The
  replay rebuilds function emissions only. This stays so.


## G9 — Several sources reach one binding through one composed HyperView

- Decision (Myk, in chat, 2026-11-30): a binding has one input view; composition of sources
  happens at the HyperView layer.
- §5 now says how a function reads several sources. The tests in `derivation.test.ts` and
  `derivation.rs` (module `composition`) prove it in TypeScript and in Rust.
- The fixture: a root `pair:ab` with one membership delta for each of `sensor:a` and
  `sensor:b`. The term uses `expand` along the `member` role into the schema `Sensor`.
- The function reads the readings in both nested views and files their sum.
- A new reading that points only at `sensor:a` triggers the binding. Under `supersede`, the
  host negates the prior emission once.
- The reactor refreshes a root when a delta points at an entity of its support, or negates a
  delta that does. The fixture's term is anchored and has no lowering hook. For such a term,
  the support is the scope of the anchored read. That scope holds each entity that the view
  expands.
- A reading for `sensor:z`, which the pair does not compose, refreshes nothing. The binding
  writes nothing.
- The receipt replays against the composed view. A function that returns a wrong sum does not
  replay. A new reading in one child changes `rhizomatic.derived.from`.
- TypeScript and Rust give the same `rhizomatic.derived.from` for the fixture view.
- The provenance pointers hold no dedicated root pointer. This is true for an emission and
  for a policy negation.
- A receipt can still name the root. A function output can point at it.
  `rhizomatic.derived.under` names it when the binding name equals the root id.
- In the fixture, the view id is the root, and the canonical view bytes hold it.
- Gap: `verifyPureDerivation` and `verify_pure_derivation` do not compare their `root`
  argument with the view id. For a function that does not read the root, a wrong root also
  verifies. A test pins this.

## G10 — A suspension survives a restart (issue #187)

- Decision (Myk, in chat, 2026-12-01): a suspension survives a restart; a negation of the
  annotation lifts it; the annotation carries a real time.
- Steward choice: only a delta that the derived author signed counts.
- Before, the suspended flag was in memory only. Install set it to false and did not read the
  suspension annotation. The annotation had timestamp 0.
- The annotation is testimony, not a pure emission. No replay rebuilds it, so it needs no fixed
  timestamp.
- `DerivationHost` now takes a clock: `new DerivationHost(reactor, clock)` in TypeScript and
  `DerivationHost::new(reactor, clock)` in Rust. The clock gives ms since the Unix epoch. It
  has no default.
- `DerivationHost` in Rust no longer implements `Default`, because no clock is a default.
- A clock value counts only when its magnitude is at most 8.64e15, the range of a date in ms.
  Any other value, NaN and infinity included, counts as 0.
- `timestamp` and `validFrom` of the annotation hold one time: the larger of that value and the
  guard. The guard is the latest time of the binding's counting annotations, plus one.
- So two annotations of one binding never share a time. A repeat suspension never collides
  with an earlier one, even when the clock goes backwards.
- The guard gives a strictly later time while annotation times stay below 2^53. Number
  rounding can make the step smaller than one. A store with a derived-author annotation at or
  above 2^53 is outside this promise.
- Both implementations store positive zero when the calculated annotation time is zero.
- For clock values -10 and then NaN, the times are -10 and then 0.
- A pure emission and a policy negation keep timestamp 0. The binding record keeps timestamp 0.
- A delta counts for a binding when its signature verifies for the derived author. A binding is
  suspended while a counting annotation of it has no counting negation.
- The host reads one level. A negation of a lift has no effect on the host.
- The host reads the target index for the binding name. It does not scan the store.
- Install writes nothing beyond the binding record. On a second install, that record dedupes.
- A running host reads the rule again at each trigger while the binding is suspended. Only a
  suspended binding pays for that read.
- `isSuspended` and `is_suspended` answer the flag in memory. After a lift, they answer true
  until the next trigger.
- The trigger count starts at zero at install and on resume. This is also true after a restart
  without a suspension. So the budget limits the triggers of one host run, not the binding's
  life.
- A lift is a delta signed by the derived author that holds a `negates` pointer to the
  annotation. A `reason` pointer after it does not change this.
- The rebuild of live emissions (G8) reads only the negations of an emission. A lift negates an
  annotation, so the rebuild does not read it.
- A test proves that the record after a restart equals the record without a restart. It runs
  with and without a `reason` pointer on the lifts.
- An operator lifts with exported functions: `makeNegationClaims` and `signClaims` in
  TypeScript, `make_negation_claims` and `sign_claims` in Rust. The target index for the
  binding name gives the annotation id.
- Options considered and not taken:
  - A. A counter on the annotation. It needs a new pointer in `rhizomatic.derived.*`.
  - B. A pointer from a later annotation to the lift that it follows. It needs a new role.
  - C. Timestamp 0, and a repeat suspension negates the lift. The host reads negation chains.
  - An optional clock with a zero default. A Rust host would then write time 0 by default.
- Gap: a running host does not read an annotation that arrives while the binding runs. A
  restart reads it.
- Gap: an unsigned copy of an annotation can arrive before the host writes it. The signed
  annotation is then a duplicate, and the store keeps the copy (issue #190). The copy does not
  count, so the binding resumes at its next trigger. With a real clock, the claims of an
  annotation are hard to guess.

## G12 — Two emissions share a key exactly when they hold the same pairs (issues #189, #218)

- G11 is left for issue #191.
- §5 called the key of a `keyed` emission "the sorted set" of its `(entity id, context)` pairs.
- Both hosts kept a repeated pair twice. So an emission that names `(a, c)` twice and one that
  names it once had different keys.
- Each host joined the pairs into one string: U+0001 between id and context, U+0002 between pairs.
- TypeScript sorted the joined pairs by UTF-16 code units. Rust sorted them by UTF-8 bytes.
- An entity id and a context can hold U+0001 and U+0002 (SPEC-1 §2.1). So two different lists
  of pairs could give one string.
- Example 1, an id: `(U+10000, c)` and `(U+E000, c)` joined like one pair whose id holds both.
  TypeScript matched the id with U+10000 first. Rust matched the id with U+E000 first.
- Example 2, a context: `[(a, x), (b, y)]` joined like `[(a, "x" U+0002 "b" U+0001 "y")]` in both
  hosts.
- Then a new emission negated a prior about other subjects.
- Decision (steward, review of PR 217): §5 defines the key by equality. Two emissions have one
  key exactly when they hold the same pairs, each the same number of times. A repeated pair counts.
- Decision (steward): the form of the key inside a host is the host's own matter. It must never
  let two different keys compare equal.
- §5 states no order. With a form that cannot collide, the order of the parts changes no answer.
- Both hosts now give each part its length in code points and a colon. Both sort the pairs by
  code point, id first.
- Both hosts compute the key from the signed claims, at a trigger and at install alike.
- The key is never written to the store or signed. Existing deltas keep their IDs. Replaying a
  former collision can change a later negation's target and ID.
- A keyed binding negates fewer priors only where two of its old joined keys collided. A separator
  alone changes nothing when the old keys never collided.
- When signing fails, Rust now preserves that emission's matching priors. Earlier writes from the
  same output remain.
- No shared vector format covers the derivation host. Both witnesses hold the same tests with the
  same inputs and the same expected negations.
