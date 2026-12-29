# Roadmap

**Our next question is whether another reader can start in the middle of
someone else's work.** Can they find the decision that matters, change it
and reuse everything that still applies?

## Current state

The [specification](spec/alg2/README.md) covers chapters 01–22.
Generation 2 has one TypeScript implementation. The opt-in npm alpha
`rhizomatic@next` lets readers try the [package guide](typescript/README.md)
without a checkout. The profile name `preview.1` identifies bytes.
The [preview criteria](#what-earns-a-preview) still apply.

| Work | Evidence and remaining limits |
|---|---|
| Signed exchange | [Portable claim cases](vectors/alg2/claim.md) exercise author proofs and exact bytes. |
| AT Protocol | [Local trial](docs/alg2/atproto.md#local-carrier-trial) on a fixed service. Recovery under changing bindings is open. |
| Evaluation | The implementation runs the 15 instructions, seven indexes and six reducers with [resource limits](typescript/README.md#execution-limits). |
| Explanation and replay | [Offline forks](typescript/trials/handoff/README.md) show how to compare support and change a rule. |
| Local use | [Author, publish and run](typescript/README.md) over named SQLite containers. Independent handoffs and live subscriptions remain open. |

Read the [design decisions](docs/alg2/DECISIONS.md), the
[container proposal](docs/alg2/containers.md) and the [vision](VISION.md)
for the reasoning behind the experiments.

## Next lab session

Begin offline with disposable keys. The [first application](typescript/README.md#a-first-application)
uses `algebra` and `store` to write and withdraw a delta, apply two rules
and read an earlier revision. It adds `file` to exchange signed claims.
The packed installation test runs the example. A reader can choose
[what to retain](typescript/README.md#what-to-retain) before sharing a run.

Give a second reader the package guide and these tasks without coaching.

1. Change one threshold while keeping the measurement fixed. Reproduce
   the original answer and explain the first difference.
2. Try the [offline fork](typescript/trials/handoff/README.md#three-commands)
   from the checkout. Explain why one run gives an empty alert list and
   another cannot decide. Identify the missing observation.
3. Bring a new question back to a second session. Record the first point
   where the reader needed help and what they could reuse unaided.

The supplied fork tests a rule change someone else prepared. The first
field trial asks whether a reader can make that choice independently.

## Field trials

Try these with the TypeScript alpha and consumer code first.

1. **Follow a real question into a second session.** Can another person
   use an earlier construction, challenge its assumptions and publish a
   different result? Keep the original, any correction and the reason for
   the change. Distinguish a suggested connection from a run and a return
   visit from a guided demonstration.
2. **Try the same handoff in a creative domain.** In the
   [exhibition example](VISION.md#a-fork-in-the-middle), let
   another curator change the order of the prints. Try both a sufficient
   and an insufficient handoff. Can they discover the choice, replace it
   and see what else needs to change without help from the first curator?
3. **Carry the fork between containers.** Start with a file. Change one
   upstream mapping. Show which result needs another look and whether the
   old reading still replays offline. Distinguish missing evidence from
   an empty answer. Once authorized, repeat over AT with the same logical
   inputs and compare. See [the container proposal](docs/alg2/containers.md).
4. **Edit the editor.** In a [self-editing interface](VISION.md#the-editor-edits-itself),
   can a reader adopt someone else's keyboard improvement while keeping
   their own layout, action and permissions? Try recovering from a broken
   update. Keep rendering and authority checks in the application and host.

At each stop, name the first step that required the original author's
help. Was it finding the alternative, understanding it, obtaining evidence,
running it or explaining the difference? Use that answer to choose the
next change and the layer that owns it. An application can try a new
discovery rule without changing the evaluator.

## What earns a preview

Start with one local store and a separate top-level container for each
participant, including the coordinator. Each participant can read every
shared container and write only to their own. The same rule applies to
mappings and corrections. Before loading real inputs, test that the
application authenticates callers, refuses writes to another participant’s
container and leaves every revision unchanged on refusal.

- **Real lab inputs.** Use one export from each of three labs, cleared for
  all participants. Include at least two independently shaped native schemas,
  one real correction and one false match. Keep lab vocabularies outside
  the substrate.
- **Unaided stranger trial.** A reader uninvolved in design, build or review
  installs the packed package from public instructions, authors and withdraws
  an unseen mapping, and forks a received policy offline.
- **Parity and honesty.** File and AT must agree on identical logical inputs.
  Withheld evidence must never produce a false claim of completeness. Judge
  utility from actual return visits, not paper scores.
- **Preview boundaries.** Every signed claim binds generation 2 and profile
  `preview.1` with no alg 1 migration. Label the preview single-implementation.
  A move to `latest` requires separate approval from Myk.
- **Load-bearing principles.** Preserve
  [P1–P6](https://github.com/bombadil-labs/rhizomatic/blob/86a8440f/spec/00-overview.md#2-load-bearing-principles)
  and bounded access (P7), tested against the
  [fourteen challenges](spec/alg2/pressure-tests.md).

## After the trial

Give a stranger the packed package and public instructions. Use the
outcome to decide whether to publish a single-implementation preview.
An independent Rust team should receive a frozen specification, shared
vectors and a neutral runner protocol. Keep TypeScript internals and
historical derivations out of that packet.
