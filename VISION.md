# Every interpretation should remain available for reinterpretation

Rhizomatic lets people share how they reached an answer. The larger
ambition is to make a discarded approach available to the next reader.
This is a design argument. The [roadmap](ROADMAP.md) distinguishes
working capabilities from experiments.

Someone shares a calculation with six steps. You keep the first three,
replace the fourth, reuse the fifth and take the sixth somewhere the
author never imagined. Years later someone discovers a use for an
intermediate result both of you discarded. What would they need to find,
understand and try it?

**Coherence is local.** A community can settle on a vocabulary, a set of
trusted sources and a way to decide. Its members can rely on those choices.
Another community may want just the gathering, or one mapping, or the
reason an experiment failed. Every intermediate representation is a
potential starting point for someone else.

## Where an assumption hardens into a fact

Ask an agent to lay out a photo exhibition. It may arrange the prints
in the order the photographer took them. That works well for a travel
diary. Trouble starts when the next agent inherits “every exhibition
must follow chronological order” and has no way to see who needed that
rule or why. A growing collection of successful tests can reinforce
the assumption.

Imagine instead that the next reader can ask which question the rule
answered, who proposed it, which results depend on it, and what else was
tried. They can relax it for a different purpose and leave the original
calculation intact. The same protection matters when people hand off
work through summaries, specifications and software defaults.

**A question for every proposed primitive** is whether independent readers
need it to agree on what a computation did, or whether someone could
publish it as an interpretation others can adopt, revise or decline.
Keep the common ground small. Identity, deterministic evaluation, bounded
reads and explicit handling of missing evidence let readers establish
where they diverged. A different reading cannot grant itself access.

## What can we leave open?

Treat the choice of evidence, representation, vocabulary, mapping,
operation, selection rule and standard of judgment as things an author
can expose separately. A useful partial application might bind the
evidence and leave the judgment open. Another might bind an operation
and leave its input representation open. Share what has been fixed,
what remains to be supplied and which assumptions the next step needs.

In a staged computation one program might offer candidate mappings,
another rank them and a person select one. Someone else may fork just
the ranking rule. An application can check permissions and fix the
[programs and their calls](spec/alg2/09-programs.md) before each
run. Preserve enough to explain the selection as well as the answer.
This is a way to design applications around pinned runs. The evaluator
does not acquire arbitrary runtime calls. Working backwards from a
desired output to possible inputs would also require search.

**A mapping can itself be an operation.** A description may suggest it
fits. An implementation lets us try it. Evidence can show which
distinctions survive it. An author can explain why it was worth trying.
Keep those judgments separate. A mathematical argument may require
preservation of a particular relation. An artist may find its deliberate
destruction the interesting part.

## A fork in the middle

A curator selects one photograph from each roll of film, orders the
prints by date and uses a layout program to place them on the gallery
walls. A second curator wants to group the same prints by location.
Can they replace the ordering step and reuse the layout program?

First give them dated prints labeled by roll and frame. Two taken on the
same day could show opposite banks of one river or two different towns.
The dates alone cannot tell the curator which prints belong together.

Now include the photographer's location notes keyed by roll and frame.
Can the curator produce both layouts and find the first place they
differ? Check what the layout program assumes. It might space prints
evenly, or it might set the gap between prints from the elapsed time
between shots. Reordering the prints exposes that hidden dependency.

This gives “available” a practical limit. Keep references to choices
and state what a handoff supports. Where authorized, retain the
inputs or a way to reproduce them. Distinguish a discoverable idea
from a replayable run. No one has to store every possible branch.

## The editor edits itself

An early proof of concept was a web editor for HTML, CSS and JavaScript.
Saving published a new set of deltas. The author used the editor to
build the editor. When the author saved a change to its own interface,
the running editor updated in place.

Now imagine two people using it. You move the Save button. I improve
its keyboard behavior. Can you take my change, keep yours and publish
just the part you want to share? Can a third person use that button in
a different editor? The original demonstration showed the live editing
loop. These are the questions we want to try next.

**The interface is itself an interpretation.** A button has an identity.
Different people can publish deltas describing its placement, label,
accessible name, styling, shortcut, visibility and proposed action.
One person might contribute a translation across a whole application.
Another might change what Save does, from publishing immediately to
preparing a draft for review. A local rule decides which contributions
to adopt and how to handle disagreement.

In this model, a HyperSchema gathers the chosen data, schemas and interface
definitions into a HyperView. A program resolves them into a description
a local runtime can render. The editor can inspect and edit the definitions that
produced its own controls. Ask *why is Save disabled?* Trace the answer
to a rule and its inputs, see who supplied them and try another rule
alongside the first. Keep the choice of which updates to follow open
to inspection too.

### Publishing the pieces

Today's [AT Protocol collection](spec/alg2/17-at-records.md) carries
exact Rhizomatic objects. A body and its proof travel separately.
[Program declarations](spec/alg2/22-program-assertions.md) can themselves
be deltas. A subscriber still needs the application's vocabulary to
recognize a button or a finding.

We'd like applications to publish **versioned domain schemas** over AT
Protocol as well. Could one schema give rise to both a GraphQL interface
over a pinned HyperView and an AT Lexicon for sharing selected results?
An ordinary AT client could read the published domain records. A reader
with the mapping, program and authorized evidence could also reconstruct
the projection, change one step and publish a different reading.
Identify the exact versions used. A public result may omit private
inputs or distinctions needed to reproduce it.

For example, three applications publish findings, tasks and grants.
A fourth author connects their schemas to display progress on a grant.
Someone else keeps the joins and the display but changes which findings
count toward completion. When the task schema changes, a third party
could publish a mapping between versions. Each reader can keep the old
interpretation, try the mapping or follow a different one.

We envision [Loam](https://github.com/bombadil-labs/loam/tree/v2) hosting
these independently published models under local rules. A reader could
follow the data through a different interface, or keep the interface and
point it at another compatible source. The same choices extend to the
tools used to build those interfaces.

### What stays local

Adopting an interface grants **no authority**. A trusted runtime renders
controls, manages focus and transient state, and handles events. A button
can propose deltas. Signing, writing, opening private data or contacting
another service requires separate authority. The host checks current
permissions even if a local edit makes Save appear enabled.

Try editing Save with Save. Let another reader adopt the keyboard change
while declining a change to the action. Check what actually gets written,
which edits survive the next update and whether both readers can explain
the difference. Then publish a broken editor definition to a disposable
container. Can the reader recover a known working revision without using
the broken control or losing the draft?

## Discovery makes choices too

Two catalogs can hold the same alternatives and offer very different
futures to a reader. A search that shows only well-supported mappings
can hide every speculative one. Make the discovery rule inspectable
and replaceable too. Useful requests include these.

- Find the strongest evidence for a mapping, or the least explored
  representation. Revisit an abandoned branch when a new operation appears.
- Show where two readers with the same evidence diverge. Show where they
  agree for different reasons. Keep both readings independently usable.
- Find a similar impasse elsewhere. What change of representation made
  another operation possible? What did it cost?
- Seek a surprising or beautiful transformation. Let a person or a
  community supply that judgment and say what they valued.

Record enough about the scope and selection rule to distinguish an
alternative that was rejected from one the search never considered.
When coverage ends, say what remains unknown.

## How we could test the claim

Give comparable groups the same investigation. Let one use ordinary
shared documents, code and retrieval, and the other also use Rhizomatic.
After a handoff to fresh readers, invalidate a premise both groups
relied on. Keep time, evidence and access comparable. Decide in advance
how to judge which conclusions actually depended on the premise.

Measure how quickly readers identify affected work, how much valid work
they retain, whether they recover a discarded approach, and whether
someone can use an idea nobody in their group originated. Check for
missed dependencies and needless rework. Can two viable alternatives
remain usable across another handoff? Count the cost of recording and
finding the options too.

The hypothesis is that a group can recover from an individual reader's
premature commitment because the work still contains other ways forward.
One successful fork demonstrates a capability. Whether people come back
to use it, and whether it helps them change course, are open questions.
