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
