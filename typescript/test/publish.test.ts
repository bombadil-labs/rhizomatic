// End-to-end tests for CLI publish, run --pin --from, Proofs 1-3, 2-level imports, and ALG2.md "Publish and run a program".

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE, sha256, signAssertion } from "../src/assertion.ts";
import { E, encodeProgram, Op, rel, T, type ProgramSpec } from "../src/author.ts";
import { hexOf, indexDeliveries, resolveReplayItems } from "../src/cli/offline.ts";
import { CBOR_MEDIA, ENTITY_ROLE, findPublications, PIN_MEDIA, PIN_ROLE, PROGRAM_ROLE, publicationPointers } from "../src/cli/publish.ts";
import { identityArgument, identityArguments, invocationAt, invocationBatch, invocationCandidates, invocationLevel, invocationOutputs, invocationPin, invocationPublication, invocationPublications, invocationRestrictions, invocationSlots } from "../src/program.ts";
import { localStore } from "../src/store.ts";
import { makeKey } from "./helpers/store.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const PROGRAMS = fileURLToPath(new URL("../programs/", import.meta.url));
const CURATOR_SEED = "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb";
const utf8 = (s: string) => new TextEncoder().encode(s);
const fromHex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));

function cli(args: readonly string[], cwd: string) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8", timeout: 60_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
function cliJson(args: readonly string[], cwd: string): { readonly json: Record<string, unknown>; readonly stderr: string } {
  const r = cli(args, cwd);
  assert.equal(r.status, 0, `expected exit 0 for ${args.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  return { json: JSON.parse(r.stdout) as Record<string, unknown>, stderr: r.stderr };
}
function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhizomatic-pub-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const writeJson = (p: string, data: unknown): string => { writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`); return p; };

/** Three-container shared store setup with separate director and lab key files (lab lacks director's private seed). */
function setupThreeUsers(dir: string) {
  const dirKeysPath = join(dir, "director-keys.json");
  const labKeysPath = join(dir, "lab-keys.json");
  const { json: dirKeyOut } = cliJson(["keys", "--out", dirKeysPath], dir);
  const { json: labKeyOut } = cliJson(["keys", "--out", labKeysPath], dir);
  const dirKeys = JSON.parse(readFileSync(dirKeysPath, "utf8")) as Record<string, { seed: string; public: string }>;
  const labKeys = JSON.parse(readFileSync(labKeysPath, "utf8")) as Record<string, { seed: string; public: string }>;
  // Share store coverage keys (issuer/observer); keep distinct author seeds, and add curator J to labKeys.
  labKeys.issuer = dirKeys.issuer!;
  labKeys.observer = dirKeys.observer!;
  labKeys.curator = { seed: CURATOR_SEED, public: "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c" };
  writeFileSync(labKeysPath, `${JSON.stringify(labKeys, null, 2)}\n`, { mode: 0o600 });

  const dirPub = (dirKeyOut.publicKeys as { author: string; issuer: string; observer: string }).author;
  const labPub = (labKeyOut.publicKeys as { author: string }).author;
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: dirKeys.issuer!.public, observer: dirKeys.observer!.public }] };
  const containers = {
    director: { source: "director", boundary: "01" },
    res: { source: "res", boundary: "02" },
    eng: { source: "eng", boundary: "03" },
  };
  const dirCfg = writeJson(join(dir, "director-config.json"), { store: "./shared.sqlite", keys: "./director-keys.json", containers, trust });
  const labCfg = writeJson(join(dir, "lab-config.json"), { store: "./shared.sqlite", keys: "./lab-keys.json", containers, trust });
  const verifyCfg = writeJson(join(dir, "verify.json"), { trust });
  return { dirCfg, labCfg, verifyCfg, dirKeysPath, labKeysPath, dirPub, labPub, dirKeys, labKeys, trust, containers };
}

describe("Proof 1 & Proof 2: Director to lab session, pin is a promise", () => {
  test("director authors and publishes policy & alert; lab runs by pin, matches file run except publications, verifies offline; revision pins stay immutable", () => {
    withDir((dir) => {
      const { dirCfg, labCfg, verifyCfg, dirPub, labPub } = setupThreeUsers(dir);

      // Director authors policy and alert (one.json imports policy) as drafts and imports into director container.
      const polDrafts = join(dir, "policy-drafts.json"), alertDrafts = join(dir, "alert-drafts.json");
      const authPol = cliJson(["author", "--spec", join(PROGRAMS, "policy.json"), "--drafts", polDrafts, "--program-id", "policy"], dir);
      const authAlert = cliJson(["author", "--spec", join(PROGRAMS, "one.json"), "--drafts", alertDrafts, "--program-id", "alert"], dir);
      cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", polDrafts], dir);
      const impAlert = cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", alertDrafts], dir);

      // Dry-run prints container, rev, pin, publicationRef, declarations, interface without modifying store.
      const storeBeforeDry = readFileSync(join(dir, "shared.sqlite"));
      const dryPol = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "policy", "--dry-run"], dir);
      assert.equal(dryPol.json.dryRun, true);
      assert.equal(dryPol.json.created, false);
      assert.equal(dryPol.json.pin, authPol.json.pin);
      assert.equal(dryPol.json.declarations, authPol.json.declarations);
      assert.ok(dryPol.json.interface && typeof dryPol.json.publicationRef === "string");
      assert.equal(Buffer.compare(storeBeforeDry, readFileSync(join(dir, "shared.sqlite"))), 0, "--dry-run must not write store");

      // Director publishes policy, then alert.
      const pubPol = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "policy"], dir);
      assert.equal(pubPol.json.created, true);
      assert.equal(pubPol.json.publicationRef, dryPol.json.publicationRef);
      assert.equal(pubPol.json.pin, authPol.json.pin);
      assert.equal(pubPol.json.declarations, authPol.json.declarations);

      const pubAlert1 = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "alert"], dir);
      assert.equal(pubAlert1.json.created, true);
      assert.equal(pubAlert1.json.pin, authAlert.json.pin);
      const oldPin = pubAlert1.json.pin as string;
      const oldDirRev = pubAlert1.json.rev as number;
      const oldDirRevHex = pubAlert1.json.revision as string;
      const polPubRef = pubPol.json.publicationRef as string;
      const alertPubRef1 = pubAlert1.json.publicationRef as string;

      // Lab imports its own drafts into res and eng containers.
      const resDraft = writeJson(join(dir, "res.json"), [{
        author: "author",
        pointers: [
          { role: "kind", target: { kind: "text", value: "run" }, context: null },
          { role: "elapsedMs", target: { kind: "number", numerator: 1000, denominator: 1 }, context: null },
        ],
      }]);
      const engDraft1 = writeJson(join(dir, "eng1.json"), [{
        author: "author",
        pointers: [{ role: "limitSeconds", target: { kind: "number", numerator: 4, denominator: 5 }, context: null }],
      }]);
      const resImp = cliJson(["import", "--config", labCfg, "--container", "res", "--draft", resDraft], dir);
      const engImp1 = cliJson(["import", "--config", labCfg, "--container", "eng", "--draft", engDraft1], dir);
      const o1 = (resImp.json.refs as string[])[0]!, e = (engImp1.json.refs as string[])[0]!;
      const engDraft2 = writeJson(join(dir, "eng2.json"), [{
        author: "curator",
        pointers: [
          { role: "measurement", target: { kind: "ref", address: o1 }, context: null },
          { role: "budget", target: { kind: "ref", address: e }, context: null },
          { role: "basis", target: { kind: "entity", name: "01" }, context: null },
        ],
      }]);
      const engImp2 = cliJson(["import", "--config", labCfg, "--container", "eng", "--draft", engDraft2], dir);
      const mapA = (engImp2.json.refs as string[])[0]!;

      const baseIn = {
        answers: ["verdicts"], candidates: ["support"],
        arguments: {
          report: o1, budget: e,
          g: { revision: "00".repeat(31) + "01", roster: { edition: "01", members: [labPub], use: { account: "lab", lab: "4c", purpose: "report", scope: "75" } } },
        },
        slots: { lab: ["res"], engineering: ["eng"], maps: ["eng"], changes: ["eng"] },
      };
      const pinIn = writeJson(join(dir, "pin-in.json"), baseIn);
      const fileIn = writeJson(join(dir, "file-in.json"), { ...baseIn, imports: [join(PROGRAMS, "policy.cbor")] });

      // Lab runs published alert by --pin --from (using director's public hex key, no director seed in lab-keys.json).
      const expPub1 = join(dir, "lab-pub1.cbor"), expFile = join(dir, "lab-file.cbor");
      const runPub1 = cliJson(["run", "--config", labCfg, "--pin", oldPin, "--from", `director@${oldDirRev}`, "--publisher", dirPub, "--input", pinIn, "--export", expPub1], dir);
      const runFile = cliJson(["run", "--config", labCfg, "--program", join(PROGRAMS, "one.cbor"), "--input", fileIn, "--export", expFile], dir);

      // Printed result names pin, publication Refs, and exact --from revision.
      assert.equal(runPub1.json.programPin, oldPin);
      assert.deepEqual(runPub1.json.from, { container: "director", rev: oldDirRev, revision: oldDirRevHex });
      assert.deepEqual(runPub1.json.publications, [
        { path: [], pin: oldPin, ref: alertPubRef1 },
        { path: [0], pin: authPol.json.pin, ref: polPubRef },
      ]);

      // Answers equal --program run, and invocation identities match in every field except publications.
      assert.deepEqual(runPub1.json.result, runFile.json.result);
      const ans1 = runPub1.json.result as { answer: { verdicts: { verdict: boolean }[] }; candidates: { support: { witness: string }[] } };
      assert.equal(ans1.answer.verdicts.length, 1);
      assert.equal(ans1.answer.verdicts[0]?.verdict, true);
      assert.deepEqual(ans1.candidates.support.map((s) => s.witness), [mapA]);

      const idxPub = indexDeliveries([readFileSync(expPub1)]), idxFile = indexDeliveries([readFileSync(expFile)]);
      assert.equal(idxPub.ok, true); assert.equal(idxFile.ok, true);
      const resPub = resolveReplayItems(idxPub.index.allOf("replay")[0]!.digest, idxPub.index);
      const resFile = resolveReplayItems(idxFile.index.allOf("replay")[0]!.digest, idxFile.index);
      assert.equal(resPub.ok, true); assert.equal(resFile.ok, true);
      const invPub = resPub.items.invocation, invFile = resFile.items.invocation;
      assert.equal(hexOf(invocationPin(invPub)), hexOf(invocationPin(invFile)));
      assert.equal(identityArguments(invPub), identityArguments(invFile));
      for (let i = 0; i < identityArguments(invPub); i += 1) assert.deepEqual(identityArgument(invPub, i), identityArgument(invFile, i));
      assert.deepEqual(invocationOutputs(invPub), invocationOutputs(invFile));
      assert.deepEqual(invocationCandidates(invPub), invocationCandidates(invFile));
      assert.equal(invocationLevel(invPub), invocationLevel(invFile));
      assert.equal(invocationAt(invPub), invocationAt(invFile));
      assert.equal(invocationBatch(invPub), invocationBatch(invFile));
      assert.equal(invocationSlots(invPub), invocationSlots(invFile));
      assert.equal(invocationRestrictions(invPub), invocationRestrictions(invFile));
      assert.equal(invocationPublications(invFile), 0);
      assert.equal(invocationPublications(invPub), 2);
      assert.deepEqual(invocationPublication(invPub, 0), { importPath: [], ref: fromHex(alertPubRef1) });
      assert.deepEqual(invocationPublication(invPub, 1), { importPath: [0n], ref: fromHex(polPubRef) });

      // Offline verify, explain, and compare work on published export with trust-only config (no store).
      const ver1 = cliJson(["verify", "--config", verifyCfg, "--file", expPub1], dir);
      assert.equal(ver1.json.verified, true);
      const expl1 = cliJson(["explain", "--config", verifyCfg, "--file", expPub1, "--output", "support", "--row", "0"], dir);
      assert.deepEqual(expl1.json.refs, [mapA, e, o1].sort());

      // --- Proof 2: A pin is a promise ---
      // Director withdraws the single threshold instruction of alert and replaces it with two.json's instruction.
      const oneDraftList = JSON.parse(readFileSync(alertDrafts, "utf8")) as { author: string; pointers: { role: string; target: unknown; context: null }[] }[];
      const twoDraftsPath = join(dir, "two-drafts.json");
      cliJson(["author", "--spec", join(PROGRAMS, "two.json"), "--drafts", twoDraftsPath, "--program-id", "alert"], dir);
      const twoDraftList = JSON.parse(readFileSync(twoDraftsPath, "utf8")) as typeof oneDraftList;
      const diffIndices = oneDraftList.map((d, i) => JSON.stringify(d) === JSON.stringify(twoDraftList[i]) ? -1 : i).filter((i) => i >= 0);
      assert.equal(diffIndices.length, 1, "one.json and two.json must differ in exactly one instruction declaration");
      const diffIdx = diffIndices[0]!;
      const oldInsRef = (impAlert.json.refs as string[])[diffIdx]!;

      const patchDraft = writeJson(join(dir, "patch-alert.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: oldInsRef }, context: null }] },
        twoDraftList[diffIdx]!,
      ]);
      cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", patchDraft], dir);
      const pubAlert2 = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "alert"], dir);
      const newPin = pubAlert2.json.pin as string;
      const newDirRev = pubAlert2.json.rev as number;
      assert.notEqual(newPin, oldPin);
      assert.equal(newPin, hexOf(sha256(readFileSync(join(PROGRAMS, "two.cbor")))));
      assert.ok(newDirRev > oldDirRev);

      // 1) Old pin + old --from revision => byte-identical export.
      const expPubOldReplay = join(dir, "lab-pub1-replay.cbor");
      cliJson(["run", "--config", labCfg, "--pin", oldPin, "--from", `director@${oldDirRev}`, "--publisher", dirPub, "--input", pinIn, "--export", expPubOldReplay], dir);
      assert.equal(Buffer.compare(readFileSync(expPub1), readFileSync(expPubOldReplay)), 0, "old pin at old --from rev must yield byte-identical export");

      // 2) Old pin at new head => same answer (old publication still stands).
      const runOldAtHead = cliJson(["run", "--config", labCfg, "--pin", oldPin, "--from", "director", "--publisher", dirPub, "--input", pinIn], dir);
      assert.deepEqual(runOldAtHead.json.result, runPub1.json.result);
      assert.equal((runOldAtHead.json.from as { rev: number }).rev, newDirRev);

      // 3) New pin at new head => new program (verdicts [], since Two requires 2 witnesses).
      const expPub2 = join(dir, "lab-pub2.cbor");
      const runNew = cliJson(["run", "--config", labCfg, "--pin", newPin, "--from", "director", "--publisher", dirPub, "--input", pinIn, "--export", expPub2], dir);
      assert.deepEqual((runNew.json.result as { answer: { verdicts: unknown[] } }).answer.verdicts, []);
      const cmp = cliJson(["compare", "--config", verifyCfg, "--before", expPub1, "--after", expPub2], dir);
      const removed = (cmp.json.changes as { removedVerdicts: { verdict: boolean }[] }).removedVerdicts;
      assert.equal(removed.length, 1);
      assert.equal(removed[0]?.verdict, true);

      // 4) New pin at OLD --from revision => refused (new publication did not exist at oldDirRev).
      const newAtOld = cli(["run", "--config", labCfg, "--pin", newPin, "--from", `director@${oldDirRev}`, "--publisher", dirPub, "--input", pinIn], dir);
      assert.notEqual(newAtOld.status, 0);
      assert.match(newAtOld.stderr, /no-publication/);
    });
  });
});

describe("Proof 3: Refusals, 2-level imports, idempotence, and admission", () => {
  const rowT = T.record([["ok", T.bool]]), setT = T.set(rowT);
  const leafSpec: ProgramSpec = {
    parameters: [{ name: "r", kind: "relation", type: setT }],
    instructions: [{ name: "f", ...Op.where(rel("r"), E.field(E.row, "ok")) }],
    outputs: [{ name: "out", type: setT, relation: rel("f", "rows") }],
  };
  const leafEnc = encodeProgram(leafSpec);
  assert.equal(leafEnc.ok, true);
  const midSpec: ProgramSpec = {
    parameters: [{ name: "r", kind: "relation", type: setT }],
    imports: [{ name: "leaf", pin: hexOf(leafEnc.pin), interface: leafEnc.interface }],
    instructions: [{ name: "c", ...Op.call("leaf", [{ name: "r", kind: "relation", argument: rel("r") }], [], ["out"]) }],
    outputs: [{ name: "out", type: setT, relation: rel("c", "out") }],
  };
  const midEnc = encodeProgram(midSpec);
  assert.equal(midEnc.ok, true);
  const topSpec: ProgramSpec = {
    parameters: [{ name: "r", kind: "relation", type: setT }],
    imports: [{ name: "mid", pin: hexOf(midEnc.pin), interface: midEnc.interface }],
    instructions: [{ name: "c", ...Op.call("mid", [{ name: "r", kind: "relation", argument: rel("r") }], [], ["out"]) }],
    outputs: [{ name: "out", type: setT, relation: rel("c", "out") }],
  };
  const topEnc = encodeProgram(topSpec);
  assert.equal(topEnc.ok, true);

  test("2-level import chain (top -> mid -> leaf) succeeds and missing import names pin and path; lying pin pointer refused by admission", () => {
    withDir((dir) => {
      const { dirCfg, labCfg, verifyCfg, dirPub, dirKeys } = setupThreeUsers(dir);
      const inPath = writeJson(join(dir, "chain-in.json"), { arguments: { r: [{ ok: true }, { ok: false }] }, slots: {}, answers: ["out"] });

      for (const [name, spec] of [["top", topSpec], ["mid", midSpec], ["leaf", leafSpec]] as const) {
        const specPath = writeJson(join(dir, `${name}.json`), spec);
        const draftsPath = join(dir, `${name}-drafts.json`);
        cliJson(["author", "--spec", specPath, "--drafts", draftsPath, "--program-id", name], dir);
        cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", draftsPath], dir);
      }
      // Publish top only -> missing level-1 import (mid) names midPin and path 0.
      const pubTop = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "top"], dir);
      const miss1 = cli(["run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", "director", "--publisher", dirPub, "--input", inPath], dir);
      assert.notEqual(miss1.status, 0);
      assert.match(miss1.stderr, /no-publication/);
      assert.ok(miss1.stderr.includes(hexOf(midEnc.pin)), `expected mid pin in stderr: ${miss1.stderr}`);
      assert.match(miss1.stderr, /import path 0\b/);

      // Publish mid -> missing level-2 import (leaf) names leafPin and path 0/0.
      const pubMid = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "mid"], dir);
      const miss2 = cli(["run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", "director", "--publisher", dirPub, "--input", inPath], dir);
      assert.notEqual(miss2.status, 0);
      assert.match(miss2.stderr, /no-publication/);
      assert.ok(miss2.stderr.includes(hexOf(leafEnc.pin)), `expected leaf pin in stderr: ${miss2.stderr}`);
      assert.match(miss2.stderr, /import path 0\/0\b/);

      // Publish leaf -> full 2-level chain succeeds, records 3 publication entries, and verifies offline!
      const pubLeaf = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "leaf"], dir);
      const expChain = join(dir, "chain.cbor");
      const ran = cliJson(["run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", "director", "--publisher", dirPub, "--input", inPath, "--export", expChain], dir);
      assert.deepEqual((ran.json.result as { answer: { out: { ok: boolean }[] } }).answer.out, [{ ok: true }]);
      assert.deepEqual(ran.json.publications, [
        { path: [], pin: hexOf(topEnc.pin), ref: pubTop.json.publicationRef },
        { path: [0], pin: hexOf(midEnc.pin), ref: pubMid.json.publicationRef },
        { path: [0, 0], pin: hexOf(leafEnc.pin), ref: pubLeaf.json.publicationRef },
      ]);
      const ver = cliJson(["verify", "--config", verifyCfg, "--file", expChain], dir);
      assert.equal(ver.json.verified, true);

      // Lying pin pointer: claims pin = dummyPin, holds leafEnc.bytes -> refused by admission (both direct findPublications and CLI).
      const lyingPin = sha256(utf8("some-other-program-pin"));
      const dirSeed = fromHex(dirKeys.author!.seed), dirKey = fromHex(dirKeys.author!.public);
      const lyingEnc = encodeAssertion({
        generation: GENERATION, profile: PROFILE, author: dirKey, authored: null, lower: null, upper: null,
        pointers: [
          { role: PROGRAM_ROLE, target: { kind: "bytes", media: CBOR_MEDIA, contents: leafEnc.bytes }, context: null },
          { role: PIN_ROLE, target: { kind: "bytes", media: PIN_MEDIA, contents: lyingPin }, context: null },
          { role: ENTITY_ROLE, target: { kind: "entity", name: utf8("lie") }, context: null },
        ],
      });
      assert.equal(lyingEnc.ok, true);
      const lyingSig = signAssertion(lyingEnc.bytes, "author", dirSeed);
      assert.equal(lyingSig.ok, true);
      const store = localStore(join(dir, "shared.sqlite"));
      try {
        const cid = { source: utf8("director"), boundary: Uint8Array.of(0x01) };
        const imp = store.importItems(cid, [lyingEnc.bytes, lyingSig.proof]);
        assert.equal(imp.ok, true);
        const directFind = findPublications(store, cid, imp.revision, lyingPin, [dirKey]);
        assert.equal(directFind.ok, false);
        assert.equal(directFind.reason, "invalid-publication");
        assert.equal(hexOf(directFind.ref!), hexOf(lyingEnc.ref));
      } finally { store.close(); }
      const cliLie = cli(["run", "--config", labCfg, "--pin", hexOf(lyingPin), "--from", "director", "--publisher", dirPub, "--input", inPath], dir);
      assert.notEqual(cliLie.status, 0);
      assert.match(cliLie.stderr, /invalid-publication/);
    });
  });

  test("unaccepted publisher, missing/forged proof, ambiguity + --publication, publish conflict & idempotence", () => {
    withDir((dir) => {
      const { dirCfg, labCfg, dirPub, labPub, dirKeys } = setupThreeUsers(dir);
      const inPath = writeJson(join(dir, "leaf-in.json"), { arguments: { r: [{ ok: true }] }, slots: {}, answers: ["out"] });
      const cid = { source: utf8("director"), boundary: Uint8Array.of(0x01) };
      const outsider = makeKey(), secondPub = makeKey();

      // Import: (1) unsigned body claiming director, (2) co-signed-only body claiming director (signed by outsider), (3) valid publication by outsider.
      const dirKey = fromHex(dirKeys.author!.public), dirSeed = fromHex(dirKeys.author!.seed);
      const unsignedBody = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: dirKey, authored: 1n, lower: null, upper: null, pointers: publicationPointers(leafEnc.bytes, leafEnc.pin, utf8("u")) });
      const cosignedBody = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: dirKey, authored: 2n, lower: null, upper: null, pointers: publicationPointers(leafEnc.bytes, leafEnc.pin, utf8("c")) });
      assert.equal(unsignedBody.ok, true); assert.equal(cosignedBody.ok, true);
      const cosig = signAssertion(cosignedBody.bytes, "co-sign", outsider.seed);
      assert.equal(cosig.ok, true);
      const outBody = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: outsider.key, authored: null, lower: null, upper: null, pointers: publicationPointers(leafEnc.bytes, leafEnc.pin, utf8("o")) });
      assert.equal(outBody.ok, true);
      const outSig = signAssertion(outBody.bytes, "author", outsider.seed);
      assert.equal(outSig.ok, true);

      const store = localStore(join(dir, "shared.sqlite"));
      try {
        const imp = store.importItems(cid, [unsignedBody.bytes, cosignedBody.bytes, cosig.proof, outBody.bytes, outSig.proof]);
        assert.equal(imp.ok, true);
      } finally { store.close(); }

      // Accepting director only: unsigned, co-signed-only, and outsider publications are ALL ignored -> no-publication!
      const refused = cli(["run", "--config", labCfg, "--pin", hexOf(leafEnc.pin), "--from", "director", "--publisher", dirPub, "--input", inPath], dir);
      assert.notEqual(refused.status, 0);
      assert.match(refused.stderr, /no-publication/);
      // Missing --publisher flag refuses (default accepts none).
      const noPubFlag = cli(["run", "--config", labCfg, "--pin", hexOf(leafEnc.pin), "--from", "director", "--input", inPath], dir);
      assert.equal(noPubFlag.status, 2);
      assert.match(noPubFlag.stderr, /--publisher/);

      // Now publish leaf legitimately via CLI, test idempotence (twice -> writes once), and test idempotence across another program-id with same pin!
      const leafSpecPath = writeJson(join(dir, "leaf.json"), leafSpec);
      const leafDrafts1 = join(dir, "leaf-d1.json"), leafDrafts2 = join(dir, "leaf-d2.json");
      cliJson(["author", "--spec", leafSpecPath, "--drafts", leafDrafts1, "--program-id", "leaf-v1"], dir);
      cliJson(["author", "--spec", leafSpecPath, "--drafts", leafDrafts2, "--program-id", "leaf-v2"], dir);
      cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", leafDrafts1], dir);
      cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", leafDrafts2], dir);

      const p1 = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "leaf-v1"], dir);
      assert.equal(p1.json.created, true);
      const p1Again = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "leaf-v1"], dir);
      assert.equal(p1Again.json.created, false);
      assert.equal(p1Again.json.rev, p1.json.rev);
      assert.equal(p1Again.json.publicationRef, p1.json.publicationRef);

      // Different program-id assembling to the SAME pin by the SAME author: must ALSO be idempotent and report p1's existing Ref!
      const p2SamePin = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "leaf-v2"], dir);
      assert.equal(p2SamePin.json.created, false);
      assert.equal(p2SamePin.json.rev, p1.json.rev);
      assert.equal(p2SamePin.json.publicationRef, p1.json.publicationRef);

      // Two distinct publications of one pin by accepted publishers -> ambiguity refusal listing both Refs, resolved by --publication!
      const pub2Body = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: secondPub.key, authored: null, lower: null, upper: null, pointers: publicationPointers(leafEnc.bytes, leafEnc.pin, utf8("leaf-v1")) });
      assert.equal(pub2Body.ok, true);
      const pub2Sig = signAssertion(pub2Body.bytes, "author", secondPub.seed);
      assert.equal(pub2Sig.ok, true);
      const s2 = localStore(join(dir, "shared.sqlite"));
      try { assert.equal(s2.importItems(cid, [pub2Body.bytes, pub2Sig.proof]).ok, true); } finally { s2.close(); }

      const ref1 = p1.json.publicationRef as string, ref2 = hexOf(pub2Body.ref);
      const ambig = cli(["run", "--config", labCfg, "--pin", hexOf(leafEnc.pin), "--from", "director", "--publisher", dirPub, "--publisher", hexOf(secondPub.key), "--input", inPath], dir);
      assert.notEqual(ambig.status, 0);
      assert.match(ambig.stderr, /ambiguous-publication/);
      assert.ok(ambig.stderr.includes(ref1), `stderr missing ref1: ${ambig.stderr}`);
      assert.ok(ambig.stderr.includes(ref2), `stderr missing ref2: ${ambig.stderr}`);

      const chosen = cliJson(["run", "--config", labCfg, "--pin", hexOf(leafEnc.pin), "--from", "director", "--publisher", dirPub, "--publisher", hexOf(secondPub.key), "--publication", ref2, "--input", inPath], dir);
      assert.equal((chosen.json.publications as { ref: string }[])[0]!.ref, ref2);

      // Wrong --publication Ref refuses.
      const wrongRef = cli(["run", "--config", labCfg, "--pin", hexOf(leafEnc.pin), "--from", "director", "--publisher", dirPub, "--publication", "00".repeat(32), "--input", inPath], dir);
      assert.notEqual(wrongRef.status, 0);
      assert.match(wrongRef.stderr, /publication-not-found/);

      // Ambiguous import refuses listing both Refs even when --publication is given for root.
      const midSpecPath = writeJson(join(dir, "mid-ambig.json"), midSpec);
      const midDrafts = join(dir, "mid-ambig-d.json");
      cliJson(["author", "--spec", midSpecPath, "--drafts", midDrafts, "--program-id", "mid-ambig"], dir);
      cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", midDrafts], dir);
      const pubMidAmbig = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "mid-ambig"], dir);
      const impAmbig = cli(["run", "--config", labCfg, "--pin", hexOf(midEnc.pin), "--from", "director", "--publisher", dirPub, "--publisher", hexOf(secondPub.key), "--publication", pubMidAmbig.json.publicationRef as string, "--input", inPath], dir);
      assert.notEqual(impAmbig.status, 0);
      assert.match(impAmbig.stderr, /ambiguous-publication/);
      assert.match(impAmbig.stderr, /import path 0\b/);
      assert.ok(impAmbig.stderr.includes(ref1) && impAmbig.stderr.includes(ref2));

      // publish on conflicting declarations prints code, message and both Refs, exits non-zero, and writes nothing!
      const badDrafts = JSON.parse(readFileSync(leafDrafts1, "utf8")) as { author: string; pointers: { role: string; target: { kind: string; value?: string }; context: null }[] }[];
      const dupIns = { ...badDrafts[1]!, pointers: badDrafts[1]!.pointers.map((p) => p.role === "name" ? { ...p, target: { kind: "text", value: "f2" } } : p) };
      const dupPath = writeJson(join(dir, "conflict.json"), [dupIns]);
      const impConflict = cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", dupPath], dir);
      const revBeforeConflict = impConflict.json.rev as number;
      const conflictRef = (impConflict.json.refs as string[])[0]!;
      const pubConflict = cli(["publish", "--config", dirCfg, "--container", "director", "--program-id", "leaf-v1"], dir);
      assert.notEqual(pubConflict.status, 0);
      assert.match(pubConflict.stderr, /conflicting-order/);
      assert.match(pubConflict.stderr, /conflicting instruction order/);
      assert.ok(pubConflict.stderr.includes(conflictRef), `expected conflict Ref in stderr: ${pubConflict.stderr}`);
      const listAfter = cliJson(["list", "--config", dirCfg], dir);
      const dirHead = (listAfter.json.containers as { name: string; head: number }[]).find((c) => c.name === "director")!.head;
      assert.equal(dirHead, revBeforeConflict, "refused publish must write nothing");

      // Extra: verify --help documents publish defaults and run --publisher default; verify unused var silence.
      const help = cli(["--help"], dir);
      assert.equal(help.status, 0);
      assert.match(help.stdout, /publish\s+--config/);
      assert.match(help.stdout, /default --authors/);
      assert.match(help.stdout, /default accepts none/);
      assert.ok(labPub.length === 64 && dirSeed.length === 32);
    });
  });
});

describe('ALG2.md "Publish and run a program"', () => {
  test("section has <= 25 command lines and executes verbatim end-to-end", () => {
    const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    const m = alg2.match(/## Publish and run a program\n[\s\S]*?(?=\n## )/);
    assert.notEqual(m, null, 'ALG2.md must contain a "## Publish and run a program" section');
    const fence = m![0].match(/```sh\n([\s\S]*?)\n```/);
    assert.notEqual(fence, null, '"Publish and run a program" must contain a ```sh code block');
    const cmdLines = fence![1]!.split("\n");
    assert.ok(cmdLines.length <= 25, `"Publish and run a program" has ${cmdLines.length} lines, max 25`);

    withDir((workDir) => {
      const script = fence![1]!.replace(/WORK=\$\(mktemp -d\)/, `WORK=${JSON.stringify(workDir)}`);
      const run = spawnSync("bash", ["-euo", "pipefail", "-c", script], { cwd: ROOT, encoding: "utf8", timeout: 120_000 });
      assert.equal(run.status, 0, `ALG2.md Publish and run failed (status ${run.status})\nstderr:\n${run.stderr}\nstdout:\n${run.stdout}`);
      const pubPol = JSON.parse(readFileSync(join(workDir, "pub-pol.json"), "utf8")) as { pin: string; publicationRef: string };
      const pubOne = JSON.parse(readFileSync(join(workDir, "pub-one.json"), "utf8")) as { pin: string; rev: number; publicationRef: string };
      const ran = JSON.parse(readFileSync(join(workDir, "run.json"), "utf8")) as { programPin: string; from: { container: string; rev: number }; publications: { ref: string }[]; result: { answer: { verdicts: { verdict: boolean }[] } } };
      const ver = JSON.parse(readFileSync(join(workDir, "ver.json"), "utf8")) as { verified: boolean };
      assert.equal(ran.programPin, pubOne.pin);
      assert.equal(ran.from.container, "director");
      assert.equal(ran.from.rev, pubOne.rev);
      assert.deepEqual(ran.publications.map((p) => p.ref), [pubOne.publicationRef, pubPol.publicationRef]);
      assert.equal(ran.result.answer.verdicts.length, 1);
      assert.equal(ran.result.answer.verdicts[0]?.verdict, true);
      assert.equal(ver.verified, true);
    });
  });
});
