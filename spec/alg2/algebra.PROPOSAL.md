# Rhizomatic · Algebra 2

**Proposal for whole-system review. No implementation authorization.** This document defines the proposed
meaning of a read. The [pressure tests](pressure-tests.md) challenge the choices together.
The [correction cases](corrections.md) are a worked subproblem. Resolve any disagreement here before building.

## 1. The promise

A researcher publishes a method. An engineer uses it. A reviewer narrows one inference from one run.
A fourth person connects those records. What did the reviewer actually challenge? Which uses depend on it?
Can a fifth person reject the connection, keep the source records, and explain why their list differs?

What travels is a set of attributed assertions, the question, the rules for interpreting it and enough
evidence to repeat a stated judgment. A recipient can replace a rule. If the new rule needs evidence
the sender omitted, the recipient can identify the gap.

Three different things can stay the same when something else changes.

- The assertion can stay the same while a signature becomes available.
- The answer can stay the same while one supporting argument disappears.
- The evidence can stay the same while the question changes.

The algebra must preserve all three distinctions. It makes no claim about unrecorded reasoning or truth.

### The function

    evaluate(pinned program, bindings, read context, evidence) → outcome
    outcome = success(typed results, basis) | refusal(reason, sites)

This is a function on finite inputs. A program returns a named tuple of relations. A relation is a finite
set of typed records. The basis records how those results were obtained. A caller can request just the answer.
A host that cannot carry out the read must say so. It cannot return a successful approximation.

| Responsibility | Consumes | Produces |
|---|---|---|
| Authorship | An author's decision | Immutable assertions and separate evidence of authorship |
| Scope and acquisition | A named, authorized snapshot and explicit requests | Facts and coverage for each request |
| Language | Typed values, earlier results and declared reads | Finite relations, including judgments |
| Interpretation | A pinned choice of rules over those relations | Candidates, decisions, explanations and answers |
| Presentation | Chosen typed results | Display values with any intended loss of information |
| Maintenance and exchange | Declared inputs and observations | Reproducible snapshots, packages and changes |

Acquisition and judgment may alternate. A judgment on a mapping can determine what to fetch next.
A local predicate cannot fetch anything. A terminal choice can be the input to another stage.
Incremental execution implements the same function. Exchange changes what is available.
Only an author can place a new assertion into circulation.

## 2. Values, occurrences and equality

### 2.1 Domains

The following is a mathematical signature. Spellings illustrate constructors, not wire keys.

| Type | Values and equality |
|---|---|
| Bool | false, true |
| Number | Exact rational, reduced numerator and positive denominator. Zero has denominator one. No NaN, infinity or signed zero. |
| Text | A finite sequence of Unicode scalar values. Equality is exact, without normalization or case folding. |
| Bytes | A pair of nonempty media type text and a finite octet sequence. Both participate. |
| Time | Signed integer microseconds from the Unix epoch, a separate type from Number. |
| Entity, Ref, Key | Opaque entity name, content address of an assertion, identifier of a verification key. Disjoint types even with the same spelling. |
| External | A scheme, an opaque canonical locator and an exact version. Compare all three fields, scheme first. |
| Occurrence | An assertion Ref and a nonnegative integer position, compared in that order. |
| Target | Tagged sum of Bool, Number, Text, Bytes, Time, Entity, Ref, Key, External and Occurrence. |
| Option(T) | None or Some(value). Absence is distinct from every value, including false, empty text and an empty collection. |
| Record | A fixed set of distinct named fields, compared field by field. Tuples abbreviate records with fixed positions. |
| List(T), Set(T) | Finite ordered sequence with repeats, or finite unordered set without repeats. Equality follows the chosen type. |

Schemas for records and containers are finite, acyclic and fixed at validation. A reference is atomic.
There are no cyclic values. Variant tests and typed extraction are explicit. Extracting the wrong variant returns None.
An operation on a required T cannot consume Option(T) without handling both cases.
A value column is always bound, even when its value is None. A missing source is a different condition (§4).

For canonical enumeration, compare scalar tags in table order, then values. Booleans put false first.
The separate tags Entity, Ref and Key occur in that order. Compare numbers and times mathematically. Compare text by unsigned UTF-8 bytes, octets unsigned,
opaque names by canonical bytes, and compound scalars in field order as listed.
None precedes Some. Compare records in ascending field-name order and sequences lexicographically,
a proper prefix first. Compare sets as sorted distinct sequences. Compare tagged targets by tag then payload.
Schema position names for a tuple compare in numeric position order. No comparison uses a host locale.
All comparisons between unrelated static types are invalid. A comparison of two Targets includes their tags.

Exact rational values are a proposal. A sensor or model may record original bits as Bytes and a separately
interpreted quantity. A reader must opt into a conversion outside this language if the source has no exact quantity.
No reader silently replaces an unsupported number with a nearby representable value.

### 2.2 The authored unit

An assertion (also called a delta) has a generation and profile, a claimed author Key, optional authored time,
optional lower and upper validity bounds, and a nonempty ordered sequence of pointers.
A pointer has a nonempty role, a Target and an optional nonempty context. Role and context are Text.
Only Entity, Ref and Occurrence may carry context. If both bounds exist the lower is strictly smaller.
A missing bound is unbounded on that side. No time defaults to zero.

An occurrence is the pair (assertion Ref, zero-based pointer position). It identifies a role, target
and context together. A pointer can address it directly using Target variant Occurrence.
Read the referenced assertion's pointers and match the exact position to resolve it. A complete miss
is a dangling address. Reordering a body cannot retarget old addresses. A question can select several occurrences of the same assertion.
A filing is one explicitly selected occurrence. A context gives the author's proposed backreference at that target.
A contextless reference still exists. A program may explicitly select it by role.

A projection that excludes the filing removes that occurrence alone. Selecting the object of
(subject X, object X) gives Entity X. Selecting no object gives an empty relation.
A separate existence question can return true. Extra metadata cannot change an explicit selection.
Repeated roles admit three distinct questions, about occurrences, about the set of targets and about
the list in authored order. No implicit scalar collapse or implicit exclusion by target equality exists.

### 2.3 Identity and merge

Use an injective canonical representation of each typed body, with domain, generation and profile separation.
Write H for a collision-resistant digest of that representation. Reason about equality of canonical inputs.
Production detects unequal bodies at one address as a conflict, never chooses by arrival.
A Ref commits to the whole body, including pointer order and the claimed author.
Detached signatures bind that identity and its domain. A new signature never changes the Ref.

Holdings are sets of immutable bodies and evidence records. Union on these sets is the merge.
Keep conflicting bodies as a detectable conflict at their address. An ID lookup there refuses `identity-conflict`.
Conflicting inputs cannot be hidden by retaining the first arrival. Merge is associative, commutative
and idempotent by set union. Fork takes a subset. Reconciliation is separate from local erasure and access.
A reader cannot make erased or unavailable bytes reappear by negating a correction.

Distinguish claimed author, verified signer, principal, publisher and observer.
A signature that verifies for the claimed key supports authorship. An invalid proof supplies no such support.
Unsigned content remains attributable as a claim. The evidence relation keeps distinct valid proofs.
A signed copy can therefore change the evidence revision without changing content membership.
A trusted principal binding is another assertion judged under a caller-pinned root, scope and time.
Verification is relative to the input suite, bindings and snapshot. At admission reject any body
outside the generation and profile of the source. If a requested source cannot establish that
admission was complete for its declared scope, its response is unavailable.
No label, handle, transport route or count of signatures establishes independence of people.

## 3. Programs, binding and authority

A program is an ordered, typed, acyclic graph of named instructions, with named parameters,
source slots, imports and outputs. Every reference to an intermediate names an earlier instruction.
Imports name exact program bodies and interfaces. Arguments and the source slots accessible to each
invocation are explicit. A child receives only a subset of its caller's authority.
There is no ambient registry, current user, current clock, self-modifying rule or executable data lookup.

Programs, policies and mappings are publishable as ordinary assertions. A program assertion carries a typed,
canonical program payload in a designated Bytes pointer. The versioned language interprets only an explicitly
requested, validated payload. A policy is a program with a declared decision interface. A mapping is data.
Loading a program from a name is a separate, recorded read. An assertion containing a program cannot
grant permission to execute it. Publication of a fork produces a new assertion.

Before data access, resolve the finite supplied import closure, check generation and profile throughout,
sorts, all fields, role and key arity, order clauses, output names, scopes and recursion.
Check even empty branches and unused declarations. Reject unbound or shadowed names, unknown constructs,
ambiguous fields, recursive imports, mixed generations and implicit conversions.
Evaluate only the dependency ancestors of named outputs after validation. All operands of a demanded
instruction are strict. A call demands its declared arguments even if its selected outputs ignore some of them. A present but unused source declaration never initiates a read.
Runtime data can select keys and rows. It cannot select a new operator or import.

The following identities answer different questions. Each digest commits to a tagged record of the listed parts.

1. **Program** includes the generation, profile, typed syntax including constants, declaration order,
   parameter and source interfaces, named results, and the exact transitive import pins.
   Named changes count. No equivalence theorem permits substituting a different published identity.
2. **Invocation** adds the selected publication references, root and parameter values,
   resolved source bindings, authorization boundaries, time mode, effective time if used and chosen observer.
   A child invocation also binds its call site and arguments. A mutable nickname never enters in place of a pin.
3. **Evaluation** adds the vector of source revisions, relevant verification inputs and the exact responses
   and coverage used by the logical program. A bound roster computed by a stage is pinned by that stage's
   inputs and typed result. An externally provided roster is a parameter.
4. **Result content** identifies the canonical typed answer, including its output schema.
   Its identity can recur across evaluations. The explanation has its own identity (§8).

A cache must distinguish every dependency of the chosen observer. Matching answer digests alone never authorize reuse.

## 4. Scope, time and coverage

A read context fixes a finite vector of named source snapshots, each with an authorization boundary and revision.
A revision is an immutable snapshot identifier under its source authority, preserved on export.
It fixes bodies, evidence, coverage and availability. A transport commit is additional provenance. Across repositories the
vector is a declared combination. It need not have existed at one physical instant.
A slot denotes its authorized contents at that revision. A union slot binds a finite nonempty list
of distinct component slots with their own boundaries, coverage authorities and revisions. Flatten unions
to distinct components in declared order. For every requested key take set union of matching rows,
retaining component witnesses. Check body agreement at every encountered address. Require complete
responses from **all** components, even for an empty result. A proof must be admitted with its body
in the component supplying it. A body in one slot and a detached proof alone in another therefore
supply no verified signer through slot union. Merging holdings and verifying together can establish
one, under a new snapshot. This difference can change whether a withdrawal takes effect.
Bind a component separately when its provenance matters. Combining slots requires permission to use
the resulting evidence together. A restriction can only intersect that domain.
All slot access, including corrections and grants, uses the declared snapshot. A child cannot reset it.
Do not reveal the existence of anything outside a boundary in an answer, absence explanation or replay package.

Each invocation selects raw history or validity at one explicit Time t. Validity includes the lower
bound and excludes the upper. Apply this test before exposing any assertion through any read, including
inbound references. An authored-time cutoff is a separate restriction on a source and must say whether
untimed records qualify. A cutoff on candidates alone leaves other sources unchanged.
Knowledge as of a revision and validity at a time are independent axes. Compare historical evaluations by
making separate invocations. An expired correction can cease to suppress an otherwise valid claim.

A logical source request has a slot, authorized scope, scoped revision, generation and profile,
time mode and effective time, relation, exact key including constraints and requested fields.
Its response is either a complete finite set for that request or unavailable.
A complete empty response licenses local absence. An omitted key, interrupted page, missing required field,
unavailable body or insufficiently trusted coverage is unavailable. It never licenses a negative answer.
Policies can distinguish a complete source with no statement of publication from a source whose publication
check was omitted. A program can explicitly ask about recorded availability as data. It cannot catch an
incomplete evidence read as an empty relation.

A declaration of coverage is attributable. The caller pins which supplying authorities may establish it
for which scope. The algebra assumes the accepted declarations. It cannot prove that a remote peer told
the truth or possesses everything that exists. A complete local collection says nothing about the world.
A coverage record binds its authority, that entire component request, its disposition, profile
qualification and the digest of the complete canonical set of response rows for success.
The digest covers the index result, including any attached key. A changed or missing set cannot
satisfy a strict read. An availability-only receipt can attest to that digest without disclosing the rows.

For each exact component request compare all receipts accepted under the pinned authorities.
They must agree on disposition, profile qualification and, for complete responses, digest. Agreement
from multiple authorities is allowed. Preserve their separate evidence. Contradiction or lack of any
accepted receipt gives `incomplete` for both probe and strict read. Only consistent affirmative evidence
of unavailability yields an unavailable probe row. Holdings union never promotes an old declaration to a new revision.
A subset requires new coverage unless it still contains everything needed for the original requests.

Each source is scoped to exactly the invocation's generation and profile. A different profile cannot
correct, sign for, or reinterpret a claim in this one. A publisher can issue an additional retraction
under the original profile. Refuse a binding requesting mixed-profile interpretation. Every component
reports the scope qualification `other-profiles-observed`, `none-observed` or `unknown` for the authorized
source inventory at that revision, independently of the requested key. It discloses no out-of-scope
record. Only an authorized inventory can establish either observation. Preserve the component values
in the basis and allow inspection by probe. A foreign record alone cannot block a covered in-profile
read. Even a successful answer is expressly limited to the named profile.

## 5. Closed instructions

This section is the proposed complete instruction set for the first semantic generation.
The notation below abbreviates typed graph nodes. Program text, codecs and API names can vary only if
they denote these nodes unambiguously. There are no arbitrary functions in a node.

### 5.1 Rows and expressions

A relation has one statically known record schema. Identity of a row is its entire visible typed record.
Equal records coalesce. Their alternative derivations remain in the basis. Keep a Ref or occurrence column
whenever multiplicity matters. Every sort, including a row schema, must be known without reading a source.

Expressions comprise typed literals, parameters, field access, record construction, tagged target injection
and extraction, variant tests, option construction and case analysis, literal lists and sets, equality,
total comparison, set membership, Occurrence construction from Ref and Number
(returning None for invalid positions and Some otherwise), text prefix, boolean connectives and typed conditional choice.
A predicate is a Bool expression. Expressions are pure and total on well-typed records.
Option case analysis binds the payload only in the Some arm. A conditional selects a value within a row.
Branches cannot contain reads. Field access requires a record or a named component of
Bytes (media, octets) or External (scheme, locator, version). External components are Text.
Octets are a finite sequence of integer Numbers from 0 through 255. Occurrence exposes Ref and position.
A cross-version location key retains the scheme. Allow exact Number addition, subtraction, multiplication,
and division returning None on zero divisor or Some(quotient) otherwise. Subtracting two Times gives
a Number of microseconds. No parsing, callbacks or implicit stringification occur here.

### 5.2 Sources

For a declared source s and a relation K of distinct keys, `read(s, index, K)` obtains one complete response
per key. Attach the requested key to each matching result. Key columns alone are sent.
An empty K makes no requests. The basis records every issued request, including negative results.
These indexes define logical relations independently of the physical store.

| Index | Key | Matching result |
|---|---|---|
| body | Ref | The assertion's header including its Ref and author, times and profile |
| pointers | Ref | All occurrences with position, role, target and context |
| incoming | Target | Occurrences targeting that exact typed value, with their source Ref |
| location | (scheme, locator) | Incoming occurrences targeting External values there, retaining exact versions |
| author | Key | Headers claiming that key |
| proof | Ref | Accepted proof identities and verified signer keys bound to this assertion |
| all | Empty record | All headers in the scoped source |

Header fields match §2.2. An occurrence always includes its source Ref. Each index ranges over the
same scoped assertions. A proof only appears with an available assertion in that scope.
A reference does not dereference itself. A complete body miss is an empty relation even if another assertion
names the missing Ref. If a promised result cannot be delivered, §4 applies instead.
An incoming request may specify an exact role and, independently, an exact optional context.
Omitting a constraint matches every value. Apply both constraints to the same occurrence.
These extra key fields may be computed by earlier stages. A reader may use `all` only as an explicit batch question. Physical routing and bounds are in §9.

`probe(s,index,K)` asks about availability of precisely the corresponding requests. Return one row per
(key, component) with disposition complete or unavailable, and the profile qualification. These are
closed Text values. A complete probe requires a consistent complete receipt, either alone or with the rows.
An unavailable probe row requires an explicit accepted statement of unavailability. All components must report complete before a union key qualifies for a strict read.
A recorded unavailable response is a valid probe observation. Lack of an accepted disposition for the
probe itself gives `incomplete`. Offline omission cannot manufacture an observed outage. A complete probe
followed by missing or mismatched rows still fails the strict read. A reader may explicitly return the
unavailable keys alongside the results for covered keys. Authorization limits apply to probing too.

`discover(s,K,roles,mode)` takes Ref seeds, a finite relation of exact role names and a required mode.
Start with K. If roles is empty, return an empty occurrence relation without requests. Otherwise, for
every reached Ref t, build the target set specified by the mode.

- `whole` includes Ref(t) alone.
- `whole-and-parts` includes Ref(t) and Occurrence(t,i) for every position i returned by pointers(t)
  in s. Require complete pointer coverage once per reached Ref, including seeds and leaves. A complete
  miss supplies no positions. This mode covers citations to positions of bodies in s. A dangling
  position or a position on a body outside that view requires its own exact incoming query.

For each target and each listed role, request incoming once per component. Emit every matching
occurrence with its **exact** target. Add its source Ref to the reached set and repeat the same mode at
every hop until closed. Include edges closing cycles. Every demanded response must be complete.
Discovery does no admission filtering. It can require coverage behind a subsequently rejected edge.

For a question about potential impact on whole assertions, correct the discovered sources, filter edges,
then project to (containing Ref of target, source Ref) and walk from the seeds. The containing Ref of
Ref(t) or Occurrence(t,i) is t. This deliberately treats any part as a possible dependency. Preserve
positions for more selective policies. A citation to one inference cannot establish that every other
inference in the same assertion was used. Paths through separate association records still need
explicit stages or a supplied edge relation.

### 5.3 Relational core

| Instruction | Meaning |
|---|---|
| `values(rows)` | A finite relation of typed constants or bound parameter rows, including a typed empty relation. |
| `where(R,p)` | Keep the rows satisfying p. |
| `project(R,fields)` | Compute a named record per row, coalescing equal results. Renaming is projection. |
| `expand(R,e)` | Open one Option, Set or List per input row, keeping that row and each value, plus position for lists. See [chapter 07](07-relations.md#2-construct-select-and-change-rows). |
| `union(R,T)` | Union of relations with identical schemas. |
| `match(R,T,k,h,mode)` | Keep each r when some t has k(r) = h(t) for mode present, or when none does for mode absent. |
| `join(R,T,k,h)` | One record (left = r, right = t) per pair for which k(r) = h(t). Both complete rows survive. |
| `attach(R,T,k,h)` | For each r, return (left = r, right = Some(t)) for the unique matching t. No match gives None. More than one distinct t for a requested key refuses `ambiguous`. |
| `summarize(K,R,h,reducers)` | One row per distinct requested group key in K. Apply the declared reducers to exactly the rows where h(r) equals that key. |
| `walk(K,E)` | Least set of vertices containing K and closed under the directed edges E between values of that same type. |
| `correct(D,S,roles,H,P,rule)` | Judge candidates D using incoming occurrences in S, bound role names, endpoint header source H, proof source P and the rule in §6. |
| `call(pin,args,slots)` | Substitute the named arguments and permitted sources into an imported program once. Return its named relations. |

Keys k and h are total row expressions of the same type. In `match`, `join` and `attach`, comparisons include every key
component on the **same row**. An optional key can match None only by explicit choice of an option-typed key.
Use a presence filter to exclude it. A named set is a projected relation. Intersection and difference
follow from the two modes of match on entire rows. A negative membership test has the same coverage requirements
as absence. It can invalidate an old answer when new evidence appears.

Use `attach` for many-to-one enrichment. A conflicting mapping requires an explicit policy, retention of
all alternatives as a group, or refusal. Use `join` when the question really is about pairs.
A constant key expresses a Cartesian product. The cost includes every pair, even if a later projection
collapses them. A computed pair confers no authority. Each association that needs its own assertion
address must be supplied by an author. Return two keyed relations separately when pairing is unwarranted.

A call binds explicitly declared value and relation parameters by exact type. Its named relation outputs are available
as separate operands to subsequent instructions. Request named outputs at invocation, including for calls.
Only the requested outputs contribute to demand. Record that selection in invocation identity.

`walk` consumes an already supplied relation with exactly two fields, from and to.
K has one vertex column. Use the set of reached vertices and the matching edge rows to retain alternative paths without enumerating them.
No callbacks, source requests, new keys or negation are executed inside this fixed point.
A cycle adds no vertex twice. A data-dependent trust search is expressible over a supplied,
independently admitted edge relation. An edge whose admission requires the answer being computed is invalid.
General recursion and arbitrary traversal over an unbounded store are excluded.

### 5.4 Groups and resolution

K contains one field called key. Each reducer produces a named field. Its arguments are expressions on one input row.
The same keys can be used for several independent summaries. Summaries consume sets of visible rows.
A program must project to the right unit before counting. It must retain claim IDs before counting claims.

| Reducer | Result on a group G |
|---|---|
| `count` | Exact Number of distinct rows. Empty gives zero. |
| `collect(e)` | Set of distinct values e(r). Empty gives the empty set. |
| `list(e,order)` | List of e(r) for every row in total order, including repeated values. Empty gives the empty list. |
| `first(order)` | Some(whole first row), or None on empty. |
| `sum(e)`, `mean(e)` | Exact rational sum or arithmetic mean of Number values, Some on nonempty, None on empty. |

An order is a finite sequence of typed expressions with explicit ascending or descending directions.
Append ascending entire row as the last tie-break. Thus a change to an otherwise unused column can change
a tie. Project away metadata before ordering or choose a decisive explicit key. There is no ambient "latest".
Choose authored time, observation time or act time by asking for that field. Handle None explicitly when needed.

For a property at a root, the candidate relation can retain (root, property, Ref, position, typed value).
The reader chooses the equality key. Projecting to (root, property, typed value) coalesces alternative authors
without losing the evidence links. More than one such value indicates a conflict under that equality.
A fixed K preserves an empty property. K projected only from candidates omits it. Missing evidence refuses
the relevant question in either case. A renderer may later collapse types, choose a default or omit the property.

A child expansion is a named application to a relation of typed roots. The parent supplies the program,
policy and argument binding separately for each hop. Retain the parent occurrence and hop name to join
the results back. If several parents share a child key, keep keyed child results once and necessary parent links.
No implicit copying of subtrees, delegation of authority or recursive invocation follows from a data reference.

## 6. Corrections, evidence and trust

`correct` is specialized because it discovers an incoming graph and evaluates negative dependencies on it.
A generic positive walk cannot implement the alternating effect of a correction to a correction.
Other claims about claims use ordinary incoming reads, typed selection and grouping.

D is a relation with one Ref column. S, H and P are explicit slots, possibly unions.
Roles are a finite relation of exact role names, supplied as constants or by an earlier stage.
A reader can use a trusted mapping to admit both negates and retracts. The mapping's own standing
must already be settled, for example by a prior call with literal roles. An empty role set requests
no edges. It is different from a missing role lookup.

Start at D. For each reached target t request incoming Ref(t) in S once per role. Record even empty
responses. A candidate pair (n,t) exists when some single occurrence of n carries both a listed role
and Ref(t). An Occurrence target never counts as a whole-assertion retraction. Group all matches into
one pair with its matching occurrences, regardless of repetitions, roles or components. The same rule
applies at every depth. D need not be in S.

For each pair the rule returns exactly one of three dispositions. It is an ordered list of Bool tests
with a disposition for each and an explicit fallback. The first true test decides. Use the expressions
of §5.1. The pair exposes the two Refs n and t, plus whichever of their headers and verified
signer sets the rule names. Additional row variables exist only inside the following explicit tests.

- Endpoint headers from H are Option(header). A complete miss gives None, meaning absent in this view.
  It gives no reason for absence. Distinguishing expiry requires a separately authorized history read.
  Verified signer sets come from P. A complete empty proof response gives the empty set.
- A test may ask whether some matching occurrence, or some pointer of n read from S, meets a predicate
  on that occurrence and the pair. An evidence citation proves only that n cites something.
- A test may ask whether an earlier relation has a row at a typed equality key satisfying a predicate
  on that row and the pair. It may also bind **one** pointer of n from S in this same test. In that
  form, for each pointer p compare the key computed from (pair,p) to the key of each earlier row g.
  The test succeeds iff some equal-key combination satisfies the predicate on (pair,p,g). All conditions
  must hold for that same combination. No test nests another or initiates further discovery.
- Require all inputs mentioned anywhere in the rule for each candidate pair, even if a test would
  short-circuit. An unavailable required request gives `incomplete`. Constant choices need no
  endpoint reads. If an optional header field is absent, key expressions must still be total.
  Use an option key on both sides or explicitly supply an alternative. Record each tested group, including misses and all satisfying combinations. For a
  correlated test retain each pointer and its matching row group even when another pointer succeeds.

Ignore records the pair without adding an edge or following n through it. Suppress and dispute both
add the edge n → t and require discovery at n. Visit every reached ID once. An ignored pair cannot hide
a different path to n. No rule consults the standing being computed.

For the self-retraction policy used below, ignore n if either header is absent or n lacks verification
under its own claimed key. Otherwise suppress when the two claimed keys agree, dispute when they differ.
The target Ref already commits to its claimed key. Losing the target's proof cannot undo a verified
withdrawal. Separately require a verified target to display it as authenticated. Standing alone never
establishes that a target is present, valid or verified. Bind H to include every displayed target and
eligible correction for this policy. A narrower H can turn a valid withdrawal into an ignored pair.

    suppressedBy(t) = { n | n → t, standing(n), disposition(n,t) = suppress }
    disputedBy(t)   = { n | n → t, standing(n), disposition(n,t) = dispute }
    standing(t)     = suppressedBy(t) = ∅

Return survivors (standing candidate Refs), causes (target Ref, suppressors Set(Ref), disputes Set(Ref))
per reached target including empty sets, and decisions (target, source, disposition, effective) per
candidate pair. Effective means an admitted edge from a standing source. It is false for ignored pairs.
Check completeness before reporting reachable cycles. Any reachable admitted cycle, even through
disputes alone, refuses `cycle`. An unrelated cycle has no effect. Suppressed sources exert neither effect.

The [finite examples](corrections.md) fix the role to negates, supply prebound decisions after ignores
and observe only survivors and causes. A contradictory table is malformed input outside that operation's
domain. Those cases alone exercise neither discovery across slots nor the new policy interface.

This operation does not delete data, rewrite a target, establish a fact's truth or imply that a disputed
claim is unfit for display. It answers a reader's standing question. The reader can expose suppressed claims too.

## 7. Worked composition

Here is one complete question in relational notation. An incident has a previously published negative result.
A reviewer concludes that the instrument did not test it. A curator connects it to a cross-lab category.
Which category members need review, and which of those were explicitly reported as published?

The following is a **synthetic** input. Each fact in the table represents an ordinary assertion.
Roles are local to this example. Link bodies use exact Refs. All shown assertions are verified
under their claimed keys. At the chosen revision the listed requests are complete.
The category and incident are Entities. The different labels x, y and z denote distinct assertion Refs.

| Ref | Author | Pointer contents |
|---|---|---|
| x | Lab | subject = incident, inference = Text("no effect") |
| y | Reviewer | challenges = Ref(x), premise = Text("instrument sensitivity") |
| z | Curator | category = instruments, member = Ref(x) |
| p | Lab | publication = Ref(x), status = Bool(true) |
| q | Peer | endorses = Ref(z) |
| r | Other | endorses = Ref(z) |

In this notation `incoming(role,key)` means a typed incoming request with an exact role. `field(R,role)` reads pointers for the distinct assertion IDs in R, selects the role
and uses `attach` on the assertion ID to require at most one distinct occurrence.
Check Some and target kind before using the value. An absent or wrong-kind field fails this example's
eligibility test. Multiple occurrences refuse ambiguous, including equal targets in different positions.
Every named set below consists of earlier rows or explicit parameters. No row triggers a program lookup.

For this example all evidence types live in one authorized lab snapshot, bound to each named slot.
Use roles {negates} and verified self-retraction for every standing check. For steps 1, 3, 4 and 5
apply the same ordered pipeline. Fetch incoming, read headers, match the roster, require proof under
the claimed key, correct the retained IDs, keep survivors, then check the singleton incoming role
before its payload. Roster keys respectively are Curator, Reviewer, Lab and {Peer, Other}. A malformed
link from a stranger cannot trigger ambiguity before the roster filter.

1. Fetch incoming category occurrences at instruments in the catalog source. Keep verified curator links by
   matching their headers and proofs to the pinned curator roster. Run `correct` on those link IDs with
   self-retraction in the declared correction scope. Attach the member field to surviving links.
   Keep (link Ref, member Ref). A recipient can now ask about evidence for the mapping itself.
2. For the distinct member keys, read body in the findings source. Record dangling links separately
   by absent match on complete body reads. Filter to Lab, require its proof, correct, retain survivors,
   then check one Text inference. The remaining IDs are the eligible member keys.
3. Fetch incoming challenges for those keys. Require the same-target reference, a standing challenge,
   a verified reviewer in the bound roster and the stated premise. Project to the challenged IDs.
   Match the step 1 rows against those IDs. Project the output to member IDs. This is the first list.
   A curator who wants all links with a separate verdict can instead return the link rows and attach
   a per-member count. A linked member with no objection distinguishes the policies.
4. Fork the program by keeping the first output and adding a second. For its keys, fetch standing publication
   assertions by the verified lab. Attach the status field and project to (member, boolean).
   For each listed member collect the set of booleans. Exactly {true} confirms, exactly {false} excludes,
   the empty set records no stated status, and both values record conflict. Filter for confirmed members.
   If publication coverage is missing, this fork refuses incomplete. Running the first program still succeeds.
5. For a support monitor, fetch standing endorsements of each surviving link. For each endorsement
   require a proof whose signer equals its rostered claimed author. Project to (link Ref, claimed author
   Key), then count per requested link. The first reader requires one author key and the second two.
   Counting signatures, co-signers, assertions or independent humans would ask different questions.

The initial lists both contain x. Link z has two supporting keys. Other retracts r.
The first list and the one-author answer remain unchanged. The evidence changes, and the two-author threshold fails.
If Curator retracts z instead, neither list contains x. The finding, challenge and publication status still exist.
A third party's dispute of z leaves the link standing under this rule. Each change has a distinct basis.
An earlier package containing only steps 1–3 can answer the fork only if it covers the additional requests.

## 8. Observations, replay and epistemic telemetry

The same result may be observed at four levels. Programs select named intermediate relations as outputs
when a later consumer needs them. No observation requires storing a copy of every possible derivation.

| Observer | Equality requirement |
|---|---|
| Answer | Same output schema and typed result relations, or same semantic refusal. |
| Candidates | Answer plus the declared candidate relations, including selected occurrence and source IDs. |
| Basis | Candidates plus the logical dependency graph below. |
| Replay | Basis plus pinned inputs, revisions, coverage records, program publications and the evidence needed to repeat the evaluation. |

The logical basis is a finite directed graph. For a successful evaluation it contains exactly the
demanded logical instructions, their operands, results, requests and dependencies described below.
For refusal the public observation is the same reason and logical site at every level. A separate
diagnostic may record additional authorized detail. Do not treat it as a successful partial basis. Use stable labels for an instruction (program pin, call path,
declaration), its typed output row, a request (slot, scope, time mode, relation, key, fields),
an assertion Ref, an occurrence and an accepted proof. Keep revisions on the evaluation receipt.
Changing only a delivery timestamp or an unused source revision must not rewrite every logical row identity.
Keep the bound values and rules used at each site. Edges have named input roles.

- A read records the key, coverage disposition, component qualifications and returned rows. A probe records dispositions and qualifications. A complete empty read is a node.
  An unavailable read records the missing dependency at a permitted level of detail.
- Projection and union keep the set of contributing alternatives for each coalesced result.
  A selection records the predicate, input row and pass or fail. Preserve rejected candidates for an authorized basis.
- Match, join and attach record the key and one shared group per distinct key, including an empty group on a miss.
  A join row points to its two inputs. A positive test keeps every matching witness. A negative one needs the completed group.
  A proof of membership cannot establish nonmembership.
- Summaries keep their key and input group. A chosen row records the order and which row won.
  An empty group still depends on its key domain and the contributing relation.
- Discovery records all reached keys and raw occurrences. Walk records the seed set and reached edge graph, including cycles. Correction records the reached graph,
  its scoped lookups, dispositions and direct causes. Store shared subgraphs once. Never enumerate paths.
- Every instruction links to its input relations even when it emits zero rows. An empty upstream result
  can explain why a downstream lookup was never issued. No claim is made about hypothetical missing facts.

These are logical dependencies, not an execution trace or a minimal causal explanation.
Two independent paths from a common witness do not make two independent witnesses.
A reader can count distinct assertion IDs, verified author keys, signer keys or evidenced principals by choosing the projection.
A comparison across two evaluations aligns unchanged sites, typed keys and stable evidence IDs,
and reports changes in answers, candidates, supports, dispositions, policy, coverage and revisions separately.
Across different program pins, show the changed program and compare only explicitly aligned outputs or sites.
Multiple inputs may have changed. Attribution to a unique cause requires an additional controlled evaluation.

For a support comparison, the program designates an output relation of (question, verdict) and a
second of (question, verdict, witness), with statically declared types. Choose the witness unit explicitly,
for example a signer or an endorsement. Count support only for verdicts present at the same evaluation.
For aligned outputs of identical schemas, return added and removed verdict rows by set difference in
each direction. For each verdict row present on both sides, return the corresponding added and removed
support triples by the same operation. Report missing or refused evaluations separately, never as empty.
Rejected inputs may change the basis with no change to either set. These relations report the writer's
declared interpretation of support. The basis lets another reader challenge it.

A replay package supplies the pinned program closure, bindings, context, required bodies and evidence,
and a response with accepted coverage for each demanded read. Pin the verification rules and historical
verification inputs as well. Offline evaluation performs no ambient fetch. Transport envelopes and delivery events are outside replay equality unless explicitly read as facts.
Copy the original component identities and revisions when exporting. Import as a new snapshot changes
the receipt even if the answers coincide. An exactly covered query must
reproduce the declared observation. A new policy can use the same package only when every new request
is answered under the original scope and time. Exact request matching suffices. A broader response
can stand in only with a proof that local filtering preserves the requested rows and coverage.

A result may be shared with less detail than the evaluator saw. Send only authorized material.
If redaction removes a required witness, label the result as a report by its issuer or recompute in a narrower scope.
It cannot carry a claim of full independent replay under the original scope.

## 9. Determinism, failure and cost

### Semantic refusals

Within the finite model apply the following priority. Report the first failing phase.
Within a phase report the least failing site in declaration order, imports depth first at each import in listed order.
Use the first encounter of an import in a cycle. A site is the path of declaration ordinals through imports and calls to the failing instruction
or declaration. At one site the reason has priority over any key. For a recursive acquisition instruction,
continue over every completely established branch. A failed request yields no new edges for that key.
A failed rule input yields no disposition or traversal for that pair. Take the highest-priority observed
failure over this closure. Failed keys belong in diagnostics only.
An invalid program never consults data.

1. Missing or unsupported generation or profile in supplied executable material gives `unsupported`.
2. Missing pins, bad structure, ill-typed expressions, scope escalation and recursion give `invalid-program`.
   Missing or mistyped invocation parameters and incompatible or unauthorized source bindings give `invalid-binding` after program validation.
3. Process demanded instructions in declared order, substituting calls in place with their own declared order.
   Within one instruction use `identity-conflict`, `incomplete`, `ambiguous`, then `cycle`.
   For corrections, an incomplete reachable portion precludes a cycle verdict even if another path loops.

Return one refusal with its logical location and no partial result. The correction fixture observes only
the reason code. Independent outputs needing different completeness guarantees can be requested separately.
An unavailable provider, invalid proof of coverage or torn read cannot support a complete response.
Without an accepted statement of unavailability, both probe and strict read refuse `incomplete`.
Re-execution after more evidence arrives is a different evaluation.

### Physical execution

Finite does not mean cheap. An explicit batch can read a whole finite input. An ordinary online read
requires indexed routes for every demanded key family, including negative reads and inbound corrections.
Plan validation must not scan holdings. An unsupported route gives a host refusal before a scan.
A provider must bound the cost of restricted lookups, including denied or expired records.
Billing an entire store as filtered-out evidence violates the online contract.

Charge actual program and input bytes, key probes including misses, entries examined, pointer occurrences,
edges, proof checks, comparison and numeric work, intermediate value sizes, explanation records and output bytes.
The caller or host supplies finite ceilings. Exhaustion, cancellation, unavailable routes and interruption
are execution failures. They supply no semantic result and no certificate of absence.
Their occurrence can differ between hosts. Determinism applies to completed evaluations of identical
logical inputs. The algebra has no observable timer, optimizer plan or remaining-budget predicate.

For a fixed, expanded program, the following bounds concern rows. Charge variable-size values separately.

- Projection, filtering and matching emit at most the left input size. Attach does too, or refuses.
  Expansion emits the sum of the selected cardinalities. Union emits at most the sum. Summarize emits exactly one row per requested key.
  Join emits exactly the sum, over matching keys, of the products of the two group sizes.
  With indexed equality, hash grouping is expected linear in the input and key sizes.
  Sorting a group of size g costs O(g log g) comparisons.
- A read emits at most the total number of entries from its distinct probes. Charge discovery for
  every target times the number of roles and components, plus responses. In whole-and-parts mode
  also charge the pointer reads and include every returned position in the target count. A walk visits supplied
  vertices and edges once with adjacency indexing. Corrections cost linear work in the reached graph,
  plus role and component probes, obtaining the scoped edges and deciding them. Charge every pointer
  and matched group in a correlated test. A constant key can pair every pointer with every grant.
- A projection can repeat a large grouped value. Share it by reference internally and charge the expanded
  serialized result. Two equal-size groups of n joined through one shared collection can cost n² bytes.
  Even a tiny program DAG can expand exponentially through repeated calls. Bound expanded calls and value depth.
  There is no general linear byte bound and no cost guarantee based solely on survivor count.

An incremental implementation must equal fresh evaluation at one coherent revision for every promised observer.
Invalidate affected reads on insertion, removal from scope, proof upgrade, changed coverage, key rotation,
time boundary, mapping or roster change. A new first match invalidates a recorded miss.
A new key produced upstream creates new probes even if no previous probe mentioned it.
Before reporting a fresh answer, propagate changes through the acyclic plan. An unchanged answer alone
cannot suppress basis updates. Cached use after a permission change requires a new authorization check.

## 10. Exchange and new authorship

Files and AT Protocol can carry the same assertion bytes. Verification of the assertion and verification
of the publication are different questions. A repost preserves the assertion's Ref and claimed signer.
An observation of a native AT record uses External(at, DID-based AT URI, record CID).
Both locator and version participate in equality. A location-only comparison uses an explicitly selected
scheme and locator or a location index request. A replacement has another version. A deletion changes current
availability. A failed fetch leaves availability unresolved. Neither constitutes a signed retraction.
A later reader may be unable to recover the old bytes. Exact references alone never prove possession.

A publication, receipt, adoption or computation can be an ordinary assertion about other assertions.
Use a separate act Ref when the occasion matters. Include a stable occurrence token as an ordinary pointer
when two otherwise identical occasions must differ. A retry reuses the token and body.
A deterministic output can therefore recur in the sequence 8, 9, 8 with three distinct adoption acts.

### A policy for the current adoption

An adoption can name a predecessor with a separate replaces role. Keep this role out of the correction
roles. Replacement records succession. A withdrawal challenges the standing of an act. The following
policy can be expressed by ordinary relations. It makes no change to storage or to the meaning of a Ref.

1. In history mode form A, the authorized adoption acts for the chosen stream and snapshot. Apply the
   reader's checks on authorship, stream and form before this step. Include withdrawn acts in A.
2. Join each replaces pointer of an act in A to its exact predecessor in A on (stream, predecessor Ref).
   Project the named predecessors to R. A successor need not itself be current or standing to contribute.
3. Compute standing acts in A using `correct` for withdrawals. Keep the standing acts with an absent
   match in R. Return every remaining act before projecting its content.

Withdrawing a successor leaves its recorded replacement in effect under this policy. There may be
no current act, or concurrent successors may leave several. A fresh adoption can restore an old value.
A different accepted history can change R. This policy prevents automatic revival by withdrawal within
a fixed accepted history. A reader who wants fallback can instead order standing acts explicitly.

Eligibility, authority, time and standing of an act must be joined on the **same act Ref** before
projecting its members. To order by an act's time, select a qualifying act and carry its identity forward.
An old valid act plus a recent invalid act cannot establish recent valid coverage.
An untimed assertion has no invented creation time. Membership does not lend it another assertion's time.
An application that requires dated coverage must explicitly require a qualifying act.
All writes, including computations outside the closed language, cross the authorship boundary again.
No automatic transaction semantics, cascading erasure or authority transfer follows from a reference.

## 11. Laws and limits

The arguments here are over the finite mathematical inputs. They are obligations on future witnesses.

1. **Determinacy.** Equal canonical inputs yield equal observations. Induct in expanded instruction order.
   Source responses and parameter values are fixed. Set operations forget arrival order. Whole-row order
   resolves ties, arithmetic is exact, walk has a least closure, and correction has the unique solution below.
   Logical sites, recorded groups and refusal priority are fixed. Physical work order cannot decide an answer.
2. **Termination.** The program and import graph are finite and acyclic. Each ordinary instruction consumes
   finite relations. Walk adds each vertex once. Discovery and correction each add a reached ID once per call.
   A topological evaluation of a complete acyclic correction graph determines each vertex from already
   determined sources. A residual cycle refuses. No general fixed point is implied.
3. **Conservation of authorship.** Source assertions originate in declared evidence. Every other instruction
   returns typed rows, references or observations. None supplies a new assertion body to the holdings, a signature,
   or the standing of an authority it did not check. A constructed record resembling a claim carries no such status.
4. **Scope.** Within a fixed read interface, changing holdings outside all demanded authorized requests
   while preserving their coverage and bindings cannot change the answer. Prove this by induction.
   The first changed read would need a changed key from an earlier stage or a changed response.
   This says nothing about timing leakage, publication permission or hidden dependencies in an untrusted provider.
5. **Replay.** Replace each demanded read by the identical accepted response. Induction gives identical
   intermediate relations and later keys, including misses. Supplying only the successful leaves is insufficient.
6. **No unconditional view merge.** A claim on one peer and its required grant on another yield two empty
   local answers and one joint answer. Positive match is monotone in its two complete inputs but does not
   distribute over partitioned union. Absent match and correction can remove results on extension.
   Merge sufficient evidence and reevaluate. Merging views requires a proof for the chosen observer.
7. **No unconditional filter pushdown.** Filtering candidates before discovering corrections is valid only
   if it preserves the relevant incoming graph and decisions. Keeping just D loses an external negator.
   Even a survivor-preserving rewrite can lose losing alternatives, negative dependencies or dispute evidence.
8. **No universal pointer permutation law.** Only a projection that forgets identity, position and sequence
   can promise invariance to pointer permutations, and only if every preceding dependency is invariant too.
   Signed identity, ordered lists and ranking by ID can all distinguish the permutations.

## 12. Decisions exposed for review

These choices need review before implementation.

- Keep transient typed records and explicit keyed joins. A many-to-many question can create a large
  intermediate relation. Is the ability to ask for each pair worth the corresponding cost and limits?
- Keep authority and vocabulary judgments in earlier stages. Limit recursive acquisition to incoming
  references and corrections. Separate association records can require a supplied graph for deeper walks.
- Keep ordinary reads strict. Use explicit probes when a reader wants to expose unavailable known keys.
  A missing response at unknown depth refuses the entire discovery or correction call. Isolating failures
  per root requires separate invocations when the missing keys cannot be known in advance.
  Selecting a different profile creates a separate question. A later profile cannot silently withdraw
  a claim in a prior one.
- Exact arithmetic avoids host-dependent folds. It may be too costly for some devices. A numeric profile
  must preserve the promised results or refuse execution explicitly.
- Local proofs of coverage, verification suites, canonical byte encodings, resource schedules and a concrete
  program interchange grammar remain separate work. They must preserve this model. No claim of wire
  interoperability or implementation readiness follows from this proposal.
