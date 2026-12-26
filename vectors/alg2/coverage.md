# Coverage cases · preview.1

Astra and Fable derived these outcomes by hand against [chapter 04](../../spec/alg2/04-coverage.md).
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

### Expired correction

In a separate complete component, hold [body A](assertion-bytes.md#a--one-fact)
and just one correction by K, with no proofs. The correction has no authored
time or lower bound, upper bound 10, and one pointer with role `negates`,
target Ref(A) and no context. Use the same revision for all three invocations
of [correct](../../spec/alg2/08-discovery.md). Supply A's Ref as the sole
candidate, the same component for all three sources, the single role
`negates` and a rule that always suppresses.

At time 9 and under history the incoming correction has no suppressor.
Expect no survivors. At time 10 its upper bound excludes the correction
from incoming, while A has no upper bound. Expect just A's Ref to survive.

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

## 8. Which missing rows can a reader prove?

Every strict answer here has its own matching commitment and
passes [the individual check](#6-what-backs-each-response-at-withdraw).
The [joint check](#7-what-can-a-failed-request-still-reveal)
also passes. Now apply [04 §4](../../spec/alg2/04-coverage.md#consistency-and-refusal).
Use only bodies and verified proofs behind actual strict rows.
Compare within an answer as well as across answers. An empty
answer can disagree with another one without contributing
any evidence of its own.

Unless stated, use source 53, revision 01 and boundary 50
in hex, history, no cutoffs and the authorities of §6 with
qualification 2. Supply the matching body for each row.
Use the exact key on every row and an explicit typed set
for every miss. Take each variation afresh, changing the
commitments, tokens, proofs and pins as needed. For unequal
reports on the same q use independently authorized bindings
with different names and trust choices as in §7. Keep each
pin fixed within its binding. Check both demand orders.

### Two positions with the same pointer

Use [A](assertion-bytes.md#a--one-fact) and its Ref a.
Write R for Ref(a) and N for Entity with the same 32 octets.
T claims author K and has no times. These are all its
pointers in order.

| Position | Role | Target | Context |
|---:|---|---|---|
| 0 | x | R | None |
| 1 | x | R | Some("c") |
| 2 | y | R | None |
| 3 | x | R | None |
| 4 | x | N | None |
| 5 | y | R | Some("d") |

Ask these nine questions together. All agree. For incoming,
include only the constraints named. The position sequences
are in **result** order. Pointer comparison examines context
before position.

| Index | Key | Answer |
|---|---|---|
| body | Ref of T | Header of T |
| pointers | Ref of T | 0,2,3,4,1,5 |
| incoming | R | 0,2,3,1,5 |
| incoming | R and role x | 0,3,1 |
| incoming | R and context None | 0,2,3 |
| incoming | R, role x and context None | 0,3 |
| incoming | R, role x and context Some("c") | 1 |
| incoming | R, role y and context Some("c") | empty |
| incoming | N | 4 |

These 22 rows use one body. In the sixth answer position
3 is required even though its pointer equals the one at 0.
Returning 0 alone there gives `incomplete` even when it is
the only question. Returning **empty** there alone passes,
even with T supplied unused. Keep that empty answer and add
only the last answer. Its row at 4 establishes T and both
positions are now missing. The result is `incomplete`.
Change the last answer to a probe with the same complete
receipt and the pair passes.

The eighth answer stays empty even though T uses role y
and context Some("c") on separate pointers. No pointer
at R establishes a body at a. Adding an empty body(a)
answer to the nine still passes.

| Body or standalone response | Octets | Ref or SHA-256 |
|---|---:|---|
| T | 313 | `3b0bba3f1abf4d319ffc8266c193021e24e25be30633d4ce174a5936672bff23` |
| body T | 251 | `1127f5acf5f2ffc1a58042b178d8e610a131c085b70a5b2f6510777afc0f9e7e` |
| pointers T | 786 | `992803ac048beb469628039dc73dcbc850202516e09b3c2636b514f19df6b1f3` |
| R | 686 | `1ff61b267b0a468efb28880eb99913c3a788fdc4bbe1ac0e167ba03aecf6a64d` |
| R and x | 467 | `78c5d607b192f801d78f83a23207db7b14adbea37b550d8077677f6f4cdaa8d2` |
| R and None | 467 | `9b0077cc3e056392a0b4cddbc6147e6bc5de4e919d4423040ee1a097b05ebc61` |
| R, x and None | 362 | `0c56f9cfc6398c85d5c2e656230f0f3c5f242b814a61ad2edddbb7d73904c2af` |
| R, x and c | 248 | `7e14c4ae871dc3d7a10554c691639746272d349f77c3ba81b01d7469a377c134` |
| R, y and c | 126 | `d70fd52f899a680e857f219188af5c51cb77a5f82c12ec0152db99b596bb0bf4` |
| Entity | 222 | `ba76756b8ae8ad032fae46ea5e23e70c41a2d968979a10aace716d6306e6d701` |
| R, x and None, partial | 244 | `b2080d42a5a96d85f8b461ca39d60264bc4d1bb17819c3c13826fe6e845f40f9` |

### Equal counts, different evidence

Use [A and B](assertion-bytes.md) and the [proofs of A](proofs.md).
These comparisons start independently. Each side of a pair
is one strict answer unless specified.

| Answers in the same scope | Joint row test | Why |
|---|---|---|
| all with A only, all with B only | incomplete | Each lacks the other Header. Batch is authorized. |
| author K with A only, body B with B | incomplete | B claims K too. |
| body A with A, proof A empty | passes | A alone establishes no proof. |
| proof A with P only, proof A with P2 only | incomplete | Two proofs by K, one missing on each side. |
| proof A with P and P2, proof A with C, P and P2 | incomplete | The first omits J's co-signature C. |
| proof A with C alone, body A empty | incomplete | Even a co-signature row needs A. |
| proof A with C, P and P2 twice, body A with A | passes | Three distinct proofs, one body. |

For the last row repeat the same three-row response at
two demand positions. The proof in a coverage observation
or receipt supplies no proof row. In §6 edit 7, once S′ is
also supplied for its Header, add an empty proof answer at
S′ under the same coordinates. It passes even with K's
signature on S′ in the evidence establishing coverage.

Use the [two versions at L](at-references.md#1-source-and-observer).
Keep the location answer of §6 with O1 only. Add the Header
of O2 through body. Now the location answer lacks O2 at 0
and the pair gives `incomplete`. With both rows it passes.
O2 precedes O1 by Ref. The location key omits version.
By contrast incoming at X1 requires O1 at 0 alone even
when the reader has established O2. Incoming at X2 cannot
omit O2 at 0.

| Location response | Octets | SHA-256 |
|---|---:|---|
| O1 only | 340 | `bf22f1086b2d44fed392b9c72602abac5b21a81cbf56f932e60a2392294a4af5` |
| both versions | 563 | `3bf4dcda5009ffd5012e0d22cb8bf9a4db9f888b3e85e0a7f4bde2f9db2b853c` |

### Which archive answer must change?

Start with all 21 Withdraw demands in §6. They agree.
The empty archive body answers at b and n coexist with
the mapping source's positive answers there. Now vary
only the evidence about the [counter-withdrawal m](handoff.md#1-what-to-trust-for-this-exercise).
Use the handoff's qualification 1 throughout. Treat the
deliberately inconsistent additions as separate exercises.

| Evidence beside the empty answer at 17 | Result |
|---|---|
| Supply m unused for 17 | passes |
| Also ask body(m) in the archive at revision 01 and return its Header | incomplete |
| Supply that Header only under another name for exactly the same coordinates and time | incomplete |
| Supply the Header instead under revision 02, or a different source or boundary | passes |
| Supply the Header only under the additional cutoff [3,0,true] | passes |
| Supply the Header under [3,0,true] and also give 17 that same cutoff | incomplete |

The cutoff admits untimed m. It still changes the scope.
Two different cutoff sets remain distinct even when both
admit m. With [3,0,true] on one side and [3,1,true] on the
other the answers pass. So do identical triples except
for the treatment of untimed bodies when only the side
that admits m supplies the Header. Compare qualifications
before those restrictions as in §7.

The Header requires the incoming occurrence at position 0
of m in the same view. At Restore use revision 02 for
both questions and the positive answer at 17 from §6.
They agree. Only m is needed to support both rows.

| Standalone response | Octets | SHA-256 |
|---|---:|---|
| archive body m | 251 | `86ab774c86b0e5ad8a76ca74cba30b444849915c4771414ec098362ae4ee1fc0` |
| archive incoming negates n | 243 | `6dcf9a3d34fb7030f4743c15e9eedfe623c62f64cece4f64bb87f79242d50cb2` |

Passing these checks cannot expose a consistent omission
when none of the answers supplies the missing evidence.

## 9. Which component reported availability?

Use [04 §4](../../spec/alg2/04-coverage.md#probe).
Each report is a record. Its fields in order are component
Text, disposition Text, key with its exact input record type,
and qualification Text. Use the words in chapters 04 and
[06](../../spec/alg2/06-receipts.md#2-two-ordinary-assertions).
The digest of a complete answer stays in the evidence.
The probe consumes no index response.

### Six questions, three keys

At [Withdraw](receipts.md#4-which-question-did-the-archive-answer)
take the slot in order M, A and the three incoming keys from
[§6](#6-what-backs-each-response-at-withdraw) questions 12–17.
Each has role Text "negates" and target Target holding a Ref.
Omit context. Here a and b name the mapping acts. By Ref the
keys sort b, a, n. Use the same signed statements as in the
[withdrawal file](handoff/withdrawal.cbor). All six say
complete and none-observed. Five commitments agree on the
empty response. Question 13 has a different commitment.

For tracing, number the demands from zero, taking each key in
order and then each component in slot order. These numbers
refer to the following sequence, not to the order in §6.

| Demand | Key | Component | §6 question |
|---:|---|---|---:|
| 0 | b | M | 13 |
| 1 | b | A | 16 |
| 2 | a | M | 12 |
| 3 | a | A | 15 |
| 4 | n | M | 14 |
| 5 | n | A | 17 |

The answer sorts A before M. In result order its demands
are **1,3,5,0,2,4**. The inverse, 3,0,4,1,5,2, would credit
the first report to a question about a. Project each row
to its key. The three groups of contributing report positions
are [0,3], [1,4], [2,5]. The last leads to 17 and 14 in §6.
The two identical commitments there belong to different q.

Repeat each change in a separate evaluation.

- Reverse the slot and rearrange the demands accordingly.
  The answer bytes stay fixed. The links now give 0,2,4,1,3,5.
- Replace just 17's evidence by T listing W from
  [receipts §5](receipts.md#5-did-the-archive-report-zero-rows).
  A reports unavailable at n. The key projection stays fixed.
  Withhold T's author proof instead of supplying a valid
  observation and the comparison refuses incomplete. No
  report relation, even for the other five.
- Start again from Withdraw. At questions 16 and 12 take
  K's receipts [q, 1, null] observed by J with fresh tokens
  41 and 42 hex respectively. Sign each body as its author.
  Keep all other reports. The answer is now A complete at
  a,n then unavailable at b, followed by M complete at b,n
  then unavailable at a. Result positions lead to demands
  **3,5,1,0,4,2**. The projection groups in key order are
  [2,3], [0,5], [1,4]. The first group now leads to 16 and
  13. Disposition sorts before key.
- Ask only A at n. Compare P alone, P with SJ, and P with
  PJ in [receipts §6](receipts.md#6-who-agreed-that-the-archive-answered).
  Each gives one identical complete report. Resolve its
  evidence to see J excluded, silent and agreeing with K,
  respectively. T alone gives one unavailable report.
  S2 alone cannot establish a report.

### One question, two names

Use the [body key of A](receipts.md#1-question). Here a
names the Ref of the small body in the assertion examples.
Take the probe U in [Basis §2](basis.md#2-a-strict-read-and-a-probe)
with component L. Use revision 01 hex and the other
coordinates of q. In T, K reports unavailable. In V, K
reports complete with the digest of E. J is established
silent in both. Qualification is unknown. Projecting each
report to the empty record gives the same singleton of
[36 octets](typed-bytes.md#2-two-relations-of-the-empty-record-type).
Changing the commitment in V to that of H also leaves
the report intact. A strict read still needs the response.

Next use two bindings in slot order Mirror, L at this same
q as in [§7](#one-inventory-two-questions). Give Mirror Yx
listing Ux and L the observation O listing C. Each accepts
K observed by J with its own trust choice. L sorts first,
complete, followed by Mirror, unavailable. Both qualifications
are unknown. Keep both pins. Replacing Mirror's report with
the same complete evidence as L still gives two rows.

For a different pair use Review and Archive from §2, now
asking for body at a. Use source octets 52 and 41 respectively,
revision 01 and boundary 50 in hex, history and no cutoffs.
Both commit to E. Give Review qualification 1 and Archive 0,
K observed by J with fresh observations. Archive sorts first
with other-profiles-observed, Review second with none-observed.

For the batch examples use L alone, batch authorized.
Take the [two key relations](typed-bytes.md#2-two-relations-of-the-empty-record-type)
for all. The empty relation needs no coverage. The singleton
needs one decision. Use a complete commitment to the empty
all response with qualification unknown. The probe returns
one report even though the committed response has zero rows.

### Standalone relations

These are [chapter 05](../../spec/alg2/05-typed-bytes.md)
values for comparison. A digest of a report relation is
never the commitment carried by one of its receipts.

| Relation | Octets | SHA-256 |
|---|---:|---|
| Three keys, also each key projection | 186 | `35b909a17fe9482fbfb36e3ace2b1836ea6f82728b4b7657f57474f4ba3a827d` |
| Withdraw | 527 | `5a734771b34589d369461abcbb85c2c01738fd84a97857ab2fd79109d4fc4aae` |
| 17 unavailable | 530 | `09015060853e7ab8358df625e2b6f63044223253ac2b251f5f25427761b69b7e` |
| 16 and 12 unavailable | 533 | `882855231e7c1a895e84bb7c637da815045d5e04ad83e310612cf7be200fd1d4` |
| No incoming keys, same schema | 101 | `34a1b5996a82432397adb797c588c7ca524317a454c4f7ce79abe334e31aa99d` |
| A alone at n, complete | 172 | `1886caf1bf54925502b6fa26f1b4c61acd987cb2654672fa4618a47198231b3a` |
| A alone at n, unavailable | 175 | `03f04fe77e098808a0995dbafe52fa3dfc5da0f9e202fa0ba40e95d1c833b353` |
| L unavailable | 149 | `fb4a75af32ef7d200c1be85bfb8e4ad5e0629fb25d2ca3526eeeb20665de99e0` |
| L complete | 146 | `a3434f26943cdf9825d23f43ad1c441177ba50fe1a87aa818c03c981bf4861e2` |
| Mirror and L, different dispositions | 209 | `1361d02bda45b322190e6545f6e36ae7184056052814b7e8d47d1ca1378ad9ed` |
| Review and Archive, different qualifications | 234 | `91a080b8184e0a46f346c1517be17e6f2c1a7282daf69a108eaaa14fd617ec6f` |
| No batch key | 85 | `e940e8b0fb3634dd4bd3be8ead2cc952a17cdf7ac016f1c3c2c7fea4ff586a4d` |
| One batch key | 106 | `b360d74a5a5cea73f8f8f8cca4d46483de7754aec81fbd618f1312344510eaa0` |

## 10. Who supplied the same row?

Take one [strict read](../../spec/alg2/04-coverage.md#strict-read)
at a time. Supply each component's own complete commitment,
typed response and row evidence, even for equal responses.
A miss has an explicit typed empty response. For new cases
use history, no cutoffs, boundary 01 hex, revision 01 hex
unless specified, and distinct sources given by the UTF-8
bytes of the component names. Use K as issuer, J as observer,
qualification 1 and fresh pinned observations with author
proofs as in [receipts §5](receipts.md#5-did-the-archive-report-zero-rows).
Treat changes as separate evaluations.

Number keys in value order and components in slot order
from zero. As in [§9](#9-which-component-reported-availability),
take the demands for one key together, then the next key.
Write (d,r) for the contribution of row r **within demand d's
response**. These numbers describe links in this exercise.
The union itself contains just the distinct (key, value) rows.

### One withdrawal, two copies

Use the [handoff](handoff.md#2-run-each-rule) coordinates
and the same three incoming keys and slot M, A as §9.
Keep the key set fixed even when a body is absent. The
demands are M and A at b, then at a, then at n. Write N
for the row at b from n's pointer 0, and D for the row
at n from m's pointer 0.

| Snapshot | Union in order | Contributions in that order | Completed misses by demand |
|---|---|---|---|
| Start | empty | none | 0,1,2,3,4,5 |
| Withdraw | N | (0,0) | 1,2,3,4,5 |
| Restore | N, D | (0,0) then (5,0) | 1,2,3,4 |
| Copy | N, D | (0,0) and (1,0) for N, then (5,0) for D | 2,3,4 |

At Withdraw use the six responses and the file evidence
from [§6](#6-what-backs-each-response-at-withdraw). Omit
just the response at demand 5, question 17. The strict
read gives `incomplete`. The probe of §9 still succeeds.
Omitting demand 1's empty response likewise refuses even
though M supplies N. An unused m at demand 5 with the
committed empty answer changes nothing.

At Restore use A revision 02 for all three archive questions.
For Copy start at Restore and give A revision 03 with
both n and m. M is unchanged. This is a separate exercise.
Copy has the same answer as Restore. Project to the keys.
The first key b has one contributing union row in either
run. Follow it to n once at Restore and twice at Copy.
Both copies lead to the same act. Reverse the slot at Copy.
N still has (0,0) and (1,0), now A then M. D now has (4,0).
The completed misses are now demands 2, 3 and 5.

### Two signatures by one key

Switch to [bodies A and B](assertion-bytes.md) and the
[proofs](proofs.md) P, P2, Q and C. Ask the proof index
at both Refs. B sorts before A. Use the slot Zed, Alpha,
Mirror in that order. Each entry shows one entire response
in row order. Supply the corresponding body wherever a
proof is returned.

| Key | Zed | Alpha | Mirror |
|---|---|---|---|
| Ref of B | empty | Q | empty |
| Ref of A | P, P2 | C, P | C, P2 |

| Union row | Proof | Contributions |
|---:|---|---|
| 0 | Q | (1,0) |
| 1 | C | (4,0), (5,0) |
| 2 | P | (3,0), (4,1) |
| 3 | P2 | (3,1), (5,1) |

Proof bytes sort C before P before P2 for A. A projection
to the key has groups [0] and [1,2,3]. The latter leads
to six distinct positions across three responses. Project
instead to (key, signer). P and P2 share K and still lead
to four positions. Now remove P from Zed's snapshot at a
new revision. The union stays fixed. P loses (3,0) and P2
now uses (3,0) for its Zed copy. Resolve the proof at each
position before comparing support.

Using the original table, give Mirror exactly Zed's
coordinates and clock instead, with independently pinned
reports. Both responses at A pass individually. Together
they give `incomplete` because each lacks a proof the other
establishes. Giving both names Zed's original responses
instead passes. Keep both names behind P and P2, including
both misses at B. Alpha still supplies C.

### A union can hide a missing pointer

Use T from [§8](#two-positions-with-the-same-pointer).
Ask incoming with target alone at Entity N and Ref R in
that order. Take components Left, Right. Both have T.
Each answers with position 4 at N and positions 0,2,3,1,5
at R. The union has those six rows in order. The row at
position 3 of T has contributors (2,2) and (3,2).
The identical pointer at 0 gives its own row.

- Remove just the response row at position 3 from Left
  at R and update its commitment. Right still supplies
  every row. Left's own witness implies the missing row.
  The read gives `incomplete`.
- Instead let Left answer empty at R and keep its row at N.
  The latter establishes T. Again require `incomplete`.
- Let Left answer empty at both keys, with T supplied unused.
  The read passes with the same six rows, each from Right
  alone. The two Left requests are completed misses.

### Standalone sets

Use [chapter 05](../../spec/alg2/05-typed-bytes.md).
These digests identify values for comparison. Each receipt
still commits to its own component's response at one key.

| Set | Octets | SHA-256 |
|---|---:|---|
| Start, also no keys of that type | 114 | `a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768` |
| Withdraw | 243 | `984097a433563a670343d3af7ca6464cb57f799a11dfd603603cbd82bba4bd07` |
| Restore and Copy | 372 | `2db2063f2b822a2f0c56b920e43085f218e9a300c8efcd2b26257ce971024e18` |
| Keys projected at Restore and Copy | 141 | `34b1811e652341464b5672fc0c75104594db41467da5d466bf46f21cbbdbc5ac` |
| Q at B | 374 | `27b2e99db09b8cf809ba72152c084f5654719224ce8a8028dbde34340aaaddbd` |
| P, P2 at A | 666 | `214cdf183ba2c8b7b34946b913297c8c3871c509308cd7d81d56086d8ddecba2` |
| C, P at A | 666 | `79d9bbcf90aba56b5562b5d5d165629c06e6a85c97fd7601315ef74d5301e6e7` |
| C, P2 at A | 666 | `3c093df58f5b7c27d3f78c2a7cf26ffa6a0ec963975207ac3685401093f486e9` |
| Q, C, P, P2 union | 1,250 | `115cf21b5fd919f4cbdea83f3d5491dcac55304191f55453c291de5a3b5fcf91` |
| Keys projected from the four proofs | 111 | `183e2a1920047d36dbfc3ed0195d2b077de3b554a40899a9f9559bb8a59bc866` |
| Incoming at N and R from T | 801 | `9fbe25fd961fd066ed6c686c54f4d104054b5b17eb7a2bc846e00de2bdcbaa07` |

## 11. Which questions leave the reader?

Use [04 §§1–5](../../spec/alg2/04-coverage.md) and
[06 §§1–4](../../spec/alg2/06-receipts.md). The caller
has authorized each use and pinned the observations
independently. Provide a separate keyed source of answers
and evidence for each name. In a probe only the caller's
pin function sees q. The evidence route sees Refs. For
strict the component's answer route also receives the
exact q for its key. The name selects the route locally.

### Ask the two stores

At Withdraw give the reader the keys of [§9](#six-questions-three-keys)
in delivery order n, a, b, a. Bind M and A as in
[handoff §4](handoff.md#4-what-must-travel). Ask incoming
with role negates and target Ref, omitting context. Generate
the questions from the binding and key relation. Do not
supply a table of questions for the reader to issue.

| Slot | Questions in demand order, numbered as in §6 | M receives on strict | A receives on strict |
|---|---|---|---|
| M, A | 13,16,12,15,14,17 | 13,12,14 | 16,15,17 |
| A, M | 16,13,15,12,17,14 | 13,12,14 | 16,15,17 |

For transcription, concatenate the six complete q in
demand order. Separately concatenate the six raw observation
Refs. Finally take the observation Ref followed by its
sole receipt Ref for each demand. Use no array headers or
separators between items. These checks fix the example,
without prescribing a transport or a schedule for hosts.

| Slot | Items | Octets | SHA-256 |
|---|---|---:|---|
| M, A | Questions | 678 | `c95f12b6d5e0e41315d944410f95bfcaeb8e2bbf4f42c044bc1fdfadd96e6a03` |
| M, A | Pins | 192 | `29d52f5e90daa9ad08e589e3824c9ddfd9bb776c309dcfcbb9a046eaa22174f1` |
| M, A | Evidence addresses | 384 | `50c0ceb8e73af518906d3bce707d3565005c1c0c63eba39cc40d6dc6b670e76f` |
| A, M | Questions | 678 | `20627e2f49d5097a70b1024f4bea168321499a764a822eaeea6449aed09c18a1` |
| A, M | Pins | 192 | `f34d41361899abb019f6cf4813e2977bebc5ef0fce717eb668fc1d06e5d5e944` |
| A, M | Evidence addresses | 384 | `4956e8b056170c267ef0130c07ec0c13f058abc9f65bf400647d78ad322e3eae` |

Probe and strict use the same pins and evidence addresses.
Only strict asks for the six responses. Recover the reports
of §9 and the read of §10 with all their links. No question
goes to R or E. There is no body request for b and no
request about m. The answer at 13 needs n as a witness.

Change one input per run.

- Withhold the response at 17. The probe still succeeds.
  Strict gives `incomplete`. The reader cannot supply the
  missing bytes by reusing the empty answer at 14.
- Lose the proof on the observation at 13. Both operations
  give `incomplete`. Reach the other five observations and
  their receipts. Do not follow 13's member.
- At Restore advance A alone to revision 02. Its three q
  now occupy 339 octets with concatenated SHA-256
  `bcec8560dbcfc62e072dabdcf6b42960ed77d319f0dddcd581c5de321698f416`
  in b, a, n order. M's q stay fixed. With the old pins for
  A both operations fail. With fresh matching evidence and
  responses, recover Restore of §10.

### One clock, two views of the same act

Take just the incoming key at b. Use validity at Time(0).
The first name M keeps its Withdraw coordinates and no
cutoffs. The second name Timed has the same source,
revision and boundary and adds [1,0,false]. Use fresh
pins derived exactly as in handoff §4 for these questions.
The assertion n has no validity bounds and no authored
time. The first response is the 243 octets of §6 at 13.
Timed supplies the 114-octet empty set. Then change only
false to true in a separate run, with fresh evidence.
Timed now returns the same row as M.

| View | Item | Octets | SHA-256 |
|---|---|---:|---|
| M | q | 113 | `17af16cfdf2b6b16464b66880f326008c66922577a4fae1f1c6f466cc692854c` |
| M | Observation | 302 | `596664b47508be77ed3e5b098d916b97af5a115d53223464165299fdc8200818` |
| Timed, false | q | 117 | `9c5f273ecb29fee4bbfb05fef153ee059e6699bc2205a70897791929cb8db37c` |
| Timed, false | Observation | 306 | `614b0b7a7c09aa958c8700fc00d9d49f5ace25156900ed54b2bbd826aa904990` |
| Timed, true | q | 117 | `bcc4cfdc10f1153d9014c7bbe7d94ed33770d3c545153785e48b01b22fd2c46c` |
| Timed, true | Observation | 306 | `7072e42a5733277b8a77f73f3fbd672190227c4d7eaf277129f383ece009bbc4` |

The union is the same in both runs. The group changes from
[(0,0)] with miss 1 to [(0,0),(1,0)] with no miss. Keeping
the old empty response after changing the flag fails against
the new commitment. Substituting the history pin for M's
validity pin likewise gives `incomplete`.

### One question on two routes

Use Mirror and L from [§9](#one-question-two-names).
The q delivered to each is byte-identical. Mirror reports
unavailable under Yx and L reports complete under O. Keep
both decisions in a probe. Strict gives `incomplete`.

Now give both names O and C, with H and A behind both.
The one strict row has both contributions. Drop A from
Mirror's reply alone. Even when the reader has A through L,
strict gives `incomplete`. Alternatively keep both replies
and omit O on Mirror's evidence route. Both operations
give `incomplete` even though L can supply that exact Ref.
No reply can choose a replacement pin.

## 12. When does a repeated question need another answer?

Use [04 §§3–5](../../spec/alg2/04-coverage.md),
[06 §3](../../spec/alg2/06-receipts.md#3-what-the-recipient-must-know)
and [the request table](../../spec/alg2/14-basis.md#2-the-request-table).
The caller authorizes every use in advance. Give each
component name one fixed binding throughout a run. Each
step stands for one demanded operation, in execution order.
Stop at the first refusal. Number steps and positions from
zero. These are local labels for the example.

### Ask about the withdrawal again

At Withdraw use the columns, incoming keys and signed
evidence of [§11](#ask-the-two-stores). Change the key
set and slot between operations. In the table, each
question number refers to [§6](#6-what-backs-each-response-at-withdraw).
Give each new (name, q) the next number starting at zero.
Keep that entry number beside every use. This order is
for following the example. Chapter 14 orders the portable
table separately.

| Step | Operation | Slot | Keys in value order | Questions | Entries |
|---:|---|---|---|---|---|
| 0 | probe | M,A | b,n | 13,16,14,17 | 0,1,2,3 |
| 1 | strict | A,M | b,a | 16,13,15,12 | 1,0,4,5 |
| 2 | strict | M,A | b,n | 13,16,14,17 | 0,1,2,3 |
| 3 | probe | A | a,n | 15,17 | 4,3 |
| 4 | strict | A | n | 17 | 3 |

- Step 0 reports A at b and n, then M at b and n.
  The four local demand positions are 1,3,0,2. All
  reports here and at step 3 say complete, none-observed.
- Steps 1 and 2 each yield N of [§10](#one-withdrawal-two-copies).
  Its contributor moves from (1,0) to (0,0). Both lead
  to entry 0, M's answer at b, backed by n at pointer 0.
  The completed misses are 0,2,3 then 1,2,3.
- Step 3 reports A at a and n. Follow the first report
  to step 1's completed miss at demand 2. The second
  leads to entry 3. For that entry retain probes (0,3)
  and (3,1) and strict misses (2,3) and (4,0), here
  written as (step, demand). Step 4 yields the empty
  incoming set. Neither probe consumes the empty response.

There are fifteen uses and six entries. Their first uses
ask 13,16,14,17,15,12. Their first strict uses ask
16,13,15,12,14,17. Concatenate the complete request bytes
without separators for the three checks below. The last
two checks are standalone typed relations.

| Item | Octets | SHA-256 |
|---|---:|---|
| Every use | 1,695 | `e61cb6d62f7d7d917e52ee361941c62fdad2026b05b2e53b4b75e2083f54972c` |
| First uses | 678 | `af4a655593a45c0c1849b105331971779909aa17cdf472a1cbdbeb92aab554de` |
| First strict uses | 678 | `c5d0f8fba78eff41eb9be1213b447cadf16446997fb938d430428bda36852423` |
| Step 0 | 385 | `cae7c8dc71370fbd14667272b72936c957ee6326948449985bb53d106da71c54` |
| Step 3 | 243 | `7108ed22a0a16426d2e9cb73bb6f11709103aca794e41a91f7894ef36d10aa96` |

Withhold the empty response at 17. The probe at step 0
still has its commitment. Refuse `incomplete` at step 2.
Withhold the observation proof there instead and refuse at
step 0. Neither run exposes even the earlier relations.
Run just step 0 and retain four commitments without any
response. In a separate evaluation use Restore with fresh
pins. The response at 17 now gives D from m. Step 2 has N
and D, step 4 only D. Step 0's reports are unchanged.

### An omission revealed later

Return to the small body A and its Ref a in [§7](#one-inventory-two-questions).
L holds D of §7, the complete body answer H. Mirror has
identical coordinates, its own binding and a complete
commitment to the empty body response E under token 32.
For L's pointers(a) use a complete commitment to the
empty pointers response under token 33. Use K observed
by J, qualification 2, tokens in hex and the author
proofs as before. Give each row below a fresh run.

| Item | Octets | Ref |
|---|---:|---|
| Mirror receipt | 239 | `29dc7025fb74957fbf39f564aa37cb4e78d2c83db287900542ff1e9bb48125a4` |
| Mirror observation | 278 | `6d91e2a6cf30e921b093ec7a682b112b0d0103d67da1347e4c4e2a9ca70860e0` |
| L pointers receipt | 243 | `527802e490d188eb6139213dd0bffb725b8d7c6f8bb91f9fc4f87f3911c16425` |
| L pointers observation | 282 | `92c056017c338bad962965b44484f9efc2187249c2459d73f78becc526b349c7` |

Write H, E and P for the corresponding strict operations.
A probe in front of a letter asks just for its report.

| Steps, in order | First refusal or result |
|---|---|
| Probe E, H, probe E | Pass. Both probes retain the digest of E and supply no rows. |
| Probe E, H, E | `incomplete` at 2. Even with its empty response supplied, A from H implies a Header there. |
| E, E, probe H, H | `incomplete` at 3. A now implies a Header at both names. |
| H, probe H, P | `incomplete` at 2. A implies its pointer. |
| P, P, H | `incomplete` at 2. The earlier omission is now provable. |
| P, P, H with just H's response withheld | `incomplete` at 2 from missing evidence. |
| P, P, probe H with A supplied only as an unused candidate beside the first P | Pass. No strict row establishes A. |

In the last case P's first response includes the extra
candidate. Repeat the E and H cases with Mirror narrowed
to a different boundary excluding A and fresh evidence.
All pass. Changing only the name never narrows a boundary.

In separate runs replace P by [V under Y2 or Y1](#one-inventory-two-questions),
an unavailable probe on L. H followed by V under Y2 passes.
Under Y1 the qualification disagrees and step 1 refuses
`incomplete`, in either order. A second probe of Y2 remains
unavailable. A strict use of its question refuses even
with rows supplied.

### Which conflict wins?

Use the symbolic identification of two Refs in the
[joint comparison](#how-far-does-a-conflict-travel) only.
Take P with unused B as candidate at step 0. At step 1 ask
for body(a) in slot L, Mirror. Withhold L's response and
pin but supply A as candidate. Mirror returns E with its
usual evidence. Compare A and B at one address. Neither
step has a conflict alone. Together they refuse
`identity-conflict` at step 1. Reach Mirror's evidence too.
Reversing the slot gives the same refusal. With no such
identification the reason is `incomplete`.

Now put a separate failing operation between those two
steps. Ask for body(a) under a third name with no pin,
no response and no candidates. Refuse `incomplete` there.
The later conflict lies outside the executed steps.

Finally take strict H at step 0, then strict P with unused
B at step 1. Both responses pass individually. At step 1
A implies a pointer missing from P. Comparing A and B at
one symbolic address also reveals an identity conflict
there. Require `identity-conflict` at 1. With their real
Refs require `incomplete` at 1.
