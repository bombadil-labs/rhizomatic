# Unit 0B · Which corrections count?

Design proposal for alg 2. This unit defines one finite operation and its distinguishing cases.
It replaces the assumption that a correction must itself match the question to affect the answer.

**Example.** Ada lists a finding. Bo lists another. Ada issues one statement challenging both.
A reader can let Ada retract her own finding while preserving Bo's finding and displaying the dispute.
A query for findings must see the challenge even if the challenge has no finding label.

Fable agreed to the rule and checked all twelve original examples at `e3e40f6e`.
The [contract](../../spec/alg2/corrections.md) now includes the dispute-only cycle as well.
The [shared vectors](../../vectors/alg2/corrections.json) carry the expected results.
