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
