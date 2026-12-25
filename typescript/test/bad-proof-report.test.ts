// Tests for reporting stored proofs skipped by the proof index when signature verification fails.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE, signAssertion, type Pointer } from "../src/assertion.ts";
import { E, Op, rel, T, type ProgramSpec } from "../src/author.ts";
import { makeRequest } from "../src/coverage.ts";
import { encodeFile } from "../src/file.ts";
import { localSigner, localStore, skippedProofs } from "../src/store.ts";
import { makeValue } from "../src/value.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const utf8 = (s: string) => new TextEncoder().encode(s);
const hex = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const sha256Hex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const shortHex = (h: string) => `${h.slice(0, 8)}…`;
const WARN_TAIL =
  "An assertion with no other valid proof by its author is treated as unsigned. "
  + "A withdrawal that rests on such a proof does not count, so what it withdrew stands.";

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhiz-bad-proof-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
function cli(args: readonly string[], cwd: string) {
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", CLI, ...args], { cwd, encoding: "utf8", timeout: 60_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
function cliJson(args: readonly string[], cwd: string) {
  const r = cli(args, cwd);
  assert.equal(r.status, 0, `expected exit 0 for ${args.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  return { json: JSON.parse(r.stdout) as Record<string, unknown>, stdout: r.stdout, stderr: r.stderr };
}
const writeJson = (p: string, data: unknown): string => { writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`); return p; };

function makeFixedWorkspace(dir: string, extraContainers: Record<string, { source: string; boundary: string }> = {}) {
  const mk = (b: number) => {
    const seed = new Uint8Array(32).fill(b);
    const signer = localSigner(seed);
    return { seed, signer, key: signer.key, entry: { seed: hex(seed), public: hex(signer.key) } };
  };
  const author = mk(0x11), issuer = mk(0x22), observer = mk(0x33);
  const keysPath = join(dir, "keys.json");
  writeFileSync(keysPath, `${JSON.stringify({ rehearsal: true, author: author.entry, issuer: issuer.entry, observer: observer.entry }, null, 2)}\n`, { mode: 0o600 });
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: hex(issuer.key), observer: hex(observer.key) }] };
  const containers = { eng: { source: "eng", boundary: "01" }, res: { source: "res", boundary: "02" }, ...extraContainers };
  const cfgPath = writeJson(join(dir, "config.json"), { store: "./store.sqlite", keys: "./keys.json", containers, trust });
  const verifyCfg = writeJson(join(dir, "verify.json"), { trust });
  return { author, issuer, observer, keysPath, trust, cfgPath, verifyCfg };
}

function mkBody(authorKey: Uint8Array, pointers: readonly Pointer[]) {
  const enc = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: authorKey, authored: null, lower: null, upper: null, pointers });
  assert.equal(enc.ok, true);
  return enc;
}
function mkProof(bodyBytes: Uint8Array, seed: Uint8Array, flipOffset?: number): Uint8Array {
  const signed = signAssertion(bodyBytes, "author", seed);
  assert.equal(signed.ok, true);
  if (flipOffset === undefined) return signed.proof;
  const tampered = new Uint8Array(signed.proof);
  tampered[tampered.length - 1 - flipOffset]! ^= 0x01;
  return tampered;
}
function importPack(dir: string, cfgPath: string, container: string, name: string, items: readonly Uint8Array[]) {
  const p = join(dir, `${name}.cbor`);
  writeFileSync(p, encodeFile(items).bytes);
  return cliJson(["import", "--config", cfgPath, "--container", container, "--file", p], dir);
}
const textPtr = (role: string, value: string): Pointer => ({ role, target: { kind: "text", value }, context: null });
const entityPtr = (role: string, text: string): Pointer => ({ role, target: { kind: "entity", name: utf8(text) }, context: null });
const negPtr = (ref: Uint8Array): Pointer => ({ role: "negates", target: { kind: "ref", address: ref }, context: null });

const warningLines = (stderr: string): string[] =>
  stderr.split("\n").filter((l) => l.startsWith("warning: ") && l.includes("did not verify"));

describe("bad stored proof reporting", () => {
  test("signed-only record run warns with container, counts, Ref and role; stdout JSON and export stay byte-identical; clean store prints nothing", () => {
    withDir((dir) => {
      const { author, cfgPath, verifyCfg } = makeFixedWorkspace(dir);

      const good = mkBody(author.key, [entityPtr("cites", "item/good"), textPtr("stance", "supports")]);
      const bad = mkBody(author.key, [entityPtr("cites", "item/bad"), textPtr("stance", "supports")]);
      const bare = mkBody(author.key, [entityPtr("cites", "item/bare"), textPtr("stance", "supports")]);

      // Container eng has: 1 valid signed assertion, 1 with a bad proof, 1 with no proof.
      importPack(dir, cfgPath, "eng", "eng-pack", [
        good.bytes, mkProof(good.bytes, author.seed),
        bad.bytes, mkProof(bad.bytes, author.seed, 0),
        bare.bytes,
      ]);
      // Container res has only valid signed + bare assertions (no bad proof).
      importPack(dir, cfgPath, "res", "res-pack", [
        good.bytes, mkProof(good.bytes, author.seed),
        bare.bytes,
      ]);

      const spec: ProgramSpec = {
        records: [{ name: "claim", from: "eng", head: "cites", signed: true, missing: true, fields: { item: ["cites", "entity"], stance: ["stance", "text"] } }],
        outputs: [
          { name: "claims", type: T.set(T.record({ item: T.entity, ref: T.ref, stance: T.text })), relation: rel("claim", "rows") },
          { name: "missing", type: T.set(T.record({ field: T.text, ref: T.ref })), relation: rel("claim_missing", "rows") },
        ],
      };
      const progCbor = join(dir, "signed.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "signed.json"), spec), "--out", progCbor], dir);

      // Run against eng (has 1 bad proof on 1 assertion).
      const expPath = join(dir, "eng.export.cbor");
      const ran = cliJson(["run", "--config", cfgPath, "--program", progCbor, "--input", writeJson(join(dir, "in-eng.json"), {
        arguments: {}, slots: { eng: ["eng"] }, answers: ["claims", "missing"], batch: true,
      }), "--export", expPath], dir);

      // Stdout JSON has no extra diagnostic keys.
      assert.deepEqual(Object.keys(ran.json).sort(), ["digest", "export", "programPin", "result", "revisions"]);
      const ans = (ran.json.result as { answer: { claims: { ref: { address: string } }[]; missing: { field: string; ref: { address: string } }[] } }).answer;
      assert.deepEqual(ans.claims.map((r) => r.ref.address), [hex(good.ref)]);
      assert.deepEqual(
        ans.missing.map((m) => [m.field, m.ref.address]).sort(),
        [["unsigned", hex(bad.ref)], ["unsigned", hex(bare.ref)]].sort(),
      );

      // Warning line names container, counts, short hex Ref and its first role.
      const warns = warningLines(ran.stderr);
      assert.equal(warns.length, 1);
      assert.equal(
        warns[0],
        `warning: 1 stored proof on 1 assertion in container "eng" did not verify and was ignored (refs: ${shortHex(hex(bad.ref))} [cites]). ${WARN_TAIL}`,
      );

      // Export verifies offline and does not carry the bad proof.
      const ver = cliJson(["verify", "--config", verifyCfg, "--file", expPath], dir);
      assert.equal(ver.json.verified, true);
      assert.equal(warningLines(ver.stderr).length, 0);

      // Clean container res prints no bad-proof warning at all.
      const clean = cliJson(["run", "--config", cfgPath, "--program", progCbor, "--input", writeJson(join(dir, "in-res.json"), {
        arguments: {}, slots: { eng: ["res"] }, answers: ["claims", "missing"], batch: true,
      })], dir);
      assert.equal(warningLines(clean.stderr).length, 0);
      assert.equal(clean.stderr.includes("warning:"), false);

      // Export bytes and stdout JSON are pinned deterministic values matching origin/alg2.
      const exportDigest = sha256Hex(readFileSync(expPath));
      assert.equal(exportDigest, "eb809312ac07241140c47271df874714f382f9895a23d4865d2e449866412538");
      const ranNoExport = cliJson(["run", "--config", cfgPath, "--program", progCbor, "--input", join(dir, "in-eng.json")], dir);
      assert.deepEqual(Object.keys(ranNoExport.json).sort(), ["digest", "programPin", "result", "revisions"]);
      assert.equal(sha256Hex(utf8(ranNoExport.stdout)), "5331e88102bf6eb3f0f774b02820171205680295c2f28d37960f964dadfd5ef6");
      assert.equal(ranNoExport.json.digest, ran.json.digest);
      assert.equal(ran.json.export && (ran.json.export as { digest: string }).digest, exportDigest);
    });
  });

  test("withdrawal with bad proof warns on run, list --count, list --dump, import --draft, and import --draft --sync --dry-run with [negates]", () => {
    withDir((dir) => {
      const { author, cfgPath } = makeFixedWorkspace(dir);
      const claim = mkBody(author.key, [entityPtr("cites", "item/x"), textPtr("stance", "supports")]);
      const neg = mkBody(author.key, [negPtr(claim.ref)]);
      const negRefHex = hex(neg.ref);
      // X has a valid author proof; N (same-author negates X) has a 1-bit-flipped signature in S.
      importPack(dir, cfgPath, "eng", "neg-bad", [
        claim.bytes, mkProof(claim.bytes, author.seed),
        neg.bytes, mkProof(neg.bytes, author.seed, 0),
      ]);

      const expectNegWarn = (stderr: string, label: string) => {
        const warns = warningLines(stderr);
        assert.equal(warns.length, 1, `${label}: expected 1 warning, got stderr:\n${stderr}`);
        assert.equal(
          warns[0],
          `warning: 1 stored proof on 1 assertion in container "eng" did not verify and was ignored (refs: ${shortHex(negRefHex)} [negates]). ${WARN_TAIL}`,
          label,
        );
      };

      // 1. run (even an unsigned record checks standing on negates and reads its proof).
      const spec: ProgramSpec = {
        records: [{ name: "claim", from: "eng", head: "cites", fields: { item: ["cites", "entity"], stance: ["stance", "text"] } }],
        outputs: [{ name: "claims", type: T.set(T.record({ item: T.entity, ref: T.ref, stance: T.text })), relation: rel("claim", "rows") }],
      };
      const progCbor = join(dir, "rec.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "rec.json"), spec), "--out", progCbor], dir);
      const ran = cliJson(["run", "--config", cfgPath, "--program", progCbor, "--input", writeJson(join(dir, "in.json"), {
        arguments: {}, slots: { eng: ["eng"] }, answers: ["claims"], batch: true,
      })], dir);
      // Claim still stands because N's proof did not verify.
      assert.equal(((ran.json.result as { answer: { claims: unknown[] } }).answer.claims).length, 1);
      expectNegWarn(ran.stderr, "run");

      // 2. list --count
      const cnt = cliJson(["list", "--config", cfgPath, "--container", "eng", "--count"], dir);
      assert.equal(cnt.json.standing, 2);
      assert.equal(cnt.json.withdrawn, 0);
      expectNegWarn(cnt.stderr, "list --count");

      // 3. list --dump
      const dmp = cliJson(["list", "--config", cfgPath, "--container", "eng", "--dump"], dir);
      assert.equal((dmp.json as unknown as unknown[]).length, 1);
      expectNegWarn(dmp.stderr, "list --dump");

      // 4. import --draft --sync --dry-run
      const draftPath = writeJson(join(dir, "draft.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "item/x" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }] },
      ]);
      const syncDry = cliJson(["import", "--config", cfgPath, "--container", "eng", "--draft", draftPath, "--sync", "--dry-run"], dir);
      expectNegWarn(syncDry.stderr, "import --draft --sync --dry-run");

      // 5. import --draft (plain withdrawn-match check)
      const plainImp = cliJson(["import", "--config", cfgPath, "--container", "eng", "--draft", draftPath], dir);
      expectNegWarn(plainImp.stderr, "import --draft");
    });
  });

  test("one good proof plus one bad proof on the same assertion still gives a row and warns accurately", () => {
    withDir((dir) => {
      const { author, cfgPath } = makeFixedWorkspace(dir);
      const both = mkBody(author.key, [entityPtr("cites", "item/both"), textPtr("stance", "supports")]);
      importPack(dir, cfgPath, "eng", "both", [
        both.bytes, mkProof(both.bytes, author.seed), mkProof(both.bytes, author.seed, 0),
      ]);
      const spec: ProgramSpec = {
        records: [{ name: "claim", from: "eng", head: "cites", signed: true, fields: { item: ["cites", "entity"], stance: ["stance", "text"] } }],
        outputs: [{ name: "claims", type: T.set(T.record({ item: T.entity, ref: T.ref, stance: T.text })), relation: rel("claim", "rows") }],
      };
      const progCbor = join(dir, "signed.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "signed.json"), spec), "--out", progCbor], dir);
      const ran = cliJson(["run", "--config", cfgPath, "--program", progCbor, "--input", writeJson(join(dir, "in.json"), {
        arguments: {}, slots: { eng: ["eng"] }, answers: ["claims"], batch: true,
      })], dir);
      const claims = (ran.json.result as { answer: { claims: { ref: { address: string } }[] } }).answer.claims;
      assert.deepEqual(claims.map((c) => c.ref.address), [hex(both.ref)]);
      const warns = warningLines(ran.stderr);
      assert.equal(warns.length, 1);
      assert.equal(warns[0]!.includes("gives no row"), false);
      assert.equal(
        warns[0],
        `warning: 1 stored proof on 1 assertion in container "eng" did not verify and was ignored (refs: ${shortHex(hex(both.ref))} [cites]). ${WARN_TAIL}`,
      );
    });
  });

  test("same bad proof read twice in one run is counted once; multiple bad proofs on one assertion and >5 Refs truncation", () => {
    withDir((dir) => {
      const { author, cfgPath } = makeFixedWorkspace(dir);
      // Create 7 assertions: #0 has TWO distinct bad proofs + 1 valid proof (so pins+answer BOTH query it); #1..#6 each have 1 bad proof.
      const bodies = Array.from({ length: 7 }, (_, i) => mkBody(author.key, [entityPtr("cites", `item/${i}`), textPtr("stance", "supports")]));
      const items: Uint8Array[] = [];
      for (let i = 0; i < bodies.length; i += 1) {
        items.push(bodies[i]!.bytes);
        if (i === 0) {
          items.push(mkProof(bodies[0]!.bytes, author.seed)); // valid proof -> answer() re-queries proof index after pins()
          items.push(mkProof(bodies[0]!.bytes, author.seed, 0));
          items.push(mkProof(bodies[0]!.bytes, author.seed, 1));
        } else {
          items.push(mkProof(bodies[i]!.bytes, author.seed, 0));
        }
      }
      importPack(dir, cfgPath, "eng", "many", items);

      // Program reads the proof index TWICE for every assertion in eng (two separate read instructions on the same slot).
      const refRec = T.record({ ref: T.ref });
      const prog: ProgramSpec = {
        slots: [{ name: "s", mode: "batch" }],
        instructions: [
          { name: "all_a", ...Op.read("s", "all", rel("k0")) },
          { name: "refs", ...Op.project(rel("all_a", "rows"), E.record({ ref: E.field(E.field(E.row, "value"), "ref") })) },
          { name: "p1", ...Op.read("s", "proof", rel("refs", "rows")) },
          { name: "p2", ...Op.read("s", "proof", rel("refs", "rows")) },
          { name: "u", ...Op.union(rel("p1", "rows"), rel("p2", "rows")) },
        ],
        parameters: [{ name: "k0", kind: "relation", type: T.set(T.record()) }],
        outputs: [{
          name: "out",
          type: T.set(T.record({ key: refRec, value: T.record({ proof: T.bytes, ref: T.ref, signer: T.key }) })),
          relation: rel("u", "rows"),
        }],
      };
      const progCbor = join(dir, "twice.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "twice.json"), prog), "--out", progCbor], dir);
      const ran = cliJson(["run", "--config", cfgPath, "--program", progCbor, "--input", writeJson(join(dir, "in.json"), {
        arguments: { k0: [{}] }, slots: { s: ["eng"] }, answers: ["out"], batch: true,
      })], dir);

      // 8 distinct bad proofs (2 on bodies[0] + 6 on bodies[1..6]) across 7 distinct assertions, counted once each despite repeated reads.
      const sortedRefs = bodies.map((b) => hex(b.ref)).sort();
      const firstFive = sortedRefs.slice(0, 5).map((r) => `${shortHex(r)} [cites]`).join(", ");
      const warns = warningLines(ran.stderr);
      assert.equal(warns.length, 1);
      assert.equal(
        warns[0],
        `warning: 8 stored proofs on 7 assertions in container "eng" did not verify and were ignored (refs: ${firstFive}, +2 more). ${WARN_TAIL}`,
      );
      // Refs 6 and 7 are not shown.
      assert.equal(warns[0]!.includes(shortHex(sortedRefs[5]!)), false);
      assert.equal(warns[0]!.includes(shortHex(sortedRefs[6]!)), false);

      // Also verify direct Store handle counts once across repeated store.query calls.
      const store = localStore(join(dir, "store.sqlite"));
      try {
        const cid = { source: utf8("eng"), boundary: Uint8Array.of(1) };
        const head = store.head(cid)!;
        const kv = makeValue(refRec, [["ref", { kind: "ref", address: bodies[0]!.ref }]]);
        assert.equal(kv.ok, true);
        const req = makeRequest({
          generation: GENERATION, profile: PROFILE, source: cid.source, revision: head.revision, boundary: cid.boundary,
          cutoffs: [], at: null, index: "proof", key: kv.value,
        });
        assert.equal(req.ok, true);
        store.query([req.request]);
        store.query([req.request]);
        store.query([req.request], { includeBodies: true });
        const sk = skippedProofs(store);
        assert.equal(sk.length, 1);
        assert.equal(sk[0]!.proofs.length, 2);
        assert.deepEqual(sk[0]!.refs, [[hex(bodies[0]!.ref), "cites"]]);
      } finally { store.close(); }
    });
  });

  test("two containers (including escaped container name and escaped role) each report their own counts and Refs", () => {
    withDir((dir) => {
      const weirdName = 'lab"2\n';
      const weirdRole = 'cites"x\n';
      const { author, cfgPath } = makeFixedWorkspace(dir, { [weirdName]: { source: "weird", boundary: "03" } });
      const b1 = mkBody(author.key, [entityPtr("cites", "item/a"), textPtr("stance", "supports")]);
      const b2 = mkBody(author.key, [entityPtr("cites", "item/b"), textPtr("stance", "supports")]);
      const b3 = mkBody(author.key, [entityPtr(weirdRole, "item/c"), textPtr("stance", "supports")]);

      // eng: 2 bad proofs on 2 assertions; weirdName: 2 bad proofs on 1 assertion with escaped role.
      importPack(dir, cfgPath, "eng", "c1", [
        b1.bytes, mkProof(b1.bytes, author.seed, 0),
        b2.bytes, mkProof(b2.bytes, author.seed, 0),
      ]);
      importPack(dir, cfgPath, weirdName, "c2", [
        b3.bytes, mkProof(b3.bytes, author.seed, 0), mkProof(b3.bytes, author.seed, 1),
      ]);

      const refRec = T.record({ ref: T.ref });
      const prog: ProgramSpec = {
        slots: [{ name: "both", mode: "batch" }],
        parameters: [{ name: "k0", kind: "relation", type: T.set(T.record()) }],
        instructions: [
          { name: "all_a", ...Op.read("both", "all", rel("k0")) },
          { name: "refs", ...Op.project(rel("all_a", "rows"), E.record({ ref: E.field(E.field(E.row, "value"), "ref") })) },
          { name: "p", ...Op.read("both", "proof", rel("refs", "rows")) },
        ],
        outputs: [{
          name: "out",
          type: T.set(T.record({ key: refRec, value: T.record({ proof: T.bytes, ref: T.ref, signer: T.key }) })),
          relation: rel("p", "rows"),
        }],
      };
      const progCbor = join(dir, "two.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "two.json"), prog), "--out", progCbor], dir);
      const ran = cliJson(["run", "--config", cfgPath, "--program", progCbor, "--input", writeJson(join(dir, "in.json"), {
        arguments: { k0: [{}] }, slots: { both: ["eng", weirdName] }, answers: ["out"], batch: true,
      })], dir);

      const warns = warningLines(ran.stderr);
      assert.equal(warns.length, 2);
      const engRefs = [hex(b1.ref), hex(b2.ref)].sort().map((r) => `${shortHex(r)} [cites]`).join(", ");
      assert.equal(
        warns[0],
        `warning: 2 stored proofs on 2 assertions in container "eng" did not verify and were ignored (refs: ${engRefs}). ${WARN_TAIL}`,
      );
      assert.equal(
        warns[1],
        `warning: 2 stored proofs on 1 assertion in container "lab\\"2\\u000a" did not verify and were ignored `
        + `(refs: ${shortHex(hex(b3.ref))} [cites\\"x\\u000a]). ${WARN_TAIL}`,
      );
    });
  });

  test("publish, author --against, and run --pin warn on both success and refusal (including failure after --from lookup)", () => {
    withDir((dir) => {
      const { author, cfgPath } = makeFixedWorkspace(dir);
      const v1: ProgramSpec = {
        records: [{ name: "claim", from: "eng", head: "cites", signed: true, fields: { item: ["cites", "entity"], stance: ["stance", "text"] } }],
        outputs: [{ name: "claims", type: T.set(T.record({ item: T.entity, ref: T.ref, stance: T.text })), relation: rel("claim", "rows") }],
      };
      const v2: ProgramSpec = {
        records: [{ name: "claim", from: "eng", head: "cites", signed: true, missing: true, fields: { item: ["cites", "entity"], stance: ["stance", "text"] } }],
        outputs: [{ name: "claims", type: T.set(T.record({ item: T.entity, ref: T.ref, stance: T.text })), relation: rel("claim", "rows") }],
      };
      const v1Path = writeJson(join(dir, "v1.json"), v1);
      const v2Path = writeJson(join(dir, "v2.json"), v2);
      const draftsPath = join(dir, "v1.drafts.json");
      cliJson(["author", "--spec", v1Path, "--drafts", draftsPath, "--program-id", "claims"], dir);

      // Import valid program declarations into container res, then add an extra BAD proof on the first declaration.
      const imp = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", draftsPath], dir);
      const firstDeclRef = (imp.json.refs as string[])[0]!;
      const db = new DatabaseSync(join(dir, "store.sqlite"));
      const row = db.prepare("SELECT bytes FROM bodies WHERE ref = ?").get(Buffer.from(firstDeclRef, "hex")) as { bytes: Uint8Array };
      db.close();
      importPack(dir, cfgPath, "res", "bad-decl-proof", [mkProof(new Uint8Array(row.bytes), author.seed, 0)]);

      // 1. publish succeeds and warns once.
      const pub = cliJson(["publish", "--config", cfgPath, "--container", "res", "--program-id", "claims"], dir);
      const pubWarns = warningLines(pub.stderr);
      assert.equal(pubWarns.length, 1);
      assert.match(pubWarns[0]!, new RegExp(`1 stored proof on 1 assertion in container "res" did not verify and was ignored \\(refs: ${shortHex(firstDeclRef)} \\[`));

      // 2. author --against succeeds and warns.
      const rev = cliJson(["author", "--spec", v2Path, "--program-id", "claims", "--against", "res", "--config", cfgPath, "--drafts", join(dir, "patch.json")], dir);
      assert.equal(warningLines(rev.stderr).length, 1);

      // 3. Add a bad proof on the publication assertion itself; run --pin succeeds and warns.
      const pubRef = pub.json.publicationRef as string;
      const db2 = new DatabaseSync(join(dir, "store.sqlite"));
      const pubRow = db2.prepare("SELECT bytes FROM bodies WHERE ref = ?").get(Buffer.from(pubRef, "hex")) as { bytes: Uint8Array };
      db2.close();
      importPack(dir, cfgPath, "res", "bad-pub-proof", [mkProof(new Uint8Array(pubRow.bytes), author.seed, 0)]);
      const good = mkBody(author.key, [entityPtr("cites", "item/ok"), textPtr("stance", "supports")]);
      importPack(dir, cfgPath, "res", "data", [good.bytes, mkProof(good.bytes, author.seed)]);

      const pinRun = cliJson([
        "run", "--config", cfgPath, "--pin", String(pub.json.pin), "--from", "res", "--publisher", hex(author.key),
        "--input", writeJson(join(dir, "pin-in.json"), { arguments: {}, slots: { eng: ["res"] }, answers: ["claims"], batch: true }),
      ], dir);
      const pinWarns = warningLines(pinRun.stderr);
      assert.equal(pinWarns.length, 1);
      assert.match(pinWarns[0]!, new RegExp(`1 stored proof on 1 assertion in container "res" did not verify and was ignored \\(refs: ${shortHex(pubRef)} \\[rhizomatic\\.program\\]\\)`));

      // 4. Failure BETWEEN --from lookup and main run (unknown slot in --input) still prints the warning from --from!
      const midFail = cli([
        "run", "--config", cfgPath, "--pin", String(pub.json.pin), "--from", "res", "--publisher", hex(author.key),
        "--input", writeJson(join(dir, "bad-in.json"), { arguments: {}, slots: { nonexistent: ["res"] }, answers: ["claims"], batch: true }),
      ], dir);
      assert.notEqual(midFail.status, 0);
      assert.equal(warningLines(midFail.stderr).length, 1);
      assert.match(warningLines(midFail.stderr)[0]!, new RegExp(`${shortHex(pubRef)} \\[rhizomatic\\.program\\]`));

      // 5. REFUSED gather (publish and author --against) when the ONLY proof on a declaration is bad -> still warns!
      const badDeclBytes = new Uint8Array(row.bytes);
      importPack(dir, cfgPath, "eng", "only-bad-decl", [badDeclBytes, mkProof(badDeclBytes, author.seed, 0)]);
      const refPub = cli(["publish", "--config", cfgPath, "--container", "eng", "--program-id", "claims"], dir);
      assert.notEqual(refPub.status, 0);
      assert.equal(warningLines(refPub.stderr).length, 1);
      assert.match(warningLines(refPub.stderr)[0]!, new RegExp(`container "eng".*${shortHex(firstDeclRef)} \\[rhizomatic\\.program\\.decl\\]`));

      const refAuthor = cli([
        "author", "--spec", v2Path, "--program-id", "claims", "--against", "eng", "--config", cfgPath, "--drafts", join(dir, "nope.json"),
      ], dir);
      assert.notEqual(refAuthor.status, 0);
      assert.equal(warningLines(refAuthor.stderr).length, 1);
      assert.match(warningLines(refAuthor.stderr)[0]!, new RegExp(`container "eng".*${shortHex(firstDeclRef)} \\[rhizomatic\\.program\\.decl\\]`));

      // 6. REFUSED publication resolution (run --from) when the ONLY proof on the publication is bad -> still warns!
      const progCbor = join(dir, "pub-only-bad.cbor");
      const authored = cliJson(["author", "--spec", v1Path, "--out", progCbor], dir);
      const pinBytes = Buffer.from(String(authored.json.pin), "hex");
      const badPub = mkBody(author.key, [
        { role: "rhizomatic.program", target: { kind: "bytes", media: "application/cbor", contents: new Uint8Array(readFileSync(progCbor)) }, context: null },
        { role: "rhizomatic.program.pin", target: { kind: "bytes", media: "application/octet-stream", contents: new Uint8Array(pinBytes) }, context: null },
        entityPtr("rhizomatic.program.entity", "broken-pub"),
      ]);
      importPack(dir, cfgPath, "eng", "only-bad-pub", [badPub.bytes, mkProof(badPub.bytes, author.seed, 0)]);
      const refRun = cli([
        "run", "--config", cfgPath, "--pin", String(authored.json.pin), "--from", "eng", "--publisher", hex(author.key),
        "--input", writeJson(join(dir, "ref-in.json"), { arguments: {}, slots: { eng: ["eng"] }, answers: ["claims"], batch: true }),
      ], dir);
      assert.notEqual(refRun.status, 0);
      assert.equal(warningLines(refRun.stderr).length, 1);
      assert.match(warningLines(refRun.stderr)[0]!, new RegExp(`container "eng".*${shortHex(hex(badPub.ref))} \\[rhizomatic\\.program\\]`));
    });
  });

  test("hash-corrupt proof stops run as corrupt; cli.ts opens store only through openStore; docs and run --help match", () => {
    withDir((dir) => {
      const { author, cfgPath } = makeFixedWorkspace(dir);
      const b = mkBody(author.key, [entityPtr("cites", "item/corrupt"), textPtr("stance", "supports")]);
      importPack(dir, cfgPath, "eng", "valid", [b.bytes, mkProof(b.bytes, author.seed)]);

      // Corrupt proof bytes directly in SQLite without updating proof_hash.
      const db = new DatabaseSync(join(dir, "store.sqlite"));
      const pRow = db.prepare("SELECT id, bytes FROM proofs").get() as { id: number; bytes: Uint8Array };
      const flipped = new Uint8Array(pRow.bytes);
      flipped[flipped.length - 1]! ^= 0xff;
      db.prepare("UPDATE proofs SET bytes = ? WHERE id = ?").run(flipped, pRow.id);
      db.close();

      const spec: ProgramSpec = {
        records: [{ name: "claim", from: "eng", head: "cites", signed: true, fields: { item: ["cites", "entity"], stance: ["stance", "text"] } }],
        outputs: [{ name: "claims", type: T.set(T.record({ item: T.entity, ref: T.ref, stance: T.text })), relation: rel("claim", "rows") }],
      };
      const progCbor = join(dir, "corrupt.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "corrupt.json"), spec), "--out", progCbor], dir);
      const res = cli(["run", "--config", cfgPath, "--program", progCbor, "--input", writeJson(join(dir, "in.json"), {
        arguments: {}, slots: { eng: ["eng"] }, answers: ["claims"], batch: true,
      })], dir);
      assert.notEqual(res.status, 0);
      assert.match(res.stderr, /stored proof hash mismatch/);
      assert.equal(warningLines(res.stderr).length, 0);

      // Structural guard: cli.ts calls localStore( only once (inside openStore) so every store-reading command warns automatically.
      const cliSrc = readFileSync(CLI, "utf8");
      assert.equal((cliSrc.match(/\blocalStore\(/g) ?? []).length, 1);

      // Docs check: run --help and ALG2.md.
      const help = cli(["run", "--help"], dir);
      assert.equal(help.status, 0);
      assert.match(help.stdout, /stored proof whose signature does not verify is ignored by the proof index/);
      assert.match(help.stdout, /withdrawal resting on such a proof does not count/);
      assert.match(help.stdout, /<name>_missing, which today cannot tell no proof from a proof that did not verify/);

      const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
      assert.match(alg2, /stored proof whose signature does not verify is ignored by the `proof` index/);
      assert.match(alg2, /withdrawal resting on such a proof does not count, so what it withdrew stands/);
      assert.match(alg2, /<name>_missing`, which today cannot tell no proof from a proof that did not verify/);
    });
  });
});
