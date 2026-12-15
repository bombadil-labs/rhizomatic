# Alg 2 · Corrections

**Provisional subproblem.** [The full proposal](algebra.PROPOSAL.md#6-corrections-evidence-and-trust)
defines how to discover edges and apply policy before judging the admitted graph. The existing
witness exercises only the operation below.

This contract covers the finite correction operation. Inputs are already scoped by the caller.
The [shared cases](../../vectors/alg2/corrections.json) use symbolic IDs.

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
| d | n, m | Same edges, all disputed | cycle | No result |

Removing k from the repeated-edge case preserves the empty answer and changes its explanation.
Filtering S to D before evaluation incorrectly revives d in the first case.
Every permutation of the supplied sets has the same result. Union applies to assertions.
A reader recomputes judgments after union whenever new evidence can affect a reached target.

Each step on the complete acyclic graph reduces the remaining path length.
An indexed evaluator can visit each reached assertion and edge once per pass using an explicit work list.
With expected constant-time lookups, work and space are linear in reached nodes and edges, before serialization.
Keep shared causes by ID. A copied explanation tree could grow exponentially.

## Conformance input

The suite is a nonempty JSON array of named examples. Each example has an `input` and an `expected`.
All fixture strings match `[a-z][a-z0-9-]*`. This notation is confined to conformance tests.

- `candidates` and `evidence` are arrays representing D and S. Repetitions have no effect.
- `complete` lists the targets whose incoming edges the caller has supplied completely within S.
  Absence means omitted, even for a reached leaf without incoming pointers.
- `pointers` is a list of [source, role, kind, target] tuples. Only role `negates` and kind `ref`
  together refer to a correction. A `text` target cannot name an assertion. Ignore sources outside S.
- `decisions` lists [source, target, disposition] for ordered ID pairs. A disposition is `allow` or `dispute`.
  Repeated pairs agree by construction. Ignore decisions for edges outside the reached graph.

The runner compares the entire output as compact JSON encoded in UTF-8, with no whitespace or final newline.
For success use `["ok",survivors,causes]`. Survivors are distinct IDs in ascending ASCII order.
The causes array holds one [target, suppressors, disputes] tuple per reached ID, in ascending target order.
Both inner arrays contain distinct IDs in ascending ASCII order, even if one or both are empty.
For refusal use exactly `["incomplete"]` or `["cycle"]`. No assertion serialization is defined here.

The fixture adapter can scan supplied tuples to build indexes once. Indexed evaluation has the bound above.
Sorting for the runner is separate. Production code must never have to scan unrelated holdings for this operation.
