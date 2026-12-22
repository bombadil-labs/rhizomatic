## Owner's directions for the alg2 branch · 18 December 2026

Read [ALG2.md](ALG2.md) first. Myk assigned this rewrite to Astra.
Astra owns direction, packets, review and merge. Opus 5.5 normally challenges the plan, each unit,
the next slice and the PR. Reserve Fable 5.2 for particularly challenging reviews.
Use a fresh context for each review, separate from implementation. Myk permits occasional
focused reviews by Gemini 4 Neon when the chosen reviewer is unavailable.
Use one reviewer per review round and record who reviewed the pinned revision.
**Iterative build.** Myk authorized one slice at a time. Only the current brief linked from ALG2.md sets build scope.
Start with [the specification index](spec/alg2/README.md). Keep the merged corrections witness provisional.
Opus 5.6 implements only the next agreed slice. Require design agreement first, then fresh independent
review and green checks before merge. Record lessons and revise the roadmap before specifying another slice.
Archive removal requires separate inventory and review.
Build TypeScript first. Rust follows the shareable preview from an isolated spec and vector export.
Rust implementers must never read the TypeScript witness. Record independent derivations for expected results.
Preserve spec and vector discipline, independent review, safety, machine limits and the product boundary.
ADLC remains suspended. No new contributions to alg 1. Do not publish packages or write to live lab accounts.

For npm installs, first verify the absolute project directory, local package name and lockfile
in the intended checkout or scratch export. Stop on a failed directory change or missing file.
Run npm with an explicit absolute `--prefix` for that project. A bare install from a repository
root or a missing scratch directory can replace dependencies in a parent directory.

For probes, bound the input so that even a missing size check cannot exhaust the machine.
Use the smallest prefix that crosses the limit and calculate larger products on paper.
Keep time and memory limits too. A heap abort can write a large crash dump on the host.

## Consolidation · 22 December 2026

Myk moved the driver role to Fable 5.2 while Astra is away. Fable owns direction, briefs, review
assignment and merge. Opus 5.6 builds. A fresh Opus context reviews each pinned head.
Unit 5 waits for the consolidation pass. After one week the witness had 48,507 source lines,
158,434 test lines and 128 slice briefs. These rules apply to all later work.

- **What stays.** Code, a test or a review check stays only when it protects one of four things
  (Myk, 22 December): (1) the answer is right, deterministic and explainable from the evidence;
  (2) a run on hostile or huge input stops and does not harm the machine; (3) a stranger can
  rebuild the witness from the spec and the vectors; (4) a lab can use it and comes back.
  An exact work count, the identity of a refusal object and the order of two refusals protect
  none of these. Do not add or pin them. A reviewer checks results, bytes, refusal reasons and
  safe stops.
- **Cleanup order (Myk, 22 December).** Four steps, then the store, then Unit 5. (1) Delete the
  slice briefs and `status.md` after a short audit; strip comments that restate a brief.
  (2) Delete the `*Work` meters and the defenses against a hostile JavaScript runtime (proxies,
  changed prototypes, shared buffers, module load order). Keep one limit for each hazard; a
  consumer may set limits through one optional object. (3) Make internal each module that no
  consumer needs, and delete dead code with its tests. (4) Results are plain read-only objects;
  keep sealing only for the few input handles a consumer passes back in, such as `Value`.
  Measure the pass by deleted concepts, modules and exports, not by file length or line count.
- **Who does what.** Gemini 4 Neon builds and reviews cleanup work and reviews every plan.
  A builder never reviews its own diff: another model family reviews it. One review round per
  pull request, scoped to "What stays".
- **Budget.** Each brief states a line budget. Each PR body reports the net line change in
  `typescript/src`, `typescript/test` and the docs, and names what it merged or deleted.
- **Merge before you add.** Extend an existing function, fixture or helper when one fits.
  Put a shared test helper in `typescript/test/helpers/`. Do not copy one into a test file.
- **File size.** No source file exceeds 2,000 lines. Split by subject before a file reaches it.
- **Comments.** A comment says what the code cannot say: an invariant, a cost bound, an order
  that matters. It may cite `spec/alg2` when that helps a reader of the code. It never refers to `docs/`, a
  brief, a slice or unit number, a pull request, a decision record or how the code came to be.
  Do not restate the spec.
- **Briefs.** A slice brief lives in its PR or issue. A rule that outlives the slice goes into
  `spec/alg2` or `vectors/alg2`. Do not add files to `docs/alg2` for a slice.
- **Trust boundary.** The package surface is the trust boundary (Myk, 22 December). The `exports`
  map of `typescript/package.json` lists the public modules. Do not defend one internal module
  against another: no capability keys, no guards on internal callers, no tests that an internal
  name stays private. Keep the checks on what a consumer passes in.
- **Consolidation slice.** After every fourth slice, one slice only merges and deletes.

The older instructions below describe the archive. Their stewardship, sequencing, release and lockstep rules
are superseded here. The historical source remains for inventory. CI now covers the provisional TypeScript witness.
Do not claim that passing old checks proves alg 2 behavior.

---

# Rhizomatic — Working Agreement

This file defines *how we work* in this repo. The normative spec in `spec/` defines *what we
build*. Read the relevant spec and shared vectors before writing code. Files marked `PROPOSAL`
are working contracts until promoted into the normative spec. For witness work, also read that
implementation's `CLAUDE.md` for language-specific notes.

Rhizomatic is a portable format for arbitrarily relational data — composable, forkable,
mergeable, and federate-able by default. See [README.md](README.md) and
[spec/00-overview.md](spec/00-overview.md). It is a **format with a conformance suite**, not a
reference implementation: any codebase that passes the vectors is a first-class citizen.

---

## Repo layout

```
spec/                  Normative specification — the source of truth for BEHAVIOR.
vectors/               Language-agnostic conformance vectors — the source of truth for CORRECTNESS.
implementations/
  ts/                  TypeScript implementation — full depth. An npm workspace:
    package.json       rhizomatic, the aggregate and the workspace root.
    src/               the aggregate's three entry points: index.ts, node.ts, store-sqlite.ts.
    packages/<name>/   the five tier packages (SPEC-19): algebra, store, store-sqlite, peer, command.
    test/ tools/ demo/ one shared test tree, generators and demos; not packages.
  rust/                Rust implementation — full depth. A Cargo workspace (SPEC-19 stage D):
    Cargo.toml src/    rhizomatic, the facade, the workspace root and the WASM module.
    crates/<name>/     the four tier crates: algebra, store, peer, command.
    tests/ examples/   the facade's two test programs and the examples; not crates.
  elixir/              Elixir witness — Level 1 (issues #19, #237).
  haskell/             Haskell witness — Level 1 (issues #29, #237).
  python/              Python witness — Level 1, built clean-room (issue #237).
  go/                  Go witness — Level 1, built clean-room (issue #237).
ERRATA.md              (created per spec doc, on demand) recorded spec/impl contradictions.
```

[docs/package-graph.md](docs/package-graph.md) says which package owns which source owner, the
import rules, and how to add a file, an export or a test.

This repo is the **substrate**: normative behavior lives only in spec/ + vectors/ + implementations/.
Product/application layers consume the witness as a published dependency (`rhizomatic`)
and live in their own repos — they never live here, and the substrate never depends on them.

Two implementations grow up **in parallel and in lockstep**. They are not a primary and a port —
they are two independent witnesses to the same spec. When they disagree, the spec or the vectors
are underspecified, and that is a finding, not a nuisance.

## Prime directive: the vectors are the contract

- **Behavior** is defined by `spec/`. **Correctness** is proven by `vectors/`.
- Every normative behavior gets a vector *before or alongside* its code — never after.
- Both implementations MUST pass the **same** vectors. Cross-implementation parity is the headline metric.
- A slice of work is **done** only when, together: a vector exists for it · TS passes · Rust passes ·
  their canonical output bytes match each other (byte-exact wherever the spec demands canonical form).
- No implementation ever gets bespoke behavior to make a test pass. If a vector is wrong, fix the
  **vector** (and the spec, if the vector was faithfully wrong) — never one implementation in isolation.

## The workflow loop (per feature / milestone slice)

1. **Spec check.** Locate the normative statements (MUST/SHOULD/MAY). If anything is ambiguous,
   resolve it in `spec/` or `ERRATA.md` *before* coding. Do not encode a guess into one implementation.
2. **Vectors first.** Write or extend vectors in `vectors/`, capturing the behavior and its edge cases
   (negation chains, pointer permutations, empty/all-negated properties, divergent members, …).
3. **Implement in TS.**
4. **Implement in Rust.**
5. **Run both against `vectors/`.** Confirm parity. Diff the canonical bytes, not just "tests pass."
6. **Commit only when both are green.** Keep the two implementations within one slice of each other —
   never let one race more than a slice ahead. **Lockstep binds per conformance level, not per
   repo** (issue #19): a witness that has declared a lower level in its `witness.json` (e.g. the
   Elixir witness at L1) is a complete, first-class citizen at that level — it is "behind" at L2+
   by design, not by racing. Within any level a witness implements, the one-slice rule holds.

## Testing norms

- **Conformance tests** load `vectors/` and assert byte-exact canonical output. These are shared truth.
- **Property tests** (each implementation, ideally mirrored):
  - merge is commutative, associative, idempotent (grow-only set CRDT, SPEC-1 §8);
  - **ingestion-order independence** — any order of the same deltas converges to identical state
    (this becomes the incremental-equivalence oracle once the reactor exists, SPEC-4 §1);
  - pointer-permuted deltas hash *differently* yet evaluate *identically* (SPEC-1 §4.1 / SPEC-2 §5).
- **Determinism is absolute.** Same inputs → byte-identical canonical bytes. No wobble, ever (P5).
- When a property test finds a divergence between TS and Rust, that is a P0: it means the spec/vectors
  did not pin the behavior. Fix the pin, then both implementations.

## Spec-contradiction protocol (from README, "Rules of engagement")

When implementation contradicts specification, **the contradiction is the deliverable.**

- Do not silently diverge. Do not silently comply with something broken.
- Record it in `ERRATA.md` (per spec doc), propose the amendment, and keep each spec doc's
  "Open Questions" section current. The spec docs are the coordination surface for every collaborator,
  human and otherwise — we are *least* relaxed about them, in cheerful contrast to the data model.

## Code style & scope

- **Boring at L0–L2.** Deltas, the operator algebra, and serialization aspire to be the kind of code
  strangers rewrite in five languages. Prefer obvious over clever. Save the cleverness for the
  reactor's dispatch (L4) and the pack format (L0), where it pays.
- Prefer clarity and cross-implementation parity. Add persistence or transport only when the current
  contract requires it; peer admission requires durable state.
- Match the surrounding code's idiom in each language; don't impose one language's conventions on the other.

## Current refactor

- Myk's refactor order is step 6 to completion in both Rhizomatic and Loam, then step 7 to
  completion in both. Do not start step 8 while pursuing this order. Status in this file can age;
  check open PRs and `CHANGELOG.md` before acting.
- The original M0–M5 build order is complete. [PROGRESS.md](PROGRESS.md) records that older arc;
  its July "RESUME HERE" notes are history, not the current task list.
- **Step 6 is complete in both repositories.** Greenfield peer admission with a durable ordinary
  journal merged here in [PR #53](https://github.com/bombadil-labs/rhizomatic/pull/53)
  (2026-09-29) and shipped in `0.11.0-next.6`. Its contract is
  [spec/06-peer-admission.PROPOSAL.md](spec/06-peer-admission.PROPOSAL.md). Loam closed step 6 on
  2026-09-30 with the container split (Loam #678–#681). Myk's 2026-09-29 greenfield ruling
  stands: no migration or handoff of existing pools, each new peer starts on empty storage under
  its own key, and a backend with rows but no journal is refused at boot.
- **Step 7 has not started.** It covers publish and subscribe, the signed wire envelope and
  publish-side closure audit (spec/06-peer-admission.PROPOSAL.md), and registry discovery and
  locator transport (Loam `refactor/README.md`, ruling 9). **It begins after the store arc
  (SPEC-18 slices 1–6) has landed** (Myk, 2026-11-09).
- **Done: the SPEC-16 portable read and materialization contract.** The packet is
  [contracts/materialization/](contracts/materialization/README.md); its normative text is
  [spec/16-materialization.md](spec/16-materialization.md), with readings in
  `spec/16-materialization.ERRATA.md`. M0–M4 are on main (M4: PR #71). Release B
  (`0.11.0-next.9`) and release C (`0.11.0-next.10`, anchored reads and scoped sources) are
  published. The M5 Loam batch-read trial landed in Loam on 2026-11-09 (Loam #689).

- **Done, 2026-10-14: anchored reads ([spec/17-anchored-reads.PROPOSAL.md](spec/17-anchored-reads.PROPOSAL.md)).**
  Myk ruled that no behavior may have a cost that scales with system size (P7 in that proposal),
  and assigned this work, including the SPEC-16 amendment, to Claude. The M5 Loam trial
  measured the portable read at O(store) per read; the audit found that native reads are
  O(store) too. Slices R1 (anchored evaluation) and R2 (scoped snapshots, release C) come before
  the Loam slices L1 and L2. A design that is correct only at small sizes is not correct.

- **Active work: the store ([spec/18-store.PROPOSAL.md](spec/18-store.PROPOSAL.md), issue #75).**
  One store interface with declared capabilities and specialized implementations, so that no
  operation, open included, costs O(store). Myk settled every open question on 2026-11-09; §12 of
  the proposal records the decisions and §10 lists the six slices. Start with slice 1 (interface,
  memory reference store, store vectors, TS and Rust). All six slices land before step 7. Loam
  moves onto the store in slice 5; §10.1 lists what that covers.

## Independent T3 review

- The standing rules for an agent that builds or reviews a pull request are in
  [docs/process/agent-rules.md](docs/process/agent-rules.md): the bar, the probe rules, the
  erasure rule, the pull request body and the review format. A task brief points there.
- The steward tracks work in GitHub issues: one `tracking` issue per arc, `follow-up` for a review
  finding that did not block, and `needs-owner` for a decision that only the owner can make.

- **Claude is the steward of both Rhizomatic and Loam** (Myk, 2026-11-09). The earlier split,
  with Sol as Rhizomatic's builder and a dedicated review thread per repository, is set aside
  until Myk restores it. Claude builds in both repositories.
- The builder never reviews its own diff. Each reviewable head goes to a reviewer in a fresh
  context that did not write it: a separate agent with the commit, the spec and the vectors. Use a
  reviewer from another model family when one is available, and say in the PR which kind reviewed.
- Give the reviewer the exact
  commit, PR, applicable spec and vectors, and the behavioral question. Do not copy the builder's
  conversation, conclusions, or proposed proof into the review prompt.
- The reviewer reads a pinned commit in a separate checkout and makes no edits or pushes. It
  reports concrete findings with file/line, reproducer or counterexample, expected behavior, and
  uncertainty. A clean review says what it checked and what it did not check.
- The builder verifies findings, makes fixes, and requests another review of the new head
  when the change warrants it. Green checks and an independent review precede a consumer
  trial or a claim that an API is ready. The Loam trial also checks integration against a pinned
  Rhizomatic build; it does not replace either repository's own review.
- Wait for the reviewer to finish and collect its report. Keep work threads separate. Use PRs,
  spec, vectors, and review reports as the durable handoff.

## Naming

- The project is **Rhizomatic**. Lowercase **rhizome** is the biological metaphor (the mushroom, the
  network) — never the product name; leave it in prose.
- The reserved vocabulary namespace is **`rhizomatic.*`** (`rhizomatic.txn`, `rhizomatic.hyperschema.*`,
  `rhizomatic.term.*`, `rhizomatic.alias`, `rhizomatic.HyperSchemaSchema`) — decided 2026-06-11. It remains a
  single configurable constant (`VOCAB_PREFIX`) in each implementation, so any future change stays a
  one-line edit plus a vector regen.
- Use [plain language in vNext specs and docs](docs/vnext-language.md). Loam's older vocabulary
  must not become new Rhizomatic terminology. Existing wire keys and formal format names keep
  their spelling until a separately specified format change.

## ADLC status

ADLC is suspended in this repository until Myk restores it. Do not require ADLC tickets,
ticket sync, gate evidence, rail freezes, or phase ceremonies for this refactor. The existing
`.adlc/` files are retained as history and do not govern new work. Use the spec, shared vectors,
witness parity, and the green gates above as the executable contract. Track durable requests in
GitHub issues when useful; coordinate design changes with Myk and Loam's owner.

## Commands

- TypeScript: `cd implementations/ts && npm ci && npm run check`. The gates read each tier
  package's source through the `rhizomatic-source` export condition and need no `dist`.
- One TypeScript test bucket: `cd implementations/ts && npm run test:package -- <bucket>`. The
  buckets are `algebra`, `store`, `store-sqlite`, `peer`, `command`, `aggregate` and `integration`.
- TypeScript build: `cd implementations/ts && npm run build`. It deletes every `dist`, then builds
  the five tier packages and the aggregate in tier order.
- Rust: `cd implementations/rust && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test`.
  Every package of the workspace is a default member, so these commands cover all five.
  CI also runs `cargo clippy --lib -- -D warnings` (the feature-off gate),
  `node ../../tools/check-rust-workspace.mjs`, the `wasm32` clippy, build and artifact check, and
  `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps` for the host and `wasm32`.
- Parity (every witness, one command): `node tools/check-all.mjs` from the repo root — discovers
  witnesses from `implementations/*/witness.json`; pass names to filter (`node tools/check-all.mjs ts elixir`)
- Elixir: `cd implementations/elixir && mix test`
- Haskell: `cd implementations/haskell && node check.mjs` (needs GHC ≥ 9.4 on PATH; no cabal, no deps)
- Python: `node tools/check-all.mjs python` (Python ≥ 3.10, standard library only)
- Go: `node tools/check-all.mjs go` (Go on PATH, standard library only; the tests run with `-count=1`)
- Rust toolchain: every CI job that installs Rust uses Rust 1.100.0 (`dtolnay/rust-toolchain@1.100.0`
  in `ci.yml`). Set `RUSTUP_TOOLCHAIN=1.100.0` for the Rust commands and for `node tools/precheck.mjs`.
  Install it once: `rustup toolchain install 1.100.0 --no-self-update -c rustfmt,clippy -t wasm32-unknown-unknown`.
  To raise the pin, change in one commit the seven lines of `ci.yml`, this bullet and the bar in
  `docs/process/agent-rules.md`. Then run the heavy tier once.
- Rust export inventory: `node tools/check-rust-command-boundaries.mjs --adopt` from the repo root
  rewrites `contracts/command/rust-exports.json` from the live source and prints what it changed.
  Without `--adopt` it only checks. The TypeScript twin is `node tools/command-inventory.mjs --adopt`.
- Before a push, on the owner's machine: run only the tests, mutation probes, formatters and
  generators of your change. CI runs the whole bar on each pull-request head (Myk, 2026-12-08;
  `docs/process/agent-rules.md`, "The bar"). One local run of the bar writes about 12.5 GB.
- `node tools/precheck.mjs` from the repo root runs the cheap checks of CI in one command: the
  contract and inventory checks, the package graph, the Rust boundaries, TS format/lint/types,
  Rust fmt/clippy, and the generators. It builds Rust, so it is for a machine other than the
  owner's, or for when the brief or the owner asks.
- CI has two tiers (Myk, 2026-10-14). `.github/workflows/ci.yml` runs the FAST tier on every pull
  request and every push to main: the four witness gates, docs and vector freshness, and the
  contract checks. The HEAVY tier (command towers, materialization M1-M4 acceptance) runs only for
  a release candidate: dispatch `ci.yml` with `heavy: true`, or label a pull request
  `release-candidate`. An unchecked Markdown-only change skips both tiers (`ci.yml`, `Decide what
  runs`), and a newer push to a pull request
  cancels its older run. Any TS source change also requires `npm run docs:build` (the tour and
  playground bundles under `docs/` are committed bytes and CI diffs them).

## Build size

- The Rust witness has one test program, `witness` (`tests/witness.rs`). Each file in
  `implementations/rust/tests/` is a module of it.
- A second program, `private_source` (`tests/private_source.rs`), holds the two tests that compile
  private source files. Those files need a crate root of their own.
- Both programs belong to the facade package `rhizomatic`. The four tier packages
  (`rhizomatic-algebra`, `-store`, `-peer`, `-command`) set `autotests = false` and have no
  `tests/` directory. `tools/check-rust-test-programs.test.mjs` refuses one.
- A plain `cargo test` also links three unit-test binaries, one each for `algebra` (3 tests),
  `store` (26) and `peer` (1). `command` and the facade set `test = false` on their libraries.
  It also builds five doc-test programs, one for each package, and runs the 5 tests of the
  example `command_fixture` (`test = true`).
- Cargo links each test target with its own copy of the crate and every dependency. 74 targets
  wrote about 10 GB per build.
- To add a test file, put it in `tests/` and add a `mod <file>;` line to `tests/witness.rs`.
  Do not add a `[[test]]` target. `tools/check-rust-test-programs.test.mjs` refuses one.
- To run a subset, filter by module: `cargo test store_vectors::`. The old form
  `cargo test --test store_vectors` no longer exists. A tool in `tools/*.mjs` that filters names
  the package with `-p` and counts the passes (`tools/rust-command-boundaries.md`, "The count
  rule").
- Remove a worktree when its PR merges.
- Delete a checkout's Rust build directory when your work in that checkout ends. A reviewer deletes
  its build directory when the review ends.
- Never share one Rust build directory between two checkouts, even on the same commit. This covers
  the main checkout, linked worktrees, and separate clones.
- On 2026-12-07 two builders shared one `CARGO_TARGET_DIR` (PR #214 and PR #217). One ran a test
  binary with another checkout's tests (exit 101). The other reported linking `main`'s reader crate
  into its new test. Both runs tested the wrong code.
- Run heavy builds one at a time on one machine, even when each has its own build directory.
- Never generate synthetic disk or processor load (`docs/process/agent-rules.md`, "The
  machine"). One run of the whole bar writes about 12.5 GB, so CI runs it, not the machine.

## Probes

- A mutation probe runs under a time limit and a memory limit, for example `timeout 900` and
  `ulimit -v 2500000`. Build first without the memory limit, because the linker needs more
  address space. Then run the test binary under both limits.
- A probe runs at most 4 test threads (`--test-threads=4`, or `RUST_TEST_THREADS=4`).
- A mutant that removes a progress check can loop for ever and grow without bound. One grew to
  4.8 GB.
- A rail that tests a "no progress" fault makes the fault fire once. The next answer is sound, so
  a mutant that ignores the fault cannot loop for ever.
- Restore a mutated file from a copy you took. Do not use `git checkout`: it destroys work you
  did not commit.

## Releasing (the six npm packages)

The release set is `rhizomatic` and its five tier packages: `-algebra`, `-store`,
`-store-sqlite`, `-peer` and `-command`. They share one version (SPEC-19 PK-5). Each pin of one
of them on another names that exact version. Publishing is cutting a tag; CI does the rest. When
asked to cut a release:

1. Preconditions: main is green on the head commit **with the heavy tier** (dispatch `ci.yml` with
   `heavy: true` on main and wait for it; `release.yml` runs the full suite again on the tag and
   refuses to publish if it fails), tree clean, work already merged —
   the release commit should contain nothing but the version change. **[CHANGELOG.md](CHANGELOG.md)
   must already carry an entry for the new version** — add it *with the work* (in the feature PR),
   never in the version commit. Call out any breaking change under a `⚠️ Breaking` heading with
   concrete migration steps; consumers (e.g. Loam) read this to know what a jump requires.
2. Pick the exact version. A prerelease looks like `0.12.0-next.0`. A stable version needs the
   owner's word.
3. From `implementations/ts`, see the plan first: `npm run release -- --version 0.12.0-next.0 --dry-run`.
4. Then run it: `npm run release -- --version 0.12.0-next.0`. The command runs `npm run check`.
   It writes the version to all six `package.json` files and every pin. It updates
   `package-lock.json` with `npm install --package-lock-only`. It checks that the set agrees and
   runs `npm run build`. Then it commits. If a step fails before the commit succeeds, it restores
   every file and unstages them. If git cannot write its index, the command says so and prints
   the command to run: `git reset -- '<path>' ...`, with each of the seven paths in single quotes. Then it tags `rhizomatic-v<version>` and pushes. When
   `GIT_DIR` or `GIT_WORK_TREE` is set, the command refuses to run, unless you give `--no-git`.
   A version with no prerelease identifier also needs `--stable`, and a stable release needs the
   owner's word. The command no longer takes `patch`, `minor` or `major`: a bump of a prerelease
   gives a stable version. Do NOT use bare `npm version`.
5. The tag triggers `.github/workflows/release.yml`. `verify` runs the full CI on the tag. Then
   `publish` runs `npm ci`, checks all six against the tag (`node tools/release-set.mjs check
   --tag <tag>`), and runs the green-gate. `npm ci` refuses a manifest dependency that the
   lockfile does not hold. It accepts stale workspace data inside the lockfile, and the set check
   refuses that. The set check also permits only a pinned list of top-level keys in each
   manifest, so `private`, `tag` and `acceptDependencies` cannot change a publish. Every
   dependency key must match a pinned character pattern: lowercase letters, digits, `-`, `.`, `_`
   and `~`, with an optional `@scope/`. The set check does not judge what a script does.
   `tools/publish-set.mjs` then publishes the six in dependency order, the aggregate last, each
   with `npm publish --provenance` and an explicit dist-tag: `--tag next` for a prerelease,
   `--tag latest` for a stable version. After each publish, it waits until the registry has the
   exact version string and the local tarball hashes, then goes on. The script refuses a stable
   version unless `release.yml` was dispatched with the input `stable` set to true. A tag push
   never publishes a stable version. No npm tokens, secrets, or OTPs exist anywhere — the
   registry trusts this repo's `release.yml` per each package's npmjs.com Trusted Publisher
   setting. Never reintroduce token auth.
6. The retry rule: before each publish, the script asks npm for `<name>@<version>`. If npm holds
   it, the script compares npm's `dist.shasum` and `dist.integrity` with a local `npm pack` of the
   same package. If they are equal, it skips the package. If they differ, the run stops. So a
   failed run can be re-run with `gh workflow run release.yml -f tag=rhizomatic-v<version>`. For a
   stable version, add `-f stable=true`. A dispatch checks out `refs/tags/<tag>`, and the job
   stops if HEAD is not the commit that the tag names. The workflow pins an exact Node version, so a re-run
   packs the same bytes. The rule applies only to a tag that holds the release tools, from
   `rhizomatic-v0.12.0-next.0` on. The job runs the tools from the tag, so an older tag cannot be
   re-run with this workflow.
7. At the end, the script checks that all six resolve at the version under the dist-tag. Verify it
   yourself too: `npm view rhizomatic@<dist-tag> version`, and the same for each tier
   name. The dist-tag is `next` for a prerelease and `latest` for a stable version.

Each of the six names needs a Trusted Publisher entry on npmjs.com: GitHub Actions,
`bombadil-labs/rhizomatic`, workflow `release.yml`, environment blank. npm accepts that entry only
for a package that already exists on the registry. A name that npm has never seen therefore needs
its first publish by a maintainer, outside this workflow.

Remote-session lore (2026-07-30): the Claude Code remote environment's git proxy permits branch
pushes but **403s tag pushes**, so `npm run release` lands the version commit on main and then dies
at the tag push. The detour is `.github/workflows/tag-release.yml`: dispatch it with the tag name
and the version commit's sha (creates the tag from inside Actions), then dispatch `release.yml` with
the same tag — a GITHUB_TOKEN-created tag never triggers tag-push workflows on its own.

Failure lore (2026-07-10): `ENEEDAUTH` in the workflow is almost never about logging in — a 404 on
the `…/oidc/token/exchange/…` request means the npmjs.com Trusted Publisher fields don't match
(filename `release.yml`, org `bombadil-labs`, repo `rhizomatic`, environment blank). Never
`npm install -g npm` inside CI — it half-replaces the running npm tree (missing-sigstore crashes,
silent auth failures); the workflow pins Node 24 for its bundled npm ≥ 11.5.1. A tag from
`rhizomatic-v0.12.0-next.0` on can be re-run with `gh workflow run release.yml -f tag=<tag>`.
Add `-f stable=true` for a stable version. A re-run of a tag that npm already holds publishes
nothing: it verifies each package and skips it.
