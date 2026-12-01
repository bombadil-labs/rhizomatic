# @bombadil/rhizomatic-store

The store of Rhizomatic: the store interface, the memory reference store, packs and the store conformance runner.

Tier 2. It may import tier 1: `@bombadil/rhizomatic-algebra`.

## Install

```
npm install @bombadil/rhizomatic-store@next
```

The packages of this repository have one version. Install them at the same version.

## Entry points

| Import | What it holds |
|---|---|
| `@bombadil/rhizomatic-store` | The public names of the tier. |
| `@bombadil/rhizomatic-store/internal` | Names for the other packages of this repository. They can change in any release. |
| `@bombadil/rhizomatic-store/driver` | Names for `@bombadil/rhizomatic-store-sqlite` only. They can change in any release. |
| `@bombadil/rhizomatic-store/package.json` | The manifest. |

The aggregate, [`@bombadil/rhizomatic`](https://github.com/bombadil-labs/rhizomatic/tree/main/implementations/ts), publishes the public names of the five tier packages in one install.
[SPEC-19](https://github.com/bombadil-labs/rhizomatic/blob/main/spec/19-packages.PROPOSAL.md) defines the tiers and what each tier may import.

## License

Dual-licensed under either of [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
