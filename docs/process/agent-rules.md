# Rules for agents that build and review here

`AGENTS.md` says how the repository works. Read it first. This file holds the standing rules for
an agent that builds a pull request or reviews one. A task brief names the task and points here.

The tracking issue of the active arc lists the stack and the owner's rulings. Read it too.

## Every agent

- Do not switch the branch of any checkout. Push only to the branch that the brief names.
- Write for the owner in plain short sentences: 20 words or fewer, active voice, no metaphor.
  This covers commit messages, pull request bodies, issues and review comments.
- Report what you ran and what you did not run. A check that you did not run is not a pass.
- Capture the exit code of every check. Do not decide a pass from a search of the output.
- Put every probe under `timeout`. Do not use a fixed sleep in a test or a script.
- Kill a process only by its exact pid. Never use `pkill -f` or `pgrep -f`.
- Leave no background job running when you report.
- Never erase or damage data that a test of yours did not create in its own temporary directory.
- Send no personal detail of anyone to an outside service.

### A mutation probe

`AGENTS.md`, section "Probes", gives the time limit, the memory limit and the thread limit. Follow
it. The steps are:

1. Copy the file to a scratch directory as a backup.
2. Change the file in the tree.
3. Build. Then run the test under the limits.
4. Copy the backup over the file. Check with `cmp` that the two are equal.

Never undo a probe with `git checkout <file>`, `git restore` or `git stash`. A mutant that fails no
test goes into the review.

### The machine

- Ask the brief how many heavy commands can run at once. When it does not say, run one.
- Leave `CARGO_TARGET_DIR` unset to use `implementations/rust/target`, or use a unique
  `CARGO_TARGET_DIR` from the brief. Refuse any build directory that another checkout uses. Delete
  your build directory when your work ends.
- Never build two checkouts in one build directory, even on the same commit. Cargo can reuse a stale
  crate or test binary from the other checkout (`AGENTS.md`, "Build size").
- Cargo is in `~/.cargo/bin`. Put it on `PATH`.
- A timing rail measures time. Run it with no other heavy command beside it.
- Never generate load on the machine. Start no loop that writes to disk, no `dd` or `fallocate`
  fill, no fsync loop and no stress tool. Do not run a second heavy command to slow a test.
- To reproduce a fault of timing, put the delay in the test. Use a slow fake, a stepped clock or
  a paused child process.
- A task writes only what its builds, tests, mutation probes, retries, and generators need. A
  brief that needs more states a limit in bytes. When in doubt, read written sectors before and
  after: field 7 of `/sys/block/<device>/stat`, times 512.
- The machine is the owner's own computer. On 2026-12-08 one builder ran two `dd` loops for 90
  minutes and wrote about 16 TB to its disk.
- When a timing rail fails once, run it again alone. Report both runs.

## The bar

CI runs the bar on each pull-request head and each push to `main`. Do not run the whole bar on the
owner's machine (the owner, 2026-12-08). One run writes about 12.5 GB to its disk, and CI costs
nothing for this repository.

On the machine, run only what your change needs:

- The test files or the test modules of your change, with the red and green evidence.
- The mutation probes of your change.
- Run the witness formatter in its directory. Use `npx prettier --check <files>` in
  `implementations/ts`, `cargo fmt --check` in `implementations/rust`, or `mix format --check-formatted`
  in `implementations/elixir`.
- Run each generator whose input you changed, in `implementations/ts`. The generators are
  `docs:build`, `gen-vectors`, `gen-command-vectors`, `gen-evidence-vectors`, and
  `gen-materialization-vectors`.
- Run the export inventory tools with `--adopt` at the root when public exports change.

Then push, open the pull request if none exists, and read its CI run:

- `gh api "repos/bombadil-labs/rhizomatic/actions/runs?head_sha=<full sha>"` lists the runs for that head.
- Pick the `ci` run for `pull_request` (or `push` on `main`), not a `labeled` skip run.
- Wait in the foreground: `timeout 1800 gh run watch <run id> -R bombadil-labs/rhizomatic -i 30 --exit-status`.
- When the wait times out, report that CI is still running. Do not report a pass.
- Read each job: `gh api "repos/bombadil-labs/rhizomatic/actions/runs/<run id>/jobs"`.
- A red job is yours. Read its log, correct the fault, and push again.
- Report the conclusion of each job, with the link of the run.
- Every fast-tier job must conclude `success`, not `skipped`. A job you did not read is not a pass.

A clean git merge does not prove that the tests pass together. So a merge commit needs a green CI
run too.

The steps below describe the bar. CI runs the same checks in its own jobs. `tools/precheck.mjs`
and `tools/check-all.mjs` are local forms of some of them. Use the steps to find the command
behind a red job. Run a step on the machine only when the brief or the owner asks for it.

Commit first. The generators must then leave the tree clean.

Use the compiler that CI uses. Set `RUSTUP_TOOLCHAIN=1.100.0` in the shell for steps 2 to 6.
That covers the Rust steps, the WASM step and `node tools/precheck.mjs`. Install it once:
`rustup toolchain install 1.100.0 --no-self-update -c rustfmt,clippy -t wasm32-unknown-unknown`.
To raise the pin, change in one commit the seven `dtolnay/rust-toolchain` lines of `ci.yml`, this
paragraph and the Commands section of `AGENTS.md`. Then run the heavy tier once.

1. In `implementations/ts`: `npm ci`, `npm run docs:build`, the four vector generators
   that `ci.yml` runs, then `npm run check`. The TypeScript gates need no `dist`. They read each tier
   package's source
   through the `rhizomatic-source` export condition (`docs/package-graph.md`).
2. In `implementations/rust`: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`,
   `cargo test`, `cargo clippy --lib -- -D warnings`.
3. In `implementations/rust`, the two release cost rails:
   `cargo test --release -p rhizomatic --test witness -- --ignored --exact store_views::a_per_view_scan_in_the_release_turns_rail_four_red store_views::a_per_view_scan_turns_the_held_views_rail_red 2>&1 | node ../../tools/cargo-test-count.mjs --exact store_views::a_per_view_scan_in_the_release_turns_rail_four_red store_views::a_per_view_scan_turns_the_held_views_rail_red`.
   Then the cost rail, nine tests:
   `cargo test --release -p rhizomatic --test witness store_cost:: 2>&1 | node ../../tools/cargo-test-count.mjs --some store_cost:: --passes 9`.
4. The WASM clippy and build, as the Rust witness job of `.github/workflows/ci.yml` runs them.
5. At the root: `node tools/precheck.mjs` and `node tools/check-rust-command-boundaries.mjs`.
6. At the root: the `node --test` line of the `contracts` job of `ci.yml`.
7. Run `node tools/check-all.mjs haskell elixir` for a change to `vectors/` or to the Haskell or
   Elixir witness. Run it for a change to the delta, hash or canonical encoding code of the other
   witnesses: `implementations/ts/packages/algebra/src/delta/`, and the Rust modules `delta`,
   `hash` and `cbor`. `rustMap` in `tools/package-boundary-scan.mjs` gives the file of each Rust
   module. Run it where GHC and Elixir are installed. When they
   are not, say so in the body. CI runs them for a code change.

What a local run of the bar can skip:

- A change that touches no file under `implementations/` or `vectors/` can skip steps 1 to 4.
- A change that touches no TypeScript and no vectors can skip step 1.
- A TypeScript change does not skip the Rust steps. Rust tests read TypeScript source files.
- Say which steps you skipped, and why.

CI has two tiers, as `AGENTS.md` says. The fast tier runs on every pull request. The heavy tier
is for a release candidate only: `gh workflow run ci.yml --ref <branch> -f heavy=true`.

## A builder

- Name the consumer call that needs the change. When you cannot, stop and report.
- Read the spec text and the other witness before you write code.
- List each rule that you implement, with the line of the other witness that it matches.
- A new normative behavior gets its vector before or with its code.
- Write the test first where the change fixes a defect, and see it fail.
- Give red and green evidence for each new test: the failing message before, the pass after.
- A new rule of a conformance runner needs a row in the rule table of each witness.
- Prove each row: remove the rule line, and the row goes red.
- Put no test hook, switch or quirk in `src` that the public surface can reach.
- In Rust, a top-level `#[cfg(test)]` item is allowed. The scanner refuses an inline test module.
- Do not fix a defect of the other witness inside an unrelated pull request. Report it.
- Stop and report when the task needs more than the brief allows. Do not widen the task.
- Open the pull request. Do not merge it. Do not review it.

### A change near erasure

A purge, a peer delete and every success report of them are erasure code.

- Answer one question in the body, in one line, with the proof: could this change remove a delta
  that would have survived before?
- Compare the old and the new release build on each state that a store can reach. Damaged states
  count.
- The change widens when the new build removes a delta that the old build kept on that state.
- An old error or refusal keeps the delta. A removal there is a widening.
- A crash is a panic or an abort of the old release build. Only a crash is not kept behavior.
- An error that the old code returns or throws keeps the delta, also part-way through a call.
- Name each crash state in the body. When you are not sure that it is a crash, treat it as kept.
- When the change widens, write at the top of the body that the owner merges it.
- Every erasure test is two-sided: the target is gone, and a named bystander survives.
- Assert the report, and assert the state of the store after it.
- A known gap gets a test whose title starts with `[gap: ...]`. It asserts what the code does
  today, so a fix must edit it.

### The pull request body

- One sentence of what it does.
- WHAT CHANGED, as a list.
- WHY, one reason per sentence.
- The tests, with the red evidence.
- What to read.
- DECISIONS, for each change to what the repository promises.
- RISKS, each in its own sentence.
- "Where the plan was wrong" and "What I did not do", when they apply.
- The conclusion of each CI job on the head, with the link of the run.
- Every exit code of what you ran on the machine.

### The Rust export inventory

- Run `node tools/check-rust-command-boundaries.mjs --adopt` at the root. It rewrites
  `contracts/command/rust-exports.json` from the source and prints rows added, removed, updated and kept.
- It keeps the hand-written texts of an export. It replaces them when the owner or definition moved.
- It prints one line for each export that it adds, removes or regenerates, and for each export
  whose text it kept while a field changed. A line for a replaced or removed text shows the old text.
- Read each line, and correct a text that is no longer true.
- A removed export loses its hand-written texts. For a rename, copy them to the new row.
- It refuses an empty or malformed file, and a source that the checker refuses. It writes nothing then.
- Name a new module in `implementations/rust/examples/command_inventory.rs`.
- The scanner refuses some forms, such as an inline production module and an undeclared
  capability. Read its message and change the code, not the scanner.
- For TypeScript: `node tools/command-inventory.mjs --adopt`.

## A reviewer

A review here is a prosecution. It builds a case in service of the goal of the change. It does
not list everything that looks wrong.

- The brief states the goal: who needs the change, and which public call serves them. When it
  states none, ask for it.
- You did not write the change. Review the exact head that the brief names, and say its SHA.

### What blocks

Two kinds of charge block. Everything else is a note.

- **A defect.** Quote the claim that it breaks. Give evidence that you ran or read. Say the harm:
  who gets a wrong result, and from which state.
- **A premise.** Quote the goal. Say why the change is more than the goal needs, or names no
  consumer. Give the smaller form.

Three rules decide between a charge and a note:

- A suspicion is a note until you prove it. Run it, or read the lines.
- The state must be one that a store can get into: by public calls, or by a fault of its medium,
  such as a crash, a torn write or a lost row. A state that only a defect in other code can make
  gives a note.
- In erasure code, a report that can be false and a loss of a bystander's data are charges in
  every state of the rule above.

Give five notes at most, in order of weight. A mutant that fails no test is a note, or a charge
when you can show the harm.

### How to work

- Test the claim where it is most likely to fail. Do not test everything.
- Read the head in a checkout of your own, or read its git objects. Run mutants only where no
  other agent has uncommitted work.
- Do not commit, push, edit the pull request or merge. Restore every file that a probe changed,
  and delete the Rust build directory that you used.
- A second round tests the answer to each charge and the code that the answer changed. It does
  not open the rest again.
- Say what you tested and what you did not. End with one verdict: MERGE when you have no charge,
  FIX FIRST with the charges. For a pull request that the owner merges, write READY FOR THE OWNER
  in place of MERGE.
- Post the review on the pull request. Name the reviewer's model and the builder's.

## The steward

### Reviews

- Write the goal into the brief. A change with no consumer that you can name does not go to
  review. It becomes an issue.
- A charge that holds gets a fix, and the fix gets a second round. A charge that does not hold
  gets an answer on the pull request.
- A note becomes an issue with the label `follow-up`, or nothing. It starts no round.
- A pull request with a charge that holds does not merge.
- The steward can start three rounds alone. When round three ends with a charge that holds, do
  not start round four. Cut the part that the charge is about, or ask the owner or a reviewer
  from another model family whether to cut it or to fix it.

### A reviewer from another model family

A reviewer of the builder's own family tests whether the code keeps a rule. One from another
family is more likely to ask whether the rule should exist.

- Ask for one at each milestone and before each decision on direction. It reads the goal, the
  plan and the contract, not the code.
- Ask for one on each pull request that changes a contract, the erasure code or this process.
  It reads the diff too.
- Ask for one when round three of any pull request ends with a charge that holds.
- Use an account that the owner approved for this work. Never print or commit its key.
- Post its answer on the pull request or the issue, with the name of the model.

### A merge

- A merge needs a green fast tier on the reviewed head.
- It needs a posted review of that head with the verdict MERGE or READY FOR THE OWNER.
- A release needs a green heavy tier on `main` first. Publishing is closed until SPEC-19
  stage E.
- A reviewer in a fresh context writes that review.
- A Markdown-only change that `Decide what runs` skips (`code=false`) needs the review only.
- Read the conclusion of each CI job on the reviewed head before the merge. A `skipped` job is not a
  pass.
- The owner merges a change that widens what erasure removes, and a stable release.
- The owner also merges a change to what the system promises outside the active arc.
- The steward merges the rest.
- A pull request that the owner merges does not wait on a branch. Bring it to the owner in the
  session in which it is ready, or build it last.

### The record

- A question for the owner becomes an issue with the label `needs-owner`. It holds the context,
  the options and a recommendation. Ask in chat too when it blocks work.
- Update the tracking issue at each merge.
- Write to the owner at a merge, at a decision, or when something breaks. Stay quiet otherwise.
