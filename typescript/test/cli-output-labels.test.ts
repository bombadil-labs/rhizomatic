// Regression tests for CLI output-label resolution across explain, compare, verify, and run.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { E, Op, rel, T, type ProgramSpec } from "../src/author.ts";
import { calculateExport, exportOutputs, findAdditions, findWithdrawals, indexDeliveries, resolveReplayItems } from "../src/cli/offline.ts";
import { encodeFile, inspectFile, readFile } from "../src/file.ts";
import { invocationPin, selectionGraph, selectPublications } from "../src/program.ts";
import { makeValue } from "../src/value.ts";

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const utf8 = (s: string) => new TextEncoder().encode(s);
const hex = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhiz-out-labels-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

function cli(args: readonly string[], cwd: string) {
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", CLI, ...args], { cwd, encoding: "utf8", timeout: 60_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

function cliJson(args: readonly string[], cwd: string) {
  const r = cli(args, cwd);
  assert.equal(r.status, 0, `expected exit 0 for ${args.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  return { json: JSON.parse(r.stdout) as Record<string, unknown>, stderr: r.stderr };
}

const writeJson = (p: string, data: unknown): string => { writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`); return p; };

const entryDraft = (item: string, verdict: string, state: string, clash: number, note: string, score: number) => ({
  author: "author",
  pointers: [
    { role: "entry", target: { kind: "entity", text: item }, context: null },
    { role: "verdict", target: { kind: "text", value: verdict }, context: null },
    { role: "state", target: { kind: "text", value: state }, context: null },
    { role: "clash", target: { kind: "number", numerator: clash, denominator: 1 }, context: null },
    { role: "note", target: { kind: "text", value: note }, context: null },
    { role: "score", target: { kind: "number", numerator: score, denominator: 1 }, context: null },
  ],
});

// Six outputs of distinct row types, declared in an order that disagrees with Basis Text order:
// declared: verdicts, support, runStates, clashes, ignored, audit
// Text:     audit, clashes, ignored, runStates, support, verdicts
const SIX_OUTPUT_SPEC: ProgramSpec = {
  records: [{
    name: "rec", from: "res", head: "entry", header: ["author"],
    fields: {
      item: ["entry", "entity"],
      verdict: ["verdict", "text"],
      state: ["state", "text"],
      clash: ["clash", "number"],
      note: ["note", "text"],
      score: ["score", "number"],
    },
  }],
  instructions: [
    {
      name: "p_support",
      ...Op.project(rel("rec", "rows"), E.record({
        question: E.field(E.row, "item"), verdict: E.field(E.row, "verdict"), witness: E.field(E.row, "ref"),
      })),
    },
    {
      name: "p_verdicts",
      ...Op.project(rel("p_support", "rows"), E.record({ question: E.field(E.row, "question"), verdict: E.field(E.row, "verdict") })),
    },
    {
      name: "p_states",
      ...Op.project(rel("rec", "rows"), E.record({ runItem: E.field(E.row, "item"), runState: E.field(E.row, "state") })),
    },
    {
      name: "p_audit",
      ...Op.project(rel("rec", "rows"), E.record({
        author: E.field(E.row, "author"), score: E.field(E.row, "score"), target: E.field(E.row, "ref"),
      })),
    },
    {
      name: "p_clashes",
      ...Op.project(rel("p_audit", "rows"), E.record({ clashScore: E.field(E.row, "score"), sourceRef: E.field(E.row, "target") })),
    },
    {
      name: "p_ignored",
      ...Op.project(rel("rec", "rows"), E.record({ archived: E.literal(T.bool, true), reason: E.field(E.row, "note") })),
    },
  ],
  outputs: [
    { name: "verdicts", type: T.set(T.record({ question: T.entity, verdict: T.text })), relation: rel("p_verdicts", "rows") },
    { name: "support", type: T.set(T.record({ question: T.entity, verdict: T.text, witness: T.ref })), relation: rel("p_support", "rows") },
    { name: "runStates", type: T.set(T.record({ runItem: T.entity, runState: T.text })), relation: rel("p_states", "rows") },
    { name: "clashes", type: T.set(T.record({ clashScore: T.number, sourceRef: T.ref })), relation: rel("p_clashes", "rows") },
    { name: "ignored", type: T.set(T.record({ archived: T.bool, reason: T.text })), relation: rel("p_ignored", "rows") },
    { name: "audit", type: T.set(T.record({ author: T.key, score: T.number, target: T.ref })), relation: rel("p_audit", "rows") },
  ],
};

const EXPECTED_KEYS: Readonly<Record<string, readonly string[]>> = {
  verdicts: ["question", "verdict"],
  support: ["question", "verdict", "witness"],
  runStates: ["runItem", "runState"],
  clashes: ["clashScore", "sourceRef"],
  ignored: ["archived", "reason"],
  audit: ["author", "score", "target"],
};

function setupFixture(dir: string) {
  const keysPath = join(dir, "keys.json");
  const pub = cliJson(["keys", "--out", keysPath], dir).json.publicKeys as { author: string; issuer: string; observer: string };
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] };
  const cfgPath = writeJson(join(dir, "config.json"), {
    store: "./store.sqlite", keys: "./keys.json",
    containers: { res: { source: "res", boundary: "01" } },
    trust,
  });
  const verifyCfg = writeJson(join(dir, "verify.json"), { trust });
  const progPath = join(dir, "six.cbor");
  cliJson(["author", "--spec", writeJson(join(dir, "six.json"), SIX_OUTPUT_SPEC), "--out", progPath], dir);

  // rev 1: two standing entries (alpha, beta)
  const i1 = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d1.json"), [
    entryDraft("item/alpha", "pass", "running", 1, "kept", 10),
    entryDraft("item/beta", "fail", "done", 2, "dropped", 20),
  ])], dir);
  const [refAlpha, refBeta] = i1.json.refs as string[];

  // rev 2: add one new entry (gamma) -> addedVerdicts
  const i2 = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d2.json"), [
    entryDraft("item/gamma", "pass", "queued", 3, "extra", 30),
  ])], dir);
  const refGamma = (i2.json.refs as string[])[0]!;

  // rev 3: withdraw gamma -> removedVerdicts
  const i3 = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d3.json"), [
    { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: refGamma }, context: null }] },
  ])], dir);
  const refWithdrawGamma = (i3.json.refs as string[])[0]!;

  // rev 4: add second witness for existing verdict (alpha, pass) -> addedSupport
  const i4 = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d4.json"), [
    entryDraft("item/alpha", "pass", "recheck", 4, "second", 40),
  ])], dir);
  const refAlpha2 = (i4.json.refs as string[])[0]!;

  // rev 5: withdraw second witness -> removedSupport
  const i5 = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d5.json"), [
    { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: refAlpha2 }, context: null }] },
  ])], dir);
  const refWithdrawAlpha2 = (i5.json.refs as string[])[0]!;

  return {
    cfgPath, verifyCfg, progPath, pub,
    refs: { refAlpha: refAlpha!, refBeta: refBeta!, refGamma, refWithdrawGamma, refAlpha2, refWithdrawAlpha2 },
  };
}

describe("CLI output-label mapping across answer orders and candidates", () => {
  const cases: readonly {
    readonly name: string;
    readonly answers: readonly string[];
    readonly candidates: readonly string[];
  }[] = [
    { name: "subset-declared-one-candidate", answers: ["verdicts", "runStates", "clashes", "ignored"], candidates: ["support"] },
    { name: "all-no-candidate", answers: ["verdicts", "support", "runStates", "clashes", "ignored", "audit"], candidates: [] },
    { name: "subset-reordered-two-candidates", answers: ["ignored", "verdicts", "clashes", "runStates"], candidates: ["support", "audit"] },
    { name: "subset-reordered-no-candidate", answers: ["audit", "support", "runStates", "verdicts"], candidates: [] },
  ];

  test("explain returns the requested output's rows across every answer label and answer-list order", () => {
    withDir((dir) => {
      const { cfgPath, verifyCfg, progPath, refs } = setupFixture(dir);
      const expectedRefForRow = (label: string, row: Record<string, unknown>): string => {
        if (label === "verdicts" || label === "support") {
          const t = (row.question as { text: string }).text;
          return t === "item/alpha" ? refs.refAlpha : t === "item/beta" ? refs.refBeta : refs.refGamma;
        }
        if (label === "runStates") {
          const t = (row.runItem as { text: string }).text;
          return t === "item/alpha" ? refs.refAlpha : t === "item/beta" ? refs.refBeta : refs.refGamma;
        }
        if (label === "clashes") return (row.sourceRef as { address: string }).address;
        if (label === "ignored") return row.reason === "kept" ? refs.refAlpha : row.reason === "dropped" ? refs.refBeta : refs.refGamma;
        return (row.target as { address: string }).address;
      };

      // list --dump returns the 3 standing assertions at rev 2 with their exact refs.
      const dumped = cliJson(["list", "--config", cfgPath, "--container", "res", "--rev", "2", "--dump"], dir);
      const dumpedRefs = (dumped.json as unknown as { ref: string }[]).map((x) => x.ref).sort();
      assert.deepEqual(dumpedRefs, [refs.refAlpha, refs.refBeta, refs.refGamma].sort());

      for (const c of cases) {
        const inPath = writeJson(join(dir, `in-${c.name}.json`), {
          arguments: {}, slots: { res: ["res"] },
          answers: c.answers, candidates: c.candidates, batch: true,
        });
        const expPath = join(dir, `${c.name}-r2.cbor`);
        const ran = cliJson(["run", "--config", cfgPath, "--program", progPath, "--input", inPath, "--rev", "res=2", "--export", expPath], dir);
        const result = ran.json.result as { answer: Record<string, unknown[]>; candidates: Record<string, unknown[]> };

        const ver = cliJson(["verify", "--config", verifyCfg, "--file", expPath], dir);
        assert.equal(ver.json.verified, true, c.name);

        for (const label of [...c.answers, ...c.candidates]) {
          const expectedRows = c.answers.includes(label) ? result.answer[label]! : result.candidates[label]!;
          assert.equal(expectedRows.length, 3, `${c.name}/${label} expected 3 rows at rev 2`);
          for (let rowIdx = 0; rowIdx < expectedRows.length; rowIdx += 1) {
            const exp = cliJson(["explain", "--config", verifyCfg, "--file", expPath, "--output", label, "--row", String(rowIdx)], dir);
            assert.equal(exp.json.output, label, `${c.name}/${label}[${rowIdx}]`);
            const row = exp.json.row as Record<string, unknown>;
            assert.deepEqual(Object.keys(row).sort(), [...EXPECTED_KEYS[label]!].sort(), `${c.name}/${label}[${rowIdx}] row keys`);
            assert.deepEqual(row, expectedRows[rowIdx], `${c.name}/${label}[${rowIdx}] row value matches run`);
            assert.deepEqual(exp.json.refs, [expectedRefForRow(label, row)], `${c.name}/${label}[${rowIdx}] traces to exact ref`);
          }
        }
      }

      // Check concrete row content for verdicts[0].
      const expAlpha = cliJson(["explain", "--config", verifyCfg, "--file", join(dir, "all-no-candidate-r2.cbor"), "--output", "verdicts", "--row", "0"], dir);
      assert.deepEqual(expAlpha.json.row, { question: { kind: "entity", name: hex(utf8("item/alpha")), text: "item/alpha" }, verdict: "pass" });
    });
  });

  test("compare names added and withdrawn assertions across answer lists with and without candidates", () => {
    withDir((dir) => {
      const { cfgPath, verifyCfg, progPath, refs } = setupFixture(dir);

      for (const c of cases) {
        const inPath = writeJson(join(dir, `in-${c.name}.json`), {
          arguments: {}, slots: { res: ["res"] },
          answers: c.answers, candidates: c.candidates, batch: true,
        });
        const runRev = (rev: number) => {
          const expPath = join(dir, `${c.name}-r${rev}.cbor`);
          cliJson(["run", "--config", cfgPath, "--program", progPath, "--input", inPath, "--rev", `res=${rev}`, "--export", expPath], dir);
          return expPath;
        };
        const r1 = runRev(1), r2 = runRev(2), r3 = runRev(3), r4 = runRev(4), r5 = runRev(5);

        const cmpAdd = cliJson([
          "compare", "--config", verifyCfg, "--before", r1, "--after", r2, "--verdict", "verdicts", "--support", "support",
        ], dir);
        assert.deepEqual(cmpAdd.json.additions, [{ change: "addedVerdicts", added: refs.refGamma }], `${c.name}: addedVerdicts`);

        const cmpRem = cliJson([
          "compare", "--config", verifyCfg, "--before", r2, "--after", r3, "--verdict", "verdicts", "--support", "support",
        ], dir);
        assert.deepEqual(
          cmpRem.json.withdrawals,
          [{ change: "removedVerdicts", withdrawn: refs.refGamma, by: refs.refWithdrawGamma }],
          `${c.name}: removedVerdicts`,
        );

        const cmpAddSup = cliJson([
          "compare", "--config", verifyCfg, "--before", r3, "--after", r4, "--verdict", "verdicts", "--support", "support",
        ], dir);
        assert.deepEqual(cmpAddSup.json.additions, [{ change: "addedSupport", added: refs.refAlpha2 }], `${c.name}: addedSupport`);

        const cmpRemSup = cliJson([
          "compare", "--config", verifyCfg, "--before", r4, "--after", r5, "--verdict", "verdicts", "--support", "support",
        ], dir);
        assert.deepEqual(
          cmpRemSup.json.withdrawals,
          [{ change: "removedSupport", withdrawn: refs.refAlpha2, by: refs.refWithdrawAlpha2 }],
          `${c.name}: removedSupport`,
        );
      }
    });
  });

  test("explain and compare refuse labels absent from the export and name the export's available answers", () => {
    withDir((dir) => {
      const { cfgPath, verifyCfg, progPath } = setupFixture(dir);
      const inPath = writeJson(join(dir, "in-sub.json"), {
        arguments: {}, slots: { res: ["res"] },
        answers: ["verdicts", "runStates"], candidates: ["support"], batch: true,
      });
      const e1 = join(dir, "sub-r1.cbor"), e2 = join(dir, "sub-r2.cbor");
      cliJson(["run", "--config", cfgPath, "--program", progPath, "--input", inPath, "--rev", "res=1", "--export", e1], dir);
      cliJson(["run", "--config", cfgPath, "--program", progPath, "--input", inPath, "--rev", "res=2", "--export", e2], dir);

      // explain refuses both a program output not in the export (audit) and an unknown name, listing the export's outputs.
      for (const bad of ["audit", "nonexistent"]) {
        const r = cli(["explain", "--config", verifyCfg, "--file", e1, "--output", bad, "--row", "0"], dir);
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, new RegExp(`unknown output .*${bad}`));
        for (const present of ["verdicts", "runStates", "support"]) assert.ok(r.stderr.includes(present), `explain stderr should name ${present}: ${r.stderr}`);
        assert.ok(!r.stderr.includes("clashes"), `explain stderr should not name absent output clashes: ${r.stderr}`);
      }

      // compare refuses a label absent from the export and names the export's outputs.
      for (const args of [
        ["compare", "--config", verifyCfg, "--before", e1, "--after", e2, "--verdict", "audit", "--support", "support"],
        ["compare", "--config", verifyCfg, "--before", e1, "--after", e2, "--verdict", "verdicts", "--support", "audit"],
      ]) {
        const r = cli(args, dir);
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, /unknown --(verdict|support) "audit"/);
        for (const present of ["verdicts", "runStates", "support"]) assert.ok(r.stderr.includes(present), `compare stderr should name ${present}: ${r.stderr}`);
      }

      // compare with valid labels of incompatible shape still reports incompatible-comparison with types.
      const incompat = cli(["compare", "--config", verifyCfg, "--before", e1, "--after", e2, "--verdict", "verdicts", "--support", "runStates"], dir);
      assert.notEqual(incompat.status, 0);
      assert.match(incompat.stderr, /incompatible-comparison/);
      assert.match(incompat.stderr, /--support "runStates" = Set\(\{runItem: Entity, runState: Text\}\)/);

      // Direct offline helpers: exportOutputs omits `output` without calc, matches with calc, and findAdditions/findWithdrawals refuse unknown labels.
      const load = (p: string) => {
        const idx = indexDeliveries([new Uint8Array(readFileSync(p))]); assert.ok(idx.ok);
        const res = resolveReplayItems(idx.index.allOf("replay")[0]!.digest, idx.index); assert.ok(res.ok);
        const sel = selectPublications(invocationPin(res.items.invocation), (pin) => idx.index.lookup(pin).map((x) => x.bytes), []);
        assert.ok(sel.ok);
        return { index: idx.index, items: res.items, graph: selectionGraph(sel.selection) };
      };
      const b = load(e1), a = load(e2), aCalc = calculateExport(a.items.basis, a.graph);
      const bare = exportOutputs(a.items.basis);
      const withCalc = exportOutputs(a.items.basis, aCalc);
      assert.ok(bare.every((o) => !("output" in o)), "exportOutputs without calc must not include an output ordinal");
      assert.deepEqual(
        bare.map(({ kind, label, position }) => ({ kind, label, position })),
        withCalc.map(({ kind, label, position }) => ({ kind, label, position })),
      );
      assert.deepEqual(
        withCalc.map(({ kind, label, position, output }) => ({ kind, label, position, output })),
        [
          { kind: "answer", label: "runStates", position: 0, output: 2 },
          { kind: "answer", label: "verdicts", position: 1, output: 0 },
          { kind: "candidates", label: "support", position: 0, output: 1 },
        ],
      );
      const dummySet = makeValue(T.set(T.record({ question: T.entity, verdict: T.text })), [
        [["question", { kind: "entity", name: utf8("item/gamma") }], ["verdict", { kind: "text", value: "pass" }]],
      ]);
      assert.ok(dummySet.ok);
      const emptySet = makeValue(T.set(T.record({ question: T.entity, verdict: T.text, witness: T.ref })), []);
      assert.ok(emptySet.ok);
      assert.throws(
        () => findAdditions(b.index, a, "audit", "support", dummySet.value, emptySet.value, aCalc),
        /unknown output "audit" \(available: runStates, verdicts, support\)/,
      );
      // With a real withdrawal (rev 2 -> rev 3), findWithdrawals also refuses an unknown label.
      const e3 = join(dir, "sub-r3.cbor");
      cliJson(["run", "--config", cfgPath, "--program", progPath, "--input", inPath, "--rev", "res=3", "--export", e3], dir);
      const c3 = load(e3);
      assert.throws(
        () => findWithdrawals(a, c3, "audit", "support", dummySet.value, emptySet.value),
        /unknown output "audit" \(available: runStates, verdicts, support\)/,
      );
    });
  });

  test("explain and compare refuse a label present in before only, and unverified exports never list available labels", () => {
    withDir((dir) => {
      const { cfgPath, verifyCfg, progPath } = setupFixture(dir);
      const beforeIn = writeJson(join(dir, "in-before.json"), {
        arguments: {}, slots: { res: ["res"] },
        answers: ["verdicts", "runStates"], candidates: ["support"], batch: true,
      });
      const afterIn = writeJson(join(dir, "in-after.json"), {
        arguments: {}, slots: { res: ["res"] },
        answers: ["clashes"], candidates: ["audit"], batch: true,
      });
      const beforeExp = join(dir, "before.cbor"), afterExp = join(dir, "after.cbor");
      cliJson(["run", "--config", cfgPath, "--program", progPath, "--input", beforeIn, "--rev", "res=1", "--export", beforeExp], dir);
      cliJson(["run", "--config", cfgPath, "--program", progPath, "--input", afterIn, "--rev", "res=2", "--export", afterExp], dir);

      // Label present in before only: compare refuses it on the after export (both --verdict and --support), and explain refuses it on after.
      const beforeOnlyVerdict = cli([
        "compare", "--config", verifyCfg, "--before", beforeExp, "--after", afterExp, "--verdict", "verdicts", "--support", "audit",
      ], dir);
      assert.notEqual(beforeOnlyVerdict.status, 0);
      assert.match(beforeOnlyVerdict.stderr, /unknown --verdict "verdicts" in after export \(available: clashes, audit\)/);

      const beforeOnlySupport = cli([
        "compare", "--config", verifyCfg, "--before", beforeExp, "--after", afterExp, "--verdict", "runStates", "--support", "support",
      ], dir);
      assert.notEqual(beforeOnlySupport.status, 0);
      assert.match(beforeOnlySupport.stderr, /unknown --verdict "runStates" in after export \(available: clashes, audit\)/);

      const beforeOnlySupport2 = cli([
        "compare", "--config", verifyCfg, "--before", beforeExp, "--after", afterExp, "--verdict", "verdicts", "--support", "support",
      ], dir);
      assert.notEqual(beforeOnlySupport2.status, 0);
      assert.match(beforeOnlySupport2.stderr, /unknown --verdict "verdicts" in after export \(available: clashes, audit\)/);

      const afterBothIn = writeJson(join(dir, "in-after-shared.json"), {
        arguments: {}, slots: { res: ["res"] },
        answers: ["runStates", "clashes"], candidates: ["audit"], batch: true,
      });
      const afterSharedExp = join(dir, "after-shared.cbor");
      cliJson(["run", "--config", cfgPath, "--program", progPath, "--input", afterBothIn, "--rev", "res=2", "--export", afterSharedExp], dir);
      const beforeOnlySupportOnly = cli([
        "compare", "--config", verifyCfg, "--before", beforeExp, "--after", afterSharedExp, "--verdict", "runStates", "--support", "support",
      ], dir);
      assert.notEqual(beforeOnlySupportOnly.status, 0);
      assert.match(beforeOnlySupportOnly.stderr, /unknown --support "support" in after export \(available: clashes, runStates, audit\)/);

      const explainAfter = cli(["explain", "--config", verifyCfg, "--file", afterExp, "--output", "verdicts", "--row", "0"], dir);
      assert.notEqual(explainAfter.status, 0);
      assert.match(explainAfter.stderr, /unknown output "verdicts" \(available: clashes, audit\)/);

      // Unverified exports (both wrong trust accepted keys and tampered proof bytes) must not list available labels.
      const wrongTrustCfg = writeJson(join(dir, "wrong-trust.json"), {
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: "11".repeat(32), observer: "22".repeat(32) }] },
      });
      const tamperExport = (src: string, dst: string) => {
        const raw = readFile(new Uint8Array(readFileSync(src)));
        const insp = inspectFile(new Uint8Array(readFileSync(src)));
        assert.ok(raw.ok && insp.ok);
        // Drop one coverage body so loadExport succeeds while verifyReplay fails.
        const replayDigestHex = hex(insp.members.find((m) => m.outcome.kind === "replay")!.bytes);
        const dropPos = insp.members.find((m) => m.outcome.kind === "body" && hex(m.bytes) !== replayDigestHex)!.position;
        writeFileSync(dst, encodeFile(raw.members.filter((_, i) => i !== dropPos)).bytes);
      };
      const badBefore = join(dir, "bad-before.cbor"), badAfter = join(dir, "bad-after.cbor");
      tamperExport(beforeExp, badBefore);
      tamperExport(afterExp, badAfter);

      for (const [label, cfg, bFile, aFile] of [
        ["wrong-trust", wrongTrustCfg, beforeExp, afterExp],
        ["damaged-export", verifyCfg, badBefore, badAfter],
      ] as const) {
        const cmpBadBefore = cli([
          "compare", "--config", cfg, "--before", bFile, "--after", aFile, "--verdict", "nonexistent", "--support", "support",
        ], dir);
        assert.notEqual(cmpBadBefore.status, 0, `${label}: compare bad before`);
        assert.match(cmpBadBefore.stderr, /unknown --verdict "nonexistent" in before export \(2 answer output\(s\)\)/);
        assert.ok(!cmpBadBefore.stderr.includes("available:"), `${label}: must not leak available labels on unverified before`);
        for (const leak of ["verdicts", "runStates", "support"]) {
          assert.ok(!cmpBadBefore.stderr.includes(leak), `${label}: must not mention ${leak}: ${cmpBadBefore.stderr}`);
        }

        const cmpBadAfter = cli([
          "compare", "--config", cfg, "--before", beforeExp, "--after", aFile, "--verdict", "verdicts", "--support", "support",
        ], dir);
        assert.notEqual(cmpBadAfter.status, 0, `${label}: compare bad after`);
        assert.match(cmpBadAfter.stderr, /unknown --verdict "verdicts" in after export \(1 answer output\(s\)\)/);
        assert.ok(!cmpBadAfter.stderr.includes("available:"), `${label}: must not leak available labels on unverified after`);
        for (const leak of ["clashes", "audit"]) {
          assert.ok(!cmpBadAfter.stderr.includes(leak), `${label}: must not mention ${leak}: ${cmpBadAfter.stderr}`);
        }

        const expBad = cli(["explain", "--config", cfg, "--file", bFile, "--output", "nonexistent", "--row", "0"], dir);
        assert.notEqual(expBad.status, 0, `${label}: explain unverified`);
        assert.match(expBad.stderr, /verification failed for replay/);
        assert.ok(!expBad.stderr.includes("available:"), `${label}: explain must not leak available labels on unverified export`);
        for (const leak of ["verdicts", "runStates", "support"]) {
          assert.ok(!expBad.stderr.includes(leak), `${label}: explain must not mention ${leak}: ${expBad.stderr}`);
        }
      }
    });
  });
});
