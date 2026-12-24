# Rhizomatic with alg 2

**Can a stranger connect two tools after both have shipped, explain the
connection and revise it without changing either tool?**

Give readers the same freedom as authors. An author shares a signed assertion.
A reader shares the rules and mappings that turn evidence into a judgment. A
second reader checks that judgment offline, forks one rule and explains why
their answer differs.

When evidence changes, **epistemic telemetry** makes changes in support
observable even when the verdict stays fixed. If required evidence is missing,
every reader must refuse rather than guess.

## Try the offline handoff

Run [the seven commands](typescript/trials/handoff/README.md) with Node 24 and
one runtime dependency (`@noble/ed25519`), using the synthetic
[handoff fixtures](vectors/alg2/handoff.md):

```sh
npm --prefix "$PWD/typescript" ci --ignore-scripts --omit=dev
node typescript/trials/handoff/fork.ts --run-two --with-start
```

Measurement `O1` reports 1,000 ms against an 800 ms budget. After the
withdrawal, mapping `a` survives. Rule `One` keeps the alert; rule `Two`
requires two mappings and returns no verdict. Comparing against `Start`
exposes the lost witness, and removing the archive observation prevents
verification.

## First session

Run the CLI in a clean directory with disposable rehearsal keys (`--help` lists
all flags and JSON shapes). Keys stay outside SQLite in mode `0600`.

```sh
WORK=$(mktemp -d)
node typescript/src/cli.ts keys --out "$WORK/keys.json" > "$WORK/pub.json"
node -e '
  const fs = require("node:fs"), pub = JSON.parse(fs.readFileSync(process.argv[1], "utf8")).publicKeys;
  fs.writeFileSync(process.argv[2], JSON.stringify({
    store: "./lab.sqlite", keys: "./keys.json",
    containers: { eng: { source: "eng", boundary: "01" } },
    trust: { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
  }));
  fs.writeFileSync(process.argv[3], JSON.stringify([
    { author: "author", pointers: [{ role: "note", target: { kind: "text", value: "first" }, context: null }] },
  ]));
  fs.writeFileSync(process.argv[4], JSON.stringify({
    arguments: { ask: [{}] }, slots: { u: ["eng"] }, answers: ["catalog"], candidates: ["headers"], batch: true,
  }));
' "$WORK/pub.json" "$WORK/config.json" "$WORK/draft.json" "$WORK/input.json"
node typescript/src/cli.ts import --config "$WORK/config.json" --container eng --draft "$WORK/draft.json"
node typescript/src/cli.ts run --config "$WORK/config.json" --program vectors/alg2/census.cbor \
  --input "$WORK/input.json" --level replay --export "$WORK/run1.cbor"
node typescript/src/cli.ts verify --config "$WORK/config.json" --file "$WORK/run1.cbor"
node typescript/src/cli.ts explain --file "$WORK/run1.cbor" --output catalog --row 0
node typescript/src/cli.ts compare --before "$WORK/run1.cbor" --after "$WORK/run1.cbor" \
  --verdict catalog --support headers --unit "assertion Ref"
rm -rf "$WORK"
```

## Current state

Units 1 to 4 are done for the private TypeScript witness. The
consolidation pass is complete. The next unit is a local store, then Unit 5
lab use. See
[docs/alg2/DECISIONS.md](docs/alg2/DECISIONS.md) for active rulings.

| Unit | Status | What the reader can demonstrate |
|---|---|---|
| 0 · Meaning and contract | Accepted | Chapters 01–21, worked vectors and cross-chapter validation. |
| 1 · Signed claim exchange | Done (private TS) | Recover an exact signed claim after out-of-order delivery; tell author, co-signer, pending and invalid proofs apart. |
| 2 · AT Protocol carriage | Done locally | Recover the same claim and blobs over a disposable local PDS; observe server size, media, retry and repair limits. |
| 3 · Bounded evaluation | Done (private TS) | Run all 15 `preview.1` instructions, 6 reducers, correction rules and 7 indexes; refuse incomplete evidence. |
| 4 · Explain, compare, replay | Done (private TS) | Verify and fork One to Two and Connect to Loose offline; compare support in a declared unit. |
| Consolidation | Done | Slice docs and brief comments purged, one limit per hazard, 9 public modules, 498 exports. |
| 5 · Local store and AT pilot | Next | Reopen a local container across sessions, test with one lab, exchange container handoffs, then recover over AT. |
| 6 · Stranger preview | Planned | Unaided install, authoring and withdrawal of an unseen mapping, offline policy fork, then release decision. |
| 7 · Independent Rust witness | Planned | Clean-room build from frozen spec, vectors and neutral runner protocol alone. |

## What earns a preview

Our first users are Research, Engineering and MechInterp. Each lab gets its
own store via AT Protocol on a shared Bombadil Labs PDS once local stores and
bindings are ready and Myk authorizes setup.

- **Real lab inputs.** Use one cleared export from each lab and at least two
  independently shaped native schemas, with one real correction and one false
  match. Keep lab vocabularies outside the substrate.
- **Unaided stranger trial.** A reader uninvolved in design, build or review
  installs the packed package from public instructions, authors and withdraws
  an unseen mapping, and forks a received policy offline.
- **Parity and honesty.** File and AT must agree on identical logical inputs.
  Withheld evidence must never produce a false claim of completeness. Judge
  utility from actual return visits, not paper scores.
- **Preview boundaries.** Every signed claim binds generation 2 and profile
  `preview.1` with no alg 1 migration. Label the preview single-implementation;
  settle package names, dist-tag and publication with Myk before release.
- **Load-bearing principles.** Preserve
  [P1–P6](https://github.com/bombadil-labs/rhizomatic/blob/86a8440f/spec/00-overview.md#2-load-bearing-principles)
  and bounded access (P7), tested against the
  [fourteen challenges](spec/alg2/pressure-tests.md).

## Key documents

- **Normative specification:** [spec/alg2/README.md](spec/alg2/README.md)
  (chapters 01–21 and [algebra.PROPOSAL.md](spec/alg2/algebra.PROPOSAL.md))
- **Conformance vectors:** [vectors/alg2/handoff.md](vectors/alg2/handoff.md)
  and the chapter suites under `vectors/alg2/`
- **Active rulings:** [docs/alg2/DECISIONS.md](docs/alg2/DECISIONS.md)
- **Unit 5 local store plan:** [docs/alg2/5-dogfood.md](docs/alg2/5-dogfood.md)
- **Containers and federation vision:**
  [docs/alg2/containers.md](docs/alg2/containers.md)
- **Nested scopes and HyperView/View example:**
  [docs/alg2/scopes-and-views.md](docs/alg2/scopes-and-views.md)
- **AT Protocol transport and lab pilot:**
  [docs/alg2/atproto.md](docs/alg2/atproto.md)
- **Alg 1 archive inventory:** [docs/alg2/inventory.md](docs/alg2/inventory.md)
- **Cross-chapter design validation:**
  [docs/alg2/validation.md](docs/alg2/validation.md)
