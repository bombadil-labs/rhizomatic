# Rhizomatic

**Share evidence. Change the rules. See why an answer changed.**

Rhizomatic is a portable format for claims, relationships and the programs
that read them. Two people can work from the same evidence, reach different
conclusions and trace the difference to a particular input or decision.

[Interactive example](https://bombadil-labs.github.io/rhizomatic/) ·
[TypeScript guide](typescript/README.md) · [Specification and vectors](spec/alg2/README.md) ·
[Vision](VISION.md) · [Roadmap](ROADMAP.md)

## One measurement, two readings

A test took 1,000 milliseconds. Another tool set a budget of 0.8 seconds.
A curator published two links saying the budget applies to that test.
Later the curator withdrew one link.

| Rule for raising an alert | Both links stand | One withdrawn |
|---|---|---|
| One link suffices | Alert | Alert |
| Require two links | Alert | No alert |

The measurement still exceeds the budget. Only the support for applying
it changed. Both links came from the same curator, so counting them tells
you nothing about independent agreement. And if you cannot check the
withdrawal history, neither rule has enough evidence to decide.

## Try it offline

Use Node.js 24 and npm in a fresh checkout. From the repository root, install
the runtime dependency and run the [worked example](typescript/trials/handoff/README.md).

```sh
npm --prefix "$PWD/typescript" ci --ignore-scripts --omit=dev
node typescript/trials/handoff/fork.ts --run-two --with-start
```

Look for `VERIFIED` under **Check One**. The second reader then runs Two
using the evidence in the same file. No server, account or new signature
is needed. The example uses synthetic evidence and explicit trust choices.

## How the parts fit

- A **delta** records an assertion. Its pointers can connect it to other
  assertions. Corrections add evidence and keep earlier versions addressable.
- A **container** gives a collection of assertions a name and revisions.
  The same assertion can belong to several containers.
- A **program** specifies how a reader gathers and interprets evidence.
  Pinning it fixes the exact version. A second reader can change one rule
  while keeping the rest.
- A **replay** lets a recipient check a run offline given the required
  material and their own choices about whom to trust.

The [two tools example](vectors/alg2/two-tools.md) shows how a third
author connects different vocabularies after both tools have shipped.

## Status

This is **generation 2**, profile `preview.1`. To try the TypeScript alpha
on Node.js 24, run `npm install rhizomatic@next` and follow the
[first application](typescript/README.md#a-first-application). Use disposable
data. APIs and formats may change. An [application pilot](ROADMAP.md#local-first-federation)
follows live feeds on one AT Protocol server. The package itself works
locally. See the [roadmap](ROADMAP.md#after-the-trial) for independent
implementations and the next federation trials.

The [generation 1 archive](https://github.com/bombadil-labs/rhizomatic/tree/alg1-final)
preserves earlier implementations, documentation and release history.
Generation 1 is retired. Its packages and bytes are incompatible with this
generation. There is no automatic migration.

[Contributing](AGENTS.md) · [Changes](CHANGELOG.md) ·
[MIT](LICENSE-MIT) or [Apache 2.0](LICENSE-APACHE)
