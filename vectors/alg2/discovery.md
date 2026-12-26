# Discovery and correction cases · preview.1

Astra derived these examples from [chapter 08](../../spec/alg2/08-discovery.md).
All examples are synthetic. Letters for assertions denote distinct Refs. Each example uses
one authorized history component shared across S, H and P unless specified. Every request
has a complete, consistent response, empty where no row matches, unless varied. Only the
specified roles apply. Tables abbreviate named records. Cases with cycles or unequal bodies
at one address are symbolic tests of the refusal rules.

## 1. A citation changes shape twice

Use seed f, role uses and these whole bodies. Positions start at zero. Context is absent.
Quoted targets are Text. Each row in a discovery result includes all five Pointer fields.

| ref | position | role | target |
|---|---|---|---|
| f | 0 | finding | "result" |
| a | 0 | uses | Ref(f) |
| a | 1 | inference | "narrow" |
| g | 0 | uses | Occurrence(a,1) |
| h | 0 | uses | Ref(g) |
| j | 0 | uses | Occurrence(a,9) |

- Whole mode returns just (a,0). Two incoming requests cover Ref(f) and Ref(a).
- Whole-and-parts returns (a,0), (g,0), (h,0). Reached Refs are f, a, g, h.
  Four pointers requests expose five positions. Nine incoming requests cover those positions
  and four whole Refs. Only three hit. Position 9 is never requested. A separate exact
  incoming lookup there finds j.
- Withhold pointers(a) or incoming at Occurrence(a,1). Mixed mode refuses incomplete.
  Withhold only pointers(h). Mixed mode still refuses. Whole mode succeeds in each variant.
- In a different snapshot remove f's body but keep all citations. A complete pointers(f)
  miss leaves the whole target available. Mixed mode returns the same three rows with eight
  incoming requests. No f position is inferred.
- Empty roles or empty seeds give no requests and no edges. With the single role "" and
  the original bodies, mixed mode requests pointers(f) and two incoming keys. Both miss.

## 2. A second path disappears

In whole mode use seed f and role uses. Give a and b one use of f each, c uses of a and b,
and d one use of c. Discovery requests five incoming keys, returns five occurrences and
records the empty lookup at d. Walk from f after filtering by standing citing assertions,
projecting (from = target Ref, to = citing Ref). Subtract f.

| Suppressed citing assertions | Reached dependents | Incoming paths into c in the admitted graph from f |
|---|---|---|
| None | a,b,c,d | via a and b |
| a | b,c,d | via b only |
| a and b | empty | none |

In the last row the retained edges a → c, b → c, c → d have no route from f. They cannot
put d in the answer. Omitting the raw incoming lookup at c refuses incomplete in all three
variants. A symbolic additional use of d by f closes a cycle. Discover records six occurrences
on the same five keys, with no cycle refusal.

## 3. A withdrawal across three repositories

Bind Lab, Review and Archive as a union in every slot. D = {d}. The mapped roles are retracts
and negates. Use verified self-retraction from chapter 08 §4. All authors are K. Lab holds d,
Review holds n with two retracts occurrences at Ref(d), and Archive holds m with one negates
at Ref(n). Each body has its author proof in the same component. No other listed role matches.

There are eighteen component incoming requests (three targets, two roles, three components).
Only two requests hit. The three endpoint header keys are d,n,m and the two proof keys are n,m,
each requested on all three components. There are 33 distinct component requests altogether.
No pointers request is needed. The two positions on n supply one pair with two witnesses.

| target | source | disposition | effective |
|---|---|---|---|
| d | n | suppress | false |
| n | m | suppress | true |

| target | suppressors | disputes |
|---|---|---|
| d | {} | {} |
| n | {m} | {} |
| m | {} | {} |

Survivors = {d}. Adding the same n and proof in Lab changes component contributions only.
Withhold the Archive response at (negates, Ref(n)) and the instruction refuses incomplete.
In a fresh covered snapshot without m, n is effective, the causes of d contain n and no
candidate survives. Remove retracts from the mapped roles instead. Only d is reached and stands.
Its empty cause sets and survivor status agree with the original. Decisions and basis differ.

## 4. Which proof does the reader need?

Start afresh with d and n by K, n negating Ref(d), both with author proofs. Use D = {d},
role negates and verified self-retraction. Vary one condition at a time. In this table
“d stands” means the survivor set is {d}. A recorded ignore is always ineffective.

| Change | Decision at d | Consequence |
|---|---|---|
| None | suppress, effective | No survivors |
| Omit the proof response at d | suppress, effective | That response is never requested |
| Supply only a proof by J on n | ignore | d stands, only d reached |
| Split body n and proof by K across components of P, neither holding both | ignore | Both proof responses are complete and empty |
| Withhold the proof response at n | incomplete | No partial output |
| Complete H excludes d | ignore | d stands, no inference of presence |
| Complete H excludes n and the proof response at n is missing | incomplete | The proof is required even when the header is absent |
| Use a new n authored and signed by J, co-signed by K | dispute, effective | d stands with one dispute |

Use a constant suppress fallback instead. Withhold all H and P responses. Neither slot is
queried. The edge is effective and d is suppressed. Change roles to the empty relation.
There are no requests, no decisions, one empty cause row for d and survivors {d}.
With no candidates all three results are empty even under the original rule.

Now use a supplied relation G(ref Ref, sourceSigners Set(Key)) with the sole row (n,{K}).
Suppress if some g keyed by g.ref = pair.source has K in g.sourceSigners, otherwise ignore.
Withhold proof(n) in P. The rule uses only G and the source Ref. It issues no proof request
and d is suppressed. Replace g.sourceSigners in the test with pair.sourceSigners. The same
missing proof response now gives incomplete.

## 5. Ignore one edge and follow another from the same source

Use D = {d,e,f}. In n place negates at Ref(d) with context "draft", negates at Ref(e)
without context, cites at Ref(f), negates at Text("f") and negates at Occurrence(f,0).
Use only negates. Ignore if any matching occurrence has context Some("draft"), otherwise
dispute. There are exactly two decisions, ignore at d and effective dispute at e.
All candidates survive. The reached set is {d,e,f,n}. Only e has a nonempty cause set,
disputes {n}. The three mentions involving f yield no pair.

Add a second negates at Ref(e) with context "draft" in a replacement for n. Both pairs are
ignored. No request for incoming at the new source is demanded. Change the original test
to look for any **source pointer** with that context. Both original pairs are now ignored.
One pointers(n) request supplies both tests. Omitting it gives incomplete.

Return to the original n and matching occurrence test. Add k with one negates at Ref(e)
and no context. Before the dispute fallback insert a second test that suppresses when
pair.source equals k. The causes of e are suppressors {k} and disputes {n}, both effective.
Only d and f survive. Without the new test both sources dispute and e stands.

## 6. A grant must fit one withdrawal

Use the granted authority example in [pressure test 11](../../spec/alg2/pressure-tests.md#11-can-a-delegate-backdate-a-withdrawal).
D = {t}. The only incoming pair is (n,t) via negates. The source n has claimed key K, verified
under K, authored time 7 and a scope pointer at Entity(u). Require both headers and the source
author proof as in §4. Ignore on failure of that eligibility test. Otherwise suppress only on
the following correlated existence test. Fall back to dispute.

- G has rows (delegate Key, target Ref, run Entity, start Time, end Time). Key each g by
  (Some(delegate), target, Target containing Entity(run)).
- Key (pair,p) by (optional source author, target Ref, p.target). Compute the optional author
  by case on sourceHeader. Inspect all pointers of n. Require p.role = scope and
  g.start ≤ authored < g.end on this combination. Missing authored time fails this predicate.

| Grants and variation | Expected |
|---|---|
| G contains (K,t,u,0,5) alone | dispute, time 7 misses |
| Also grant (K,t,v,5,10), still only scope u | dispute, cannot borrow the interval |
| Both grants and a scope pointer for v too | suppress via v only |
| Both grants but the extra v pointer has role cites | dispute |
| Only the u grant, change authored to 0, then 5 | suppress, then dispute |
| Only the u grant, authored absent | dispute |
| Only the u grant, time 4, no verified source signer | ignore |
| The same ignore case, but missing pointers(n) | incomplete |

Each nonignored decision above is effective. A dispute leaves t standing. Ignore leaves t
standing with neither cause. An authored time is an assertion. A policy requiring proof of
receipt by time 5 must separately bind that evidence.

## 7. Where exploration stops on failure

These variations isolate refusal precedence. A “conflict at n” means that a strict incoming
request at Ref(n) supplies unequal authorized bodies at one address. No other lookup exposes
them. Try both component orders and both delivery orders. The outcome is unchanged.

- Use S = A union B. A returns n negating d, B lacks a response for the same key. D = {d}.
  With no deeper fault, correct refuses incomplete even with a constant suppress rule.
  Add a conflict at n. The constant rule follows the pair witnessed in A, so the refusal is
  identity-conflict. Whole discovery with the same role and seed also reaches that conflict.
- Keep the conflict and the missing response from B. Suppress if a matching occurrence has
  context None, otherwise ignore. It needs the whole group. No decision is possible, so n is
  never reached and the refusal is incomplete. Restore B's complete empty response. With
  context absent on n's pointer the rule suppresses, and the conflict is reached.
- Restore both component responses at d. Use a constant ignore fallback. The conflict behind
  n is unreachable and d survives. Add n to D. The conflict is now reached independently.
- Use verified self-retraction with a missing required proof response at n. Even when all
  incoming responses at d succeed, no edge is followed through that pair. The refusal is
  incomplete. A conflict in the required proof response itself gives identity-conflict.
- Give a symbolic admitted dispute cycle a → b → a with seed a. Correct refuses cycle.
  Omit an incoming response for another seed and the refusal becomes incomplete. Expose an
  identity conflict on a third seed too and it becomes identity-conflict. Ignore the edge
  b → a with no other route to b. Only a is reached and stands when run from a alone.

### Individually valid answers that disagree

Use one component for S, H and P. Incoming at d supplies n negating d with its body.
The body(n) request has a complete empty answer with matching commitment. Both responses
pass individually. Use verified self-retraction with all other required inputs supplied and
a conflict behind n. The missing header gives None, so the rule ignores the pair. The
conflict is never reached. Consistency checking detects the omitted header and refuses
incomplete. No lookup is repaired by substituting the witness from the other response.

### One missing component in mixed discovery

Use §1 with S = A union B. A has all the stated bodies. B has no bodies but fails to
supply pointers(a). A still supplies positions 0 and 1. The incoming lookup at Occurrence(a,1)
finds g. A conflict at g therefore gives identity-conflict. Without the conflict, the missing
response in B gives incomplete. If A's pointers(a) response is also missing, the conflict at g
is unreachable and the refusal is incomplete.

The [earlier table](corrections.json) supplies additional examples after rule binding.
No case requires a real digest collision or construction of a cyclic chain of hashes.

## 8. Which whole assertions did the reader have to ask about?

Run [whole discovery](../../spec/alg2/08-discovery.md#2-discovers-k-roles-mode)
once per example. Start with just the indicated seeds and roles.
At each reached Ref ask every component for incoming at every role
and that tagged Ref, with no context constraint. No other index.
Use history without cutoffs. Give each component its own answers,
with a body once per response that needs it. Use the independent
pins, K, J, token 01 and qualification 1 of [handoff §4](handoff.md#4-what-must-travel).
Use fresh commitments, pins and proofs for changed answers. Each
example is a separate binding. A miss supplies the exact empty
response of [coverage §6](coverage.md#6-what-backs-each-response-at-withdraw).

The result is a Set of **Pointer**, with no attached key. Keep
the contributing component responses, even for equal copies.
The numbered demand positions below use one schedule for checking
links. Other schedules must preserve the same logical records.

### From one withdrawal to the next

Use [coverage §10](coverage.md#one-withdrawal-two-copies) including
its Copy snapshot. This time seed **b alone**. Use role negates,
slot M,A. Number demands from zero in visit order, M then A at
each visit. A pair (i,j) means local row j of demand i.

| Snapshot | Visit | Result in Pointer order | Contributions in result order | Completed misses |
|---|---|---|---|---|
| Start | b | empty | none | 0,1 |
| Withdraw | b,n | n at 0 | (0,0) | 1,2,3 |
| Restore | b,n,m | m at 0 then n at 0 | (3,0) then (0,0) | 1,2,4,5 |
| Copy | b,n,m | m at 0 then n at 0 | (3,0) then (0,0) and (1,0) | 2,4,5 |

At Withdraw demand 0 is question 13, then 16,14,17.
Find the evidence in the withdrawal file. Do not seed n,
ask about a or ask for any header or proof index. At Restore
the two questions at m have no counterpart at Withdraw.
A's questions at b and n also change with its revision.
Neither question at m finds a row. Drop either response
and refuse incomplete. Dropping question 17's
response at Withdraw also refuses. An unused m supplied beside
the committed empty answer there adds no edge. At Copy remove
only A's witness n from its nonempty response at b and refuse
even though M supplies the same row.

Separately, at Withdraw keep A's qualification 1 at b
and change it to 2 at n, with fresh evidence for 17.
All four responses still pass individually. Each visit
alone passes too. The two reports concern the same archive
inventory, so together they give incomplete. Restoring
qualification 1 at n restores the original success.

Compare the standalone typed sets below. Reached has schema
Set({ref Ref}). For the question and pin checks concatenate,
in demand order, the complete q or the raw observation Refs,
respectively. Use no separators.

| Item | Octets | SHA-256 |
|---|---:|---|
| Empty Pointer result | 80 | `09f7c2fb4df397432aa7828d038a354e19f8c4bbcccc16c848e7e99615f25c1a` |
| Withdraw result | 163 | `dcfa44412ca28356d55074df80782561e6b5e8b7f4e11606fd93ef87dcecf748` |
| Restore and Copy result | 246 | `fb6e757b141d0cfcb0feaabb4d559ac459ca312a407df9970f0ac8b08e11f98c` |
| Reached at Withdraw | 111 | `f52553f0750c0a820bb9fff197af2fe8baa82a3a0c343f46a2b5c51bad47b236` |
| Reached at Restore and Copy | 146 | `a3aadfcec3af7a8853996f3c6ff91509c764c6a5780998efeea9be78aa6aec23` |
| Withdraw questions | 452 | `371ab230ac7eb5346a0fd629fd576c52b67f37f1f5c355c8c51d34b8ffd77260` |
| Withdraw pins | 128 | `b1250cc9aa4a0bb2801c3db079c8ac1c7f47d94afa5c0809c53b0ad61ddb508c` |
| Restore questions | 678 | `2ceae41ed8156fe32ebe765a3a426639bcdd83af4530dc21c1d9f25c8aa486ef` |
| Restore pins | 192 | `601cfbea2828c91af82877634d1ebd5bfb9de912cc986f005b6a1858ff595293` |

### Two roles and two paths

Start again. Letters here are local. Each body claims K,
has absent times and exactly these pointers in order. Context
is absent except where shown. Use the Text "result" at f.

| Body | (role, target, optional context) | Octets | Ref |
|---|---|---:|---|
| f | (finding, "result") | 90 | `21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5` |
| a | (uses, Ref(f)), (uses, Ref(f)), (quotes, Ref(f), "c"), (uses, Occurrence(f,0)) | 247 | `6f42211d68b5711fbcf8baf97047eae2af0f1addc6fc2bca647b89c26cbe7a65` |
| b | (quotes, Ref(f)) | 116 | `575f58bf90fd1adfcb91679bc0df85605399e4b4b486c164c4222e034a767843` |
| c | (uses, Ref(a)), (uses, Ref(b)) | 157 | `bb169c24f798e541eb3be6f9af1b95cd01535c0bb0dd3324e7e1005e0d936d7b` |
| d | (uses, Ref(c)) | 114 | `66dbff5f95202648042cc769ad734a5f87a0434de416e7ca9fb314e585c51f73` |

Seed f. Neither component holds f. L holds a,c and R holds
a,b,d. Sources are ASCII L and R. Revision and boundary are
each 01 hex. Use roles quotes and uses. Visit f,a,b,c,d in
first encounter order, reading quotes before uses and L before
R at each Ref. Within each response use its own row order.
The first request finds a at position 2. The second finds b
at 0 and a at 2. Each of the next two finds a at 0 and 1.
The Occurrence at position 3 of a never matches.

| Result position | Pointer (ref, position) | Contributions (demand, local row) |
|---:|---|---|
| 0 | b,0 | (1,0) |
| 1 | d,0 | (15,0) |
| 2 | a,0 | (2,0), (3,0) |
| 3 | c,0 | (6,0) |
| 4 | a,1 | (2,1), (3,1) |
| 5 | c,1 | (10,0) |
| 6 | a,2 | (0,0), (1,1) |

All thirteen other demands miss. Both paths to c survive
and each component gets just two questions at c. Reached in
value order is f,b,d,a,c. Reverse the slot. The visit order
becomes f,b,a,c,d. Each contributing pair must still lead
to the same component and occurrence after renumbering.
With only uses, visit f,a,c,d. Keep a at 0 and 1, c at 0
and d at 0. Seeing c's whole body as evidence cannot add b.
With only the empty Text role, ask both components at f
and keep both misses. With zero roles keep f and ask nothing.

Concatenate questions, pins and standalone component response
bytes separately in the original twenty-demand order.

| Item | Octets | SHA-256 |
|---|---:|---|
| Questions | 2,220 | `ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2` |
| Pins | 640 | `40d10d352b6ecf83da77b320838e411cfc2840557c88dad594a572df4c3a5f18` |
| Responses | 3,526 | `0913b521e5b1e86748a789a13268d39e7befb04a338749ff68ad658bec6ebf39` |
| Reached | 216 | `4b2319215952b13d58a86e537f31d2b8524ce12683095982097f918da40edbe7` |
| Result | 646 | `ac8028136c9ffff195273c8b0be7bd3257a1f374507e914471acc9027b7659e3` |
| Result with uses alone | 400 | `0def57899e161a26aef1bcb9e1960f57f380e4737bf31a489ff91407e606ef78` |

### A conflict behind an omission

Use both roles. At L's uses request about a, commit to
and supply an empty response. L still returns c at position
1 for b. Its body proves the omission for a. Follow c,
then d, even though the answers together give incomplete.
Now also supply two unequal accepted bodies as unused
candidates only on R's quotes request at d. For example,
add two bodies to R in this variation, each by K without
times, one pointer of role note with no context and Text
target "one" or "two". Neither adds a citation. Identify their
Refs symbolically in the conflict comparison alone, as
in [coverage §7](coverage.md#how-far-does-a-conflict-travel).
The result is identity-conflict in either slot order.
With real distinct Refs the result is still incomplete.

Instead of the committed miss at a, restore its commitment
and withhold the response. The same conflict remains reachable
by way of b. Also withhold L's uses response at b, supplying
the witness c beside each missing response. No valid row
now reaches c or d. The result is incomplete. Neither c
nor d receives a request. Supply c as an additional seed
and the conflict is reachable again.

## 9. Which store exposed the position and which found its citation?

Use [whole-and-parts discovery](../../spec/alg2/08-discovery.md#2-discovers-k-roles-mode).
The reader starts at f and asks who uses it. L holds a.
R holds a citation of one inference inside a, without having
a itself. How did the reader know to ask R about that position?

Use [§1](#1-a-citation-changes-shape-twice) with one change.
The pointer at position 0 of a has context Some("c").
Build all five bodies anew, each by K with absent times.
Use the new addresses throughout.

| Body | Pointers in authored order, absent context unless shown |
|---|---|
| f | (finding, Text "result") |
| a | (uses, Ref(f), "c"), (inference, Text "narrow") |
| g | (uses, Occurrence(a,1)) |
| h | (uses, Ref(g)) |
| j | (uses, Occurrence(a,9)) |

| Body | Octets | Ref |
|---|---:|---|
| f | 90 | `21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5` |
| a | 136 | `12de615a2367389cc09556008c2857587b32307c30263e449696b654c7455dde` |
| g | 115 | `04172bbba60cfa9893d696a62cd08f8b2d9893a5d430665657ac4014d7d169cd` |
| h | 114 | `9655220119a147398c0ee4310b344d0d8135674286308239df7d97c42f524201` |
| j | 115 | `7bd01ab3a1a82591a072d9fed5410c23eef7bd312280d5928fd62c5eb4283ffa` |

L holds f,a,h. R holds g,j. Sources are ASCII L and R,
revision and boundary each 01 hex. Use the history, evidence
and delivery conventions of [§8](#8-which-whole-assertions-did-the-reader-have-to-ask-about).
Seed f. Use the single role uses. Number demands in visit order
from zero. First ask pointers at this Ref in L then R. Next
ask incoming at the whole Ref, then at each distinct position
returned by either component, in increasing position order.
At each target take roles in Text order and components in slot
order. As in §8 this schedule fixes local links for the example.

| Visit | pointers | Whole | Position 0 | Position 1 | Nonempty demands |
|---|---|---|---|---|---|
| f | 0,1 | 2,3 | 4,5 | | 0,2 |
| a | 6,7 | 8,9 | 10,11 | 12,13 | 6,13 |
| g | 14,15 | 16,17 | 18,19 | | 15,16 |
| h | 20,21 | 22,23 | 24,25 | | 20 |

The other nineteen responses are completed misses. A pair
below gives (demand, local row). Keep the five rows that
justify asking about positions separately from the three
citations that answer the reader.

| Target | Position supplied by | Incoming result at that target |
|---|---|---|
| Ref(f) | whole | a at 0 from (2,0) |
| Occurrence(f,0) | (0,0) | empty |
| Ref(a) | whole | empty |
| Occurrence(a,0) | (6,1) | empty |
| Occurrence(a,1) | (6,0) | g at 0 from (13,0) |
| Ref(g) | whole | h at 0 from (16,0) |
| Occurrence(g,0) | (15,0) | empty |
| Ref(h) | whole | empty |
| Occurrence(h,0) | (20,0) | empty |

Demand 6 puts position 1 first because its context is None.
Its role is inference. It still exposes position 1 to a
reader asking about uses. Demand 7 misses. The citation
comes from **R** at demand 13. A reader can go from g at
result row 0 to that response and then back to L's row 0
at demand 6. No discovery request mentions position 9.
An independent exact incoming request there in R finds j.

Reached in value order is g,a,f,h. The result in Pointer order
is g at 0, h at 0, a at 0. Only a has a context. Concatenate
complete questions, pinned observation Refs and standalone
responses separately in demand order. Reversed means R,L.
This exchanges adjacent demand numbers throughout, including
in the links, and preserves the reached and result bytes.

| Item | Octets | SHA-256 |
|---|---:|---|
| Questions | 2734 | `c31c5f934aa414a3ab527d5bca7e305fc0e4fb66dff42685391d4b834626ed71` |
| Pins | 832 | `9f942c08dbcb08bccc82dd55ed3da7eaaca344a2697d44b1f2922fd1afb473e8` |
| Responses | 3794 | `ca073c3a5f8b251c52512e42dfeb899cc151d84223da7ff3938c886f0651ea3e` |
| Reached | 181 | `6d786bae1fa5d14ebf56dfd56120bb453e4b12c17e6b7531c3f97d877e13cff5` |
| Result | 323 | `a5ce00a495c48a23bf6e61296140ec65d2126af8bdde34017dcec30a6c24ba80` |
| q6 | 93 | `ad7c9026876c5fac2c32b95c7def610b31034ae4f83f0c64778b1585ffa509d3` |
| response6 | 316 | `dc960254ff87afd0b528133a40f67081862974e3c4a8960de431868b27d3a500` |
| q13 | 111 | `f26a7ee740ab197a8190102de2916cdea2dcdb34eab1b3b12392b4d06c7df4d2` |
| response13 | 239 | `050c9ce43ad03b1690dd9e6aaac3f17e4f59d97601936456cfa5f952fd65e99c` |
| Reversed Questions | 2734 | `d45dc4b8c06336305774381bdb9919ba1bd7b29167bcdc825ab2b8c2a933ea87` |
| Reversed Pins | 832 | `25218c5ac805886ce46191c0506cbd26e79101dc8f88c1acd8dc0f87e8215a8a` |
| Reversed Responses | 3794 | `4df6024de7f42e9a595086f2be778b10e307260b12c7e8ebd40dbad664253bb4` |

### When a position disappears

Use fresh evidence for changed answers, with a fresh
observation token if the same question has a different report.
Run each variation separately.

- **Copy.** Set both revisions to 02 hex and also give R
  a. The two new hits are 3 and 7. Position 1 of a has (6,0)
  and (7,0). Position 0 has (6,1) and (7,1). Ask at each
  position just once per component. The citation by a has
  (2,0) and (3,0). The same result has four contributions.
- **Absent seed body.** Set both revisions to 03 hex and
  remove f from L. Both pointers responses at f miss. Ask
  about Ref(f) in both components. Skip Occurrence(f,0).
  The same result now has (11,0), (14,0), (2,0) in that order.
- **Second role.** On the original bindings use inference
  and uses. Both components receive both roles at all nine
  targets. The position of a's inference is still exposed
  only once. No inference pointer has a matching tagged
  target. The three citations have (23,0), (28,0), (4,0).

| Variant | Demands | SHA-256 of questions | SHA-256 of responses |
|---|---:|---|---|
| Copy | 26 | `d77896138904646fd86871a8c8183430bc8ece4857d9c75aa0bb0998abd5861a` | `a846d45ff3c8f692a94643b33e6ad4a051d0a932056354e4cce4b4c576de9bc2` |
| Absent seed body | 24 | `b3a1c37486028e007330b11bd712d49490f452d4a417a558f5b2709785067e7d` | `3d84a1989202698c59c3935a983f85ea5c94cdab1d95df5d0e122c8cc099e526` |
| Second role | 44 | `70680c9fe5ca9d35e39112c72b84c5a0b9702c857ff0d91c0ac52d82483dc636` | `a3176323cf24c667d29f6b2c732fd7f469a22fb6130b06180904ba17fd11d1d6` |

Use the same demand order for the concatenated pinned observation Refs.

| Variant | Pin octets | SHA-256 of pins |
|---|---:|---|
| Copy | 832 | `263545a0343d03682d5f0d22361321fa9bc6a26edd7048d448e322751772c2b4` |
| Absent seed body | 768 | `ff036ad3c55323355e39be5c8551615ce7011aab39cfde7fac40dd4e91841f3f` |
| Second role | 1,408 | `b3ce188d4acb4c2dd4ea73ec94f4ea04b76068531c31f0d0f11c029e43e7c5fd` |

### Can the reader still reach a conflict at g?

Start from the original slot again. Put the two unused
notes of [§8](#a-conflict-behind-an-omission) only at L's
incoming request for uses of Ref(g). Compare their addresses
symbolically as in §8. Use real addresses for the control.
Keep the whole answer at f that supplies a. Keep R's
pointers(a) miss except in Copy.

| Change | Positions asked about at a | Real addresses | Symbolic conflict |
|---|---|---|---|
| None | 0,1 | success | identity-conflict |
| Withhold L's pointers(a) response, deliver a alongside | none | incomplete | incomplete |
| Commit to and deliver an empty response there | none | incomplete | incomplete |
| Commit to and deliver just position 0 there | 0 | incomplete | incomplete |
| Commit to and deliver just position 1 there | 1 | incomplete | identity-conflict |
| Withhold R's incoming response at Occurrence(a,1), deliver g alongside | 0,1 | incomplete | incomplete |
| Withhold both pointers responses at g | 0,1 | incomplete | identity-conflict |
| Copy, withhold L's pointers(a) | 0,1 | incomplete | identity-conflict |
| Copy, commit to and deliver a miss for L's pointers(a) | 0,1 | incomplete | identity-conflict |

In the one-row cases the response passes individually.
Only its returned position can generate a question. Checking
implied rows later exposes the omission. With a committed
miss in L, the earlier incoming answer at f supplies a and
proves the contradiction across indexes. It cannot supply
the missing position for exploration. With both pointers
responses at g missing, still ask about Ref(g) and follow
h under real addresses. Withhold just L's pointers(h)
instead and the otherwise complete run refuses incomplete.

## 10. Which corrections still act?

Apply [08 §§3–6](../../spec/alg2/08-discovery.md#6-standing-and-outputs)
after grouping the occurrences and deciding each pair. These
cases supply the decisions. They assume all other checks passed
unless a fault is stated. No assertion bytes are inferred from
a decision. Each reached target has a complete incoming group,
empty unless specified. Follow disputes and suppressions. Keep
an ignore in decisions even when its source is never reached.

### A withdrawal loses its effect

Use [handoff §§1–2](handoff.md#2-run-each-rule) and D = {a,b}.
At Start there are no pairs. At Withdraw n suppresses b.
At Restore add m suppressing n. Use the actual four Refs.
The same survivors at Start and Restore conceal the change.
Positions below count from zero in each result separately.

| Snapshot | Survivors | Causes in row order | Decisions in row order |
|---|---|---|---|
| Start | b,a | b, a | none |
| Withdraw | a | a, n, b suppressed by n | n → b suppress true |
| Restore | b,a | m, b, a, n suppressed by m | n → b suppress false, m → n suppress true |

A bare target in the causes column has both sets empty.
At Restore the only cause element, in row 3, links to
decision 1. At Withdraw row 2 links to decision 0.
Dropping the entire group at n in either run gives
`incomplete`. A supplied empty group there at Restore
instead gives exactly the Withdraw judgment.

### A disputed correction can still act

Start afresh. For these graph cases only, represent a
letter by 31 zero octets followed by its ASCII octet.
The labels are symbolic. D = {d,e,f}. Call this case Fork.

| Target | Sources with suppress | Sources with dispute | Sources with ignore |
|---|---|---|---|
| d | x,y | k,n | q |
| e | n | w | |
| f | w | | n |
| n | | k | |
| w | x | | |

Only f survives. Both x and y suppress d. Both k and n
dispute d even though d is suppressed. A dispute by k
leaves n standing, so n suppresses e. The suppression
of w by x removes both effects of w. There is no group
lookup or causes row for q. The ignored pair involving n
does not cancel its other two decisions.

Use the exact field order of [chapters 01 and 05](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload).
The cause rows sort by disputes, suppressors and target.
Decisions sort by disposition, effective, source and target.
An arrow here runs from source to target.

| Decision position | Pair | Disposition | Effective | Causes row, field and element |
|---:|---|---|---|---|
| 0 | w → e | dispute | false | |
| 1 | k → d | dispute | true | 7, disputes, 0 |
| 2 | k → n | dispute | true | 6, disputes, 0 |
| 3 | n → d | dispute | true | 7, disputes, 1 |
| 4 | n → f | ignore | false | |
| 5 | q → d | ignore | false | |
| 6 | w → f | suppress | false | |
| 7 | n → e | suppress | true | 4, suppressors, 0 |
| 8 | x → d | suppress | true | 7, suppressors, 0 |
| 9 | x → w | suppress | true | 5, suppressors, 0 |
| 10 | y → d | suppress | true | 7, suppressors, 1 |

Causes targets in order are f,k,x,y,e,w,n,d. Reverse
each supplied group and require the same outputs and links.
In Changed, ignore y → d instead. The survivor and d's
standing stay fixed. Only x suppresses d. The row for y
disappears. The new causes order is f,k,x,e,w,n,d.
The new ignore is decision 6. The suppressor of d
links to decision 9. Withhold y's group. Fork now refuses
`incomplete` and Changed still succeeds.

### Following a decision that had no effect

Read the lists in causes row order. Within each list the
decision positions ascend. The last column is in decision
order. A null means the source was never reached.

| Case | Decisions by causes row | Source causes row by decision |
|---|---|---|
| Start | [], [] | none |
| Withdraw | [], [], [0] | 1 |
| Restore | [], [0], [], [1] | 3, 0 |
| Fork | [4,6], [], [], [], [0,7], [9], [2], [1,3,5,8,10] | 5,1,1,6,6,null,5,6,2,2,3 |
| Changed | [4,7], [], [], [0,8], [10], [2], [1,3,5,6,9] | 4,1,1,5,5,null,null,4,5,2,2 |

At Restore b leads to decision 0, whose source row 3 falls
by decision 1. The row for a leads to no decision. In Fork
f has one ignored pair whose source stands and one
suppression whose source is suppressed.

### Refusals and alternatives

- Seed d alone. Have n suppress d and d dispute n.
  Refuse `cycle`. Replace the dispute with ignore.
  Only n stands and there are no survivors. Both decisions
  remain, including the ineffective ignore.
- Instead ignore n → d. Even a self-dispute at n now
  has no effect. Only d is reached and stands. Keep the
  self-dispute, add n as a seed and refuse `cycle`.
  Withhold a group at an additional seed too and refuse
  `incomplete`.
- Ignore a self-loop at the only seed. Keep one decision
  and one empty causes row, and the seed survives.
  Dispute or suppress instead and refuse `cycle`.
- Add a standing suppressor of one vertex of an admitted
  dispute cycle. Still refuse `cycle`. Do not break a
  cycle by guessing that one member cannot act.

### Bytes of each result

Empty uses no candidates. Hash each standalone typed Set.
The three empty relations have different schemas. The causes
fields disputes and suppressors contain bare Refs, while
survivors contains one-field records.

| Case and relation | Octets | SHA-256 |
|---|---:|---|
| Empty survivors | 41 | `9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b` |
| Empty causes | 73 | `956fc520870549e01a4e80ee46031c5de3e45975817a03a99309147f27aca3e1` |
| Empty decisions | 79 | `656f88c84f811dd011f06f4ca5ff84bd5524873ff8921a4e3d27284e3d79ff94` |
| Start survivors | 111 | `1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d` |
| Start causes | 147 | `cfe9cc117002b6da3616a6738ee8f05c51b13d1177caf91f5ac6d33c563735e3` |
| Start decisions | 79 | `656f88c84f811dd011f06f4ca5ff84bd5524873ff8921a4e3d27284e3d79ff94` |
| Withdraw survivors | 76 | `e073e3f7f8b4b663a58d540801a8f61ecf696e7e92ef93f9ca5578551f5ca0a3` |
| Withdraw causes | 218 | `f33f8a5bf8e6c009c659dc57a42d717d49f8afb2f58c104f272415253039ae39` |
| Withdraw decisions | 158 | `71942f52a9f3ab1ab0a2d5578654300b19f8388cd1cf60b1eea28d1da2010af4` |
| Restore survivors | 111 | `1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d` |
| Restore causes | 255 | `61f47533a4710bcb2d8392ec545f3fd86402a5756b59567e2e55985bc11c16e0` |
| Restore decisions | 237 | `5ea7aca703737e257d43b0b3e404d1a0a7aba0406be5545c4a8a68987f0243d9` |
| Fork survivors | 76 | `b37829beaf084ddfc4c7389d2827a6924b6133efc583f6bdc3b9fc650c4cac0a` |
| Fork causes | 607 | `8a136e005f3fb7bb18d37dd92cf2d439190e7febeb81d87b555c262457a39406` |
| Fork decisions | 940 | `bc1c2ec27218264cdfa407852535ce49c502369ef16f28e15bfdab4df378743b` |
| Changed survivors | 76 | `b37829beaf084ddfc4c7389d2827a6924b6133efc583f6bdc3b9fc650c4cac0a` |
| Changed causes | 536 | `17f721f5cef4df0c11787700a2f3604efd63b53b11d067a8be2db2ccb0cb10ab` |
| Changed decisions | 938 | `fb9a346effbe43a8c3f86142e3c4e491c7bb9f88ca192d1f7ea70f3e972378f8` |

## 11. Which occurrences led to one correction decision?

Use [correct](../../spec/alg2/08-discovery.md#3-correctd-s-roles-h-p-rule)
with **no tests** and the named fallback. As in
[§8](#8-which-whole-assertions-did-the-reader-have-to-ask-about),
ask incoming at each whole Ref and role with context omitted.
Bind H and P too, for example to S. Neither gets a request
in that capacity. Each run starts afresh.

Number the visits, demands and local rows from zero. Use the
schedule of §8, with all seeds first in Ref order. A link
(i,j) points to row j of demand i. Record the authored
position separately. A completed miss is a demand with an
explicit empty answer. The schedule fixes the numbers here.
Compare evidence across schedules by the actual questions,
components and occurrences.

### Three ways for b to stand

Take the handoff snapshots and Copy of
[coverage §10](coverage.md#one-withdrawal-two-copies).
Use S = M,A in that order, role negates and **D = {a,b}**.
Use [§8](#from-one-withdrawal-to-the-next) for the final
misses at m. With suppress require the three relations of
[§10](#a-withdrawal-loses-its-effect), using Restore again
at Copy. Each pair below has just position 0.

| Snapshot | Visits | n → b | m → n | Completed misses |
|---|---|---|---|---|
| Start | b,a | absent | absent | 0,1,2,3 |
| Withdraw | b,a,n | (0,0) | absent | 1,2,3,4,5 |
| Restore | b,a,n,m | (0,0) | (5,0) | 1,2,3,4,6,7 |
| Copy | b,a,n,m | (0,0), (1,0) | (5,0) | 2,3,4,6,7 |

At Start M and A both have revision 01. Concatenate the
complete questions in demand order. The first two alone
are also the Start run of §8 with b alone.

| Questions at Start | Octets | SHA-256 |
|---|---:|---|
| b alone | 226 | `1b24f34b0d1e5fb0662266da702bf945b7e992828bb039a6d3af57db18136436` |
| b then a | 452 | `3cd5983ec1f872c8c8bb5eff07835b4ed5ddac2e8f9269d17b7fc43277c8e13f` |

At Withdraw the questions are 13,16,12,15,14,17. Use the
file evidence. At Copy reverse the slot. The two links for
n exchange components. The link for m becomes (4,0).
Remove just A's witness for its returned n. Refuse
`incomplete` even though M supplies n.

At Restore compare three runs over the same stores.
Each gives survivors b,a.

- **Suppress.** From b follow the ineffective decision 0
  to its occurrence in M. Its source n fell by decision 1.
  Follow that decision to the occurrence in A.
- **Dispute.** Visit the same four Refs. Both corrections
  stand and act. Decisions 0 and 1 are now m → n and
  n → b respectively. Causes targets in order are m,a,n,b.
  The last two list m and n respectively as disputes.
- **Ignore.** Visit b,a only. Keep n → b with link (0,0)
  and no source row. Keep misses 1,2,3. There is no decision
  on m. Now add n to D. Visit b,a,n. The two decisions in
  order are m → n and n → b, both ignored. Their source rows
  are null and 2. Only the second source was a seed.
  Survivors are now b,a,n.

At Withdraw withhold question 17's response. Suppress and
dispute refuse `incomplete`. Ignore still passes unless n
is added to D. Supplying m beside the original empty response
changes no decision. Separately, remove the response at 16.
Even ignore refuses. M's response at b still lets suppress
and dispute reach a conflict at n as in
[§7](#7-where-exploration-stops-on-failure). Ignore cannot
reach it unless n is also a seed.

### Six links to one decision

Use [§8's two roles and two paths](#two-roles-and-two-paths).
D contains f alone. No store needs its body. With suppress
or dispute require the same twenty questions, pins, responses,
visits and thirteen misses as there. The ten rows witness
seven occurrences in five pairs. Match the table in **both
directions**. The last three columns are decisions row numbers.

| Pair | Authored position | Links | Suppress | Dispute | Ignore |
|---|---:|---|---:|---:|---:|
| a → f | 0 | (2,0), (3,0) | 4 | 2 | 1 |
| a → f | 1 | (2,1), (3,1) | 4 | 2 | 1 |
| a → f | 2 | (0,0), (1,1) | 4 | 2 | 1 |
| b → f | 0 | (1,0) | 2 | 0 | 0 |
| c → a | 0 | (6,0) | 1 | 4 | absent |
| c → b | 1 | (10,0) | 0 | 3 | absent |
| d → c | 0 | (15,0) | 3 | 1 | absent |

- Suppress leaves no survivor. d defeats c. Both corrections
  by c are ineffective. Both b and a suppress f. Causes
  targets in order are b,d,a,f,c.
- Dispute leaves f. All five disputes act. Causes targets
  in order are d,f,c,b,a.
- Ignore leaves f. Visit f alone. All four demands have hits.
  Keep all seven links, two decisions, no direct causes and
  no source rows for the two decisions.

Reverse the slot. R now supplies b first. With suppress or
dispute visit f,b,a,c,d and keep both pairs from c, asking
at c only once per role and store. With ignore still visit
only f. The output relations stay fixed in each run.

Repeat [the conflict behind an omission](#a-conflict-behind-an-omission)
under suppress and dispute. With the committed miss at a,
or that response withheld, a valid path through b still
reaches d. Withhold both responses as there. The conflict
disappears unless c is seeded too. Under ignore with f alone,
none of those changes is visible. Even seeding c as well
cannot reach d through an ignored correction.

### Bytes under each fallback

Use the unmodified cases above. Hash each standalone typed
Set as in §10. Restore under suppress already appears there.

| Case | Fallback | Relation | Octets | SHA-256 |
|---|---|---|---:|---|
| Restore | dispute | survivors | 111 | `1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d` |
| Restore | dispute | causes | 289 | `899061864ab982cfdcf0d4f96c824bf9d773e960c4f68d85d4aebcd0d9a28e08` |
| Restore | dispute | decisions | 235 | `44d23ad86a1f7c8b297b1508fa2e29767818dd4c835a6659595657a244a98768` |
| Restore | ignore | survivors | 111 | `1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d` |
| Restore | ignore | causes | 147 | `cfe9cc117002b6da3616a6738ee8f05c51b13d1177caf91f5ac6d33c563735e3` |
| Restore | ignore | decisions | 156 | `f0a9742937ee72803e8e695cba24a4d0c5bdbef024b5e4cd779fb16bb74f9dd1` |
| Two roles | suppress | survivors | 41 | `9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b` |
| Two roles | suppress | causes | 360 | `b64374a947c54c5cd90eec652f2d318fe74483189ef8a06ce938679a2bcf6e81` |
| Two roles | suppress | decisions | 474 | `af85b8d9056396da337ad5e03b8e58181cd10eef025ababb10c2e062a46faaae` |
| Two roles | dispute | survivors | 76 | `7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a` |
| Two roles | dispute | causes | 428 | `0a780e860d775a5d9150d34d7943d1c451c92bd5aac114059375f401becfcba1` |
| Two roles | dispute | decisions | 469 | `7e8877a43a92c4cf34f7c5bee3464b1ba997c7656841cfb6c95453eee376859b` |
| Two roles | ignore | survivors | 76 | `7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a` |
| Two roles | ignore | causes | 110 | `49af04a1f3befeed61328e680be1946ed6f5fe2fd5c36947e9e23160bf29fdc4` |
| Two roles | ignore | decisions | 233 | `768360f2cf6d8df6481ef4ee7f8c83a54b7c09b700f4506e30116dbd5d023a2a` |

## 12. Must the same occurrence satisfy both conditions?

Take a → f from [the two roles in §8](#two-roles-and-two-paths).
There are six contributions to this pair, from three
occurrences. Evaluate a predicate once per occurrence.

| Group index | Authored position | Role | Context | (Demand, local row) |
|---:|---:|---|---|---|
| 0 | 0 | uses | None | (2,0), (3,0) |
| 1 | 1 | uses | None | (2,1), (3,1) |
| 2 | 2 | quotes | Some("c") | (0,0), (1,1) |

Position 3 targets an Occurrence. It is outside this group.
The pair has source a and target f. The inner environment
has fields p and pair, with p the complete Pointer of the
given occurrence. Hash each as a standalone [chapter 05
value](../../spec/alg2/05-typed-bytes.md).

| Input | Octets | SHA-256 |
|---|---:|---|
| Pair | 119 | `97afa0702d359d84ae53c8ff62f285b70d43ddff6fc2f15516a954c40d291662` |
| Environment 0 | 260 | `693c16da755b42bb3de05dff0e61243b0c3a6f919f5b2f92836aaeb125eeef21` |
| Environment 1 | 260 | `dc4de7524af4301af5fd7f159d9e450d848a76478a54a4287390834341b8c9dc` |
| Environment 2 | 264 | `28e7333d6439091bce6d36dddbcaae0ad57da30d24c6d76037b2da1b2ffbea0f` |

### A rule with seven matching tests inside five conditions

Declare one Text value parameter wanted. Write U for
p.role = wanted, C for p.context = Some("c") and Q for
p.role = "quotes". Use a literal Option for Some("c").
Write M for [matching](../../spec/alg2/11-program-bytes.md#4-correction-rules).
In the outer expression source names the source field
of the current row. Take dispute as fallback.

The last column gives the satisfying group indices for
**each** M from left to right with wanted = "uses".

| Test | Condition | Disposition | Outcome | Witness lists |
|---:|---|---|---|---|
| 0 | M(U and C) | ignore | false | [] |
| 1 | M(U) and M(C) | dispute | true | [0,1], [2] |
| 2 | true or M(Q) | suppress | true | [2] |
| 3 | if false then M(U) else source = a | ignore | true | [0,1] |
| 4 | M(U) or M(U) | suppress | true | [0,1], [0,1] |

No single occurrence supplies both witnesses of test 1.
Test 1 wins, even though the fallback would also dispute.
Test 2 has a witness in the skipped operand. Test 3 has
two in an untaken arm. Both occurrences of M in test 4
keep their own evidence. Reversing the slot changes the
contribution numbers and preserves all these judgments.

- Bind "quotes". All five tests pass. Each of the seven
  lists is [2]. Test 0 wins and ignores the pair.
- Bind "absent". Only tests 2 and 3 pass. Only M(C) in
  test 1 and M(Q) in test 2 have witnesses, each [2].
  Test 2 wins and suppresses the pair.
- Return to "uses" and test b → f. Its sole occurrence
  quotes with no context. Only test 2 passes. Its M(Q)
  has [0] and all six other lists are empty.
- With "uses" on a → f keep only test 0. The fallback
  disputes with no winning test. Keep no tests at all
  and the same fallback acts with no matching results.

### Gaps, scope and skipped branches

Use [§5](#5-ignore-one-edge-and-follow-another-from-the-same-source).
The first group, n → d, has position 0 and one draft
witness at index 0. The second, n → e, has position 1
and no draft witness. In the replacement number the new
pointer 5. The group at e now has positions 1 and 5.
Its only draft witness, at index 1, leads to position 5.
The test at d still has just one witness. With k in the
last case of §5 both tests on n → e fail and k → e
passes only the source test.

On a → f under "uses", take one condition false and M(C).
It fails with witness [2]. Replace it with not M(C).
It still fails with [2]. In a case on None(Text) put
true in the None arm and M(C) in the Some arm. The test
passes with [2]. In the predicate itself replace C by a
case on p.context returning false on None and comparing
the bound Text to "c" on Some. Keep the same witness.

Bind x in that outer Some arm. Using local x inside M
or binding x again in its predicate gives invalid-program,
even here. Use a distinct inner name and read x only in
the outer Some arm outside M. This passes checking.
The same inner name may be used at disjoint sites.

## 13. Which answers let the reader follow a correction?

Use [the two roles and two paths](#two-roles-and-two-paths)
with the [five ordered tests](#a-rule-with-seven-matching-tests-inside-five-conditions)
at **every** reached target. Keep the roles quotes and uses
in both runs. Only the binding of wanted changes. Use §8's
evidence and schedule, including visits with only misses.
Count positions within each pair from zero in authored order.

### The same loss with different evidence

With "uses" visit f,a,b,c,d. With "quotes" visit f,b,c,d.
In both runs b suppresses f, d suppresses c and the sole seed
f falls. The survivors are empty. Only the first run records
a dispute against f. In the second, a → f is ignored and a
has no causes row. Seeing c's citation of a in its body
cannot add the unasked question at a.

| Pair | Winning test under uses | Decisions row under uses | Winning test under quotes | Decisions row under quotes |
|---|---:|---:|---:|---:|
| a → f | 1 | 0 | 0 | 0 |
| b → f | 2 | 3 | 2 | 2 |
| c → a | 2 | 2 | absent | absent |
| c → b | 2 | 1 | 2 | 1 |
| d → c | 2 | 4 | 2 | 3 |

The two decisions by c under "uses" and its one under
"quotes" are ineffective. In the first run the causes rows
are b,d,a,c,f. The last row leads to decisions 0 and 3.
In the second they are b,d,f,c. Row 2 leads to decisions
0 and 2, with only 2 effective.

- For a → f use all six links from [§11](#six-links-to-one-decision).
  Under "uses" test 1's second form has witness 2, so it
  leads to (0,0) and (1,1). Under "quotes" all seven forms
  lead to that occurrence. Even the ignored decision keeps
  the two uses occurrences with their four contributions.
- For b → f only M(Q) hits with "uses". With "quotes"
  all four separate M(U) forms also hit. Each hit leads to
  (1,0). At c → a, c → b and d → c only the four separate
  M(U) forms hit with "uses". No form hits there with
  "quotes". For c → b witness index 0 leads to authored
  position 1.
- With "uses" require the twenty demands of §8. With
  "quotes" remove the four about a. The last two links
  c → b and d → c are now (6,0) and (11,0). Of sixteen
  demands ten miss. Reverse the slot in each run. Visit
  f,b,a,c,d with "uses" and f,b,c,d with "quotes". Trace
  back to the same stores, questions and local rows.

Concatenate as in §8 with L first. For the three output
relations hash each standalone Set as in §10.

| Binding | Item | Octets | SHA-256 |
|---|---|---:|---|
| quotes | Questions | 1,776 | `ac3a3cf74725baa44c6bb010191f208be5172e356331d6854ce7844fd34c3fa4` |
| quotes | Pins | 512 | `a13ef02520799191e703ecb90b213eb4d7d6a3142cda446a415e74be98c17745` |
| quotes | Responses | 2,947 | `78907941ad4905489546ab83b692fc97e950c14c6693ff50671413cb31356a80` |
| both | Survivors | 41 | `9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b` |
| uses | Causes | 360 | `755683abc5991a625ae878171b7d8009da36897bd823b9170b59cecdf03506e4` |
| uses | Decisions | 473 | `f9002b8b08055f4f22216ac3f97945cdd8251a2a3c070a4c5642997d75528fc4` |
| quotes | Causes | 289 | `06cb4fb103287805a4f74c23de995fc8d7a57168a42715312f649e511bda0509` |
| quotes | Decisions | 393 | `2a697a2f52eded3a77f609d75fb85cc9070c22d7f67184dc903b9127b6f98fee` |

### A missing answer and a committed omission

Start again at f with both roles. Use wanted = "uses".
Each rule below has fallback ignore. The letters name rules
only in this example.

- P suppresses if source = a.
- H has P's test, then disputes if false and M(Q).
- S disputes if M(U) and M(C).
- T disputes if M(U and C).

At R's quotes request about **a** supply the two extra
note bodies from [§8](#a-conflict-behind-an-omission).
Identify their Refs only for the identity comparison.
The conflict is reached exactly when a is visited.
In each edit keep the other answers. Commit anew to an
edited response with fresh signed evidence. A withheld
response keeps its original commitment.

| Change at f | P visits a | H visits a | S visits a | T visits a |
|---|---|---|---|---|
| None | yes | yes | yes | no |
| Withhold L's quotes response | yes | no | no | no |
| Withhold R's uses response | yes | no | no | no |
| Commit to an empty L quotes answer | yes | yes | yes | no |
| Also omit a from R's quotes answer, keeping b | yes | yes | no | no |
| Instead change only L's qualification for quotes | yes | yes | yes | no |

A yes gives identity-conflict. A no gives incomplete on
an edited row and succeeds on the unedited row. With real
distinct Refs every edit gives incomplete and the original
passes. H needs the entire group even when test 0 wins.
A signed empty answer lets the rule run. The missing
implied row is a later contradiction. With a omitted from
both quotes answers, S cannot borrow position 2 from the
body supplied for uses. Change L's qualification from 1
to 2 in the final row. This disagrees with L's uses report
but leaves each response individually valid.

Withhold L's quotes response again and add a as a seed.
Every rule reaches the conflict. Separately place the
conflicting notes on the failed request itself. Every rule
refuses identity-conflict there, even with f alone.

### One failed visit cannot close another path

Return to the five tests with "uses". Put the conflict at
d as in §8. Withhold R's **empty** quotes answer about a.
This blocks c → a despite L's uses response. Continue at b.
Its group reaches c and then d. Also withhold R's empty
quotes answer about b. The conflict is now unreachable
and the outcome is incomplete. Add c as a seed and the
conflict is reached again. Repeat with the slot reversed.
With real distinct Refs all three runs give incomplete.

Finally use the intact graph with no conflict. Ignore if
target = a and M(U), otherwise dispute. Keep c → a ignored
and c → b effective. Both decisions lead to c's causes row.
Reversing the slot encounters the effective pair first.
Keep both judgments even when c was already reached.

## 14. Which endpoints does the whole rule need?

Use the group a → f in [§12](#12-must-the-same-occurrence-satisfy-both-conditions)
and the keys K and J from [the proof cases](proofs.md#three-positive-proofs).
Here H and P are independent of S. Take their complete
answers as given. H can include f even though neither
component of S holds it. A complete miss in H supplies
None. A complete miss in P supplies an empty set. Neither
can stand in for a missing response.

A Header is the [chapter 04 record](../../spec/alg2/04-coverage.md#2-the-exact-question),
with its own Ref, generation 2, profile preview.1, the
body's claimed author and three absent times. Use the
[chapter 05](../../spec/alg2/05-typed-bytes.md) spelling,
including [2,1] for generation. Each signer set contains
the distinct keys from the corresponding proofs. The
order of the two keys is J,K.

### A co-signer and a missing header

Use [verified self-retraction](../../spec/alg2/08-discovery.md#example-policy-for-verified-self-retraction)
with the following exact tests. Write case(x, y, h, z)
for the chapter 11 option case on x, returning y on None
and binding h in z on Some. In this table SH, TH and SS
select sourceHeader, targetHeader and sourceSigners
directly on the current pair. Use Bool literals for true
and false and field selections on the local headers.

| Test | Condition | Disposition |
|---:|---|---|
| 0 | case(SH, true, s, case(TH, true, t, not member(s.author, SS))) | ignore |
| 1 | case(SH, false, s, case(TH, false, t, s.author = t.author)) | suppress |

Fallback dispute. The pair fields in order are source,
sourceHeader, sourceSigners, target and targetHeader.
There is no targetSigners field. Even when SH is None
both TH and SS are required. The two cases can reuse
the names s and t across tests.

Start with both headers present and SS = {J,K}. Change
one input per row from that start. For the last row
replace K by J as the claimed author of a and keep its
four pointers. The new 247-octet body has Ref
`751700459872c7bc4e67ecf821c1a18040291b8a0b9dea889141db0a7921316a`.
Use that Ref throughout the pair, source header and group.
The new source has both signatures. Digest each standalone
pair value, without the group.

| Change | Tests 0,1 | Winner | Decision | Octets | SHA-256 |
|---|---|---|---|---:|---|
| None | false,true | 1 | suppress | 558 | `ffcf17bce42792fbeee4d1bdd646574a10ac3a6191bc1978bf33fb44830aaefc` |
| SS = {J} | true,true | 0 | ignore | 524 | `a8feead24dac8f12c335b41e11852d21ba38e55874c6a93c2884f71776bffcf6` |
| SS empty | true,true | 0 | ignore | 490 | `eab3c6cf6c6e5f66887a4a5e823f792c50d8c75d0da21635c9c41004ffce6977` |
| SH absent | true,false | 0 | ignore | 473 | `26db671f0bd5e4f2744e6277ad57657d5c5d6e634a5ba971527b6ce8b577e265` |
| TH absent | true,false | 0 | ignore | 473 | `b84c4d53e63e7f8937da95f3d1fb3f12e0a14957c95e62a9f604fb3c25c84f2d` |
| Source by J | false,false | fallback | dispute | 558 | `2ee55557ced78122426df469cf140c2c3c78fe0e8e930ccfc1970c251b7b2817` |

For both sources vary header presence independently and
use each of {}, {J}, {K}, {J,K} for SS. Of 32 judgments,
28 ignore, two suppress and two dispute. In two of the
ignored cases test 1 is also true.

### A later test changes the first test's type

Return to the original a. Keep the two tests and fallback
above. Insert test 0 before them and test 3 after them.
The old tests now have indices 1 and 2.

- Test 0 ignores if the whole current row equals the
  value parameter expected.
- Test 3 disputes on true or M(Q and member(J, pair.targetSigners)).
  As in §12, M is matching and Q is p.role = "quotes".
  Use a Key literal for J and a direct field selection
  on the pair field of the predicate row.

Only the skipped operand in test 3 names targetSigners.
This fixes the type of expected and of the current row
even in test 0. Add targetSigners Set(Key) last. In W,
supply both headers, source signers {J,K} and target
signers {J}. In W0 change only the target set to empty.

| Standalone value | Octets | SHA-256 |
|---|---:|---|
| W | 611 | `e1bcaf061d269961ad6a70c6110b9eb768d852164469684896c27a9191c4c1b8` |
| W0 | 577 | `778ea3199ae5b6da91508307e05501b50a218a726cf1c443f1e68bc9cc94e3eb` |
| Environment for group index 2 with W | 756 | `fed560d080f99e26afe38e5691a8abd2265ec9dcb93bae9e7003595f524c1bf7` |

| Pair | expected | Test results in order | Winner | Decision | Witnesses of M |
|---|---|---|---:|---|---|
| W | W | true,false,true,true | 0 | ignore | [2] |
| W0 | W | false,false,true,true | 2 | suppress | [] |
| W | W0 | false,false,true,true | 2 | suppress | [2] |
| W0 | W0 | true,false,true,true | 0 | ignore | [] |

Remove test 3 while keeping expected declared at the
type of W. Require invalid-program. The whole row no
longer has that type. Declare expected at the five-field
type instead and the shortened rule checks. Restoring
test 3 now makes it invalid again.

### Direct selections and aliases

Use the [selection rule of chapter 11](../../spec/alg2/11-program-bytes.md#4-correction-rules).
Write R for the current pair row in a test. The following
cases use a Bool condition, ignore on true and fallback
dispute. No other fields are selected unless stated.

- Compare sourceSigners on (if true then R else R) to
  the empty Set(Key) literal. Require invalid-program.
  Add a later test comparing R.sourceSigners directly to
  itself. Both tests now check. At {J,K} require false,true
  with winner 1. Reverse the tests and require true,false
  with winner 0. Repeat through a local bound to R in
  the Some arm of a case on Some(R).
- Inside M the current row has fields p and pair. Selecting
  targetHeader on the pair field adds it. Selecting it on
  the current row itself or on p is invalid-program. A
  field on an option local bound to a Header belongs to
  that Header.
- Compare a field named sourceSigners on a constructed
  record or value parameter to itself. Keep only source
  and target on the pair. Also put a direct selection on
  R inside a constructed field. That selection counts.

For each subset of the four endpoints, compare every
selected field to itself in a separate test. Start with
a whole-row equality against expected at exactly that
subset's type. Use the corresponding fields of W. Repeat
with the selections inside M on the predicate's pair.
Every equality passes. Each M has witnesses [0,1,2].
Give sourceHeader, sourceSigners, targetHeader and
targetSigners weights 1, 2, 4 and 8 respectively. In
order of total weight 0 through 15 concatenate the
sixteen standalone pair values without separators.
The 5,840 octets have SHA-256
`977319a057e7035954ba315051e52f412fa599288b44c3832d9cbed771f9c7e1`.

## 15. Which proofs support one signer?

Use [chapter 08 §4](../../spec/alg2/08-discovery.md#4-one-decision-per-pair)
on fixed, complete reads. First isolate the fields. A and
B are the [assertion byte cases](assertion-bytes.md). X
is a Ref of 32 octets each 80 hex. These examples supply
ordered pairs to check their inputs. They assert no
citation between A and B. The final case uses an actual
matching group.

### Three keys in two slots

Use history and no cutoffs. Each component has its ASCII
name as source, revision and boundary each 01 hex. For
each read the keys in Ref order are B, X, A. Demand
positions start at zero separately in each slot and run
across a row before moving to the next key. Each dash
means a complete empty response.

| Key | H East | H West | P Zed | P Alpha | P Mirror |
|---|---|---|---|---|---|
| B | – | B | – | Q | – |
| X | – | – | – | – | – |
| A | A | A | P, P2 | C, P | C, P2 |

H asks body, P asks proof. In the cells P and P2 are the
two [proofs by K](proofs.md#point-checks-in-complete-proofs)
on A. C is J's co-signature, Q is K's proof on B. Supply
the body in each component answering with a row. This is
[coverage §10](coverage.md#two-signatures-by-one-key)
with X inserted. B's three present times are −1, 0 and
10 microseconds in authored, lower and upper order.

| Field input | Union row | Evidence | (demand, local row) |
|---|---:|---|---|
| H at B | 0 | Header B | (1,0) |
| H at A | 1 | Header A | (4,0), (5,0) |
| P at B, element 0 K | 0 | Q | (1,0) |
| P at A, element 0 J | 1 | C | (7,0), (8,0) |
| P at A, element 1 K | 2 | P | (6,0), (7,1) |
| P at A, element 1 K | 3 | P2 | (6,1), (8,1) |

The three H ranges are [0,1), [1,1), [1,2), with misses
0, 2, 3. P gives [0,1), [1,1), [1,4), with misses 0, 2,
3, 4, 5. X gives None and {}. Only X gives both. The
empty ranges still identify different questions from B
and A. A key outside the three has no answer here.

Select all four fields. Number the key positions within
each read. The field order below omits the two plain Refs.

| Pair | sourceHeader | sourceSigners | targetHeader | targetSigners |
|---|---|---|---|---|
| A → B | H[2] | P[2] | H[0] | P[0] |
| B → X | H[0] | P[0] | H[1] | P[1] |
| A → A | H[2] | P[2] | H[2] | P[2] |

P[2] means key position 2 in the proof read. Both
uses on the symbolic self-pair lead
to the same proofs. K on the two sides of A → B leads to
different proofs. Reverse each slot, moving every response
with its name. Change each demand d to
`floor(d/c) × c + c − 1 − (d mod c)` for that slot's
width c. Keep local rows, union rows and projected values.

Now keep the full H read but ask P only at B and A.
Use A → B. The source header still uses H[2]. The
source signers now use P[1]. Their six contributions
have the original positions of coverage §10. The pair
bytes stay fixed. If P asked only at B, the source
signers would be unknown.

### Lose a copy, a proof or a signer

Start from the original table for each change. Advance
the revision of each changed component and issue fresh
evidence. Keep all other holdings.

1. Remove P from Zed. The union stays fixed. Row 2 now
   has (7,1) alone. Row 3 has (6,0) and (8,1). Position
   (6,0) once supplied P and now supplies P2.
2. Remove P2 from Zed and Mirror. The union loses row 3.
   Element 1 at A still gives K, now from row 2 alone.
   All three pairs stay byte-identical.
3. Remove C from Alpha and Mirror. Row 0 stays Q. P and
   P2 move to 1 and 2 with groups [(6,0),(7,0)] and
   [(6,1),(8,0)]. A now has only K, at element 0.
4. Withhold Alpha's empty X response. The proof read
   refuses incomplete. Separately, withhold A's body
   from Zed's answer at A. Require the same refusal.
   Neither the H read nor another P component can repair it.
5. Give Mirror the same coordinates as Zed, under a
   separate name and pins. Their original answers at A
   disagree by omission. Require incomplete. With the
   same P and P2 answers on both, keep both copies of
   both proofs. Alpha still supplies C.

### Standalone values

Each digest covers one [chapter 05 value](../../spec/alg2/05-typed-bytes.md).
The last three rows refer to changes 2 and 3.

| Value | Octets | SHA-256 |
|---|---:|---|
| Keys B, X, A | 146 | `9a437a5ed680458941e44a5a3f03f792c0cf2ab5df5bae7674dc73b6fe454ceb` |
| H union | 375 | `8ab1b3e9b2c4c464fada2a0444bdf802a531c6832b968edbdc21b667ad8b54c5` |
| P union | 1250 | `115cf21b5fd919f4cbdea83f3d5491dcac55304191f55453c291de5a3b5fcf91` |
| Header option at B | 194 | `f38ccf4cb6a05cff22497483141599f758df84bc8a50152d6b07268ba3a8ac58` |
| Header option at X | 106 | `f15e70b8325d80ad8b242f412885b730b00fdb318e89167d7b50d318f8a00a78` |
| Header option at A | 191 | `5695c4e471fc60421a730a2ef596d4ded36c117811e427762fcb41fab1b97ced` |
| Signers at B | 67 | `4e180ff565e479ba36d677c85ff6657a07a4493fcf7db324399b318eaf2a3ea7` |
| Signers at X | 33 | `2bd570ecc15c6368c27e62e31f4cf11faf259a4004136b53fd1a1074cae07888` |
| Signers at A | 101 | `7dc3dd99731783aa813f9650c7a7478163c98089859b053b14136c5012ba5b37` |
| A → B | 614 | `0be64ad760b38416df4345a15d998a561d2ccaeb463ead611740c7022cda1fb0` |
| B → X | 461 | `c5b1ebeefad59fd14687a7ddf260423250e4d33662e3c1a2a14132c2779cdd9d` |
| A → A | 645 | `c40bdf6ea61a4db05de58d69bb8c21e83cae0cc0496c4e34e625fe07b10e6573` |
| P union without P2 | 958 | `44c373913e0ef29d66ac52744e3d88eb0918c3545c1f4f872a96eee10e1a21c0` |
| P union without C | 958 | `a8b769faae1f101ce08abb496491accf54307c82fd742a1f8421f8351e0df0d9` |
| A → B without C | 580 | `53ddbb732752be5b9613d04fc45ba2aa29145db7dd0365f91654be8d976a09d5` |

### A field used only behind a true disjunction

Now take [a and f](#two-roles-and-two-paths) and
[the rules of §14](#14-which-endpoints-does-the-whole-rule-need).
Use the same five distinct sources as above. Each proof
is the deterministic [chapter 03 signature](../../spec/alg2/03-proofs.md#2-producing-a-proof)
by the indicated fixture key. Both H components hold both
headers. Read f then a. In P use these complete answers.

| Key | Zed | Alpha | Mirror |
|---|---|---|---|
| f | – | J | – |
| a | K | J, K | J |

This supplies W. The target signer leads to union row 0
and (1,0). Source J leads to row 1 with (4,0),(5,0) and
source K to row 2 with (3,0),(4,1). The two J signatures
are on different bodies. With a fresh Alpha revision
removing the signature on f, its explicit miss supplies
W0. All three components miss at f. Source J now leads
to row 0. Withhold Alpha's response there instead and
there is no W0. The fourth test still needs that input
even when the first test would win.

For the five-field rule of §14 ask P only at a. Both
headers and the source signers suffice. This gives the
558-octet pair. With only J signing a it gives the
524-octet pair. Now omit a from both H components under
new revisions and restore both signers in P. Require
the 473-octet pair with sourceHeader absent. P still
requires the body of a wherever a proof is returned.
Keep the slots separate even though they concern the
same Ref.

## 16. Which endpoint requests survive a blocked path?

Apply [08 §§3–6](../../spec/alg2/08-discovery.md#3-correctd-s-roles-h-p-rule).
Use [the two paths of §8](#two-roles-and-two-paths) with
seed f, both roles and the same evidence conventions.
Keep the five bodies. Add a component E with source ASCII E,
revision and boundary 01 hex. The binding has three names
L, R, E. The slots below reuse those names.

| Slot | Components in order | Contents relevant here |
|---|---|---|
| S | L, R | L has a,c and R has a,b,d as in §8 |
| H | E, L | E has f,b,d and L has a,c |
| P | R, L | R has J and K on a, K on b and d. L has K on a and c. |

Use the deterministic chapter 03 proofs. A store supplies
the body once with each answer needing it, even for two
proofs. All three slots use history with no cutoffs. Use
K issuing with qualification 1 and J observing with token
01 hex throughout. Each change below starts from the original
unless stated. Give changed holdings fresh revisions at
every use of that component. Give changed answers fresh
evidence and use a new observation token if the same question
has a different report.

### Ten reads behind twenty field uses

Use [the four tests of §14](#a-later-test-changes-the-first-tests-type)
with expected = W. The first pair is W0. The test behind
the true disjunction needs the proof read at f. Both
stores answer empty. Every pair gives false,false,true,true,
winner 2, suppress, with no matching witnesses for test 3.
For the other four pairs the role is uses or the target
lacks J. The seven incoming occurrences and ten links are
the [suppress case of §11](#six-links-to-one-decision).
The three output Sets have those same bytes.

Keep incoming demand numbers as in §8. Number endpoint
reads separately from zero, on first use, visiting pairs
in first encounter order and fields in name order. For
each visit first take its incoming batch, then a batch of
only the new endpoint requests. Each read has two component
demands here. Demand 2i and 2i + 1 of the endpoint sequence
belong to read i, in its slot order. These local positions
fix the examples. They impose no transport order.

| Pair | Decisions row | sourceHeader | sourceSigners | targetHeader | targetSigners |
|---|---:|---:|---:|---:|---:|
| a → f | 4 | 0 | 1 | 2 | 3 |
| b → f | 2 | 4 | 5 | 2 | 3 |
| c → a | 1 | 6 | 7 | 0 | 1 |
| c → b | 0 | 6 | 7 | 4 | 5 |
| d → c | 3 | 8 | 9 | 6 | 7 |

- At f ask for reads 0 through 5. At a add 6 and 7.
  At b add none. At c add 8 and 9. At d add none.
- Read 1 supplies J from (2,0) and K from (2,1) and
  (3,0), in (endpoint demand, local row) positions.
  Its two uses are decisions 4 and 1 on opposite sides.
  Read 7 supplies K at (15,0) to decisions 1, 0 and 3.
  Only the last uses c as target. Both suppressions by
  c are ineffective. Keep all three uses.
- Endpoint misses are 0,5,6,7,9,11,12,14,17,19.
  In particular 6 and 7 support the empty set in both
  uses of read 3. The header of f comes from (4,0).
- Reverse H and P separately. Each affected demand
  swaps with its neighbour, keeping its rows. Reverse
  S alone and visit f,b,a,c,d. First acquire the two
  fields of b, then f, then a, then c, then d. Follow
  the names throughout. The three outputs stay fixed.

### Same proof requests after a rule change

Change only expected to W0. At a → f test 0 now wins
with ignore. Keep the other three tests and all four
field uses. Visit f,b,c,d. No incoming question at a.
There are still ten endpoint reads, in the original
order. At b add 6 and 7. Read 1 now supports just
the ignored decision. Read 7 supports two decisions.
The four decisions in row order are a → f ignored,
c → b ineffective, b → f effective, d → c effective.
The causes order is b,d,f,c. No seed survives.
The incoming questions, pins and responses are those
of [§13 with quotes](#13-which-answers-let-the-reader-follow-a-correction).

The two bindings ask the same
endpoint questions here because c also cites b. If c
cited only a, expected W would still need ten reads
and expected W0 would stop at six.

For both bindings concatenate the endpoint questions,
raw observation Refs and standalone typed responses
separately in endpoint demand order. Concatenate the
standalone resolved pairs in encounter order. Digest
each output separately as in §11.

| Value | Octets | SHA-256 |
|---|---:|---|
| Endpoint questions | 1790 | `e7e3a974f77dc4dce7466d56ab09442447e2d489fc7f5ef7c6135c6ce6ef1671` |
| Endpoint pins | 640 | `8d8841f6c212692c2fb05ef0f791d216911d77660bdb2829411c1857aa89893c` |
| Endpoint responses | 4477 | `d029876daf3c42f64f2a2ceeba7ab949e229a5eccc317678468407f57e1bba53` |
| Pairs with expected W | 2885 | `009455e55825c33637a9a74fa644974dcfb2c1ed865592255ec33681a7391b52` |
| Pairs with expected W0 | 2274 | `1daa07354e3413c409f1013348f3c9a960905ebfd70438d6c9e84f28a6d70772` |
| Causes with expected W0 | 289 | `06cb4fb103287805a4f74c23de995fc8d7a57168a42715312f649e511bda0509` |
| Decisions with expected W0 | 393 | `2a697a2f52eded3a77f609d75fb85cc9070c22d7f67184dc903b9127b6f98fee` |

Add f and J's proof on f to R under a new revision.
Keep expected = W. Now a → f is W. Both a → f and
b → f have a witness for test 3, at group index 2
and 0 respectively. Both lead to J's proof at R.
Only a → f is ignored. The outputs equal those with
expected W0 above. Withholding R's proof response at
f instead of changing holdings gives incomplete.

### Where a missing answer stops exploration

Return to the original with expected W. Place the two
[note bodies of §8](#a-conflict-behind-an-omission) only
at R's incoming quotes request at d. They are unused
candidates for that answer. Identify their Refs only in
the symbolic conflict comparison. Ask about d if and only
if that conflict is reached. With true addresses every
row of the table gives incomplete. With the symbolic
conflict require identity-conflict for yes, incomplete
for no. A withheld response leaves its commitment in place.

| Change | Visit a | Visit b | Visit c | Visit d |
|---|---|---|---|---|
| Withhold L's proof response at a, although R has K | no | yes | yes | yes |
| Withhold E's empty body response at a | no | yes | yes | yes |
| Withhold L's proof response at c | yes | yes | no | no |
| Same, add seed c | yes | yes | yes | no |
| Withhold either proof response at f | no | no | no | no |
| Withhold L's quotes response at f | no | no | no | no |
| Same, use the two tests of §14 alone | yes | yes | yes | yes |
| L commits to a complete body miss at a | no | yes | yes | yes |
| L reports qualification 2 only for proof at a | yes | yes | yes | yes |

At c as an extra seed the failed proof read still
blocks d → c through targetSigners. No second attempt.
With the two tests alone there is no matching form and
no targetSigners. Never ask P at f in that case. A
committed miss at L for body(a) supplies None because
E also misses. Ignore a → f even though L's incoming
row proves that miss inconsistent. Do not repair it.
Separately put the conflict only at the incoming quotes
request about a in R. It stays hidden in that case,
but is reached with the qualification change alone.

Finally put both notes only in L's proof reply at a.
Withhold L's quotes response at f. R still supplies a.
Matching blocks judgment at f but all twelve endpoint
demands there remain, including the one carrying the
conflict. Withhold that proof response as well, keeping
the two candidates. The conflict still wins. Instead
withhold every incoming response at f that supplies a.
No candidate pair asks about a, even if the failed
requests supply a's body. Require incomplete.

## 17. Which pointer did the rule inspect?

Take a → f from [§8](#two-roles-and-two-paths) with
the pair and incoming group of [§12](#12-must-the-same-occurrence-satisfy-both-conditions).
Use both roles. L and R each supply all four rows of
pointers(a). Each row in the union still carries key
{ref a}. The two copies of each row give one input to
a source predicate. Write M for matching and P for
the [pointer form](../../spec/alg2/11-program-bytes.md#4-correction-rules)
in this section.

| Authored position | Role | Target | Context | M index | P index |
|---:|---|---|---|---:|---:|
| 0 | uses | Ref(f) | None | 0 | 0 |
| 1 | uses | Ref(f) | None | 1 | 1 |
| 2 | quotes | Ref(f) | Some("c") | 2 | 3 |
| 3 | uses | Occurrence(f,0) | None | absent | 2 |

M uses increasing authored position in the group. P uses
row order in the source relation. All keys are equal,
so context sorts before position. Indices start at zero.
For either predicate p is the Pointer value inside a row.
At position 2 the two forms have the same environment
bytes even though their indices differ.

### One index, two witnesses

Let O be p.target = the literal Target Occurrence(f,0),
C be p.context = the literal Some("c") and U be
p.role = "uses". Use equality on each named field.
Take ignore as fallback. Number each appearance of
either form within its test from left to right.

| Test | Condition | Disposition | Bool | Witness lists in order |
|---:|---|---|---|---|
| 0 | M(O) | ignore | false | M [] |
| 1 | P(O and C) | ignore | false | P [] |
| 2 | P(O) and M(C) | dispute | true | P [2], M [2] |
| 3 | M(U) or P(U) | suppress | true | M [0,1], P [0,1,2] |
| 4 | P(C) and P(O) | ignore | true | P [3], P [2] |

Test 2 wins. Its two witnesses have index 2 in different
inputs. No single source pointer meets both conditions
in test 1. Test 4 permits two different source pointers.
Keep the three P hits in test 3 even though M(U) is true.

- Request only uses. M has positions 0 and 1. Test 2
  loses its C witness. Test 3 wins. P(C) still has [3].
- Request only quotes. M has just position 2 at index 0.
  Test 2 wins with P [2], M [0]. M(U) has no hit and
  P(U) still has three.
- In [§5](#5-ignore-one-edge-and-follow-another-from-the-same-source)
  use the original n. Its one pointers relation orders
  positions 1,2,3,4,0. P(context = Some("draft")) has
  [4] at both d and e. M for that condition has [0] at
  d and [] at e. The source predicate can ignore both
  pairs even though the draft occurrence cites only d.

### Decide on the supplied rows

Return to both roles at a → f. Hold the incoming group
fixed. Vary the union of individually valid pointers
answers below. These are **local judgments** before
the joint check of [08 §5](../../spec/alg2/08-discovery.md).
For each changed union have both stores commit to and
deliver exactly the indicated subset. Each omission
contradicts the body at that store. The instruction
eventually refuses incomplete in the absence of a
higher conflict.

| Source positions in row order | True tests | Winner | P(O) | P(C) | P(U) |
|---|---|---:|---|---|---|
| 0,1,3,2 | 2,3,4 | 2 | [2] | [3] | [0,1,2] |
| 0,1,2 | 3 | 3 | [] | [2] | [0,1] |
| 3 | 2,3 | 2 | [0] | [] | [0] |
| empty | 3 | 3 | [] | [] | [] |

Even in the last row M(C) has [2]. On the same a → f
pair try a separate rule with just one test. Suppress
if `not P(C)`, otherwise ignore. On the empty Set P(C)
has [] and test 0 wins. On the full Set P(C) has [3]
and the fallback acts. If either store withholds its
required response the pair gets no judgment, even if
the other supplies all four rows.

Use [chapter 05 standalone values](../../spec/alg2/05-typed-bytes.md).
Hash the keyed Sets themselves before any projection.
The last value is {p, pair} at authored position 3 with
the two-field pair. The other three environments are
in §12.

| Input | Octets | SHA-256 |
|---|---:|---|
| 0,1,3,2 | 573 | `aca5a7d1547df8aaf019e7edaa0ddcfea765d32ebfe6921961e7199fc6d23765` |
| 0,1,2 | 456 | `f910374af2b3d2dedb47843828fb1c8afb0a518b0ba660b412d2fb817e706243` |
| 3 | 221 | `3275742f5c27906493e851793736226c5309b1b0460cb58bdb3b9f4554d6a75b` |
| empty | 104 | `5e34da3baeba06bc890376e7304737b53fcf09e08dbe3ffb78d88f2f82636616` |
| Environment at position 3 | 261 | `a9bbd698a2f01c650e22a8cb3c6ffac634ad93f16dd08aa5897627dbdb4e07d0` |

## 18. One source read behind two judgments

Keep the graph, holdings, evidence and changes of revision
and token from [§16](#16-which-endpoint-requests-survive-a-blocked-path).
Start at f, with both roles. L and R also answer pointers
in S, each giving all positions of every assertion it
holds and an explicit empty response otherwise. Deliver
one body per nonempty answer. Keep the distinction in
[§17](#17-which-pointer-did-the-rule-inspect) between M
for matching and P for the pointer form. P in a test
always uses S. The proof slot still supplies signers.

Take the four tests and fallback of §16. Insert one
test first and append one last. Number from zero.

- Test 0 ignores if `source = a and not (P(O) and M(C))`.
  Use equality of the pair's source with the literal Ref a.
  O and C are the occurrence and context tests of §17.
- Tests 1 through 4 are the original tests in order.
- Test 5 disputes if `true or P(X)`, with X the equality
  of `extract(6, p.target)` and `some(pair.target)`.
  The extraction gives None on an Occurrence.

### Keep the read, change the target

With expected W, visit f,a,b,c,d. Give the new reads
their own numbers in first encounter order. At each
visit ask the new endpoint questions of §16 then all
new source questions, in one batch after incoming.
Use S order within each read. Source demands 2i and
2i + 1 belong to read i. At f add reads 0 and 1, at
a add 2, at b reuse 2 and at c add 3. No pair needs
pointers(f). No new read at d.

| Pair in encounter order | Decisions row | Source read | P(O) | M(C) | P(X) |
|---|---:|---:|---|---|---|
| a → f | 4 | 0 | [2] | [2] | [0,1,3] |
| b → f | 2 | 1 | [] | [] | [0] |
| c → a | 1 | 2 | [] | [] | [0] |
| c → b | 0 | 2 | [] | [] | [1] |
| d → c | 3 | 3 | [] | [] | [0] |

At a → f the two hits at index 2 name positions 3 and
2 respectively. The first comes from source demands
0 and 1 at local row 2. The second comes from incoming
quotes at (0,0) and (1,1). That occurrence is also
present at source row 3, at (0,3) and (1,3). Test 4's
matching list is empty everywhere. True tests are 3,4,5.
Test 3 wins. Keep decisions 1 and 0 on read 2 even
though both suppressions are ineffective.

| Read | Ref | Authored positions in union order | Contributors per row as (source demand, local row) |
|---:|---|---|---|
| 0 | a | 0,1,3,2 | (0,i) and (1,i) for each row i |
| 1 | b | 0 | (3,0) |
| 2 | c | 0,1 | (4,0) then (4,1) |
| 3 | d | 0 | (7,0) |

Source misses are 2,5,6. With expected W0 the first
pair also passes test 1, which wins with ignore. Keep
its source use and all its witnesses. Visit f,b,c,d.
Read 2 first occurs at b, serving only c → b with
P(X) = [1]. Decisions rows in encounter order are
0,2,1,3. For each binding keep §16's incoming and
endpoint sequences, pairs and outputs exactly.

Concatenate questions, raw observation Refs and typed
responses separately in source demand order. Concatenate
the standalone keyed union Sets in source read order.

| Value for either binding | Octets | SHA-256 |
|---|---:|---|
| Source questions | 744 | `5f66fe3fbaa2ed15cbeacc4ad64fbc1b2867c14936ae9bca825c094b5b15cf22` |
| Source pins | 256 | `99fb2f23ce682e80f4ea1ee6eb14f371b11614f0d9d44b07b5e98ba7ebe5f7c8` |
| Source responses | 2236 | `49eb50c80ef9f663a212971439027514c7cc82ba751573406f8d3ad46473071f` |
| Source unions | 1351 | `93fbf40ca926c2fcfbaa84b5972c34005d2c6ed5f50aac33d60a074cb5bfd993` |

With W reverse S alone. Encounter b before a and read
b,a,c,d in that order. The uses of c become decisions
0,1 with P(X) = [1] then [0]. With the original S and
only the quotes role, read just a,b. At a → f M(C)
becomes [0]. P(O) and P(X) stay fixed.

### What survives a failed source request?

Start each change from W and the original slots.
Use the two unused notes at R's incoming quotes
request at d as in §16. A withheld response leaves
the commitment. Each omission below has a fresh
commitment to the smaller answer. With real addresses
each row gives incomplete. With the symbolic conflict
require identity-conflict exactly when d is visited.
Require these visits in either S order.

| Change | Visit a | Visit b | Visit c | Visit d |
|---|---|---|---|---|
| Withhold L's pointers(a) | no | yes | yes | yes |
| Withhold L's empty pointers(b) | yes | no | yes | yes |
| Withhold both above | no | no | no | no |
| Withhold R's empty pointers(c) | yes | yes | no | no |
| Same, also seed c | yes | yes | yes | yes |
| Withhold L's empty pointers(d) | yes | yes | yes | no |
| Withhold L's incoming quotes at f | no | no | no | no |
| Same, use only suppress if P(X), fallback ignore | yes | yes | yes | yes |
| Both stores omit position 3 at pointers(a) | no | yes | yes | yes |
| Only L omits position 3 at pointers(a) | yes | yes | yes | yes |
| L commits to empty pointers(c) | yes | yes | yes | yes |
| L gives qualification 2 only at pointers(a) | yes | yes | yes | yes |

A failed pointers(c) blocks both pairs from c. It
does not block d → c, which needs pointers(d).
Compare the failed proof read in §16. An empty union
at c still lets test 3 win twice with no P(X) hits.
At a, a single copy of position 3 suffices for P(O)
when both responses pass. Move the conflict to R's
incoming quotes at a. It stays hidden when both
copies are omitted, and wins when only L omits it.

Separately withhold L's incoming uses answer at a.
R supplies no c there, so first ask pointers(c) at b.
Instead withhold R's empty incoming uses answer at a.
L supplies c, so ask pointers(c) at a even though
matching blocks that pair. Reuse the read at b.
In both cases reach d. With S reversed, b comes
before a and first asks for pointers(c) in both cases.

Finally seed a and b alone. Use only suppress if
`not P(true)`, fallback ignore. Put the conflict
only at R's incoming quotes at c. With full answers
ignore both pairs from c and succeed under real
and symbolic addresses. If L commits to empty
pointers(c), suppress twice and reach the conflict.
With real addresses refuse incomplete. Withhold
R's empty pointers(c) instead. Both pairs are
blocked and the conflict stays hidden.

## 19. Which earlier rows support this decision?

Use [the two paths of §8](#two-roles-and-two-paths)
and [the slots of §16](#16-which-endpoint-requests-survive-a-blocked-path).
Start with f, both roles and S in order L,R. Use K and J
from [the proof cases](proofs.md#three-positive-proofs).
Bind the Key parameter "K" to K. Bind the relation
parameter "grants" to G. Its rows have fields ref Ref,
sourceSigners Set(Key) and target Ref. Here is the whole
input in typed order. Row numbers start at zero.

| G | ref | sourceSigners | target |
|---:|---|---|---|
| 0 | f | {K} | d |
| 1 | b | {J} | f |
| 2 | a | {J} | f |
| 3 | a | {J,K} | f |
| 4 | a | {K} | f |
| 5 | c | {J} | b |
| 6 | c | {K} | a |

Apply [08 §4](../../spec/alg2/08-discovery.md#4-one-decision-per-pair)
and [11 §4](../../spec/alg2/11-program-bytes.md#4-correction-rules).
Each test has one exists form over ["grants"]. E reads the
pair itself, F the grant itself. In the predicate g and pair
are fields of the current row. Each dot is one field selection.

| Test | E | F | Predicate | Outer expression | Disposition |
|---:|---|---|---|---|---|
| 0 | source | ref | and(eq(g.target, pair.target), member(param("K"), g.sourceSigners)) | exists | suppress |
| 1 | target | target | eq(g.ref, pair.source) | and(literal false, exists) | ignore |

Fallback dispute. Neither test asks for proofs. Both tests
retain the complete group and all hits, even behind false.
These lists use positions in G. The final column addresses
the decisions relation after standing.

| Pair | Group 0 | Hits 0 | Group 1 | Hits 1 | Decision |
|---|---|---|---|---|---:|
| a → f | [2,3,4] | [3,4] | [1,2,3,4] | [2,3,4] | 3 |
| b → f | [1] | [] | [1,2,3,4] | [1] | 0 |
| c → a | [5,6] | [6] | [6] | [6] | 4 |
| c → b | [5,6] | [] | [5] | [5] | 2 |
| d → c | [] | [] | [] | [] | 1 |

All five pairs are admitted. Visit f,a,b,c,d. Keep the
[seven occurrences and ten links](#six-links-to-one-decision).
At c → b one grant names b and another contains K.
Neither does both. At d → c the requested keys d and c
both miss. Grant 0 belongs to neither lookup at any pair.

Test 0 wins at a → f and c → a. The others use the
fallback. The dispute from d leaves c standing, so c
suppresses a. The suppression by a is ineffective. Only
b disputes f and f survives. Causes rows address d,a,f,c,b
in order. Reversing S visits b before a. All three output
relations and all per-pair groups and hits stay fixed.

Use standalone [chapter 05 values](../../spec/alg2/05-typed-bytes.md).
For the ten requested keys concatenate Ref values in the
table's pair order, test 0 then test 1 for each pair.
The predicate row has fields g and pair. The pair has
only source and target.

| Value | Octets | SHA-256 |
|---|---:|---|
| G | 830 | `29a11b31c1457e3ecdcc09f54567955cc1f54505db0292c2d099bd65090b337a` |
| Ten requested keys | 640 | `19814dd8ea3f05d5952a5158054aacea18726c167b92b3de4738ce4c673112f9` |
| Predicate row with G[3] at a → f | 306 | `4dda5a60958da3d8753ff61a81eb2f56628023783400e93ff6fe8ba099d70e53` |
| Survivors | 76 | `7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a` |
| Causes | 394 | `b337eadc9769f94f557929ee7500de2320ad8792f4e56f2d645cf0e257062583` |
| Decisions | 471 | `d6891ad7d0ed66af74a90741cf767e01761a1a8ef31385f1f5ac69bb6724a131` |

### Losing a witness or changing the decision

- Remove row 3. At a → f the only hit in test 0 is
  now [3], the former row 4. All outputs stay fixed.
  Remove that grant too. Now a disputes f ineffectively.
  Decisions change. Causes and survivors stay fixed.
- Restore G and bind "K" to J. Both a and b suppress f.
  c disputes a and suppresses b. Since c stands, its
  suppression of b acts. Of the two suppressions of f
  only a's acts. No seed survives.
- With G empty both requested keys at each pair have
  empty groups. All five disputes act as in §11.
- Return to G and K. Replace the outer expression in
  test 1 by its exists form alone. At b → f test 1
  now wins. Never visit b. The path through a still
  reaches c and d. At d → c neither test wins. Add b
  as a seed and c → b becomes a candidate again,
  with test 1 winning there too.

### Which missing answer matters?

Return to the original rule, G and K. In each case put
the [two note bodies of §8](#a-conflict-behind-an-omission)
only at R's incoming quotes request at a. Identify their
Refs only for the symbolic comparison. Leave commitments
in place for withheld responses. Start each case afresh.

| Change | Visit a | Real addresses | Symbolic comparison |
|---|---|---|---|
| Withhold L's incoming quotes at f | yes | incomplete | identity-conflict |
| Same, add a last test matching(literal false) to ignore | no | incomplete | incomplete |
| Withhold L's proof at a | yes | success | identity-conflict |
| Same, replace g.sourceSigners by pair.sourceSigners | no | incomplete | incomplete |
| Keep that replacement, supply all answers, change L's qualification only for proof at a to 2 with fresh evidence | yes | incomplete | identity-conflict |

R still supplies a when L's incoming answer fails. A rule
depending only on grants can decide that pair. With the
extra matching test the failed sibling blocks the visit's
judgments. In the third case no proof question is asked.
The replacement requires both proof answers even when
a grant is missing. A disagreement between individually
valid answers leaves the path open.

## 20. Which pointer and grant work together?

Use the [two roles and two paths](#two-roles-and-two-paths)
with f as seed, [the three slots](#16-which-endpoint-requests-survive-a-blocked-path)
and [the source reads of §18](#keep-the-read-change-the-target).
Bind "grants" to [G of §19](#19-which-earlier-rows-support-this-decision),
"K" to Key K and "role" to Text "uses". Keep both incoming
roles even when changing that parameter.

Suppress on a single [correlate form](../../spec/alg2/11-program-bytes.md#4-correction-rules)
over ["grants"]. Fall back to dispute. Write one field
selection for each dot. E sees the named record {p,pair},
F sees the grant itself and the predicate sees {g,p,pair}.

    E = extract(6, p.target)
    F = some(row.target)
    predicate =
      and(eq(g.ref, pair.source),
        and(eq(g.target, pair.target),
          and(eq(p.role, param("role")),
              member(param("K"), g.sourceSigners))))

The key type is Option(Ref). A pointer to an Occurrence
gives None. It does not look up the Ref of the assertion
containing that occurrence. No header or proof is requested.

### Two witnesses at each of two positions

In this table i is the row in the source union, j the row
in G. A letter in the key column means Some of its Ref.
Brackets in the last two columns list positions in G.
Each j in the final column gives one hit (i,j).

| Pair | Source read | i | Authored position | Key | Group | Hits at i |
|---|---:|---:|---:|---|---|---|
| a → f | 0 | 0 | 0 | f | [1,2,3,4] | [3,4] |
| a → f | 0 | 1 | 1 | f | [1,2,3,4] | [3,4] |
| a → f | 0 | 2 | 3 | None | [] | [] |
| a → f | 0 | 3 | 2 | f | [1,2,3,4] | [] |
| b → f | 1 | 0 | 0 | f | [1,2,3,4] | [] |
| c → a | 2 | 0 | 0 | a | [6] | [6] |
| c → a | 2 | 1 | 1 | b | [5] | [] |
| c → b | 2 | 0 | 0 | a | [6] | [] |
| c → b | 2 | 1 | 1 | b | [5] | [] |
| d → c | 3 | 0 | 0 | c | [] | [] |

At a → f keep (0,3), (0,4), (1,3) and (1,4).
Each pointer comes from both L and R. Each of these
four hits therefore leads to two stores. The duplicate
copies add no hits. At c → b the first pointer finds
grant 6 but it names a. The second finds grant 5 for b
but it lacks K. At d → c keep the key even on a miss.

Both suppressions, the three disputes and their effects
give [§19's three outputs](#19-which-earlier-rows-support-this-decision).
The four hits at a → f explain an ineffective decision.
Reverse S. Visit f,b,a,c,d and read sources b,a,c,d.
Keep both uses of c, now at b first. Each hit still leads
to the same grants and components under the new numbering.

Rebind "role" to "quotes". The only hits are (3,3) and
(3,4) at a → f. Source demands 0 and 1 both supply
local row 3. Authored position 2 also appears in incoming
demands 0 and 1 at local rows 0 and 1. Both corrections
from c dispute. Now a stands and its suppression of f
acts. No seed survives. Decisions rows in encounter
order are 4,0,3,2,1. All requests and groups stay fixed.

Use standalone [typed values](../../spec/alg2/05-typed-bytes.md)
with fields in name order. Use the original S order.
For F concatenate one key per G row in order, including
row 0. For E and its inputs concatenate in the ten-row
table order. For predicate inputs use that order then
increasing j within the group, including rejects. The
parameters are separate from each environment. All four
concatenations agree between the two bindings.

| Value | Octets | SHA-256 |
|---|---:|---|
| Seven F keys | 469 | `a2781b1e471b10d4fb484594f875d3e0e6b88670e7d4970d4d8a20d972438f3c` |
| Ten E keys | 636 | `6578b0d5cb8edbc58a52596aadc6b4b685fc60a14656bc7c78adb86d2316a7f3` |
| Ten E inputs | 2607 | `2ee66c3bc66c2ed1e72c8167047666931002f21a40af34d6d3c5b82e3dbbc170` |
| Twenty predicate inputs | 8220 | `813a09c1595bb3b93561a63928f483c98973631f98f5d698e3c9fbc5a0bf6a0e` |
| Quotes survivors | 41 | `9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b` |
| Quotes causes | 428 | `68fb34810c64f828a79d44e22204d526e8d21d65cbf30d93879eb76097cc9c49` |
| Quotes decisions | 470 | `f94c9d9e93e27d5dab4cbf16759283527fdcbc8e8bc2d4729f1fcc37dc788272` |

### One grant, one pointer or one copy fewer

Start each variation from "uses".

- Remove grant 3. The former grant 4 moves to 3.
  Keep (0,3) and (1,3) at a → f. All outputs stay fixed.
- Instead give both stores complete new answers for
  pointers(a) omitting only position 0. In the local
  judgment before consistency checking, source positions
  are now 1,3,2. Hits are (0,3) and (0,4). With only L
  omitting it, all four original hits remain. Both
  variations eventually refuse incomplete because each
  omission contradicts a body. Use fresh evidence and
  tokens for changed answers throughout.
- With G empty still ask all eight source questions.
  All ten keys miss. All five disputes act as in §11.
- With only quotes in the incoming roles, still bind
  "role" to "uses". Only a → f and b → f are candidates.
  The four hits at a → f still suppress f. Neither uses
  pointer belongs to the incoming group.

### Which failure hides the conflict?

Keep the original G and "uses". Place the [two notes](#a-conflict-behind-an-omission)
only at R's incoming quotes request at c. Start each
change afresh. Withhold a response with its commitment
still present. In both S orders require identity-conflict
under symbolic comparison exactly when c is visited.

| Change | Visit c | Real addresses |
|---|---|---|
| Withhold L's incoming quotes at f | yes | incomplete |
| Same, add a last test matching(literal false) to ignore | no | incomplete |
| Withhold R's empty pointers(c) | no | incomplete |
| Same, also seed c | yes | incomplete |
| L changes qualification only at pointers(c) to 2 | yes | incomplete |

Both pairs from c share the failed read. A failed
incoming sibling at f still leaves both pairs there
witnessed by R. Even when the added matching test
blocks judgment, still ask about the pointers of a
and b.

Finally seed a alone. Ignore on the same correlate form,
otherwise suppress. With full answers c → a is ignored,
so no request reaches the notes and the run succeeds.
Let L commit to omitting only position 0 at pointers(c).
The sole remaining row points to b. Its grant cannot
authorize c → a. Now c is visited and the symbolic
conflict wins over the omission. The same holds for a
committed empty answer from L. Withhold R's empty
answer instead, keeping L's original answer. The
pair is blocked and c is never visited. All three
changes refuse incomplete with real addresses.

## 21. Which answer served both the reader and the withdrawal?

Use [Withdraw](handoff.md#2-run-each-rule) in history mode,
with [these numbered questions and replies](coverage.md#6-what-backs-each-response-at-withdraw).
Fix the bindings and authorize all uses. Run four operations
in order on supplied inputs. The first two reproduce the
body lookup at instruction 18 and the correction at 24
in isolation from the intervening work. The last two ask
what the same evidence can tell another reader.

| Step | Operation | Slot or slots |
|---:|---|---|
| 0 | Strict body read at b,a | M |
| 1 | Correct b,a under One's rule | S, H and P each M,A |
| 2 | Strict proof read at b,n | M |
| 3 | Correct b,a with the second disposition changed to ignore | S, H and P each A,M |

Use the exact tests of [One](handoff/one.cbor), instruction
24, with role negates and context omitted. The second test
in step 1 suppresses. Step 3 keeps both tests and the dispute
fallback. Neither correction reads a proof of b.

### Four steps and fourteen answers

Visit seeds in Ref order. Append a newly reached source
to the queue. At each visit ask incoming first, then any
new fields in field name order. Give each distinct
(component name, question) an entry number at first use.
All positions here start at zero. This numbering describes
the example, separately from the portable request order.

| Step | Demands in this batch | Questions | Entries |
|---:|---|---|---|
| 0 | read 0,1 | 8,6 | 0,1 |
| 1 | incoming 0,1 at b | 13,16 | 2,3 |
| 1 | endpoint 0–5 | 10,19,11,20,8,18 | 4,5,6,7,0,8 |
| 1 | incoming 2,3 at a | 12,15 | 9,10 |
| 1 | incoming 4,5 at n | 14,17 | 11,12 |
| 2 | read 0,1 | 9,11 | 13,6 |
| 3 | incoming 0,1 at b | 16,13 | 3,2 |
| 3 | endpoint 0–5 | 19,10,20,11,18,8 | 5,4,7,6,8,0 |
| 3 | incoming 2,3 at a | 15,12 | 10,9 |

- Entry 0 is b's header from M. Read demand 0 in step 0,
  endpoint 4 in step 1 and endpoint 5 in step 3 all use it.
  In both corrections it supplies targetHeader through
  endpoint read 2. The other component's completed miss
  at entry 8 is essential in each.
- Entry 6 is J's proof of n in M. Endpoint 2 in step 1,
  read demand 1 in step 2 and endpoint 3 in step 3 lead
  there. Each correction also needs A's completed proof
  miss at entry 7. SourceHeader comes from entry 4.
- Entry 2 carries n's occurrence at authored position 0.
  Its local row 0 supports decision 0 at incoming demand
  0 in step 1 and demand 1 in step 3. Every other incoming
  demand completes empty. Both test lists give false,true.
  Step 1 follows n and suppresses b. Step 3 asks nothing
  new, ignores n → b and visits only b and a. Its decision
  is ineffective. Both b and a survive, each with empty
  cause sets. Compare [the original causes](#a-withdrawal-loses-its-effect).

Concatenate q for all 26 uses in table order, then
separately q, observation Refs and standalone responses
in entry order. No separators. Each remaining item is
one standalone typed relation.

| Item | Octets | SHA-256 |
|---|---:|---|
| All uses | 2,560 | `2846cbf0cec0c8a85acc6cd586fbda8ce2ac52cb36d44f9890c319fbb5b87413` |
| First uses | 1,393 | `6245ecfd2c346088c3672a649b9fd481dedf375659c2ff3f85fc82c7844e6597` |
| Observation Refs | 448 | `73a2ba0276ed18ae4be4a7a6117786c47f4dbea88fe1499d746dd642c3869317` |
| Responses | 2,656 | `3c58494395383eccc940555158ca74fbbdb7af271539e19b2fb06ec5f6888aff` |
| 0 body | 372 | `55592ef7bcf9b9917f805eb6fb2fd90079fc719c088dcd8f4d18d641699e59ee` |
| 1 survivors | 76 | `e073e3f7f8b4b663a58d540801a8f61ecf696e7e92ef93f9ca5578551f5ca0a3` |
| 1 causes | 218 | `f33f8a5bf8e6c009c659dc57a42d717d49f8afb2f58c104f272415253039ae39` |
| 1 decisions | 158 | `71942f52a9f3ab1ab0a2d5578654300b19f8388cd1cf60b1eea28d1da2010af4` |
| 2 proof | 666 | `c9d59ab1bb05c6db078d620e3bb182ec84db8fd0f231dd657ac5eac125dba330` |
| 3 survivors | 111 | `1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d` |
| 3 causes | 147 | `cfe9cc117002b6da3616a6738ee8f05c51b13d1177caf91f5ac6d33c563735e3` |
| 3 decisions | 156 | `f0a9742937ee72803e8e695cba24a4d0c5bdbef024b5e4cd779fb16bb74f9dd1` |

### Which step first exposes the loss?

Reset each time. A changed commitment includes fresh
signed evidence. Withholding keeps the commitment.
No refusal exposes earlier results.

| Change | First incomplete step | What happened |
|---|---:|---|
| Withhold 8 | 0 | No correction starts |
| Commit an empty 8 | 2 | Step 1 ignores with no target header. The pointer names b but proves no header. Proof 9 supplies b's body. |
| Withhold 13 | 1 | No pair at b. Still ask about a. |
| Withhold 16 | 1 | M witnesses the pair. Neither test uses matching. Visit n. |
| Withhold 20 | 1 | The source proof read fails despite M's row. Skip judgment and n. Still visit a. |
| Withhold 17 | 1 | A's empty answer at n is required. No proof read at step 2. |
| Withhold 9 | 2 | The correction has already used 11. |
| Replace step 0 by M body n, commit an empty 13 | 1 | No pair is witnessed. The earlier header's body proves the omission. |

In the last row run just those two operations in reverse.
The correction passes alone and the later body read
exposes the omission. Each operation passes in isolation.
With the original four steps and an empty commitment at
8, omit step 2 altogether. Both corrections now ignore
and the sequence succeeds.

Finally add [one note](#a-conflict-behind-an-omission)
to the candidates at 6 and the other only at 17. Give
them distinct real Refs, equal only for symbolic identity
comparison. With 16 withheld the symbolic conflict wins
at step 1. With 20 withheld instead the run never reaches
17. Both changes give incomplete with real Refs. Withhold
8 as well and both comparisons stop at step 0.
