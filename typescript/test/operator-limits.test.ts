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

      // Even with a tight hook limit on itemOctets, neither config.limits nor config.verifyLimits overrides it on import --file.
      const bothCfg = writeJson(join(dir, "both-import-file.json"), {
        ...JSON.parse(readFileSync(raisedCfg, "utf8")),
        verifyLimits: { suppliedOctets: 134_217_728, itemOctets: 33_554_432, depth: 200, candidates: 200_000 },
      });
      const rBothSize = captureCli(["import", "--config", bothCfg, "--container", "data", "--file", huge]);
      assert.notEqual(rBothSize.status, 0);
      assert.match(rBothSize.stderr, new RegExp(`exceeds suppliedOctets limit.*limit ${DEFAULT_LIMITS.suppliedOctets}`));
      assert.doesNotMatch(rBothSize.stderr, /^(verify )?limits:/m);

      const rDec = captureCli(["import", "--config", bothCfg, "--container", "data", "--file", smallFile], { itemOctets: 4 });
      assert.equal(rDec.status, 2);
      assert.match(rDec.stderr, /limit itemOctets exceeded.*limit 4/);
      assert.doesNotMatch(rDec.stderr, /^(verify )?limits:/m);
    });
  });

  test("import --draft ignores both limits and verifyLimits (neither raised nor lowered applies)", () => {
    withDir((dir) => {
      const { baseCfg } = initWorkspace(dir);
      const raisedCfg = writeJson(join(dir, "raised-draft.json"), {
        ...baseCfg,
        limits: { suppliedOctets: 134_217_728, itemOctets: 33_554_432, steps: 500_000_000 },
        verifyLimits: { suppliedOctets: 134_217_728, itemOctets: 33_554_432, steps: 500_000_000 },
      });
      const hugeDraft = join(dir, "huge-draft.json");
      writeFileSync(hugeDraft, "");
      truncateSync(hugeDraft, DEFAULT_LIMITS.suppliedOctets + 1);
      const rSize = captureCli(["import", "--config", raisedCfg, "--container", "data", "--draft", hugeDraft]);
      assert.notEqual(rSize.status, 0);
      assert.match(rSize.stderr, new RegExp(`exceeds suppliedOctets limit.*limit ${DEFAULT_LIMITS.suppliedOctets}`));
      assert.doesNotMatch(rSize.stderr, /^(verify )?limits:/m);

      const smallDraft = writeJson(join(dir, "small-draft.json"), [
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "draft-ok" }, context: null }] },
      ]);
      // Tight hook limit is NOT overridden by raised config.limits or config.verifyLimits.
      const rHook = captureCli(["import", "--config", raisedCfg, "--container", "data", "--draft", smallDraft], { itemOctets: 4 });
      assert.equal(rHook.status, 2);
      assert.match(rHook.stderr, /limit itemOctets exceeded.*limit 4/);
      assert.doesNotMatch(rHook.stderr, /^(verify )?limits:/m);

      // Lowered config.limits and config.verifyLimits do NOT restrict import --draft either.
      const lowCfg = writeJson(join(dir, "low-draft.json"), { ...baseCfg, limits: { itemOctets: 4 }, verifyLimits: { itemOctets: 4 } });
      const rLow = cliOk(["import", "--config", lowCfg, "--container", "data", "--draft", smallDraft]);
      assert.doesNotMatch(rLow.stderr, /^(verify )?limits:/m);
    });
  });
});

describe("verifyLimits: separate checker limits for verify, compare, and explain", () => {
  test("verifyLimits enforces the same names, positive-integer checks, and ceilings as limits", () => {
    withDir((dir) => {
      const { baseCfg } = initWorkspace(dir);
      const runWith = (verifyLimits: unknown) => {
        const p = writeJson(join(dir, "vl-bad.json"), { ...baseCfg, verifyLimits });
        return captureCli(["list", "--config", p]);
      };
      for (const bad of [null, [], 1, "depth", false]) {
        const r = runWith(bad);
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, /config\.verifyLimits must be a JSON object/);
      }
      const unk = runWith({ notALimit: 10 });
      assert.notEqual(unk.status, 0);
      assert.match(unk.stderr, /unknown limit "notALimit" in config\.verifyLimits/);

      for (const badVal of [0, -1, 1.5, "10", null, true]) {
        const r = runWith({ depth: badVal });
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, /config\.verifyLimits\.depth must be a positive integer/);
      }
      for (const k of LIMIT_KEYS) {
        const over = ExecutionLimit.ceilings[k] + 1;
        const r = runWith({ [k]: over });
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, new RegExp(`config\\.verifyLimits\\.${k} \\(${over}\\) exceeds ceiling ${ExecutionLimit.ceilings[k]}`));
      }
      const atCeil = writeJson(join(dir, "vl-ceil.json"), { ...baseCfg, verifyLimits: { ...ExecutionLimit.ceilings } });
      assert.equal(captureCli(["list", "--config", atCeil]).status, 0);
    });
  });

  test("raised-limit export is refused by default and by limits-only, accepted by verifyLimits on verify, compare, and explain; verifyLimits never reaches run/publish/author --against", () => {
    withDir((dir) => {
      const { baseCfg, cfgPath, trust } = initWorkspace(dir);
      cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d1.json"), [
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "a" }, context: null }] },
      ])]);
      cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d2.json"), [
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "b" }, context: null }] },
      ])]);

      // Build a verdict+support program with a 132-deep expression so verify, compare, and explain all exercise it without hooks,
      // plus also exercise candidates with a small hook.
      let deepExpr: unknown = ["literal", { kind: "bool" }, true];
      for (let i = 0; i < 132; i += 1) deepExpr = ["not", deepExpr];
      const supRow = T.record({ question: T.text, verdict: T.bool, witness: T.ref });
      const verRow = T.record({ question: T.text, verdict: T.bool });
      const enc = encodeProgram({
        slots: [{ name: "s", mode: "batch" }],
        instructions: [
          { name: "u", op: "values", type: { kind: "record", fields: [] }, rows: [["record", []]] },
          { name: "all", op: "read", slot: "s", index: "all", keys: ["u", "rows"] },
          { name: "filt", op: "where", input: ["all", "rows"], expr: deepExpr },
          {
            name: "sup", op: "project", input: ["filt", "rows"],
            expr: ["record", [
              ["question", ["literal", { kind: "text" }, "q"]],
              ["verdict", ["literal", { kind: "bool" }, true]],
              ["witness", ["field", ["field", ["row"], "value"], "ref"]],
            ]],
          },
          {
            name: "ver", op: "project", input: ["sup", "rows"],
            expr: ["record", [["question", ["field", ["row"], "question"]], ["verdict", ["field", ["row"], "verdict"]]]],
          },
        ],
        outputs: [
          { name: "verdicts", type: T.set(verRow), relation: ["ver", "rows"] },
          { name: "support", type: T.set(supRow), relation: ["sup", "rows"] },
        ],
      }, { depth: 200 });
      assert.ok(enc.ok, enc.ok ? "" : enc.reason);
      const progPath = join(dir, "deep-cmp.cbor");
      writeFileSync(progPath, enc.bytes);
      const inPath = writeJson(join(dir, "deep-cmp-in.json"), {
        arguments: {}, slots: { s: ["data"] }, answers: ["verdicts"], candidates: ["support"], batch: true,
      });

      const runOnlyCfg = writeJson(join(dir, "run-only.json"), { ...baseCfg, limits: { depth: 200, candidates: 200_000 } });
      const verifyOnlyCfg = writeJson(join(dir, "verify-only.json"), { ...baseCfg, verifyLimits: { depth: 200, candidates: 200_000 } });
      const verifyTrustOnly = writeJson(join(dir, "verify-trust-vl.json"), { trust, verifyLimits: { depth: 200, candidates: 200_000 } });
      const defaultVerifyCfg = writeJson(join(dir, "verify-def.json"), { trust });

      // Config with ONLY verifyLimits does NOT help run!
      const runWithVerifyOnly = captureCli(["run", "--config", verifyOnlyCfg, "--program", progPath, "--input", inPath]);
      assert.equal(runWithVerifyOnly.status, 2);
      assert.match(runWithVerifyOnly.stderr, /limit depth exceeded.*limit 128/);
      assert.doesNotMatch(runWithVerifyOnly.stderr, /^verify limits:/m);

      // Run succeeds with config.limits and produces two exports (rev 1 and rev 2).
      const exp1 = join(dir, "exp1.cbor"), exp2 = join(dir, "exp2.cbor");
      cliOk(["run", "--config", runOnlyCfg, "--program", progPath, "--input", inPath, "--rev", "data=1", "--export", exp1]);
      cliOk(["run", "--config", runOnlyCfg, "--program", progPath, "--input", inPath, "--rev", "data=2", "--export", exp2]);

      // 1. verify: refused under defaults AND under limits-only; accepted under verifyLimits with checker stderr line.
      for (const badCfg of [defaultVerifyCfg, runOnlyCfg]) {
        const vFail = captureCli(["verify", "--config", badCfg, "--file", exp1]);
        assert.equal(vFail.status, 2);
        assert.match(vFail.stderr, /limit depth exceeded.*limit 128/);
        assert.doesNotMatch(vFail.stderr, /^verify limits:/m);
      }
      const vOk = cliOk(["verify", "--config", verifyTrustOnly, "--file", exp1]);
      assert.equal(vOk.json.verified, true);
      assert.match(vOk.stderr, /^verify limits: depth=200 \(default 128\), candidates=200000 \(default 65536\)$/m);
      // Also test candidates work limit via small hook: refused at hook 5, refused under limits-only, accepted under verifyLimits.
      const vCandFail = captureCli(["verify", "--config", runOnlyCfg, "--file", exp1], { depth: 200, candidates: 5 });
      assert.equal(vCandFail.status, 2);
      assert.match(vCandFail.stderr, /limit candidates exceeded.*limit 5/);
      const vCandOk = cliOk(["verify", "--config", verifyTrustOnly, "--file", exp1], { depth: 200, candidates: 5 });
      assert.equal(vCandOk.json.verified, true);
      assert.equal(vCandOk.stdout, vOk.stdout, "stdout JSON must be unchanged");

      // 2. compare: refused under defaults AND limits-only; accepted under verifyLimits with one checker stderr line.
      for (const badCfg of [defaultVerifyCfg, runOnlyCfg]) {
        const cFail = captureCli(["compare", "--config", badCfg, "--before", exp1, "--after", exp2]);
        assert.equal(cFail.status, 2);
        assert.match(cFail.stderr, /limit depth exceeded.*limit 128/);
      }
      const cOk = cliOk(["compare", "--config", verifyTrustOnly, "--before", exp1, "--after", exp2]);
      assert.equal(cOk.json.outcome, "changes");
      const cLimLines = cOk.stderr.split("\n").filter((l) => l.startsWith("verify limits:"));
      assert.equal(cLimLines.length, 1);
      assert.equal(cLimLines[0], "verify limits: depth=200 (default 128), candidates=200000 (default 65536)");

      // 3. explain: refused under defaults AND limits-only; accepted under verifyLimits with checker stderr line.
      for (const badCfg of [defaultVerifyCfg, runOnlyCfg]) {
        const eFail = captureCli(["explain", "--config", badCfg, "--file", exp1, "--output", "support", "--row", "0"]);
        assert.equal(eFail.status, 2);
        assert.match(eFail.stderr, /limit depth exceeded.*limit 128/);
      }
      const eOk = cliOk(["explain", "--config", verifyTrustOnly, "--file", exp1, "--output", "support", "--row", "0"]);
      assert.equal(eOk.json.output, "support");
      assert.match(eOk.stderr, /^verify limits: depth=200 \(default 128\), candidates=200000 \(default 65536\)$/m);

      // 4. verifyLimits also never reaches publish or author --against.
      const t = { kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } };
      const pSpec = writeJson(join(dir, "p.json"), {
        parameters: [{ name: "r", kind: "relation", type: t }],
        instructions: [{ name: "a", op: "where", input: ["r"], expr: ["gt", ["field", ["row"], "n"], ["literal", { kind: "number" }, 0]] }],
        outputs: [{ name: "out", type: t, relation: ["a", "rows"] }],
      });
      const pDrafts = join(dir, "p.drafts.json");
      cliOk(["author", "--spec", pSpec, "--drafts", pDrafts, "--program-id", "vl_p"]);
      cliOk(["import", "--config", cfgPath, "--container", "director", "--draft", pDrafts]);
      const pubFail = captureCli(["publish", "--config", verifyOnlyCfg, "--container", "director", "--program-id", "vl_p"], { candidates: 2 });
      assert.equal(pubFail.status, 2);
      assert.match(pubFail.stderr, /limit candidates exceeded.*limit 2/);
      const agFail = captureCli(
        ["author", "--spec", pSpec, "--program-id", "vl_p", "--against", "director", "--config", verifyOnlyCfg, "--drafts", join(dir, "ag.json")],
        { candidates: 2 },
      );
      assert.equal(agFail.status, 2);
      assert.match(agFail.stderr, /limit candidates exceeded.*limit 2/);
    });
  });

  test("checker limit coverage across verify, compare (withdrawals+additions), explain: suppliedOctets, candidates hook, published import checkProgram, and deep output type", () => {
    withDir((dir) => {
      const { baseCfg, cfgPath, trust } = initWorkspace(dir);
      const imp1 = cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d1.json"), [
        { author: "author", pointers: [{ role: "item", target: { kind: "text", value: "a" }, context: null }] },
      ])]);
      const refA = (imp1.json.refs as string[])[0]!;
      // rev 2 withdraws `a` and adds `c` so compare exercises both findWithdrawals and findAdditions.
      cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d2.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: refA }, context: null }] },
        { author: "author", pointers: [{ role: "item", target: { kind: "text", value: "c" }, context: null }] },
      ])]);

      // Build a verdict+support program using a record (for real same-author withdrawal) with a 130-deep Option verdict type.
      const nestDepth = 130;
      let deepBoolTy: unknown = { kind: "bool" };
      let deepBoolExpr: unknown = ["literal", { kind: "bool" }, true];
      for (let i = 0; i < nestDepth; i += 1) {
        deepBoolTy = { kind: "option", of: deepBoolTy };
        deepBoolExpr = ["some", deepBoolExpr];
      }
      const supTy = { kind: "set", of: { kind: "record", fields: [["question", { kind: "text" }], ["verdict", deepBoolTy], ["witness", { kind: "ref" }]] } };
      const verTy = { kind: "set", of: { kind: "record", fields: [["question", { kind: "text" }], ["verdict", deepBoolTy]] } };
      const deepOutSpec = {
        records: [{ name: "rec", from: "data", head: "item", fields: { label: ["item", "text"] } }],
        instructions: [
          {
            name: "sup", op: "project", input: ["rec", "rows"],
            expr: ["record", [["question", ["field", ["row"], "label"]], ["verdict", deepBoolExpr], ["witness", ["field", ["row"], "ref"]]]],
          },
          {
            name: "ver", op: "project", input: ["sup", "rows"],
            expr: ["record", [["question", ["field", ["row"], "question"]], ["verdict", ["field", ["row"], "verdict"]]]],
          },
        ],
        outputs: [
          { name: "verdicts", type: verTy, relation: ["ver", "rows"] },
          { name: "support", type: supTy, relation: ["sup", "rows"] },
        ],
      };
      const encDeep = encodeProgram(deepOutSpec, { depth: 200 });
      assert.ok(encDeep.ok, encDeep.ok ? "" : encDeep.reason);
      const deepProg = join(dir, "deep-out.cbor");
      writeFileSync(deepProg, encDeep.bytes);
      const inDeep = writeJson(join(dir, "deep-out-in.json"), {
        arguments: {}, slots: { data: ["data"] }, answers: ["verdicts"], candidates: ["support"], batch: true,
      });

      const runCfg = writeJson(join(dir, "run-deep.json"), { ...baseCfg, limits: { depth: 200 } });
      const vlDepthCfg = writeJson(join(dir, "vl-depth.json"), { trust, verifyLimits: { depth: 200, candidates: 200_000, suppliedOctets: 500_000 } });
      const defVerify = writeJson(join(dir, "def-ver.json"), { trust });
      const exp1 = join(dir, "deep-r1.cbor"), exp2 = join(dir, "deep-r2.cbor");
      cliOk(["run", "--config", runCfg, "--program", deepProg, "--input", inDeep, "--rev", "data=1", "--export", exp1]);
      cliOk(["run", "--config", runCfg, "--program", deepProg, "--input", inDeep, "--rev", "data=2", "--export", exp2]);

      // 1. Deep output type + real withdrawal & addition: exercises verify, compare (projectBasis, compareSupport, findWithdrawals, findAdditions), and explain (calculateExport).
      const cmpOk = cliOk(["compare", "--config", vlDepthCfg, "--before", exp1, "--after", exp2]);
      assert.equal(cmpOk.json.outcome, "changes");
      assert.ok(Array.isArray(cmpOk.json.withdrawals) && cmpOk.json.withdrawals.length > 0, "compare must reach findWithdrawals");
      assert.ok(Array.isArray(cmpOk.json.additions) && cmpOk.json.additions.length > 0, "compare must reach findAdditions");
      const expOk = cliOk(["explain", "--config", vlDepthCfg, "--file", exp1, "--output", "support", "--row", "0"]);
      assert.equal(expOk.json.output, "support");

      // 2. candidates hook ({ candidates: 5 }) extended to compare and explain with non-empty withdrawal/addition diff.
      for (const [cmd, argv] of [
        ["verify", ["verify", "--config", defVerify, "--file", exp1]],
        ["compare", ["compare", "--config", defVerify, "--before", exp1, "--after", exp2]],
        ["explain", ["explain", "--config", defVerify, "--file", exp1, "--output", "support", "--row", "0"]],
      ] as const) {
        const failC = captureCli(argv, { depth: 200, candidates: 5 });
        assert.equal(failC.status, 2, `${cmd} must fail at hook candidates=5`);
        assert.match(failC.stderr, /limit candidates exceeded.*limit 5/);
      }
      const cmpCandOk = cliOk(["compare", "--config", vlDepthCfg, "--before", exp1, "--after", exp2], { depth: 200, candidates: 5 });
      assert.ok(Array.isArray(cmpCandOk.json.withdrawals) && cmpCandOk.json.withdrawals.length > 0);
      assert.ok(Array.isArray(cmpCandOk.json.additions) && cmpCandOk.json.additions.length > 0);
      const expCandOk = cliOk(["explain", "--config", vlDepthCfg, "--file", exp1, "--output", "support", "--row", "0"], { depth: 200, candidates: 5 });
      assert.equal(expCandOk.json.output, "support");

      // 3. suppliedOctets size case on verify, compare, and explain: hook below export size fails in readBin/checkSize (exit 1), verifyLimits above passes.
      for (const [cmd, argv] of [
        ["verify", ["verify", "--config", defVerify, "--file", exp1]],
        ["compare", ["compare", "--config", defVerify, "--before", exp1, "--after", exp2]],
        ["explain", ["explain", "--config", defVerify, "--file", exp1, "--output", "support", "--row", "0"]],
      ] as const) {
        const failS = captureCli(argv, { depth: 200, suppliedOctets: 500 });
        assert.equal(failS.status, 1, `${cmd} must fail in readBin checkSize at suppliedOctets=500`);
        assert.match(failS.stderr, /export file .* exceeds suppliedOctets limit.*limit 500/);
      }
      cliOk(["verify", "--config", vlDepthCfg, "--file", exp1], { depth: 200, suppliedOctets: 500 });
      cliOk(["compare", "--config", vlDepthCfg, "--before", exp1, "--after", exp2], { depth: 200, suppliedOctets: 500 });
      cliOk(["explain", "--config", vlDepthCfg, "--file", exp1, "--output", "support", "--row", "0"], { depth: 200, suppliedOctets: 500 });

      // 4. Published root program (depth 132) importing a published child program: reaches checkProgram on the importPath loop in loadExport.
      const rowT = { kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } };
      const childSpec = writeJson(join(dir, "child.json"), {
        parameters: [{ name: "r", kind: "relation", type: rowT }],
        instructions: [{ name: "c", op: "where", input: ["r"], expr: ["gt", ["field", ["row"], "n"], ["literal", { kind: "number" }, 0]] }],
        outputs: [{ name: "out", type: rowT, relation: ["c", "rows"] }],
      });
      const childDrafts = join(dir, "child.drafts.json");
      cliOk(["author", "--spec", childSpec, "--drafts", childDrafts, "--program-id", "child_p"]);
      cliOk(["import", "--config", cfgPath, "--container", "director", "--draft", childDrafts]);
      const pubChild = cliOk(["publish", "--config", cfgPath, "--container", "director", "--program-id", "child_p"]);
      const childPin = pubChild.json.pin as string;

      let deepNot: unknown = ["literal", { kind: "bool" }, true];
      for (let i = 0; i < 132; i += 1) deepNot = ["not", deepNot];
      const rootSpec = writeJson(join(dir, "root.json"), {
        parameters: [{ name: "r", kind: "relation", type: rowT }],
        imports: [{ name: "sub", pin: childPin, interface: { parameters: [{ name: "r", kind: "relation", type: rowT }], slots: [], outputs: [{ name: "out", type: rowT }] } }],
        instructions: [
          { name: "f", op: "where", input: ["r"], expr: deepNot },
          { name: "k", op: "call", import: "sub", arguments: [{ name: "r", kind: "relation", argument: ["f", "rows"] }], sources: [], selected: ["out"] },
        ],
        outputs: [{ name: "out", type: rowT, relation: ["k", "out"] }],
      });
      const rootDrafts = join(dir, "root.drafts.json");
      cliOk(["author", "--spec", rootSpec, "--drafts", rootDrafts, "--program-id", "root_p"], { depth: 200 });
      cliOk(["import", "--config", cfgPath, "--container", "director", "--draft", rootDrafts]);
      const pubRoot = cliOk(["publish", "--config", runCfg, "--container", "director", "--program-id", "root_p"]);
      const rootPin = pubRoot.json.pin as string, publisher = pubRoot.json.publisher as string;
      const inRoot = writeJson(join(dir, "root-in.json"), { arguments: { r: [{ n: 1 }] }, slots: {}, answers: ["out"] });
      const pubExp = join(dir, "pub-deep.cbor");
      cliOk(["run", "--config", runCfg, "--pin", rootPin, "--from", "director", "--publisher", publisher, "--input", inRoot, "--export", pubExp]);

      const pubVerFail = captureCli(["verify", "--config", defVerify, "--file", pubExp]);
      assert.equal(pubVerFail.status, 2);
      assert.match(pubVerFail.stderr, /limit depth exceeded.*limit 128/);
      const pubVerOk = cliOk(["verify", "--config", vlDepthCfg, "--file", pubExp]);
      assert.equal(pubVerOk.json.verified, true);

      // 5. Big-integer rational arithmetic (~2.75 KB coprime num & den): single fraction stays under default (~15.1M < 16.77M),
      //    while two comparisons exceed default (> 30M > 16.77M), killing compareSupport, explain calculateExport, and findWithdrawals.
      const bigBase = (1n << 22_000n);
      const bigLow = `${bigBase - 1n}/${bigBase + 1n}`, bigHigh = `${bigBase + 5n}/${bigBase + 7n}`;
      const impBig1 = cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "big1.json"), [
        { author: "author", pointers: [{ role: "bignum", target: { kind: "number", numerator: (bigBase + 1n).toString(), denominator: (bigBase + 3n).toString() }, context: null }] },
      ])]);
      const bigRef1 = (impBig1.json.refs as string[])[0]!;
      const revBig1 = (impBig1.json.rev as number);
      const impBig2 = cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "big2.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: bigRef1 }, context: null }] },
        { author: "author", pointers: [{ role: "bignum", target: { kind: "number", numerator: (bigBase + 3n).toString(), denominator: (bigBase + 5n).toString() }, context: null }] },
      ])]);
      const revBig2 = (impBig2.json.rev as number);

      const numSupTy = { kind: "set", of: { kind: "record", fields: [["question", { kind: "number" }], ["verdict", { kind: "bool" }], ["witness", { kind: "ref" }]] } };
      const numVerTy = { kind: "set", of: { kind: "record", fields: [["question", { kind: "number" }], ["verdict", { kind: "bool" }]] } };
      const encArith = encodeProgram({
        records: [{ name: "rec", from: "data", head: "bignum", fields: { q: ["bignum", "number"] } }],
        instructions: [
          {
            name: "gt_big", op: "where", input: ["rec", "rows"],
            expr: ["and", ["gt", ["field", ["row"], "q"], ["literal", { kind: "number" }, bigLow]], ["lt", ["field", ["row"], "q"], ["literal", { kind: "number" }, bigHigh]]],
          },
          {
            name: "sup", op: "project", input: ["gt_big", "rows"],
            expr: ["record", [["question", ["field", ["row"], "q"]], ["verdict", ["literal", { kind: "bool" }, true]], ["witness", ["field", ["row"], "ref"]]]],
          },
          {
            name: "ver", op: "project", input: ["sup", "rows"],
            expr: ["record", [["question", ["field", ["row"], "question"]], ["verdict", ["field", ["row"], "verdict"]]]],
          },
        ],
        outputs: [
          { name: "verdicts", type: numVerTy, relation: ["ver", "rows"] },
          { name: "support", type: numSupTy, relation: ["sup", "rows"] },
        ],
      }, { arithmetic: 60_000_000 });
      assert.ok(encArith.ok, encArith.ok ? "" : encArith.reason);
      const arithProg = join(dir, "arith.cbor");
      writeFileSync(arithProg, encArith.bytes);
      const inArith = writeJson(join(dir, "arith-in.json"), {
        arguments: {}, slots: { data: ["data"] }, answers: ["verdicts"], candidates: ["support"], batch: true,
      });
      const runArithCfg = writeJson(join(dir, "run-arith.json"), { ...baseCfg, limits: { arithmetic: 120_000_000 } });
      const vlArithCfg = writeJson(join(dir, "vl-arith.json"), { trust, verifyLimits: { arithmetic: 120_000_000 } });
      const aExp1 = join(dir, "arith-1.cbor"), aExp2 = join(dir, "arith-2.cbor");
      cliOk(["run", "--config", runArithCfg, "--program", arithProg, "--input", inArith, "--rev", `data=${revBig1}`, "--export", aExp1]);
      cliOk(["run", "--config", runArithCfg, "--program", arithProg, "--input", inArith, "--rev", `data=${revBig2}`, "--export", aExp2]);

      const cmpArith = cliOk(["compare", "--config", vlArithCfg, "--before", aExp1, "--after", aExp2]);
      assert.equal(cmpArith.json.outcome, "changes");
      assert.ok(Array.isArray(cmpArith.json.withdrawals) && cmpArith.json.withdrawals.length > 0);
      const expArith = cliOk(["explain", "--config", vlArithCfg, "--file", aExp1, "--output", "support", "--row", "0"]);
      assert.equal(expArith.json.output, "support");
      // Note: makeRequest (cli.ts) and heldAt (cli.ts) only check itemOctets/cutoffs on one request or response strictly smaller than Basis already checked in indexDeliveries, so dropping limits there only diverges on a >16 MiB item.
    });
  });

  test("run warns when usage exceeds half of default (even with raised limits); same limits refuse verify and twice passes", () => {
    withDir((dir) => {
      const { cfgPath, baseCfg, trust } = initWorkspace(dir);
      const drafts = Array.from({ length: 4 }, (_, i) => ({
        author: "author",
        pointers: [
          { role: "entry", target: { kind: "entity", text: `item/${i}` }, context: null },
          { role: "lbl", target: { kind: "text", value: `v${i}` }, context: null },
        ],
      }));
      cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d.json"), drafts)]);
      const progPath = join(dir, "rec.cbor");
      const enc = encodeProgram({
        records: [{ name: "r", from: "data", head: "entry", signed: true, fields: { lbl: ["lbl", "text"] } }],
        outputs: [{
          name: "rows",
          type: { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }], ["lbl", { kind: "text" }]] } },
          relation: ["r", "rows"],
        }],
      });
      assert.ok(enc.ok, enc.ok ? "" : enc.reason);
      writeFileSync(progPath, enc.bytes);
      const inPath = writeJson(join(dir, "in.json"), { arguments: {}, slots: { data: ["data"] }, answers: ["rows"], batch: true });
      const defVerify = writeJson(join(dir, "ver.json"), { trust });

      // First run well under half of limits: no warning line.
      const expLow = join(dir, "low.cbor");
      const lowRun = cliOk(["run", "--config", cfgPath, "--program", progPath, "--input", inPath, "--export", expLow], { keyColumns: 100 });
      assert.doesNotMatch(lowRun.stderr, /warning:.*verifyLimits/);

      // Run with hook keyColumns=24: finishes under 24 (> 12), prints warning naming keyColumns and verifyLimits.
      const expWarn = join(dir, "warn.cbor");
      const warnRun = cliOk(["run", "--config", cfgPath, "--program", progPath, "--input", inPath, "--export", expWarn], { keyColumns: 24 });
      assert.match(warnRun.stderr, /warning:.*keyColumns \d+\/24.*exceeds half of default; verify under default limits may refuse this export \(set verifyLimits\)/);
      assert.equal(warnRun.json.digest, lowRun.json.digest);
      assert.deepEqual(readFileSync(expWarn), readFileSync(expLow), "warning must not change export bytes");

      // verify under the same limit (24) refuses with keyColumns named; twice that limit (48) passes.
      const verSame = captureCli(["verify", "--config", defVerify, "--file", expWarn], { keyColumns: 24 });
      assert.equal(verSame.status, 2);
      assert.match(verSame.stderr, /limit keyColumns exceeded.*limit 24/);
      const verTwice = cliOk(["verify", "--config", writeJson(join(dir, "ver2x.json"), { trust, verifyLimits: { keyColumns: 48 } }), "--file", expWarn], { keyColumns: 24 });
      assert.equal(verTwice.json.verified, true);

      // Raised run limit (limits.keyColumns=100) still compares against the default (24), NOT the raised limit (100):
      // usage > 24/2 so warning still fires, while usage <= 100/2 so limit usage (>50%) does not.
      const raisedCfg = writeJson(join(dir, "raised.json"), { ...baseCfg, limits: { keyColumns: 100 } });
      const raisedRun = cliOk(["run", "--config", raisedCfg, "--program", progPath, "--input", inPath], { keyColumns: 24 });
      assert.doesNotMatch(raisedRun.stderr, /limit usage \(>50%\)/);
      assert.match(raisedRun.stderr, /warning:.*keyColumns \d+\/24.*verifyLimits/);

      // Same check with real DEFAULT_LIMITS (no hook): Option^80(bool) output value (depth > 128/2) under raised limits.depth=300 still warns against default 128.
      let deepT: unknown = { kind: "bool" }, deepV: unknown = true;
      for (let i = 0; i < 80; i += 1) { deepT = { kind: "option", of: deepT }; deepV = { some: deepV }; }
      const rowT = { kind: "set", of: { kind: "record", fields: [["v", deepT]] } };
      const encD = encodeProgram({
        parameters: [{ name: "r", kind: "relation", type: rowT }],
        instructions: [],
        outputs: [{ name: "out", type: rowT, relation: ["r"] }],
      });
      assert.ok(encD.ok);
      const dp = join(dir, "d80.cbor");
      writeFileSync(dp, encD.bytes);
      const din = writeJson(join(dir, "d80-in.json"), { arguments: { r: [{ v: deepV }] }, slots: {}, answers: ["out"] });
      const raisedDepthCfg = writeJson(join(dir, "raised-d.json"), { ...baseCfg, limits: { depth: 300 } });
      const dRun = cliOk(["run", "--config", raisedDepthCfg, "--program", dp, "--input", din]);
      assert.doesNotMatch(dRun.stderr, /limit usage \(>50%\)/);
      assert.match(dRun.stderr, /warning:.*depth \d+\/128.*verifyLimits/);
    });
  });
});

describe("docs and ceilings table", () => {
  test("ExecutionLimit.ceilings matches DEFAULT_LIMITS keys and appears in run --help, verify --help, and ALG2.md with scope rules", () => {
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
    assert.match(help.stdout, /never applies to verify,\s+compare, explain, or import/i);
    assert.match(help.stdout, /refused by verify under defaults \(on size, nesting, candidates/i);
    assert.match(help.stdout, /up to about twice in the case measured/i);
    assert.match(help.stdout, /copying "limits" into\s+"verifyLimits" may not be enough/i);
    assert.match(help.stdout, /half of default candidates, suppliedOctets, or keyColumns/i);
    assert.match(help.stdout, /verifyLimits/);

    for (const cmd of ["verify", "compare", "explain"] as const) {
      const ch = captureCli([cmd, "--help"]);
      assert.equal(ch.status, 0);
      assert.match(ch.stdout, /verifyLimits/);
      assert.match(ch.stdout, /hostile export can cost up to the value set/i);
      assert.match(ch.stdout, /up to about twice in the case measured/i);
      assert.match(ch.stdout, /half of default candidates, suppliedOctets, or keyColumns/i);
      assert.match(ch.stdout, /Config "limits" is ignored here/i);
    }

    const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    assert.match(alg2, /hostile or oversized input/i);
    assert.match(alg2, /values below the default are also accepted/i);
    assert.match(alg2, /ceilings bound a typing error; they do not bound memory/i);
    assert.match(alg2, /on the order of 100 KB of memory per assertion/i);
    assert.match(alg2, /applies to everything a local `run`, `publish`, or `author --against` reads/i);
    assert.match(alg2, /`"verifyLimits"`/);
    assert.match(alg2, /not only on file size or nesting depth, but also on `candidates`/i);
    assert.match(alg2, /up to about twice in the case measured/i);
    assert.match(alg2, /copying `"limits"` into `"verifyLimits"` may not be enough/i);
    assert.match(alg2, /passes half of `candidates`, `suppliedOctets`, or `keyColumns` under the defaults/i);
    assert.match(alg2, /person who verifies decides how much work they will spend on a file from elsewhere/i);
    for (const k of LIMIT_KEYS) {
      assert.ok(help.stdout.includes(String(ExecutionLimit.ceilings[k])), `run --help missing ceiling for ${k}`);
      assert.ok(alg2.includes(`\`${ExecutionLimit.ceilings[k]}\``), `ALG2.md missing ceiling for ${k}`);
    }
  });
});
