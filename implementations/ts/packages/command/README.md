# @bombadil/rhizomatic-command

The command tier of Rhizomatic: signed command descriptions, the command and materialization endpoints, and derivation.

Tier 4. It may import tiers 1, 2 and 3.

## Install

```
npm install @bombadil/rhizomatic-command@next
```

The packages of this repository have one version. Install them at the same version.

## Entry points

| Import | What it holds |
|---|---|
| `@bombadil/rhizomatic-command` | The public names of the tier. |
| `@bombadil/rhizomatic-command/package.json` | The manifest. |

The aggregate, [`@bombadil/rhizomatic`](https://github.com/bombadil-labs/rhizomatic/tree/main/implementations/ts), publishes the public names of the five tier packages in one install.
[SPEC-19](https://github.com/bombadil-labs/rhizomatic/blob/main/spec/19-packages.PROPOSAL.md) defines the tiers and what each tier may import.

## License

Dual-licensed under either of [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
