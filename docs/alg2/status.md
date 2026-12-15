# Alg 2 decision record

## Roadmap

- Myk asked Astra to lead, Fable 5.2 to challenge each unit and Opus 5.5 to implement.
  Start with TypeScript. Give Rust the frozen spec and vectors after the shareable preview.
- Fable requested revisions to `fc157add`. The second draft `a9b64c4e` restored the principles, required forkable rules,
  moved the value test forward, added native AT references and isolated the provisional profile.
- Fable authorized agreement conditional on three exact changes. [The amended roadmap](../../ALG2.md)
  at `e2e18bad` applies all three. Require independent schemas, independent scoring with a release stop,
  and signature binding of generation and profile on every preview claim.
  The roadmap agreement covers no unit. The branch override in `44024eee` records Myk's process directions.
- First proposed unit is [0A](00-trial.md). No feature work has started.
- Myk specified [three intended account names](atproto.md) and separate stores via AT Protocol.
  Defer live setup until the bindings are ready. No domain or provisioning decision yet. Use disposable identities locally.

## Historical inputs

Keep the [archive](https://github.com/bombadil-labs/rhizomatic/tree/alg1-final) and outstanding
[algebra proposal](https://github.com/bombadil-labs/rhizomatic/pull/205),
[verification work](https://github.com/bombadil-labs/rhizomatic/pull/278) and
[erasure work](https://github.com/bombadil-labs/rhizomatic/pull/99) as evidence during inventory.
No alg 1 merges are planned.
