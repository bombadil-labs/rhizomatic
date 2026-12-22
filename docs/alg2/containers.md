# A report you can subscribe to

**A vision for HyperSchemas, containers and federation** · For discussion after
[Unit 4](status.md#unit-4-exit-decision). The examples propose a direction for
Rhizomatic. They leave the protocol and build order open.

The most useful thing you can give the next lab may be the work you did
**before** you chose an answer. They can subscribe to your gathering of
evidence and disagree with you forever.

Imagine a release report with one line under the verdict.

> **Ship.** Read from Release evidence, revision 12, under Engineering preference 3.

That line gives the reader two places to start. Follow the evidence back
to the people who said *ship* and *block*. Or replace the preference with
a rule that gives every block a veto. With the accompanying evidence and
permission, you can do both on the train with the network off.

At the lab, ask your own container to follow Release evidence. Keep your
veto. Publish the resulting report for a third lab. Now go back to that
first line. It still means exactly what it meant on the train.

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

Here is the whole path to a static report.

    pinned deltas → HyperSchema → pinned HyperView → Schema → pinned View → JSON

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
Membership says which assertions belong by identity. One assertion can
belong to many scopes and have copies at many locations.

Bind a HyperSchema to a container. Give its output a name such as
*Release evidence*. A container can offer several gatherings over one
scope. A gathering can itself define the membership of a new container
by selecting assertion references. To include a newly derived claim,
publish it as a delta with its own author and a citation to the gathering.
A lab can host exactly the release evidence it follows, index it by project
and offer that scope to its neighbors. The lab can add its own mappings
in a child scope without changing anyone else's gathering.

Keep three names distinct. The container names the continuing scope.
A scope revision fixes membership, source snapshots and the configuration used. A named
HyperView at a revision identifies one gathering, down to its program,
source revisions and evidence. In our report, *Release evidence, revision
12* is shorthand for that last pin. Two offers can use the same members
and ask different questions.

**Federation is always container-to-container.** Every arrow below has an
offering container and a receiving container. This holds inside one instance,
between remote instances and across a handoff by file. A host can serve
many containers. A container can move hosts.

```text
Engineering ─┐                                ┌─► Dashboard
Support ─────┼─► Release evidence ─────────────┤
Catalog ─────┘                                └─► Audit
```

Here Release evidence is a container dedicated to one gathering.
Dashboard uses Engineering preference. Audit uses the veto. Tomorrow Audit
can gather incident reports alongside those same claims and offer the
combination to Dashboard. Nobody has to extend either original tool.

One container reading a pinned output of another gives us three independent
choices. Use it to determine **membership** and scopes nest. Use it to
determine **configuration** and policies inherit. Use it as **evidence**
and one gathering feeds another. Each choice can be made once or followed.

## A withdrawal in a sandbox

Take the [two tools](../../vectors/alg2/two-tools.md) and imagine a
[catalog with two children](scopes-and-views.md).

- Engineering says `ship` in assertion e. Support says `block` in s.
- Release contains mappings m and n that make the two fields comparable.
- Sandbox contains w, a signed withdrawal of n. Workspace includes both children.

Hold the tools fixed. Give each gathering complete answers for its scope,
including withdrawals, except in the last row.

| Catalog and correction policy | HyperView | Dashboard | Audit |
|---|---|---|---|
| Release alone, corrections local | ship and block | ship | block |
| Sandbox alone | No claims | Undecided | Undecided |
| Workspace | ship | ship | ship |
| Release inherits a rule requiring the wider correction lookup | ship | ship | ship |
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

Suppose Release uses C7 and follows a Governance container.

1. Governance publishes a proposal. Release gathers it under C7, including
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
act for Release today, establish which configuration Release has adopted
and satisfy its freshness requirements. If a grant requires a live check,
a partition that prevents it stops that use. A time-limited grant can allow disconnected
use until expiry at the cost of delayed revocation. Check disclosure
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
redistribute, even through a derived argument. A reader may accept a producer's attestation, check the
calculation or independently verify the evidence. The [four observation
levels](../../spec/alg2/10-observations.md#1-four-questions-about-one-run)
say what is available to compare. Even full Replay needs independent
[trust choices](../../spec/alg2/15-replay.md#1-the-evaluation). Audit can
reject an archive that Dashboard accepts.

Preserve the chain to the original acts. If Engineering imports a copy of
Dashboard's verdict, the publication tells us what Dashboard decided.
Counting it as a second independent Engineering measurement would let
a result manufacture its own support.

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

- **Consistency.** Carry dependencies through every hop. If Release used
  Engineering revision 5 and Dashboard also reads revision 6, surface the
  mismatch. Align the inputs or label a deliberate comparison across
  revisions. If the necessary pins are private, the reader cannot
  certify alignment. A month-end cut fixes what was observed from each
  source. Simultaneity needs separate evidence.
- **Freshness.** Say which revision you hold, whose latest publication
  you observed, when, and where delivery has gaps. Catching up with
  Release says little about how far Release lags Engineering. When old
  and new hosts publish conflicting successors, preserve the evidence
  of the split when it reaches you. Two endpoints can miss a change
  and its reversal.
- **Convergence.** Ground each evaluation in finite, already fixed inputs.
  Names can follow each other over time. Imagine Audit flags n whenever
  both claims appear and Release drops every flagged mapping. The two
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
show exactly why a decision changed or lost support. [Unit 4](status.md#unit-4-exit-decision)
demonstrated offline verification and forks in the private TypeScript
witness. The new links and the live behavior still need contracts and tests.

Then move one container to another host. Disconnect it. Withdraw a
mapping and change an inherited grant. Reconnect with duplicate and
out-of-order deliveries. Ask which report can still be served. Compare
each retained reading with a fresh run. Let the lab sign its own mapping
and offer the result to a third container.

Finally, start at the other end. Engineering withdraws e. **Which published
reports need another look?** If published gatherings cite e and reports
cite those gatherings, follow the [incoming pointers](../../spec/alg2/04-coverage.md#2-the-exact-question)
from e through the authorized containers. Check what actually depended on
it. Stop where disclosure or coverage ends and say what remains unknown.

The same links that take a reader from a report to a claim can take
the author of that claim forward to the reports that used it.
