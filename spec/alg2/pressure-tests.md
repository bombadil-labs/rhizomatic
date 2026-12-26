# Can the proposed algebra answer the wrong question convincingly?

These are Astra's hand derivations against the [whole proposal](algebra.PROPOSAL.md).
All people, events, permissions and lab data here are hypothetical. No implementation supplied the answers.
Each example gives a change that could falsify the design. This is a design review, with no claim of
conformance, exhaustive coverage or performance measurement.

Unless changed below, a request has exact coverage in the named authorized snapshot, the clock is in
history mode, proofs verify for the authors named and no further correction is present. Letters stand
for distinct typed IDs. A new version of a body always gets a new Ref. Examples abbreviate singleton
fields using the occurrence check in §7. Named relations below can be retained as outputs for inspection.

## 1. Can a stranger connect two tools without teaching them each other's vocabulary?

Engineering assertion e files Entity(R) as subject with context build and has status Text(ship).
Support assertion s files the same entity as subject with context desk and has verdict Text(block).
A third assertion b files Entity(R) as subject with context build and has verdict Text(ship).
A fourth files Text(R) and a fifth uses Entity(R) as reviewer. A curator publishes two mappings.

| Ref | Filing role | Context | Value role | Destination |
|---|---|---|---|---|
| m | subject | build | status | release |
| n | subject | desk | verdict | release |

Each mapping assertion includes one pointer per column after Ref. The destination is an Entity.
The other payloads are Text. Mapping direction is from the three columns to the destination.
The question starts at R and release. The policies require the pinned curator's verified authorship
and honor verified self-retractions. The programs use these steps.

1. Read incoming destination occurrences at release. Join headers and proofs on Ref, require signer = claimed author = Curator, then project to distinct IDs.
   Correct those IDs in the curator evidence scope. The survivors are m and n.
   Check one destination, then read their singleton columns and project to M(mapping, filingRole, context, valueRole, destination).
2. Read incoming occurrences at Entity(R). Match on (role, context) against M, using Some for each
   mapped context. The subject filings of e, s and b remain. The string never matched the key.
   The reviewer never matched the role. Keep the filing positions.
3. Read pointers once per distinct surviving source. Join filings and pointers on source Ref,
   exclude equal positions, then join to M on the **entire** (filing role, filing context, value role).
   Select Text payloads. Project to (root, destination, mapping, source, filing position, value position, value).
   The surviving (mapping, source, value) triples are (m,e,ship) and (n,s,block).
   Independent membership tests on contexts and roles would also admit b.
4. Correct the matched source IDs under the reader's evidence policy, match back to survivors, then
   summarize by the requested (R, release). The value set is {block, ship}. An Engineering-first reader
   attaches verified authors before ordering and chooses e. Another reader exposes both.
   Neither tool acquired a new assertion or a new role.

Now withdraw n by a standing curator correction. Step 1 yields only m. The value set is {ship}.
A dispute from an unrelated key leaves both mappings standing and changes the explanation.
Withhold the incoming response for corrections to n. The answer is incomplete, even if e would win.
Reverse n so release is its source. The new record cannot supply the step 1 destination match.
Withdrawing both mappings gives a complete empty group. A policy mapping a second slot too can explicitly
ask about both slots. No symmetry or transitive identity of vocabularies was inferred.

## 2. Does that survive a move from dashboards to incident response?

Two reviews a and b concern run u. Deployments d, e and f each used u. One more deployment used v.
Project distinct (review, run) and (deployment, run) after checking both roles and the exact typed run.
The on-call engineer asks which deployment each reviewer needs to inspect.

- Present match finds two reviews. A unique attachment of deployments to each review refuses ambiguous.
- Join on run gives (a,d), (a,e), (a,f), (b,d), (b,e), (b,f). No pair involves v.
  Projection to deployments now gives three rows. Each has two alternative derivations.
- A review about calibration and a deployment using only documentation should be connected only
  under a policy that ignores the distinction. Add the facet to **both** keys to require it.
  A record listing multiple runs and multiple facets supplies no pairing by position. Require explicit
  association records or a documented interpretation. The algebra cannot recover an unstated intent.

This case changed the design. A draft with just membership, grouping and unique attachment could return
two separate lists but could not feed the six pairs into a further rule. Explicit join preserves that
ability without minting six assertions. Repeating this example with n reviews and n deployments also
defeats any promise that all plans take linear space in the input.

## 3. Does a property survive reflexivity, repeats and decoration?

Assertion h has these occurrences in order.

| Position | Role | Target |
|---|---|---|
| 0 | subject | Entity(X) |
| 1 | object | Entity(X) |
| 2 | object | Entity(X) |
| 3 | object | Text(X) |
| 4 | observer | Key(K) |

File at 0. Select object positions and order by position. The list is [Entity(X), Entity(X), Text(X)].
Counting positions gives three. Projecting to Target gives two. Filtering to Entity and projecting away
position gives one. Excluding the filing by **target** would lose both reflexive objects.
A program expecting one occurrence refuses ambiguous. The observer is never in the object relation.

Permute positions 2 and 3 and reauthor. The list and Ref change, the object set stays equal.
A correction to h has no edge to the new Ref. A comparison dropping Ref before correction could
lose a surviving copy. With no objects at all, a header-existence query still returns h's replacement.
A fixed property key yields count zero, list [], first None and sum None. An omitted pointer response
refuses incomplete. None of these outcomes supplies a boolean object.

## 4. Can trusted evidence on another peer change the answer both ways?

One peer supplies a verified finding f by key A about run u. Another supplies a verified grant g from
a pinned root to A for u. A third supplies a root-signed retraction r of g. Define visible as a standing
finding with a standing grant matching (key, run). Require self-retraction on grants.

| Authorized evidence | Standing grants | Visible findings |
|---|---|---|
| f | ∅ | ∅ |
| g | g | ∅ |
| f, g | g | f |
| f, g, r | ∅ | ∅ |

Each row is a complete local scope. A missing page of the declared grants instead refuses incomplete.
Merging local answers loses f in the third row. Appending answers misses its removal in the fourth.
A cache must retain the initial empty lookup for a grant to A on u. If the program starts from grants,
it must retain the initial empty grant list and issue the new finding lookup when g appears.

### Delegation and the wrong scope

Take supplied verified standing edges Root → A on u, A → B on v, C → D on u and D → C on u.
Require the granting signer to match the from field. Walk from (Root,u) with vertices (key,run).
Only (Root,u) and (A,u) are reached. Dropping run admits B incorrectly. The C and D cycle has no seed.
Add A → C on u. Both C and D now qualify on u, with one visit per vertex. Remove the root edge and
recompute. Neither cycle can authorize itself. Refuse a program deciding whether g stands by importing
its own final grant judgment. A reader needing delegation over an unknown, unindexed remote graph
cannot run this walk without first obtaining an authorized finite edge relation.

## 5. Can a single act withdraw one assertion and dispute another?

A and B authored d and e respectively. A authored n with negates d twice, negates e and cites f.
For candidates d, e, f, self-retraction gives one suppressor of d, one dispute of e and no edge to f.
Survivors are e and f. Another policy authorizing A for B changes the survivors to f.
Keep that grant in the basis of the second policy, even when a separate suppressor already removes e.

Add A's retraction m of n. Under both policies all three candidates now stand. The dispute also goes
away because n has lost standing. If m is merely disputed by a standing third party, m remains effective.
Exclude m from the correction scope and the first outcomes return. Withhold the incoming response for m
instead and both policies refuse incomplete. Identical evidence never acquires two dispositions for one
edge inside one call.

A symbolic cycle reachable solely through dispute edges still refuses cycle. Omit a required response
on another branch and incomplete takes priority. A disconnected cycle is immaterial. These abstract
graphs test the operation's domain. They do not assume one can manufacture cyclic cryptographic hashes.

## 6. Can evidence change while the result is exactly the same?

In [the worked question](algebra.PROPOSAL.md#7-worked-composition), add a second Peer endorsement q2
with a distinct occasion token. Deliver q twice and provide two valid proofs under the same key for q.
Other also co-signs q, as does a key outside the roster. Count distinct (link, endorsement Ref)
and separately distinct (link, claimed author) after requiring a proof by that author. Initially the
counts are three and two. Other retracts r. The counts are now two and one. The one-author list is
unchanged, the two-author list loses x, and the basis of both records the withdrawal. The only lost
author support for z is Other. Counting every signer of surviving endorsements would still give three
keys, including Other. That measures signatures by distinct keys, a different kind of evidence.

Start instead from a body q with an unverified author, with no other endorsements. A completed empty proof
response yields zero verified authors. A valid detached proof arrives. There is still one body at exactly
the same address, now one verified author. A second valid proof from the same key changes the proof group
only. A duplicate delivery changes no group. A missing proof page cannot support the zero count.
A second key might belong to Peer too. Counting distinct people requires an independently justified binding.

One reviewer cites two papers that each cite the same measurement. The two immediate witnesses and the
one underlying measurement are both observable if the program reads both hops. Project the terminal
measurement Ref for the second count. A read stopping at papers cannot claim independent measurements.

## 7. Can a package revive a withdrawn claim by dropping one record?

A lab holds d, a reviewer holds n retracting d, and an archive holds m withdrawing n.
Each slot has its own authority and revision. Use their pinned union for S, H and P.
An earlier, independently settled mapping admits both retracts and negates. Use a verified
delegation to let the reviewer suppress d. The reviewer signed m too.

| Target | Lab incoming | Reviewer incoming | Archive incoming | Result |
|---|---|---|---|---|
| d | ∅ | n via retracts | ∅ | stands |
| n | ∅ | ∅ | m via negates | suppressed by m |
| m | ∅ | ∅ | ∅ | stands |

Each cell covers both role requests. Start at d and read the rows downwards. Judge upwards.
The archive alone has no incoming edge at d. Evaluating each component separately misses the effect
of m. Duplicate delivery of n in Lab leaves the pair count unchanged and adds a component witness.

- Remove m while retaining the archive receipt for n. The empty response fails the digest check.
  Remove the receipt too. The missing request still refuses incomplete. Substitute a signed empty
  response from a prior revision. The revision check fails. A fresh, covered revision without m
  legitimately changes the answer. A peer lying about its own inventory remains a trust risk.
- Let m exist only in a newer profile. With complete original-profile coverage the row at n is empty
  and d is suppressed. The archive reports other profiles observed if authorized to do so.
  Unknown inventory stays unknown. Neither observation authorizes interpreting m under the old rule.
  Requesting an all-profile union fails binding. Publishing m under the original profile restores d.
- Withdraw the mapping for retracts using a prior judgment with literal negates. No edge from n
  is discovered. Now d stands for a different reason. The earlier mapping result, its correction,
  and the role keys distinguish these two explanations.

## 8. Do absence and privacy survive a fork?

A catalog lists 100 finding keys. In the authorized publication view 98 have a single statement
of publication, one checked key has no statement and one has recorded unavailable coverage.
Probe the publication index over those keys. Keep keys for which no component reports unavailable.
Read those 99 strictly and group on the **requested** keys. Return 98 confirmations, one unstated
and one unavailable key from the probe. A strict read of all 100 refuses incomplete. If a key has
both true and false, it moves to conflict. Deleting the unavailable receipt invalidates replay of
the probe. A program cannot decide that a provider observed an outage from an absent file.

For the same component request and revision, supply both an accepted complete receipt and an accepted
unavailability statement. Both probe and read refuse incomplete. Replace the latter with a second
complete receipt carrying a different digest. Both still refuse, even when the supplied rows match
one of the two receipts. Duplicate the first receipt instead. The original complete answer stands.

A recipient imports a program with read access only to public grants. A grant exists solely in
a private slot. An authorized empty public response licenses absence there and only there.
A call trying to bind the private slot without permission fails before data access. Removing
private evidence from a package that actually used it defeats independent replay. Recompute in
the public scope. Adding another private grant without changing any public response cannot
affect the public answer. A credential change requires a new authorization check before reuse.

## 9. Can an expired approval borrow a recent date?

An adoption a by an authorized key at time 2 and another b at time 8 name the same output.
A valid withdrawal of b arrives at revision B. At B, require time at least 7 and standing.
The dated act set is {b}, the standing act set is {a}, and their intersection is empty.
Projecting to output IDs first would accept both predicates for one output with no qualifying act.
At the earlier revision A, b stands. Replay at A after receipt of B must still show b.

Give the withdrawal validity [10,20). At B, b stands at 9, loses standing at 10 and stands at 20.
A history question sees the withdrawal regardless of the effective clock. An untimed act never
passes a positive date requirement. If b itself expires, its body lookup can be a complete miss.
A self-retraction check with no target header ignores that pair. Checking for a present, valid act
still excludes b. That miss alone cannot tell the reader whether b expired or was never held.

Now use the [current adoption policy](algebra.PROPOSAL.md#a-policy-for-the-current-adoption).
In one stream a1 adopts 8, a2 adopts 9 and replaces a1, and a3 adopts 10 and replaces a2.
All three are authorized. R is {a1,a2}, so the only current act is a3. Treating replaces as negates
would suppress a2 and revive a1. Withdraw a3. Now a1 and a2 stand, both are replaced, and there is
no current act. A fallback policy choosing the latest standing act by authored time would select a2
given increasing times. From the original three acts instead add a4 replacing a2 concurrently with
a3. Both a3 and a4 are current. The policy chooses no winner by delivery order.

In a separate stream repeat the chain with contents 8, 9 and 8 and distinct occasion tokens.
Withdraw just the middle act. History contains three acts and two values. Standing gives two acts
and one value. The current relation contains only the third act, with value 8. Reposting that body
gives no fourth act. References to the first 8 do not acquire the third occasion's time.

## 10. Does correcting a dependency break every path?

Record f with three inference pointers. Review i challenges Occurrence(f,1). Read incoming at that
typed address, then resolve position 1 on f. A challenge to position 2 is absent there. Position 9 is
dangling on complete pointers. An omitted pointer response is incomplete. None is a whole-body edge.
For a use tied to one inference, first resolve that position and look up uses at its exact address,
then seed further discovery with those use IDs. This keeps sibling inferences out of the first hop.

In a separate chain a uses Ref(f), g uses Occurrence(a,1) and h uses Ref(g). Position 1 exists on a.
In whole mode the raw edge set contains only a → Ref(f). In whole-and-parts mode the reader looks
up each reached body's positions too, including those of h. It finds the exact citation from g to
position 1 and then the whole citation from h to g. With all sources standing, project the target to
its containing Ref. Walk over (f,a), (a,g), (g,h) and remove the seed. Potential dependents are
{a,g,h}. This does not prove that position 1 itself depended on f. Omit the pointer response for a
or the incoming response for its position 1 and mixed discovery refuses incomplete. An additional
citation to the nonexistent position 9 of a does not extend this walk. It is a dangling address.

For whole-body dependencies let a and b use f, c use both a and b, and d use c. Discover incoming
uses from f in whole mode. The probes are f, a, b, c and d, including the empty response for d. Keep five occurrences.
Correct the discovered sources, remove suppressed edges, walk from f and subtract the seed.
With all links standing the result is {a,b,c,d}. Withdraw a. The result becomes {b,c,d}.
The basis at c loses an active path while d is still reached. Withdraw b too and the answer is empty.
Filtering on surviving **sources alone**, without walking again, incorrectly keeps c and d.

If the lookup at c is missing the discovery refuses even after both withdrawals. Discovery deliberately
over-approximates. It cannot claim an answer from a branch it promised to inspect and did not cover.
In a chain of diamonds, keep shared vertices and edges. Enumerating all paths is exponential.
A separate association with pointers from and to does not itself equal either endpoint. This discovery
does not implement transitive traversal through arbitrary association records.

## 11. Can a delegate backdate a withdrawal?

The delegate K has grants for run u over [0,5) and run v over [5,10). An earlier stage joins verified,
standing grants to independently admitted (target Ref, run Entity) rows on run, yielding G(delegate,
target, run, start, end). The target t belongs only to u. The withdrawal n by K names t with negates,
asserts time 7 and carries a scope pointer to Entity(u).

For this reader, ignore an absent header or an unverified withdrawing author. Otherwise suppress
when the authored time is present and this **single** existence test succeeds. Fall back to dispute.

1. For each pointer p of n, use (optional claimed key of n, t, p.target) as the lookup key in G,
   comparing against (Some(g.delegate), g.target, Entity target of g.run). A missing header gives None.
2. On that same combination require p.role = scope. If the authored time is Some(time), also require
   g.start ≤ time < g.end. A missing time fails the test.

Only the u grant can match at t and its interval fails. The result is dispute. Adding a scope pointer
to v cannot authorize withdrawal of t. Even if t were legitimately linked to both runs, with only
the original u pointer the interval of the v grant could not be borrowed. A forged signature alone
gives ignore. A verified act at time 4 naming u passes this policy. That outcome is unsafe for a
reader requiring evidence that the act really existed before time 5.

Instead require an earlier relation of trusted observations (withdrawal Ref, delegate, receipt time).
A trusted receipt at 7 cannot demonstrate receipt before 5. Join the supplied receipt relation to G
on delegate, retain intervals containing the receipt time and include the withdrawal Ref in both
sides of the lookup key above. Keep the scope role test and drop both authored-time requirements.
A missing receipt response refuses. A complete empty receipt set supplies no admission. This is an explicit trust decision.
An author cannot prove a historical fact by putting an earlier date on a new assertion.

If a rule also requires a citation, inspect the withdrawing assertion's own pointers even at depth two.
A citation on its target cannot satisfy the rule. A citation by itself proves nothing about the evidence.
Dropping only the target's detached signature cannot turn its verified self-withdrawal into a dispute.

## 12. Can two labs disagree by less than a rounding error?

One sensor reports 1000 ms and another reports 51/50 s. A pinned mapping supplies the factor
1/1000 from ms to s. Multiply the former, subtract it from the latter and compare the difference
to 2/100 of the positive baseline. The inclusive test passes exactly and the strict test fails.
Use both signed inequalities for a two-sided bound. Division by zero gives None. A mean of repeated
equal readings needs the reading IDs. Projecting away those IDs weights each distinct value once.

For a tie on authored time, order by an explicit unique Ref next. Delivery order cannot change first.
Choosing the implicit whole-row tie-break instead can make an added column decisive. If a conflict
must be exposed, collect values before choosing. None of these operations infers units from spelling.

## 13. Which native AT record did the reader see?

An observer records External(at,L,C1). A replacement at the same DID-based locator L has CID C2.
Exact incoming at (at,L,C2) misses the old observation. Location lookup at (at,L) returns both
versions once each has a recorded observation. Identical bytes at another location have another
identity. The native publisher did not sign either observation. A handle change alone leaves the
pinned DID locator unchanged.

A later deletion can support a new observation about availability. A failed fetch cannot establish
deletion. Neither event supplies a correction edge. An authorized offline copy can reproduce the
earlier evaluation with original coverage, even if the network is gone. Without the bytes and coverage,
a locator and digest alone cannot. Moving a package from file to AT preserves the original receipt
when only the carrier changes. Treating the destination repository as a new source changes the receipt.

## 14. Can an optimization change the refusal?

A program selects no candidates and also declares an unused cyclic import. Reject the program
before any probe. Remove that import and add an unused well-typed read. The latter issues no request.
An empty key relation requests nothing. A singleton key with a covered empty response issues one
request and depends on that miss. Inserting the first matching claim invalidates only the latter read
unless an upstream dependency also changes.

A demanded unique attachment fails ambiguous before a later missing read. Reverse the declared
instructions and the refusal is incomplete. Parallel evaluation cannot change the answer of either
fixed program. Join two groups of a million on a constant key. There are a trillion logical pairs.
A host may decline that work. It cannot silently return a prefix as a complete relation. Likewise,
an online provider with no indexed route must refuse the route even if a scan might find no survivors.

## What remains unproved

These examples challenge expressiveness, attribution, replay and compositional semantics. They do not
prove canonical encoding, provider honesty, bounded work on a particular store or independent agreement.
A review that changes an expected answer should name the case and the competing interpretation.
