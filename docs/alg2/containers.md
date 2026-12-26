# A report you can subscribe to

**A vision for HyperSchemas, containers and federation** · For discussion after
[the offline handoff](../../typescript/trials/handoff/README.md). The examples propose a direction for
Rhizomatic. They leave the protocol and build order open.

The most useful thing you can give the next lab may be the work you did
**before** you chose an answer. They can subscribe to your gathering of
evidence and disagree with you forever.

Imagine two labs sending you their release reports.

| Report | Gathering | Judgment rule |
|---|---|---|
| **Ship** | Release evidence, revision 12 | Engineering preference 3 |
| **Block** | Release evidence, revision 12 | Audit veto 1 |

Where do they disagree? Both labs saw the same two claims. One uses
Engineering’s verdict when present and otherwise takes Support’s. The
other lets any block veto shipping. With the accompanying evidence and
permission, you can trace both claims back to their authors and try a
third rule on the train with the network off.

At the lab, ask your own container to follow Release evidence. Keep your
rule. Publish the resulting report for a colleague. The two reports you
took on the train still mean exactly what they meant then.

## Share the gathering, keep the judgment

**HyperSchema : HyperView :: Schema : View.** Two kinds of work, each
with a recipe you can publish and a result you can pin.

| Program | Question | Result at fixed inputs |
|---|---|---|
| **HyperSchema** | Which claims belong together here, and why? | A **HyperView** presents the competing claims with a way back to their evidence. |
| **Schema** | Given those claims, how shall I decide? | A **View** gives one reading, which can leave a question undecided. |

A HyperSchema can select from deltas already gathered. It can also gather
across sources, follow references, apply a correction policy and put claims
from different vocabularies side by side. Choosing relevance is consequential.
Keep the reasons a claim qualified, the rejected alternatives and the
lookups that established absence.

Give a Schema **no source slots**. It takes the declared relations from
the HyperView and any explicit, pinned parameters. Even a program it calls
has nowhere to get a store binding. The [Any and Both policies](../../vectors/alg2/programs.md#1-fork-one-published-policy)
already work this way. If your veto needs the number of independent authors
and the gathering kept only verdicts, ask for a richer gathering.

Here is the whole path to a static report. The pinned evidence includes
the deltas and the responses that established absence.

    pinned evidence → HyperSchema → pinned HyperView → Schema → pinned View → JSON

Fix the rendering rule too if the JSON bytes matter. A live report uses the
same path. **A subscription adds delivery and a rule for choosing the next
pin.** At each step record what changed. A new mapping, a later effective
time or a new policy can each be the only difference worth examining.

| Gathering | Resolution | What a reader gets |
|---|---|---|
| Once | Once | A point-in-time artifact |
| Follow | Once | A month-end report cut from a maintained HyperView |
| Once | Follow | Yesterday's evidence reinterpreted as the policy evolves |
| Follow | Follow | A running decision that can change with evidence or policy |

Each cell contains static evaluations. Each program, input and time choice
can be held fixed independently. You can freeze either stage, fork it and
resume following from there.

## Give the gathering a home

A **container** is a named scope of deltas governed by a configuration.
An assertion can belong to many scopes. Membership alone tells you
neither who holds the bytes nor who may read them.

**Federation is always container-to-container.** Every arrow below has an
offering container and a receiving container. This holds inside one instance,
between remote instances and across a handoff by file. A host can serve
many containers. A container can move hosts.

```text
Engineering ─┐              ┌─► Dashboard
Support ─────┼─► Bulletin ──┤
Catalog ─────┘              └─► Audit
```

**Bulletin** is the container. One **scope revision** fixes its members,
source snapshots and configuration, including where to look for corrections.
Bind a HyperSchema there and name the resulting HyperView **Release
evidence**. Revision 12 of that offer pins one gathering, down to its
program and evidence. Bulletin can offer other gatherings over the same scope.

Dashboard and Audit each pass the exact published rows to their Schema
as a cited argument. Now suppose Audit wants to search the underlying
assertions by incident. It can bind a second container, **Mirror**, to
a Bulletin output listing the selected assertion references. As the
output changes, Mirror updates its membership. With permission to fetch
the underlying assertions, it can index them locally and offer the scope
to authorized neighbors. Audit can read Mirror through a source slot in
a new HyperSchema alongside incident reports.

The distinction matters. A cited argument gives Audit the rows Bulletin
produced. A lookup in Mirror needs coverage for Mirror's own scope.
Copying only the surviving claims leaves out the withdrawals Bulletin
checked and the lookups that came back empty. To see why a claim qualified,
follow the citation to Bulletin's gathering. To judge corrections afresh,
include the relevant correction sources and establish coverage again.
Publish a newly derived claim as a delta with its own author and citation.

One container reading a pinned output of another gives us three independent
choices. Use it to determine **membership** and scopes nest. Use it to
determine **configuration** and policies inherit. Use it as **evidence**
and one gathering feeds another. Each choice can be made once or followed.

For nesting, a [union of named sources](../../spec/alg2/04-coverage.md#1-what-the-caller-fixes)
already lets a reader ask each child the same indexed question and keep
each answer's coverage. Defining membership by a program's output is more
general. Computing it can require explicit permission to read a whole child.

## A withdrawal in a sandbox

Take the [two tools](../../vectors/alg2/two-tools.md) and imagine a
[catalog with two children](scopes-and-views.md).

- Engineering says `ship` in assertion e. Support says `block` in s.
- Release contains mappings m and n that make the two fields comparable.
- Sandbox contains w, a signed withdrawal of n. Workspace includes both children.

Revision 12 uses the first row below. Hold the tools fixed and change
only how Bulletin uses the catalog. Give each gathering complete answers
for its scope, including withdrawals, except in the last row.

| Catalog and correction policy | HyperView | Dashboard | Audit |
|---|---|---|---|
| Release alone, corrections local | ship and block | ship | block |
| Sandbox alone | No claims | Undecided | Undecided |
| Workspace | ship | ship | ship |
| Bulletin uses Release for mappings and inherits a rule requiring the wider correction lookup | ship | ship | ship |
| That required lookup is unavailable | Incomplete | No View | No View |

**Merge the evidence and evaluate again.** Combining the first two
HyperViews would keep a block the workspace drops. Going the other way
is just as interesting. The workspace run could skip Support's pointers
because n had fallen. Narrowing to Release can require fetching **more**.

The same trap applies to access. Say a reader can see Release alone.
Filtering the workspace result would hide the block from them and could
reveal the effect of a private withdrawal. Give them a gathering for
their own scope. Even disclosing the effect of w needs permission.

Compare the first and fourth rows. A change to inherited configuration
alone flips Audit's verdict. Dashboard still says ship. **Both subscribers
have news.** A reader following the disagreement saw it disappear.

## Configuration is a View too

Ask which **static configuration View** a container used for an operation.
Its inputs can be deltas. A HyperSchema gathers proposals, grants, inherited
rules and corrections. A Schema resolves them. A subscription can keep
producing new candidates for adoption.

Make inheritance tunable per relationship. Which parent supplies a default?
Which rule must every successor preserve? Which parent wins a conflict,
or must the child stop? Configure trust separately by purpose. The key
allowed to map a field, the authority trusted to say a lookup is complete
and the people who may change either choice can all differ.

Suppose Bulletin uses C7 and follows a Governance container.

1. Governance publishes a proposal. Bulletin gathers it under C7, including
   complete answers for any corrections or vetoes C7 requires. A missing
   response leaves the transition unestablished.
2. Resolve candidate C8. Judge the transition under C7 and the applicable
   external constraints. **A new signer listed only in C8 cannot approve C8.**
3. Record the authorized adoption. Take the next reading under C8. If
   competing successors appear, apply the accepted change rule or expose
   the fork. Delivery order carries no authority.

Start from an [independently accepted](../../spec/alg2/21-lab-authority.md#1-ask-a-narrow-question)
decision or checkpoint. Each change rests on earlier authority. A parent
can limit what it supplies. A child's own change rule can require a parent
restriction to survive. A fork can choose a different rule under its own
name and lose access to future supplies.

Pinning C7 lets a historian ask how C7 would treat later evidence. To
act for Bulletin today, establish which configuration Bulletin has adopted
and satisfy its freshness requirements. If a grant requires a live check,
a partition that prevents it stops that use. A time-limited grant can allow
disconnected use until expiry at the cost of delayed revocation. Check disclosure
again at serving time. Use dependency links to find affected derivations,
or withhold the whole affected offer if the links are unavailable.
Revocation and local erasure cannot recall a JSON file someone already has.

## Two links make the composition checkable

Deltas remain the common authored material. A calculation can stay private.
When someone publishes a derivation or adopts a revision, that act can
itself be an ordinary signed assertion. Two links deserve particular care.

**Which output did you use?** Cite the exact upstream evaluation, output
and evidence behind a supplied argument. Check the types and the complete
rows, including an empty relation. Today the [explanation](../../spec/alg2/10-observations.md#2-what-the-basis-contains)
stops at the supplied parameter. A reusable HyperView binds its declared
rows to the gathering's Basis, which records how they arose. Keep Replay
for readers who need to verify the run offline.

**Who chose this revision?** An adoption names the predecessor, configuration,
input pins, effective time when relevant, and the result it adopts. It can
cite the previous report even if the verdict repeats. A retry delivers the
same act. Returning to an earlier policy next year is a new act.

The sender controls what can leave for which recipient and use. The
receiver decides which premises to accept, including whose answers can
establish absence. A grant to receive carries no automatic right to
redistribute, even through a derived argument. A reader may accept a
producer's attestation, check the calculation or independently verify
the evidence. The [four observation
levels](../../spec/alg2/10-observations.md#1-four-questions-about-one-run)
say what is available to compare. Even full Replay needs independent
[trust choices](../../spec/alg2/15-replay.md#1-the-evaluation). Audit can
reject an archive that Dashboard accepts.

Preserve the chain to the original acts. If Engineering imports a copy of
Dashboard's verdict, the publication tells us what Dashboard decided.
Counting it as a second independent Engineering measurement would let
a result manufacture its own support.

> **What holds at every hop**
>
> - Preserve the original acts. Attribute each new interpretation.
> - Pin the inputs. Merge evidence and reevaluate judgments.
> - Ground each change in authority already established.
> - Check permission for every disclosure, including derived results.
> - Claim only the coverage and freshness you can establish. Silence leaves a question open.

## What a subscription promises

A subscriber can maintain a local HyperView while another container
indexes the same evidence by incident. A hundred readers authorized for
the same gathering can share its work. A different gathering can still
reuse individual [exact requests](../../spec/alg2/04-coverage.md#2-the-exact-question)
when scope, evidence and permissions allow. An index can answer for the
relation it covers. Wider claims need their own coverage.

**Every maintained result must equal a fresh static run at the same
inputs and promised observation level.** Compare the exact rows, order,
multiplicity, support and refusal behavior that level exposes. Keep these
limits visible to a subscriber.

- **Consistency.** Carry dependencies through every hop. If Bulletin used
  Engineering revision 5 and Dashboard also reads revision 6, surface the
  mismatch. Align the inputs or label a deliberate comparison across
  revisions. If the necessary pins are private, the reader cannot
  certify alignment. A month-end cut fixes what was observed from each
  source. Simultaneity needs separate evidence.
- **Freshness.** Say which revision you hold, whose latest publication
  you observed, when, and where delivery has gaps. Catching up with
  Bulletin says little about how far Bulletin lags Engineering. When old
  and new hosts publish conflicting successors, preserve the evidence
  of the split when it reaches you. Two endpoints can miss a change
  and its reversal.
- **Convergence.** Ground each evaluation in finite, already fixed inputs.
  Names can follow each other over time. Imagine Audit flags n whenever
  both claims appear and Bulletin drops every flagged mapping. The two
  could alternate forever. Start with acyclic dependencies for automatic
  following. When sources, time and choices settle and delivery recovers,
  followers that select the same inputs should converge at the stated
  level. Different observer evidence can still give different Replays.
- **Cost.** Track reached keys, even yesterday's empty lookup. A new
  withdrawal can fill it. A new mapping can create fresh questions.
  Time and authority changes also invalidate work. Budget for those
  dependencies, missed reads and recovery. Require explicit batch
  permission for a whole scope. Keeping subscription state costs space.
  Announcing changed keys can disclose activity. Choosing what a feed
  may reveal is part of designing it.

## What would convince us?

Start with two files. Give a lab two successive handoffs linked by an
adoption. Let them check the cited input, swap in a Schema offline and
show exactly why a decision changed or lost support. The [offline handoff](../../typescript/trials/handoff/README.md)
demonstrated offline verification and forks in the private TypeScript
witness. The new links and the live behavior still need contracts and tests.

Then move one container to another host. Disconnect it. Withdraw a
mapping and change an inherited grant. Reconnect with duplicate and
out-of-order deliveries. Ask which report can still be served. Compare
each retained reading with a fresh run. Let the lab sign its own mapping
and offer the result to a third container.

Finally, return to revision 12 with both claims. Engineering withdraws e.
Bulletin verifies the withdrawal and publishes revision 13 with only
Support's block. **Which published reports need another look?**

Where a publication points to e, the [incoming index](../../spec/alg2/04-coverage.md#2-the-exact-question)
can find it. Follow pointers from e to the published gathering, then
from that publication to each report. Check the actual dependencies.
Stop where disclosure or coverage ends and say what remains unknown.
How much to cite publicly is an open choice. Each pointer costs space
and reveals a dependency. A private link needs another way to find it.
A new claim that fills an earlier empty lookup needs the recorded query.

The reader who took the first report on the train now sees this.

> **Ship** · Release evidence, revision 12 · Engineering preference 3
>
> **Revision 13 available.** Engineering withdrew the claim behind this
> verdict. Under the same rule the decision is now **Block**.

The same links that take a reader from a report to a claim can take
the author of that claim forward to the reports that used it.
