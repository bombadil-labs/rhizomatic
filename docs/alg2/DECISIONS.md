# Alg 2 active decisions

Rulings still in force on `alg2`. Each entry states what binds new work and
when it took effect.

## Scope, identity and boundaries

- **2026-12-15 · Generation 2, profile `preview.1`.** Every signed claim binds
  generation 2 and profile `preview.1`, and rejects missing or unsupported
  bindings. A published change of meaning or bytes requires a fresh profile
  and namespace.
- **2026-12-15 · No alg 1 work or migration.** Alg 1 is frozen at `alg1-final`
  (`86a8440f`) with no new merges and no implicit migration. Archive removal
  requires a separate inventory and review against [inventory.md](inventory.md).
- **2026-12-15 · Substrate boundary.** Keep lab vocabularies, adapters and
  integrations outside the substrate. Preserve licenses, notices and design
  history.
- **2026-12-15 · Three lab stores over AT Protocol.** Research, Engineering
  and MechInterp each get their own store on a shared Bombadil Labs PDS
  (`bombadil-research`, `bombadil-engineering`, `bombadil-mechinterp` are
  provisional). Do not reserve accounts, request credentials, write to live
  lab accounts or publish packages without Myk's explicit authorization.
- **2026-12-15 · TypeScript first, clean-room Rust later.** Build and test the
  private TypeScript preview first. Hand Rust implementers only the frozen
  spec, portable vectors and neutral runner protocol—never TypeScript source,
  tests, comments or implementation discussions.
- **2026-12-15 · Judge utility from real use.** The paper comparison found no
  advantage inside a single shared system. Judge utility by whether a lab uses
  the tool on real data and comes back.

## What stays and how we build

- **2026-12-22 · Driver, builder and review roles.** Fable 5.2 drives `alg2`
  while Astra is away; Gemini 4 Neon builds and reviews cleanup work and
  reviews every plan. A builder never reviews its own diff: a fresh context
  from another model family reviews each pinned head in one round scoped to
  "What stays".
- **2026-12-22 · What stays (Myk).** Keep code, a test or a review check only
  when it protects one of four things: (1) right, deterministic, explainable
  answers from evidence; (2) safe stops on hostile or huge input; (3)
  clean-room rebuildability from spec and vectors; (4) a lab can use it and
  returns. Drop exact work counts, refusal object identity and refusal order
  between two coexisting faults.
- **2026-12-22 · Trust boundary (Myk).** The package surface (`exports` in
  `typescript/package.json`) is the trust boundary. Keep checks on consumer
  inputs; do not defend one internal module against another with capability
  keys or internal caller guards.
- **2026-12-22 · Cleanup order (Myk).** Run four cleanup steps before building
  the store and starting Unit 5: (1) purge slice briefs, `status.md` and
  brief-restating comments; (2) delete `*Work` meters and hostile-JS-runtime
  defenses while keeping one optional limit per hazard; (3) make unused
  modules internal and delete dead code with its tests; (4) return plain
  read-only objects and keep sealing only for input handles passed back in,
  such as `Value`. Measure the pass by deleted concepts, modules and exports.
- **2026-12-22 · Briefs, comments, file size and budgets.** Slice briefs live
  in their PR or issue, not in `docs/alg2/`. A comment states an invariant
  or a required order. It may cite `spec/alg2/`. It never refers to `docs/`,
  a brief, a slice, a pull request or how the code came to be; no
  source file exceeds 2,000 lines; merge before adding; every fourth slice
  only merges and deletes.
- **2026-12-18 · Safe npm installs and probes.** Run `npm` only with an
  explicit absolute `--prefix` after verifying the checkout path, package name
  and lockfile. Bound probe inputs to the smallest crossing prefix under time
  and memory limits.

## Unit exits and Unit 5 direction

- **2026-12-16 · Unit 2 local AT trial closed.** Local PDS inline, blob, size,
  media, retry and repair checks passed on a fixed service binding. Before
  Unit 5 uses changing DID bindings, bind each observation to the service
  actually read and never use a missing blob on an old service to authorize an
  upload to a new one.
- **2026-12-21 · Unit 3 closed for the private TypeScript witness.** All 15
  instructions, 6 reducers, expression forms, correction rules and 7 indexes
  passed on the private witness.
- **2026-12-22 · Unit 4 closed for the private TypeScript witness.** Offline
  verification, support comparison and forks passed on the private witness.
  Carry two remaining checks into Unit 5: verify a demanded read under a
  nonempty authored-time cutoff at all four observation levels, and vary only
  the coverage trust choice on an active read.
- **2026-12-22 · Containers, Views and local store before live transport.**
  Federation is always container-to-container, and each operation uses a
  static configuration View ([containers.md](containers.md)). Start Unit 5
  with one local store a lab can reopen ([5-dogfood.md](5-dogfood.md)) before
  live AT transport.
- **2026-12-22 · First lab use (Myk).** Roll out to `engineering-lab` and
  `research-lab` together: two users, each with their own container on one
  shared store, and an overview across both for the lab director. The store
  is its own unit of work. It starts when the cleanup is solid, and it comes
  before Unit 5 lab use. Myk still clears each export before real inputs.
- **2026-12-22 · Limits (Myk).** Keep one limit for each hazard, in service to
  the product. A consumer may set the limits through one optional object.
- **2026-12-23 · Cleanup steps 1 to 3 closed; step 4 slice 1 closed.** Source
  went from 48,507 to 27,586 lines, tests from 158,434 to 118,718, public
  modules from 43 to 9, public exports from 971 to 563. The work meters, the
  per-module limits and their test seams, the defenses against a hostile
  JavaScript runtime and the test-only entry points are gone. `Limits` in
  `typescript/src/limits.ts` holds one field for each hazard.
- **2026-12-23 · Which handles stay checked.** A public class keeps its brand
  only when a later public function trusts what its construction proved, and a
  hand-made object would give a wrong answer. 19 public handles meet this
  rule. Internal classes are plain read-only interfaces.
- **2026-12-23 · Where a freeze stays.** `Object.freeze` stays on shared
  module-level constants, on a kept handle, and on any object that one call
  returns and the library reads again in a later call. Everywhere else,
  TypeScript `readonly` is enough. A consumer's write to a returned value must
  never change a later answer.
- **2026-12-23 · Proof for a slice that deletes or moves tests.** The builder
  compares test coverage at base and head, runs mutation probes in the live
  code that the tests exercised, and shows that each expected value from the
  vectors is still asserted. The reviewer checks that proof and adds probes.
  This method found each real fault of steps 2 to 4.
- **2026-12-23 · Cleanup closed.** Step 4 slice 2 made the explain surface,
  `BasisCalculation`, a plain read-only object. Source is 27,472 lines, tests
  118,687, public exports 498. Lists that can hold one element per candidate
  are built when read, so a large run keeps the packed form only.
- **2026-12-23 · What the store holds (Myk).** The store holds assertions,
  their proofs, and each container's revisions. A revision fixes membership
  only. The store holds no View, no HyperView, no program, no trust choice and
  no key. A user keeps a result as a chapter 16 export file. A document store
  or derived tables for persisted Views can come later and are filled from
  results; the assertions stay the only source of truth.
- **2026-12-23 · Algebra in code, gathering in the store (Myk).** For the
  first store, a local SQLite file, the store answers the seven indexes and
  the evaluator runs the operators. The store takes all keys of one
  instruction in one call, and each key keeps its own receipt. Operator
  pushdown into the engine is a roadmap item for scale. It needs a rule for
  how a pushed-down operator accounts for its requests.
- **2026-12-23 · No spec chapter for the store.** Chapters 04, 06 and 14 to 16
  already fix each portable byte. The file layout is private. A one-page
  contract in the first store pull request replaces a chapter.
- **2026-12-23 · First users and the director (Myk).** The two users are the
  engineering lab and the research lab, one container each in one SQLite
  file. The director first gets a read-only program over both containers. A
  third container for the director's own synthesis is a fast-follow; it needs
  its own coverage.
- **2026-12-23 · The alg 2 store is written new.** About 95% of the store on
  `main` serves needs that alg 2 does not have (erasure, peers, arrivals, the
  change feed). The alg 2 store takes its lessons and test methods: check the
  file format before WAL, read back each pragma, keep one statement map under
  a query-plan test, keep large rows in rowid tables, never store a Time as a
  float or a 64-bit integer, and fail closed on damage.
- **2026-12-24 · The local store is ready for rehearsal.** Four slices landed
  (#409 to #412): a SQLite store with containers and additive revisions
  (`./store`, built-in `node:sqlite`), an adapter that feeds the evaluator
  with an outside signer, a command line (`rhizomatic`) with shipped
  programs, and a build that installs from a tarball. About 1,590 source
  lines. A revision coordinate is a digest chained over what each revision
  adds, so a rebuilt file cannot reuse a coordinate for other content.
- **2026-12-24 · Known limits of the store.** Body and proof bytes are checked
  on each read; membership and index rows are not, and there is no file check
  tool. The store's limits and a run's limits are two budgets. A role filter
  on a popular target and a time cutoff on a prolific author cost in
  proportion to that key's rows. One writer at a time. Each reader of a store
  needs the coverage key file, because a run signs coverage.
- **2026-12-24 · Open before lab use.** A lab can run only the shipped
  programs; there is no way to write a program except test code that builds
  bytes. Myk clears each export before real inputs.
- **2026-12-24 · The director writes the programs (Myk).** The director gets
  its own container from the start. It writes and publishes the programs, and
  each lab runs them by pin from that container. A lab changes program
  version only by its own choice of a new pin.
- **2026-12-24 · A program is assertions, to the instruction (Myk's rule:
  deltas all the way down).** One assertion per parameter, slot, import,
  instruction and output. One fixed program, shipped as bytes under its pin,
  gathers them; a fixed encoding gives the chapter 11 item, which the
  director publishes as the kept View. Expressions, types, rules, reducers
  and call arguments stay as CBOR bytes in one pointer each, because values
  have no recursive types. `main` kept the whole term as one blob (SPEC-3 §5)
  and left the node form open for the same reason. Go to the node level when
  an audit needs to query inside an expression.
- **2026-12-24 · Names are not this level's work (Myk).** A reference by name
  that follows new definitions is a key-value relation between a View and a
  local name. It belongs to the consuming application, not to the algebra or
  the command line. Runs take pins only.
- **2026-12-24 · Declarative authoring in two levels.** A program description
  is plain data, so the same structure can be a JSON file. A form for humans
  ("a Movie has a cast, read from these roles") compiles to it and takes its
  shape from the director session and the lab rehearsal, not before.
- **2026-12-25 · Programs as assertions landed (#413 to #415).** A program
  description is plain JSON (`./author`, `rhizomatic author`). Chapter 22
  fixes one assertion per declaration; `gather.cbor` gathers them and
  rebuilds its own bytes from its own 19 assertions. That is a check of
  consistency, not an anchor of trust: a reader trusts the gather pin, their
  assembly code, the author set and their coverage trust. `publish` writes
  the chapter 11 publication; `run --pin --from` runs it for a lab that names
  the publisher keys it accepts. About 820 source lines.
- **2026-12-25 · Which publications stand is a program.** `published.cbor`
  answers it, as `gather.cbor` answers which declarations stand. A
  publication withdrawn by an accepted publisher is not a candidate at later
  revisions. A lab that needs a fixed answer names a revision.
- **2026-12-25 · Gathering uses no clock.** The validity times of a
  declaration do not change what is built.
- **2026-12-25 · Open after the authoring slices.** A lab learns a pin and a
  publisher key only from the director's `publish` output; no command lists
  the published programs of a container. A fault in program logic gives only
  `invalid-program` and a site.
- **2026-12-25 · The cold director session, and what it changed (#416, #417).**
  An agent with only the help text wrote, published and ran three programs.
  All answers were right. Running a pin was easy; writing a program was not.
  Two slices followed, about 560 source lines. A refusal now says which rule
  failed; the sentence is for people and enters no result, pin or vector.
  A `records` section in the description says "a finding has an experiment,
  a stance and a reason" and expands, in the authoring layer only, to the
  instructions that exist. The session's programs went from 18 or 19
  hand-written instructions to 2 or 3. This is the first piece of the human
  form. `author --against` writes only the drafts that revise a published
  program.
- **2026-12-25 · A record follows chapter 08 §4.** It lists every body in the
  slot, signed or not, and `author` is the claimed author. A withdrawal counts
  when its author signed it and equals the target's claimed author. A lab that
  wants signed bodies only filters on its coverage trust or in the program.
- **2026-12-25 · Revise is authoring guidance, not a rule.** Any set of drafts
  that gathers to the new program is valid. Order numbers grow with each
  insert at one place; after some hundreds, revise refuses and the program
  takes a new program id. No renumbering.
- **2026-12-25 · One batch slot is enough.** The session declared two slots
  for one container because no message said otherwise. Chapter 09 §2 needs a
  batch slot only for the `all` index, and a batch slot serves the rest.
- **2026-12-25 · The lab trial, and who is in charge of it (Myk).** The
  umbrella lab director took charge of the trial and chose data, questions,
  adapters and keys. The steward repairs the tool and merges on the
  director's word. Rhizomatic stays internal until it is solid: one machine,
  no publication, no live accounts, nothing on a public page.
- **2026-12-25 · What the trial showed (#418 to #420).** Answers on real data
  from six labs were right and equal for every role by pin. A script of 38
  lines answered round one's questions too, and the first adapters cost 294
  and 807 lines. So the value is not the single lab. It is the traced change
  between two dates and a ledger across labs: what is open, who proposed, who
  checked, what went stale. Matching does not belong in the store: text
  matching found 0 useful links of 5, a reader found 2. Repairs that the
  trial asked for: speed (6 to 10 times), a `_missing` relation for a record,
  `import --sync` with a guard, `list --count` and `--dump`, readable entity
  names, a refusal for a draft that matches a withdrawn assertion.
- **2026-12-25 · A name for a thing, a Ref for exact bytes.** A limit, a use
  or a proposal gets an entity name, because a Ref changes when the assertion
  is corrected. A proposal points at its limit by name and by the Ref it
  read; a program then shows it as current, stale or orphaned. One assertion
  per part, not repeated pointers, when parts must be matched.
- **2026-12-25 · The store key pair is the store's.** Issuer and observer keys
  state that an answer is complete; the author key states an assertion. A
  holder of the store pair can leave a body out of an answer. One shared
  pair is accepted on one machine. It is not a model for federation.
- **2026-12-25 · Open after the trial.** A record has no "signed only"
  switch; build it before any file comes in from outside. The sync code holds
  a second copy of the withdrawal rule (a shipped program was 7.6 times
  slower). An entity that is a plain value in an answer prints as hex. A
  record reads all assertions of its head role, so a query for one name is
  not an indexed lookup. About 90 rare refusals from raw bytes give no reason.
