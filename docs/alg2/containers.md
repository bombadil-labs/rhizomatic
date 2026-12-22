# A report you can subscribe to

**A vision for HyperSchemas, containers and federation** · Draft for discussion after
[Unit 4](status.md#unit-4-exit-decision). This describes a direction for Rhizomatic.
It leaves the protocol, storage design and build order open.

A lab hands you a JSON report. You can read it. With the accompanying evidence
and permission you can also reproduce it, ask how it would look under your own
rule, and publish your reading. If the lab offers continuing access, you can
turn that same report into a live dashboard. At any point you can freeze a
revision, take it offline and do the whole thing again.

The most useful thing you can give the next lab may be the work you did
**before** you chose an answer. They can subscribe to your gathering of
evidence and disagree with you forever.

## Two questions, two programs

| Program | Question | Result at one revision |
|---|---|---|
| **HyperSchema** | Which claims belong together here, and why? | A **HyperView** keeps the competing claims and their provenance. |
| **Schema** | Given those claims, how shall I decide? | A **View** gives one reading, which may explicitly leave a question undecided. |

Take a pinned set of deltas. A HyperSchema can select a subset or gather
evidence across sources, follow references, apply a stated correction policy
and put claims from different vocabularies side by side. Choosing relevance
is already consequential. Keep the grounds for admission, exclusions and
covered misses available for explanation under the applicable grants.

A Schema consumes the declared HyperView. Anyone entitled to that input can
choose another Schema independently. If a new rule needs a fact the gathering
never established, it has exposed a new question. Gather again or leave it open.
A resolver that secretly reads a store would break this promise.

**HyperSchema : HyperView :: Schema : View.** The programs can have different
authors and release schedules. The data connects them. An independently
checkable composition binds the resolver's input to the exact output of the
gathering it cites. A list of winning values alone loses that connection.

## Motion is a choice at each stage

Every evaluation uses fixed inputs. Following something means selecting
successive pins and evaluating again. A pinned program can follow changing
data. A changing program can revisit frozen data. Pin the effective time too
when the question depends on time.

| Gathering | Resolution | What a reader gets |
|---|---|---|
| Once | Once | A point-in-time JSON report with a reproducible origin |
| Follow | Once | A month-end report cut from a continuously maintained HyperView |
| Once | Follow | Yesterday's evidence reinterpreted as the policy evolves |
| Follow | Follow | A live decision that can change when either evidence or policy changes |

A JSON file serializes a View. The recipe and evidence allow reproduction.
Byte-identical JSON also needs a fixed rendering convention. A live reader
can ask for the exact inputs behind any retained revision. The pinned inputs
may include observations of several sources at different times. That choice
does not establish a simultaneous snapshot of the world.

## Give the gathering a home

**Bind a HyperSchema to a container and give the result a name others can
follow.** A container has a stable identity, a scope, an effective configuration
and a history of revisions. It can hold original authored deltas, maintain a
derived HyperView, or do both with their origins distinguished. A container
can also offer particular resolved Views. A single instance can host many
containers. One container can move between hosts while readers continue to
name the same history, provided they can verify continuity.

There are three useful things to hand someone.

- A **program pin** lets them perform the same gathering on their own sources.
- A **container revision** lets them refer to one particular gathering.
- A **subscription** asks their container to follow that producer under
  a chosen policy. Two subscribers may legitimately select different revisions.

Deltas remain the common authored material. A claim, mapping, program,
configuration proposal, adoption or publication can travel as an attributable
assertion. A calculation need not write anything. Publishing a derived result
is a new act. It preserves the original claims' identities and names who
made the derivation. Ten copies of one claim still have one authoring act.

## Federation is always container-to-container

Every federated exchange has an offering container and a receiving container.
The same rule applies across a process boundary, across the world or inside
one instance. A file can carry an exchange across time. A service or a peer
can host it. Each end still answers for its own choices. Even a personal
offline fork can have a local container as its receiving end.

```text
Engineering ─┐                                ┌─► Dashboard
Support ─────┼─► Release evidence ─────────────┤
Catalog ─────┘                                └─► Audit
```

Every name in the diagram is a container. Every arrow is a separately
governed exchange. Release evidence follows three inputs. Dashboard and
Audit follow Release evidence and apply their own Schemas. Audit can
maintain a further HyperView joining those claims to incident reports
and offer it to a fourth lab. The original three producers need no new
vocabulary or code.

The sender decides what may leave, for which recipient and use. The receiver
decides what to admit, whose coverage to rely on and which derivations to
accept. Neither decision grants onward disclosure. The exchange identifies
the scope, revision, offered relations, evidence and limits of the claim.
A reader can distinguish a producer's attestation from an independently
reproduced calculation. Repeating a computation needs sufficient evidence
and independent authority choices. An Answer alone can be useful too.

A downstream program can use a published relation as a typed input. To
serve indexed questions over it, the receiving container needs to state
what it indexes and what it can establish about completeness. An index of
release claims can answer for those claims. It gains no authority to
answer for everything Engineering holds.

## Inheritance and trust are configuration

Three relationships can vary independently. A child may be nested in a
parent's scope, take configuration from it, or subscribe to its data.
Make each relationship explicit. An organizational chart cannot tell us
which withdrawals bind, who may sign a change, or what another lab may see.

A configuration is itself a **static View**. For any one operation there
is an answer to “which configuration was in force?” Its inputs can be
ordinary deltas gathered by a HyperSchema and resolved by a Schema.
Those inputs can arrive from another container that is itself following
an upstream source. A configuration can stay fixed for years or change
on the next authorized adoption.

| Choice | Examples of what the configuration can decide |
|---|---|
| Membership | Local assertions, named child sets, their union or intersection, exclusions by assertion identity |
| Inheritance | Which parent rules are mandatory, which are defaults, where a local choice can override, how to handle conflicting parents |
| Trust | Who can change configuration, who can speak for a purpose, which corrections count, whose coverage and head observations the reader accepts |
| Federation | Which containers to follow, what may cross each boundary and what may be retained or shared onward |
| Time | Which revisions to pin or follow, how fresh a current reading must be, when a grant must be checked again |

The authority to use a source bounds every such choice. A query can narrow
authorized data. It cannot grant access. A mandatory parent restriction
survives a child's override. If a required rule cannot be established,
the child cannot silently continue with a more permissive one. A recipient
may fork policy within its own authority and give the fork its own name.

### Who configures the configuration?

Start with an independently accepted decision naming the initial authority,
configuration and rule for changing them. Keep that small decision visible.
Suppose Release currently uses configuration C7.

1. A Governance container publishes a new grant and a proposal to change
   the release policy. Release gathers those deltas under its existing
   authority. A pinned resolver produces candidate configuration C8.
2. Check the transition under the rule in force at C7 and the applicable
   external constraints. A new signer listed only in C8 cannot approve C8.
   Resolve competing successors by the accepted policy or report the
   conflict. Arrival order confers no authority.
3. Record the adoption with its predecessor and evidence. Take a new
   reading under C8, binding each dependent choice together. Never
   present an old result under a new configuration by relabeling it.

The governing decision for a revision must be grounded independently of
the result it governs. A configuration change can alter the next gathering,
including how future configuration is gathered. It cannot retroactively
justify itself. Follow changes in inherited policy as real dependencies.
A cached grant needs rechecking before use when that authority requires it.
If current permission cannot be established, stop serving the affected data.
A pinned revision keeps its historical meaning even if it can no longer be
retrieved or disclosed.

## A withdrawal in a sandbox

Take the [two tools](../../vectors/alg2/two-tools.md). Engineering says
`ship`. Support says `block`. Two mappings make their different fields
comparable. A curator withdraws the Support mapping. Now add the
[hypothetical scopes](scopes-and-views.md). The withdrawal lives in Sandbox.
The workspace includes both Release and Sandbox.

| Configuration and evidence | HyperView for the release | Prefer Engineering | Any block vetoes |
|---|---|---|---|
| Release alone, corrections local | ship and block | ship | block |
| Workspace including Sandbox | ship | ship | ship |
| Release inherits an authorized correction source that includes the withdrawal | ship | ship | ship |
| Required correction answer unavailable | Incomplete gathering | No View | No View |

The middle two readings agree for different reasons. The first broadens
membership. The second changes which corrections bind. Each requires its
own authority and coverage. If revealing even the effect of a private
withdrawal is forbidden, the parent cannot use that channel to convey it.

Now freeze the first row and switch Schemas. The same evidence supports
two answers offline. Freeze the veto Schema and move from the first row
to the third. The answer changes without either tool changing a claim.
Freeze the Engineering preference instead and the answer stays put while
the disagreement disappears. A subscriber tracking support needs that update.

Go back from the workspace to Release alone. The broader run could skip
Support's pointers because its mapping had already fallen. The narrower
run may need to fetch **more**. Filtering the workspace's final rows cannot
reconstruct the missing evidence. A cached empty answer from the workspace
cannot certify absence inside Release either.

## Let the network do useful work once

The first lab to gather release evidence can keep an index keyed by
release. The next hundred readers can share that work, subject to their
grants. One can keep a local copy for disconnected use. Another can host
an index by incident. A third can follow only the revisions relevant to
one project. This is how caching and indexing can spread horizontally
through the same act as sharing a useful interpretation.

The hard part is finding out when a stored answer has stopped being right.
A new withdrawal can match yesterday's empty lookup. A new mapping can
create a question nobody asked yesterday. A clock crossing can change a
result while every source stays still. A policy change can remove the
right to use a perfectly accurate cache.

**Every revision presented as complete must agree with a fresh static
evaluation at the same pinned inputs and observation level.** Preserve
the promised evidence, order, multiplicity and refusal behavior. Share
physical work wherever that equality and the access rules hold. Charge
indexed work to the affected keys and dependencies, including misses.
Require explicit permission for work over a whole scope.

A subscriber may lag. Name the revision it has, the heads it has observed
and any gap between them. When inputs and policies settle, delivery resumes
and all dependencies can be satisfied, followers making the same choices
should converge on the same observation. During a partition distinguish
a historical result from a current one. A missing update cannot establish
that nothing changed. Coalescing updates can recover the final state while
losing the history between endpoints.

## What would convince us?

Give a new lab an authorized subscription to Release evidence. Have them
freeze a report, change the Schema offline, then host a new gathering for
another container. Move one end across the network. Disconnect it. While
it is away, withdraw a mapping and change an inherited grant. Reconnect
with repeated and out-of-order deliveries. Ask the lab to explain a changed
decision, an unchanged one that lost support, and a question it can no
longer answer. Compare each retained result with a fresh run. Let the lab
write and sign a mapping of its own without asking the original authors
to change either tool.

[Unit 4](status.md#unit-4-exit-decision) established offline verification
and two kinds of fork in the private TypeScript witness. The proposed
container, live configuration and subscription behavior still needs
contracts, examples and independent implementation evidence. First settle
how containers name revisions, prove inherited authority, expose a reusable
HyperView and recover after a gap. Keep those decisions answerable to
the report a reader can actually take home.
