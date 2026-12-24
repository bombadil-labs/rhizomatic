# rhizomatic-alg2

TypeScript witness and local SQLite store CLI for Rhizomatic alg 2. Requires Node 24 or later.

## Install

Install from a packed tarball inside your project directory:

```sh
npm install --ignore-scripts --omit=dev /path/to/rhizomatic-alg2-0.0.0.tgz
```

## Run

The installed command is `node_modules/.bin/rhizomatic` (or `npx rhizomatic`), and shipped programs live under `node_modules/rhizomatic-alg2/programs/`. Run `node_modules/.bin/rhizomatic --help` for subcommands and JSON shapes, or follow the "First session" section in `ALG2.md` in the repository root.

Public library entries are exported under `rhizomatic-alg2/{assertion,at,coverage,file,limits,program,replay,result,store,value}`.
