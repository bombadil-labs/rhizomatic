// Operator config limits: validation, ceilings, local-store scope, stderr notice, byte-identical export, and isolation of outside-reading commands.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE } from "../src/assertion.ts";
import { E, encodeProgram, Op, rel, T } from "../src/author.ts";
import { runCli } from "../src/cli.ts";
import { encodeFile } from "../src/file.ts";
import { DEFAULT_LIMITS, ExecutionLimit, type Limits } from "../src/limits.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
type LimitKey = keyof Limits;
const LIMIT_KEYS = Object.keys(DEFAULT_LIMITS) as LimitKey[];

function withDir<TRes>(fn: (dir: string) => TRes): TRes {
  const dir = mkdtempSync(join(tmpdir(), "rhizomatic-oplim-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const writeJson = (p: string, data: unknown): string => { writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`); return p; };

function captureCli(argv: readonly string[], limits?: Limits): { readonly status: number; readonly stdout: string; readonly stderr: string } {
  let stdout = "", stderr = "";
  const origOut = process.stdout.write.bind(process.stdout), origErr = process.stderr.write.bind(process.stderr);
  process.stdout.write = ((c: string | Uint8Array) => { stdout += typeof c === "string" ? c : Buffer.from(c).toString("utf8"); return true; }) as typeof process.stdout.write;
  process.stderr.write = ((c: string | Uint8Array) => { stderr += typeof c === "string" ? c : Buffer.from(c).toString("utf8"); return true; }) as typeof process.stderr.write;
  try {
    return { status: runCli(argv, limits), stdout, stderr };
  } finally {
    process.stdout.write = origOut;
    process.stderr.write = origErr;
  }
}

function cliOk(argv: readonly string[], limits?: Limits) {
  const r = captureCli(argv, limits);
  assert.equal(r.status, 0, `expected exit 0 for ${argv.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  return { json: JSON.parse(r.stdout) as Record<string, unknown>, stdout: r.stdout, stderr: r.stderr };
}

function initWorkspace(dir: string, limits?: unknown) {
  const keysPath = join(dir, "keys.json");
  const { json } = cliOk(["keys", "--out", keysPath]);
  const pub = json.publicKeys as { author: string; issuer: string; observer: string };
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] };
  const baseCfg = {
    store: "./store.sqlite", keys: "./keys.json",
    containers: { data: { source: "data", boundary: "01" }, director: { source: "director", boundary: "02" } },
    trust,
  };
  const cfgPath = writeJson(join(dir, "config.json"), limits === undefined ? baseCfg : { ...baseCfg, limits });
  const verifyCfg = writeJson(join(dir, "verify.json"), { trust });
  return { keysPath, pub, trust, baseCfg, cfgPath, verifyCfg };
}

function makeSimpleProgram(dir: string) {
  const keyRow = T.record({ role: T.text, target: T.target }), refRow = T.record({ ref: T.ref });
  const enc = encodeProgram({
    parameters: [{ name: "ks", kind: "relation", type: T.set(keyRow) }],
    slots: [{ name: "s", mode: "indexed" }],
    instructions: [
      { name: "fetch", ...Op.read("s", "incoming", rel("ks")) },
      { name: "proj", ...Op.project(rel("fetch", "rows"), E.record({ ref: E.field(E.field(E.row, "value"), "ref") })) },
    ],
    outputs: [{ name: "out", type: T.set(refRow), relation: rel("proj", "rows") }],
  });
  assert.ok(enc.ok);
  const progPath = join(dir, "simple.cbor");
  writeFileSync(progPath, enc.bytes);
  const inPath = writeJson(join(dir, "simple-in.json"), {
    arguments: { ks: [{ role: "k", target: { kind: "text", value: "a" } }, { role: "k", target: { kind: "text", value: "b" } }] },
    slots: { s: ["data"] }, answers: ["out"],
  });
  return { progPath, inPath };
}

/** Builds a tiny program whose `where` expression nests `not` `nest` times (exceeding default depth 128 when nest >= 130). */
function makeDeepProgram(dir: string, nest: number) {
  let expr: unknown = ["literal", { kind: "bool" }, true];
  for (let i = 0; i < nest; i += 1) expr = ["not", expr];
  const refRow = T.record({ ref: T.ref });
  const enc = encodeProgram({
    slots: [{ name: "s", mode: "batch" }],
    instructions: [
      { name: "u", op: "values", type: { kind: "record", fields: [] }, rows: [["record", []]] },
      { name: "all", op: "read", slot: "s", index: "all", keys: ["u", "rows"] },
      { name: "filt", op: "where", input: ["all", "rows"], expr },
      { name: "proj", ...Op.project(rel("filt", "rows"), E.record({ ref: E.field(E.field(E.row, "value"), "ref") })) },
    ],
    outputs: [{ name: "out", type: T.set(refRow), relation: rel("proj", "rows") }],
  }, { depth: nest + 32 });
  assert.ok(enc.ok, enc.ok ? "" : enc.reason);
  const progPath = join(dir, "deep.cbor");
  writeFileSync(progPath, enc.bytes);
  const inPath = writeJson(join(dir, "deep-in.json"), {
    arguments: {}, slots: { s: ["data"] }, answers: ["out"], batch: true,
  });
  return { progPath, inPath };
}

describe("config limits validation and ceilings", () => {
  test("refuses non-object, unknown names, non-integers, zero, negatives, and values above each ceiling naming the key", () => {
    withDir((dir) => {
      const { baseCfg } = initWorkspace(dir);
      const runWithRaw = (rawJson: string) => {
        const p = join(dir, "bad.json");
        writeFileSync(p, rawJson);
        return captureCli(["list", "--config", p]);
      };
      const runWithLimits = (limits: unknown) => runWithRaw(JSON.stringify({ ...baseCfg, limits }));

      for (const bad of [null, [], 42, "steps", true]) {
        const r = runWithLimits(bad);
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, /config\.limits must be a JSON object/);
      }

      const unk = runWithLimits({ bogusLimit: 10 });
      assert.notEqual(unk.status, 0);
      assert.match(unk.stderr, /unknown limit "bogusLimit" in config\.limits/);

      const proto = runWithRaw(`{"store":"./store.sqlite","keys":"./keys.json","containers":${JSON.stringify(baseCfg.containers)},"trust":${JSON.stringify(baseCfg.trust)},"limits":{"__proto__":10}}`);
      assert.notEqual(proto.status, 0);
      assert.match(proto.stderr, /unknown limit "__proto__" in config\.limits/);

      for (const badVal of [0, -1, -100, 1.5, "100", null, true, {}, []]) {
        const r = runWithLimits({ candidates: badVal });
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, /config\.limits\.candidates must be a positive integer/);
      }

      for (const k of LIMIT_KEYS) {
        const over = ExecutionLimit.ceilings[k] + 1;
        const r = runWithLimits({ [k]: over });
        assert.notEqual(r.status, 0, `${k} = ${over} must be refused`);
        assert.match(r.stderr, new RegExp(`config\\.limits\\.${k} \\(${over}\\) exceeds ceiling ${ExecutionLimit.ceilings[k]}`));
      }

      const huge = runWithLimits({ steps: 1e20 });
      assert.notEqual(huge.status, 0);
      assert.match(huge.stderr, /config\.limits\.steps.*exceeds ceiling/);

      // Exact ceilings and empty object are accepted.
      const atCeil = writeJson(join(dir, "ceil.json"), { ...baseCfg, limits: { ...ExecutionLimit.ceilings } });
      assert.equal(captureCli(["list", "--config", atCeil]).status, 0);
      const emptyLim = writeJson(join(dir, "empty.json"), { ...baseCfg, limits: {} });
      assert.equal(captureCli(["list", "--config", emptyLim]).status, 0);
    });
  });
});

describe("operator config limits apply to local run, publish, and author --against", () => {
  test("run fails at small base limit, passes with raised config limit, logs stderr line, keeps stdout and export byte-identical", () => {
    withDir((dir) => {
      const { baseCfg, cfgPath, verifyCfg } = initWorkspace(dir);
      cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d.json"), [
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "a" }, context: null }] },
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "b" }, context: null }] },
      ])]);
      const { progPath, inPath } = makeSimpleProgram(dir);

      // Baseline default run with and without export: no "limits:" line on stderr.
      const defPlain = cliOk(["run", "--config", cfgPath, "--program", progPath, "--input", inPath]);
      assert.doesNotMatch(defPlain.stderr, /^limits:/m);
      const expDef = join(dir, "def.cbor");
      const defRun = cliOk(["run", "--config", cfgPath, "--program", progPath, "--input", inPath, "--export", expDef]);
      assert.doesNotMatch(defRun.stderr, /^limits:/m);

      // Explicit default value in config also prints no "limits:" line and keeps stdout identical.
      const sameDefCfg = writeJson(join(dir, "same-def.json"), { ...baseCfg, limits: { candidates: DEFAULT_LIMITS.candidates } });
      const sameDefRun = cliOk(["run", "--config", sameDefCfg, "--program", progPath, "--input", inPath]);
      assert.doesNotMatch(sameDefRun.stderr, /^limits:/m);
      assert.equal(sameDefRun.stdout, defPlain.stdout);

      // Small test limit via hook: fails without config.limits, passes when config.limits raises candidates.
      const failRun = captureCli(["run", "--config", cfgPath, "--program", progPath, "--input", inPath], { candidates: 5 });
      assert.equal(failRun.status, 2);
      assert.match(failRun.stderr, /limit candidates exceeded.*limit 5/);

      const raisedCfg = writeJson(join(dir, "raised.json"), { ...baseCfg, limits: { candidates: 200_000, runNodes: 10_000_000 } });
      const expRaised = join(dir, "raised.cbor");
      const raisedRun = cliOk(["run", "--config", raisedCfg, "--program", progPath, "--input", inPath, "--export", expRaised], { candidates: 5 });

      const limLines = raisedRun.stderr.split("\n").filter((l) => l.startsWith("limits:"));
      assert.equal(limLines.length, 1);
      assert.equal(limLines[0], `limits: runNodes=10000000 (default ${DEFAULT_LIMITS.runNodes}), candidates=200000 (default ${DEFAULT_LIMITS.candidates})`);

      // Stdout JSON (excluding export path) and export bytes are identical to default run.
      const defOut = JSON.parse(defRun.stdout) as Record<string, unknown>;
      const raisedOut = JSON.parse(raisedRun.stdout) as Record<string, unknown>;
      delete defOut.export;
      delete raisedOut.export;
      assert.deepEqual(raisedOut, defOut);
      assert.equal(Buffer.compare(readFileSync(expDef), readFileSync(expRaised)), 0, "export under raised limits must be byte-identical");

      // Export verifies cleanly on a machine with default limits.
      const ver = cliOk(["verify", "--config", verifyCfg, "--file", expRaised]);
      assert.equal(ver.json.verified, true);
    });
  });

  test("real default depth (no hook): fails at default 128, passes with config depth 200, and verify refuses export at default 128", () => {
    withDir((dir) => {
      const { baseCfg, cfgPath, verifyCfg } = initWorkspace(dir);
      cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d.json"), [
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "a" }, context: null }] },
      ])]);
      const { progPath, inPath } = makeDeepProgram(dir, 132);

      const failDef = captureCli(["run", "--config", cfgPath, "--program", progPath, "--input", inPath]);
      assert.equal(failDef.status, 2);
      assert.match(failDef.stderr, /limit depth exceeded.*limit 128/);

      const raisedCfg = writeJson(join(dir, "deep-cfg.json"), { ...baseCfg, limits: { depth: 200 } });
      const deepExp = join(dir, "deep-exp.cbor");
      const okRun = cliOk(["run", "--config", raisedCfg, "--program", progPath, "--input", inPath, "--export", deepExp]);
      assert.match(okRun.stderr, /^limits: depth=200 \(default 128\)$/m);

      // Default verify refuses the export because its own depth exceeds default 128.
      const verDef = captureCli(["verify", "--config", verifyCfg, "--file", deepExp]);
      assert.equal(verDef.status, 2);
      assert.match(verDef.stderr, /limit depth exceeded.*limit 128/);
    });
  });

  test("publish and author --against apply config limits on the operator's own store", () => {
    withDir((dir) => {
      const { baseCfg, cfgPath } = initWorkspace(dir);
      const t = { kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } };
      const v1 = writeJson(join(dir, "v1.json"), {
        parameters: [{ name: "r", kind: "relation", type: t }],
        instructions: [{ name: "a", op: "where", input: ["r"], expr: ["gt", ["field", ["row"], "n"], ["literal", { kind: "number" }, 0]] }],
        outputs: [{ name: "out", type: t, relation: ["a", "rows"] }],
      });
      const v2 = writeJson(join(dir, "v2.json"), {
        parameters: [{ name: "r", kind: "relation", type: t }],
        instructions: [{ name: "a", op: "where", input: ["r"], expr: ["gt", ["field", ["row"], "n"], ["literal", { kind: "number" }, 1]] }],
        outputs: [{ name: "out", type: t, relation: ["a", "rows"] }],
      });
      const drafts1 = join(dir, "v1.drafts.json");
      cliOk(["author", "--spec", v1, "--drafts", drafts1, "--program-id", "filt"]);
      cliOk(["import", "--config", cfgPath, "--container", "director", "--draft", drafts1]);

      const raisedCfg = writeJson(join(dir, "raised.json"), { ...baseCfg, limits: { candidates: 200_000 } });

      // publish fails at small hook limit without config.limits, succeeds with config.limits.
      const pubFail = captureCli(["publish", "--config", cfgPath, "--container", "director", "--program-id", "filt"], { candidates: 2 });
      assert.equal(pubFail.status, 2);
      assert.match(pubFail.stderr, /limit candidates exceeded.*limit 2/);

      const pubOk = cliOk(["publish", "--config", raisedCfg, "--container", "director", "--program-id", "filt"], { candidates: 2 });
      assert.match(pubOk.stderr, /^limits: candidates=200000 \(default 65536\)$/m);

      // author --against fails at small hook limit without config.limits, succeeds with config.limits.
      const patchFail = join(dir, "patch-fail.json");
      const agFail = captureCli(
        ["author", "--spec", v2, "--program-id", "filt", "--against", "director", "--config", cfgPath, "--drafts", patchFail],
        { candidates: 2 },
      );
      assert.equal(agFail.status, 2);
      assert.match(agFail.stderr, /limit candidates exceeded.*limit 2/);

      const patchOk = join(dir, "patch-ok.json");
      const agOk = cliOk(
        ["author", "--spec", v2, "--program-id", "filt", "--against", "director", "--config", raisedCfg, "--drafts", patchOk],
        { candidates: 2 },
      );
      assert.match(agOk.stderr, /^limits: candidates=200000 \(default 65536\)$/m);
    });
  });

  test("per-site limit wiring: run storeColumn, publish checkProgram, publish importItems, author --against reviseProgramDrafts", () => {
    withDir((dir) => {
      const { baseCfg, cfgPath } = initWorkspace(dir);
      const longText = "a".repeat(600);
      cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d.json"), [
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "a" }, context: null }, { role: "p", target: { kind: "text", value: longText }, context: null }] },
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "b" }, context: null }, { role: "p", target: { kind: "text", value: longText }, context: null }] },
      ])]);

      // 1. run storeColumn: lowered outputOctets passes sequence questions (294) and stops inside store.query ("query rows").
      const { progPath, inPath } = makeSimpleProgram(dir);
      const lowOutCfg = writeJson(join(dir, "low-out.json"), { ...baseCfg, limits: { outputOctets: 350 } });
      const scRes = captureCli(["run", "--config", lowOutCfg, "--program", progPath, "--input", inPath]);
      assert.equal(scRes.status, 2);
      assert.match(scRes.stderr, /limit outputOctets exceeded.*query bodies exceeds 350 output octets/);

      // 2. publish checkProgram: deep program (depth 132 > default 128) with an unpublished import.
      let deepExpr: unknown = ["literal", { kind: "bool" }, true];
      for (let i = 0; i < 132; i += 1) deepExpr = ["not", deepExpr];
      const t = { kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } };
      const deepSpec = writeJson(join(dir, "deep-pub.json"), {
        parameters: [{ name: "r", kind: "relation", type: t }],
        imports: [{ name: "dep", pin: "11".repeat(32), interface: { parameters: [], slots: [], outputs: [{ name: "o", type: t }] } }],
        instructions: [{ name: "a", op: "where", input: ["r"], expr: deepExpr }],
        outputs: [{ name: "out", type: t, relation: ["a", "rows"] }],
      });
      const deepDrafts = join(dir, "deep-pub.drafts.json");
      cliOk(["author", "--spec", deepSpec, "--drafts", deepDrafts, "--program-id", "deep_p"], { depth: 200 });
      cliOk(["import", "--config", cfgPath, "--container", "director", "--draft", deepDrafts]);
      const depthCfg = writeJson(join(dir, "depth-cfg.json"), { ...baseCfg, limits: { depth: 200 } });
      const deepPub = cliOk(["publish", "--config", depthCfg, "--container", "director", "--program-id", "deep_p"]);
      assert.match(deepPub.stderr, /warning: import "dep".*has no standing publication/);

      // 3. publish importItems: lowered itemOctets passes gather/standing/checkProgram (--dry-run succeeds),
      //    but stops store.importItems on the assembled publication assertion body.
      const v1 = writeJson(join(dir, "v1.json"), {
        parameters: [{ name: "r", kind: "relation", type: t }],
        instructions: [{ name: "a", op: "where", input: ["r"], expr: ["gt", ["field", ["row"], "n"], ["literal", { kind: "number" }, 0]] }],
        outputs: [{ name: "out", type: t, relation: ["a", "rows"] }],
      });
      const v1Drafts = join(dir, "v1.drafts.json");
      cliOk(["author", "--spec", v1, "--drafts", v1Drafts, "--program-id", "small_p"]);
      cliOk(["import", "--config", cfgPath, "--container", "director", "--draft", v1Drafts]);

      const bigLitObj = {
        parameters: [{ name: "r", kind: "relation", type: t }],
        instructions: [
          { name: "a", op: "where", input: ["r"], expr: ["eq", ["literal", { kind: "text" }, "x".repeat(400)], ["literal", { kind: "text" }, "x".repeat(400)]] },
          { name: "b", op: "where", input: ["a", "rows"], expr: ["eq", ["literal", { kind: "text" }, "y".repeat(400)], ["literal", { kind: "text" }, "y".repeat(400)]] },
          { name: "c", op: "where", input: ["b", "rows"], expr: ["eq", ["literal", { kind: "text" }, "z".repeat(400)], ["literal", { kind: "text" }, "z".repeat(400)]] },
        ],
        outputs: [{ name: "out", type: t, relation: ["c", "rows"] }],
      };
      const encBig = encodeProgram(bigLitObj);
      assert.ok(encBig.ok);
      const bigLitSpec = writeJson(join(dir, "biglit.json"), bigLitObj);
      const bigLitDrafts = join(dir, "biglit.drafts.json");
      cliOk(["author", "--spec", bigLitSpec, "--drafts", bigLitDrafts, "--program-id", "biglit_p"]);
      cliOk(["import", "--config", cfgPath, "--container", "director", "--draft", bigLitDrafts]);
      // Publication assertion wraps g.bytes with ~210 octets of assertion header + pin + entity;
      // setting itemOctets to g.bytes.length + 50 lets gather/standing/checkProgram pass (--dry-run exits 0)
      // and trips store.importItems on the assembled publication member.
      const boundOctets = encBig.bytes.length + 50;
      const lowItemCfg = writeJson(join(dir, "low-item.json"), { ...baseCfg, limits: { itemOctets: boundOctets } });
      const dryLow = captureCli(["publish", "--config", lowItemCfg, "--container", "director", "--program-id", "biglit_p", "--dry-run"]);
      assert.equal(dryLow.status, 0, `dry-run must pass gather/standing/checkProgram at itemOctets=${boundOctets}: ${dryLow.stderr}`);
      const pubLow = captureCli(["publish", "--config", lowItemCfg, "--container", "director", "--program-id", "biglit_p"]);
      assert.equal(pubLow.status, 2);
      assert.match(pubLow.stderr, new RegExp(`limit itemOctets exceeded: member exceeds ${boundOctets} octets`));

      // 4. author --against reviseProgramDrafts: shallow v1 in store, deep v2 (depth 132) in --spec.
      const deepV2 = writeJson(join(dir, "deep-v2.json"), {
        parameters: [{ name: "r", kind: "relation", type: t }],
        instructions: [{ name: "a", op: "where", input: ["r"], expr: deepExpr }],
        outputs: [{ name: "out", type: t, relation: ["a", "rows"] }],
      });
      const revFail = captureCli(["author", "--spec", deepV2, "--program-id", "small_p", "--against", "director", "--config", cfgPath, "--drafts", join(dir, "rev-fail.json")]);
      assert.equal(revFail.status, 2);
      assert.match(revFail.stderr, /limit depth exceeded.*limit 128/);
      const revOk = cliOk(["author", "--spec", deepV2, "--program-id", "small_p", "--against", "director", "--config", depthCfg, "--drafts", join(dir, "rev-ok.json")]);
      assert.match(revOk.stderr, /^limits: depth=200 \(default 128\)$/m);
    });
  });
});

describe("config limits never apply to outside-reading commands", () => {
  function setupOutsideFixture(dir: string) {
    const { baseCfg, cfgPath } = initWorkspace(dir);
    cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d.json"), [
      { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "a" }, context: null }] },
    ])]);
    const raisedCfg = writeJson(join(dir, "raised-outside.json"), {
      ...baseCfg,
      limits: { suppliedOctets: 134_217_728, itemOctets: 33_554_432, depth: 200, candidates: 200_000 },
    });
    const { progPath, inPath } = makeDeepProgram(dir, 132);
    const deepExp = join(dir, "deep-exp.cbor");
    cliOk(["run", "--config", raisedCfg, "--program", progPath, "--input", inPath, "--export", deepExp]);

    const { progPath: sProg, inPath: sIn } = makeSimpleProgram(dir);
    const goodExp = join(dir, "good.cbor");
    cliOk(["run", "--config", cfgPath, "--program", sProg, "--input", sIn, "--export", goodExp]);

    const huge = join(dir, "huge.cbor");
    writeFileSync(huge, "");
    truncateSync(huge, DEFAULT_LIMITS.suppliedOctets + 1);

    const encA = encodeAssertion({
      generation: GENERATION, profile: PROFILE, author: new Uint8Array(32).fill(7), authored: null, lower: null, upper: null,
      pointers: [{ role: "k", target: { kind: "text", value: "outside-member" }, context: null }],
    });
    assert.ok(encA.ok);
    const smallFile = join(dir, "small.cbor");
    writeFileSync(smallFile, encodeFile([encA.bytes]).bytes);
    return { raisedCfg, deepExp, goodExp, huge, smallFile };
  }

  test("verify ignores config limits (both file size and nesting depth stay at defaults)", () => {
    withDir((dir) => {
      const { raisedCfg, deepExp, huge } = setupOutsideFixture(dir);
      const rSize = captureCli(["verify", "--config", raisedCfg, "--file", huge]);
      assert.notEqual(rSize.status, 0);
      assert.match(rSize.stderr, new RegExp(`exceeds suppliedOctets limit.*limit ${DEFAULT_LIMITS.suppliedOctets}`));
      assert.doesNotMatch(rSize.stderr, /^limits:/m);

      const rDepth = captureCli(["verify", "--config", raisedCfg, "--file", deepExp]);
      assert.equal(rDepth.status, 2);
      assert.match(rDepth.stderr, /limit depth exceeded.*limit 128/);
      assert.doesNotMatch(rDepth.stderr, /^limits:/m);
    });
  });

  test("compare ignores config limits (both file size and nesting depth stay at defaults)", () => {
    withDir((dir) => {
      const { raisedCfg, deepExp, goodExp, huge } = setupOutsideFixture(dir);
      const rSize = captureCli(["compare", "--config", raisedCfg, "--before", huge, "--after", goodExp]);
      assert.notEqual(rSize.status, 0);
      assert.match(rSize.stderr, new RegExp(`exceeds suppliedOctets limit.*limit ${DEFAULT_LIMITS.suppliedOctets}`));
      assert.doesNotMatch(rSize.stderr, /^limits:/m);

      const rDepth = captureCli(["compare", "--config", raisedCfg, "--before", deepExp, "--after", goodExp]);
      assert.equal(rDepth.status, 2);
      assert.match(rDepth.stderr, /limit depth exceeded.*limit 128/);
      assert.doesNotMatch(rDepth.stderr, /^limits:/m);
    });
  });

  test("explain ignores config limits (both file size and nesting depth stay at defaults)", () => {
    withDir((dir) => {
      const { raisedCfg, deepExp, huge } = setupOutsideFixture(dir);
      const rSize = captureCli(["explain", "--config", raisedCfg, "--file", huge]);
      assert.notEqual(rSize.status, 0);
      assert.match(rSize.stderr, new RegExp(`exceeds suppliedOctets limit.*limit ${DEFAULT_LIMITS.suppliedOctets}`));
      assert.doesNotMatch(rSize.stderr, /^limits:/m);

      const rDepth = captureCli(["explain", "--config", raisedCfg, "--file", deepExp]);
      assert.equal(rDepth.status, 2);
      assert.match(rDepth.stderr, /limit depth exceeded.*limit 128/);
      assert.doesNotMatch(rDepth.stderr, /^limits:/m);
    });
  });

  test("import --file ignores config limits (both file size and decoder limits stay at defaults)", () => {
    withDir((dir) => {
      const { raisedCfg, huge, smallFile } = setupOutsideFixture(dir);
      const rSize = captureCli(["import", "--config", raisedCfg, "--container", "data", "--file", huge]);
      assert.notEqual(rSize.status, 0);
      assert.match(rSize.stderr, new RegExp(`exceeds suppliedOctets limit.*limit ${DEFAULT_LIMITS.suppliedOctets}`));
      assert.doesNotMatch(rSize.stderr, /^limits:/m);

      // Even with a tight hook limit on itemOctets, config.limits.itemOctets must NOT override it on import --file.
      const rDec = captureCli(["import", "--config", raisedCfg, "--container", "data", "--file", smallFile], { itemOctets: 4 });
      assert.equal(rDec.status, 2);
      assert.match(rDec.stderr, /limit itemOctets exceeded.*limit 4/);
      assert.doesNotMatch(rDec.stderr, /^limits:/m);
    });
  });

  test("import --draft ignores config limits (neither raised nor lowered config limits apply)", () => {
    withDir((dir) => {
      const { baseCfg } = initWorkspace(dir);
      const raisedCfg = writeJson(join(dir, "raised-draft.json"), {
        ...baseCfg, limits: { suppliedOctets: 134_217_728, itemOctets: 33_554_432, steps: 500_000_000 },
      });
      const hugeDraft = join(dir, "huge-draft.json");
      writeFileSync(hugeDraft, "");
      truncateSync(hugeDraft, DEFAULT_LIMITS.suppliedOctets + 1);
      const rSize = captureCli(["import", "--config", raisedCfg, "--container", "data", "--draft", hugeDraft]);
      assert.notEqual(rSize.status, 0);
      assert.match(rSize.stderr, new RegExp(`exceeds suppliedOctets limit.*limit ${DEFAULT_LIMITS.suppliedOctets}`));
      assert.doesNotMatch(rSize.stderr, /^limits:/m);

      const smallDraft = writeJson(join(dir, "small-draft.json"), [
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "draft-ok" }, context: null }] },
      ]);
      // Tight hook limit is NOT overridden by raised config.limits.
      const rHook = captureCli(["import", "--config", raisedCfg, "--container", "data", "--draft", smallDraft], { itemOctets: 4 });
      assert.equal(rHook.status, 2);
      assert.match(rHook.stderr, /limit itemOctets exceeded.*limit 4/);
      assert.doesNotMatch(rHook.stderr, /^limits:/m);

      // Lowered config.limits (itemOctets: 4) does NOT restrict import --draft either.
      const lowCfg = writeJson(join(dir, "low-draft.json"), { ...baseCfg, limits: { itemOctets: 4 } });
      const rLow = cliOk(["import", "--config", lowCfg, "--container", "data", "--draft", smallDraft]);
      assert.doesNotMatch(rLow.stderr, /^limits:/m);
    });
  });
});

describe("docs and ceilings table", () => {
  test("ExecutionLimit.ceilings matches DEFAULT_LIMITS keys and appears in run --help and ALG2.md with scope rules", () => {
    assert.ok(Object.isFrozen(ExecutionLimit.ceilings));
    assert.deepEqual(Object.keys(ExecutionLimit.ceilings), LIMIT_KEYS);
    for (const k of LIMIT_KEYS) {
      const c = ExecutionLimit.ceilings[k];
      assert.ok(Number.isSafeInteger(c) && c >= DEFAULT_LIMITS[k], `ceiling for ${k} must be >= default`);
    }

    const help = captureCli(["run", "--help"]);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /hostile or oversized input/i);
    assert.match(help.stdout, /below or above default/i);
    assert.match(help.stdout, /applies to everything those commands read/i);
    assert.match(help.stdout, /Ceilings bound typing errors, not\s+memory/i);
    assert.match(help.stdout, /never apply to verify,\s+compare, explain, or import/i);
    assert.match(help.stdout, /Exports made under raised limits can be refused by verify under defaults/i);

    const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    assert.match(alg2, /hostile or oversized input/i);
    assert.match(alg2, /values below the default are also accepted/i);
    assert.match(alg2, /ceilings bound a typing error; they do not bound memory/i);
    assert.match(alg2, /on the order of 100 KB of memory per assertion/i);
    assert.match(alg2, /applies to everything a local `run`, `publish`, or `author --against` reads/i);
    assert.match(alg2, /never applies to `verify`, `compare`, `explain`, or `import`/i);
    assert.match(alg2, /can be refused by `verify` under the defaults/i);
    for (const k of LIMIT_KEYS) {
      assert.ok(help.stdout.includes(String(ExecutionLimit.ceilings[k])), `run --help missing ceiling for ${k}`);
      assert.ok(alg2.includes(`\`${ExecutionLimit.ceilings[k]}\``), `ALG2.md missing ceiling for ${k}`);
    }
  });
});
