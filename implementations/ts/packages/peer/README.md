# @bombadil/rhizomatic-peer

The peer of Rhizomatic: the reactor, principals, peer admission, durable journals and the v0 HTTP binding.

Tier 3. It may import tiers 1 and 2: `@bombadil/rhizomatic-algebra` and `@bombadil/rhizomatic-store`.

## Install

```
npm install @bombadil/rhizomatic-peer@next
```

The packages of this repository have one version. Install them at the same version.

## Entry points

| Import | What it holds |
|---|---|
| `@bombadil/rhizomatic-peer` | The public names of the tier. A browser can load this entry. |
| `@bombadil/rhizomatic-peer/internal` | Names for the other packages of this repository. They can change in any release. |
| `@bombadil/rhizomatic-peer/node` | The Node bindings: `FileDurablePeerStore`. |
| `@bombadil/rhizomatic-peer/node/http` | The v0 HTTP binding for Node: `offerFor`, `pullFromUrl` and `servePeer`. |
| `@bombadil/rhizomatic-peer/package.json` | The manifest. |

The aggregate, [`@bombadil/rhizomatic`](https://github.com/bombadil-labs/rhizomatic/tree/main/implementations/ts), publishes the public names of the five tier packages in one install.
[SPEC-19](https://github.com/bombadil-labs/rhizomatic/blob/main/spec/19-packages.PROPOSAL.md) defines the tiers and what each tier may import.

## License

Dual-licensed under either of [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
