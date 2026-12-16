# Coverage cases · preview.1

Astra and Fable derived these outcomes by hand against [chapter 04](../../spec/alg2/04-coverage.md).
See the [review record](../../docs/alg2/status.md#chapter-04) for attribution.
They are logical fixtures. Receipt authentication and the encoding of commitments are inputs
to these cases. The cases require no network, PDS account, live identity or clock.

## 1. One request

Use a public component Lab at revision v1 in history mode. Let a be the Ref of
[body A](assertion-bytes.md#a--one-fact). Ask for body at key {ref = a}.
H denotes the singleton result with the attached key and A's header. E is the typed empty set.
Use independent snapshots for the rows below. A complete empty answer in one row does not
assert that A belongs to that snapshot.

C(X) represents a trusted complete receipt committing to X. U is a trusted statement of
unavailability. Each has qualification unknown unless changed. A prime indicates a second trusted
issuer. Call the issuers L and L′. Accept L, and also L′ where specified. Assume established
observations for each with exactly the listed receipts for q unless otherwise stated. An observation
with no receipt for q establishes silence unless the case specifies an observation failure.
A supplied H includes A's bytes unless explicitly omitted. A dash means no response was delivered.
Each operation runs independently. On probe success the table abbreviates the single row by its
disposition. Its key, component Lab and qualification are implicit.

| Case | Receipts | Supplied response | Probe | Strict read |
|---|---|---|---|---|
| hit | C(H) | H | complete | H |
| miss | C(E) | E | complete | E |
| omitted-empty | C(E) | — | complete | incomplete |
| lost-body | C(H) | H without body | complete | incomplete |
| lost-row | C(H) | E | complete | incomplete |
| extra-row | C(E) | H | complete | incomplete |
| outage | U | — | unavailable | incomplete |
| silence | none | — | incomplete | incomplete |
| stale | only C(H) for v0 | H | incomplete | incomplete |
| wrong-clock | only C(H) for validity at time 0 | H | incomplete | incomplete |
| wrong-scope | only C(H) for a private binding | H | incomplete | incomplete |
| untrusted | C(H) plus an untrusted U | H | complete | H |
| retry | C(H) twice | H twice | complete | H |
| corroboration | C(H), C′(H) | H | complete | H |
| trusted-silent | C(H), L′ established silent | H | complete | H |
| trusted-unreached | C(H), L′ lookup failed | H | incomplete | incomplete |
| lost-silence | C(H), L′ silence pinned but its evidence omitted | H | incomplete | incomplete |
| disagreement | C(H), U′ | H | incomplete | incomplete |
| digest-conflict | C(E), C′(H) | H | incomplete | incomplete |
| inventory-conflict | C(H), C′(H) with none-observed | H | incomplete | incomplete |
| missing-dissent | pin C(H), U′ but deliver only C(H) | H | incomplete | incomplete |
| missing-agreement | pin C(H), C′(H) but deliver only C(H) | H | incomplete | incomplete |
| unpinned | C(H) with no basis for the receipt set | H | incomplete | incomplete |

Corroboration keeps two receipts. Retry keeps one. The hit, retry and corroboration rows have
the same strict answer. Losing one of the two authorities in a separately authorized new binding
can give a new successful answer. It cannot reproduce the corroboration basis.

A receipt from L serves the same q for the reader trusting L and the reader also trusting L′.
Start with trusted-silent. L′ then issues U′ about the same v1. Replaying the earlier pin gives H.
A new observation including U′ yields disagreement. The source revision and L's receipt are unchanged.
A reader accepting only L can still obtain H under that reader's binding.

Two authentications by L of the same C(H) tuple give one receipt with two pieces of evidence.
Replacing one authentication changes that evidence while preserving the receipt identity.

## 2. Two stores and one offline copy

Use Review and Archive as components. In Review, assertion n has a single pointer with role
negates, target Ref(a) and no context. In Archive, m negates n. Neither needs the target body
to answer incoming. Read the union at the key (Ref(a), role negates). N is the matching
occurrence of n with the key attached. Use complete, covered responses except where changed.

1. Review returns {N} and Archive returns ∅. The union returns {N}. Keep Archive's empty lookup.
   Repeat Review in a nested union. There are still two component requests. If Archive also
   acquires n at a new revision, the result is still {N} with two contributing components.
2. In the original union, ask next at Ref(n). Review returns ∅ and Archive returns the occurrence
   of m. The two requests together reveal the counter-withdrawal. A package dropping m while
   keeping its receipt refuses incomplete at this second strict read. A receipt for Ref(a) cannot
   answer Ref(n). Changing to a policy that never asks about n can avoid the second request.
3. In the first request replace Archive's receipt by an accepted unavailable statement at a new
   revision. Probe returns (Review, complete) and (Archive, unavailable), both with the requested
   key and their own qualifications. Strict read refuses incomplete. With no Archive receipt both
   operations refuse incomplete. With an explicit Review-only binding the answer is {N} in Review.
4. At a new Archive revision the same incoming response is empty under preview.1 and the inventory
   reports other-profiles-observed. Review reports none-observed. The union still returns {N}.
   Probe preserves both qualifications. Binding Archive as preview.2 in this invocation instead
   fails invalid-binding before either component is consulted.
5. A supplied child binding widening the public union to include a private component gives
   `invalid-binding`. A call naming a private slot absent from the caller's declarations gives
   `invalid-program`. Both fail before data access. An undisclosed private withdrawal never
   changes a public result with unchanged public requests, responses and coverage.
6. A parent reads body(a) as H in Lab. Its child inherits history and narrows to LabSubset at the
   same source authority and revision, excluding a. With independent coverage of E in LabSubset
   both reads succeed. The parent receipt alone gives incomplete for the child. Reusing the name
   Lab for this restriction or supplying a child override to validity at time 10 gives `invalid-binding`.
   A permitted union of Lab and LabSubset retains both lookups and returns H.

## 3. Exact keys and time

Let b be the Ref of [body B](assertion-bytes.md#b--order-context-and-exact-values), the only
body in component Run. Its second pointer has role "to", target Entity(41 hex) and context Some("c").
Supply complete responses with the necessary receipts for each invocation.

| Case | Request | Expected |
|---|---|---|
| no-keys | body with zero keys | ∅, zero requests |
| batch | batch all with the singleton empty record | one header for b, one request |
| unconstrained | incoming at the entity, no constraints | position 1 |
| explicit-none | same target with context None | ∅ |
| same-occurrence | same target with role "x" and context Some("c") | ∅ |
| lower | pointers at b, validity at 0 | positions 0 and 1 |
| upper | pointers at b, validity at 10 | ∅ |
| inbound | incoming at the entity, validity at 10 | ∅ |
| history | pointers at b, history | positions 0 and 1 |
| authored | body at b, history restricted to authored ≥ 0, exclude untimed | ∅ |
| different-request | reuse only the unconstrained receipt at explicit-none | incomplete |

Queries with no stated time use history. Every result includes its own key. Under history, b's
authored time −1 is independent of its lower validity bound 0. A program that filters candidates
to authored ≥ 0 after a history read leaves its other history requests unchanged.

An authorized inventory also containing a foreign-profile record reports other-profiles-observed
under both history and validity at 10, even with an authored-time cutoff excluding all local bodies.
No interpretation of the foreign record's time fields is required.

## 4. An answer changing under inspection

Use one component, revision and scope throughout each row. All invoked receipts and commitments
agree with their own individual rows. The first read is body(a) yielding H with witness A unless
specified. In all cases a refusal ends the compound evaluation without a partial answer.

| Second observation | Expected |
|---|---|
| pointers(a) returns the one pointer of A | success |
| pointers(a) returns ∅ | incomplete at the second read |
| author(K) returns ∅, where K is A's author | incomplete at the second read |
| incoming at Bool(true) with role "x" returns ∅ | incomplete at the second read |
| incoming at Bool(true) with role "y" returns ∅ | success |
| Probe for pointers(a) reports unavailable with matching qualification | success, unavailable |
| Probe reports none-observed after first receipt reported unknown | incomplete at the probe |
| pointers(a) supplies a different body at a, with another requested key missing | identity-conflict |

Reverse the first two reads in the second row. The empty pointer read alone has no contradiction.
The body lookup now exposes it. Move the empty pointer answer to another component and the two
answers are consistent. The conflict row is symbolic, as in [chapter 01](values.md).

A sibling call reading pointers(a) as empty under another name for the same coordinates succeeds
alone and refuses incomplete after body(a) returns H. The same applies to a cached answer.
If a demanded response supplies an unequal body at a and also fails its own digest check, the
encountered conflict with A still wins.

For a single pointers(b) response include only position 0 of B with its body and a matching
one-row digest. The response passes the individual check. Its witness B implies position 1 too.
The instruction therefore refuses incomplete without another lookup.

### A contradiction inside recursive acquisition

Start at a and b. Ask for incoming negates at each reached Ref in one component. Follow every
edge. The response at a is empty. The response at b includes a pointer of n negating b, with the
complete body of n also negating a. Both responses have matching commitments and pass individually.

- In either root order n is reached. Its incoming lookup completes empty. The missing row at a
  implied by n gives incomplete at this instruction.
- Change only the response at n to expose two unequal bodies at one Ref in the authorized evidence.
  Both root orders reach the conflict. The result is identity-conflict in both orders.
- Instead omit the receipt for the lookup at b. That request now fails individually. It supplies
  no edge to n. With no other route to n, the answer is incomplete. No conflict behind n is observed.

## 5. Proofs and receipt changes

Use [P, P2 and C](proofs.md) for A. Each step is a new revision with fresh coverage.
Initially the proof index has P. Next it has P and P2. Both answers authenticate K.
The second answer contains two proof rows. A digest of signer keys would miss this change.
Adding C produces three rows and two signer keys. Dropping P2 from those rows while replaying
the three-row receipt refuses incomplete. A fully checked invalid proof contributes no row.

Put A alone in one component and P alone in another. Both complete proof answers are empty.
Union of the two answers is empty. A new authorized snapshot with both A and P can verify P.
A caller needs coverage from that new snapshot before using its answer.

## 6. What backs each response at Withdraw?

Use the [21 questions in table order](receipts.md#4-which-question-did-the-archive-answer)
and the [fixed observations](receipts.md#all-21-questions-at-withdraw).
Give the checker one question at a time, with its established
coverage, the standalone typed response and the canonical
bodies behind its rows in that component. Keep the key on
every row. A proof row carries its own proof. For these cases
no transport or program execution is needed.

The next table uses the letters in [the handoff](handoff.md#1-what-to-trust-for-this-exercise).
A number after a body denotes the position of the pointer
within that body. A dash gives an explicit empty set with
the exact response type. Positions in this table start at
zero, including the question number.

| Question | Component and index | Row witnesses in result order | Response octets |
|---:|---|---|---:|
| 0 | R body O1 | O1 | 251 |
| 1 | R proof O1 | O1 with K's proof | 374 |
| 2 | R pointers O1 | O1 at 0, O1 at 1 | 397 |
| 3 | E pointers E | E at 0 | 196 |
| 4 | M incoming measurement O1 | b at 0, a at 0 | 402 |
| 5 | M incoming budget E | b at 1, a at 1 | 382 |
| 6 | M body a | a | 251 |
| 7 | M proof a | a with J's proof | 374 |
| 8 | M body b | b | 251 |
| 9 | M proof b | b with J's proof | 374 |
| 10 | M body n | n | 251 |
| 11 | M proof n | n with J's proof | 374 |
| 12 | M incoming negates a | — | 114 |
| 13 | M incoming negates b | n at 0 | 243 |
| 14 | M incoming negates n | — | 114 |
| 15 | A incoming negates a | — | 114 |
| 16 | A incoming negates b | — | 114 |
| 17 | A incoming negates n | — | 114 |
| 18 | A body b | — | 130 |
| 19 | A body n | — | 130 |
| 20 | A proof n | — | 82 |

All 21 responses pass individually. There are 16 rows,
including four Proof rows. Compare each digest to its own
receipt. For transcription only, concatenating the standalone
responses in this order gives 5,032 octets with SHA-256
`d2708b6a292bab794997763f47d9c9ab57765616a2539fe94d895a33dd9c7eee`.
The concatenation has no role in checking a response.

- In 4 and 5, b precedes a by Ref even if a arrives first.
  The key includes context None. Each row needs its own
  containing body. Neither question needs O1 or E as a
  witness. The two different positions lead back to the
  same two mapping acts.
- In 13 the role and target agree on one occurrence of n.
  The key omits context. Only n is required. A missing b
  body does not block this check. Withhold n instead and
  require `incomplete`. The 243 octets have digest
  `984097a433563a670343d3af7ca6464cb57f799a11dfd603603cbd82bba4bd07`.
- In 17 remove the explicit response but keep every coverage
  body and signature. The probe remains complete. The
  individual response check gives `incomplete`. The 114
  octets of 14 are byte-identical and work with 17's own
  coverage. Substituting 14's coverage for 17's fails.
- At Restore, A at revision 02 has m. Ask 17 again with
  that revision and fresh coverage. Its one row needs m at
  position 0, without n. The 243 octets have digest
  `6dcf9a3d34fb7030f4743c15e9eedfe623c62f64cece4f64bb87f79242d50cb2`.
  Neither the old decision with the new rows nor the new
  decision with the old rows can establish this response.
- In a separate deliberately misleading case, supply m
  alongside the explicit empty answer and commitment for 17.
  The empty response still passes individually. Here m
  supports no row. Its delivery alone adds no edge and
  implies no row under [04 §4](../../spec/alg2/04-coverage.md#4-deciding-a-request).

### The digest can agree with a bad row

Use independent cases with matching complete commitments,
including deliberately misleading ones. Give each different
observation of the same issuer and q a fresh token and pin.
Use source 53, revision 01 and boundary 50 in hex, history
and no cutoffs unless varied. Use K as issuer observed by J
as in [receipts §2](receipts.md#2-evidence-bodies).
Use [bodies A and B](assertion-bytes.md) and the proof names
in [the proof cases](proofs.md). Here A and B are assertions,
distinct from the archive component and the mapping names.
For location use [O1, L and C1](at-references.md#1-source-and-observer).

| Question | Value rows in order | Response octets | SHA-256 |
|---|---|---:|---|
| pointers B | positions 0,1 | 269 | `c775e24701e8b63c830c7298dc497ee47c43aeb11df5297ff029dcbc0201a3e2` |
| pointers B, partial | position 0 | 185 | `8126dca48eed490ec0825aba68320f99c94e81aff1db6eeb7bcf2fc27182e7ff` |
| incoming Entity(41 hex), no constraints | B at 1 | 161 | `c87b463bd2f8f006108f32ba773e23df5b055ad21c069214e74c447266668fe6` |
| author K | Header A, Header B | 378 | `421c9caf6598d076225412e0c8fd67de322535b92d4239b7f12e8ffb314c0f65` |
| all, batch authorized | Header A, Header B | 301 | `f159afd560a5cbaedeca6654e9b6b6ea1d1cacc95769c2f0f0dea50a0dfa94cb` |
| location ("at", L) | O1 at 0, version C1 | 340 | `bf22f1086b2d44fed392b9c72602abac5b21a81cbf56f932e60a2392294a4af5` |
| proof A | P | 374 | `e554e4435c5769968028771ef50777f30bc8d94cb3a7c76c046967d013ab9b18` |
| proof A | P, P2 | 666 | `214cdf183ba2c8b7b34946b913297c8c3871c509308cd7d81d56086d8ddecba2` |
| proof A | C, P, P2 | 958 | `d72109e5d850b807aa05b45b629fc5d8ed612a4cea35a4215ccd1930747259fc` |

Both Headers claim K. A has no authored time so it comes
before B, even though B has the smaller Ref. Proof bytes
put J’s signature first and distinguish both signatures by K.

All pass the individual check. The partial response fails
the later consistency check in §4. B exposes position 1
even when the response omits it. By contrast each edit below
fails **individually**, even with a fresh receipt for the
edited set. Keep the actual supporting bodies fixed unless
varied.

1. Attach B's key to [A's Header](typed-bytes.md#3-the-body-index)
   when asking for A. Or ask for B and attach B's key but
   return A's Header. Or erase B's authored time in the batch.
2. At B report position 0 with the values from position 1.
   Ask incoming at Entity(41 hex) with role "x" and context
   Some("c") and supply position 1 with the requested key.
   The role "x" occurs only at 0.
3. Return O1 at L with version C2 in the row. The location
   key still matches. O1 does not support the change.
4. Put K in the signer field of C's row. Or replace the
   media of P by "application/octet-stream". Or change the
   last octet of P from 06 to 07 and include that item as
   a verified row. A rejected candidate would supply no row
   when building an index. A delivered row claiming that
   candidate verified invalidates the response.
5. Ask for A. Return B's key with B's Header and supply both
   bodies. The 254-octet response has digest
   `26ea770389e96e010224a0d58483d5d711e50fd05e86dd38fcdcdcb5a6dc71c5`.
   The row agrees with itself and answers another question.
6. Return P's row for A with its matching commitment. Omit A,
   then supply only B. P still verifies over A's Ref. Neither
   delivery holds A in this component.
7. Ask for author K in history. Accept K observed by J and J
   observed by K. K's observation S′ = [q, J, 11, []] reports
   J's silence. The response has the one Header of S′.
   Z′ = K's receipt [q, 2, D′] commits to it. P′ = J's
   observation [q, K, 12, [Z′]]. Tokens are hex. Coverage is
   complete with J silent. Without S′ among the supplied
   candidates the response is `incomplete`. Supplying S′
   there makes it pass.

D′ is the response digest. The member of P′ is the Ref of Z′.

| Item in case 7 | Octets | Ref or SHA-256 |
|---|---:|---|
| q | 94 | `f79507f848ea62fa7a9509d86c5eee7b35258990d1567064b654ea5c85bc619f` |
| S′ | 249 | `2d8619a073fae7a9d66645182e63e9af1ae5647f9fd7a49d53a0a2819ffe3cbd` |
| Response D′ | 254 | `4e800dd129fa3a7c8a018f44d86a44b8a1b062c6f7ed50ca28c532585626717d` |
| Z′ | 244 | `b7b031534eff8b73918839db08451066a0db590cbaeb56e2708bea49d46e0a0b` |
| P′ | 283 | `3fe97630138ec4f6c85d96816249fbad7abce3b4f3c50ebd3fce7f4e2b2b9256` |

## 7. What can a failed request still reveal?

Compare the evidence of several already demanded questions.
Use [04 §4](../../spec/alg2/04-coverage.md#4-deciding-a-request)
and [06 §4](../../spec/alg2/06-receipts.md#4-checking-portable-evidence).
These are checks on the evidence at hand. No new question
follows from this comparison. In particular, the
[implied-row test](#4-an-answer-changing-under-inspection)
remains separate.

### One inventory, two questions

Take the [body request and evidence C and O](receipts.md#1-question)
with [H](typed-bytes.md#3-the-body-index) and A. Call this
strict demand **D**. Its qualification is unknown. Use a
second demand **V**, a probe. Change just the index to
pointers in the same question, obtaining v. Accept K,
observed by J. U2 is K's receipt [v, 2, null]. Y2 is J's
observation [v, K, 10, [U2]]. U1 and Y1 replace 2 by 1
and token 10 by 11. Tokens are hex. Members are raw Refs.
Use independent pins and each body's author proof.

| Item | Octets | SHA-256 |
|---|---:|---|
| v | 93 | `4adaea22376c9a283625e2bae1dbab385d42f2f9081df3cb2549f9eaa41f9cf7` |
| U2 | 210 | `5a7393e654a1ecb5dabd0e31755798caf87856787a0405f939bee0bc21e76cce` |
| Y2 | 282 | `6131253be1ac703d185212bea17ce03e34085f7e922447703bc51d05c5ded7e9` |
| U1 | 210 | `ef15430398a1b93e92b763d7aee687dab1483c46498e463fcabf16febd643c34` |
| Y1 | 282 | `9125b9a84bbf9fe91ac4121c83f83759f8d1142a66fe2e59dbe4bd10dab187c7` |

D and V with Y2 agree on inventory. D has H and V reports
unavailable. The probe takes no pointer rows, even though A
is present. V with Y1 alone also establishes unavailability.
D with that V gives `incomplete`. The two reports
about the inventory must agree even when the questions differ.
Here both reports are by K.

Start each row afresh with D and V under Y1. Vary only V
unless stated. Rebuild the affected evidence with fresh
tokens, proofs and pins. Use distinct component names when
needed. Check in either order.

| Variation | Joint check |
|---|---|
| Also make D a probe, retaining O and C | incomplete |
| Ask V at the Ref of B | incomplete |
| Add the cutoff [3, 0, false] to V, excluding untimed A | incomplete |
| Change only V's source from 53 to 54 hex | passes |
| Change only V's revision from 01 to 02 hex | passes |
| Change only V's boundary from 50 to 51 hex | passes |
| Give D source 53 and revision 0102, V source 5301 and revision 02, all hex | passes |

The last two inventories have equal concatenations of raw
coordinate payloads and different source and revision pairs.
In another variation use V as a strict demand with a complete
receipt for A's actual pointer at 0. Qualification 2 agrees
with D. Qualification 1 gives `incomplete` even though both
sets of rows are right. The pointers response for A is
184 octets with digest
`eb2b14e73c11aa4efa17ac76f3766ce22fc14aeb67657bf4c86e4119781513ae`.

Ask D's question again as a probe under a different component
name with its own pin. Ux is K's receipt [q, 2, null]. Yx is
J's observation [q, K, 30, [Ux]], token in hex. D is complete
and the probe is unavailable. Both report qualification 2.
The joint check **passes** and keeps both reports. Change
only the receipt in the probe to qualification 1, with fresh
evidence, and it gives `incomplete`.

| Item | Octets | SHA-256 |
|---|---:|---|
| Ux | 206 | `33f26a74d6408cd188aac066ed86166c7e17275289129d86cd1b7ee4a1913d19` |
| Yx | 278 | `1afce2cd7b6032f935622b6d8570f5835b5eb67021e82f0961dc2c4dbb778f3f` |

Here q is D's exact request. The two names have independently
authorized bindings with distinct trust choices. Keep each
pin fixed within its binding.

In a fresh run keep D and give the probe a complete receipt
[q, 2, digest of E] for the [empty answer E](typed-bytes.md#3-the-body-index).
Use a new observation by J, token 32 hex, and fresh proofs
and pin. Both report complete. The joint check passes and keeps
the digest of H for D and the digest of E for the probe.
The probe supplies no rows. No comparison here establishes
that both claims are true.

### How far does a conflict travel?

Start again with D and V under Y2. For each symbolic case
identify just the two named Refs in the joint comparison.
Keep every individual lookup, address and signature at its
real Ref. In the first table neither side alone has a
collision. The symbolic comparison tests what happens
**after** determining which bodies were encountered.
It cannot supply a missing body or authorize a lookup.

| Change | Pair compared at one address | Joint check |
|---|---|---|
| None | A and U2 | identity-conflict |
| Omit J's proof on Y2 | A and U2 | incomplete |
| Omit J's proof on Y2 | A and Y2 | identity-conflict |
| Omit K's proof on U2 | A and U2 | identity-conflict |
| Offer B alone at the lookup for U2 | A and B | incomplete |
| Pin B in place of Y2 and deliver B | A and B | identity-conflict |
| Omit H, still supply A | A and Y2 | identity-conflict |
| Replace H by the typed empty set, retaining C | A and Y2 | identity-conflict |
| Remove D's pin, still supply A | A and U2 | identity-conflict |
| Keep D's pin but withhold O and A | A and U2 | incomplete |
| Make D a probe | C and U2 | identity-conflict |
| Use Y1 in place of Y2, changing the qualification | O and U1 | identity-conflict |

In the second case Y2 is encountered but U2 is never reached.
In the fifth, B fails the expected address check. In the
sixth, B is an ordinary assertion at the demanded address.
It cannot establish an observation, but it was encountered.
In the tenth, a key naming A supplies no body.

The same comparison applies inside one demand. Use D alone.

| Change to D alone | Pair compared | Joint check |
|---|---|---|
| Omit K's proof on C | A and C | identity-conflict |
| Remove D's pin | A and C | incomplete |
| Remove D's pin, supply A and B | A and B | identity-conflict |

Now use two strict demands. Take D and the partial pointers
answer for B in §6 with its own coverage in a different
source. Both pass individually. Identify A and B symbolically
and get `identity-conflict`, including with both responses
missing or with both observation pins missing. Change the
second demand to a covered empty response for an absent body
and still supply B as unused evidence. The same conflict wins.
Without the collision the unused B adds no row.

Finally take D and a strict proof request for A in a different
source with a commitment to P's row. Hold A only for D.
This gives `incomplete`. Supplying A for the proof request
as well makes both pass. Their equal body bytes agree on
identity. Each demand must still establish its own membership.

### A correct key on the wrong row

Use the independent cases of §6 with fresh matching commitments.
Every attached key below is the requested key. Supply both A
and B where either is used. Also supply the new body where
specified. Each single row is supported under another key.
All four responses give `incomplete`.

- Ask author K. Change only A's claimed author to J, obtaining
  AJ. Return AJ's Header with its own Ref and author J.
- Ask pointers at B. Return A's pointer at 0 with A's Ref.
- Ask location ("at", L). Give K one pointer with role
  observed, External("at", L followed by the letter x, C1)
  and no context. All three times are absent. Call this
  body X. Return X's pointer at 0.
- Ask proof at A. Return [Q](proofs.md#three-positive-proofs),
  K's valid proof of B, with B's Ref and signer K.

| Item | Octets | Ref or SHA-256 |
|---|---:|---|
| AJ | 78 | `4b44cb244b5316e94b88b6c609f3a04f4c455d18b119676016e0ebdae0af2707` |
| author response | 254 | `e868e1705b3d70e83f428db6c8b4a8127a7e56f24867a24ab3f417d819308695` |
| pointers response | 184 | `19c00f1b4d29561fb36e4966c5056616f0a201d8fe1bd09dcbeff0b81985e873` |
| X | 201 | `3d647d56159a37b785945b105125ad39ccb78e5a67c3552911351f93cca53a1a` |
| location response | 341 | `4c0be0d2ed9b7c48c8486398ec06bb515da5b212afdb8308d3d90866a3513798` |
| proof response | 374 | `665bf8972f3142f9050b009f0f43f902bc32c3affa3edab4b687439fff04b0dd` |
