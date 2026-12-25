// End-to-end tests for CLI publish, run --pin --from, bounded import walk, published.cbor lookup, repair, messages, and ALG2.md.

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
import { CBOR_MEDIA, ENTITY_ROLE, PIN_MEDIA, PIN_ROLE, PROGRAM_ROLE, publicationPointers, resolvePublishedClosure } from "../src/cli/publish.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { identityArgument, identityArguments, invocationAt, invocationBatch, invocationCandidates, invocationLevel, invocationOutputs, invocationPin, invocationPublication, invocationPublications, invocationRestrictions, invocationSlots } from "../src/program.ts";
import { localStore, standingPublications } from "../src/store.ts";
import { ed25519Signer } from "../src/internal/ed25519.ts";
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

function signPub(programBytes: Uint8Array, pin: Uint8Array, entity: string, key: { key: Uint8Array; seed: Uint8Array }, extraPointers: { role: string; target: { kind: "text"; value: string }; context: null }[] = []) {
  const enc = encodeAssertion({
    generation: GENERATION, profile: PROFILE, author: key.key, authored: null, lower: null, upper: null,
    pointers: [...publicationPointers(programBytes, pin, utf8(entity)), ...extraPointers],
  });
  assert.equal(enc.ok, true);
  const sig = signAssertion(enc.bytes, "author", key.seed);
  assert.equal(sig.ok, true);
  return { ref: enc.ref, body: enc.bytes, proof: sig.proof };
}

/** Three-container shared store setup with separate director and lab key files (lab lacks director's private seed). */
function setupThreeUsers(dir: string) {
  const dirKeysPath = join(dir, "director-keys.json");
  const labKeysPath = join(dir, "lab-keys.json");
  const { json: dirKeyOut } = cliJson(["keys", "--out", dirKeysPath], dir);
  const { json: labKeyOut } = cliJson(["keys", "--out", labKeysPath], dir);
  const dirKeys = JSON.parse(readFileSync(dirKeysPath, "utf8")) as Record<string, { seed: string; public: string }>;
  const labKeys = JSON.parse(readFileSync(labKeysPath, "utf8")) as Record<string, { seed: string; public: string }>;
  const extraKey = makeKey();
  dirKeys.extra = { seed: hexOf(extraKey.seed), public: hexOf(extraKey.key) };
  writeFileSync(dirKeysPath, `${JSON.stringify(dirKeys, null, 2)}\n`, { mode: 0o600 });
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
  return { dirCfg, labCfg, verifyCfg, dirKeysPath, labKeysPath, dirPub, labPub, dirKeys, labKeys, extraKey, trust, containers };
}

describe("Proof 1 & Proof 2: Director to lab session, pin is a promise", () => {
  test("director authors and publishes policy & alert; lab runs by pin, matches file run except publications, verifies offline; revision pins stay immutable", () => {
    withDir((dir) => {
      const { dirCfg, labCfg, verifyCfg, dirPub, labPub } = setupThreeUsers(dir);

      const polDrafts = join(dir, "policy-drafts.json"), alertDrafts = join(dir, "alert-drafts.json");
      const authPol = cliJson(["author", "--spec", join(PROGRAMS, "policy.json"), "--drafts", polDrafts, "--program-id", "policy"], dir);
      const authAlert = cliJson(["author", "--spec", join(PROGRAMS, "one.json"), "--drafts", alertDrafts, "--program-id", "alert"], dir);
      const impPol = cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", polDrafts], dir);
      const impAlert = cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", alertDrafts], dir);

      // Dry-run with --dry-run FIRST (kills --dry-run swallowing next arg) and at --rev 1 (kills head vs gathered rev!).
      const storeBeforeDry = readFileSync(join(dir, "shared.sqlite"));
      const dryPol = cliJson(["publish", "--dry-run", "--config", dirCfg, "--container", "director", "--program-id", "policy", "--rev", String(impPol.json.rev)], dir);
      assert.equal(dryPol.json.dryRun, true);
      assert.equal(dryPol.json.wouldCreate, true);
      assert.equal("created" in dryPol.json, false, "dry run must print wouldCreate, not created");
      assert.match(dryPol.stderr, /wouldCreate=true/);
      assert.doesNotMatch(dryPol.stderr, /created=/);
      assert.equal(dryPol.json.rev, impPol.json.rev, "dry run with --rev must report gathered rev, not head");
      assert.equal(dryPol.json.revision, impPol.json.revision);
      assert.equal(dryPol.json.pin, authPol.json.pin);
      assert.equal(dryPol.json.publisher, dirPub);
      assert.equal(dryPol.json.declarations, authPol.json.declarations);
      assert.ok(dryPol.json.interface && typeof dryPol.json.publicationRef === "string");
      assert.equal(Buffer.compare(storeBeforeDry, readFileSync(join(dir, "shared.sqlite"))), 0, "--dry-run must not write store");

      // Dry-run on alert BEFORE policy is published warns on stderr (exit 0) about unpublished import!
      const dryAlertWarn = cliJson(["publish", "--dry-run", "--config", dirCfg, "--container", "director", "--program-id", "alert"], dir);
      assert.match(dryAlertWarn.stderr, new RegExp(`warning: import "eligible" \\(${authPol.json.pin as string}\\) has no standing publication`));

      // Director publishes policy, then dry-run policy again reports wouldCreate: false.
      const pubPol = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "policy"], dir);
      assert.equal(pubPol.json.created, true);
      assert.equal(pubPol.json.publicationRef, dryPol.json.publicationRef);
      assert.equal(pubPol.json.publisher, dirPub);
      const dryPolAfter = cliJson(["publish", "--dry-run", "--config", dirCfg, "--container", "director", "--program-id", "policy"], dir);
      assert.equal(dryPolAfter.json.wouldCreate, false);
      assert.match(dryPolAfter.stderr, /wouldCreate=false/);

      // Publish alert AFTER policy is published: no missing-import warning!
      const pubAlert1 = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "alert"], dir);
      assert.equal(pubAlert1.json.created, true);
      assert.doesNotMatch(pubAlert1.stderr, /warning: import/);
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

      // Lab runs published alert by --pin --from (using director's lowercase hex key, no director seed in lab-keys.json).
      const expPub1 = join(dir, "lab-pub1.cbor"), expFile = join(dir, "lab-file.cbor");
      const runPub1 = cliJson(["run", "--config", labCfg, "--pin", oldPin, "--from", `director@${oldDirRev}`, "--publisher", dirPub, "--input", pinIn, "--export", expPub1], dir);
      const runFile = cliJson(["run", "--config", labCfg, "--program", join(PROGRAMS, "one.cbor"), "--input", fileIn, "--export", expFile], dir);

      // Stderr reports count, not every Ref; stdout prints full publications list and exact --from revision.
      assert.match(runPub1.stderr, /2 publication\(s\)/);
      assert.doesNotMatch(runPub1.stderr, new RegExp(alertPubRef1.slice(0, 8)));
      assert.equal(runPub1.json.programPin, oldPin);
      assert.deepEqual(runPub1.json.from, { container: "director", rev: oldDirRev, revision: oldDirRevHex });
      const expectedPubs = [
        { path: [], pin: oldPin, ref: alertPubRef1 },
        { path: [0], pin: authPol.json.pin, ref: polPubRef },
      ];
      assert.deepEqual(runPub1.json.publications, expectedPubs);

      // Answers equal --program run, and invocation identities match in every field except publications.
      assert.deepEqual(runPub1.json.result, runFile.json.result);
      const ans1 = runPub1.json.result as { answer: { verdicts: { verdict: boolean }[] }; candidates: { support: { witness: { kind: string; address: string } }[] } };
      assert.equal(ans1.answer.verdicts.length, 1);
      assert.equal(ans1.answer.verdicts[0]?.verdict, true);
      assert.deepEqual(ans1.candidates.support.map((s) => s.witness), [{ kind: "ref", address: mapA }]);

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

      // Offline verify prints the publications of the run (path, pin, ref); explain works offline.
      const ver1 = cliJson(["verify", "--config", verifyCfg, "--file", expPub1], dir);
      assert.equal(ver1.json.verified, true);
      assert.deepEqual(ver1.json.publications, expectedPubs);
      const expl1 = cliJson(["explain", "--config", verifyCfg, "--file", expPub1, "--output", "support", "--row", "0"], dir);
      assert.deepEqual(expl1.json.refs, [mapA, e, o1].sort());

      // --- Proof 2: A pin is a promise ---
      const oneDraftList = JSON.parse(readFileSync(alertDrafts, "utf8")) as { author: string; pointers: { role: string; target: unknown; context: null }[] }[];
      const twoDraftsPath = join(dir, "two-drafts.json");
      cliJson(["author", "--spec", join(PROGRAMS, "two.json"), "--drafts", twoDraftsPath, "--program-id", "alert"], dir);
      const twoDraftList = JSON.parse(readFileSync(twoDraftsPath, "utf8")) as typeof oneDraftList;
      const diffIndices = oneDraftList.map((d, i) => JSON.stringify(d) === JSON.stringify(twoDraftList[i]) ? -1 : i).filter((i) => i >= 0);
      assert.equal(diffIndices.length, 1);
      const diffIdx = diffIndices[0]!, oldInsRef = (impAlert.json.refs as string[])[diffIdx]!;

      const patchDraft = writeJson(join(dir, "patch-alert.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: oldInsRef }, context: null }] },
        twoDraftList[diffIdx]!,
      ]);
      cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", patchDraft], dir);
      const pubAlert2 = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "alert"], dir);
      const newPin = pubAlert2.json.pin as string, newDirRev = pubAlert2.json.rev as number;
      assert.notEqual(newPin, oldPin);
      assert.equal(newPin, hexOf(sha256(readFileSync(join(PROGRAMS, "two.cbor")))));
      assert.ok(newDirRev > oldDirRev);

      const expPubOldReplay = join(dir, "lab-pub1-replay.cbor");
      cliJson(["run", "--config", labCfg, "--pin", oldPin, "--from", `director@${oldDirRev}`, "--publisher", dirPub, "--input", pinIn, "--export", expPubOldReplay], dir);
      assert.equal(Buffer.compare(readFileSync(expPub1), readFileSync(expPubOldReplay)), 0, "old pin at old --from rev must yield byte-identical export");

      const runOldAtHead = cliJson(["run", "--config", labCfg, "--pin", oldPin, "--from", "director", "--publisher", dirPub, "--input", pinIn], dir);
      assert.deepEqual(runOldAtHead.json.result, runPub1.json.result);
      assert.equal((runOldAtHead.json.from as { rev: number }).rev, newDirRev);

      const expPub2 = join(dir, "lab-pub2.cbor");
      const runNew = cliJson(["run", "--config", labCfg, "--pin", newPin, "--from", "director", "--publisher", dirPub, "--input", pinIn, "--export", expPub2], dir);
      assert.deepEqual((runNew.json.result as { answer: { verdicts: unknown[] } }).answer.verdicts, []);
      const cmp = cliJson(["compare", "--config", verifyCfg, "--before", expPub1, "--after", expPub2], dir);
      const removed = (cmp.json.changes as { removedVerdicts: { verdict: boolean }[] }).removedVerdicts;
      assert.equal(removed.length, 1);
      assert.equal(removed[0]?.verdict, true);

      // New pin at OLD --from revision => refused (kills ignoring @rev).
      const newAtOld = cli(["run", "--config", labCfg, "--pin", newPin, "--from", `director@${oldDirRev}`, "--publisher", dirPub, "--input", pinIn], dir);
      assert.notEqual(newAtOld.status, 0);
      assert.match(newAtOld.stderr, /no-publication/);
    });
  });
});

describe("Bounded walk (diamond & depth-24 doubling chain), withdrawals, repair, and all refusal/mutant controls", () => {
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
  const midBSpec: ProgramSpec = {
    parameters: [{ name: "r", kind: "relation", type: setT }],
    imports: [{ name: "leafB", pin: hexOf(leafEnc.pin), interface: leafEnc.interface }],
    instructions: [{ name: "c", ...Op.call("leafB", [{ name: "r", kind: "relation", argument: rel("r") }], [], ["out"]) }],
    outputs: [{ name: "out", type: setT, relation: rel("c", "out") }],
  };
  const midBEnc = encodeProgram(midBSpec);
  assert.equal(midBEnc.ok, true);
  const topSpec: ProgramSpec = {
    parameters: [{ name: "r", kind: "relation", type: setT }],
    imports: [{ name: "mid", pin: hexOf(midEnc.pin), interface: midEnc.interface }],
    instructions: [{ name: "c", ...Op.call("mid", [{ name: "r", kind: "relation", argument: rel("r") }], [], ["out"]) }],
    outputs: [{ name: "out", type: setT, relation: rel("c", "out") }],
  };
  const topEnc = encodeProgram(topSpec);
  assert.equal(topEnc.ok, true);
  const diamondSpec: ProgramSpec = {
    parameters: [{ name: "r", kind: "relation", type: setT }],
    imports: [
      { name: "a", pin: hexOf(midEnc.pin), interface: midEnc.interface },
      { name: "b", pin: hexOf(midBEnc.pin), interface: midBEnc.interface },
    ],
    instructions: [
      { name: "ca", ...Op.call("a", [{ name: "r", kind: "relation", argument: rel("r") }], [], ["out"]) },
      { name: "cb", ...Op.call("b", [{ name: "r", kind: "relation", argument: rel("r") }], [], ["out"]) },
      { name: "u", ...Op.union(rel("ca", "out"), rel("cb", "out")) },
    ],
    outputs: [{ name: "out", type: setT, relation: rel("u", "rows") }],
  };
  const diamondEnc = encodeProgram(diamondSpec);
  assert.equal(diamondEnc.ok, true);

  test("diamond records publication on every path ([0,0] and [1,0]); depth-24 doubling chain stops on callInstances in < 5s", () => {
    withDir((dir) => {
      const { dirCfg, labCfg, verifyCfg, dirPub, dirKeys, trust } = setupThreeUsers(dir);
      const cid = { source: utf8("director"), boundary: Uint8Array.of(0x01) };
      const dirKey = { key: fromHex(dirKeys.author!.public), seed: fromHex(dirKeys.author!.seed) };
      const signer = {
        issuer: ed25519Signer(fromHex(dirKeys.issuer!.seed)),
        observer: ed25519Signer(fromHex(dirKeys.observer!.seed)),
      };
      const storeTrust = { authority: utf8(trust.authority), choice: fromHex(trust.choice), accepted: trust.accepted.map((a) => ({ issuer: fromHex(a.issuer), observer: fromHex(a.observer) })) };

      // 1. Diamond: root -> a -> leaf and root -> b -> leaf (5 paths total).
      const pLeaf = signPub(leafEnc.bytes, leafEnc.pin, "leaf", dirKey);
      const pMidA = signPub(midEnc.bytes, midEnc.pin, "midA", dirKey);
      const pMidB = signPub(midBEnc.bytes, midBEnc.pin, "midB", dirKey);
      const pDia = signPub(diamondEnc.bytes, diamondEnc.pin, "diamond", dirKey);
      const store = localStore(join(dir, "shared.sqlite"));
      try {
        const imp = store.importItems(cid, [pLeaf.body, pLeaf.proof, pMidA.body, pMidA.proof, pMidB.body, pMidB.proof, pDia.body, pDia.proof]);
        assert.equal(imp.ok, true);
      } finally { store.close(); }

      const inPath = writeJson(join(dir, "dia-in.json"), { arguments: { r: [{ ok: true }, { ok: false }] }, slots: {}, answers: ["out"] });
      const expDia = join(dir, "diamond.cbor");
      const ran = cliJson(["run", "--config", labCfg, "--pin", hexOf(diamondEnc.pin), "--from", "director", "--publisher", dirPub, "--input", inPath, "--export", expDia], dir);
      assert.deepEqual((ran.json.result as { answer: { out: { ok: boolean }[] } }).answer.out, [{ ok: true }]);
      const wantDiaPubs = [
        { path: [], pin: hexOf(diamondEnc.pin), ref: hexOf(pDia.ref) },
        { path: [0], pin: hexOf(midEnc.pin), ref: hexOf(pMidA.ref) },
        { path: [0, 0], pin: hexOf(leafEnc.pin), ref: hexOf(pLeaf.ref) },
        { path: [1], pin: hexOf(midBEnc.pin), ref: hexOf(pMidB.ref) },
        { path: [1, 0], pin: hexOf(leafEnc.pin), ref: hexOf(pLeaf.ref) },
      ];
      assert.deepEqual(ran.json.publications, wantDiaPubs, "both diamond paths [0,0] and [1,0] must carry leaf publication");
      const verDia = cliJson(["verify", "--config", verifyCfg, "--file", expDia], dir);
      assert.equal(verDia.json.verified, true);
      assert.deepEqual(verDia.json.publications, wantDiaPubs);

      // 2. Depth-24 doubling chain (25 unique programs, 2^25 - 1 = 33.5M paths): must stop on callInstances in < 5s!
      const chainItems: Uint8Array[] = [];
      let childPin = leafEnc.pin, childIface = leafEnc.interface;
      for (let d = 24; d >= 1; d -= 1) {
        const spec: ProgramSpec = {
          parameters: [{ name: "r", kind: "relation", type: setT }],
          imports: [
            { name: "l", pin: hexOf(childPin), interface: childIface },
            { name: "r2", pin: hexOf(childPin), interface: childIface },
          ],
          instructions: [{ name: "c", ...Op.call("l", [{ name: "r", kind: "relation", argument: rel("r") }], [], ["out"]) }],
          outputs: [{ name: "out", type: setT, relation: rel("c", "out") }],
        };
        const enc = encodeProgram(spec);
        assert.equal(enc.ok, true);
        const sp = signPub(enc.bytes, enc.pin, `chain-${d}`, dirKey);
        chainItems.push(sp.body, sp.proof);
        childPin = enc.pin; childIface = enc.interface;
      }
      const rootChainPin = childPin;
      const s2 = localStore(join(dir, "shared.sqlite"));
      try {
        const imp = s2.importItems(cid, chainItems);
        assert.equal(imp.ok, true);
        const t0 = performance.now();
        assert.throws(
          () => resolvePublishedClosure(s2, cid, imp.revision, rootChainPin, [dirKey.key], signer, storeTrust),
          (e: unknown) => e instanceof ExecutionLimit && /callInstances/.test(e.message),
        );
        const elapsedDirect = performance.now() - t0;
        assert.ok(elapsedDirect < 5_000, `direct depth-24 walk took ${elapsedDirect.toFixed(0)}ms, expected < 5000ms`);
      } finally { s2.close(); }

      const t1 = performance.now();
      const cliChain = cli(["run", "--config", labCfg, "--pin", hexOf(rootChainPin), "--from", "director", "--publisher", dirPub, "--input", inPath], dir);
      const elapsedCli = performance.now() - t1;
      assert.equal(cliChain.status, 2, `expected exit 2 (ExecutionLimit), got ${cliChain.status}: ${cliChain.stderr}`);
      assert.match(cliChain.stderr, /interrupted \(limit\):.*callInstances/);
      assert.ok(elapsedCli < 5_000, `CLI depth-24 walk took ${elapsedCli.toFixed(0)}ms, expected < 5000ms`);
      assert.ok(dirCfg.length > 0);
    });
  });

  test("2-level import walk, repair via repeatable --publication before admission, withdrawn publication, invalid child, and all reviewer mutant controls", () => {
    withDir((dir) => {
      const { dirCfg, labCfg, verifyCfg, dirPub, dirKeys, extraKey } = setupThreeUsers(dir);
      const inPath = writeJson(join(dir, "chain-in.json"), { arguments: { r: [{ ok: true }, { ok: false }] }, slots: {}, answers: ["out"] });
      const cid = { source: utf8("director"), boundary: Uint8Array.of(0x01) };
      const dirKey = { key: fromHex(dirKeys.author!.public), seed: fromHex(dirKeys.author!.seed) };
      const outsider = makeKey(), secondPub = makeKey();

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
      assert.ok(miss1.stderr.includes(hexOf(midEnc.pin)));
      assert.match(miss1.stderr, /import path 0\b/);

      // Publish mid -> missing level-2 import (leaf) names leafPin and path 0/0.
      const pubMid = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "mid"], dir);
      const miss2 = cli(["run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", "director", "--publisher", dirPub, "--input", inPath], dir);
      assert.notEqual(miss2.status, 0);
      assert.match(miss2.stderr, /no-publication/);
      assert.ok(miss2.stderr.includes(hexOf(leafEnc.pin)));
      assert.match(miss2.stderr, /import path 0\/0\b/);

      // Publish leaf -> full 2-level chain succeeds!
      const pubLeaf = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "leaf"], dir);
      const revGood = pubLeaf.json.rev as number;
      const leafRefGood = pubLeaf.json.publicationRef as string;
      const midRefGood = pubMid.json.publicationRef as string;
      const topRefGood = pubTop.json.publicationRef as string;
      const expChain = join(dir, "chain.cbor");
      const ran = cliJson(["run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", `director@${revGood}`, "--publisher", dirPub, "--input", inPath, "--export", expChain], dir);
      assert.deepEqual((ran.json.result as { answer: { out: { ok: boolean }[] } }).answer.out, [{ ok: true }]);
      assert.deepEqual(ran.json.publications, [
        { path: [], pin: hexOf(topEnc.pin), ref: topRefGood },
        { path: [0], pin: hexOf(midEnc.pin), ref: midRefGood },
        { path: [0, 0], pin: hexOf(leafEnc.pin), ref: leafRefGood },
      ]);
      const verChain = cliJson(["verify", "--config", verifyCfg, "--file", expChain], dir);
      assert.equal(verChain.json.verified, true);
      assert.deepEqual(verChain.json.publications, ran.json.publications);

      // Item 4: Repairing a broken second candidate on BOTH root and import with repeatable --publication!
      // Import a lying publication claiming leafEnc.pin (holding topEnc.bytes) AND a second standing publication of topEnc by secondPub.
      const lyingLeaf = signPub(topEnc.bytes, leafEnc.pin, "lie-leaf", dirKey);
      const secondTop = signPub(topEnc.bytes, topEnc.pin, "top-2", secondPub);
      const s = localStore(join(dir, "shared.sqlite"));
      try { assert.equal(s.importItems(cid, [lyingLeaf.body, lyingLeaf.proof, secondTop.body, secondTop.proof]).ok, true); } finally { s.close(); }

      // Without --publication: refuses ambiguous-publication on top (or leaf).
      const ambigTop = cli(["run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", "director", "--publisher", dirPub, "--publisher", hexOf(secondPub.key), "--input", inPath], dir);
      assert.notEqual(ambigTop.status, 0);
      assert.match(ambigTop.stderr, /ambiguous-publication/);
      assert.ok(ambigTop.stderr.includes(topRefGood) && ambigTop.stderr.includes(hexOf(secondTop.ref)));

      // Repeatable --publication repairs BOTH top (picking secondTop) AND leaf (picking leafRefGood so lyingLeaf is NEVER admitted)!
      const repaired = cliJson([
        "run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", "director",
        "--publisher", dirPub, "--publisher", hexOf(secondPub.key),
        "--publication", hexOf(secondTop.ref), "--publication", leafRefGood, "--input", inPath,
      ], dir);
      assert.deepEqual((repaired.json.publications as { ref: string }[]).map((p) => p.ref), [hexOf(secondTop.ref), midRefGood, leafRefGood]);

      // Picking the lying publication refuses at admission (invalid-publication).
      const pickLie = cli([
        "run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", "director",
        "--publisher", dirPub, "--publication", hexOf(lyingLeaf.ref), "--input", inPath,
      ], dir);
      assert.notEqual(pickLie.status, 0);
      assert.match(pickLie.stderr, /invalid-publication/);

      // An unused --publication Ref (publishes no pin of the closure) refuses naming that Ref!
      const unusedRef = "aa".repeat(32);
      const withUnused = cli([
        "run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", `director@${revGood}`,
        "--publisher", dirPub, "--publication", unusedRef, "--input", inPath,
      ], dir);
      assert.notEqual(withUnused.status, 0);
      assert.match(withUnused.stderr, /unused-publication/);
      assert.ok(withUnused.stderr.includes(unusedRef));

      // Item 2: Withdrawn publication stops being a candidate at new head, still stands at old @rev!
      const outNeg = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: outsider.key, authored: null, lower: null, upper: null, pointers: [{ role: "negates", target: { kind: "ref", address: fromHex(leafRefGood) }, context: null }] });
      assert.equal(outNeg.ok, true);
      const outNegSig = signAssertion(outNeg.bytes, "author", outsider.seed);
      assert.equal(outNegSig.ok, true);
      const dirNegLie = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: dirKey.key, authored: null, lower: null, upper: null, pointers: [{ role: "negates", target: { kind: "ref", address: lyingLeaf.ref }, context: null }] });
      assert.equal(dirNegLie.ok, true);
      const dirNegLieSig = signAssertion(dirNegLie.bytes, "author", dirKey.seed);
      assert.equal(dirNegLieSig.ok, true);
      const sW1 = localStore(join(dir, "shared.sqlite"));
      try { assert.equal(sW1.importItems(cid, [outNeg.bytes, outNegSig.proof, dirNegLie.bytes, dirNegLieSig.proof]).ok, true); } finally { sW1.close(); }

      // Outsider withdrawal did NOT withdraw leafRefGood; director withdrawing lyingLeaf removed ambiguity so run now succeeds without --publication!
      const afterClean = cliJson(["run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", "director", "--publisher", dirPub, "--input", inPath], dir);
      assert.deepEqual((afterClean.json.result as { answer: { out: { ok: boolean }[] } }).answer.out, [{ ok: true }]);

      // Now director withdraws leafRefGood -> at head, leaf has NO standing publication; at revGood, it STILL works!
      const dirNegLeaf = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: dirKey.key, authored: null, lower: null, upper: null, pointers: [{ role: "negates", target: { kind: "ref", address: fromHex(leafRefGood) }, context: null }] });
      assert.equal(dirNegLeaf.ok, true);
      const dirNegLeafSig = signAssertion(dirNegLeaf.bytes, "author", dirKey.seed);
      assert.equal(dirNegLeafSig.ok, true);
      const sW2 = localStore(join(dir, "shared.sqlite"));
      try { assert.equal(sW2.importItems(cid, [dirNegLeaf.bytes, dirNegLeafSig.proof]).ok, true); } finally { sW2.close(); }

      const withdrawnAtHead = cli(["run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", "director", "--publisher", dirPub, "--input", inPath], dir);
      assert.notEqual(withdrawnAtHead.status, 0);
      assert.match(withdrawnAtHead.stderr, /no-publication/);
      const stillAtOldRev = cliJson(["run", "--config", labCfg, "--pin", hexOf(topEnc.pin), "--from", `director@${revGood}`, "--publisher", dirPub, "--input", inPath], dir);
      assert.deepEqual((stillAtOldRev.json.result as { answer: { out: { ok: boolean }[] } }).answer.out, [{ ok: true }]);

      // Item 8 #8: Invalid child program inside the walk (valid assertion matching impPin, invalid program bytes [0x80]).
      const badChildBytes = Uint8Array.of(0x80), badChildPin = sha256(badChildBytes);
      const parentOfBadSpec: ProgramSpec = {
        parameters: [{ name: "r", kind: "relation", type: setT }],
        imports: [{ name: "bad", pin: hexOf(badChildPin), interface: leafEnc.interface }],
        instructions: [{ name: "c", ...Op.call("bad", [{ name: "r", kind: "relation", argument: rel("r") }], [], ["out"]) }],
        outputs: [{ name: "out", type: setT, relation: rel("c", "out") }],
      };
      const parentOfBadEnc = encodeProgram(parentOfBadSpec);
      assert.equal(parentOfBadEnc.ok, true);
      const pubBadChild = signPub(badChildBytes, badChildPin, "bad-child", dirKey);
      const pubParentOfBad = signPub(parentOfBadEnc.bytes, parentOfBadEnc.pin, "parent-bad", dirKey);
      const sBad = localStore(join(dir, "shared.sqlite"));
      try { assert.equal(sBad.importItems(cid, [pubBadChild.body, pubBadChild.proof, pubParentOfBad.body, pubParentOfBad.proof]).ok, true); } finally { sBad.close(); }
      const badChildRun = cli(["run", "--config", labCfg, "--pin", hexOf(parentOfBadEnc.pin), "--from", "director", "--publisher", dirPub, "--input", inPath], dir);
      assert.notEqual(badChildRun.status, 0);
      assert.match(badChildRun.stderr, /program closure refused: invalid-encoding/);

      // Item 5 & Item 8 #1: Zero declarations message & default --authors NOT widened to every key in keys.json!
      const extraDrafts = join(dir, "extra-drafts.json");
      const rawLeafDrafts = JSON.parse(readFileSync(join(dir, "leaf-drafts.json"), "utf8")) as { author: string; pointers: { role: string; target: { kind: string; name?: string }; context: null }[] }[];
      writeJson(extraDrafts, rawLeafDrafts.map((d) => ({
        author: "extra",
        pointers: d.pointers.map((p) => p.role === "rhizomatic.program.decl" ? { ...p, target: { kind: "entity", name: hexOf(utf8("only-extra")) } } : p),
      })));
      const impExtra = cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", extraDrafts], dir);
      const pubNoAuth = cli(["publish", "--config", dirCfg, "--container", "director", "--program-id", "only-extra"], dir);
      assert.notEqual(pubNoAuth.status, 0);
      assert.match(pubNoAuth.stderr, new RegExp(`no declarations for program id "only-extra" by ${dirPub} at director@${impExtra.json.rev as number}`));
      const pubWithExtra = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "only-extra", "--authors", "extra", "--dry-run"], dir);
      assert.equal(pubWithExtra.json.pin, hexOf(leafEnc.pin));
      assert.equal(pubWithExtra.json.wouldCreate, true);

      // Item 8 #2: publish rejects config whose trust.accepted does not accept store's coverage keys.
      const badTrustCfg = writeJson(join(dir, "bad-trust.json"), {
        store: "./shared.sqlite", keys: "./director-keys.json",
        containers: { director: { source: "director", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: "11".repeat(32), observer: "22".repeat(32) }] },
      });
      const pubBadTrust = cli(["publish", "--config", badTrustCfg, "--container", "director", "--program-id", "top"], dir);
      assert.notEqual(pubBadTrust.status, 0);
      assert.match(pubBadTrust.stderr, /does not accept this store's coverage keys/);

      // Item 8 #3 & #4: input.imports refused with --pin; --from/--publisher/--publication refused with --program!
      const withImpIn = writeJson(join(dir, "with-imp.json"), { arguments: { r: [] }, slots: {}, imports: ["./x.cbor"] });
      const pinWithImp = cli(["run", "--config", labCfg, "--pin", hexOf(leafEnc.pin), "--from", "director", "--publisher", dirPub, "--input", withImpIn], dir);
      assert.notEqual(pinWithImp.status, 0);
      assert.match(pinWithImp.stderr, /input\.imports cannot be used with --pin/);
      const progWithFrom = cli(["run", "--config", labCfg, "--program", join(PROGRAMS, "census.cbor"), "--from", "director", "--input", inPath], dir);
      assert.equal(progWithFrom.status, 2);
      assert.match(progWithFrom.stderr, /require --pin/);
      const progWithPub = cli(["run", "--config", labCfg, "--program", join(PROGRAMS, "census.cbor"), "--publisher", dirPub, "--input", inPath], dir);
      assert.equal(progWithPub.status, 2);
      assert.match(progWithPub.stderr, /require --pin/);

      // Item 5: unknown-key message says lowercase; --help explains key name vs lowercase hex.
      const upperKey = cli(["run", "--config", labCfg, "--pin", hexOf(leafEnc.pin), "--from", "director", "--publisher", dirPub.toUpperCase(), "--input", inPath], dir);
      assert.notEqual(upperKey.status, 0);
      assert.match(upperKey.stderr, /lowercase/);
      const help = cli(["--help"], dir);
      assert.equal(help.status, 0);
      assert.match(help.stdout, /lowercase 64-hex/);
      assert.match(help.stdout, /your own key file/);
      assert.ok(extraKey.key.length === 32);
    });
  });

  test("unaccepted publisher, missing/forged proof, publish conflict & idempotence", () => {
    withDir((dir) => {
      const { dirCfg, labCfg, dirPub, dirKeys } = setupThreeUsers(dir);
      const inPath = writeJson(join(dir, "leaf-in.json"), { arguments: { r: [{ ok: true }] }, slots: {}, answers: ["out"] });
      const cid = { source: utf8("director"), boundary: Uint8Array.of(0x01) };
      const outsider = makeKey(), dirKey = fromHex(dirKeys.author!.public);

      // Unsigned body + co-signed-only body + outsider publication -> all ignored by published.cbor -> no-publication!
      const unsignedBody = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: dirKey, authored: 1n, lower: null, upper: null, pointers: publicationPointers(leafEnc.bytes, leafEnc.pin, utf8("u")) });
      const cosignedBody = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: dirKey, authored: 2n, lower: null, upper: null, pointers: publicationPointers(leafEnc.bytes, leafEnc.pin, utf8("c")) });
      assert.equal(unsignedBody.ok, true); assert.equal(cosignedBody.ok, true);
      const cosig = signAssertion(cosignedBody.bytes, "co-sign", outsider.seed);
      assert.equal(cosig.ok, true);
      const outPub = signPub(leafEnc.bytes, leafEnc.pin, "o", outsider);
      const store = localStore(join(dir, "shared.sqlite"));
      try { assert.equal(store.importItems(cid, [unsignedBody.bytes, cosignedBody.bytes, cosig.proof, outPub.body, outPub.proof]).ok, true); } finally { store.close(); }

      const refused = cli(["run", "--config", labCfg, "--pin", hexOf(leafEnc.pin), "--from", "director", "--publisher", dirPub, "--input", inPath], dir);
      assert.notEqual(refused.status, 0);
      assert.match(refused.stderr, /no-publication/);

      // Missing --publisher flag refuses (default accepts none).
      assert.equal(cli(["run", "--config", labCfg, "--pin", hexOf(leafEnc.pin), "--from", "director", "--input", inPath], dir).status, 2);

      // Publish idempotence across same program-id AND another program-id assembling to the same pin!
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

      const p2SamePin = cliJson(["publish", "--config", dirCfg, "--container", "director", "--program-id", "leaf-v2"], dir);
      assert.equal(p2SamePin.json.created, false);
      assert.equal(p2SamePin.json.rev, p1.json.rev);
      assert.equal(p2SamePin.json.publicationRef, p1.json.publicationRef);

      // Publish on conflicting declarations prints code, message and Refs, exits non-zero, writes nothing.
      const badDrafts = JSON.parse(readFileSync(leafDrafts1, "utf8")) as { author: string; pointers: { role: string; target: { kind: string; value?: string }; context: null }[] }[];
      const dupIns = { ...badDrafts[1]!, pointers: badDrafts[1]!.pointers.map((p) => p.role === "name" ? { ...p, target: { kind: "text", value: "f2" } } : p) };
      const dupPath = writeJson(join(dir, "conflict.json"), [dupIns]);
      const impConflict = cliJson(["import", "--config", dirCfg, "--container", "director", "--draft", dupPath], dir);
      const revBefore = impConflict.json.rev as number, conflictRef = (impConflict.json.refs as string[])[0]!;
      const pubConflict = cli(["publish", "--config", dirCfg, "--container", "director", "--program-id", "leaf-v1"], dir);
      assert.notEqual(pubConflict.status, 0);
      assert.match(pubConflict.stderr, /conflicting-order/);
      assert.match(pubConflict.stderr, /conflicting instruction order/);
      assert.ok(pubConflict.stderr.includes(conflictRef));
      const listAfter = cliJson(["list", "--config", dirCfg], dir);
      assert.equal((listAfter.json.containers as { name: string; head: number }[]).find((c) => c.name === "director")!.head, revBefore);

      // Direct lying-pin refusal check via resolvePublishedClosure.
      const lyingPin = sha256(utf8("lying-direct-pin"));
      const lyingEnc = encodeAssertion({
        generation: GENERATION, profile: PROFILE, author: dirKey, authored: null, lower: null, upper: null,
        pointers: [
          { role: PROGRAM_ROLE, target: { kind: "bytes", media: CBOR_MEDIA, contents: leafEnc.bytes }, context: null },
          { role: PIN_ROLE, target: { kind: "bytes", media: PIN_MEDIA, contents: lyingPin }, context: null },
          { role: ENTITY_ROLE, target: { kind: "entity", name: utf8("lie") }, context: null },
        ],
      });
      assert.equal(lyingEnc.ok, true);
      const lyingSig = signAssertion(lyingEnc.bytes, "author", fromHex(dirKeys.author!.seed));
      assert.equal(lyingSig.ok, true);
      const sLie = localStore(join(dir, "shared.sqlite"));
      try {
        const imp = sLie.importItems(cid, [lyingEnc.bytes, lyingSig.proof]);
        assert.equal(imp.ok, true);
        const signer = { issuer: ed25519Signer(fromHex(dirKeys.issuer!.seed)), observer: ed25519Signer(fromHex(dirKeys.observer!.seed)) };
        const trust = { authority: utf8("reader"), choice: Uint8Array.of(0x01), accepted: [{ issuer: signer.issuer.key, observer: signer.observer.key }] };
        const stood = standingPublications({ store: sLie, container: cid, revision: imp.revision, pin: lyingPin, publishers: [dirKey], signer, trust });
        assert.equal(stood.ok, true);
        assert.equal(stood.publications.length, 1);
        const res = resolvePublishedClosure(sLie, cid, imp.revision, lyingPin, [dirKey], signer, trust);
        assert.equal(res.ok, false);
        assert.equal(res.reason, "invalid-publication");
      } finally { sLie.close(); }
    });
  });
});

describe('ALG2.md "Publish and run a program"', () => {
  test("section uses separate key files, has <= 30 command lines, and executes verbatim end-to-end", () => {
    const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    const m = alg2.match(/## Publish and run a program\n[\s\S]*?(?=\n## )/);
    assert.notEqual(m, null, 'ALG2.md must contain a "## Publish and run a program" section');
    assert.match(m![0], /director-keys\.json/);
    assert.match(m![0], /lab-keys\.json/);
    const fence = m![0].match(/```sh\n([\s\S]*?)\n```/);
    assert.notEqual(fence, null, '"Publish and run a program" must contain a ```sh code block');
    const cmdLines = fence![1]!.split("\n");
    assert.ok(cmdLines.length <= 30, `"Publish and run a program" has ${cmdLines.length} lines, max 30`);

    withDir((workDir) => {
      const script = fence![1]!.replace(/WORK=\$\(mktemp -d\)/, `WORK=${JSON.stringify(workDir)}`);
      const run = spawnSync("bash", ["-euo", "pipefail", "-c", script], { cwd: ROOT, encoding: "utf8", timeout: 120_000 });
      assert.equal(run.status, 0, `ALG2.md Publish and run failed (status ${run.status})\nstderr:\n${run.stderr}\nstdout:\n${run.stdout}`);
      const pubPol = JSON.parse(readFileSync(join(workDir, "pub-pol.json"), "utf8")) as { pin: string; publicationRef: string };
      const pubOne = JSON.parse(readFileSync(join(workDir, "pub-one.json"), "utf8")) as { pin: string; rev: number; publisher: string; publicationRef: string };
      const ran = JSON.parse(readFileSync(join(workDir, "run.json"), "utf8")) as { programPin: string; from: { container: string; rev: number }; publications: { path: number[]; pin: string; ref: string }[]; result: { answer: { verdicts: { verdict: boolean }[] } } };
      const ver = JSON.parse(readFileSync(join(workDir, "ver.json"), "utf8")) as { verified: boolean; publications: { path: number[]; pin: string; ref: string }[] };
      assert.equal(ran.programPin, pubOne.pin);
      assert.equal(ran.from.container, "director");
      assert.equal(ran.from.rev, pubOne.rev);
      assert.equal(pubOne.publisher.length, 64);
      assert.deepEqual(ran.publications.map((p) => p.ref), [pubOne.publicationRef, pubPol.publicationRef]);
      assert.deepEqual(ver.publications, ran.publications);
      assert.equal(ran.result.answer.verdicts.length, 1);
      assert.equal(ran.result.answer.verdicts[0]?.verdict, true);
      assert.equal(ver.verified, true);
    });
  });
});
