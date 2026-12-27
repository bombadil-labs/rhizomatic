// End-to-end child-process tests for src/cli.ts from clean temp directories outside the checkout.

import assert from "node:assert/strict";
import { chmodSync, existsSync, readFileSync, statSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE, sha256, signAssertion } from "../src/assertion.ts";
import { formatTyped, Index, resolveReplayItems } from "../src/cli/offline.ts";
import { encodeFile, exportClaim, inspectFile, readFile } from "../src/file.ts";
import { DEFAULT_LIMITS } from "../src/limits.ts";
import { checkProgram } from "../src/program.ts";
import { localStore } from "../src/store.ts";
import { twoProgram } from "./at-handoff-trial.ts";
import { CENSUS } from "./census-fixture.ts";
import { CONNECT_BYTES } from "./connect-fixture.ts";
import { ar, rec, unhex } from "./hand.ts";
import { createCliHelper } from "./helpers/cli.ts";
import { runFirstSession } from "./helpers/first-session.ts";
import { LOOSE } from "./loose-fixture.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { ONE, POLICY } from "./publication-fixture.ts";

const PROGRAMS = fileURLToPath(new URL("../programs/", import.meta.url));

const { cli, cliJson, withDir, writeJson } = createCliHelper({ dirPrefix: "rhizomatic-cli-" });

/** Builds a verdict + support program over one indexed slot `u` reading `incoming` by (role, target). */
function ruleProgram(verdictValue: boolean): Uint8Array {
  const keysT = ar("0d", rec(["role", "02"], ["target", "0a"]));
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
  assert.equal(checkProgram(bytes).ok, true);
  return bytes;
}

/** Builds a two-slot Director program reading `incoming` from `eng` and `res` separately, plus a fractional number output. */
function twoSlotProgram(): Uint8Array {
  const keysT = ar("0d", rec(["role", "02"], ["target", "0a"]));
  const refT = ar("0d", rec(["ref", "06"], ["val", "01"]));
  const refExpr = X.field(X.field(X.row, "value"), "ref");
  const fracLit = X.literal("01", "820405"); // 4/5
  const bytes = unhex(program({
    params: [decl.param("keys", "relation", keysT)],
    slots: [decl.slot("eng", "indexed"), decl.slot("res", "indexed")],
    instructions: [
      decl.ins("e", I_.read("eng", "incoming", opd("keys"))),
      decl.ins("r", I_.read("res", "incoming", opd("keys"))),
      decl.ins("ep", I_.project(opd("e", "rows"), X.record(["ref", refExpr], ["val", fracLit]))),
      decl.ins("rp", I_.project(opd("r", "rows"), X.record(["ref", refExpr], ["val", fracLit]))),
    ],
    outputs: [decl.out("engRefs", refT, opd("ep", "rows")), decl.out("resRefs", refT, opd("rp", "rows"))],
  }));
  assert.equal(checkProgram(bytes).ok, true);
  return bytes;
}

function setupWorkspace(dir: string) {
  const keysPath = join(dir, "keys.json");
  const { json: keyOut } = cliJson(["keys", "--out", keysPath], dir);
  const pub = keyOut.publicKeys as { author: string; issuer: string; observer: string };
  const trust = { authority: "lab-reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] };
  const cfgPath = writeJson(join(dir, "config.json"), {
    store: "./lab.sqlite", keys: "./keys.json",
    containers: { engineering: { source: "engineering", boundary: "01" }, research: { source: "research", boundary: "01" } },
    trust,
  });
  const verifyCfg = writeJson(join(dir, "verify.json"), { trust });
  const ruleTrue = join(dir, "rule-true.cbor"), ruleFalse = join(dir, "rule-false.cbor"), directorTwo = join(dir, "director-two.cbor");
  writeFileSync(ruleTrue, ruleProgram(true));
  writeFileSync(ruleFalse, ruleProgram(false));
  writeFileSync(directorTwo, twoSlotProgram());
  return { keysPath, pub, trust, cfgPath, verifyCfg, ruleTrue, ruleFalse, directorTwo };
}

describe("CLI end-to-end session (steps 1 to 7)", () => {
  test("store reads refuse a missing file, a slotless file program leaves it absent", () => {
    withDir((dir) => {
      const { cfgPath, ruleTrue } = setupWorkspace(dir);
      const input = writeJson(join(dir, "run.json"), { arguments: { keys: [] }, slots: { u: ["engineering"] } });
      for (const args of [
        ["run", "--input", input, "--program", ruleTrue],
        ["run", "--input", input, "--pin", "00".repeat(32), "--from", "engineering", "--publisher", "author"],
        ["publish", "--container", "engineering", "--program-id", "example"],
        ["list", "--container", "engineering", "--count"],
      ]) {
        const r = cli([...args, "--config", cfgPath], dir);
        assert.equal(r.status, 1, r.stderr);
        assert.match(r.stderr, /store file does not exist/);
        assert.equal(r.stdout, "");
      }
      const type = ar("0d", rec(["role", "02"]));
      const pure = join(dir, "pure.cbor");
      writeFileSync(pure, unhex(program({
        params: [decl.param("keys", "relation", type)], outputs: [decl.out("out", type, opd("keys"))],
      })));
      writeJson(input, { arguments: { keys: [] } });
      const r = cliJson(["run", "--config", cfgPath, "--input", input, "--program", pure], dir);
      assert.deepEqual(r.json.revisions, {});
      assert.equal(existsSync(join(dir, "lab.sqlite")), false);
    });
  });

  test("keys, import (+cosigners & ch.16 file), list, describe, run, verify, compare, explain, director, idempotence", () => {
    withDir((dir) => {
      const { keysPath, pub, cfgPath, verifyCfg, ruleTrue, ruleFalse, directorTwo } = setupWorkspace(dir);
      // 1. Keys: mode 0600, rehearsal warning, seeds never echoed.
      assert.equal(statSync(keysPath).mode & 0o777, 0o600);
      const help = cli(["--help"], dir);
      assert.equal(help.status, 0);
      for (const phrase of ["REHEARSAL", "ADDS", "one.cbor", "two.cbor", "Lossless JSON", "every store reader", "trust", "cosigners", "imports"]) {
        assert.match(help.stdout, new RegExp(phrase), `--help must mention ${phrase}`);
      }
      const keyFile = JSON.parse(readFileSync(keysPath, "utf8")) as { author: { seed: string } };

      // 2. Import draft with cosigners (kills cosigners-ignored mutant), test idempotence & rev 2.
      const draft1 = writeJson(join(dir, "draft1.json"), [{
        author: "author", authored: 1_700_000_000_000_000, cosigners: ["observer"],
        pointers: [{ role: "supports", target: { kind: "text", value: "claim-alpha" }, context: null }],
      }]);
      const imp1 = cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft1], dir);
      assert.equal(imp1.json.rev, 1);
      assert.equal(imp1.json.created, true);
      assert.equal(imp1.json.bodiesAdded, 1);
      assert.equal(imp1.json.proofsAdded, 2); // author + observer co-signature
      const ref1 = (imp1.json.refs as string[])[0]!;
      assert.equal(ref1.length, 64);

      const imp1Again = cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft1], dir);
      assert.equal(imp1Again.json.rev, 1);
      assert.equal(imp1Again.json.created, false);
      assert.equal(imp1Again.json.bodiesAdded, 0);
      assert.equal(imp1Again.json.proofsAdded, 0);
      assert.equal(imp1Again.json.revision, imp1.json.revision);

      // Adding a new assertion + a new co-signer on draft1 creates rev 2.
      const draft2 = writeJson(join(dir, "draft2.json"), [
        { author: "author", authored: 1_700_000_000_000_000, cosigners: ["issuer"],
          pointers: [{ role: "supports", target: { kind: "text", value: "claim-alpha" }, context: null }] },
        { author: "author", authored: 1_700_000_001_000_000,
          pointers: [{ role: "supports", target: { kind: "text", value: "claim-alpha" }, context: null }] },
      ]);
      const imp2 = cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft2], dir);
      assert.equal(imp2.json.rev, 2);
      assert.equal(imp2.json.created, true);
      assert.equal(imp2.json.bodiesAdded, 1);
      assert.equal(imp2.json.proofsAdded, 2); // 1 new cosigner on ref1 + 1 author proof on ref2
      const ref2 = (imp2.json.refs as string[])[1]!;

      // Import a chapter 16 file into `research`.
      const seedBytes = unhex(keyFile.author.seed);
      const bodyRes = encodeAssertion({
        generation: GENERATION, profile: PROFILE, author: unhex(pub.author), authored: 1_700_000_002_000_000n,
        lower: null, upper: null, pointers: [{ role: "supports", target: { kind: "text", value: "claim-alpha" }, context: null }],
      });
      assert.equal(bodyRes.ok, true);
      const proofRes = signAssertion(bodyRes.bytes, "author", seedBytes);
      assert.equal(proofRes.ok, true);
      const claimFile = exportClaim(bodyRes.bytes, [proofRes.proof]);
      assert.equal(claimFile.ok, true);
      const extPath = join(dir, "research-claim.cbor");
      writeFileSync(extPath, claimFile.bytes);
      const impRes = cliJson(["import", "--config", cfgPath, "--container", "research", "--file", extPath], dir);
      assert.equal(impRes.json.rev, 1);
      assert.equal(impRes.json.bodiesAdded, 1);
      assert.equal(impRes.json.proofsAdded, 1);
      const refRes = (impRes.json.refs as string[])[0]!;

      // `list` shows both containers, revisions, and heads.
      const listed = cliJson(["list", "--config", cfgPath], dir);
      const containers = listed.json.containers as { name: string; head: number; revisions: { rev: number; revision: string }[] }[];
      assert.equal(containers.find((c) => c.name === "engineering")?.head, 2);
      assert.equal(containers.find((c) => c.name === "engineering")?.revisions[0]?.revision, imp1.json.revision);
      assert.equal(containers.find((c) => c.name === "engineering")?.revisions[1]?.revision, imp2.json.revision);
      assert.equal(containers.find((c) => c.name === "research")?.head, 1);

      // `describe` prints pin, parameters, slots, outputs, imports.
      const descOne = cliJson(["describe", join(PROGRAMS, "one.cbor")], dir);
      assert.equal(descOne.json.pin, "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa");
      assert.equal((descOne.json.parameters as unknown[]).length, 3);
      assert.equal((descOne.json.slots as unknown[]).length, 4);
      assert.equal((descOne.json.imports as { name: string }[])[0]?.name, "eligible");
      const descCensus = cliJson(["describe", join(PROGRAMS, "census.cbor")], dir);
      assert.equal((descCensus.json.slots as { mode: string }[])[0]?.mode, "batch");

      // 3. Run at rev 1 and rev 2 (head), plus determinism check.
      const runInput = writeJson(join(dir, "run-input.json"), {
        arguments: { keys: [{ role: "supports", target: { kind: "text", value: "claim-alpha" } }] },
        slots: { u: ["engineering"] }, answers: ["verdicts"], candidates: ["support"], batch: false, at: null,
      });
      const exp1 = join(dir, "exp-r1.cbor"), exp1b = join(dir, "exp-r1-b.cbor"), exp2 = join(dir, "exp-r2.cbor"), expFalse = join(dir, "exp-false.cbor");
      const r1 = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", runInput, "--rev", "engineering=1", "--export", exp1], dir);
      const r1b = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", runInput, "--rev", "engineering=1", "--export", exp1b], dir);
      assert.equal(Buffer.compare(readFileSync(exp1), readFileSync(exp1b)), 0, "identical runs produce byte-identical exports");
      assert.equal(r1.json.digest, r1b.json.digest);
      assert.equal((r1.json.revisions as Record<string, string>).engineering, imp1.json.revision);
      const refObj = (address: string) => ({ kind: "ref", address });
      const r1Sup = ((r1.json.result as { candidates: { support: { witness: { kind: string; address: string } }[] } }).candidates.support);
      assert.deepEqual(r1Sup.map((s) => s.witness), [refObj(ref1)]);

      const r2 = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", runInput, "--export", exp2], dir);
      assert.equal((r2.json.revisions as Record<string, string>).engineering, imp2.json.revision);
      const r2Sup = ((r2.json.result as { candidates: { support: { witness: { kind: string; address: string } }[] } }).candidates.support);
      assert.deepEqual(r2Sup.map((s) => s.witness.address).sort(), [ref1, ref2].sort());

      cliJson(["run", "--config", cfgPath, "--program", ruleFalse, "--input", runInput, "--export", expFalse], dir);

      // 4. Verify offline with trust-only config (no store, no keys).
      const ver = cliJson(["verify", "--config", verifyCfg, "--file", exp2], dir);
      assert.equal(ver.json.verified, true);
      assert.equal(ver.json.replay, r2.json.digest);

      // 5. Compare rev 1 -> rev 2 and ruleTrue -> ruleFalse (both require --config).
      const cmpRev = cliJson(["compare", "--config", verifyCfg, "--before", exp1, "--after", exp2], dir);
      assert.equal(cmpRev.json.outcome, "changes");
      const revCh = cmpRev.json.changes as { addedSupport: { witness: { kind: string; address: string } }[]; removedSupport: unknown[]; addedVerdicts: unknown[]; removedVerdicts: unknown[] };
      assert.equal(revCh.addedVerdicts.length, 0);
      assert.equal(revCh.removedVerdicts.length, 0);
      assert.equal(revCh.removedSupport.length, 0);
      assert.deepEqual(revCh.addedSupport.map((s) => s.witness), [refObj(ref2)]);

      const cmpRule = cliJson(["compare", "--config", verifyCfg, "--before", exp2, "--after", expFalse], dir);
      const ruleCh = cmpRule.json.changes as { addedVerdicts: { verdict: boolean }[]; removedVerdicts: { verdict: boolean }[] };
      assert.equal(ruleCh.removedVerdicts.length, 1);
      assert.equal(ruleCh.removedVerdicts[0]?.verdict, true);
      assert.equal(ruleCh.addedVerdicts.length, 1);
      assert.equal(ruleCh.addedVerdicts[0]?.verdict, false);

      // 6. Explain row 0 and row 1 of rev 2 support (requires --config), and distinct output of directorTwo.
      const expRow = cliJson(["explain", "--config", verifyCfg, "--file", exp1, "--output", "support", "--row", "0"], dir);
      assert.equal(expRow.json.output, "support");
      assert.deepEqual((expRow.json.row as { witness: unknown }).witness, refObj(ref1));
      assert.deepEqual(expRow.json.refs, [ref1]);
      assert.equal((expRow.json.reads as unknown[]).length, 1);
      const exp2r0 = cliJson(["explain", "--config", verifyCfg, "--file", exp2, "--output", "support", "--row", "0"], dir);
      const exp2r1 = cliJson(["explain", "--config", verifyCfg, "--file", exp2, "--output", "support", "--row", "1"], dir);
      assert.notEqual((exp2r0.json.row as { witness: { address: string } }).witness.address, (exp2r1.json.row as { witness: { address: string } }).witness.address);
      assert.deepEqual(exp2r1.json.refs, [(exp2r1.json.row as { witness: { address: string } }).witness.address]);

      // 7. Director across two containers (union slot and two-slot), no write to store, lossless fraction.
      const storeBytesBefore = readFileSync(join(dir, "lab.sqlite"));
      const unionInput = writeJson(join(dir, "union.json"), {
        arguments: { keys: [{ role: "supports", target: { kind: "text", value: "claim-alpha" } }] },
        slots: { u: ["engineering", "research"] }, answers: ["verdicts"], candidates: ["support"],
      });
      const dirUnion = cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", unionInput], dir);
      const unionSup = ((dirUnion.json.result as { candidates: { support: { witness: { address: string } }[] } }).candidates.support);
      assert.deepEqual(unionSup.map((s) => s.witness.address).sort(), [ref1, ref2, refRes].sort());

      const twoInput = writeJson(join(dir, "two.json"), {
        arguments: { keys: [{ role: "supports", target: { kind: "text", value: "claim-alpha" } }] },
        slots: { eng: ["engineering"], res: ["research"] }, answers: ["engRefs", "resRefs"],
      });
      const dirTwoExp = join(dir, "dir-two.cbor");
      const dirTwo = cliJson(["run", "--config", cfgPath, "--program", directorTwo, "--input", twoInput, "--export", dirTwoExp], dir);
      const twoAns = (dirTwo.json.result as { answer: { engRefs: { ref: { address: string }; val: unknown }[]; resRefs: { ref: { kind: string; address: string }; val: unknown }[] } }).answer;
      assert.deepEqual(twoAns.engRefs.map((x) => x.ref.address).sort(), [ref1, ref2].sort());
      assert.deepEqual(twoAns.resRefs.map((x) => x.ref), [refObj(refRes)]);
      assert.deepEqual(twoAns.resRefs[0]?.val, { kind: "number", numerator: "4", denominator: "5" }, "fraction must render as typed number object");
      const expRes = cliJson(["explain", "--config", verifyCfg, "--file", dirTwoExp, "--output", "resRefs", "--row", "0"], dir);
      assert.deepEqual(expRes.json.refs, [refRes]);
      assert.equal(Buffer.compare(storeBytesBefore, readFileSync(join(dir, "lab.sqlite"))), 0, "director runs must not write store");
    });
  });
});

describe("CLI fixes (B1–B9) and refusals", () => {
  test("B1: keys --out and run --export refuse existing files and symlinks without modifying targets", () => {
    withDir((dir) => {
      const { keysPath, cfgPath, ruleTrue } = setupWorkspace(dir);
      const sentinel = join(dir, "sentinel.txt");
      writeFileSync(sentinel, "precious-data");
      const sym = join(dir, "link-to-sentinel");
      symlinkSync(sentinel, sym);

      for (const target of [keysPath, sentinel, sym]) {
        const r = cli(["keys", "--out", target], dir);
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, /refusing to overwrite|existing file/);
        assert.ok(r.stderr.includes(target));
      }
      assert.equal(readFileSync(sentinel, "utf8"), "precious-data");

      const draft = writeJson(join(dir, "d.json"), [{ author: "author", pointers: [{ role: "k", target: { kind: "text", value: "v" }, context: null }] }]);
      cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft], dir);
      const inp = writeJson(join(dir, "i.json"), {
        arguments: { keys: [{ role: "k", target: { kind: "text", value: "v" } }] },
        slots: { u: ["engineering"] }, answers: ["verdicts"], candidates: ["support"],
      });
      for (const target of [join(dir, "lab.sqlite"), sentinel, sym]) {
        const r = cli(["run", "--config", cfgPath, "--program", ruleTrue, "--input", inp, "--export", target], dir);
        assert.notEqual(r.status, 0);
        assert.match(r.stderr, /refusing to overwrite|existing file/);
        assert.ok(r.stderr.includes(target));
      }
      assert.equal(readFileSync(sentinel, "utf8"), "precious-data");
    });
  });

  test("B2, B3, B4: trust enforcement in verify/compare/explain, incompatible comparison and bad flags", () => {
    withDir((dir) => {
      const { cfgPath, verifyCfg, ruleTrue, ruleFalse, pub } = setupWorkspace(dir);
      const draft = writeJson(join(dir, "d.json"), [{ author: "author", pointers: [{ role: "k", target: { kind: "text", value: "v" }, context: null }] }]);
      cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft], dir);
      const inp = writeJson(join(dir, "i.json"), {
        arguments: { keys: [{ role: "k", target: { kind: "text", value: "v" } }] },
        slots: { u: ["engineering"] }, answers: ["verdicts"], candidates: ["support"],
      });
      const exp = join(dir, "exp.cbor");
      cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", inp, "--export", exp], dir);

      // B4 & N1: mismatched authority AND mismatched choice (same authority) each fail naming the mismatch.
      const evilCfg = writeJson(join(dir, "evil.json"), {
        store: "./lab.sqlite", keys: "./keys.json",
        containers: { engineering: { source: "engineering", boundary: "01" } },
        trust: { authority: "evil", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      });
      const evilExp = join(dir, "evil-exp.cbor");
      cliJson(["run", "--config", evilCfg, "--program", ruleTrue, "--input", inp, "--export", evilExp], dir);
      const badAuth = cli(["verify", "--config", verifyCfg, "--file", evilExp], dir);
      assert.notEqual(badAuth.status, 0);
      assert.match(badAuth.stderr, /trust "evil"\/01 does not match config trust "lab-reader"\/01/);

      const choiceCfg = writeJson(join(dir, "choice.json"), {
        store: "./lab.sqlite", keys: "./keys.json",
        containers: { engineering: { source: "engineering", boundary: "01" } },
        trust: { authority: "lab-reader", choice: "ff", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      });
      const choiceExp = join(dir, "choice-exp.cbor");
      cliJson(["run", "--config", choiceCfg, "--program", ruleTrue, "--input", inp, "--export", choiceExp], dir);
      const badChoice = cli(["verify", "--config", verifyCfg, "--file", choiceExp], dir);
      assert.notEqual(badChoice.status, 0);
      assert.match(badChoice.stderr, /trust "lab-reader"\/ff does not match config trust "lab-reader"\/01/);

      // B2 & Round 2 #3: compare/explain require --config; stranger's keys name config.trust.accepted.
      assert.notEqual(cli(["compare", "--before", exp, "--after", exp], dir).status, 0);
      assert.notEqual(cli(["explain", "--file", exp, "--output", "support", "--row", "0"], dir).status, 0);
      const strangerKeys = join(dir, "stranger.json");
      const { json: sk } = cliJson(["keys", "--out", strangerKeys], dir);
      const spub = sk.publicKeys as { issuer: string; observer: string };
      const otherTrust = { authority: "lab-reader", choice: "01", accepted: [{ issuer: spub.issuer, observer: spub.observer }] };
      const strangerCfg = writeJson(join(dir, "stranger-cfg.json"), { trust: otherTrust });
      const wrongObsCfg = writeJson(join(dir, "wrong-obs-cfg.json"), {
        trust: { authority: "lab-reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: spub.observer }] },
      });
      for (const cfg of [strangerCfg, wrongObsCfg]) {
        const vStr = cli(["verify", "--config", cfg, "--file", exp], dir);
        assert.notEqual(vStr.status, 0);
        assert.match(vStr.stderr, /no coverage authority accepted by config\.trust\.accepted answered/);
        const cStr = cli(["compare", "--config", cfg, "--before", exp, "--after", exp], dir);
        assert.notEqual(cStr.status, 0);
        assert.match(cStr.stderr, /no coverage authority accepted by config\.trust\.accepted answered/);
        const eStr = cli(["explain", "--config", cfg, "--file", exp, "--output", "support", "--row", "0"], dir);
        assert.notEqual(eStr.status, 0);
        assert.match(eStr.stderr, /no coverage authority accepted by config\.trust\.accepted answered/);
      }

      // Each replay needs its own observations (chapter 15 §2). A combined roster
      // cannot replace either side's independent trust decision.
      const otherRun = writeJson(join(dir, "other-run.json"), {
        store: "./lab.sqlite", keys: strangerKeys, containers: { engineering: { source: "engineering", boundary: "01" } }, trust: otherTrust,
      });
      const otherExp = join(dir, "second.cbor");
      cliJson(["run", "--config", otherRun, "--program", ruleFalse, "--input", inp, "--export", otherExp], dir);
      const compare = ["compare", "--before", exp, "--after", otherExp];
      const both = writeJson(join(dir, "both.json"), {
        trust: { ...otherTrust, accepted: [...otherTrust.accepted, { issuer: pub.issuer, observer: pub.observer }] },
      });
      const merged = cli([...compare, "--config", both], dir);
      assert.notEqual(merged.status, 0);
      assert.match(merged.stderr, /missing.*issuer/);
      const compared = cliJson([...compare, "--config", verifyCfg, "--after-config", strangerCfg], dir);
      assert.deepEqual(compared.json.changes, {
        removedVerdicts: [{ question: "k", verdict: true }], addedVerdicts: [{ question: "k", verdict: false }],
        removedSupport: [], addedSupport: [], unmatchedBefore: [], unmatchedAfter: [],
      });
      // Only the larger replay exceeds this cap. Put the cap on the smaller side
      // so per-file limits would wrongly accept the pair in either direction.
      const suppliedOctets = statSync(evilExp).size;
      assert.ok(statSync(exp).size > suppliedOctets);
      const strict = writeJson(join(dir, "strict.json"), {
        ...JSON.parse(readFileSync(evilCfg, "utf8")), verifyLimits: { suppliedOctets },
      });
      cliJson(["verify", "--config", strict, "--file", evilExp], dir);
      for (const args of [
        ["compare", "--before", exp, "--after", evilExp, "--config", verifyCfg, "--after-config", strict],
        ["compare", "--before", evilExp, "--after", exp, "--config", strict, "--after-config", verifyCfg],
      ]) {
        const refusal = cli(args, dir);
        assert.notEqual(refusal.status, 0);
        assert.match(refusal.stderr, /exceeds suppliedOctets limit/);
      }
      for (const flags of [
        ["--config", verifyCfg],
        ["--config", strangerCfg, "--after-config", verifyCfg],
        ["--config", verifyCfg, "--after-config", verifyCfg],
        ["--config", verifyCfg, "--after-config", strangerCfg, "--after-config", strangerCfg],
      ]) {
        const refusal = cli([...compare, ...flags], dir);
        assert.notEqual(refusal.status, 0);
        assert.equal(refusal.stdout, "");
      }

      // B3 & cut #5: compare refuses unknown --verdict, removed --unit flag, and incompatible-comparison.
      const badVerdict = cli(["compare", "--config", verifyCfg, "--before", exp, "--after", exp, "--verdict", "nope"], dir);
      assert.notEqual(badVerdict.status, 0);
      assert.match(badVerdict.stderr, /unknown --verdict "nope"/);

      const unitRemoved = cli(["compare", "--config", verifyCfg, "--before", exp, "--after", exp, "--unit", "witness"], dir);
      assert.equal(unitRemoved.status, 2);
      assert.match(unitRemoved.stderr, /unknown option "--unit"/);

      const censusIn = writeJson(join(dir, "census-in.json"), {
        arguments: { ask: [{}] }, slots: { u: ["engineering"] }, answers: ["catalog"], candidates: ["headers"], batch: true,
      });
      const censusExp = join(dir, "census-exp.cbor");
      cliJson(["run", "--config", cfgPath, "--program", join(PROGRAMS, "census.cbor"), "--input", censusIn, "--export", censusExp], dir);
      const incompat = cli(["compare", "--config", verifyCfg, "--before", censusExp, "--after", censusExp], dir);
      assert.notEqual(incompat.status, 0);
      assert.match(incompat.stderr, /incompatible-comparison/);
    });
  });

  test("B5, B6, B7, B9: silent-drop refusals, clear error messages, size bound, key mismatch, damaged exports", () => {
    withDir((dir) => {
      const { keysPath, cfgPath, verifyCfg, ruleTrue } = setupWorkspace(dir);
      const draft1 = writeJson(join(dir, "d1.json"), [{ author: "author", pointers: [{ role: "k", target: { kind: "text", value: "v" }, context: null }] }]);
      const draft2 = writeJson(join(dir, "d2.json"), [{ author: "author", pointers: [{ role: "k", target: { kind: "text", value: "v2" }, context: null }] }]);
      cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft1], dir);
      cliJson(["import", "--config", cfgPath, "--container", "engineering", "--draft", draft2], dir);
      const goodIn = writeJson(join(dir, "good.json"), {
        arguments: { keys: [{ role: "k", target: { kind: "text", value: "v" } }] },
        slots: { u: ["engineering"] }, answers: ["verdicts"], candidates: ["support"],
      });

      // B5: unused --rev container, unknown slot, unbound slot, non-boolean batch, unknown output label.
      const unusedRev = cli(["run", "--config", cfgPath, "--program", ruleTrue, "--input", goodIn, "--rev", "research=1"], dir);
      assert.notEqual(unusedRev.status, 0);
      assert.match(unusedRev.stderr, /not used by any slot/);

      const unknownSlot = cli(["run", "--config", cfgPath, "--program", ruleTrue, "--input", writeJson(join(dir, "s1.json"), {
        arguments: { keys: [] }, slots: { u: ["engineering"], extra: ["research"] },
      })], dir);
      assert.notEqual(unknownSlot.status, 0);
      assert.match(unknownSlot.stderr, /unknown field "extra"/);

      const missingSlot = cli(["run", "--config", cfgPath, "--program", ruleTrue, "--input", writeJson(join(dir, "s2.json"), {
        arguments: { keys: [] }, slots: {},
      })], dir);
      assert.notEqual(missingSlot.status, 0);
      assert.match(missingSlot.stderr, /slot "u"/);

      const badBatch = cli(["run", "--config", cfgPath, "--program", ruleTrue, "--input", writeJson(join(dir, "s3.json"), {
        arguments: { keys: [] }, slots: { u: ["engineering"] }, batch: "false",
      })], dir);
      assert.notEqual(badBatch.status, 0);
      assert.match(badBatch.stderr, /batch must be a JSON boolean/);

      const badOut = cli(["run", "--config", cfgPath, "--program", ruleTrue, "--input", writeJson(join(dir, "s4.json"), {
        arguments: { keys: [] }, slots: { u: ["engineering"] }, answers: ["bogus"],
      })], dir);
      assert.notEqual(badOut.status, 0);
      assert.match(badOut.stderr, /unknown output "bogus".*verdicts, support/);

      // B6: uncommitted --rev names range; bad ref length names 32 octets; denominator 0; unknown key lists available; unaccepted coverage keys.
      const badRev = cli(["run", "--config", cfgPath, "--program", ruleTrue, "--input", goodIn, "--rev", "engineering=5"], dir);
      assert.notEqual(badRev.status, 0);
      assert.match(badRev.stderr, /engineering has revisions 1 to 2/);

      const shortRef = cli(["import", "--config", cfgPath, "--container", "engineering", "--draft", writeJson(join(dir, "badref.json"), [
        { author: "author", pointers: [{ role: "r", target: { kind: "ref", address: "0102" }, context: null }] },
      ])], dir);
      assert.notEqual(shortRef.status, 0);
      assert.match(shortRef.stderr, /32 octets/);

      const zeroDen = cli(["import", "--config", cfgPath, "--container", "engineering", "--draft", writeJson(join(dir, "den0.json"), [
        { author: "author", pointers: [{ role: "r", target: { kind: "number", numerator: 1, denominator: 0 }, context: null }] },
      ])], dir);
      assert.notEqual(zeroDen.status, 0);
      assert.match(zeroDen.stderr, /denominator must not be 0/);

      const badAuthor = cli(["import", "--config", cfgPath, "--container", "engineering", "--draft", writeJson(join(dir, "badau.json"), [
        { author: "nobody", pointers: [{ role: "r", target: { kind: "text", value: "x" }, context: null }] },
      ])], dir);
      assert.notEqual(badAuthor.status, 0);
      assert.match(badAuthor.stderr, /unknown key "nobody".*available:.*author/);

      const unacceptedCfg = writeJson(join(dir, "unaccepted.json"), {
        store: "./lab.sqlite", keys: "./keys.json",
        containers: { engineering: { source: "engineering", boundary: "01" } },
        trust: { authority: "lab-reader", choice: "01", accepted: [{ issuer: "11".repeat(32), observer: "22".repeat(32) }] },
      });
      const unacceptedRun = cli(["run", "--config", unacceptedCfg, "--program", ruleTrue, "--input", goodIn], dir);
      assert.notEqual(unacceptedRun.status, 0);
      assert.match(unacceptedRun.stderr, /does not accept this store's coverage keys/);

      // B7: oversized sparse file (> suppliedOctets) refused before reading.
      const huge = join(dir, "huge.json");
      writeFileSync(huge, "");
      truncateSync(huge, DEFAULT_LIMITS.suppliedOctets + 1);
      const hugeRes = cli(["verify", "--config", huge, "--file", goodIn], dir);
      assert.notEqual(hugeRes.status, 0);
      assert.match(hugeRes.stderr, /exceeds suppliedOctets limit/);

      // B9 (M14): mismatched public/seed in 0600 key file, bad mode, bad config/container/program.
      const rawKeys = JSON.parse(readFileSync(keysPath, "utf8")) as Record<string, { seed: string; public: string }>;
      const badPubKeys = join(dir, "bad-pub-keys.json");
      writeFileSync(badPubKeys, JSON.stringify({ ...rawKeys, author: { seed: rawKeys.author!.seed, public: "ff".repeat(32) } }), { mode: 0o600 });
      const badPubCfg = writeJson(join(dir, "bad-pub-cfg.json"), {
        store: "./lab.sqlite", keys: "./bad-pub-keys.json",
        containers: { engineering: { source: "engineering", boundary: "01" } },
        trust: { authority: "lab-reader", choice: "01", accepted: [{ issuer: rawKeys.issuer!.public, observer: rawKeys.observer!.public }] },
      });
      const badPubRes = cli(["import", "--config", badPubCfg, "--container", "engineering", "--draft", draft1], dir);
      assert.notEqual(badPubRes.status, 0);
      assert.match(badPubRes.stderr, /author\.public does not match seed/);

      assert.notEqual(cli(["import", "--container", "engineering", "--draft", draft1], dir).status, 0);
      assert.notEqual(cli(["verify", "--config", writeJson(join(dir, "no-acc.json"), {
        trust: { authority: "r", choice: "01", accepted: [] },
      }), "--file", goodIn], dir).status, 0);
      assert.notEqual(cli(["import", "--config", cfgPath, "--container", "unknown", "--draft", draft1], dir).status, 0);
      const badProg = join(dir, "bad.cbor");
      writeFileSync(badProg, Uint8Array.from([0x80]));
      assert.notEqual(cli(["run", "--config", cfgPath, "--program", badProg, "--input", goodIn], dir).status, 0);

      const badMode = join(dir, "open-keys.json");
      writeFileSync(badMode, readFileSync(keysPath));
      chmodSync(badMode, 0o644);
      const badModeCfg = writeJson(join(dir, "bm-cfg.json"), {
        store: "./lab.sqlite", keys: "./open-keys.json",
        containers: { engineering: { source: "engineering", boundary: "01" } },
        trust: { authority: "lab-reader", choice: "01", accepted: [{ issuer: rawKeys.issuer!.public, observer: rawKeys.observer!.public }] },
      });
      assert.match(cli(["import", "--config", badModeCfg, "--container", "engineering", "--draft", draft1], dir).stderr, /0600/);

      // Export with one required member (body/evidence) removed fails verify.
      const exp = join(dir, "ok.cbor");
      cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", goodIn, "--export", exp], dir);
      const raw = readFile(readFileSync(exp));
      assert.equal(raw.ok, true);
      const insp = inspectFile(readFileSync(exp));
      assert.equal(insp.ok, true);
      const dropPos = insp.members.find((m) => m.outcome.kind === "body")!.position;
      const damaged = encodeFile(raw.members.filter((_, i) => i !== dropPos));
      const damagedPath = join(dir, "damaged.cbor");
      writeFileSync(damagedPath, damaged.bytes);
      const dmgRes = cli(["verify", "--config", verifyCfg, "--file", damagedPath], dir);
      assert.notEqual(dmgRes.status, 0);
      assert.doesNotMatch(dmgRes.stderr, /config\.trust\.accepted/);

      // D: several Replays in one file refused by verify.
      const exp2 = join(dir, "ok2.cbor");
      cliJson(["run", "--config", cfgPath, "--program", ruleTrue, "--input", goodIn, "--rev", "engineering=1", "--export", exp2], dir);
      const raw2 = readFile(readFileSync(exp2));
      assert.equal(raw2.ok, true);
      const twoReplays = encodeFile([...raw.members, ...raw2.members]);
      const twoRepPath = join(dir, "two-replays.cbor");
      writeFileSync(twoRepPath, twoReplays.bytes);
      const twoRepRes = cli(["verify", "--config", verifyCfg, "--file", twoRepPath], dir);
      assert.notEqual(twoRepRes.status, 0);
      assert.match(twoRepRes.stderr, /exactly 1 Replay item, found 2/);

      // M11: import --file refuses a chapter 16 file with a refused member and writes NOTHING to the store.
      const freshBody = encodeAssertion({
        generation: GENERATION, profile: PROFILE, author: unhex(rawKeys.author!.public), authored: 1_700_000_099_000_000n,
        lower: null, upper: null, pointers: [{ role: "fresh", target: { kind: "text", value: "must-not-land" }, context: null }],
      });
      assert.equal(freshBody.ok, true);
      const badMemberFile = encodeFile([freshBody.bytes, Uint8Array.from([0x80])]);
      const badImpPath = join(dir, "bad-import.cbor");
      writeFileSync(badImpPath, badMemberFile.bytes);
      const beforeList = cliJson(["list", "--config", cfgPath], dir).json.containers as { name: string; head: number | null }[];
      assert.equal(beforeList.find((c) => c.name === "research")?.head, null);
      const badImp = cli(["import", "--config", cfgPath, "--container", "research", "--file", badImpPath], dir);
      assert.notEqual(badImp.status, 0);
      assert.match(badImp.stderr, /member \d+.*refused/);
      const afterList = cliJson(["list", "--config", cfgPath], dir).json.containers as { name: string; head: number | null }[];
      assert.equal(afterList.find((c) => c.name === "research")?.head, null, "refused import must write nothing");
    });
  });

  test("B8 & Round 2 #2: lossless JSON formatting distinguishes all targets & nested options; colliding digest", () => {
    assert.deepEqual(formatTyped({ kind: "number" }, { kind: "number", numerator: 4n, denominator: 5n }), { kind: "number", numerator: "4", denominator: "5" });
    assert.deepEqual(formatTyped({ kind: "number" }, { kind: "number", numerator: 9007199254740993n, denominator: 1n }), { kind: "number", numerator: "9007199254740993", denominator: "1" });
    assert.deepEqual(
      formatTyped({ kind: "occurrence" }, { kind: "occurrence", address: new Uint8Array(32), position: 9007199254740993n }),
      { kind: "occurrence", address: "00".repeat(32), position: "9007199254740993" },
    );
    const listOfPairs = formatTyped(
      { kind: "list", of: { kind: "tuple", items: [{ kind: "text" }, { kind: "number" }] } },
      [[{ kind: "text", value: "a" }, { kind: "number", numerator: 1n, denominator: 1n }], [{ kind: "text", value: "a" }, { kind: "number", numerator: 2n, denominator: 1n }]],
    );
    assert.deepEqual(listOfPairs, [["a", 1], ["a", 2]]);

    // Distinct target values never print the same.
    const targets = [
      { kind: "text" as const, value: "1000" },
      { kind: "number" as const, numerator: 1000n, denominator: 1n },
      { kind: "time" as const, microseconds: 1000n },
      { kind: "text" as const, value: "ab" },
      { kind: "entity" as const, name: Uint8Array.from([0xab]) },
      { kind: "bool" as const, value: true },
      { kind: "text" as const, value: "true" },
      { kind: "ref" as const, address: new Uint8Array(32).fill(0xab) },
      { kind: "key" as const, key: new Uint8Array(32).fill(0xab) },
      { kind: "entity" as const, name: new Uint8Array(32).fill(0xab) },
    ];
    const renderedTargets = targets.map((t) => JSON.stringify(formatTyped({ kind: "target" }, t)));
    assert.equal(new Set(renderedTargets).size, targets.length, "every distinct target value must print distinctly");

    // Nested options: none, some(none), some(some("x")) all print distinctly.
    const optTy = { kind: "option" as const, of: { kind: "option" as const, of: { kind: "text" as const } } };
    const renderedOpts = [
      { kind: "none" as const },
      { kind: "some" as const, value: { kind: "none" as const } },
      { kind: "some" as const, value: { kind: "some" as const, value: { kind: "text" as const, value: "x" } } },
    ].map((v) => JSON.stringify(formatTyped(optTy, v)));
    assert.equal(new Set(renderedOpts).size, 3, "none, some(none), some(some(x)) must print distinctly");

    // D: two unequal members sharing one digest.
    const sameDigest = () => new Uint8Array(32).fill(0xaa);
    const idx = new Index(sameDigest);
    idx.add(Uint8Array.from([1, 2, 3]), { kind: "refused", reason: "invalid-body" }, { delivery: 0, position: 0 });
    idx.add(Uint8Array.from([4, 5, 6]), { kind: "refused", reason: "invalid-body" }, { delivery: 0, position: 1 });
    const res = resolveReplayItems(new Uint8Array(32).fill(0xaa), idx);
    assert.equal(res.ok, false);
    assert.match(res.reason, /two unequal members/);
  });

  test("Store.revision maps (container, n) to committed coordinate or null", () => {
    withDir((dir) => {
      const store = localStore(join(dir, "s.sqlite"));
      try {
        const cid = { source: new TextEncoder().encode("eng"), boundary: Uint8Array.from([1]) };
        assert.equal(store.revision(cid, 1), null);
        const body = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: new Uint8Array(32).fill(1), authored: null, lower: null, upper: null, pointers: [{ role: "k", target: { kind: "text", value: "v" }, context: null }] });
        assert.equal(body.ok, true);
        const imp = store.importItems(cid, [body.bytes]);
        assert.equal(imp.ok, true);
        assert.equal(store.revision(cid, 0), null);
        assert.equal(store.revision(cid, 2), null);
        const r1 = store.revision(cid, 1);
        assert.notEqual(r1, null);
        assert.equal(Buffer.compare(r1!.revision, imp.revision), 0);
      } finally { store.close(); }
    });
  });
});

describe("Shipped programs (C10) and typescript/README.md First session (C14)", () => {
  test("C10: typescript/programs/*.cbor are byte-identical to fixture builders", () => {
    const expected: readonly [string, Uint8Array][] = [
      ["one.cbor", ONE],
      ["two.cbor", twoProgram()],
      ["policy.cbor", POLICY],
      ["connect.cbor", CONNECT_BYTES],
      ["loose.cbor", unhex(LOOSE)],
      ["census.cbor", unhex(CENSUS)],
    ];
    for (const [name, want] of expected) {
      const got = new Uint8Array(readFileSync(join(PROGRAMS, name)));
      assert.equal(Buffer.compare(got, want), 0, `${name} differs from fixture builder`);
      assert.equal(checkProgram(got).ok, true, `${name} fails checkProgram`);
      assert.equal(Buffer.compare(sha256(got), sha256(want)), 0);
    }
  });

  test("C14 & Round 2 #1, #6: typescript/README.md First session and --help Run input example produce non-empty verdicts and expected changes", () => {
    withDir((dir) => {
      const { o1, e, readOut } = runFirstSession({ workDir: dir });

      // Round 2 #1: extract the Run input example directly from --help and execute it against this store.
      const help = cli(["--help"], dir);
      assert.equal(help.status, 0);
      assert.match(help.stdout, /anyone can use/);
      assert.match(help.stdout, /add a named key/i);
      const runExMatch = help.stdout.match(/Run input \(--input[^\n]*\):\n([\s\S]+)$/);
      assert.notEqual(runExMatch, null, "--help must contain a Run input example");
      const au = (readOut("pub.json").publicKeys as { author: string }).author;
      const gJson = JSON.stringify({ revision: "00".repeat(31) + "01", roster: { edition: "01", members: [au], use: { account: "lab", lab: "4c", purpose: "report", scope: "75" } } });
      const filled = runExMatch![1]!
        .replace("./policy.cbor", join(PROGRAMS, "policy.cbor"))
        .replace('"<64-hex>"', JSON.stringify(o1))
        .replace('"<64-hex>"', JSON.stringify(e))
        .replace("{ ... }", gJson);
      const helpIn = writeJson(join(dir, "help-in.json"), JSON.parse(filled));
      const helpRun = cliJson(["run", "--config", join(dir, "config.json"), "--program", join(PROGRAMS, "one.cbor"), "--input", helpIn], dir);
      const helpVerdicts = (helpRun.json.result as { answer: { verdicts: { verdict: boolean }[] } }).answer.verdicts;
      assert.equal(helpVerdicts.length, 1, "--help Run input example must produce a non-empty verdict");
      assert.equal(helpVerdicts[0]?.verdict, true);
    });
  });

  test("mismatched public/seed in key file is refused at load on every signing command with nothing written", () => {
    withDir((dir) => {
      const keysA = join(dir, "keys-a.json");
      const keysB = join(dir, "keys-b.json");
      cliJson(["keys", "--out", keysA], dir);
      cliJson(["keys", "--out", keysB], dir);
      const rawA = JSON.parse(readFileSync(keysA, "utf8")) as Record<string, { seed: string; public: string }>;
      const rawB = JSON.parse(readFileSync(keysB, "utf8")) as Record<string, { seed: string; public: string }>;

      const trust = { authority: "reader", choice: "01", accepted: [{ issuer: rawA.issuer!.public, observer: rawA.observer!.public }] };
      const dbPath = join(dir, "store.sqlite");
      const goodCfg = writeJson(join(dir, "config.json"), {
        store: "./store.sqlite", keys: "./keys-a.json",
        containers: { res: { source: "res", boundary: "01" }, prog: { source: "prog", boundary: "02" } },
        trust,
      });

      // Seed the store with one data assertion and one authored program declaration so run, publish, and author --against all have real state.
      const dataDraft = writeJson(join(dir, "data.json"), [
        { author: "author", pointers: [{ role: "note", target: { kind: "text", value: "seed" }, context: null }] },
      ]);
      cliJson(["import", "--config", goodCfg, "--container", "res", "--draft", dataDraft], dir);
      const specPath = writeJson(join(dir, "prog.json"), {
        records: [{ name: "r", from: "res", head: "note", fields: { note: ["note", "text"] } }],
        outputs: [{ name: "notes", type: { kind: "set", of: { kind: "record", fields: [["note", { kind: "text" }], ["ref", { kind: "ref" }]] } }, relation: ["r", "rows"] }],
      });
      const cborPath = join(dir, "prog.cbor");
      const draftsPath = join(dir, "prog-drafts.json");
      cliJson(["author", "--spec", specPath, "--out", cborPath], dir);
      cliJson(["author", "--spec", specPath, "--drafts", draftsPath, "--program-id", "notes/v1"], dir);
      cliJson(["import", "--config", goodCfg, "--container", "prog", "--draft", draftsPath], dir);
      const runIn = writeJson(join(dir, "in.json"), { arguments: {}, slots: { res: ["res"] }, answers: ["notes"], batch: true });
      const newDraft = writeJson(join(dir, "new.json"), [
        { author: "author", pointers: [{ role: "note", target: { kind: "text", value: "must-not-write" }, context: null }] },
      ]);

      const snapshotHeads = () => cliJson(["list", "--config", goodCfg], dir).json;
      const headsBefore = snapshotHeads();

      for (const [label, role, badPublic] of [
        ["hand-edited-author", "author", "ff".repeat(32)],
        ["mixed-keys-issuer", "issuer", rawB.issuer!.public],
        ["mixed-keys-observer", "observer", rawB.observer!.public],
      ] as const) {
        const badKeys = join(dir, `bad-${label}.json`);
        writeFileSync(badKeys, JSON.stringify({ ...rawA, [role]: { seed: rawA[role]!.seed, public: badPublic } }), { mode: 0o600 });
        const badCfg = writeJson(join(dir, `cfg-${label}.json`), {
          store: "./store.sqlite", keys: `./bad-${label}.json`,
          containers: { res: { source: "res", boundary: "01" }, prog: { source: "prog", boundary: "02" } },
          trust,
        });

        const imp = cli(["import", "--config", badCfg, "--container", "res", "--draft", newDraft], dir);
        assert.notEqual(imp.status, 0, `${label}: import --draft`);
        assert.match(imp.stderr, new RegExp(`${role}\\.public does not match seed`));

        const impSync = cli(["import", "--config", badCfg, "--container", "res", "--draft", newDraft, "--sync"], dir);
        assert.notEqual(impSync.status, 0, `${label}: import --draft --sync`);
        assert.match(impSync.stderr, new RegExp(`${role}\\.public does not match seed`));

        const expOut = join(dir, `out-${label}.cbor`);
        const runRes = cli(["run", "--config", badCfg, "--program", cborPath, "--input", runIn, "--export", expOut], dir);
        assert.notEqual(runRes.status, 0, `${label}: run`);
        assert.match(runRes.stderr, new RegExp(`${role}\\.public does not match seed`));
        assert.equal(existsSync(expOut), false, `${label}: run must not write export`);

        const pubRes = cli(["publish", "--config", badCfg, "--container", "prog", "--program-id", "notes/v1"], dir);
        assert.notEqual(pubRes.status, 0, `${label}: publish`);
        assert.match(pubRes.stderr, new RegExp(`${role}\\.public does not match seed`));

        const revOut = join(dir, `rev-${label}.json`);
        const authRes = cli(["author", "--spec", specPath, "--drafts", revOut, "--program-id", "notes/v1", "--against", "prog", "--config", badCfg], dir);
        assert.notEqual(authRes.status, 0, `${label}: author --against`);
        assert.match(authRes.stderr, new RegExp(`${role}\\.public does not match seed`));
        assert.equal(existsSync(revOut), false, `${label}: author --against must not write drafts`);

        assert.deepEqual(snapshotHeads(), headsBefore, `${label}: store revisions must be unchanged`);
      }
      assert.ok(existsSync(dbPath));
    });
  });
});
