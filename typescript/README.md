# Rhizomatic for TypeScript

This generation 2 alpha has one implementation. Use Node.js 24, Bash for
the shell examples and disposable data. APIs and formats may change.
Generation 1 stores and claims are incompatible.

## Set up

In a new project, install the alpha and try [a first application](#a-first-application).

```sh
npm install rhizomatic@next
node_modules/.bin/rhizomatic --help
```

The shell examples below use checkout paths. For the npm package, in
**each example** replace the `CLI` assignment with `CLI=node_modules/.bin/rhizomatic`
and any `PROG` assignment with `PROG="$PWD/node_modules/rhizomatic/programs"`.

The [offline handoff](https://github.com/bombadil-labs/rhizomatic/tree/main/typescript/trials/handoff)
requires a checkout. To run from source, use the repository root.

```sh
npm --prefix "$PWD/typescript" ci --ignore-scripts
node typescript/src/cli.ts --help
```

Start with `rhizomatic/algebra` for deltas, values and programs.
Add `rhizomatic/store` for local SQLite persistence. The [first
application](#a-first-application) uses just these two until file exchange.

<details>
<summary>All package imports under rhizomatic/</summary>

- Basic authoring and evaluation — `algebra` collects common operations from the specialized imports below
- Claims and transport — `assertion`, `file`, `at`
- Values and programs — `value`, `author`, `program`, `limits`
- Evidence and answers — `coverage`, `result`
- Optional explanation and offline verification — `replay`
- Optional comparison of declared support — `telemetry`
- SQLite — `store`

</details>

## In this guide

1. [Write a first application](#a-first-application) or [create a store](#first-session), [compare runs](#inspect-and-compare) and [understand the keys](#keys).
2. [Read records](#records) and [write a program](#write-a-program).
3. [Publish](#publish-and-run-a-program) or [revise](#revise-a-published-program) a program.
4. [Synchronize drafts](#keep-a-container-in-step-with-your-files) and [set limits](#execution-limits).

## A first application

After installing the npm package, put these three blocks in order in
`first.mjs` in your consuming project and run `node first.mjs`. Each
step also works as a stopping point. The script creates a fresh subdirectory
named `deltas-*` for the databases. You can delete it after inspection.
Node 24 may print a SQLite experimental warning. The signing key lasts
for just this process.

### Write a delta and withdraw it

A device reports a delay. A second signed delta withdraws the report.
The first revision still answers the original question. For a requested
Ref, `existing` tells us whether the revision includes the body. A
withdrawn body still exists but drops out of `standing`. An unknown
revision refuses the read.

```js
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { encodeAssertion, GENERATION, PROFILE, localSigner, refusalWhy, signAssertion } from "rhizomatic/algebra";
import { localStore, storeStanding } from "rhizomatic/store";

function checked(result) {
  if (!result.ok) throw new Error(refusalWhy(result) ?? result.reason);
  return result;
}
const dir = mkdtempSync(join(process.cwd(), "deltas-"));
const device = localSigner(randomBytes(32));
const container = { source: Buffer.from("device"), boundary: Buffer.from("demo") };
function sign(role, target) {
  const { bytes, ref } = checked(encodeAssertion({
    generation: GENERATION, profile: PROFILE, author: device.key,
    authored: null, lower: null, upper: null, pointers: [{ role, target, context: null }]
  }));
  const { proof } = checked(signAssertion(bytes, "author", device));
  return { bytes, proof, ref };
}
const report = sign("delayMs", { kind: "number", numerator: 900n, denominator: 1n });
const withdrawal = sign("negates", { kind: "ref", address: report.ref });
const read = (store, revision, ref = report.ref) => storeStanding({ store, container, revision, refs: [ref] });
const local = localStore(join(dir, "local.sqlite"));
let delay;
try {
  const add = delta => checked(local.importItems(container, [delta.bytes, delta.proof]));
  const first = add(report);
  const second = add(withdrawal);
  const absent = checked(read(local, first.revision, withdrawal.ref));
  const withdrawn = checked(read(local, second.revision));
  assert.deepEqual([absent.existing.length, absent.standing.length], [0, 0]);
  assert.deepEqual([withdrawn.existing.length, withdrawn.standing.length], [1, 0]);
  delay = checked(read(local, first.revision)).standing[0].pointers[0].target;
  assert.equal(read(local, randomBytes(32)).reason, "incomplete");
  console.log("Original delay in ms", Number(delay.numerator) / Number(delay.denominator));
} finally { local.close(); }
```

### Change the rule

Pass the original reading to two programs. Each keeps rows above its
own limit. The programs take the whole input as an argument and have
no permission to read from a store. The empty lists supply no context
columns, slot assignments or restrictions. The callback approves all
execution requests here. These programs have no imports.

```js
import {
  E, Op, T, encodeProgram, rel, checkProgram, runProgramObserved, runResult, makeValue, setSize
} from "rhizomatic/algebra";

const readings = T.set(T.record({ ms: T.number }));
const input = checked(makeValue(readings, [[["ms", delay]]])).value;
function alerts(limit) {
  const over = E.gt(E.field(E.row, "ms"), E.literal(T.number, limit));
  const { bytes } = checked(encodeProgram({
    parameters: [{ name: "data", kind: "relation", type: readings }],
    instructions: [{ name: "slow", ...Op.where(rel("data"), over) }],
    outputs: [{ name: "alerts", type: readings, relation: rel("slow", "rows") }]
  }));
  const { plan } = checked(checkProgram(bytes));
  const { run } = checked(runProgramObserved(plan, [["data", input]], ["alerts"],
    "answer", null, [], [], [], decision => decision.kind === "execution"));
  return setSize(runResult(run, 0).value);
}
console.log("Alerts at 800 and 1000 ms", alerts(800), alerts(1000));
```

Try a limit of 900. Change `E.gt` (above) to `E.ge` (at or above).
Only the second rule raises an alert at the boundary.

### Exchange signed deltas by file

Send the report, then the withdrawal. Both stores run in one process
so we can pass the expected Refs directly. In a real exchange, establish
them independently. The receiver verifies the author's signature
and imports only the requested body and its verified proofs. The answer
describes what this store has received. A file cannot establish that
the sender disclosed every withdrawal.

```js
import { exportClaim, receiveClaim } from "rhizomatic/file";

const send = delta => checked(exportClaim(delta.bytes, [delta.proof])).bytes;
const remote = localStore(join(dir, "remote.sqlite"));
function receive(file, ref) {
  const claim = checked(receiveClaim([file], ref));
  assert.ok(claim.author && claim.body);
  const { revision } = checked(remote.importItems(container, [claim.body, ...claim.verified]));
  return checked(read(remote, revision)).standing.length;
}
try {
  console.log("Reports before and after withdrawal",
    receive(send(report), report.ref), receive(send(withdrawal), withdrawal.ref));
} finally { remote.close(); }
```

Expect a delay of 900, alert counts of 1 and 0, then report counts of 1
and 0. For a CLI example with offline verification, continue below.

### Reopening a store

`localStore(path)` and CLI `import` (including sync dry runs) can initialize
a store. Use `localStore(path, { create: false })` to require an existing
store and still allow writes. A missing file or a SQLite file without a
schema raises `StoreError` with reason `missing-store`. Check the expected
revision separately to detect a different or outdated store. The CLI
requires an existing store for `list`, `publish`, `author --against` and
`run` when reading containers or resolving a pin.

## First session

Run in a clean directory. Every key created or shown here (including curator `J`) is a disposable rehearsal key anyone can use (`--help` lists flags and JSON shapes, and `<command> --help` prints one command's usage, options and example). Results go to stdout as JSON only; messages and warnings go to stderr.

```sh
WORK=$(mktemp -d); CLI="node typescript/src/cli.ts"; PROG="$PWD/typescript/programs"
$CLI keys --out "$WORK/keys.json" > "$WORK/pub.json"           # creates mode-0600 rehearsal keys
$CLI describe "$PROG/one.cbor" > "$WORK/desc.json"             # prints pin, 3 params, 4 slots, 2 outputs, 1 import
node -e 'const fs = require("node:fs"), w = process.argv[1], k = JSON.parse(fs.readFileSync(`${w}/keys.json`, "utf8"));
  k.curator = { seed: "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb" };
  fs.writeFileSync(`${w}/keys.json`, JSON.stringify(k, null, 2));
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: k.issuer.public, observer: k.observer.public }] };
  fs.writeFileSync(`${w}/config.json`, JSON.stringify({ store: "./lab.sqlite", keys: "./keys.json", containers: { res: { source: "res", boundary: "01" }, eng: { source: "eng", boundary: "02" } }, trust }));
  fs.writeFileSync(`${w}/verify.json`, JSON.stringify({ trust }));
  fs.writeFileSync(`${w}/res1.json`, JSON.stringify([{ author: "author", pointers: [{ role: "kind", target: { kind: "text", value: "run" }, context: null }, { role: "elapsedMs", target: { kind: "number", numerator: 1000, denominator: 1 }, context: null }] }]));
  fs.writeFileSync(`${w}/eng1.json`, JSON.stringify([{ author: "author", pointers: [{ role: "limitSeconds", target: { kind: "number", numerator: 4, denominator: 5 }, context: null }] }]));' "$WORK"
$CLI import --config "$WORK/config.json" --container res --draft "$WORK/res1.json" > "$WORK/res.json"   # res rev 1: report O1 (1000 ms)
$CLI import --config "$WORK/config.json" --container eng --draft "$WORK/eng1.json" > "$WORK/eng1.out.json" # eng rev 1: budget E (4/5 s)
node -e 'const fs = require("node:fs"), [w, p] = process.argv.slice(1), j = (f) => JSON.parse(fs.readFileSync(`${w}/${f}`, "utf8"));
  const o1 = j("res.json").refs[0], e = j("eng1.out.json").refs[0], au = j("pub.json").publicKeys.author;
  const map = (b) => ({ author: "curator", pointers: [{ role: "measurement", target: { kind: "ref", address: o1 }, context: null }, { role: "budget", target: { kind: "ref", address: e }, context: null }, { role: "basis", target: { kind: "entity", name: b }, context: null }] });
  fs.writeFileSync(`${w}/eng2.json`, JSON.stringify([map("01"), map("02")]));
  const base = { imports: [`${p}/policy.cbor`], answers: ["verdicts"], candidates: ["support"],
    arguments: { report: o1, budget: e, g: { revision: "00".repeat(31) + "01", roster: { edition: "01", members: [au], use: { account: "lab", lab: "4c", purpose: "report", scope: "75" } } } },
    slots: { lab: ["res"], engineering: ["eng"], maps: ["eng"], changes: ["eng"] } };
  fs.writeFileSync(`${w}/in.json`, JSON.stringify(base));
  fs.writeFileSync(`${w}/dir.json`, JSON.stringify({ ...base, slots: { ...base.slots, changes: ["eng", "res"] } }));' "$WORK" "$PROG"
$CLI import --config "$WORK/config.json" --container eng --draft "$WORK/eng2.json" > "$WORK/eng2.out.json" # eng rev 2: mappings a, b
node -e 'const fs = require("node:fs"), b = JSON.parse(fs.readFileSync(process.argv[1], "utf8")).refs[1];
  fs.writeFileSync(process.argv[2], JSON.stringify([{ author: "curator", pointers: [{ role: "negates", target: { kind: "ref", address: b }, context: null }] }]));' "$WORK/eng2.out.json" "$WORK/eng3.json"
$CLI import --config "$WORK/config.json" --container eng --draft "$WORK/eng3.json" > "$WORK/eng3.out.json" # eng rev 3: withdraws b
$CLI list --config "$WORK/config.json" > "$WORK/list.json"                                                  # res head 1, eng head 3
$CLI run --config "$WORK/config.json" --program "$PROG/one.cbor" --input "$WORK/in.json" --rev eng=2 --rev res=1 --export "$WORK/one-r2.cbor" > "$WORK/one2.json" # verdict true, witnesses [a, b]
$CLI run --config "$WORK/config.json" --program "$PROG/one.cbor" --input "$WORK/in.json" --rev eng=3 --rev res=1 --export "$WORK/one-r3.cbor" > "$WORK/one3.json" # verdict true, witness [a]
$CLI verify --config "$WORK/verify.json" --file "$WORK/one-r3.cbor" > "$WORK/ver.json"                     # offline verify (trust only): verified true
$CLI compare --config "$WORK/verify.json" --before "$WORK/one-r2.cbor" --after "$WORK/one-r3.cbor" > "$WORK/cmp-rev.json"  # verdict fixed, removedSupport [b]
$CLI run --config "$WORK/config.json" --program "$PROG/two.cbor" --input "$WORK/in.json" --rev eng=3 --rev res=1 --export "$WORK/two-r3.cbor" > "$WORK/two3.json" # verdicts [] (Two needs 2 witnesses)
$CLI compare --config "$WORK/verify.json" --before "$WORK/one-r3.cbor" --after "$WORK/two-r3.cbor" > "$WORK/cmp-rule.json" # removedVerdicts [true]
$CLI explain --config "$WORK/verify.json" --file "$WORK/one-r3.cbor" --output support --row 0 > "$WORK/exp.json"           # traces witness a to O1, E, a
$CLI run --config "$WORK/config.json" --program "$PROG/one.cbor" --input "$WORK/dir.json" > "$WORK/dir.out.json"           # director union over eng & res, no write
echo "Session outputs kept in $WORK"
```

## What to retain

Choose before running. Every level checks authorization, evidence and
consistency across the run. A successful empty answer means the program
found no matching rows. A refusal such as `incomplete` gives no answer.

- **Read an answer.** Use `runProgramObserved` from `algebra` at
  `"answer"`. This skips building a portable explanation or replay.
- **Compare support.** Designate an already demanded witness output as
  a candidate and request `"candidates"` on both runs. Use `encodeObservation`
  from `result` and keep the result bytes, program pins, labels and unit
  counted. Use `compareSupport` from `telemetry` to compare the snapshots.
  Two snapshots cannot tell you everything that happened in between.
- **Explain a decision.** Use `runBasis` from `replay`. Keep the Basis
  and the pinned programs to reconstruct the dependencies, including
  rejected alternatives and completed misses.
- **Verify offline.** Use `runReplay` from `replay` and retain the authorized
  export made with `exportReplay` from `file`. The CLI's `run` command builds
  a replay even without `--export`. Supply `--export` to keep the file. A
  recipient also needs the expected identity of the run, their own trust
  choices and permission to use the evidence.

An answer alone cannot recover discarded evidence. A later fetch can
support a new run, but cannot fill a gap in an offline replay.

## Inspect and compare

When two readers use different coverage keys, choose a verification config
for each export. Establish both trust choices independently of the files.

```sh
$CLI compare --before a.cbor --config verify-a.json --after b.cbor --after-config verify-b.json
```

Without `--after-config`, `--config` applies to both exports. Each accepted
issuer needs a pinned observation in its own export. Combining the two
lists would require both issuers on each side. For each resource the lower
of the two `verifyLimits` applies throughout, including defaults for omitted
fields. Check that the questions and witness units mean the same thing.

The six change lists can all be empty when the outcome is `changes`.
A verdict flip appears as a removal and an addition. Support changes
count only for question and verdict pairs present on both sides.

When a rule receives rows from its caller, `explain` follows the rows back to the caller’s reads. A relation supplied directly as a root input has no earlier read to show.
In `explain` output, each `reads` entry includes `program` (`root` or `root/<call>:<import>/...`), `instructionName`, and `operation` alongside `instruction`; reads from two call instances appear as two entries even when they share an instruction ordinal and Basis entry.
In `compare` output, when a removed verdict or support row traces to an assertion newly suppressed in `after`, an optional `withdrawals` array lists `{ change, withdrawn, by }` with both assertion Refs. When an added verdict or support row traces to assertions absent from the `before` export, an optional `additions` array lists `{ change, added }` with each new assertion Ref.

## Keys

- **Author key:** belongs to a role and signs assertions (detached chapter 03 proofs). Each role keeps its own `author` seed (and any extra role keys, such as `curator`) in its `keys.json`.
- **Issuer and observer keys:** belong to the store and sign coverage receipts and observations (chapter 06) stating that a query answer is complete at a revision.
- **Shared store file:** on one shared SQLite file with the CLI, all roles use one store `(issuer, observer)` pair in their `keys.json` and `trust.accepted`. Chapter 06 requires a pinned observation from every accepted pair, and the local store signs with one pair.
- **What a signature shows:** a signature shows which key wrote an assertion. It does not show that two keys belong to two independent parties. One holder can have many keys.
- **Trust boundary:** a holder of the store pair can vouch for completeness of any container trusted under that pair, and cannot forge another role's signed assertions (signed proofs and same-author withdrawals require the author's private seed; note that `records` lists bare bodies in a slot unless the record sets `"signed": true` or the program checks the `proof` index). A holder of the store pair can also sign a receipt for an answer that leaves out a body: leaving out a withdrawal brings a withdrawn assertion back, and leaving out an assertion hides it (chapter 06, "An observer who omits a receipt can mislead"), so the store pair must be held only by parties that every reader of the store trusts for completeness.
- **Signature checks:** a signature by a key that the tool derived from a seed in the key file is checked once when the key is first used, and not on every use; a signature by any other signer is checked every time it is made. Offline `verify` checks every proof in an export.

## Records

Declare a standing assertion shape under `"records"` to avoid writing the standing and pointer-extraction boilerplate by hand. `author --expand` prints the expanded program; `author` compiles it directly, declaring one `batch` slot per source. By default a record lists every standing body in the slot whose position-0 pointer has role `head`, signed or not, and its `author` header field is the claimed author; an unsigned withdrawal of a signed body has no effect. Set `"signed": true` on a record to keep only assertions that carry a valid proof by their claimed author (a co-signer's proof alone does not count); an unsigned body gives no row whether or not it is withdrawn. At most one field may use the `head` role, and it reads position 0 only (later pointers with the `head` role are ignored by that field and reported as `"head-repeated"` in `<name>_missing` when `"missing": true`); two fields sharing a role are refused. Mark an optional field as `[role, kind, "optional"]` (row field type `option`, printed as `null` or `{"some": v}`); an assertion lacking it or carrying a wrong target kind still gives a row with `null`. Set `"missing": true` on a record to also emit `<name>_missing` with `{ field, ref }`: with `"signed": true`, for each standing assertion with `head` and no valid proof by its claimed author (field `"unsigned"`); and for each remaining standing assertion that lacks a required field, carries any wrong-kind pointer on a required or optional field, or repeats the `head` role after position 0:

```sh
WORK=$(mktemp -d); CLI="node typescript/src/cli.ts"
$CLI keys --out "$WORK/keys.json" > "$WORK/pub.json"
node -e 'const fs = require("node:fs"), w = process.argv[1], p = JSON.parse(fs.readFileSync(`${w}/pub.json`, "utf8")).publicKeys;
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: p.issuer, observer: p.observer }] };
  fs.writeFileSync(`${w}/config.json`, JSON.stringify({ store: "./lab.sqlite", keys: "./keys.json", containers: { res: { source: "res", boundary: "01" } }, trust }));
  fs.writeFileSync(`${w}/findings.json`, JSON.stringify({ records: [{ name: "finding", from: "res", head: "cites", fields: { experiment: ["cites", "entity"], stance: ["stance", "text"], reason: ["reason", "text"] } }],
    outputs: [{ name: "findings", type: { kind: "set", of: { kind: "record", fields: [["experiment", { kind: "entity" }], ["reason", { kind: "text" }], ["ref", { kind: "ref" }], ["stance", { kind: "text" }]] } }, relation: ["finding", "rows"] }] }));
  fs.writeFileSync(`${w}/res1.json`, JSON.stringify([{ author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e001" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }, { role: "reason", target: { kind: "text", value: "replicated" }, context: null }] }, { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e002" }, context: null }, { role: "stance", target: { kind: "text", value: "contradicts" }, context: null }, { role: "reason", target: { kind: "text", value: "warm cache" }, context: null }] }]));
  fs.writeFileSync(`${w}/in.json`, JSON.stringify({ arguments: {}, slots: { res: ["res"] }, answers: ["findings"], batch: true }));' "$WORK"
$CLI author --spec "$WORK/findings.json" --expand > "$WORK/expanded.json"
$CLI author --spec "$WORK/findings.json" --out "$WORK/findings.cbor" > "$WORK/authored.json"
$CLI import --config "$WORK/config.json" --container res --draft "$WORK/res1.json" > "$WORK/imp1.json"
node -e 'const fs = require("node:fs"), ref = JSON.parse(fs.readFileSync(process.argv[1], "utf8")).refs[1]; fs.writeFileSync(process.argv[2], JSON.stringify([{ author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: ref }, context: null }] }]));' "$WORK/imp1.json" "$WORK/res2.json"
$CLI import --config "$WORK/config.json" --container res --draft "$WORK/res2.json" > "$WORK/imp2.json"
$CLI run --config "$WORK/config.json" --program "$WORK/findings.cbor" --input "$WORK/in.json" > "$WORK/out.json"
```

Add `"key": { "role": "<role>", "target": <target> }` to a record to read through the `incoming` index instead of scanning the slot. `<target>` is a typed constant target (`{ "kind": ... }`), a scalar or `target` value parameter (`{ "param": "<name>" }`), or a field of an earlier record in `"records"` (`{ "from": "<record>", "field": "<field>" }`, including `"ref"`, optional fields, and declared header fields). When `key.role` equals `head`, only position-0 pointers match; otherwise pointers at any position match and the assertion must still have `head` at position 0. Keyed records apply the same withdrawal, `"signed"`, field, `"optional"`, and `"missing"` rules as unkeyed records (a non-head field sharing `key.role` extracts only values matching the requested key target(s) while `"missing": true` still reports any wrong-kind pointer on that role; a field sharing `key.role` with a kind different from a statically known key kind is refused, while a `target`-typed parameter checks kind only at run time, where a mismatched runtime target yields no extracted value for that field), and a slot used only by keyed records is auto-declared `"indexed"` (so `run --input` needs no `"batch": true`). A keyed record's coverage proves absence only for the queried `(role, target)` keys in the bound containers rather than across the whole container, so `match absent` against a keyed record is sound only for targets in that record's key. A batch absence rests on an `all` receipt per container and cross-row consistency checks across every returned body (`spec/alg2/04-coverage.md` §4), whereas a keyed absence rests only on the `incoming` receipts for the keys it asked about; against the local store both agree, while against a coverage authority that omits bodies the batch form has more ways to detect the omission.

A stored proof whose signature does not verify is ignored by the `proof` index, as the spec requires; commands that read the store's `proof` index warn on stderr when any stored proof they read is ignored, naming the container, counts, and up to five Refs with their first role. An assertion with no other valid proof by its author is treated as unsigned, and a withdrawal resting on such a proof does not count, so what it withdrew stands. With `"signed": true` and `"missing": true`, such an assertion also appears as `"unsigned"` in `<name>_missing`, which today cannot tell no proof from a proof that did not verify.

### Answer JSON (breaking for readers of bare strings)

In `run`, `compare`, and `explain` (and `list --dump` targets), `bool`, `text`, and safe integers stay plain JSON; every other scalar value (`entity`, `ref`, `key`, `time`, non-safe or rational `number`, `bytes`, `external`, `occurrence`) and every `target` prints as `{"kind", ...}` matching drafts (`entity` keeps `name` hex and adds `text` when clean UTF-8; numbers use `numerator`/`denominator`; times use `microseconds`). Every printed value parses back as an argument in `--input`. A fraction is reduced on the way in (gcd, sign on the numerator) in drafts, program descriptions and `--input`, so what is stored and printed can differ in spelling from what was written (`18/1000` is stored and printed as `9/500`); two spellings of the same number in a set literal are duplicates and are refused (`1/2` and `2/4`; `2` and `4/2`). Canonical files brought in with `import --file` are not changed, so an unreduced fraction in canonical bytes stays refused. A record or an option in an answer is read by the output type; a record with fields named `kind` and `name` prints like a typed scalar, and only the output type tells them apart.

| Kind | Before | After |
|---|---|---|
| `ref` | `"<64-hex>"` | `{"kind":"ref","address":"<64-hex>"}` |
| `entity` (clean UTF-8 / raw) | `"38"`, `"e001"` | `{"kind":"entity","name":"38","text":"8"}`, `{"kind":"entity","name":"e001"}` |
| `number` (safe int / fraction) | `"38"`, `"4/5"` | `38`, `{"kind":"number","numerator":"4","denominator":"5"}` |

### Compare a record program

To use `compare` on a record program, project two outputs: a verdict relation with rows `{ question, verdict }` in `answers` (`--verdict`), and a support relation with rows `{ question, verdict, witness }` in `candidates` (`--support`):

```sh
WORK=$(mktemp -d); CLI="node typescript/src/cli.ts"
$CLI keys --out "$WORK/keys.json" > "$WORK/pub.json"
node -e 'const fs = require("node:fs"), w = process.argv[1], p = JSON.parse(fs.readFileSync(`${w}/pub.json`, "utf8")).publicKeys;
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: p.issuer, observer: p.observer }] };
  fs.writeFileSync(`${w}/config.json`, JSON.stringify({ store: "./lab.sqlite", keys: "./keys.json", containers: { res: { source: "res", boundary: "01" } }, trust }));
  fs.writeFileSync(`${w}/verify.json`, JSON.stringify({ trust }));
  fs.writeFileSync(`${w}/prog.json`, JSON.stringify({
    records: [{ name: "finding", from: "res", head: "cites", fields: { study: ["cites", "entity"], stance: ["stance", "text"] } }],
    instructions: [
      { name: "sup", op: "project", input: ["finding", "rows"], expr: ["record", [["question", ["field", ["row"], "study"]], ["verdict", ["field", ["row"], "stance"]], ["witness", ["field", ["row"], "ref"]]]] },
      { name: "ver", op: "project", input: ["sup", "rows"], expr: ["record", [["question", ["field", ["row"], "question"]], ["verdict", ["field", ["row"], "verdict"]]]] }
    ],
    outputs: [
      { name: "verdicts", type: { kind: "set", of: { kind: "record", fields: [["question", { kind: "entity" }], ["verdict", { kind: "text" }]] } }, relation: ["ver", "rows"] },
      { name: "support", type: { kind: "set", of: { kind: "record", fields: [["question", { kind: "entity" }], ["verdict", { kind: "text" }], ["witness", { kind: "ref" }]] } }, relation: ["sup", "rows"] }
    ]
  }));
  fs.writeFileSync(`${w}/r1.json`, JSON.stringify([{ author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "study/alpha" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }] }]));
  fs.writeFileSync(`${w}/r2.json`, JSON.stringify([{ author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "study/beta" }, context: null }, { role: "stance", target: { kind: "text", value: "contradicts" }, context: null }] }]));
  fs.writeFileSync(`${w}/in.json`, JSON.stringify({ arguments: {}, slots: { res: ["res"] }, answers: ["verdicts"], candidates: ["support"], batch: true }));' "$WORK"
$CLI author --spec "$WORK/prog.json" --out "$WORK/prog.cbor" > "$WORK/authored.json"
$CLI import --config "$WORK/config.json" --container res --draft "$WORK/r1.json" > "$WORK/i1.json"
$CLI import --config "$WORK/config.json" --container res --draft "$WORK/r2.json" > "$WORK/i2.json"
$CLI run --config "$WORK/config.json" --program "$WORK/prog.cbor" --input "$WORK/in.json" --rev res=1 --export "$WORK/r1.cbor" > "$WORK/run1.json"
$CLI run --config "$WORK/config.json" --program "$WORK/prog.cbor" --input "$WORK/in.json" --rev res=2 --export "$WORK/r2.cbor" > "$WORK/run2.json"
$CLI compare --config "$WORK/verify.json" --before "$WORK/r1.cbor" --after "$WORK/r2.cbor" --verdict verdicts --support support > "$WORK/cmp.json"
```

## Write a program

Describe a program as plain JSON, compile it with `author`, inspect it with `describe`, and run it on a local container. Run `node typescript/src/cli.ts author --reference` (or `rhizomatic author --reference`) to print all operations, result labels, expressions, reducers, and index schemas as JSON:

```sh
WORK=$(mktemp -d); CLI="node typescript/src/cli.ts"
cat <<'EOF' > "$WORK/census.json"
{
  "parameters": [
    { "name": "ask", "kind": "relation", "type": { "kind": "set", "of": { "kind": "record", "fields": [] } } }
  ],
  "slots": [
    { "name": "u", "mode": "batch" }
  ],
  "instructions": [
    { "name": "check", "op": "probe", "slot": "u", "index": "all", "keys": ["ask"] },
    { "name": "fetch", "op": "read", "slot": "u", "index": "all", "keys": ["ask"] },
    {
      "name": "refs",
      "op": "project",
      "input": ["fetch", "rows"],
      "expr": ["record", [["ref", ["field", ["field", ["row"], "value"], "ref"]]]]
    }
  ],
  "outputs": [
    { "name": "catalog", "type": { "kind": "set", "of": { "kind": "record", "fields": [["ref", { "kind": "ref" }]] } }, "relation": ["refs", "rows"] },
    { "name": "reports", "type": { "kind": "set", "of": { "kind": "record", "fields": [["component", { "kind": "text" }], ["disposition", { "kind": "text" }], ["key", { "kind": "record", "fields": [] }], ["qualification", { "kind": "text" }]] } }, "relation": ["check", "rows"] },
    {
      "name": "headers",
      "type": {
        "kind": "set",
        "of": {
          "kind": "record",
          "fields": [
            ["key", { "kind": "record", "fields": [] }],
            ["value", { "kind": "record", "fields": [["author", { "kind": "key" }], ["authored", { "kind": "option", "of": { "kind": "time" } }], ["generation", { "kind": "number" }], ["lower", { "kind": "option", "of": { "kind": "time" } }], ["profile", { "kind": "text" }], ["ref", { "kind": "ref" }], ["upper", { "kind": "option", "of": { "kind": "time" } }]] }]
          ]
        }
      },
      "relation": ["fetch", "rows"]
    }
  ]
}
EOF
$CLI author --spec "$WORK/census.json" --out "$WORK/census.cbor" > "$WORK/authored.json"
$CLI describe "$WORK/census.cbor" > "$WORK/desc.json"
$CLI keys --out "$WORK/keys.json" > "$WORK/pub.json"
node -e 'const fs = require("node:fs"), w = process.argv[1], p = JSON.parse(fs.readFileSync(`${w}/pub.json`, "utf8")).publicKeys;
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: p.issuer, observer: p.observer }] };
  fs.writeFileSync(`${w}/config.json`, JSON.stringify({ store: "./lab.sqlite", keys: "./keys.json", containers: { lab: { source: "lab", boundary: "01" } }, trust }));
  fs.writeFileSync(`${w}/draft.json`, JSON.stringify([{ author: "author", pointers: [{ role: "note", target: { kind: "text", value: "hello" }, context: null }] }]));
  fs.writeFileSync(`${w}/in.json`, JSON.stringify({ arguments: { ask: [{}] }, slots: { u: ["lab"] }, answers: ["catalog", "reports"], candidates: ["headers"], batch: true }));' "$WORK"
$CLI import --config "$WORK/config.json" --container lab --draft "$WORK/draft.json" > "$WORK/imp.json"
$CLI run --config "$WORK/config.json" --program "$WORK/census.cbor" --input "$WORK/in.json" > "$WORK/out.json"
```

## Publish and run a program

A director authors and publishes programs in its own container under its own key file; a lab uses a separate key file and takes the program pin and the director's public key (lowercase hex) from the director's `publish` output (`pub-one.json`):

```sh
WORK=$(mktemp -d); CLI="node typescript/src/cli.ts"; PROG="$PWD/typescript/programs"
$CLI keys --out "$WORK/director-keys.json" > "$WORK/dir-pub.json"
$CLI keys --out "$WORK/lab-keys.json" > "$WORK/lab-pub.json"
node -e 'const fs = require("node:fs"), w = process.argv[1], j = (f) => JSON.parse(fs.readFileSync(`${w}/${f}`, "utf8")), dk = j("director-keys.json"), lk = j("lab-keys.json");
  lk.issuer = dk.issuer; lk.observer = dk.observer; lk.curator = { seed: "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb" };
  fs.writeFileSync(`${w}/lab-keys.json`, JSON.stringify(lk, null, 2), { mode: 0o600 });
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: dk.issuer.public, observer: dk.observer.public }] }, containers = { director: { source: "director", boundary: "01" }, res: { source: "res", boundary: "02" }, eng: { source: "eng", boundary: "03" } };
  fs.writeFileSync(`${w}/director-config.json`, JSON.stringify({ store: "./lab.sqlite", keys: "./director-keys.json", containers, trust }));
  fs.writeFileSync(`${w}/lab-config.json`, JSON.stringify({ store: "./lab.sqlite", keys: "./lab-keys.json", containers, trust })); fs.writeFileSync(`${w}/verify.json`, JSON.stringify({ trust }));
  fs.writeFileSync(`${w}/res.json`, JSON.stringify([{ author: "author", pointers: [{ role: "kind", target: { kind: "text", value: "run" }, context: null }, { role: "elapsedMs", target: { kind: "number", numerator: 1000, denominator: 1 }, context: null }] }]));
  fs.writeFileSync(`${w}/eng.json`, JSON.stringify([{ author: "author", pointers: [{ role: "limitSeconds", target: { kind: "number", numerator: 4, denominator: 5 }, context: null }] }]));' "$WORK"
# Director: author, import and publish policy and alert (which imports policy)
$CLI author --spec "$PROG/policy.json" --drafts "$WORK/pol.json" --program-id policy > "$WORK/a-pol.json"
$CLI author --spec "$PROG/one.json" --drafts "$WORK/one.json" --program-id alert > "$WORK/a-one.json"
$CLI import --config "$WORK/director-config.json" --container director --draft "$WORK/pol.json" > "$WORK/i-pol.json"
$CLI import --config "$WORK/director-config.json" --container director --draft "$WORK/one.json" > "$WORK/i-one.json"
$CLI publish --config "$WORK/director-config.json" --container director --program-id policy > "$WORK/pub-pol.json"
$CLI publish --config "$WORK/director-config.json" --container director --program-id alert > "$WORK/pub-one.json"
# Lab: import data, run alert by pin and director's lowercase hex key, verify offline
$CLI import --config "$WORK/lab-config.json" --container res --draft "$WORK/res.json" > "$WORK/res.out.json"
$CLI import --config "$WORK/lab-config.json" --container eng --draft "$WORK/eng.json" > "$WORK/eng1.out.json"
node -e 'const fs = require("node:fs"), w = process.argv[1], j = (f) => JSON.parse(fs.readFileSync(`${w}/${f}`, "utf8")), o1 = j("res.out.json").refs[0], e = j("eng1.out.json").refs[0], au = j("lab-pub.json").publicKeys.author;
  fs.writeFileSync(`${w}/map.json`, JSON.stringify([{ author: "curator", pointers: [{ role: "measurement", target: { kind: "ref", address: o1 }, context: null }, { role: "budget", target: { kind: "ref", address: e }, context: null }, { role: "basis", target: { kind: "entity", name: "01" }, context: null }] }]));
  fs.writeFileSync(`${w}/in.json`, JSON.stringify({ answers: ["verdicts"], candidates: ["support"], arguments: { report: o1, budget: e, g: { revision: "00".repeat(31) + "01", roster: { edition: "01", members: [au], use: { account: "lab", lab: "4c", purpose: "report", scope: "75" } } } }, slots: { lab: ["res"], engineering: ["eng"], maps: ["eng"], changes: ["eng"] } }));' "$WORK"
$CLI import --config "$WORK/lab-config.json" --container eng --draft "$WORK/map.json" > "$WORK/eng2.out.json"
read -r PIN REV PUB < <(node -pe 'const p = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")); `${p.pin} ${p.rev} ${p.publisher}`' "$WORK/pub-one.json")
$CLI run --config "$WORK/lab-config.json" --pin "$PIN" --from "director@$REV" --publisher "$PUB" --input "$WORK/in.json" --export "$WORK/run.cbor" > "$WORK/run.json"
$CLI verify --config "$WORK/verify.json" --file "$WORK/run.cbor" > "$WORK/ver.json"
```

## Revise a published program

Use `--against <container>` to emit only the withdrawals and new declarations needed to move a published program to a new description. Unchanged declarations keep their `order`, and inserts receive rational orders between their neighbours; the old pin stays runnable:

```sh
WORK=$(mktemp -d); CLI="node typescript/src/cli.ts"
$CLI keys --out "$WORK/keys.json" > "$WORK/pub.json"
node -e 'const fs = require("node:fs"), w = process.argv[1], p = JSON.parse(fs.readFileSync(`${w}/pub.json`, "utf8")).publicKeys;
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: p.issuer, observer: p.observer }] }, t = { kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } };
  fs.writeFileSync(`${w}/config.json`, JSON.stringify({ store: "./lab.sqlite", keys: "./keys.json", containers: { director: { source: "director", boundary: "01" } }, trust }));
  fs.writeFileSync(`${w}/v1.json`, JSON.stringify({ parameters: [{ name: "r", kind: "relation", type: t }], instructions: [{ name: "a", op: "where", input: ["r"], expr: ["gt", ["field", ["row"], "n"], ["literal", { kind: "number" }, 0]] }, { name: "b", op: "project", input: ["a", "rows"], expr: ["record", [["n", ["field", ["row"], "n"]]]] }], outputs: [{ name: "out", type: t, relation: ["b", "rows"] }] }));
  fs.writeFileSync(`${w}/v2.json`, JSON.stringify({ parameters: [{ name: "r", kind: "relation", type: t }], instructions: [{ name: "a", op: "where", input: ["r"], expr: ["gt", ["field", ["row"], "n"], ["literal", { kind: "number" }, 0]] }, { name: "mid", op: "where", input: ["a", "rows"], expr: ["lt", ["field", ["row"], "n"], ["literal", { kind: "number" }, 10]] }, { name: "b", op: "project", input: ["mid", "rows"], expr: ["record", [["n", ["field", ["row"], "n"]]]] }], outputs: [{ name: "out", type: t, relation: ["b", "rows"] }] }));
  fs.writeFileSync(`${w}/in.json`, JSON.stringify({ arguments: { r: [{ n: 5 }, { n: 20 }] }, slots: {}, answers: ["out"] }));' "$WORK"
$CLI author --spec "$WORK/v1.json" --drafts "$WORK/v1.drafts.json" --program-id filt > "$WORK/a1.json"
$CLI import --config "$WORK/config.json" --container director --draft "$WORK/v1.drafts.json" > "$WORK/i1.json"
$CLI publish --config "$WORK/config.json" --container director --program-id filt > "$WORK/pub1.json"
$CLI author --spec "$WORK/v2.json" --program-id filt --against director --config "$WORK/config.json" --drafts "$WORK/patch.json" > "$WORK/rev.json"
$CLI import --config "$WORK/config.json" --container director --draft "$WORK/patch.json" > "$WORK/i2.json"
$CLI publish --config "$WORK/config.json" --container director --program-id filt > "$WORK/pub2.json"
read -r PIN1 PIN2 PUB < <(node -pe 'const fs = require("node:fs"), j = (f) => JSON.parse(fs.readFileSync(f, "utf8")); `${j(process.argv[1]).pin} ${j(process.argv[2]).pin} ${j(process.argv[1]).publisher}`' "$WORK/pub1.json" "$WORK/pub2.json")
$CLI run --config "$WORK/config.json" --pin "$PIN1" --from director --publisher "$PUB" --input "$WORK/in.json" > "$WORK/run1.json"
$CLI run --config "$WORK/config.json" --pin "$PIN2" --from director --publisher "$PUB" --input "$WORK/in.json" > "$WORK/run2.json"
```

## Keep a container in step with your files

`import --draft` warns and exits `3` without writing when a draft matches an assertion already withdrawn in the container (unless `--allow-withdrawn` is given). Two repairs exist: withdraw the withdrawal, or give the new state its own `authored` time so that it is a different assertion; prefer giving a distinct `authored` time for state that has a time.

Use `import --draft --sync` (preview with `--dry-run`) to match a container to a draft file in one revision. It signs with the drafts' `author` key (all drafts in the file must share one author) and acts only on assertions whose head role is neither `negates` nor in the reserved `rhizomatic.*` namespace: it adds missing drafts (and missing author proofs on existing bodies), revives withdrawn matches, and withdraws this author's standing non-reserved assertions absent from the file. Drafts with `negates` or `rhizomatic.*` head roles are refused (use `author`/`publish` for `rhizomatic.*`, and omit assertions to withdraw them). Without `--allow-mass-withdrawal`, sync refuses an empty file, and refuses a plan that withdraws 2 or more assertions that are half or more of this author's standing non-reserved assertions, or more than 10 that are more than 20% of them. So a file that was cut short stops, also for a small set; one withdrawal always passes. An edited assertion counts as one withdrawal and one addition. `--dry-run` prints such a plan in full, with the refusal in `wouldRefuse`; read it, then pass the flag. Use `list --container <name> --dump [--author <key>]` (no default limit; an explicit `--limit` that omits rows exits `4`) to dump standing assertions in draft shape; in a multi-author container, filter with `--author` before feeding the dump back into `--sync`:

```sh
WORK=$(mktemp -d); CLI="node typescript/src/cli.ts"
$CLI keys --out "$WORK/keys.json" > "$WORK/pub.json"
node -e 'const fs = require("node:fs"), w = process.argv[1], p = JSON.parse(fs.readFileSync(`${w}/pub.json`, "utf8")).publicKeys, z = "00".repeat(32);
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: p.issuer, observer: p.observer }] };
  fs.writeFileSync(`${w}/config.json`, JSON.stringify({ store: "./lab.sqlite", keys: "./keys.json", containers: { lab: { source: "lab", boundary: "01" } }, trust }));
  fs.writeFileSync(`${w}/drafts.json`, JSON.stringify([
    { author: "author", pointers: [{ role: "state", target: { kind: "text", value: "ready" }, context: null }, { role: "ok", target: { kind: "bool", value: true }, context: null }, { role: "ratio", target: { kind: "number", numerator: 4, denominator: 5 }, context: null }, { role: "at", target: { kind: "time", microseconds: 1700000000000000 }, context: null }, { role: "raw", target: { kind: "bytes", media: "text/plain", contents: "6f6b" }, context: null }] },
    { author: "author", pointers: [{ role: "item", target: { kind: "entity", name: "e001" }, context: null }, { role: "cite", target: { kind: "ref", address: z }, context: null }, { role: "who", target: { kind: "key", key: p.author }, context: null }, { role: "ext", target: { kind: "external", scheme: "https", locator: "example.test/r1", version: "1" }, context: null }, { role: "part", target: { kind: "occurrence", address: z, position: 0 }, context: null }] }
  ]));
  fs.writeFileSync(`${w}/states.json`, JSON.stringify({ records: [{ name: "st", from: "lab", head: "state", fields: { state: ["state", "text"] } }], outputs: [{ name: "states", type: { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }], ["state", { kind: "text" }]] } }, relation: ["st", "rows"] }] }));
  fs.writeFileSync(`${w}/in.json`, JSON.stringify({ arguments: {}, slots: { lab: ["lab"] }, answers: ["states"], batch: true }));' "$WORK"
$CLI import --config "$WORK/config.json" --container lab --draft "$WORK/drafts.json" --sync --dry-run > "$WORK/dry.json"
$CLI import --config "$WORK/config.json" --container lab --draft "$WORK/drafts.json" --sync > "$WORK/sync.json"
$CLI list --config "$WORK/config.json" --container lab --count > "$WORK/count.json"
$CLI list --config "$WORK/config.json" --container lab --dump > "$WORK/dump.json"
$CLI author --spec "$WORK/states.json" --out "$WORK/states.cbor" > "$WORK/authored.json"
$CLI run --config "$WORK/config.json" --program "$WORK/states.cbor" --input "$WORK/in.json" > "$WORK/run.json"
```

`run` prints output rows under `result.answer` (and `result.candidates` when requested):

```json
{ "result": { "answer": { "states": [{ "ref": { "kind": "ref", "address": "<64-hex>" }, "state": "ready" }] }, "candidates": {} } }
```

## Execution limits

Every run is bounded by host limits to stop hostile or oversized input before it exhausts time, memory, or stack space; called programs share the budget of the run that calls them. By default, CLI commands use the defaults below.

An operator may set an optional `"limits": { "<name>": <positive integer>, ... }` object in the config file using the exact limit names below. Each value must be a positive integer at or below its hard ceiling (values below the default are also accepted and apply on the local paths only); unknown names, non-integers, zero, negatives, and values above the ceiling are refused. The ceilings bound a typing error; they do not bound memory — a run near a ceiling can stop with a Node out-of-memory abort and no export, and by measurement a read costs on the order of 100 KB of memory per assertion.

A config `"limits"` setting applies to everything a local `run`, `publish`, or `author --against` reads, including a program or data that another party wrote into the store or that the operator passed on the command line (program files and imports, `--input`, publications by `--publisher`, bound containers, and declarations by `--authors`). The operator takes that decision for what they chose to run; a hostile program or hostile data can then use resources up to the value set. `"limits"` never applies to `verify`, `compare`, `explain`, or `import`.

An export made under raised `"limits"` can be refused by `verify`, `compare`, or `explain` under the defaults — not only on file size or nesting depth, but also on `candidates`, `runNodes`, `steps`, `keyColumns`, and other work limits. Checking an export can need more than the run did, up to about twice in the case measured, so copying `"limits"` into `"verifyLimits"` may not be enough; a run that passes half of `candidates`, `suppliedOctets`, or `keyColumns` under the defaults can write an export that default `verify` refuses. To check such an export, a config file may set a separate optional `"verifyLimits": { "<name>": <positive integer>, ... }` with the same limit names, ceilings, and validation rules as `"limits"`. `"verifyLimits"` is read only by `verify`, `compare`, and `explain`, and never reaches `run`, `publish`, `author --against`, or `import`. The person who verifies decides how much work they will spend on a file from elsewhere: a hostile export can cost them up to the value they set, while the default spends little. `import` (`--file` and `--draft`) always keeps the default limits regardless of `"limits"` or `"verifyLimits"`.

Any run or check that uses a non-default limit prints one stderr line listing each changed limit with its default and its value (`limits: ...` for local runs, `verify limits: ...` for `verify`/`compare`/`explain`); stdout JSON is unchanged. An export made under raised `"limits"` is byte-identical to one made under default limits when both complete. After a successful `run`, stderr also prints one usage line listing any limit that reached more than half of its value, and when the evaluation uses more than half of the default value of any limit (compared against the default even when `"limits"` is raised) prints a warning that `verify` under default limits may refuse the export and names `verifyLimits`; these lines report the evaluation budget only and do not cover separate budgets used by program checking, `--input` parsing, publication selection, store queries, or item sizing (so `itemOctets`, `valueNodes`, `suppliedOctets`, or `outputOctets` in those steps do not appear there).

| Limit | Default | Ceiling | What it counts |
|---|---:|---:|---|
| `itemOctets` | `16777216` | `134217728` | octets of one encoded or decoded item |
| `outputOctets` | `67108864` | `536870912` | total output, recorded question, or exported octets in one call |
| `depth` | `128` | `512` | nesting depth of types, expressions, slot unions, and refusal sites |
| `valueNodes` | `1048576` | `8388608` | expanded nodes of one value or type |
| `runNodes` | `4194304` | `33554432` | expanded nodes across one run or decoded aggregate |
| `steps` | `67108864` | `536870912` | work steps in one run (including 1 step per 16 compared octets) |
| `arithmetic` | `16777216` | `268435456` | octet-width-product units of big-integer arithmetic, comparisons, and fraction reduction |
| `callInstances` | `1024` | `16384` | declared call instances in a program graph |
| `keyColumns` | `65536` | `1048576` | keys x columns (demands or slot positions) in one read or run |
| `candidates` | `65536` | `524288` | host-callback candidates examined in one call or run |
| `suppliedOctets` | `67108864` | `1073741824` | host-callback supplied octets examined in one call or run |

When a limit stops a run:
- `keyColumns`: pass fewer keys per read, or split a slot across fewer containers.
- `callInstances`, `depth`: shorten call chains and flatten nested types or expressions.
- `steps`, `runNodes`, `valueNodes`: use smaller input sets, filter earlier, or split the program into smaller runs.
- `itemOctets`, `outputOctets`, `candidates`, `suppliedOctets`: narrow queries or split the program so each item, answer, and export stays smaller.
- `arithmetic`: keep big-integer numerators and denominators smaller.
