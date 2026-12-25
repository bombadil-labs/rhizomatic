// Proof tests for records expansion, completed author --reference, target spelling, revise (--against), and ALG2.md sections.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { authorReference, E, encodeProgram, expandProgram, Op, parseTarget, programDrafts, rel, reviseProgramDrafts, T, type AssertionDraft, type InstructionSpec, type ProgramSpec, type RelationOperand } from "../src/author.ts";
import { formatTyped } from "../src/cli/offline.ts";
import { assembleProgram, type DeclarationRow } from "../src/internal/program/assemble.ts";
import { encodeAssertion, GENERATION, PROFILE, sha256, signAssertion } from "../src/assertion.ts";
import { localStore } from "../src/store.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const hex = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const utf8 = (s: string) => new TextEncoder().encode(s);

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhizomatic-rec-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
function cli(args: readonly string[], cwd: string) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8", timeout: 60_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
function cliJson(args: readonly string[], cwd: string) {
  const r = cli(args, cwd);
  assert.equal(r.status, 0, `expected exit 0 for ${args.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  return { json: JSON.parse(r.stdout) as Record<string, unknown>, stderr: r.stderr };
}
const writeJson = (p: string, data: unknown): string => { writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`); return p; };

// Small copies of the two-lab session data (engineering-lab results + research-lab findings).
const ENG_DRAFTS = [
  { exp: "e001", metric: "accuracy", num: 91, den: 100, run: "run-1" },
  { exp: "e001", metric: "accuracy", num: 93, den: 100, run: "run-2" },
  { exp: "e002", metric: "latencyMs", num: 120, den: 1, run: "run-3" },
  { exp: "e004", metric: "recall", num: 1, den: 2, run: "run-4" }, // withdrawn in eng-2
  { exp: "e003", metric: "accuracy", num: 3, den: 4, run: "run-5" },
  { exp: "e003", metric: "latencyMs", num: 80, den: 1, run: "run-6" },
].map((x) => ({
  author: "author",
  pointers: [
    { role: "experiment", target: { kind: "entity", name: x.exp }, context: null },
    { role: "metric", target: { kind: "text", value: x.metric }, context: null },
    { role: "value", target: { kind: "number", numerator: x.num, denominator: x.den }, context: null },
    { role: "run", target: { kind: "text", value: x.run }, context: null },
  ],
}));

const RES_DRAFTS = [
  { exp: "e001", stance: "supports", reason: "replicated on a held-out set" },
  { exp: "e002", stance: "contradicts", reason: "latency measured with a warm cache" },
  { exp: "e004", stance: "contradicts", reason: "sample too small" },
  { exp: "e003", stance: "contradicts", reason: "metric mislabeled" }, // withdrawn in res-2
  { exp: "e005", stance: "supports", reason: "pilot looks fine" },
].map((x) => ({
  author: "author",
  pointers: [
    { role: "cites", target: { kind: "entity", name: x.exp }, context: null },
    { role: "stance", target: { kind: "text", value: x.stance }, context: null },
    { role: "reason", target: { kind: "text", value: x.reason }, context: null },
  ],
}));

// Session programs rewritten with `records`.
const Q_T = T.record({ experiment: T.entity });
const V_T = T.record({ metric: T.text, value: T.number });
const RESULTS_SPEC: ProgramSpec = {
  records: [{
    name: "result", from: "lab", head: "experiment", header: ["author"],
    fields: { experiment: ["experiment", "entity"], metric: ["metric", "text"], value: ["value", "number"] },
  }],
  instructions: [
    {
      name: "sup",
      ...Op.project(rel("result", "rows"), E.record({
        question: E.record({ experiment: E.field(E.row, "experiment") }),
        verdict: E.record({ metric: E.field(E.row, "metric"), value: E.field(E.row, "value") }),
        witness: E.field(E.row, "ref"),
      })),
    },
    {
      name: "ver",
      ...Op.project(rel("sup", "rows"), E.record({ question: E.field(E.row, "question"), verdict: E.field(E.row, "verdict") })),
    },
  ],
  outputs: [
    { name: "results", type: T.set(T.record({ author: T.key, experiment: T.entity, metric: T.text, ref: T.ref, value: T.number })), relation: rel("result", "rows") },
    { name: "support", type: T.set(T.record({ question: Q_T, verdict: V_T, witness: T.ref })), relation: rel("sup", "rows") },
    { name: "verdicts", type: T.set(T.record({ question: Q_T, verdict: V_T })), relation: rel("ver", "rows") },
  ],
};

const CONTRADICTED_SPEC: ProgramSpec = {
  records: [
    { name: "result", from: "eng", head: "experiment", fields: { experiment: ["experiment", "entity"], metric: ["metric", "text"], value: ["value", "number"] } },
    { name: "finding", from: "res", head: "cites", fields: { experiment: ["cites", "entity"], stance: ["stance", "text"], reason: ["reason", "text"] } },
  ],
  instructions: [
    { name: "contra", ...Op.where(rel("finding", "rows"), E.eq(E.field(E.row, "stance"), E.literal(T.text, "contradicts"))) },
    { name: "pair", ...Op.join(rel("contra", "rows"), rel("result", "rows"), E.field(E.row, "experiment"), E.field(E.row, "experiment")) },
    {
      name: "out",
      ...Op.project(rel("pair", "rows"), E.record({
        experiment: E.field(E.field(E.row, "left"), "experiment"),
        finding: E.field(E.field(E.row, "left"), "ref"),
        reason: E.field(E.field(E.row, "left"), "reason"),
        result: E.field(E.field(E.row, "right"), "ref"),
      })),
    },
  ],
  outputs: [{ name: "contradicted", type: T.set(T.record({ experiment: T.entity, finding: T.ref, reason: T.text, result: T.ref })), relation: rel("out", "rows") }],
};

const UNREVIEWED_SPEC: ProgramSpec = {
  records: [
    { name: "result", from: "eng", head: "experiment", fields: { experiment: ["experiment", "entity"], metric: ["metric", "text"], value: ["value", "number"] } },
    { name: "finding", from: "res", head: "cites", fields: { experiment: ["cites", "entity"], stance: ["stance", "text"], reason: ["reason", "text"] } },
  ],
  instructions: [
    { name: "lonely", ...Op.match(rel("result", "rows"), rel("finding", "rows"), E.field(E.row, "experiment"), E.field(E.row, "experiment"), "absent") },
    { name: "out", ...Op.project(rel("lonely", "rows"), E.record({ experiment: E.field(E.row, "experiment") })) },
  ],
  outputs: [{ name: "unreviewed", type: T.set(T.record({ experiment: T.entity })), relation: rel("out", "rows") }],
};

describe("Proof 1: session programs rewritten with records, expansion, required/repeated fields, and refusals", () => {
  test("results, contradicted, and unreviewed match session answers with withdrawals, compare, and outsider-withdrawal immunity", () => {
    withDir((dir) => {
      const keysPath = join(dir, "keys.json");
      const { json: keyOut } = cliJson(["keys", "--out", keysPath], dir);
      const keysObj = JSON.parse(readFileSync(keysPath, "utf8")) as Record<string, unknown>;
      keysObj.outsider = { seed: "11".repeat(32) };
      writeFileSync(keysPath, `${JSON.stringify(keysObj, null, 2)}\n`, { mode: 0o600 });
      const pub = keyOut.publicKeys as { author: string; issuer: string; observer: string };
      const trust = { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] };
      const cfgPath = writeJson(join(dir, "config.json"), {
        store: "./labs.sqlite", keys: "./keys.json",
        containers: { eng: { source: "eng", boundary: "01" }, res: { source: "res", boundary: "02" } },
        trust,
      });
      const verifyCfg = writeJson(join(dir, "verify.json"), { trust });

      const eng1 = cliJson(["import", "--config", cfgPath, "--container", "eng", "--draft", writeJson(join(dir, "eng1.json"), ENG_DRAFTS)], dir);
      const res1 = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "res1.json"), RES_DRAFTS)], dir);
      const engRefs = eng1.json.refs as string[], resRefs = res1.json.refs as string[];
      // Same-author withdrawals of index 3 in each lab, plus an outsider attempt on index 2 (e002) which must be ignored!
      cliJson(["import", "--config", cfgPath, "--container", "eng", "--draft", writeJson(join(dir, "eng2.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: engRefs[3]! }, context: null }] },
        { author: "outsider", pointers: [{ role: "negates", target: { kind: "ref", address: engRefs[2]! }, context: null }] },
      ])], dir);
      cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "res2.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: resRefs[3]! }, context: null }] },
        { author: "outsider", pointers: [{ role: "negates", target: { kind: "ref", address: resRefs[1]! }, context: null }] },
      ])], dir);

      // Author --expand and --out for all three programs; verify single batch slot per source & exact round-trip of --expand.
      const resSpecPath = writeJson(join(dir, "results.json"), RESULTS_SPEC);
      const conSpecPath = writeJson(join(dir, "contradicted.json"), CONTRADICTED_SPEC);
      const unrSpecPath = writeJson(join(dir, "unreviewed.json"), UNREVIEWED_SPEC);

      const expandedRes = cliJson(["author", "--spec", resSpecPath, "--expand"], dir).json as unknown as ProgramSpec;
      assert.equal("records" in expandedRes, false);
      assert.deepEqual(expandedRes.slots, [{ name: "lab", mode: "batch" }]);
      assert.equal(expandedRes.instructions![0]?.name, "result_unit");
      assert.ok(expandedRes.instructions!.some((i) => i.name === "result"));
      const encOrig = encodeProgram(RESULTS_SPEC), encExp = encodeProgram(expandedRes);
      assert.equal(encOrig.ok, true); assert.equal(encExp.ok, true);
      assert.equal(Buffer.compare(encOrig.bytes, encExp.bytes), 0, "--expand output must encode to identical bytes");

      const resCbor = join(dir, "results.cbor"), conCbor = join(dir, "contradicted.cbor"), unrCbor = join(dir, "unreviewed.cbor");
      cliJson(["author", "--spec", resSpecPath, "--out", resCbor], dir);
      cliJson(["author", "--spec", conSpecPath, "--out", conCbor], dir);
      cliJson(["author", "--spec", unrSpecPath, "--out", unrCbor], dir);

      // Run results at rev 1 and head (single slot `lab`!), compare before/after withdrawal.
      const resIn = writeJson(join(dir, "in-res.json"), { arguments: {}, slots: { lab: ["eng"] }, answers: ["results", "verdicts"], candidates: ["support"], batch: true });
      const expR1 = join(dir, "res-r1.cbor"), expHead = join(dir, "res-head.cbor");
      cliJson(["run", "--config", cfgPath, "--program", resCbor, "--input", resIn, "--rev", "eng=1", "--export", expR1], dir);
      const runHead = cliJson(["run", "--config", cfgPath, "--program", resCbor, "--input", resIn, "--export", expHead], dir);
      const ansResults = (runHead.json.result as { answer: { results: { author: { kind: string; key: string }; experiment: { kind: string; name: string }; metric: string; ref: { kind: string; address: string }; value: unknown }[] } }).answer.results;
      assert.equal(ansResults.length, 5);
      const frac = (n: string, d: string) => ({ kind: "number", numerator: n, denominator: d });
      assert.deepEqual(
        ansResults.map((r) => [r.experiment, r.metric, r.value, r.author.kind === "key" && r.author.key === pub.author]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
        [
          [{ kind: "entity", name: "e001" }, "accuracy", frac("91", "100"), true],
          [{ kind: "entity", name: "e001" }, "accuracy", frac("93", "100"), true],
          [{ kind: "entity", name: "e002" }, "latencyMs", 120, true],
          [{ kind: "entity", name: "e003" }, "accuracy", frac("3", "4"), true],
          [{ kind: "entity", name: "e003" }, "latencyMs", 80, true],
        ].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      );
      const cmp = cliJson(["compare", "--config", verifyCfg, "--before", expR1, "--after", expHead, "--verdict", "verdicts", "--support", "support"], dir);
      assert.deepEqual((cmp.json.changes as { removedVerdicts: unknown[] }).removedVerdicts, [
        { question: { experiment: { kind: "entity", name: "e004" } }, verdict: { metric: "recall", value: frac("1", "2") } },
      ]);

      // Run contradicted and unreviewed (each has just two slots: eng, res!).
      const crossIn = (ans: string) => writeJson(join(dir, `in-${ans}.json`), { arguments: {}, slots: { eng: ["eng"], res: ["res"] }, answers: [ans], batch: true });
      const runCon = cliJson(["run", "--config", cfgPath, "--program", conCbor, "--input", crossIn("contradicted")], dir);
      assert.deepEqual((runCon.json.result as { answer: { contradicted: unknown[] } }).answer.contradicted, [
        { experiment: { kind: "entity", name: "e002" }, finding: { kind: "ref", address: resRefs[1] }, reason: "latency measured with a warm cache", result: { kind: "ref", address: engRefs[2] } },
      ]);
      const runUnr = cliJson(["run", "--config", cfgPath, "--program", unrCbor, "--input", crossIn("unreviewed")], dir);
      assert.deepEqual((runUnr.json.result as { answer: { unreviewed: unknown[] } }).answer.unreviewed, [
        { experiment: { kind: "entity", name: "e003" } },
      ]);
    });
  });

  test("required fields omit incomplete assertions, repeated roles yield one row per value, 0-field and 1-field records work, and invalid records refuse", () => {
    withDir((dir) => {
      const keysPath = join(dir, "keys.json");
      const { json: keyOut } = cliJson(["keys", "--out", keysPath], dir);
      const pub = keyOut.publicKeys as { issuer: string; observer: string };
      const cfgPath = writeJson(join(dir, "config.json"), {
        store: "./s.sqlite", keys: "./keys.json", containers: { res: { source: "res", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      });
      // Assertion 0: missing `reason` (omitted); Assertion 1: two `reason` pointers (two rows); Assertion 2: wrong target kind for `reason` (omitted); Assertion 3: `cites` at pos 1 instead of pos 0 (omitted).
      const imp = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e001" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }] },
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e002" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }, { role: "reason", target: { kind: "text", value: "r1" }, context: null }, { role: "reason", target: { kind: "text", value: "r2" }, context: null }] },
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e003" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }, { role: "reason", target: { kind: "number", numerator: 1, denominator: 1 }, context: null }] },
        { author: "author", pointers: [{ role: "note", target: { kind: "text", value: "not a finding" }, context: null }, { role: "cites", target: { kind: "entity", name: "e004" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }, { role: "reason", target: { kind: "text", value: "pos1" }, context: null }] },
      ])], dir);
      const refs = imp.json.refs as string[];
      const specPath = writeJson(join(dir, "f.json"), {
        records: [{ name: "finding", from: "res", head: "cites", fields: { experiment: ["cites", "entity"], stance: ["stance", "text"], reason: ["reason", "text"] } }],
        outputs: [{ name: "out", type: T.set(T.record({ experiment: T.entity, reason: T.text, ref: T.ref, stance: T.text })), relation: rel("finding", "rows") }],
      });
      const cbor = join(dir, "f.cbor");
      cliJson(["author", "--spec", specPath, "--out", cbor], dir);
      const ran = cliJson(["run", "--config", cfgPath, "--program", cbor, "--input", writeJson(join(dir, "in.json"), { arguments: {}, slots: { res: ["res"] }, answers: ["out"], batch: true })], dir);
      assert.deepEqual((ran.json.result as { answer: { out: unknown[] } }).answer.out, [
        { experiment: { kind: "entity", name: "e002" }, reason: "r1", ref: { kind: "ref", address: refs[1] }, stance: "supports" },
        { experiment: { kind: "entity", name: "e002" }, reason: "r2", ref: { kind: "ref", address: refs[1] }, stance: "supports" },
      ]);

      // 0-field record (standing refs only) and 1-field record both encode cleanly, and JSON field order does not affect pin!
      const zeroRec = encodeProgram({
        records: [{ name: "item", from: "res", head: "cites", fields: {} }],
        outputs: [{ name: "o", type: T.set(T.record({ ref: T.ref })), relation: rel("item", "rows") }],
      });
      assert.equal(zeroRec.ok, true);
      const oneA = encodeProgram({
        records: [{ name: "item", from: "res", head: "cites", fields: { b: ["b", "text"], a: ["a", "text"] } }],
        outputs: [{ name: "o", type: T.set(T.record({ a: T.text, b: T.text, ref: T.ref })), relation: rel("item", "rows") }],
      });
      const oneB = encodeProgram({
        records: [{ name: "item", from: "res", head: "cites", fields: { a: ["a", "text"], b: ["b", "text"] } }],
        outputs: [{ name: "o", type: T.set(T.record({ a: T.text, b: T.text, ref: T.ref })), relation: rel("item", "rows") }],
      });
      assert.equal(oneA.ok, true); assert.equal(oneB.ok, true);
      assert.equal(Buffer.compare(oneA.bytes, oneB.bytes), 0, "record expansion must be deterministic regardless of JSON key order");
      const singleField = encodeProgram({
        records: [{ name: "item", from: "res", head: "cites", fields: { only: ["cites", "entity"] } }],
        outputs: [{ name: "o", type: T.set(T.record({ only: T.entity, ref: T.ref })), relation: rel("item", "rows") }],
      });
      assert.equal(singleField.ok, true);
    });

    // Refusals on malformed records.
    const bads: readonly [string, unknown, RegExp][] = [
      ["indexed slot conflict", { slots: [{ name: "res", mode: "indexed" }], records: [{ name: "f", from: "res", head: "h", fields: {} }], outputs: [] }, /declared "indexed"/],
      ["reserved ref field", { records: [{ name: "f", from: "res", head: "h", fields: { ref: ["r", "ref"] } }], outputs: [] }, /field "ref" is reserved/],
      ["unknown scalar kind", { records: [{ name: "f", from: "res", head: "h", fields: { x: ["r", "target"] } }], outputs: [] }, /unknown scalar kind/],
      ["duplicate record name", { records: [{ name: "f", from: "res", head: "h", fields: {} }, { name: "f", from: "res", head: "h2", fields: {} }], outputs: [] }, /^records\[1\]:.*record "f".*records\[0\] record "f"/],
      ["unknown header field", { records: [{ name: "f", from: "res", head: "h", header: ["ref"], fields: {} }], outputs: [] }, /unknown header field/],
      ["header collides with field", { records: [{ name: "f", from: "res", head: "h", header: ["author"], fields: { author: ["a", "key"] } }], outputs: [] }, /collides with fields\.author/],
      ["unknown record property", { records: [{ name: "f", from: "res", head: "h", fields: {}, extra: 1 }], outputs: [] }, /unknown field "extra"/],
      ["S3: field a collides with field a_p", { records: [{ name: "r", from: "res", head: "h", fields: { a: ["r1", "text"], a_p: ["r2", "text"] } }], outputs: [] }, /^records\[0\]:.*a_p.*r_f_a_p.*a/],
      ["S3: record r_f_a beside record r", { records: [{ name: "r", from: "res", head: "h", fields: { a: ["r1", "text"] } }, { name: "r_f_a", from: "res", head: "h2", fields: {} }], outputs: [] }, /^records\[1\]:.*r_f_a.*records\[0\]/],
      ["S3: hand-written r_all instruction", { records: [{ name: "r", from: "res", head: "h", fields: {} }], instructions: [{ name: "r_all", op: "values", type: T.record(), rows: [] }], outputs: [] }, /^records\[0\]:.*r_all.*instructions\[0\]/],
      ["S3: record name equal to slot name", { records: [{ name: "res", from: "res", head: "h", fields: {} }], outputs: [] }, /^records\[0\]:.*"res".*slot "res"/],
      ["S3: hand-written r_src param", { parameters: [{ name: "r_src", kind: "value", type: T.bool }], records: [{ name: "r", from: "res", head: "h", fields: {} }], outputs: [] }, /^records\[0\]:.*r_src.*parameters\[0\]/],
      ["S4: > 64 fields refused at records[0].fields", { records: [{ name: "r", from: "res", head: "h", fields: Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`f${i}`, ["r", "text"]])) }], outputs: [] }, /^records\[0\]\.fields: too many fields \(65 > 64\)/],
      ["S4: > 256 records refused at records", { records: Array.from({ length: 257 }, (_, i) => ({ name: `r${i}`, from: "res", head: "h", fields: {} })), outputs: [] }, /^records: too many records \(257 > 256\)/],
    ];
    for (const [label, spec, pat] of bads) {
      const r = expandProgram(spec);
      assert.equal(r.ok, false, `expected refusal for ${label}`);
      assert.match(r.reason, pat, label);
    }

    // S4: 3,000 fields must refuse immediately (well under 500ms).
    const t0 = performance.now();
    const huge = expandProgram({
      records: [{ name: "r", from: "res", head: "h", fields: Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [`f${i}`, ["r", "text"]])) }],
      outputs: [],
    });
    assert.equal(huge.ok, false);
    assert.match(huge.reason, /^records\[0\]\.fields: too many fields \(3000 > 64\)/);
    assert.ok(performance.now() - t0 < 500, `3000-field refusal took too long: ${performance.now() - t0}ms`);
  });

  test("M1: unsigned bare body is listed by records and suppressed by same-author signed withdrawal (chapter 08 §4)", () => {
    withDir((dir) => {
      const keysPath = join(dir, "keys.json");
      const { json: keyOut } = cliJson(["keys", "--out", keysPath], dir);
      const keys = JSON.parse(readFileSync(keysPath, "utf8")) as { author: { seed: string; public: string } };
      const pub = keyOut.publicKeys as { author: string; issuer: string; observer: string };
      const cfgPath = writeJson(join(dir, "config.json"), {
        store: "./s.sqlite", keys: "./keys.json", containers: { res: { source: "res", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      });
      // Import ONE bare body (NO proof!) authored by director's author key.
      const cid = { source: utf8("res"), boundary: Uint8Array.of(0x01) };
      const authorBytes = Uint8Array.from(Buffer.from(keys.author.public, "hex"));
      const bare = encodeAssertion({
        generation: GENERATION, profile: PROFILE, author: authorBytes, authored: null, lower: null, upper: null,
        pointers: [
          { role: "cites", target: { kind: "entity", name: Uint8Array.of(0xe0, 0x01) }, context: null },
          { role: "stance", target: { kind: "text", value: "supports" }, context: null },
        ],
      });
      assert.equal(bare.ok, true);
      const store = localStore(join(dir, "s.sqlite"));
      try { assert.equal(store.importItems(cid, [bare.bytes]).ok, true); } finally { store.close(); }

      const cbor = join(dir, "f.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "f.json"), {
        records: [{ name: "finding", from: "res", head: "cites", header: ["author"], fields: { experiment: ["cites", "entity"], stance: ["stance", "text"] } }],
        outputs: [{ name: "out", type: T.set(T.record({ author: T.key, experiment: T.entity, ref: T.ref, stance: T.text })), relation: rel("finding", "rows") }],
      }), "--out", cbor], dir);
      const inp = writeJson(join(dir, "in.json"), { arguments: {}, slots: { res: ["res"] }, answers: ["out"], batch: true });

      // Rev 1: bare body IS listed with its claimed author.
      const before = cliJson(["run", "--config", cfgPath, "--program", cbor, "--input", inp], dir);
      assert.deepEqual((before.json.result as { answer: { out: unknown[] } }).answer.out, [
        { author: { kind: "key", key: pub.author }, experiment: { kind: "entity", name: "e001" }, ref: { kind: "ref", address: hex(bare.ref) }, stance: "supports" },
      ]);

      // Rev 2: signed withdrawal by the same author suppresses the unsigned bare body!
      const neg = encodeAssertion({
        generation: GENERATION, profile: PROFILE, author: authorBytes, authored: null, lower: null, upper: null,
        pointers: [{ role: "negates", target: { kind: "ref", address: bare.ref }, context: null }],
      });
      assert.equal(neg.ok, true);
      const sig = signAssertion(neg.bytes, "author", Uint8Array.from(Buffer.from(keys.author.seed, "hex")));
      assert.equal(sig.ok, true);
      const store2 = localStore(join(dir, "s.sqlite"));
      try { assert.equal(store2.importItems(cid, [neg.bytes, sig.proof]).ok, true); } finally { store2.close(); }

      const after = cliJson(["run", "--config", cfgPath, "--program", cbor, "--input", inp], dir);
      assert.deepEqual((after.json.result as { answer: { out: unknown[] } }).answer.out, []);
    });
  });
});

describe("Proof 2: completed author --reference and unified target spelling", () => {
  test("author --reference exposes enums, rowShapes, correctRule, slotModes, compare, runInput, and records", () => {
    const ref = authorReference();
    assert.ok(ref.sections.includes("records"));
    assert.deepEqual(ref.enums.matchMode, ["present", "absent"]);
    assert.deepEqual(ref.enums.discoverMode, ["whole", "whole-and-parts"]);
    assert.deepEqual(ref.enums.slotMode, ["indexed", "batch"]);
    assert.deepEqual(ref.enums.paramKind, ["value", "relation"]);
    assert.deepEqual(ref.enums.orderDirection, ["asc", "desc"]);
    assert.deepEqual(ref.enums.disposition, ["ignore", "dispute", "suppress"]);
    assert.match(String(ref.operations.expand!.rowShape), /left.*value/);
    assert.match(String(ref.operations.join!.rowShape), /left.*right/);
    assert.match(String(ref.operations.read!.rowShape), /key.*value/);
    assert.equal((ref.operations.correct!.rowShape as Record<string, { kind: string }>).survivors?.kind, "set");
    assert.equal(ref.indexes.all.slotMode, "batch");
    assert.equal(ref.indexes.pointers.slotMode, "indexed-or-batch");
    assert.equal(ref.operations.read!.slotMode, "batch for [all]; indexed or batch for [body, pointers, incoming, location, author, proof]");
    assert.equal(ref.operations.probe!.slotMode, ref.operations.read!.slotMode);
    assert.equal(ref.operations.discover!.slotMode, "indexed or batch");
    assert.equal(ref.operations.correct!.slotMode, "indexed or batch (for slot, headers, proofs)");
    assert.equal(ref.operations.call!.slotMode, "batch caller slot supplies batch or indexed child slot; indexed supplies indexed only");
    assert.deepEqual(ref.slotModes.batch.requiredByIndexes, ["all"]);
    assert.deepEqual(ref.slotModes.indexed.servesIndexes, ["body", "pointers", "incoming", "location", "author", "proof"]);
    assert.equal(ref.correctRule.pair.kind, "record");
    assert.equal(ref.correctRule.predicateRow.kind, "record");
    assert.deepEqual((ref.correctRule.pair as { readonly fields: readonly (readonly [string, unknown])[] }).fields.map(([k]) => k), [
      "source", "sourceHeader", "sourceSigners", "target", "targetHeader", "targetSigners",
    ]);
    assert.match(ref.compare.verdicts, /question.*verdict/);
    assert.match(ref.compare.support, /question.*verdict.*witness/);
    assert.match(ref.runInput.imports, /directory of the --input JSON file/);
    assert.deepEqual(ref.records.limits, { maxRecords: 256, maxFieldsPerRecord: 64 });
    assert.match(ref.records.semantics, /signed or not/);
    assert.match(ref.records.semantics, /claimed author/);
    assert.match(ref.records.semantics, /required field/);
    assert.match(ref.records.semantics, /optional field/);
    assert.match(ref.records.semantics, /one row per value/);
    assert.match(ref.records.reservedNames, /<name>_unit/);
    assert.match(ref.records.reservedNames, /a_p/);
  });

  test("run target output matches draft target spelling for entity (name) and all 10 target kinds round-trip through parseTarget", () => {
    const targets = [
      { kind: "bool" as const, value: true },
      { kind: "number" as const, numerator: -4n, denominator: 5n },
      { kind: "text" as const, value: "hi" },
      { kind: "bytes" as const, media: "application/octet-stream", contents: Uint8Array.of(0xde, 0xad) },
      { kind: "time" as const, microseconds: 1700000000000000n },
      { kind: "entity" as const, name: Uint8Array.of(0xe0, 0x01) },
      { kind: "ref" as const, address: new Uint8Array(32).fill(0x11) },
      { kind: "key" as const, key: new Uint8Array(32).fill(0x22) },
      { kind: "external" as const, scheme: "at", locator: "did:plc:x", version: "1" },
      { kind: "occurrence" as const, address: new Uint8Array(32).fill(0x33), position: 2n },
    ];
    for (const t of targets) {
      const formatted = formatTyped({ kind: "target" }, t);
      if (t.kind === "entity") assert.deepEqual(formatted, { kind: "entity", name: "e001" });
      const parsed = parseTarget(formatted);
      assert.equal(parsed.ok, true, `parseTarget failed for ${t.kind}: ${parsed.ok ? "" : parsed.reason}`);
      assert.deepEqual(parsed.target, t);
    }

    // End-to-end CLI run returning a Target column prints { kind: "entity", name: "e001" }.
    withDir((dir) => {
      const keysPath = join(dir, "keys.json");
      const { json: keyOut } = cliJson(["keys", "--out", keysPath], dir);
      const pub = keyOut.publicKeys as { issuer: string; observer: string };
      const cfgPath = writeJson(join(dir, "config.json"), {
        store: "./s.sqlite", keys: "./keys.json", containers: { lab: { source: "lab", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      });
      const imp = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "d.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e001" }, context: null }] },
      ])], dir);
      const specPath = writeJson(join(dir, "p.json"), {
        parameters: [{ name: "q", kind: "relation", type: T.set(T.record({ ref: T.ref })) }],
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [
          { name: "p", ...Op.read("s", "pointers", rel("q")) },
          { name: "out", ...Op.project(rel("p", "rows"), E.record({ target: E.field(E.field(E.row, "value"), "target") })) },
        ],
        outputs: [{ name: "targets", type: T.set(T.record({ target: T.target })), relation: rel("out", "rows") }],
      });
      const cbor = join(dir, "p.cbor");
      cliJson(["author", "--spec", specPath, "--out", cbor], dir);
      const ran = cliJson(["run", "--config", cfgPath, "--program", cbor, "--input", writeJson(join(dir, "in.json"), {
        arguments: { q: [{ ref: (imp.json.refs as string[])[0] }] }, slots: { s: ["lab"] }, answers: ["targets"],
      })], dir);
      assert.deepEqual((ran.json.result as { answer: { targets: unknown[] } }).answer.targets, [
        { target: { kind: "entity", name: "e001" } },
      ]);
    });
  });
});

describe("Proof 3: revise (--against) with rational ordering, minimal drafts, and immutable old pin", () => {
  const numSet = T.set(T.record({ n: T.number }));
  const makeSpec = (ins: readonly InstructionSpec[], outRel: RelationOperand): ProgramSpec => ({
    parameters: [{ name: "r", kind: "relation", type: numSet }],
    instructions: ins,
    outputs: [{ name: "out", type: numSet, relation: outRel }],
  });

  test("publish v1, change one instruction and insert one in the middle, revise, apply, publish new pin; old pin gives byte-identical export", () => {
    withDir((dir) => {
      const keysPath = join(dir, "keys.json");
      const { json: keyOut } = cliJson(["keys", "--out", keysPath], dir);
      const pub = keyOut.publicKeys as { author: string; issuer: string; observer: string };
      const cfgPath = writeJson(join(dir, "config.json"), {
        store: "./s.sqlite", keys: "./keys.json", containers: { director: { source: "director", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      });

      // v1: a (n > 0) -> b (n < 100) -> c (project n). Orders: a=0, b=1, c=2.
      const v1 = makeSpec([
        { name: "a", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 0))) },
        { name: "b", ...Op.where(rel("a", "rows"), E.lt(E.field(E.row, "n"), E.literal(T.number, 100))) },
        { name: "c", ...Op.project(rel("b", "rows"), E.record({ n: E.field(E.row, "n") })) },
      ], rel("c", "rows"));
      // v2: insert `mid` (n != 50) between `a` and `b`, and change `b` to read from `mid` (n < 80). `a` (0) and `c` (2) unchanged!
      const v2 = makeSpec([
        { name: "a", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 0))) },
        { name: "mid", ...Op.where(rel("a", "rows"), E.ne(E.field(E.row, "n"), E.literal(T.number, 50))) },
        { name: "b", ...Op.where(rel("mid", "rows"), E.lt(E.field(E.row, "n"), E.literal(T.number, 80))) },
        { name: "c", ...Op.project(rel("b", "rows"), E.record({ n: E.field(E.row, "n") })) },
      ], rel("c", "rows"));

      const v1Path = writeJson(join(dir, "v1.json"), v1), v2Path = writeJson(join(dir, "v2.json"), v2);
      const v1Drafts = join(dir, "v1.drafts.json");
      cliJson(["author", "--spec", v1Path, "--drafts", v1Drafts, "--program-id", "filt"], dir);
      const imp1 = cliJson(["import", "--config", cfgPath, "--container", "director", "--draft", v1Drafts], dir);
      const pub1 = cliJson(["publish", "--config", cfgPath, "--container", "director", "--program-id", "filt"], dir);
      const pin1 = pub1.json.pin as string, rev1 = pub1.json.rev as number;

      const inPath = writeJson(join(dir, "in.json"), { arguments: { r: [{ n: 10 }, { n: 50 }, { n: 90 }] }, slots: {}, answers: ["out"] });
      const expOldBefore = join(dir, "old-before.cbor");
      const runOld1 = cliJson(["run", "--config", cfgPath, "--pin", pin1, "--from", `director@${rev1}`, "--publisher", pub.author, "--input", inPath, "--export", expOldBefore], dir);
      assert.deepEqual((runOld1.json.result as { answer: { out: { n: number }[] } }).answer.out, [{ n: 10 }, { n: 50 }, { n: 90 }]);

      // Revise against director: only `b` withdrawn, `mid` and new `b` added with rational orders between 0/1 and 2/1 (2/3 and 4/3).
      const patchPath = join(dir, "patch.json");
      const revOut = cliJson(["author", "--spec", v2Path, "--program-id", "filt", "--against", "director", "--config", cfgPath, "--drafts", patchPath], dir);
      assert.equal(revOut.json.withdrawals, 1);
      assert.equal(revOut.json.additions, 2);
      assert.equal(revOut.json.unchanged, 4); // param r, ins a, ins c, output out
      const patch = JSON.parse(readFileSync(patchPath, "utf8")) as AssertionDraft[];
      assert.equal(patch.length, 3);
      assert.equal(patch[0]!.pointers[0]!.role, "negates");
      assert.deepEqual(patch[0]!.pointers[0]!.target, { kind: "ref", address: (imp1.json.refs as string[])[2] });
      const orderOf = (d: AssertionDraft) => d.pointers.find((p) => p.role === "order")!.target;
      assert.deepEqual(orderOf(patch[1]!), { kind: "number", numerator: 2, denominator: 3 });
      assert.deepEqual(orderOf(patch[2]!), { kind: "number", numerator: 4, denominator: 3 });

      cliJson(["import", "--config", cfgPath, "--container", "director", "--draft", patchPath], dir);
      const pub2 = cliJson(["publish", "--config", cfgPath, "--container", "director", "--program-id", "filt"], dir);
      const pin2 = pub2.json.pin as string;
      assert.equal(pin2, revOut.json.pin);
      assert.notEqual(pin2, pin1);

      // Old pin at old rev yields byte-identical export; old pin at head still gives identical answer; new pin filters 50 and 90!
      const expOldAfter = join(dir, "old-after.cbor");
      cliJson(["run", "--config", cfgPath, "--pin", pin1, "--from", `director@${rev1}`, "--publisher", pub.author, "--input", inPath, "--export", expOldAfter], dir);
      assert.equal(Buffer.compare(readFileSync(expOldBefore), readFileSync(expOldAfter)), 0);
      const runNew = cliJson(["run", "--config", cfgPath, "--pin", pin2, "--from", "director", "--publisher", pub.author, "--input", inPath], dir);
      assert.deepEqual((runNew.json.result as { answer: { out: { n: number }[] } }).answer.out, [{ n: 10 }]);

      // Pure insert in the middle (between a=0/1 and mid=2/3) -> 0 withdrawals, 1 addition at mediant 1/2!
      const v3 = makeSpec([
        { name: "a", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 0))) },
        { name: "extra", ...Op.where(rel("a", "rows"), E.ne(E.field(E.row, "n"), E.literal(T.number, 999))) },
        { name: "mid", ...Op.where(rel("a", "rows"), E.ne(E.field(E.row, "n"), E.literal(T.number, 50))) },
        { name: "b", ...Op.where(rel("mid", "rows"), E.lt(E.field(E.row, "n"), E.literal(T.number, 80))) },
        { name: "c", ...Op.project(rel("b", "rows"), E.record({ n: E.field(E.row, "n") })) },
      ], rel("c", "rows"));
      const patch3Path = join(dir, "patch3.json");
      const rev3 = cliJson(["author", "--spec", writeJson(join(dir, "v3.json"), v3), "--program-id", "filt", "--against", "director", "--config", cfgPath, "--drafts", patch3Path], dir);
      assert.equal(rev3.json.withdrawals, 0);
      assert.equal(rev3.json.additions, 1);
      const patch3 = JSON.parse(readFileSync(patch3Path, "utf8")) as AssertionDraft[];
      // Mediant of 0/1 and 2/3 is (0+2)/(1+3) = 2/4 = 1/2!
      assert.deepEqual(orderOf(patch3[0]!), { kind: "number", numerator: 1, denominator: 2 });

      // No-op revise against v2 gives 0 withdrawals, 0 additions.
      const noopPath = join(dir, "noop.json");
      const revNoop = cliJson(["author", "--spec", v2Path, "--program-id", "filt", "--against", "director", "--config", cfgPath, "--drafts", noopPath], dir);
      assert.equal(revNoop.json.withdrawals, 0);
      assert.equal(revNoop.json.additions, 0);
      assert.deepEqual(JSON.parse(readFileSync(noopPath, "utf8")), []);

      // Flag misuse refusals.
      assert.equal(cli(["author", "--spec", v2Path, "--out", join(dir, "x.cbor"), "--against", "director"], dir).status, 2);
      assert.equal(cli(["author", "--spec", v2Path, "--out", join(dir, "x.cbor"), "--config", cfgPath], dir).status, 2);

      // M2: --against refuses when signing key "author" is not in --authors, and accepts when it is.
      const keysObj = JSON.parse(readFileSync(keysPath, "utf8")) as Record<string, unknown>;
      keysObj.extra = { seed: "22".repeat(32) };
      writeFileSync(keysPath, `${JSON.stringify(keysObj, null, 2)}\n`, { mode: 0o600 });
      const extraDrafts = (JSON.parse(readFileSync(v1Drafts, "utf8")) as AssertionDraft[]).map((d) => ({
        author: "extra",
        pointers: d.pointers.map((p) => p.role === "rhizomatic.program.decl" ? { ...p, target: { kind: "entity", name: hex(utf8("extprog")) } } : p),
      }));
      cliJson(["import", "--config", cfgPath, "--container", "director", "--draft", writeJson(join(dir, "ext.json"), extraDrafts)], dir);
      const badAuthors = cli(["author", "--spec", v2Path, "--program-id", "extprog", "--against", "director", "--config", cfgPath, "--authors", "extra", "--drafts", join(dir, "bad-auth.json")], dir);
      assert.notEqual(badAuthors.status, 0);
      assert.match(badAuthors.stderr, /signing key "author".*not in --authors/);
      const okAuthors = cliJson(["author", "--spec", v2Path, "--program-id", "extprog", "--against", "director", "--config", cfgPath, "--authors", "extra,author", "--drafts", join(dir, "ok-auth.json")], dir);
      assert.equal(okAuthors.json.withdrawals, 1);
    });
  });

  test("reviseProgramDrafts handles prepend, append, delete, reorder, repeated nested inserts, and mixed-program refusal", () => {
    const mkRows = (drafts: readonly AssertionDraft[]): DeclarationRow[] => drafts.map((d, i) => ({
      ref: sha256(utf8(`d-${i}-${JSON.stringify(d)}`)),
      pointers: d.pointers.map((p) => { const t = parseTarget(p.target); assert.equal(t.ok, true); return { role: p.role, target: t.target, context: null }; }),
    }));
    const applyRev = (rows: DeclarationRow[], drafts: readonly AssertionDraft[]): DeclarationRow[] => {
      const negs = new Set(drafts.filter((d) => d.pointers[0]!.role === "negates").map((d) => (d.pointers[0]!.target as { address: string }).address));
      const added = mkRows(drafts.filter((d) => d.pointers[0]!.role !== "negates"));
      return [...rows.filter((r) => !negs.has(hex(r.ref))), ...added];
    };
    const s0 = makeSpec([
      { name: "a", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 0))) },
      { name: "b", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 1))) },
    ], rel("b", "rows"));
    const d0 = programDrafts(s0, { program: "p" }); assert.equal(d0.ok, true);
    let rows = mkRows(d0.drafts);

    // Prepend before 0/1 -> order -1/1; append after 1/1 -> order 2/1.
    const s1 = makeSpec([
      { name: "pre", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, -1))) },
      { name: "a", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 0))) },
      { name: "b", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 1))) },
      { name: "post", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 2))) },
    ], rel("b", "rows"));
    const r1 = reviseProgramDrafts(s1, rows, { program: "p" });
    assert.equal(r1.ok, true);
    assert.equal(r1.withdrawals, 0); assert.equal(r1.additions, 2);
    assert.deepEqual(r1.drafts[0]!.pointers.find((p) => p.role === "order")!.target, { kind: "number", numerator: -1, denominator: 1 });
    assert.deepEqual(r1.drafts[1]!.pointers.find((p) => p.role === "order")!.target, { kind: "number", numerator: 2, denominator: 1 });
    rows = applyRev(rows, r1.drafts);
    const a1 = assembleProgram(rows); assert.equal(a1.ok, true); assert.equal(hex(a1.pin), hex(r1.pin));

    // Reorder [pre, a, b, post] -> [post, pre, a, b]: LIS keeps [pre, a, b] (3 unchanged), withdraws post, inserts post before -1/1 at -2/1!
    const s2 = makeSpec([
      { name: "post", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 2))) },
      { name: "pre", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, -1))) },
      { name: "a", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 0))) },
      { name: "b", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 1))) },
    ], rel("b", "rows"));
    const r2 = reviseProgramDrafts(s2, rows, { program: "p" });
    assert.equal(r2.ok, true);
    assert.equal(r2.withdrawals, 1); assert.equal(r2.additions, 1);
    assert.deepEqual(r2.drafts[1]!.pointers.find((p) => p.role === "order")!.target, { kind: "number", numerator: -2, denominator: 1 });
    rows = applyRev(rows, r2.drafts);
    const a2 = assembleProgram(rows); assert.equal(a2.ok, true); assert.equal(hex(a2.pin), hex(r2.pin));

    // Nested inserts between 0/1 and 1/1 -> 1/2, then between 0/1 and 1/2 -> 1/3!
    const s3 = makeSpec([
      { name: "post", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 2))) },
      { name: "pre", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, -1))) },
      { name: "a", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 0))) },
      { name: "m1", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 3))) },
      { name: "b", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 1))) },
    ], rel("b", "rows"));
    const r3 = reviseProgramDrafts(s3, rows, { program: "p" });
    assert.equal(r3.ok, true);
    assert.deepEqual(r3.drafts[0]!.pointers.find((p) => p.role === "order")!.target, { kind: "number", numerator: 1, denominator: 2 });
    rows = applyRev(rows, r3.drafts);

    const s4 = makeSpec([
      { name: "post", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 2))) },
      { name: "pre", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, -1))) },
      { name: "a", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 0))) },
      { name: "m2", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 4))) },
      { name: "m1", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 3))) },
      { name: "b", ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, 1))) },
    ], rel("b", "rows"));
    const r4 = reviseProgramDrafts(s4, rows, { program: "p" });
    assert.equal(r4.ok, true);
    assert.deepEqual(r4.drafts[0]!.pointers.find((p) => p.role === "order")!.target, { kind: "number", numerator: 1, denominator: 3 });
    rows = applyRev(rows, r4.drafts);
    const a4 = assembleProgram(rows); assert.equal(a4.ok, true); assert.equal(hex(a4.pin), hex(r4.pin));

    // Wrong program id refuses mixed-program.
    const wrongProg = reviseProgramDrafts(s4, rows, { program: "other" });
    assert.equal(wrongProg.ok, false);
    assert.equal(wrongProg.reason, "mixed-program");

    // S7: negative non-integer order: prepend twice (-1, -2), insert between (-3/2), withdraw front (-2), prepend again (-2 via floorDiv).
    const insOf = (name: string, n: number) => ({ name, ...Op.where(rel("r"), E.gt(E.field(E.row, "n"), E.literal(T.number, n))) });
    const dInit = programDrafts(makeSpec([insOf("a", 0)], rel("a", "rows")), { program: "neg" });
    assert.equal(dInit.ok, true);
    let negRows = mkRows(dInit.drafts);
    const step = (ins: readonly InstructionSpec[]) => {
      const sp = makeSpec(ins, rel("a", "rows"));
      const rev = reviseProgramDrafts(sp, negRows, { program: "neg" });
      assert.equal(rev.ok, true, rev.ok ? "" : `${rev.reason}: ${rev.message}`);
      negRows = applyRev(negRows, rev.drafts);
      const asm = assembleProgram(negRows);
      assert.equal(asm.ok, true, asm.ok ? "" : `${asm.reason}: ${asm.message}`);
      const direct = encodeProgram(sp);
      assert.equal(direct.ok, true);
      assert.equal(hex(asm.pin), hex(direct.pin));
      return rev;
    };
    step([insOf("p1", 1), insOf("a", 0)]); // p1 @ -1/1
    step([insOf("p2", 2), insOf("p1", 1), insOf("a", 0)]); // p2 @ -2/1
    const rMid = step([insOf("p2", 2), insOf("m", 3), insOf("p1", 1), insOf("a", 0)]); // m @ -3/2
    assert.deepEqual(rMid.drafts[0]!.pointers.find((p) => p.role === "order")!.target, { kind: "number", numerator: -3, denominator: 2 });
    step([insOf("m", 3), insOf("p1", 1), insOf("a", 0)]); // withdraw p2 (-2/1); front is now m @ -3/2
    const rPre = step([insOf("p3", 4), insOf("m", 3), insOf("p1", 1), insOf("a", 0)]); // p3 before -3/2 MUST get -2/1 (not -1/1!)
    assert.deepEqual(rPre.drafts[0]!.pointers.find((p) => p.role === "order")!.target, { kind: "number", numerator: -2, denominator: 1 });

    // S1: revise refuses when post-revision orders exceed arithmetic limits instead of returning ok.
    const big = (1n << 4096n) + 1n;
    const hugeBase = programDrafts(makeSpec([insOf("a", 0), insOf("b", 1)], rel("b", "rows")), { program: "huge" });
    assert.equal(hugeBase.ok, true);
    const hugeRows = mkRows(hugeBase.drafts).map((r) => {
      const name = (r.pointers.find((p) => p.role === "name")?.target as { value?: string } | undefined)?.value;
      if (name === "a") return { ...r, pointers: r.pointers.map((p) => p.role === "order" ? { ...p, target: { kind: "number" as const, numerator: big - 1n, denominator: big } } : p) };
      if (name === "b") return { ...r, pointers: r.pointers.map((p) => p.role === "order" ? { ...p, target: { kind: "number" as const, numerator: big, denominator: big + 1n } } : p) };
      return r;
    });
    const tooLong = reviseProgramDrafts(makeSpec([insOf("a", 0), insOf("mid", 2), insOf("b", 1)], rel("b", "rows")), hugeRows, { program: "huge" }, { arithmetic: 2_000_000 });
    assert.equal(tooLong.ok, false);
    assert.match(tooLong.message ?? "", /orders are too long.*new program id/);
  });
});

describe("Proof 4: ALG2.md Records and Revise sections execute verbatim", () => {
  for (const heading of ["Records", "Revise a published program"] as const) {
    test(`ALG2.md "${heading}" runs every command line verbatim`, () => {
      const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
      const m = alg2.match(new RegExp(`## ${heading}\\n[\\s\\S]*?(?=\\n## )`));
      assert.notEqual(m, null, `ALG2.md must contain ## ${heading}`);
      const fence = m![0].match(/```sh\n([\s\S]*?)\n```/);
      assert.notEqual(fence, null, `## ${heading} must contain a \`\`\`sh code block`);
      withDir((dir) => {
        const script = fence![1]!.replace(/WORK=\$\(mktemp -d\)/, `WORK=${JSON.stringify(dir)}`);
        const run = spawnSync("bash", ["-euo", "pipefail", "-c", script], { cwd: ROOT, encoding: "utf8", timeout: 120_000 });
        assert.equal(run.status, 0, `${heading} failed:\nstderr:\n${run.stderr}\nstdout:\n${run.stdout}`);
        if (heading === "Records") {
          const exp = JSON.parse(readFileSync(join(dir, "expanded.json"), "utf8")) as ProgramSpec;
          assert.deepEqual(exp.slots, [{ name: "res", mode: "batch" }]);
          const out = JSON.parse(readFileSync(join(dir, "out.json"), "utf8")) as { result: { answer: { findings: { experiment: unknown; stance: string }[] } } };
          assert.equal(out.result.answer.findings.length, 1);
          assert.deepEqual(out.result.answer.findings[0]?.experiment, { kind: "entity", name: "e001" });
          assert.equal(out.result.answer.findings[0]?.stance, "supports");
        } else {
          const rev = JSON.parse(readFileSync(join(dir, "rev.json"), "utf8")) as { withdrawals: number; additions: number; unchanged: number };
          assert.equal(rev.withdrawals, 1);
          assert.equal(rev.additions, 2);
          const run1 = JSON.parse(readFileSync(join(dir, "run1.json"), "utf8")) as { result: { answer: { out: { n: number }[] } } };
          const run2 = JSON.parse(readFileSync(join(dir, "run2.json"), "utf8")) as { result: { answer: { out: { n: number }[] } } };
          assert.deepEqual(run1.result.answer.out, [{ n: 5 }, { n: 20 }]);
          assert.deepEqual(run2.result.answer.out, [{ n: 5 }]);
        }
      });
    });
  }
});
