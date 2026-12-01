# @bombadil/rhizomatic-algebra

The pure core of Rhizomatic: deltas, canonical encoding, terms, schemas, HyperViews and their evaluation.

Tier 1. It may import no other package of this repository. It has no host access.

## Install

```
npm install @bombadil/rhizomatic-algebra@next
```

The packages of this repository have one version. Install them at the same version.

## Entry points

| Import | What it holds |
|---|---|
| `@bombadil/rhizomatic-algebra` | The public names of the tier. |
| `@bombadil/rhizomatic-algebra/internal` | Names for the other packages of this repository. They can change in any release. |
| `@bombadil/rhizomatic-algebra/package.json` | The manifest. |

The aggregate, [`@bombadil/rhizomatic`](https://github.com/bombadil-labs/rhizomatic/tree/main/implementations/ts), publishes the public names of the five tier packages in one install.
[SPEC-19](https://github.com/bombadil-labs/rhizomatic/blob/main/spec/19-packages.PROPOSAL.md) defines the tiers and what each tier may import.

## License

Dual-licensed under either of [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
