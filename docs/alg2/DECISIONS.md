# Design decisions

[Roadmap](../../ROADMAP.md) · [Specification](../../spec/alg2/README.md) ·
[Working agreement](../../AGENTS.md)

These decisions guide this implementation. The numbered chapters and
their vectors define portable behavior. Keep superseded choices in Git.

## Algebra and composition

**Agreed direction, 26 December 2026.** Keep one program language. A HyperSchema gathers
evidence into a HyperView. A Schema interprets that gathering to produce a
View. An application can enforce the separation by giving the Schema only
the HyperView and declared parameters, with no source slots. For example,
a GraphQL application could generate its public types from the Schema and
resolve fields from the same pinned HyperView. The application owns that
interface. See [the container vision](containers.md).

**Containers, 26 December 2026.** Coherence is local. A container is a
named scope of deltas maintained over time. Its infrastructure governs
persistence, availability and access. Applications can rely on the
bindings adopted there. Another container can consume the normalized
output or establish its own bindings over authorized upstream evidence.

At a fixed revision, the membership can be understood as a HyperView.
A user can pick members directly, as in Favorites, or define a rule.
Neither requires writing a custom HyperSchema. Even “all deltas” ranges
over the evidence available to that reader. Keep identity, membership,
physical copies and permission to read distinct. The local store already
shares bodies across containers while tracking membership separately.

**Pluralism and optionality at every step, 26 December 2026.** A local
choice can settle a question for one reader while others continue from
the same point in different ways. Treat a mapping as an operation whose
output can feed further operations. Let people name, share and reuse
intermediate representations and publish alternative mappings alongside
one another. Keep the choices behind a result identifiable so another
reader with access to the inputs can revisit them.

Distinguish what can run, what a transformation preserves, why someone
chose it and what happened when they ran it. Each application can decide
which evidence it requires. A requirement for one use need not rule out
exploring the same mapping for another.

**Reinterpretation, 26 December 2026.** Keep the assumptions behind a
reading open to inspection, including the rules that decide which
alternatives a reader sees. A reader can adopt some choices, leave others
open and pass the work on. Before adding a primitive, ask whether readers
need it to agree on the computation or can publish the choice themselves.
See [the design argument and proposed test](../../VISION.md).

**Roadmap questions.** These are experiments to consider when a consumer
needs them. They add no instruction, format requirement or scheduled slice.

- **[Fork an intermediate choice](../../VISION.md#a-fork-in-the-middle).**
  Can a second curator change the order of the prints, reuse the layout
  program and reproduce the original exhibition? Can they identify which
  information is missing from a partial handoff?
- **Can every membership be represented losslessly?** Try direct selection
  and two subscriptions offering the same delta. When one source drops it,
  compare following its current offer, retaining everything ever received
  and following the union of both offers. Check whether a specialized store
  can reproduce the promised membership, history and reasons from retained
  inputs. A list of members alone cannot say who selected them or how they
  arrived. The current store has additive revisions only.
- **Choose programs in stages.** Let one run propose compatible programs
  and mappings. Have the application assemble, check, authorize and pin the
  whole [call graph](../../spec/alg2/09-programs.md) before the next run.
  Can another reader reproduce both the selection and the resulting call?
  A matching type alone establishes neither meaning nor permission.
- **Expose finer program structure.** [Today](../../spec/alg2/22-program-assertions.md)
  each declaration is an assertion. Try representing nested expressions
  as linked assertions outside the evaluator. Rebuild [One and Two](../../vectors/alg2/handoff.md)
  byte for byte, preserve authorship and distinct uses of shared syntax,
  and measure the cost to sign, index and revise them. A small in-memory
  trial shared 191 expression occurrences in One across 80 distinct
  subtrees. Two needed two new subtrees. This tested syntax sharing only.
- **Choose what a read must preserve.** Compare an optimized run with a
  fresh run at the promised [observation level](../../spec/alg2/10-observations.md),
  including refusals. A [Basis](../../spec/alg2/14-basis.md) can reconstruct
  dependencies given the pinned programs. Offline Replay also needs the
  original evidence, including coverage for empty reads. Keep the source
  and state which observations remain recoverable after optimization.
- **Test whether a gathering suffices.** Fix the reader's other inputs.
  If two histories give the same HyperView but require different answers,
  no resolver over that HyperView alone can work. For example, two links
  from one key and two links from different keys defeat a resolver that
  needs two signers when the gathering keeps only the link count. Look for
  such pairs before reusing a materialization or narrowing a disclosure.
  Passing a sample leaves the general case and expressibility open.

## Implementation boundaries

**Library direction, 26 December 2026.** Organize the private package
around what a caller needs to learn. These are responsibilities. The
[package guide](../../typescript/README.md) lists today's imports.

- The algebra defines deltas, values, programs and deterministic evaluation.
- The store owns persistence, membership, revisions and indexed reads.
- Federation handles exchange and synchronization between participants.
- Explanation reconstructs dependencies and supports offline replay.
- Epistemic telemetry compares observations and changes in support.

Keep explanation and telemetry optional for callers seeking an answer.
Evidence checks, authorization and resource limits apply at every level.
Applications choose what to record, retain and monitor. The CLI is one
such application. Preserve a single implementation of each shared rule.

- A container revision fixes additive membership. SQLite stores assertions,
  detached proofs and revisions. Programs can be represented as assertions.
  A result can travel as a file. Keep private keys and trust decisions
  outside the store. The file layout is private to this implementation.
- SQLite answers the seven indexes. The evaluator runs the operations.
  Batch an instruction's keys together and retain each key's evidence.
  Require bounded reads. Any future work inside the store must account for
  which questions were asked, including those with empty answers.
- Use an entity name for a continuing subject and a Ref for a particular
  assertion. Where a decision relies on an exact version, cite that version.
  A consumer can follow a name. A run fixes program versions by pin.
- Gather one assertion per declaration. Types and nested expressions remain
  encoded within their declarations. The gather program can reconstruct its
  own bytes. Readers still supply their own trust in the gather pin, assembly
  code, authors and coverage. Declaration assembly ignores validity times.
- Record syntax and lookup keys belong to authoring. They expand into
  existing instructions. Keep scan and keyed answers equivalent on the
  same eligible evidence, including negative answers. A record's claimed
  author alone cannot establish a signature.
- A consumer may provide limits at the boundary. Keep one limit per
  resource hazard. Keep branded handles where later public calls rely on a
  previous check. Protect shared constants and returned state reused across
  calls. Caller mutation must never change a later answer. Prefer plain
  read-only data elsewhere.

## Open constraints

The local store checks body and proof bytes on read. It assumes trusted
membership and index rows. There is one writer. A popular key can still
return many rows. Store and evaluator budgets apply separately. A shared
issuer and observer key pair is a local trust choice. Before relying on a
[remote negative answer](https://github.com/bombadil-labs/rhizomatic/issues/429), decide which authority can vouch for completeness
and how to detect an omitted correction.

Keep the [local carrier limitations](atproto.md#local-carrier-trial) in
view for federation. Check imported keyed programs before relying on that
combination. Larger questions about adoption, access and subscription
remain in the [container proposal](containers.md).
