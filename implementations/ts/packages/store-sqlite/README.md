# @bombadil/rhizomatic-store-sqlite

The SQLite store of Rhizomatic. When a host imports it, it registers the `sqlite:` scheme of `openStore`.

Tier 2, a driver. It may import tiers 1 and 2: `@bombadil/rhizomatic-algebra` and `@bombadil/rhizomatic-store`.

## Install

```
npm install @bombadil/rhizomatic-store-sqlite@next better-sqlite3
```

`better-sqlite3` is an optional peer dependency. This package needs it to load.

The packages of this repository have one version. Install them at the same version.

## Entry points

| Import | What it holds |
|---|---|
| `@bombadil/rhizomatic-store-sqlite` | The SQLite store: `openSqliteStore`, `SQLITE_STORE_FORMAT` and their types. |
| `@bombadil/rhizomatic-store-sqlite/package.json` | The manifest. |

The aggregate, [`@bombadil/rhizomatic`](https://github.com/bombadil-labs/rhizomatic/tree/main/implementations/ts), publishes the public names of the five tier packages in one install.
[SPEC-19](https://github.com/bombadil-labs/rhizomatic/blob/main/spec/19-packages.PROPOSAL.md) defines the tiers and what each tier may import.

## License

Dual-licensed under either of [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
