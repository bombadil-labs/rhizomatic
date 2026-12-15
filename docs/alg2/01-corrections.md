# Unit 0B · Which corrections count?

Design proposal for alg 2. This unit defines one finite operation and its distinguishing cases.
It replaces the assumption that a correction must itself match the question to affect the answer.

**Example.** Ada lists a finding. Bo lists another. Ada issues one statement challenging both.
A reader can let Ada retract her own finding while preserving Bo's finding and displaying the dispute.
A query for findings must see the challenge even if the challenge has no finding label.

## Inputs

- A finite set D of candidate assertions and a finite set S of assertions eligible to supply evidence.
  Either can contain IDs absent from the other. Equal IDs name equal bodies.
  Both inputs share a declared snapshot, time and authorized scope. The caller selects S before this operation.
- For each reached target, the caller supplies the complete set of incoming correction edges within S,
  including a completed empty set when appropriate. An edge n → t requires an assertion n in S with a
  single pointer occurrence carrying both the role `negates` and the assertion reference to t.
  Repeated identical edges count once here. The signed body retains every occurrence.
- An explicit, bound decision for each reached edge, either allow suppression or retain as a dispute.
  The decision may depend on the immediate target. A prior step can compare verified signer identities.
  The operation has no implicit trust rule, clock, network access or authority lookup.

## Result and rule

Start at D. Follow incoming edges within S, including disputes, until every reached assertion has been examined.
Follow each reached assertion once. For a complete, acyclic graph, evaluate from the outermost corrections inward.

    suppressors(t) = { n | n → t, allow(n,t), standing(n) }
    disputes(t)    = { n | n → t, dispute(n,t), standing(n) }
    standing(t)    = suppressors(t) is empty
    survivors      = { t in D | standing(t) }

Return the survivors and, for each reached ID, both direct cause sets.
A dispute leaves its target standing unless another effective edge suppresses it.
A suppressed statement contributes neither suppression nor dispute. The rule applies again at every hop.
A second reader can use different decisions over the same evidence. No assertion is altered.

An omitted required edge set or missing decision yields `incomplete`. Never infer an empty set from omission.
A reachable cycle in the complete correction graph yields `cycle`. Check completeness first.
These outcomes carry no survivor list. Unrelated cycles outside the reached graph have no effect.
An interrupted read cannot claim completion. Encoding, validation of supplied identities, physical limits and
the proof of coverage belong to their own contracts.

## Distinguishing cases

Symbols are assertion IDs. Arrows are pointers of n, m or k as written. All edges allow suppression unless marked.
Unlisted incoming sets are explicitly complete and empty. All unlisted direct cause sets are empty.

| D | S | Edges or condition | Survivors | Direct causes |
|---|---|---|---|---|
| d | n | n → d | ∅ | d suppressed by n |
| d, n | d | n points to d but n is outside S | d, n | None |
| d | n, m | n → d, m → n | d | n suppressed by m |
| d | n, m, k | n → d, m → n, k → d | ∅ | n suppressed by m, d by k |
| d, e | n | n → d, n → e disputed | e | d suppressed by n, e disputed by n |
| d, e | n | n attests to d and negates e | d | e suppressed by n |
| d | n, m | n → d, m → n disputed | ∅ | d suppressed by n, n disputed by m |
| d | n, k | n → d twice, k → d | ∅ | d suppressed by n and k |
| d | ∅ | Complete empty evidence scope | d | None |
| d | unknown | Incoming set for d omitted | incomplete | No result |
| d | n | n → d with decision omitted | incomplete | No result |
| d | n, m | n → d, m → n, n → m | cycle | No result |

Removing k from the repeated-edge case preserves the empty answer and changes its explanation.
Filtering S to D before evaluation incorrectly revives d in the first case.
Every permutation of the supplied sets has the same result. Union applies to assertions.
A reader recomputes judgments after union whenever new evidence can affect a reached target.

Each step on the complete acyclic graph reduces the remaining path length.
An indexed evaluator can visit each reached assertion and edge once per pass using an explicit work list.
With expected constant-time lookups, work and space are linear in reached nodes and edges, before serialization.
Keep shared causes by ID. A copied explanation tree could grow exponentially.

This packet covers this document and its examples only. Exit when the operation gives the stated sets
and refusals unambiguously. The eventual TypeScript unit must carry these cases into shared vectors
before or alongside code. No alg 1 compatibility behavior, wire bytes or implementation changes here.
