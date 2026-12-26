# Can a sandbox withdrawal change a release decision?

**Design example.**
The nested scopes and the policies below are hypothetical.
See [A report you can subscribe to](containers.md) for the broader vision.
No format change or store design has been agreed.

## One example, two independent choices

Use the [two tools](../../vectors/alg2/two-tools.md) and hold
their revisions fixed. Engineering says `ship` in assertion e.
Support says `block` in s. Curator J's mappings m and n make
those two different fields comparable. At catalog revision 02,
J's signed withdrawal w suppresses n. Connect then skips
the request for s's pointers. It reports only `ship`.

Now imagine the catalog at that **same revision** has
a workspace with two child scopes, Release and Sandbox. Release
includes m and n. Only Sandbox contains w directly. The
workspace includes both children. Keep the rule for accepting
withdrawals fixed. In the first two rows assume complete
answers within each scope, including correction lookups.

Choose one of two readers. The first uses Engineering's
verdict when present and otherwise uses Support's. The
second lets any block veto shipping. On these inputs both
leave a decision empty when there are no claims.

| Catalog in scope | Claims after correction | Prefer Engineering | Block veto |
|---|---|---|---|
| Release alone | ship via m and e, block via n and s | ship | block |
| Whole workspace | ship via m and e | ship | ship |
| Release, missing the required incoming answer about n | Incomplete | No decision possible | No decision possible |

Read across the first row. Both readers can use the same
claims and disagree offline. Read down the last column.
Changing only the scope can change the verdict. The reader who prefers
Engineering sees the same verdict and loses sight of
the disagreement. A person allowed to see only Release should
learn nothing about w from that read.

**The surprising cost of narrowing.** The workspace run
never fetched s's pointers. Removing w from the delivered
file cannot supply them. Release needs its own catalog
coverage, including a complete answer about withdrawals
of n. Restoring n to the dictionary also creates demand
for previously skipped tool evidence. Unchanged tool
answers can be reused when the exact questions, permissions
and evidence still match. The actual [Window case](../../vectors/alg2/replay.md#60-which-read-uses-the-narrower-scope)
shows why matching row bytes alone cannot establish this.

## Which parts survived?

- A **container** used to admit [membership by a query](https://github.com/bombadil-labs/rhizomatic/blob/86a8440f/spec/02-operators.ERRATA.md#L101).
  Given authorized membership rows keyed by assertion Ref,
  alg 2 can combine them with union and [present or absent
  matches](../../spec/alg2/07-relations.md#3-test-pair-or-require-uniqueness).
  An exclusion must act on the eligible corrections too.
  Filtering a final verdict cannot undo a suppression.
- A **peer** had [its own governing key and admission history](https://github.com/bombadil-labs/rhizomatic/blob/alg1-final/spec/06-peer-admission.PROPOSAL.md#1-peer-boundary-and-greenfield-scope).
  Treating every folder as a new authority would make a
  change of membership a change of governance. I would
  keep those choices independent.
  Today [source bindings](../../spec/alg2/04-coverage.md#1-what-the-caller-fixes)
  can narrow a child's access. A membership assertion alone
  grants no access. Passing a broader result as an argument
  also requires permission. Narrowing the child's slot
  cannot redact that argument.
- A [HyperSchema](https://github.com/bombadil-labs/rhizomatic/blob/alg1-final/spec/03-schema.md#2-hyperschema)
  gathered relevant claims into a [HyperView](https://github.com/bombadil-labs/rhizomatic/blob/alg1-final/spec/03-schema.md#4-hyperview).
  A separately chosen [Schema](https://github.com/bombadil-labs/rhizomatic/blob/alg1-final/spec/05-resolution.md#2-the-resolve-boundary)
  resolved them to a View. We can express those two jobs
  as pinned programs linked by typed relations. The first
  defines what qualifies, including the correction policy.
  The second resolves the remaining disagreement. Changing
  which withdrawals count reopens the first job.
- [Candidates](../../spec/alg2/10-observations.md#1-four-questions-about-one-run)
  can carry the competing rows a program designates. They
  do not automatically carry all provenance. Keep links to
  the Basis and the evidence needed to verify the gathering
  program. A recipient needs to check that the rows supplied
  to a resolver are exactly the ones that program produced.
  The offline exercise demonstrates forks. It leaves the reusable
  HyperView interface and its authoring tools open.

## Open design questions

1. **Which withdrawals can cross a scope boundary?** My
   recommendation is to keep w local by default. Where a
   lab needs a withdrawal to bind all children, give each
   affected read an explicit, authorized correction source.
   For a mandatory parent rule, require a complete answer
   or stop. Decide whether [revoking a grant](https://github.com/bombadil-labs/rhizomatic/blob/86a8440f/spec/02-operators.ERRATA.md#L307)
   must bind the next live read. Historical Replay keeps
   its original inputs.
2. **What should someone be able to publish independently?**
   I would let a reader name the gathering program and its
   evidence once, then exchange independent resolvers against
   its declared output. Try that with existing programs before
   deciding whether a portable HyperView needs its own format.
   Include an author who creates a mapping and signs it, and
   another who changes only the resolver.
