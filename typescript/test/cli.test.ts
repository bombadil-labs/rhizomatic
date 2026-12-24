// End-to-end child-process tests for src/cli.ts from clean temp directories outside the checkout.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE, sha256, signAssertion } from "../src/assertion.ts";
import { encodeFile, exportClaim, inspectFile, readFile } from "../src/file.ts";
import { checkProgram } from "../src/program.ts";
import { localStore } from "../src/store.ts";
import { ar, rec, unhex } from "./hand.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

interface RunOut {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function cli(args: readonly string[], cwd: string): RunOut {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8", timeout: 60_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

function cliJson(args: readonly string[], cwd: string): { readonly json: Record<string, unknown>; readonly stderr: string } {
  const r = cli(args, cwd);
  assert.equal(r.status, 0, `expected exit 0 for ${args.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  return { json: JSON.parse(r.stdout) as Record<string, unknown>, stderr: r.stderr };
}

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhizomatic-cli-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const writeJson = (p: string, data: unknown): string => { writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`); return p; };

/** Builds a verdict + support program over one indexed slot `u` reading `incoming` by (role, target). */
function ruleProgram(verdictValue: boolean): Uint8Array {
  const keyRec = rec(["role", "02"], ["target", "0a"]);
  const keysT = ar("0d", keyRec);
  const verdictRow = rec(["question", "02"], ["verdict", "00"]);
  const supportRow = rec(["question", "02"], ["verdict", "00"], ["witness", "06"]);
  const vLit = X.literal("00", verdictValue ? "f5" : "f4");
  const roleExpr = X.field(X.field(X.row, "key"), "role");
  const refExpr = X.field(X.field(X.row, "value"), "ref");
  const bytes = unhex(program({
    params: [decl.param("keys", "relation", keysT)],
    slots: [decl.slot("u", "indexed")],
    instructions: [
      decl.ins("inc", I_.read("u", "incoming", opd("keys"))),
      decl.ins("sup", I_.project(opd("inc", "rows"), X.record(["question", roleExpr], ["verdict", vLit], ["witness", refExpr]))),
      decl.ins("ver", I_.project(opd("sup", "rows"), X.record(["question", X.field(X.row, "question")], ["verdict", X.field(X.row, "verdict")]))),
    ],
    outputs: [
      decl.out("verdicts", ar("0d", verdictRow), opd("ver", "rows")),
      decl.out("support", ar("0d", supportRow), opd("sup", "rows")),
    ],
  }));
  assert.equal(checkProgram(bytes).ok, true, "ruleProgram passes checkProgram");
  return bytes;
}

/** Builds a two-slot Director program reading `incoming` from `eng` and `res` separately. */
function twoSlotProgram(): Uint8Array {
  const keysT = ar("0d", rec(["role", "02"], ["target", "0a"]));
  const refT = ar("0d", rec(["ref", "06"]));
  const refExpr = X.field(X.field(X.row, "value"), "ref");
  const bytes = unhex(program({
    params: [decl.param("keys", "relation", keysT)],
    slots: [decl.slot("eng", "indexed"), decl.slot("res", "indexed")],
    instructions: [
      decl.ins("e", I_.read("eng", "incoming", opd("keys"))),
      decl.ins("r", I_.read("res", "incoming", opd("keys"))),
      decl.ins("ep", I_.project(opd("e", "rows"), X.record(["ref", refExpr]))),
      decl.ins("rp", I_.project(opd("r", "rows"), X.record(["ref", refExpr]))),
    ],
    outputs: [
      decl.out("engRefs", refT, opd("ep", "rows")),
      decl.out("resRefs", refT, opd("rp", "rows")),
    ],
  }));
  assert.equal(checkProgram(bytes).ok, true, "twoSlotProgram passes checkProgram");
  return bytes;
}

/** Sets up rehearsal keys, config and programs in a clean temp directory outside the checkout. */
function setupWorkspace(dir: string) {
  const keysPath = join(dir, "keys.json");
  const { json: keyOut } = cliJson(["keys", "--out", keysPath], dir);
  const pub = keyOut.publicKeys as { author: string; issuer: string; observer: string };
  const cfgPath = writeJson(join(dir, "config.json"), {
    store: "./lab.sqlite",
    keys: "./keys.json",
    containers: {
      engineering: { source: "engineering", boundary: "01" },
      research: { source: "research", boundary: "01" },
    },
    trust: {
      authority: "lab-reader",
      choice: "01",
      accepted: [{ issuer: pub.issuer, observer: pub.observer }],
    },
  });
  const ruleTrue = join(dir, "rule-true.cbor");
  const ruleFalse = join(dir, "rule-false.cbor");
  const directorTwo = join(dir, "director-two.cbor");
  writeFileSync(ruleTrue, ruleProgram(true));
  writeFileSync(ruleFalse, ruleProgram(false));
  writeFileSync(directorTwo, twoSlotProgram());
  return { keysPath, pub, cfgPath, ruleTrue, ruleFalse, directorTwo };
}

describe("CLI end-to-end session (steps 1 to 7)", () => {
  test("--help documents every command, JSON shape and rehearsal key warning", () => {
    withDir((dir) => {
      const r = cli(["--help"], dir);
      assert.equal(r.status, 0);
      for (const word of ["REHEARSAL", "0600", "keys", "import", "run", "verify", "compare", "explain", "Config JSON", "Draft JSON", "Run input JSON"]) {
        assert.ok(r.stdout.includes(word), `help includes ${word}`);
      }
    });
  });

  test("full session: keys, draft & file import, idempotence, run, verify, compare, explain and director", () => {
    withDir((dir) => {
      // 1. Keys: mode 0600, rehearsal flag, no private seeds on stdout.
      const { keysPath, pub, cfgPath, ruleTrue, ruleFalse, directorTwo } = setupWorkspace(dir);
      assert.equal(statSync(keysPath).mode & 0o777, 0o600);
      assert.match(pub.author, /^[0-9a-f]{64}$/);
      assert.match(pub.issuer, /^[0-9a-f]{64}$/);
      assert.match(pub.observer, /^[0-9a-f]{64}$/);
      const keyFile = JSON.parse(readFileSync(keysPath, "utf8")) as Record<string, unknown>;
      assert.equal(keyFile.rehearsal, true);

      // 2. Assert and import: draft 1, idempotent re-import, draft 2 (second claim + withdrawal), draft 3 (co-signature), and chapter 16 file.
      const draft1 = writeJson(join(dir, "draft1.json"), [{
        author: "author",
        authored: 1700000000000000,
        pointers: [{ role: "claim", target: { kind: "text", value: "latency-ok" }, context: null }],
      }]);
      const imp1 = cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft1], dir).json;
      assert.equal(imp1.container, "engineering");
      assert.equal(imp1.rev, 1);
      assert.equal(imp1.created, true);
      assert.equal(imp1.bodiesAdded, 1);
      assert.equal(imp1.proofsAdded, 1);
      const rev1 = imp1.revision as string;
      const ref1 = (imp1.refs as string[])[0]!;
      assert.match(rev1, /^[0-9a-f]{64}$/);

      // Idempotence: importing the exact same draft adds nothing and creates no revision.
      const imp1Again = cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft1], dir).json;
      assert.equal(imp1Again.rev, 1);
      assert.equal(imp1Again.revision, rev1);
      assert.equal(imp1Again.created, false);
      assert.equal(imp1Again.bodiesAdded, 0);
      assert.equal(imp1Again.proofsAdded, 0);

      // Later draft: a second supporting claim plus a contextual withdrawal pointer targeting ref1.
      const draft2 = writeJson(join(dir, "draft2.json"), [
        { author: "author", authored: 1700000001000000, pointers: [{ role: "claim", target: { kind: "text", value: "latency-ok" }, context: null }] },
        { author: "author", authored: 1700000002000000, pointers: [{ role: "negates", target: { kind: "ref", address: ref1 }, context: "superseded" }] },
      ]);
      const imp2 = cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft2], dir).json;
      assert.equal(imp2.rev, 2);
      assert.equal(imp2.created, true);
      assert.equal(imp2.bodiesAdded, 2);
      assert.equal(imp2.proofsAdded, 2);
      const rev2 = imp2.revision as string;
      const ref2 = (imp2.refs as string[])[0]!;
      assert.notEqual(rev2, rev1);

      // Later draft: co-signature on the first claim creates rev 3 with 0 bodies and 1 proof added.
      const draft3 = writeJson(join(dir, "draft3.json"), [{
        author: "author",
        authored: 1700000000000000,
        sign: "co-sign",
        signer: "observer",
        pointers: [{ role: "claim", target: { kind: "text", value: "latency-ok" }, context: null }],
      }]);
      const imp3 = cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft3], dir).json;
      assert.equal(imp3.rev, 3);
      assert.equal(imp3.created, true);
      assert.equal(imp3.bodiesAdded, 0);
      assert.equal(imp3.proofsAdded, 1);

      // Import a chapter 16 file made by someone else into the research container.
      const otherKeys = cliJson(["keys", "--out", join(dir, "other-keys.json")], dir).json.publicKeys as { author: string };
      const otherSeedHex = (JSON.parse(readFileSync(join(dir, "other-keys.json"), "utf8")) as { author: { seed: string } }).author.seed;
      const extBody = encodeAssertion({
        generation: GENERATION, profile: PROFILE, author: unhex(otherKeys.author),
        authored: 1700000003000000n, lower: null, upper: null,
        pointers: [{ role: "claim", target: { kind: "text", value: "latency-ok" }, context: null }],
      });
      assert.ok(extBody.ok);
      const extProof = signAssertion(extBody.bytes, "author", unhex(otherSeedHex));
      assert.ok(extProof.ok);
      const claimFile = exportClaim(extBody.bytes, [extProof.proof]);
      assert.ok(claimFile.ok);
      const claimPath = join(dir, "research-claim.cbor");
      writeFileSync(claimPath, claimFile.bytes);
      const impRes = cliJson(["import", "--config", cfgPath, "--container", "research", "--file", claimPath], dir).json;
      assert.equal(impRes.container, "research");
      assert.equal(impRes.rev, 1);
      assert.equal(impRes.created, true);
      assert.equal(impRes.bodiesAdded, 1);
      assert.equal(impRes.proofsAdded, 1);
      const resRef = (impRes.refs as string[])[0]!;

      // 3. Run: pinned rev 1 vs head (rev 3), all levels, export idempotence.
      const runInput = writeJson(join(dir, "run-eng.json"), {
        arguments: { keys: [{ role: "claim", target: { kind: "text", value: "latency-ok" } }] },
        slots: { u: ["engineering"] },
        answers: ["verdicts"],
        candidates: ["support"],
      });

      const ansLevel = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", runInput, "--rev", `engineering=${rev1}`, "--level", "answer"], dir).json;
      assert.equal(ansLevel.level, "answer");
      assert.deepEqual(ansLevel.revisions, { engineering: rev1 });
      assert.deepEqual((ansLevel.result as { answer: unknown }).answer, { verdicts: [{ question: "claim", verdict: true }] });

      const candLevel = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", runInput, "--rev", `engineering=${rev1}`, "--level", "candidates"], dir).json;
      assert.equal(((candLevel.result as { candidates: { support: unknown[] } }).candidates.support).length, 1);

      const basLevel = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", runInput, "--rev", `engineering=${rev1}`, "--level", "basis"], dir).json;
      assert.equal(basLevel.level, "basis");
      assert.match(basLevel.digest as string, /^[0-9a-f]{64}$/);

      // Export at rev 1 twice: byte-identical export files!
      const exp1a = join(dir, "rev1-a.cbor");
      const exp1b = join(dir, "rev1-b.cbor");
      const r1a = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", runInput, "--rev", `engineering=${rev1}`, "--export", exp1a], dir).json;
      const r1b = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", runInput, "--rev", `engineering=${rev1}`, "--export", exp1b], dir).json;
      assert.equal(r1a.digest, r1b.digest);
      assert.deepEqual(readFileSync(exp1a), readFileSync(exp1b), "same run twice produces byte-identical exports");
      assert.deepEqual((r1a.result as { candidates: { support: { witness: string }[] } }).candidates.support.map((s) => s.witness), [ref1]);

      // Export at head (rev 3): sees BOTH ref1 and ref2!
      const expHead = join(dir, "head.cbor");
      const rHead = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", runInput, "--export", expHead], dir).json;
      assert.equal((rHead.revisions as { engineering: string }).engineering, imp3.revision);
      assert.deepEqual(
        (rHead.result as { candidates: { support: { witness: string }[] } }).candidates.support.map((s) => s.witness).sort(),
        [ref1, ref2].sort(),
      );

      // Export with ruleFalse over the same head gathering.
      const expRuleFalse = join(dir, "head-false.cbor");
      cliJson(["run", "--config", cfgPath, "--program", ruleFalse, "--input", runInput, "--export", expRuleFalse], dir);

      // 4. Verify offline with NO store and NO keys!
      const verifyCfg = writeJson(join(dir, "verify-only.json"), {
        trust: { authority: "lab-reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      });
      const v1 = cliJson(["verify", "--config", verifyCfg, "--file", exp1a], dir).json;
      assert.equal(v1.verified, true);
      assert.equal(v1.replay, r1a.digest);
      const vHead = cliJson(["verify", "--config", verifyCfg, "--file", expHead, "--replay", rHead.digest as string], dir).json;
      assert.equal(vHead.verified, true);

      // 5. Compare: rev 1 -> head (same rule, added support ref2) and ruleTrue -> ruleFalse (verdict flip) + swap check.
      const cmpRev = cliJson(["compare", "--before", exp1a, "--after", expHead, "--unit", "assertion Ref"], dir).json;
      assert.equal(cmpRev.outcome, "changes");
      assert.equal(cmpRev.verified, true);
      const chRev = cmpRev.changes as Record<string, { witness?: string; verdict?: boolean }[]>;
      assert.equal(chRev.addedVerdicts!.length, 0);
      assert.equal(chRev.removedVerdicts!.length, 0);
      assert.deepEqual(chRev.addedSupport!.map((x) => x.witness), [ref2]);
      assert.equal(chRev.removedSupport!.length, 0);

      // Swapping --before and --after turns addedSupport into removedSupport!
      const cmpRevSwap = cliJson(["compare", "--before", expHead, "--after", exp1a, "--unit", "assertion Ref"], dir).json;
      const chSwap = cmpRevSwap.changes as Record<string, { witness?: string }[]>;
      assert.equal(chSwap.addedSupport!.length, 0);
      assert.deepEqual(chSwap.removedSupport!.map((x) => x.witness), [ref2]);

      // Two rules over one gathering: verdict true -> false.
      const cmpRule = cliJson(["compare", "--before", expHead, "--after", expRuleFalse, "--unit", "assertion Ref"], dir).json;
      assert.equal(cmpRule.outcome, "changes");
      assert.equal(cmpRule.verified, true);
      const chRule = cmpRule.changes as Record<string, { verdict: boolean }[]>;
      assert.deepEqual(chRule.removedVerdicts!.map((x) => x.verdict), [true]);
      assert.deepEqual(chRule.addedVerdicts!.map((x) => x.verdict), [false]);

      // 6. Explain: each row of support traces to its own distinct assertion Ref, and verdicts traces to both.
      const exRow0 = cliJson(["explain", "--file", expHead, "--output", "support", "--row", "0"], dir).json;
      const exRow1 = cliJson(["explain", "--file", expHead, "--output", "support", "--row", "1"], dir).json;
      const exVer = cliJson(["explain", "--file", expHead, "--output", "verdicts", "--row", "0"], dir).json;
      assert.equal(exRow0.output, "support");
      assert.equal(exRow0.rowIndex, 0);
      assert.equal((exRow0.refs as string[]).length, 1);
      assert.equal((exRow1.refs as string[]).length, 1);
      assert.notEqual((exRow0.refs as string[])[0], (exRow1.refs as string[])[0], "distinct rows trace to distinct assertion Refs");
      assert.deepEqual([(exRow0.refs as string[])[0], (exRow1.refs as string[])[0]].sort(), [ref1, ref2].sort());
      assert.equal((exRow0.row as { witness: string }).witness, (exRow0.refs as string[])[0]);
      assert.equal((exRow1.row as { witness: string }).witness, (exRow1.refs as string[])[0]);
      assert.deepEqual(exVer.refs, [ref1, ref2].sort());
      assert.ok((exRow0.reads as unknown[]).length >= 1);

      // 7. Director: union slot and two-slot runs across engineering + research with NO write to the store.
      const storeBefore = localStore(join(dir, "lab.sqlite"));
      const engHeadBefore = storeBefore.head({ source: Buffer.from("engineering"), boundary: unhex("01") });
      const resHeadBefore = storeBefore.head({ source: Buffer.from("research"), boundary: unhex("01") });
      storeBefore.close();

      const unionInput = writeJson(join(dir, "director-union.json"), {
        arguments: { keys: [{ role: "claim", target: { kind: "text", value: "latency-ok" } }] },
        slots: { u: ["engineering", "research"] },
        answers: ["verdicts"],
        candidates: ["support"],
      });
      const unionExport = join(dir, "director-union.cbor");
      const dirUnion = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", unionInput, "--export", unionExport], dir).json;
      assert.deepEqual(
        (dirUnion.result as { candidates: { support: { witness: string }[] } }).candidates.support.map((s) => s.witness).sort(),
        [ref1, ref2, resRef].sort(),
      );
      assert.equal(cliJson(["verify", "--config", verifyCfg, "--file", unionExport], dir).json.verified, true);

      const twoSlotInput = writeJson(join(dir, "director-two.json"), {
        arguments: { keys: [{ role: "claim", target: { kind: "text", value: "latency-ok" } }] },
        slots: { eng: ["engineering"], res: ["research"] },
      });
      const dirTwo = cliJson(["run", "--config", cfgPath, "--program", directorTwo, "--input", twoSlotInput, "--level", "answer"], dir).json;
      const twoAns = (dirTwo.result as { answer: { engRefs: { ref: string }[]; resRefs: { ref: string }[] } }).answer;
      assert.deepEqual(twoAns.engRefs.map((x) => x.ref).sort(), [ref1, ref2].sort());
      assert.deepEqual(twoAns.resRefs.map((x) => x.ref), [resRef]);

      const storeAfter = localStore(join(dir, "lab.sqlite"));
      assert.deepEqual(storeAfter.head({ source: Buffer.from("engineering"), boundary: unhex("01") }), engHeadBefore);
      assert.deepEqual(storeAfter.head({ source: Buffer.from("research"), boundary: unhex("01") }), resHeadBefore);
      storeAfter.close();
    });
  });
});

describe("CLI refusals (every missing or invalid input exits non-zero and names the problem)", () => {
  test("no config, empty accepted authority, unknown container, uncommitted revision, bad key mode/shape, bad draft, bad program, missing export response", () => {
    withDir((dir) => {
      const { keysPath, pub, cfgPath, ruleTrue } = setupWorkspace(dir);
      const draftOk = writeJson(join(dir, "draft-ok.json"), [{
        author: "author", pointers: [{ role: "claim", target: { kind: "text", value: "ok" }, context: null }],
      }]);
      const imp = cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draftOk], dir).json;
      const inputOk = writeJson(join(dir, "input-ok.json"), {
        arguments: { keys: [{ role: "claim", target: { kind: "text", value: "ok" } }] },
        slots: { u: ["engineering"] }, answers: ["verdicts"], candidates: ["support"],
      });
      const expPath = join(dir, "exp.cbor");
      cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", inputOk, "--export", expPath], dir);

      const assertRefused = (args: readonly string[], pattern: RegExp, label: string) => {
        const r = cli(args, dir);
        assert.notEqual(r.status, 0, `${label}: expected non-zero exit`);
        assert.equal(r.stdout, "", `${label}: refused command writes nothing to stdout`);
        assert.match(r.stderr, pattern, `${label}: stderr names missing/wrong input (got: ${r.stderr})`);
      };

      // 1. No config.
      assertRefused(["import", "--container", "engineering", "--draft", draftOk], /--config/, "no config on import");
      assertRefused(["run", "--program", ruleTrue, "--input", inputOk], /--config/, "no config on run");
      assertRefused(["verify", "--file", expPath], /--config/, "no config on verify");

      // 2. Config naming no accepted authority.
      const noAuthCfg = writeJson(join(dir, "no-auth.json"), {
        store: "./lab.sqlite", keys: "./keys.json",
        containers: { engineering: { source: "engineering", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [] },
      });
      assertRefused(["run", "--config", noAuthCfg, "--program", ruleTrue, "--input", inputOk], /accepted/, "empty accepted authority");
      assertRefused(["verify", "--config", noAuthCfg, "--file", expPath], /accepted/, "empty accepted authority on verify");

      // 3. Unknown container.
      assertRefused(["import", "--config", cfgPath, "--container", "unknown-lab", "--draft", draftOk], /unknown container "unknown-lab"/, "unknown container on import");
      const badSlotInput = writeJson(join(dir, "bad-slot.json"), {
        arguments: { keys: [{ role: "claim", target: { kind: "text", value: "ok" } }] },
        slots: { u: ["ghost"] },
      });
      assertRefused(["run", "--config", cfgPath, "--program", ruleTrue, "--input", badSlotInput], /unknown container "ghost"/, "unknown container on run");

      // 4. Revision that is not committed.
      const fakeRev = "00".repeat(32);
      assertRefused(["run", "--config", cfgPath, "--program", ruleTrue, "--input", inputOk, "--rev", `engineering=${fakeRev}`], /not committed.*engineering/, "uncommitted revision");

      // 5. Key file with wrong mode or wrong shape.
      const looseKeys = join(dir, "loose-keys.json");
      writeFileSync(looseKeys, readFileSync(keysPath));
      chmodSync(looseKeys, 0o644);
      const looseCfg = writeJson(join(dir, "loose-cfg.json"), {
        store: "./lab.sqlite", keys: "./loose-keys.json",
        containers: { engineering: { source: "engineering", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      });
      assertRefused(["import", "--config", looseCfg, "--container", "engineering", "--draft", draftOk], /mode 0644; expected 0600/, "key file wrong mode");

      const badShapeKeys = join(dir, "bad-keys.json");
      writeFileSync(badShapeKeys, JSON.stringify({ rehearsal: true, author: { seed: "abcd" } }), { mode: 0o600 });
      chmodSync(badShapeKeys, 0o600);
      const badShapeCfg = writeJson(join(dir, "bad-key-cfg.json"), {
        store: "./lab.sqlite", keys: "./bad-keys.json",
        containers: { engineering: { source: "engineering", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      });
      assertRefused(["import", "--config", badShapeCfg, "--container", "engineering", "--draft", draftOk], /author\.seed.*32 octets/, "key file wrong shape");

      // 6. Draft with a bad field.
      const badDraft = writeJson(join(dir, "bad-draft.json"), [{
        author: "author", bogusField: 123, pointers: [{ role: "claim", target: { kind: "text", value: "x" }, context: null }],
      }]);
      assertRefused(["import", "--config", cfgPath, "--container", "engineering", "--draft", badDraft], /unknown field "bogusField"/, "draft with unknown field");
      const badTargetDraft = writeJson(join(dir, "bad-target.json"), [{
        author: "author", pointers: [{ role: "claim", target: { kind: "invalid-kind", value: "x" }, context: null }],
      }]);
      assertRefused(["import", "--config", cfgPath, "--container", "engineering", "--draft", badTargetDraft], /unknown target kind/, "draft with bad target kind");

      // 7. Program file that fails checkProgram.
      const badProg = join(dir, "bad-prog.cbor");
      writeFileSync(badProg, Uint8Array.from([0x83, 0x01, 0x02, 0x03]));
      assertRefused(["run", "--config", cfgPath, "--program", badProg, "--input", inputOk], /failed checkProgram/, "invalid program");

      // 8. Run lacking accepted evidence: exits non-zero, names lacking request, never prints empty result.
      const otherKeys = cliJson(["keys", "--out", join(dir, "untrusted-keys.json")], dir).json.publicKeys as { issuer: string; observer: string };
      const untrustedCfg = writeJson(join(dir, "untrusted-cfg.json"), {
        store: "./lab.sqlite", keys: "./keys.json",
        containers: { engineering: { source: "engineering", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: otherKeys.issuer, observer: otherKeys.observer }] },
      });
      assertRefused(["run", "--config", untrustedCfg, "--program", ruleTrue, "--input", inputOk], /lacked evidence.*engineering\.incoming/, "run lacking accepted coverage");

      // 9. Export file with one required member (body, observation, or receipt) removed fails verify and names what cannot be established.
      const rawExp = new Uint8Array(readFileSync(expPath));
      const rf = readFile(rawExp);
      if (!rf.ok) assert.fail("expected valid export file");
      const inspected = inspectFile(rawExp);
      if (!inspected.ok) assert.fail("expected inspectable export file");
      const members = inspected.members;
      const bodyRef = (imp.refs as string[])[0]!;
      const dropMember = (pred: (m: (typeof members)[number]) => boolean, name: string, pat: RegExp) => {
        const idx = members.findIndex(pred);
        assert.ok(idx >= 0, `found member to remove for ${name}`);
        const reduced = encodeFile(rf.members.filter((_, i) => i !== idx));
        const p = join(dir, `reduced-${name}.cbor`);
        writeFileSync(p, reduced.bytes);
        assertRefused(["verify", "--config", cfgPath, "--file", p], pat, `verify without ${name}`);
      };
      dropMember((m) => m.outcome.kind === "body" && Buffer.from(sha256(m.bytes)).toString("hex") === bodyRef, "response-body", /missing response body/);
      dropMember((m) => m.outcome.kind === "body" && Buffer.from(sha256(m.bytes)).toString("hex") !== bodyRef, "coverage-member", /missing (?:observation|receipt)/);
      const tampered = new Uint8Array(rawExp);
      tampered[tampered.length - 1] = (tampered[tampered.length - 1]! ^ 0xff);
      const tamperedPath = join(dir, "tampered.cbor");
      writeFileSync(tamperedPath, tampered);
      assertRefused(["verify", "--config", cfgPath, "--file", tamperedPath], /not a valid chapter 16 file|verification failed|lacks/, "verify on tampered export");
    });
  });
});

describe("ALG2.md First session documentation test", () => {
  test("First session section is at most 40 lines and every command runs cleanly", () => {
    const md = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    const section = md.match(/## First session\n([\s\S]*?)\n## /);
    assert.ok(section !== null, "ALG2.md contains a First session section");
    const sectionLines = `## First session\n${section[1]}`.trimEnd().split("\n");
    assert.ok(sectionLines.length <= 40, `First session has ${sectionLines.length} lines (max 40)`);
    const fence = section[1]!.match(/```sh\n([\s\S]*?)```/);
    assert.ok(fence !== null, "First session contains a sh code block");
    const r = spawnSync("bash", ["-euo", "pipefail", "-c", fence[1]!], { cwd: ROOT, encoding: "utf8", timeout: 60_000 });
    assert.equal(r.status, 0, `First session commands failed:\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  });
});
