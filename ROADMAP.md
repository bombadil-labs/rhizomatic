# Roadmap

**Can a stranger rebuild a lab’s history from its public feed, then
change one interpretation and publish their own?** The pilot now reconstructs
signed histories over AT Protocol. The next test is an independent
reader’s interpretation.

## Current state

The [specification](spec/alg2/README.md) covers chapters 01–22.
Generation 2 has one TypeScript implementation. The opt-in npm alpha
`rhizomatic@next` lets readers try the [package guide](typescript/README.md)
without a checkout. The profile name `preview.1` identifies bytes.
The [preview criteria](#what-earns-a-preview) still apply.

| Work | Evidence and remaining limits |
|---|---|
| Signed exchange | [Portable claim cases](vectors/alg2/claim.md) exercise author proofs and exact bytes. |
| AT Protocol | [The carrier](https://github.com/bombadil-labs/rhizomatic-atp/tree/d897168a25be68b4796f9e84acfbfd9bab681f41/gen2) can publish a signed claim and resume a pull of one signer’s listed claims. Completeness and changes of binding remain open. |
| Evaluation | The implementation runs the 15 instructions, seven indexes and six reducers with [resource limits](typescript/README.md#execution-limits). |
| Explanation and replay | [Offline forks](typescript/trials/handoff/README.md) show how to compare support and change a rule. |
| Local use | [Author, publish and run](typescript/README.md) over named SQLite containers. A separate application maintains a subscribed view. |

Read the [design decisions](docs/alg2/DECISIONS.md), the
[container proposal](docs/alg2/containers.md) and the [vision](VISION.md)
for the reasoning behind the experiments.

## Local-first federation

Seven labs and their coordinator have each published a signed history
in their own AT repository. They share a single personal data server
(PDS). A separate subscriber rebuilt all 79 original revisions using
public reads and trusted release references. The standing entries,
withdrawals and cross-container links matched the source. Two labs
also read each other’s releases without access to the original store.

The shared endpoint is now read-only. Each owner has a local writer.
One owner added two entries and separately signed the public release.
A stream event prompted the subscriber to verify the extension.
It also checks at startup, on reconnect and periodically.
The [pilot design](docs/alg2/atproto.md#pilot-design) describes what it
can verify. Independent administration and verified repository inventories
remain open.

Publish research by default, including nulls, corrections and disagreements.
Publish a withdrawal as a new signed claim.
Retain the original clearance and review status. Keep credentials, unrelated
personal information and third-party material without permission out.

1. **Browse the public releases in Graft, the research application.** Find a claim, follow its
   references across labs and inspect its history at a named revision.
   Can a reader distinguish a withdrawal from a missing source and a
   recorded judgment from a rule they can run?
2. **Follow different histories.** Test a reader that pins one release
   while following another author’s extensions. Record the exact inputs
   to each [HyperView](docs/alg2/containers.md). Show what happens when a
   source falls behind or changes its binding.
3. **Fork a reading in a workbench.** Let an independent reader keep
   the evidence, replace a mapping or judgment, explain the first
   difference and share the new reading alongside the original.
4. **Compose schemas.** Try generating a GraphQL interface and an AT
   Lexicon from the same signed schema revision. Retain the mapping
   and show which distinctions each projection loses. Use these
   definitions in the [editor trial](#field-trials).
5. **Measure the work.** Track the costs of listing records, checking a
   signed extension and materializing a view separately. Test recovery
   across independently administered servers before generalizing.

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
After that preview, build the first independent witness in
[Blood](https://blood-lang.org/), then another in Rust. Give each team
only the frozen specification, shared vectors and a neutral runner
protocol. Keep prior implementations, tests and their design history
out of both packets. Start with canonical assertion bytes and refusals.
If the witnesses disagree, check the contract before changing either.
