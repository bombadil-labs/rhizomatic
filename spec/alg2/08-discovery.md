# 08 · Discovering uses and judging corrections

**Accepted · Generation 2, profile preview.1.** A reviewer narrows a
finding. One reader asks who cited the finding, including citations of individual inferences.
Another asks whether the review still stands. The first question can follow every citation.
The second must decide whose corrections to follow and whether a correction itself survived.

This chapter specifies the two recursive source instructions. They share [the coverage
rules](04-coverage.md) and use [typed expressions and relations](07-relations.md).
The [worked cases](../../vectors/alg2/discovery.md) include the effect of a reader's policy,
a missing lookup deep in the graph and a change of support without a change of answer.

## 1. Common inputs and requests

Use named records throughout. K and D each have exactly one field ref of type Ref. Roles
has exactly one field role of type Text. All are relation operands and must succeed even if
another is empty. Each slot names a bound source, possibly a union. The instruction inherits
the binding, profile and clock of the invocation. Check all types, modes, slot references
and rule declarations before any read. An invalid instruction gives `invalid-program`.
Binding faults follow [chapter 04 §1](04-coverage.md#1-what-the-caller-fixes).

A supplied role matches by exact Text equality. No role has built-in authority. An empty Text
matches no valid pointer but still requests that key. With zero role **rows** neither instruction
requests anything. Bind a vocabulary mapping in an earlier stage. It cannot depend on the
judgment now being computed.

For each target and role, strictly read incoming in S with the named key (role, target),
omitting the context constraint. Use the **tagged** Target. Keep every returned Pointer
including its context and position. For pointers, body and proof use the named key (ref).
Use the exact [chapter 04 schemas](04-coverage.md#2-the-exact-question). Access each distinct
component request once logically per binding. Preserve every use, component contribution and
covered miss. Reusing a response cannot skip a consistency check.

## 2. discover(S, K, roles, mode)

Return a relation with the Pointer schema of chapter 04. Start with the seed Refs in K.
For every reached t, including seeds and leaves, perform the following once when roles is nonempty.

1. Include Ref(t) among the targets. In mode `whole` this is the only target.
   In mode `whole-and-parts` also strictly read pointers(t) in S. Include Occurrence(t,i)
   for each returned position i. A complete miss adds no positions. Use the same mode at every hop.
2. Request every combination of those targets and the supplied roles under §1. Emit each
   matching Pointer unchanged. Its ref names the citing assertion. Add that Ref to the reached
   set. Emit edges back to an already reached Ref too.
3. Stop after every reached Ref has had its turn. Keep the seed set and reached Refs in the
   basis. The answer contains only the distinct matching Pointer rows. Empty seeds or empty roles
   give the empty relation.

Discovery makes no judgment of standing. A missing lookup behind a later rejected citation
can refuse the whole instruction. A reference to a nonexistent position or one whose body
is outside the view is discoverable by an exact incoming request if the caller knows the
address. This mode only enumerates positions actually returned in S.

For potential impact on whole assertions, first decide which citing assertions to admit.
Keep their edges. Project each edge to (from = containing Ref of target, to = citing Ref),
then [walk](07-relations.md#5-reachability-over-supplied-edges) from the original seeds.
Remove seeds explicitly for a dependents-only answer. Filtering edges without walking again
can leave disconnected descendants. Reaching an assertion through one position does not
establish a dependency of all its other positions. A finer rule must retain the addresses.

## 3. correct(D, S, roles, H, P, rule)

D selects candidates. S supplies corrections. H supplies endpoint headers. P supplies proofs.
All three slots are explicit and may differ. No membership of D in S, H or P is assumed.
Standing alone establishes neither existence in a view, valid authorship nor truth.

Start the reached set at D. At every reached t request incoming only at Ref(t), for every
listed role in S. Each returned Pointer of assertion n gives one candidate pair (n,t).
One occurrence must carry both the role and the target. Neither a Text spelling nor an
Occurrence targeting a part of t counts. Group all matching positions, roles and components
for this ordered pair. Decide once per distinct pair, using §4 at every depth.

| Disposition | Record decision | Admit n → t | Reach n through this pair |
|---|---|---|---|
| ignore | yes | no | no |
| dispute | yes | yes | yes |
| suppress | yes | yes | yes |

An ignored pair cannot prevent reaching n through another pair or as a seed. Visit each
reached Ref once. Keep edges to previously reached Refs. Discovery ends when all reached
Refs and their pairs have been processed. No rule can consult the standing under construction.

## 4. One decision per pair

A rule declares a finite sequence of tests, each with a disposition, and one mandatory
fallback disposition. The first true test in order selects its disposition. If none passes
use the fallback. With no tests a constant fallback is valid. There is no implicit default.

A test is a [chapter 07 Bool expression](07-relations.md#1-relations-and-expressions)
on a pair record, with the additional Bool forms in the table below. Boolean combinations
and negation of these forms are allowed. No such form can occur inside another. Only the
pair, explicit value parameters and the indicated local rows are available. Local bindings
are distinct and cannot shadow. No expression can manufacture a role request or a program call.

The pair always exposes fields source (Ref n) and target (Ref t). It also exposes exactly
those fields in the following table that the rule accesses **on the pair record**, including
in keys and inner predicates. A field of the same name on a pointer, an earlier row or a
constructed record makes no request.
Each such reference requires the indicated strict request for **every** candidate pair.

| Field | Type | Binding |
|---|---|---|
| sourceHeader | Option(Header) | body(n) in H |
| targetHeader | Option(Header) | body(t) in H |
| sourceSigners | Set(Key) | distinct signer values of proof(n) in P |
| targetSigners | Set(Key) | distinct signer values of proof(t) in P |

A complete body miss gives None. A complete proof miss gives the empty set. Retain the proof
rows before projecting to signers. Each proof must verify with its body in the same component
of P. A header in H cannot supply a missing body in P. An absent header explains no reason
for absence. Another time mode requires a separate invocation.

| Additional Bool form | Witness for true |
|---|---|
| Matching occurrence | Some Pointer p in this pair's incoming group satisfies a predicate on (pair,p). |
| Source pointer | Some Pointer p from a strict pointers(n) in S satisfies a predicate on (pair,p). |
| Earlier row | Some g in a supplied relation G with k(pair) = h(g) satisfies a predicate on (pair,g). |
| Source pointer and earlier row | Some p from a strict pointers(n) in S and g in G with k(pair,p) = h(g) satisfy a predicate on (pair,p,g). |

Each displayed environment is a named record with those fields. Use the pair record itself
for k(pair) and the earlier row itself for h(g). The two keys must have the same type.
G is a relation operand of this instruction. Restrict each predicate and key to pure chapter 07
expressions on its own stated inputs and value parameters. An existence test cannot capture
an enclosing option binder. All conditions within a correlated test must hold on
one combination. Two separate existence tests can use different witnesses. A pointer on t
cannot answer a request for the pointers of n.

Require all named inputs even in a later test, an unselected conditional arm or a disjunction
already satisfied. Determine every existence result, retaining each key, pointer, complete
matching group including misses and all satisfying combinations. Keep the ordered test outcomes,
the selected test or fallback, and the matching incoming occurrences for every pair, including
ignored ones. A constant rule requires no endpoint or extra pointer requests.

### Example policy for verified self-retraction

1. Ignore if either header is None or the claimed author of n is absent from sourceSigners.
   Use option cases to test the headers.
2. Suppress if both headers are present with equal claimed authors.
3. Otherwise dispute.

The example needs both headers and only the source proof request. The target Ref commits to
the target's claimed author. Removing a target proof cannot undo this withdrawal. Conversely,
a co-signer of n cannot substitute for its claimed author. A narrow H that omits the target
or correction can turn a suppression into an ignore. Report those bindings and decisions.

## 5. Closure under failed requests

A refusal supplies no partial output. To decide which refusal is observed, take the following
logical closure independent of traversal and delivery order. Use [chapter 04 §4](04-coverage.md#4-deciding-a-request)
and, for portable evidence, [chapter 06 §4](06-receipts.md#4-checking-portable-evidence).

- Decide individual component requests first. Use every individually valid response for
  exploration. A failed one contributes no rows. Always request whole targets in discover
  even when pointers fail. Positions from other valid components still generate requests.
  Every valid incoming row still generates a discovery step or a candidate correction pair.
- For each such pair demand all rule inputs. A required endpoint or source pointer lookup
  needs every component of its slot. A rule inspecting the matching occurrence group needs
  all incoming requests at t across the listed roles and components. If one of those required
  inputs fails, make no decision and follow no edge through that pair. Continue other pairs.
  A rule independent of the matching group can still decide a witnessed pair when another
  incoming request fails. These steps determine only which failures are reachable.
- Compare individually valid responses together and with prior observations as in chapter 04.
  Decide the rule from the actual rows of individually valid responses, even if those
  responses later prove inconsistent. An inconsistency is not a failed input and never
  overrides the rule's choice of edges. A known identity conflict
  already fixes the highest refusal. No rule has to choose between unequal bodies at one Ref.

Report `identity-conflict` for any encountered identity conflict, otherwise `incomplete` for
any failed request or inconsistency, otherwise `cycle` for a directed cycle in the admitted
correction graph. A dispute-only cycle and a self-loop count. An ignored edge or a cycle outside
the reached graph cannot cause this refusal. Cycles in discover terminate normally.
These priorities apply within one instruction. No branch can mask a failure in another.
A host limit provides no semantic outcome.

## 6. Standing and outputs

On a complete acyclic graph evaluate admitted sources before their targets.

    suppressors(t) = {n | n → t admitted as suppress and standing(n)}
    disputes(t)    = {n | n → t admitted as dispute and standing(n)}
    standing(t)    = suppressors(t) is empty

A disputed source can still act. A suppressed source has neither effect. A suppression of
a suppression can therefore reinstate the original assertion. A sequence of replacements
needs a different policy. The operation never deletes an assertion.

Return all three named relations, with exactly the indicated named fields.

| Output | Fields | Rows |
|---|---|---|
| survivors | ref Ref | Each standing member of D |
| causes | target Ref, suppressors Set(Ref), disputes Set(Ref) | Every reached t, including those with both sets empty |
| decisions | target Ref, source Ref, disposition Text, effective Bool | Every candidate pair, including ignored pairs |

Disposition is exactly the lowercase Text from §3. Effective is true iff the edge is admitted
and its source stands, even if a different source also suppresses the target. Each cause
element links to its effective pair. Retain direct edges and decisions in the basis, including
ineffective alternatives. No rejected or suppressed edge is erased from its input evidence.

The [provisional fixtures](corrections.md) exercise a restriction of this operation after
pair acquisition. Use only negates and the prebound decisions, translating allow to suppress.
Compare only survivors, causes and refusal codes. The fixture's missing decision represents
a missing required input. A conflicting table is outside that fixture's domain. Full rules
always select one disposition for a fully supplied pair.

## 7. Determinacy and work

The seed relation and the set of pinned components are finite. Each component has finite
indexes under [chapter 04 §2](04-coverage.md#2-the-exact-question). Only seeds and citing
Refs from those indexes can enter the reached set. A step depends
on fixed requests, earlier relations and its pair alone. Processing a new Ref cannot reverse
an earlier decision. Induction on discovery depth therefore fixes the least reached set and
all demanded groups. Once complete, a finite acyclic admitted graph has sources with no
incoming edges. They stand. Removing them after recording their effects determines the next
layer uniquely. A nonempty remainder with no such source contains a cycle.

Charge each distinct component request, including misses, each coverage, body and proof check,
each returned occurrence, every inspected pointer, rule evaluation, keyed group and tested
combination, the basis, expanded types and actual bytes. In discover the number of incoming
keys per component is the number of distinct targets times the number of roles. Mixed mode
adds one pointers request per reached Ref when roles is nonempty. In correct the incoming
target count is the reached Ref count. Index earlier relations by the declared key. A constant
key can pair every pointer with every earlier row. Reusing a pointer response for several
pairs does not remove the cost of testing it for each. With adjacency indexing, traversal
and standing alone take linear work in reached vertices and edges. Never require enumeration
of paths or a scan of unrelated holdings.
