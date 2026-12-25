// Tests for trial repairs: record missing rows, coverage diagnostics, entity text spelling, import role allowlist, compare options/additions, and CLI help/docs.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE } from "../src/assertion.ts";
import { authorReference, E, encodeProgram, expandProgram, Op, parseTarget, parseValue, rel, T, type ProgramSpec } from "../src/author.ts";
import { makeRequest } from "../src/coverage.ts";
import { formatTyped } from "../src/cli/offline.ts";
import { clearEd25519Cache, ed25519Predicate, ed25519Signer } from "../src/internal/ed25519.ts";
import { revisionDigest } from "../src/internal/store/keys.ts";
import { localStore } from "../src/store.ts";
import { makeValue } from "../src/value.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const utf8 = (s: string) => new TextEncoder().encode(s);
const hex = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhiz-repairs-"));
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

function initWorkspace(dir: string) {
  const keysPath = join(dir, "keys.json");
  const { json: keyOut } = cliJson(["keys", "--out", keysPath], dir);
  const pub = keyOut.publicKeys as { author: string; issuer: string; observer: string };
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] };
  const cfgPath = writeJson(join(dir, "config.json"), {
    store: "./lab.sqlite", keys: "./keys.json",
    containers: { res: { source: "res", boundary: "01" }, dir: { source: "dir", boundary: "02" } },
    trust,
  });
  const verifyCfg = writeJson(join(dir, "verify.json"), { trust });
  return { keysPath, pub, trust, cfgPath, verifyCfg };
}

describe("A: cache safety (32-octet key cache, no cached revision misses)", () => {
  test("key cache uses all 32 octets: warming with A refuses A's signature under -A (flipped sign bit in octet 31)", () => {
    clearEd25519Cache();
    const signer = ed25519Signer(new Uint8Array(32).fill(0x5a));
    const msg = utf8("key-cache-32-octets");
    const sig = signer.sign(msg);
    assert.equal(ed25519Predicate(signer.key, msg, sig), true);
    const negA = new Uint8Array(signer.key);
    negA[31] = negA[31]! ^ 0x80;
    assert.equal(ed25519Predicate(negA, msg, sig), false);
  });

  test("store revision cache does not cache misses across handles", () => {
    withDir((dir) => {
      const dbPath = join(dir, "rev-cache.sqlite");
      const cid = { source: utf8("lab"), boundary: Uint8Array.of(1) };
      const signer = ed25519Signer(new Uint8Array(32).fill(0x19));
      const enc = encodeAssertion({
        generation: GENERATION, profile: PROFILE, author: signer.key, authored: null, lower: null, upper: null,
        pointers: [{ role: "note", target: { kind: "text", value: "fresh" }, context: null }],
      });
      assert.ok(enc.ok);
      const rev1 = revisionDigest(cid, [enc.ref], []);
      const keyVal = makeValue(T.record({ ref: T.ref }), [["ref", { kind: "ref", address: enc.ref }]]);
      assert.ok(keyVal.ok);
      const req = makeRequest({
        generation: GENERATION, profile: PROFILE, source: cid.source, revision: rev1, boundary: cid.boundary,
        cutoffs: [], at: null, index: "body", key: keyVal.value,
      });
      assert.ok(req.ok);

      const s1 = localStore(dbPath), s2 = localStore(dbPath);
      try {
        assert.equal(s1.query([req.request])[0]?.kind, "missing");
        const imp = s2.importItems(cid, [enc.bytes]);
        assert.ok(imp.ok && Buffer.compare(imp.revision, rev1) === 0);
        assert.equal(s1.query([req.request])[0]?.kind, "complete");
      } finally { s1.close(); s2.close(); }
    });
  });
});

describe("B: record missing rows", () => {
  test("missing field, wrong kind, complete, withdrawn, two missing fields, 0-field, 1-field, collisions, and byte-identical without flag", () => {
    withDir((dir) => {
      const { cfgPath } = initWorkspace(dir);
      const imp = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d1.json"), [
        // 0: complete
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e001" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }, { role: "reason", target: { kind: "text", value: "ok" }, context: null }] },
        // 1: missing reason
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e002" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }] },
        // 2: wrong kind for stance (number instead of text)
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e003" }, context: null }, { role: "stance", target: { kind: "number", numerator: 1, denominator: 1 }, context: null }, { role: "reason", target: { kind: "text", value: "ok" }, context: null }] },
        // 3: two missing fields (stance absent, reason wrong kind)
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e004" }, context: null }, { role: "reason", target: { kind: "bool", value: true }, context: null }] },
        // 4: missing reason, will be withdrawn
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e005" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }] },
        // 5: different head role (must not appear)
        { author: "author", pointers: [{ role: "other", target: { kind: "text", value: "x" }, context: null }] },
      ])], dir);
      const refs = imp.json.refs as string[];
      cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d2.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: refs[4]! }, context: null }] },
      ])], dir);

      const spec: ProgramSpec = {
        records: [{
          name: "finding", from: "res", head: "cites", missing: true,
          fields: { experiment: ["cites", "entity"], stance: ["stance", "text"], reason: ["reason", "text"] },
        }],
        outputs: [
          { name: "findings", type: T.set(T.record({ experiment: T.entity, reason: T.text, ref: T.ref, stance: T.text })), relation: rel("finding", "rows") },
          { name: "missing", type: T.set(T.record({ field: T.text, ref: T.ref })), relation: rel("finding_missing", "rows") },
        ],
      };
      const cbor = join(dir, "m.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "m.json"), spec), "--out", cbor], dir);
      const ran = cliJson(["run", "--config", cfgPath, "--program", cbor, "--input", writeJson(join(dir, "in.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["findings", "missing"], batch: true,
      })], dir);
      const refObj = (address: string) => ({ kind: "ref", address });
      const ans = (ran.json.result as { answer: { findings: { ref: { kind: string; address: string } }[]; missing: { field: string; ref: { kind: string; address: string } }[] } }).answer;
      assert.deepEqual(ans.findings.map((r) => r.ref), [refObj(refs[0]!)]);
      const expectedMissing = [
        { field: "reason", ref: refObj(refs[1]!) },
        { field: "stance", ref: refObj(refs[2]!) },
        { field: "reason", ref: refObj(refs[3]!) },
        { field: "stance", ref: refObj(refs[3]!) },
      ].sort((a, b) => a.field.localeCompare(b.field) || a.ref.address.localeCompare(b.ref.address));
      const gotMissing = [...ans.missing].sort((a, b) => a.field.localeCompare(b.field) || a.ref.address.localeCompare(b.ref.address));
      assert.deepEqual(gotMissing, expectedMissing);

      // 0-field and 1-field records with missing: true encode and run.
      const zeroCbor = join(dir, "z.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "z.json"), {
        records: [{ name: "z", from: "res", head: "cites", missing: true, fields: {} }],
        outputs: [{ name: "miss", type: T.set(T.record({ field: T.text, ref: T.ref })), relation: rel("z_missing", "rows") }],
      }), "--out", zeroCbor], dir);
      const ranZ = cliJson(["run", "--config", cfgPath, "--program", zeroCbor, "--input", writeJson(join(dir, "inz.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["miss"], batch: true,
      })], dir);
      assert.deepEqual((ranZ.json.result as { answer: { miss: unknown[] } }).answer.miss, []);

      const oneCbor = join(dir, "one.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "one.json"), {
        records: [{ name: "o", from: "res", head: "cites", missing: true, fields: { stance: ["stance", "text"] } }],
        outputs: [{ name: "miss", type: T.set(T.record({ field: T.text, ref: T.ref })), relation: rel("o_missing", "rows") }],
      }), "--out", oneCbor], dir);
      const ranO = cliJson(["run", "--config", cfgPath, "--program", oneCbor, "--input", writeJson(join(dir, "ino.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["miss"], batch: true,
      })], dir);
      assert.deepEqual(
        ((ranO.json.result as { answer: { miss: { field: string; ref: { kind: string; address: string } }[] } }).answer.miss).sort((a, b) => a.ref.address.localeCompare(b.ref.address)),
        [{ field: "stance", ref: refObj(refs[2]!) }, { field: "stance", ref: refObj(refs[3]!) }].sort((a, b) => a.ref.address.localeCompare(b.ref.address)),
      );
    });

    // Without missing: true (omitted or false), expansion is byte-identical.
    const baseSpec: ProgramSpec = {
      records: [{ name: "result", from: "lab", head: "experiment", header: ["author"], fields: { experiment: ["experiment", "entity"], metric: ["metric", "text"], value: ["value", "number"] } }],
      outputs: [{ name: "results", type: T.set(T.record({ author: T.key, experiment: T.entity, metric: T.text, ref: T.ref, value: T.number })), relation: rel("result", "rows") }],
    };
    const falseSpec: ProgramSpec = { ...baseSpec, records: [{ ...baseSpec.records![0]!, missing: false }] };
    const e1 = encodeProgram(baseSpec), e2 = encodeProgram(falseSpec);
    assert.ok(e1.ok && e2.ok);
    assert.equal(Buffer.compare(e1.bytes, e2.bytes), 0);

    // Collision checks and validation.
    for (const [label, bad, pat] of [
      ["non-boolean missing", { records: [{ name: "r", from: "res", head: "h", missing: "yes", fields: {} }], outputs: [] }, /records\[0\]\.missing: must be a boolean/],
      ["collides with r_missing", { records: [{ name: "r", from: "res", head: "h", missing: true, fields: {} }], instructions: [{ name: "r_missing", op: "values", type: T.record(), rows: [] }], outputs: [] }, /r_missing/],
      ["field a collides with a_a under missing", { records: [{ name: "r", from: "res", head: "h", missing: true, fields: { a: ["r1", "text"], a_a: ["r2", "text"] } }], outputs: [] }, /r_m_a_a/],
    ] as const) {
      const r = expandProgram(bad);
      assert.equal(r.ok, false, label);
      assert.match(r.reason, pat, label);
    }
    const ref = authorReference();
    assert.match(ref.records.reservedNames, /<name>_missing/);
    assert.ok("missing" in ref.records.entry);
  });
});

describe("C: coverage refusal names every silent accepted issuer", () => {
  test("publish and run with three trust.accepted pairs (two silent) name both unvouched issuers with full 64-hex keys", () => {
    withDir((dir) => {
      const { keysPath, pub } = initWorkspace(dir);
      const otherKeys1 = join(dir, "other1-keys.json"), otherKeys2 = join(dir, "other2-keys.json");
      const otherPub1 = cliJson(["keys", "--out", otherKeys1], dir).json.publicKeys as { issuer: string; observer: string };
      const otherPub2 = cliJson(["keys", "--out", otherKeys2], dir).json.publicKeys as { issuer: string; observer: string };
      const threeTrust = {
        authority: "reader", choice: "01",
        accepted: [
          { issuer: pub.issuer, observer: pub.observer },
          { issuer: otherPub1.issuer, observer: otherPub1.observer },
          { issuer: otherPub2.issuer, observer: otherPub2.observer },
        ],
      };
      const cfgThree = writeJson(join(dir, "cfg-three.json"), {
        store: "./lab.sqlite", keys: keysPath,
        containers: { res: { source: "res", boundary: "01" }, dir: { source: "dir", boundary: "02" } },
        trust: threeTrust,
      });
      const cfgOne = writeJson(join(dir, "cfg-one.json"), {
        store: "./lab.sqlite", keys: keysPath,
        containers: { res: { source: "res", boundary: "01" }, dir: { source: "dir", boundary: "02" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] },
      });

      const spec: ProgramSpec = {
        records: [{ name: "note", from: "res", head: "note", fields: { body: ["note", "text"] } }],
        outputs: [{ name: "notes", type: T.set(T.record({ body: T.text, ref: T.ref })), relation: rel("note", "rows") }],
      };
      const specPath = writeJson(join(dir, "p.json"), spec);
      const draftsPath = join(dir, "p.drafts.json"), cborPath = join(dir, "p.cbor");
      cliJson(["author", "--spec", specPath, "--drafts", draftsPath, "--program-id", "notes"], dir);
      cliJson(["author", "--spec", specPath, "--out", cborPath], dir);
      cliJson(["import", "--config", cfgOne, "--container", "dir", "--draft", draftsPath], dir);
      cliJson(["import", "--config", cfgOne, "--container", "res", "--draft", writeJson(join(dir, "r.json"), [
        { author: "author", pointers: [{ role: "note", target: { kind: "text", value: "hi" }, context: null }] },
      ])], dir);
      const pubRes = cliJson(["publish", "--config", cfgOne, "--container", "dir", "--program-id", "notes"], dir);

      const checkBoth = (stderr: string) => {
        assert.ok(stderr.includes(otherPub1.issuer), `missing full 64-hex issuer 1 in: ${stderr}`);
        assert.ok(stderr.includes(otherPub2.issuer), `missing full 64-hex issuer 2 in: ${stderr}`);
        assert.match(stderr, /every accepted pair in trust\.accepted must vouch/);
      };
      const badPub = cli(["publish", "--config", cfgThree, "--container", "dir", "--program-id", "notes"], dir);
      assert.notEqual(badPub.status, 0); checkBoth(badPub.stderr);

      const inPath = writeJson(join(dir, "in.json"), { arguments: {}, slots: { res: ["res"] }, answers: ["notes"], batch: true });
      const badRunProg = cli(["run", "--config", cfgThree, "--program", cborPath, "--input", inPath], dir);
      assert.notEqual(badRunProg.status, 0); checkBoth(badRunProg.stderr);

      const badRunPin = cli(["run", "--config", cfgThree, "--pin", String(pubRes.json.pin), "--from", "dir", "--publisher", pub.author, "--input", inPath], dir);
      assert.notEqual(badRunPin.status, 0); checkBoth(badRunPin.stderr);
    });
  });
});

describe("D: entity as text", () => {
  test("text and hex give identical bytes and Ref, round-trip, work in descriptions and --input, and refuse bad text", () => {
    const label = "engineering/RAMP-retarded-index";
    const labelHex = hex(utf8(label));

    const fromText = parseTarget({ kind: "entity", text: label });
    const fromHex = parseTarget({ kind: "entity", name: labelHex });
    assert.ok(fromText.ok && fromHex.ok);
    assert.deepEqual(fromText.target, fromHex.target);

    // Output keeps name (hex) and adds text when valid UTF-8 with no control characters.
    const fmtValid = formatTyped({ kind: "target" }, fromText.target) as { kind: string; name: string; text?: string };
    assert.deepEqual(fmtValid, { kind: "entity", name: labelHex, text: label });
    // Round-trip formatted output back through parseTarget!
    const rt = parseTarget(fmtValid);
    assert.ok(rt.ok);
    assert.deepEqual(rt.target, fromText.target);

    // Invalid UTF-8 or control/bidi/zero-width chars omit text.
    assert.deepEqual(formatTyped({ kind: "target" }, { kind: "entity", name: Uint8Array.of(0xe0, 0x01) }), { kind: "entity", name: "e001" });
    for (const bad of ["a\nb", "a\u202eb", "a\u200eb", "a\u200fb", "a\u061cb", "a\u200bb", "a\u200cb", "a\u200db", "a\ufeffb"]) {
      assert.deepEqual(formatTyped({ kind: "target" }, { kind: "entity", name: utf8(bad) }), { kind: "entity", name: hex(utf8(bad)) });
    }

    // Refusals: empty text, lone surrogate, missing both, mismatched name & text.
    assert.equal(parseTarget({ kind: "entity", text: "" }).ok, false);
    assert.equal(parseTarget({ kind: "entity", text: "\ud800" }).ok, false);
    assert.equal(parseTarget({ kind: "entity" }).ok, false);
    assert.equal(parseTarget({ kind: "entity", name: labelHex, text: "other" }).ok, false);

    // parseValue accepts entity object for --input and descriptions.
    const vText = parseValue(T.entity, { kind: "entity", text: label });
    const vHex = parseValue(T.entity, labelHex);
    assert.ok(vText.ok && vHex.ok);

    // Descriptions: literal entity with text vs hex produces byte-identical program CBOR.
    const makeLitSpec = (litVal: unknown): ProgramSpec => ({
      instructions: [{ name: "v", op: "values", type: T.record({ e: T.entity }), rows: [E.record({ e: ["literal", T.entity, litVal as never] })] }],
      outputs: [{ name: "o", type: T.set(T.record({ e: T.entity })), relation: rel("v", "rows") }],
    });
    const pText = encodeProgram(makeLitSpec({ kind: "entity", text: label }));
    const pHex = encodeProgram(makeLitSpec(labelHex));
    assert.ok(pText.ok && pHex.ok);
    assert.equal(Buffer.compare(pText.bytes, pHex.bytes), 0);

    // CLI draft import with text vs hex produces the exact same Ref, and --input accepts entity text.
    withDir((dir) => {
      const { cfgPath } = initWorkspace(dir);
      const i1 = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "t.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: label }, context: null }] },
      ])], dir);
      const i2 = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "h.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: labelHex }, context: null }] },
      ])], dir);
      assert.deepEqual(i1.json.refs, i2.json.refs);
      assert.equal(i2.json.created, false);

      const progCbor = join(dir, "q.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "q.json"), {
        parameters: [{ name: "ask", kind: "relation", type: T.set(T.record({ target: T.target })) }],
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [
          { name: "r", ...Op.read("s", "incoming", rel("ask")) },
          { name: "o", ...Op.project(rel("r", "rows"), E.record({ target: E.field(E.field(E.row, "value"), "target") })) },
        ],
        outputs: [{ name: "targets", type: T.set(T.record({ target: T.target })), relation: rel("o", "rows") }],
      }), "--out", progCbor], dir);
      const ran = cliJson(["run", "--config", cfgPath, "--program", progCbor, "--input", writeJson(join(dir, "in.json"), {
        arguments: { ask: [{ target: { kind: "entity", text: label } }] }, slots: { s: ["res"] }, answers: ["targets"],
      })], dir);
      assert.deepEqual((ran.json.result as { answer: { targets: unknown[] } }).answer.targets, [
        { target: { kind: "entity", name: labelHex, text: label } },
      ]);
    });

    assert.match(authorReference().notes.values, /two spellings of the same bytes/);
  });
});

describe("E: import --draft --roles allowlist", () => {
  test("accepts allowed roles, refuses unknown role with index and role before writing, refuses --roles with --file", () => {
    withDir((dir) => {
      const { cfgPath } = initWorkspace(dir);
      const rolesPath = writeJson(join(dir, "roles.json"), ["cites", "stance"]);
      const badDraft = writeJson(join(dir, "bad.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "s1" }, context: null }] },
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "s2" }, context: null }, { role: "typo_role", target: { kind: "text", value: "x" }, context: null }] },
      ]);
      const bad = cli(["import", "--config", cfgPath, "--container", "res", "--draft", badDraft, "--roles", rolesPath], dir);
      assert.notEqual(bad.status, 0);
      assert.match(bad.stderr, /unknown role "typo_role" at draft\[1\]\.pointers\[1\]/);

      // Nothing was written to the store!
      const list = cliJson(["list", "--config", cfgPath], dir);
      const resEntry = (list.json.containers as { name: string; head: number | null }[]).find((c) => c.name === "res")!;
      assert.equal(resEntry.head, null);

      // Valid draft with --roles succeeds.
      const goodDraft = writeJson(join(dir, "good.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "s1" }, context: null }, { role: "stance", target: { kind: "text", value: "ok" }, context: null }] },
      ]);
      const ok = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", goodDraft, "--roles", rolesPath], dir);
      assert.equal(ok.json.rev, 1);

      // --roles escapes control/bidi characters in unknown role names via safeName.
      const bidiDraft = writeJson(join(dir, "bidi.json"), [
        { author: "author", pointers: [{ role: "bad\u202erole", target: { kind: "text", value: "x" }, context: null }] },
      ]);
      const badBidi = cli(["import", "--config", cfgPath, "--container", "res", "--draft", bidiDraft, "--roles", rolesPath], dir);
      assert.notEqual(badBidi.status, 0);
      assert.match(badBidi.stderr, /unknown role "bad\\u202erole"/);

      // --roles with --file is refused with exit 2.
      const withFile = cli(["import", "--config", cfgPath, "--container", "res", "--file", join(dir, "none.cbor"), "--roles", rolesPath], dir);
      assert.equal(withFile.status, 2);
      assert.match(withFile.stderr, /--roles requires --draft/);
    });
  });
});

describe("F, G, I, J: docs, compare options/shapes/additions, and command help", () => {
  test("G & F: compare checks options before reading files, checks labels before verifyReplay, and states required shapes", () => {
    withDir((dir) => {
      const { cfgPath, verifyCfg } = initWorkspace(dir);
      const noA = join(dir, "does-not-exist-before.cbor"), noB = join(dir, "does-not-exist-after.cbor");

      // Option errors happen before either export file is read.
      for (const [args, pat] of [
        [["compare", "--config", verifyCfg, "--before", noA], /missing required --after/],
        [["compare", "--config", verifyCfg, "--after", noB], /missing required --before/],
        [["compare", "--before", noA, "--after", noB], /missing required --config/],
        [["compare", "--config", verifyCfg, "--before", noA, "--after", noB, "--verdict", ""], /--verdict must be nonempty/],
        [["compare", "--config", verifyCfg, "--before", noA, "--after", noB, "--support", ""], /--support must be nonempty/],
        [["compare", "--config", verifyCfg, "--before", noA, "--after", noB, "--verdict", "x", "--support", "x"], /must name distinct outputs/],
      ] as const) {
        const r = cli(args, dir);
        assert.equal(r.status, 2);
        assert.match(r.stderr, pat);
      }

      // Export with 0 candidates: missing --support refuses BEFORE verifyReplay (even under a wrong-trust config!) and states required shapes.
      cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "s1" }, context: null }] },
      ])], dir);
      const prog = join(dir, "p.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "p.json"), {
        records: [{ name: "r", from: "res", head: "cites", fields: { study: ["cites", "entity"] } }],
        outputs: [{ name: "secret_unverified_label", type: T.set(T.record({ ref: T.ref, study: T.entity })), relation: rel("r", "rows") }],
      }), "--out", prog], dir);
      const exp = join(dir, "e.cbor");
      cliJson(["run", "--config", cfgPath, "--program", prog, "--input", writeJson(join(dir, "in.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["secret_unverified_label"], batch: true,
      }), "--export", exp], dir);

      const otherKeys = join(dir, "stranger.json");
      const { json: sOut } = cliJson(["keys", "--out", otherKeys], dir);
      const sPub = sOut.publicKeys as { issuer: string; observer: string };
      const wrongTrustCfg = writeJson(join(dir, "wrong-trust.json"), {
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: sPub.issuer, observer: sPub.observer }] },
      });

      const missingSup = cli(["compare", "--config", wrongTrustCfg, "--before", exp, "--after", exp], dir);
      assert.equal(missingSup.status, 2);
      assert.match(missingSup.stderr, /missing --support <label>/);
      assert.match(missingSup.stderr, /0 candidates output\(s\)/);
      assert.match(missingSup.stderr, /Set\(\{question: Q, verdict: V\}\)/);
      assert.match(missingSup.stderr, /Set\(\{question: Q, verdict: V, witness: W\}\)/);
      assert.doesNotMatch(missingSup.stderr, /secret_unverified_label/);

      // Unknown --verdict before verification prints count only and does not leak unverified export label names.
      const unknownVer = cli(["compare", "--config", wrongTrustCfg, "--before", exp, "--after", exp, "--verdict", "nope"], dir);
      assert.notEqual(unknownVer.status, 0);
      assert.match(unknownVer.stderr, /unknown --verdict "nope" in before export \(1 answer output\(s\)\)/);
      assert.doesNotMatch(unknownVer.stderr, /secret_unverified_label/);
    });
  });

  test("F & I: ALG2.md ordering, Keys section, compare-ready record program script runs verbatim and reports additions", () => {
    const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    const keysIdx = alg2.indexOf("## Keys");
    const recIdx = alg2.indexOf("## Records");
    const writeIdx = alg2.indexOf("## Write a program");
    assert.ok(keysIdx > 0, "ALG2.md must have ## Keys");
    assert.ok(recIdx > 0 && writeIdx > 0 && recIdx < writeIdx, "ALG2.md must place ## Records before ## Write a program");
    assert.match(alg2, /Results go to stdout as JSON only; messages and warnings go to stderr/);

    const m = alg2.match(/### Compare a record program\n[\s\S]*?```sh\n([\s\S]*?)\n```/);
    assert.notEqual(m, null, "ALG2.md must contain ### Compare a record program sh block");
    withDir((dir) => {
      const script = m![1]!.replace(/WORK=\$\(mktemp -d\)/, `WORK=${JSON.stringify(dir)}`);
      const run = spawnSync("bash", ["-euo", "pipefail", "-c", script], { cwd: ROOT, encoding: "utf8", timeout: 120_000 });
      assert.equal(run.status, 0, `Compare a record program failed:\nstderr:\n${run.stderr}\nstdout:\n${run.stdout}`);
      const i2 = JSON.parse(readFileSync(join(dir, "i2.json"), "utf8")) as { refs: string[] };
      const cmp = JSON.parse(readFileSync(join(dir, "cmp.json"), "utf8")) as {
        changes: { addedVerdicts: unknown[]; addedSupport: unknown[] };
        additions?: { change: string; added: string }[];
      };
      assert.equal(cmp.changes.addedVerdicts.length, 1);
      assert.equal(cmp.changes.addedSupport.length, 0);
      assert.deepEqual(cmp.additions, [{ change: "addedVerdicts", added: i2.refs[0] }]);

      // Also verify addedSupport (second witness for existing verdict study/alpha) reports addedSupport in additions.
      const i3 = cliJson(["import", "--config", join(dir, "config.json"), "--container", "res", "--draft", writeJson(join(dir, "r3.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "study/alpha" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }, { role: "note", target: { kind: "text", value: "second witness" }, context: null }] },
      ])], dir);
      const r3Cbor = join(dir, "r3.cbor");
      cliJson(["run", "--config", join(dir, "config.json"), "--program", join(dir, "prog.cbor"), "--input", join(dir, "in.json"), "--rev", "res=3", "--export", r3Cbor], dir);
      const cmp3 = cliJson(["compare", "--config", join(dir, "verify.json"), "--before", join(dir, "r2.cbor"), "--after", r3Cbor, "--verdict", "verdicts", "--support", "support"], dir);
      assert.equal((cmp3.json.changes as { addedSupport: unknown[] }).addedSupport.length, 1);
      assert.deepEqual(cmp3.json.additions, [{ change: "addedSupport", added: (i3.json.refs as string[])[0] }]);
    });
  });

  test("I: compare omits additions on rule-only change where all supporting Refs existed in before", () => {
    withDir((dir) => {
      const { cfgPath, verifyCfg } = initWorkspace(dir);
      cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "s1" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }] },
      ])], dir);
      const pEmpty = join(dir, "empty.cbor"), pOne = join(dir, "one.cbor");
      const makeP = (stance: string): ProgramSpec => ({
        records: [{ name: "f", from: "res", head: "cites", fields: { study: ["cites", "entity"], stance: ["stance", "text"] } }],
        instructions: [
          { name: "w", ...Op.where(rel("f", "rows"), E.eq(E.field(E.row, "stance"), E.literal(T.text, stance))) },
          { name: "sup", ...Op.project(rel("w", "rows"), E.record({ question: E.field(E.row, "study"), verdict: E.field(E.row, "stance"), witness: E.field(E.row, "ref") })) },
          { name: "ver", ...Op.project(rel("sup", "rows"), E.record({ question: E.field(E.row, "question"), verdict: E.field(E.row, "verdict") })) },
        ],
        outputs: [
          { name: "verdicts", type: T.set(T.record({ question: T.entity, verdict: T.text })), relation: rel("ver", "rows") },
          { name: "support", type: T.set(T.record({ question: T.entity, verdict: T.text, witness: T.ref })), relation: rel("sup", "rows") },
        ],
      });
      cliJson(["author", "--spec", writeJson(join(dir, "p1.json"), makeP("contradicts")), "--out", pEmpty], dir);
      cliJson(["author", "--spec", writeJson(join(dir, "p2.json"), makeP("supports")), "--out", pOne], dir);
      const inPath = writeJson(join(dir, "in.json"), { arguments: {}, slots: { res: ["res"] }, answers: ["verdicts"], candidates: ["support"], batch: true });
      const e1 = join(dir, "e1.cbor"), e2 = join(dir, "e2.cbor");
      cliJson(["run", "--config", cfgPath, "--program", pEmpty, "--input", inPath, "--export", e1], dir);
      cliJson(["run", "--config", cfgPath, "--program", pOne, "--input", inPath, "--export", e2], dir);
      const cmp = cliJson(["compare", "--config", verifyCfg, "--before", e1, "--after", e2, "--verdict", "verdicts", "--support", "support"], dir);
      assert.equal((cmp.json.changes as { addedVerdicts: unknown[] }).addedVerdicts.length, 1);
      assert.equal("additions" in cmp.json, false);
    });
  });

  test("J & F: <command> --help prints only that command, plain --help stays full, microseconds and stdout/stderr documented", () => {
    withDir((dir) => {
      const full = cli(["--help"], dir);
      assert.equal(full.status, 0);
      assert.match(full.stdout, /Commands:/);
      assert.match(full.stdout, /"microseconds"/);
      assert.match(full.stdout, /results go to stdout as JSON only; messages and warnings go to stderr/);

      for (const cmd of ["keys", "import", "list", "describe", "author", "publish", "run", "verify", "compare", "explain"]) {
        const sub = cli([cmd, "--help"], dir);
        assert.equal(sub.status, 0, `${cmd} --help failed`);
        assert.match(sub.stdout, new RegExp(`Usage:\\n  rhizomatic ${cmd}`));
        assert.match(sub.stdout, /Options:/);
        assert.match(sub.stdout, /Example:/);
        assert.match(sub.stdout, /results go to stdout as JSON only; messages and warnings go to stderr/);
        assert.doesNotMatch(sub.stdout, /^Commands:/m, `${cmd} --help must not dump full help`);
      }

      const unknown = cli(["bogus\u202ecmd", "--help"], dir);
      assert.equal(unknown.status, 2);
      assert.match(unknown.stderr, /unknown command "bogus\\u202ecmd"/);
      const unknownBare = cli(["bogus\u202ecmd"], dir);
      assert.equal(unknownBare.status, 2);
      assert.match(unknownBare.stderr, /unknown command "bogus\\u202ecmd"/);

      assert.match(authorReference().notes.values, /"microseconds"/);
    });
  });
});
