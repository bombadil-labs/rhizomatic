# Working on Rhizomatic

Read the [roadmap](ROADMAP.md), [design decisions](docs/alg2/DECISIONS.md)
and the relevant [specification and vectors](spec/alg2/README.md). Work on
generation 2 only. The [archive](https://github.com/bombadil-labs/rhizomatic/tree/alg1-final)
preserves generation 1. ADLC remains suspended.

## Scope and review

Myk has asked Astra to drive direction, review assignments and merges.
Keep one agreed change in scope at a time. State the consumer, the behavior
it needs, a line budget and the evidence that would disprove the design.
Put the brief in the issue or PR. Report the net change in TypeScript
source, tests and docs in the PR and name what was merged or removed. A roadmap idea by itself
does not authorize implementation. Keep product integrations and lab
vocabularies in consumer repositories.

- Agree on design before building. The usual implementation assignment is
  Opus 5.6. Use a fresh independent reviewer per round, ordinarily Opus 5.5,
  with Fable and Neon available for focused work. Use a
  different model family for cleanup review. A builder never reviews
  their own change. Give the reviewer the pinned commit in a separate
  checkout, relevant spec and vectors, and the behavioral question.
- Record the reviewed head, reviewer, checks, limitations and any new
  counterexample. Resolve material findings and review the new head.
  Require green checks and independent review before merge.
- Record enduring decisions once. Replace superseded instructions, examples
  and roadmap entries in the same change. Use Git for history. Keep the
  [README](README.md) and [site](docs/index.html) short. The
  [package guide](typescript/README.md) owns executable examples.
- No package publication, account provisioning, live lab writes, real data
  export or credential requests without Myk's explicit authorization.
  Use synthetic fixtures and disposable keys. Preserve licenses and notices.
  Archive removal requires a separate inventory and review.

## What stays

Protect deterministic, explainable answers from evidence, safe stops on
hostile or huge input, independent reconstruction from spec and vectors,
and actual repeat use. Prefer measurable reductions in concepts and
maintenance cost to arbitrary line targets.

1. For new behavior, state the rule in the numbered chapters and derive
   portable examples independently before or alongside code. Compare
   canonical bytes where specified. Investigate disagreements at the
   contract first. Proposals are design material. The restricted
   corrections witness remains provisional.
2. TypeScript is the original witness. After the shareable preview,
   [Blood](https://blood-lang.org/) is the first independent witness.
   Rust follows Blood. Give each team an isolated export of the frozen
   specification, neutral runner protocol and vectors. Exclude all other
   implementations, their tests and implementation discussions.
3. Use the package exports as the trust boundary. Validate caller inputs,
   keep internals private and maintain limits per resource hazard. Avoid
   test-only APIs, exact instrumentation counts and constraints on incidental
   refusal order or object identity. Retain every order the spec requires.
4. Extend an existing owner before adding a module, fixture or test.
   Use shared helpers in `typescript/test/helpers/`. Keep source files
   below 2,000 lines. Comments explain an invariant, cost bound or required
   order. Cite the spec. Keep PR numbers and planning history out of code.
5. After four slices, spend the next one consolidating or removing. When deleting or moving
   tests, compare coverage at base and head, check that each vector's expected
   values remain asserted and use bounded mutation probes on the code they
   protect. The reviewer checks that evidence and adds probes.

## Local checks

Use Node.js 24. Before installing, confirm the absolute project directory,
package name (`rhizomatic`) and lockfile. Stop if the directory or file
is missing. Use an explicit absolute npm prefix. From the repository root
in a clean checkout, install once and run the relevant checks.

```sh
npm --prefix "$PWD/typescript" ci --ignore-scripts
npm --prefix "$PWD/typescript" run build
npm --prefix "$PWD/typescript" run typecheck
node --test typescript/test/connect.test.ts
```

Run targeted checks on the owner's machine. CI runs the build and
`npm --prefix "$PWD/typescript" run check`. The separate
[disposable PDS trial](typescript/trials/pds/README.md) has its own setup.

Run only one heavy build at a time. Never synthesize machine load. Bound
probes by input size, time, memory and at most four test workers. Cross
limits with the smallest example. Make progress faults fire once and
restore from a saved copy. Never discard another person's uncommitted work.
