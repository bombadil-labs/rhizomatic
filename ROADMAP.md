# Roadmap

**Can a stranger rebuild a lab’s history from its public feed, then
change one interpretation and publish their own?** Our next milestone is
local writing and independent reconstruction over AT Protocol.

## Current state

The [specification](spec/alg2/README.md) covers chapters 01–22.
Generation 2 has one TypeScript implementation. The opt-in npm alpha
`rhizomatic@next` lets readers try the [package guide](typescript/README.md)
without a checkout. The profile name `preview.1` identifies bytes.
The [preview criteria](#what-earns-a-preview) still apply.

| Work | Evidence and remaining limits |
|---|---|
| Signed exchange | [Portable claim cases](vectors/alg2/claim.md) exercise author proofs and exact bytes. |
| AT Protocol | [The carrier](https://github.com/bombadil-labs/rhizomatic-atp/tree/1f8220b5a371968e667a0024a95288c264df739c/gen2) can publish a signed claim and pull one signer’s listed claims. Completeness and changes of binding remain open. |
| Evaluation | The implementation runs the 15 instructions, seven indexes and six reducers with [resource limits](typescript/README.md#execution-limits). |
| Explanation and replay | [Offline forks](typescript/trials/handoff/README.md) show how to compare support and change a rule. |
| Local use | [Author, publish and run](typescript/README.md) over named SQLite containers. Independent handoffs and live subscriptions remain open. |

Read the [design decisions](docs/alg2/DECISIONS.md), the
[container proposal](docs/alg2/containers.md) and the [vision](VISION.md)
for the reasoning behind the experiments.

## Local-first federation

Each lab will write to its own local store, sign its own work and publish
through its own AT repository. The coordinator will do the same for its
own work and subscribe to the labs. Any reader can assemble a different
[HyperView](docs/alg2/containers.md) from the same evidence.

Our labs will publish research by default, including the existing history,
null results, disagreements, corrections and withdrawals. Preserve the
original review status. Publish a withdrawal as a new signed claim so the
earlier evidence stays readable. Keep the original signed clearance. For
both old and new batches, have the lab separately sign a public release
identifying the authorized history and index. Exclude credentials, unrelated
personal data and third-party material without permission.

1. **Rebuild one history offline.** Recover the signed claims and the
   application’s signed batches in revision order. If a batch withdraws
   a finding and adds its replacement, apply both together. Compare every
   revision against the source. Obtain the expected head independently
   of the records being checked.
2. **Carry the history over AT.** Deliver the batch boundaries as well as
   the members. Test a missing withdrawal, interrupted delivery, duplicates,
   a fork and a restart. Resume from verified progress. After an incomplete refresh, offer
   the last complete view only as a historical answer.
   See [the pilot design](docs/alg2/atproto.md#pilot-design).
3. **Rebuild the shared store alongside the original.** Start empty. Check
   every participant’s revision history, standing claims, withdrawal targets
   and links. Run cross-container queries at the same pins. A difference
   blocks the switch, even if the counts match.
4. **Move writing one lab at a time.** The DigitalOcean store remains
   the sole writer for each container until the comparison passes. Pause that
   writer, catch up to its final revision and verify it before enabling
   the local writer. Test offline work and reconnection. The shared service
   then follows that lab as a subscriber.
5. **Close the loop.** Have two labs subscribe to each other and name the
   snapshot used from each feed. Give an independent reader the public
   feeds, schema choices and trust inputs.
   Can they explain a correction, fork a rule and share their reading
   without access to the original store?

Keep publication and intake in consumer applications. Keep the algebra
and store independent of lab vocabulary, hosting and release decisions.

## Field trials

Start with [the first application](typescript/README.md#a-first-application)
and the [offline fork](typescript/trials/handoff/README.md#three-commands).
Give another reader the instructions and disposable keys. Can they change
a threshold, explain the first difference and tell an empty answer from
a missing observation? Record what they can reuse unaided on a return visit.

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
   an empty answer. Once authorized, repeat over AT with the same inputs and compare.
   See [the container proposal](docs/alg2/containers.md).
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

Retain the shared store as a baseline with a separate top-level container
for each participant, including the coordinator. Each participant can read every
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
