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

Ask an agent to connect music and narrative. It may look for a common
mathematical structure. That can yield an excellent solution. Trouble
starts when the next agent inherits “all mappings must preserve this
structure” and has no way to see who needed that property or why. A
growing collection of successful tests can reinforce the assumption.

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

Suppose a reader has measured eight emotions over the sections of a
story. They take the two most prevalent emotions and use their curves
to control a rendering. A second reader wants the two whose values
change most between adjacent sections. Keep the same measurements,
section boundaries and renderer. Publish both selection rules.

Give a third reader only the two original curves. Can they answer the
second question? Six flat curves could have been omitted, or one of
those six could have swung sharply while remaining rare. The same
handoff permits different answers. The reader needs the earlier curves
or sufficient evidence about their variation. Naming the selector alone
cannot recover the lost information.

Try again with the full gathering. Can the reader change the selector,
use the unchanged renderer, locate the first difference and reproduce
the original? Check what the renderer expects. It may take any two
curves, or it may assign meanings to their positions that only the
first rule supplies.

This gives “available” a practical limit. Keep references to choices
and state what a handoff supports. Where authorized, retain the
inputs or a way to reproduce them. Distinguish a discoverable idea
from a replayable run. No one has to store every possible branch.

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
