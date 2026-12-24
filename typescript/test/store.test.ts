// Local SQLite store tests: scenes 1–2, table-driven parity, query plans, statement coverage, open refusals, integrity and scale.

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import {
  decodeAssertion, encodeAssertion, GENERATION, PROFILE, signAssertion,
  type AssertionBody, type Pointer, type Target,
} from "../src/assertion.ts";
import {
  checkResponse, decideCoverage, inspectRequest, makeObservation, makeReceipt, makeRequest,
  responseType, type Cutoff, type IndexName, type Request,
} from "../src/coverage.ts";
import { encodeFile } from "../src/file.ts";
import { localStore, revisionCoordinate, StoreError, type ContainerId, type StoreAnswer } from "../src/store.ts";
import { encodeValue, inspectValue, makeValue, type Value, type ValueInput, type ValueType } from "../src/value.ts";
import { ed25519Signer } from "../src/internal/ed25519.ts";
import { checkProof } from "../src/internal/proof.ts";
import { admits, sameTarget, windowOf } from "../src/internal/response.ts";
import { equal } from "../src/internal/restricted.ts";
import { DDL, PRAGMAS, SCHEMA_CHECK_SQL, STATEMENTS, TX } from "../src/internal/store/statements.ts";

const utf8 = (s: string) => new TextEncoder().encode(s);
const hex = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");

function withTempDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhiz-store-test-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

function makeKey() {
  const seed = new Uint8Array(randomBytes(32));
  const signer = ed25519Signer(seed);
  return { seed, key: signer.key };
}

function makeBody(opts: {
  author: Uint8Array;
  authored?: bigint | null;
  lower?: bigint | null;
  upper?: bigint | null;
  pointers: readonly Pointer[];
}) {
  const res = encodeAssertion({
    generation: GENERATION,
    profile: PROFILE,
    author: opts.author,
    authored: opts.authored ?? null,
    lower: opts.lower ?? null,
    upper: opts.upper ?? null,
    pointers: opts.pointers,
  });
  assert.ok(res.ok, "fixture body");
  const dec = decodeAssertion(res.bytes);
  assert.ok(dec.ok);
  return { bytes: res.bytes, ref: res.ref, body: dec.body };
}

function sign(bodyBytes: Uint8Array, mode: "author" | "co-sign", seed: Uint8Array): Uint8Array {
  const res = signAssertion(bodyBytes, mode, seed);
  assert.ok(res.ok, "fixture proof");
  return res.proof;
}

const recT = (...fields: [string, ValueType][]): ValueType => ({ kind: "record", fields });
const KEY_SCHEMA = {
  ref: recT(["ref", { kind: "ref" }]),
  author: recT(["author", { kind: "key" }]),
  location: recT(["locator", { kind: "text" }], ["scheme", { kind: "text" }]),
  all: recT(),
  t: recT(["target", { kind: "target" }]),
  rt: recT(["role", { kind: "text" }], ["target", { kind: "target" }]),
  ct: recT(["context", { kind: "option", of: { kind: "text" } }], ["target", { kind: "target" }]),
  crt: recT(["context", { kind: "option", of: { kind: "text" } }], ["role", { kind: "text" }], ["target", { kind: "target" }]),
};

function val(type: ValueType, input: ValueInput): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, "fixture value");
  return r.value;
}

function req(
  container: ContainerId,
  revision: Uint8Array,
  index: IndexName,
  key: Value,
  opts: { at?: bigint | null; cutoffs?: readonly Cutoff[] } = {},
): Request {
  const r = makeRequest({
    generation: GENERATION,
    profile: PROFILE,
    source: container.source,
    revision,
    boundary: container.boundary,
    cutoffs: opts.cutoffs ?? [],
    at: opts.at ?? null,
    index,
    key,
  });
  assert.ok(r.ok, "fixture request");
  return r.request;
}

/** Independent in-memory reference builder producing canonical response bytes and digest from bodies and proofs. */
function referenceAnswer(
  q: Request,
  bodies: readonly { readonly ref: Uint8Array; readonly bytes: Uint8Array; readonly body: AssertionBody }[],
  proofs: readonly Uint8Array[],
): { readonly rows: Uint8Array; readonly digest: Uint8Array } {
  const fields = inspectRequest(q);
  const w = windowOf(fields.cutoffs, fields.at);
  const keyInput = inspectValue(fields.key).value;
  const kf = keyInput as readonly (readonly [string, ValueInput])[];
  const get = (name: string) => kf.find(([k]) => k === name)?.[1];
  const optT = (t: bigint | null): ValueInput =>
    t === null ? { kind: "none" } : { kind: "some", value: { kind: "time", microseconds: t } };
  const optS = (s: string | null): ValueInput =>
    s === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: s } };
  const hdr = (ref: Uint8Array, b: AssertionBody): ValueInput => [
    ["author", { kind: "key", key: b.author }], ["authored", optT(b.authored)],
    ["generation", { kind: "number", numerator: 2n, denominator: 1n }], ["lower", optT(b.lower)],
    ["profile", { kind: "text", value: PROFILE }], ["ref", { kind: "ref", address: ref }], ["upper", optT(b.upper)],
  ];
  const ptr = (ref: Uint8Array, pos: number, b: AssertionBody): ValueInput => {
    const p = b.pointers[pos]!;
    return [
      ["context", optS(p.context)], ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }],
      ["ref", { kind: "ref", address: ref }], ["role", { kind: "text", value: p.role }], ["target", p.target],
    ];
  };
  const rows: ValueInput[] = [];
  const admitted = bodies.filter((b) => admits(w, b.body));

  switch (fields.index) {
    case "body": {
      const want = (get("ref") as { address: Uint8Array }).address;
      for (const b of admitted) if (equal(b.ref, want)) rows.push([["key", keyInput], ["value", hdr(b.ref, b.body)]]);
      break;
    }
    case "pointers": {
      const want = (get("ref") as { address: Uint8Array }).address;
      for (const b of admitted) {
        if (!equal(b.ref, want)) continue;
        for (let i = 0; i < b.body.pointers.length; i += 1) rows.push([["key", keyInput], ["value", ptr(b.ref, i, b.body)]]);
      }
      break;
    }
    case "author": {
      const want = (get("author") as { key: Uint8Array }).key;
      for (const b of admitted) if (equal(b.body.author, want)) rows.push([["key", keyInput], ["value", hdr(b.ref, b.body)]]);
      break;
    }
    case "incoming": {
      const target = get("target") as Target;
      const role = get("role") as { value: string } | undefined;
      const ctx = get("context") as { kind: "none" } | { kind: "some"; value: { value: string } } | undefined;
      for (const b of admitted) {
        for (let i = 0; i < b.body.pointers.length; i += 1) {
          const p = b.body.pointers[i]!;
          if (!sameTarget(p.target, target)) continue;
          if (role !== undefined && p.role !== role.value) continue;
          if (ctx !== undefined) {
            const wantCtx = ctx.kind === "none" ? null : ctx.value.value;
            if (p.context !== wantCtx) continue;
          }
          rows.push([["key", keyInput], ["value", ptr(b.ref, i, b.body)]]);
        }
      }
      break;
    }
    case "location": {
      const scheme = (get("scheme") as { value: string }).value;
      const locator = (get("locator") as { value: string }).value;
      for (const b of admitted) {
        for (let i = 0; i < b.body.pointers.length; i += 1) {
          const p = b.body.pointers[i]!;
          if (p.target.kind === "external" && p.target.scheme === scheme && p.target.locator === locator) {
            rows.push([["key", keyInput], ["value", ptr(b.ref, i, b.body)]]);
          }
        }
      }
      break;
    }
    case "proof": {
      const want = (get("ref") as { address: Uint8Array }).address;
      for (const b of admitted) {
        if (!equal(b.ref, want)) continue;
        for (const p of proofs) {
          const checked = checkProof(b.ref, b.body.author, p);
          if (!checked.ok) continue;
          rows.push([
            ["key", keyInput],
            ["value", [["proof", { kind: "bytes", media: "application/cbor", contents: checked.proof }], ["ref", { kind: "ref", address: b.ref }], ["signer", { kind: "key", key: checked.signer }]]],
          ]);
        }
      }
      break;
    }
    case "all": {
      for (const b of admitted) rows.push([["key", keyInput], ["value", hdr(b.ref, b.body)]]);
      break;
    }
  }
  const encoded = encodeValue(val(responseType(q), rows));
  return { rows: encoded.bytes, digest: encoded.digest };
}

function assertComplete(a: StoreAnswer): Extract<StoreAnswer, { kind: "complete" }> {
  assert.equal(a.kind, "complete");
  return a;
}

describe("local store scenes 1 and 2", () => {
  test("scene 1: import once, idempotent re-import, reopen, shared body storage across containers", () => {
    withTempDir((dir) => {
      const filePath = join(dir, "lab.sqlite");
      const alice = makeKey();
      const bob = makeKey();
      const eng: ContainerId = { source: utf8("bombadil"), boundary: utf8("eng") };
      const res: ContainerId = { source: utf8("bombadil"), boundary: utf8("res") };

      const claimA = makeBody({
        author: alice.key,
        authored: 1_000_000n,
        pointers: [{ role: "subject", target: { kind: "entity", name: utf8("release-1") }, context: null }],
      });
      const unsignedB = makeBody({
        author: bob.key,
        authored: null,
        pointers: [{ role: "note", target: { kind: "text", value: "draft" }, context: null }],
      });
      const authorProofA = sign(claimA.bytes, "author", alice.seed);
      const cosignProofA = sign(claimA.bytes, "co-sign", bob.seed);
      const pack = encodeFile([claimA.bytes, unsignedB.bytes, authorProofA, cosignProofA]);

      const store = localStore(filePath);
      const r1 = store.importFile(eng, pack.bytes);
      assert.ok(r1.ok);
      assert.equal(r1.rev, 1);
      assert.equal(r1.created, true);
      assert.equal(r1.bodiesAdded, 2);
      assert.equal(r1.proofsAdded, 2);
      assert.deepEqual(r1.revision, revisionCoordinate(1));

      // Re-importing the exact same file adds nothing and creates no new revision.
      const r1Again = store.importFile(eng, pack.bytes);
      assert.ok(r1Again.ok);
      assert.equal(r1Again.rev, 1);
      assert.equal(r1Again.created, false);
      assert.equal(r1Again.bodiesAdded, 0);
      assert.equal(r1Again.proofsAdded, 0);
      assert.equal(store.head(eng)?.rev, 1);

      const qEngProof = req(eng, r1.revision, "proof", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claimA.ref }]]));
      const qEngUnsigned = req(eng, r1.revision, "proof", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: unsignedB.ref }]]));
      const beforeClose = store.query([qEngProof, qEngUnsigned], { includeBodies: true });
      store.close();

      // Reopen: stored once, identical answers, shared body across containers with separate membership.
      const reopened = localStore(filePath);
      assert.equal(reopened.head(eng)?.rev, 1);
      const afterReopen = reopened.query([qEngProof, qEngUnsigned], { includeBodies: true });
      assert.deepEqual(afterReopen, beforeClose);

      const refProof = referenceAnswer(qEngProof, [claimA, unsignedB], [authorProofA, cosignProofA]);
      assert.deepEqual(assertComplete(afterReopen[0]!).rows, refProof.rows);
      assert.deepEqual(assertComplete(afterReopen[0]!).digest, refProof.digest);
      assert.equal(assertComplete(afterReopen[0]!).bodies?.length, 1);
      assert.deepEqual(assertComplete(afterReopen[0]!).bodies![0], claimA.bytes);

      const resImport = reopened.importItems(res, [claimA.bytes]);
      assert.ok(resImport.ok);
      assert.equal(resImport.rev, 1);
      assert.equal(resImport.bodiesAdded, 1);
      assert.equal(resImport.proofsAdded, 0);

      // res sees claimA body, does NOT see eng's proofs for claimA, and does NOT see unsignedB.
      const qResBody = req(res, resImport.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claimA.ref }]]));
      const qResProof = req(res, resImport.revision, "proof", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claimA.ref }]]));
      const qResOther = req(res, resImport.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: unsignedB.ref }]]));
      const resAns = reopened.query([qResBody, qResProof, qResOther]);
      assert.deepEqual(assertComplete(resAns[0]!).rows, referenceAnswer(qResBody, [claimA], []).rows);
      assert.deepEqual(assertComplete(resAns[1]!).rows, referenceAnswer(qResProof, [claimA], []).rows);
      assert.deepEqual(assertComplete(resAns[2]!).rows, referenceAnswer(qResOther, [claimA], []).rows);
      reopened.close();

      // Verify body storage is genuinely shared (2 distinct bodies total, not 3).
      const inspect = new DatabaseSync(filePath, { readOnly: true });
      const count = (inspect.prepare("SELECT count(*) AS c FROM bodies").get() as { c: number }).c;
      inspect.close();
      assert.equal(count, 2);
    });
  });

  test("scene 2: additive revisions preserve revision 1 byte for byte and hide revision 2 proofs", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "revs.sqlite"));
      const alice = makeKey();
      const bob = makeKey();
      const eng: ContainerId = { source: utf8("lab"), boundary: utf8("eng") };

      const claim1 = makeBody({
        author: alice.key,
        authored: 100n,
        pointers: [{ role: "claim", target: { kind: "entity", name: utf8("target-x") }, context: null }],
      });
      const proof1 = sign(claim1.bytes, "author", alice.seed);
      const r1 = store.importItems(eng, [claim1.bytes, proof1]);
      assert.ok(r1.ok && r1.rev === 1);

      const qBody1 = req(eng, r1.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claim1.ref }]]));
      const qProof1 = req(eng, r1.revision, "proof", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claim1.ref }]]));
      const qIn1 = req(eng, r1.revision, "incoming", val(KEY_SCHEMA.rt, [["role", { kind: "text", value: "negates" }], ["target", { kind: "ref", address: claim1.ref }]]));
      const qAll1 = req(eng, r1.revision, "all", val(KEY_SCHEMA.all, []));
      const snap1 = store.query([qBody1, qProof1, qIn1, qAll1], { allowBatch: true });

      // Revision 2 adds a withdrawal, a correction, and a new co-signer proof for the old body.
      const withdrawal = makeBody({
        author: alice.key,
        authored: 200n,
        pointers: [{ role: "negates", target: { kind: "ref", address: claim1.ref }, context: null }],
      });
      const correction = makeBody({
        author: bob.key,
        authored: 250n,
        pointers: [{ role: "corrects", target: { kind: "ref", address: claim1.ref }, context: "review" }],
      });
      const proof2 = sign(claim1.bytes, "co-sign", bob.seed);
      const r2 = store.importItems(eng, [withdrawal.bytes, correction.bytes, proof2]);
      assert.ok(r2.ok && r2.rev === 2 && r2.created);
      assert.equal(r2.bodiesAdded, 2);
      assert.equal(r2.proofsAdded, 1);

      // Revision 1 answers are byte-for-byte identical after revision 2 commits.
      const snap1After = store.query([qBody1, qProof1, qIn1, qAll1], { allowBatch: true });
      assert.deepEqual(snap1After, snap1);

      // Revision 2 shows the withdrawal, correction, and both proofs.
      const qProof2 = req(eng, r2.revision, "proof", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claim1.ref }]]));
      const qIn2 = req(eng, r2.revision, "incoming", val(KEY_SCHEMA.rt, [["role", { kind: "text", value: "negates" }], ["target", { kind: "ref", address: claim1.ref }]]));
      const qAll2 = req(eng, r2.revision, "all", val(KEY_SCHEMA.all, []));
      const snap2 = store.query([qProof2, qIn2, qAll2], { allowBatch: true });
      const bodies2 = [claim1, withdrawal, correction];
      assert.deepEqual(assertComplete(snap2[0]!).rows, referenceAnswer(qProof2, bodies2, [proof1, proof2]).rows);
      assert.deepEqual(assertComplete(snap2[1]!).rows, referenceAnswer(qIn2, bodies2, [proof1, proof2]).rows);
      assert.deepEqual(assertComplete(snap2[2]!).rows, referenceAnswer(qAll2, bodies2, [proof1, proof2]).rows);
      assert.notDeepEqual(assertComplete(snap2[0]!).digest, assertComplete(snap1[1]!).digest);
      store.close();
    });
  });
});

describe("table-driven parity across all seven indexes", () => {
  test("matches canonical supplied-response bytes across indexes, variants, times, cutoffs, containers and revisions", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "parity.sqlite"));
      const k1 = makeKey();
      const k2 = makeKey();
      const k3 = makeKey();
      const cA: ContainerId = { source: utf8("src-a"), boundary: utf8("bound-1") };
      const cB: ContainerId = { source: utf8("src-a"), boundary: utf8("bound-2") };
      const entTarget: Target = { kind: "entity", name: utf8("ent-1") };
      const ext1: Target = { kind: "external", scheme: "https", locator: "example.org/doc", version: "v1" };
      const ext2: Target = { kind: "external", scheme: "https", locator: "example.org/doc", version: "v2" };
      const bigNeg = -(1n << 100n);
      const bigPos = 1n << 100n;

      // Diverse bodies: timed, untimed, bounded validity, extreme bigint times, multiple targets/contexts/roles.
      const b1 = makeBody({
        author: k1.key, authored: 100n, lower: 50n, upper: 200n,
        pointers: [
          { role: "about", target: entTarget, context: null },
          { role: "about", target: entTarget, context: "ctx-a" },
          { role: "cite", target: ext1, context: null },
        ],
      });
      const b2 = makeBody({
        author: k1.key, authored: null, lower: null, upper: 200n,
        pointers: [
          { role: "about", target: entTarget, context: "ctx-b" },
          { role: "see", target: { kind: "number", numerator: -3n, denominator: 4n }, context: null },
          { role: "cite", target: ext2, context: null },
        ],
      });
      const b3 = makeBody({
        author: k2.key, authored: bigPos, lower: bigNeg, upper: null,
        pointers: [
          { role: "ref-link", target: { kind: "ref", address: b1.ref }, context: null },
          { role: "occ-link", target: { kind: "occurrence", address: b1.ref, position: 1n }, context: "ctx-a" },
          { role: "about", target: entTarget, context: null },
        ],
      });
      const b4 = makeBody({
        author: k2.key, authored: bigNeg, lower: 200n, upper: 500n,
        pointers: [
          { role: "about", target: entTarget, context: "ctx-a" },
          { role: "cite", target: { kind: "external", scheme: "", locator: "", version: "empty-scheme" }, context: null },
        ],
      });

      const p1a = sign(b1.bytes, "author", k1.seed);
      const p1b = sign(b1.bytes, "co-sign", k2.seed);
      // Corrupt the signature bytes of a well-formed shaped proof: must supply no row.
      const p1Bad = new Uint8Array(p1a);
      p1Bad[p1Bad.length - 1] = p1Bad[p1Bad.length - 1]! ^ 0xff;
      const p3a = sign(b3.bytes, "author", k2.seed);
      // Proof for b4 imported before b4 arrives in cA: pending in rev 1, active in rev 2.
      const p4a = sign(b4.bytes, "author", k2.seed);

      const revA1 = store.importItems(cA, [b1.bytes, b2.bytes, p1a, p1Bad, p4a]);
      assert.ok(revA1.ok && revA1.rev === 1);
      const revA2 = store.importItems(cA, [b3.bytes, b4.bytes, p1b, p3a]);
      assert.ok(revA2.ok && revA2.rev === 2);
      const revB1 = store.importItems(cB, [b1.bytes, b3.bytes, p3a]);
      assert.ok(revB1.ok && revB1.rev === 1);

      const snapshots = [
        { name: "cA@1", c: cA, rev: revA1.revision, bodies: [b1, b2], proofs: [p1a, p1Bad, p4a] },
        { name: "cA@2", c: cA, rev: revA2.revision, bodies: [b1, b2, b3, b4], proofs: [p1a, p1Bad, p4a, p1b, p3a] },
        { name: "cB@1", c: cB, rev: revB1.revision, bodies: [b1, b3], proofs: [p3a] },
      ] as const;

      const missingRef = new Uint8Array(32).fill(0xee);
      const questions: readonly { readonly label: string; readonly index: IndexName; readonly key: Value; readonly allowBatch?: boolean }[] = [
        { label: "body hit", index: "body", key: val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]]) },
        { label: "body rev2", index: "body", key: val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b4.ref }]]) },
        { label: "body miss", index: "body", key: val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: missingRef }]]) },
        { label: "pointers hit", index: "pointers", key: val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]]) },
        { label: "pointers miss", index: "pointers", key: val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: missingRef }]]) },
        { label: "author k1", index: "author", key: val(KEY_SCHEMA.author, [["author", { kind: "key", key: k1.key }]]) },
        { label: "author k2", index: "author", key: val(KEY_SCHEMA.author, [["author", { kind: "key", key: k2.key }]]) },
        { label: "author miss", index: "author", key: val(KEY_SCHEMA.author, [["author", { kind: "key", key: k3.key }]]) },
        { label: "incoming target", index: "incoming", key: val(KEY_SCHEMA.t, [["target", entTarget]]) },
        { label: "incoming number", index: "incoming", key: val(KEY_SCHEMA.t, [["target", { kind: "number", numerator: -3n, denominator: 4n }]]) },
        { label: "incoming occ", index: "incoming", key: val(KEY_SCHEMA.t, [["target", { kind: "occurrence", address: b1.ref, position: 1n }]]) },
        { label: "incoming role", index: "incoming", key: val(KEY_SCHEMA.rt, [["role", { kind: "text", value: "about" }], ["target", entTarget]]) },
        { label: "incoming ctx none", index: "incoming", key: val(KEY_SCHEMA.ct, [["context", { kind: "none" }], ["target", entTarget]]) },
        { label: "incoming ctx some", index: "incoming", key: val(KEY_SCHEMA.ct, [["context", { kind: "some", value: { kind: "text", value: "ctx-a" } }], ["target", entTarget]]) },
        { label: "incoming role+none", index: "incoming", key: val(KEY_SCHEMA.crt, [["context", { kind: "none" }], ["role", { kind: "text", value: "about" }], ["target", entTarget]]) },
        { label: "incoming role+some", index: "incoming", key: val(KEY_SCHEMA.crt, [["context", { kind: "some", value: { kind: "text", value: "ctx-a" } }], ["role", { kind: "text", value: "about" }], ["target", entTarget]]) },
        { label: "incoming miss", index: "incoming", key: val(KEY_SCHEMA.rt, [["role", { kind: "text", value: "other" }], ["target", entTarget]]) },
        { label: "location multi-ver", index: "location", key: val(KEY_SCHEMA.location, [["locator", { kind: "text", value: "example.org/doc" }], ["scheme", { kind: "text", value: "https" }]]) },
        { label: "location empty", index: "location", key: val(KEY_SCHEMA.location, [["locator", { kind: "text", value: "" }], ["scheme", { kind: "text", value: "" }]]) },
        { label: "location miss", index: "location", key: val(KEY_SCHEMA.location, [["locator", { kind: "text", value: "none" }], ["scheme", { kind: "text", value: "https" }]]) },
        { label: "proof multi+bad", index: "proof", key: val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]]) },
        { label: "proof unsigned", index: "proof", key: val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b2.ref }]]) },
        { label: "proof pending->active", index: "proof", key: val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b4.ref }]]) },
        { label: "proof miss", index: "proof", key: val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: missingRef }]]) },
        { label: "all batch", index: "all", key: val(KEY_SCHEMA.all, []), allowBatch: true },
        { label: "all denied", index: "all", key: val(KEY_SCHEMA.all, []), allowBatch: false },
      ];

      const timeSpecs: readonly { readonly label: string; readonly at: bigint | null; readonly cutoffs: readonly Cutoff[] }[] = [
        { label: "history", at: null, cutoffs: [] },
        { label: "at=49", at: 49n, cutoffs: [] },
        { label: "at=50", at: 50n, cutoffs: [] },
        { label: "at=199", at: 199n, cutoffs: [] },
        { label: "at=200", at: 200n, cutoffs: [] },
        { label: "at=bigNeg", at: bigNeg, cutoffs: [] },
        { label: "at=bigPos", at: bigPos, cutoffs: [] },
        { label: "op0 <100 no-untimed", at: null, cutoffs: [[0, 100n, false]] },
        { label: "op0 <100 untimed", at: null, cutoffs: [[0, 100n, true]] },
        { label: "op1 <=100 no-untimed", at: null, cutoffs: [[1, 100n, false]] },
        { label: "op2 =100 untimed", at: null, cutoffs: [[2, 100n, true]] },
        { label: "op3 >=100 no-untimed", at: null, cutoffs: [[3, 100n, false]] },
        { label: "op4 >100 untimed", at: null, cutoffs: [[4, 100n, true]] },
        { label: "combined cutoffs+at", at: 100n, cutoffs: [[1, bigPos, true], [3, 0n, false]] },
      ];

      // Check all questions in one multi-request batch per (snapshot, timeSpec) pair.
      for (const snap of snapshots) {
        for (const ts of timeSpecs) {
          const batchAllowed = questions.filter((x) => x.allowBatch !== false);
          const reqs = batchAllowed.map((x) => req(snap.c, snap.rev, x.index, x.key, ts));
          const got = store.query(reqs, { allowBatch: true, includeBodies: true });
          assert.equal(got.length, reqs.length);
          for (let i = 0; i < reqs.length; i += 1) {
            const expected = referenceAnswer(reqs[i]!, snap.bodies, snap.proofs);
            const actual = assertComplete(got[i]!);
            assert.equal(actual.qualification, 1);
            assert.equal(hex(actual.rows), hex(expected.rows), `${snap.name} ${ts.label} ${batchAllowed[i]!.label} rows`);
            assert.equal(hex(actual.digest), hex(expected.digest), `${snap.name} ${ts.label} ${batchAllowed[i]!.label} digest`);
            assert.ok(Array.isArray(actual.bodies));
          }
          // Verify `all` without allowBatch returns unavailable with the revision's qualification.
          const qAllDenied = req(snap.c, snap.rev, "all", val(KEY_SCHEMA.all, []), ts);
          const denied = store.query([qAllDenied])[0]!;
          assert.deepEqual(denied, { kind: "unavailable", qualification: 1 });
        }
      }

      // Missing source, missing boundary, uncommitted revision all return "missing".
      const missingCases = [
        req({ source: utf8("unknown"), boundary: cA.boundary }, revA1.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]])),
        req({ source: cA.source, boundary: utf8("unknown") }, revA1.revision, "all", val(KEY_SCHEMA.all, [])),
        req(cA, revisionCoordinate(3), "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]])),
        req(cA, utf8("not-a-rev"), "all", val(KEY_SCHEMA.all, [])),
      ];
      assert.deepEqual(store.query(missingCases, { allowBatch: true }), missingCases.map(() => ({ kind: "missing" })));

      // Feed store rows, digest, qualification and bodies directly into decideCoverage + checkResponse across all 7 indexes.
      const issuer = makeKey();
      const sampleReqs = [0, 3, 5, 8, 17, 20, 24].map((idx) => req(cA, revA2.revision, questions[idx]!.index, questions[idx]!.key));
      const sampleAns = store.query(sampleReqs, { allowBatch: true, includeBodies: true });
      for (let i = 0; i < sampleReqs.length; i += 1) {
        const q = sampleReqs[i]!;
        const ans = assertComplete(sampleAns[i]!);
        const rcpt = makeReceipt({ request: q, author: issuer.key, qualification: ans.qualification, answer: ans.digest });
        assert.ok(rcpt.ok);
        const rcptProof = sign(rcpt.bytes, "author", issuer.seed);
        const obs = makeObservation({ request: q, author: issuer.key, issuer: issuer.key, token: utf8(`t-${i}`), members: [rcpt.ref] });
        assert.ok(obs.ok);
        const obsProof = sign(obs.bytes, "author", issuer.seed);
        const byRef = new Map<string, { bodies: Uint8Array[]; proofs: Uint8Array[] }>([
          [hex(rcpt.ref), { bodies: [rcpt.bytes], proofs: [rcptProof] }],
          [hex(obs.ref), { bodies: [obs.bytes], proofs: [obsProof] }],
        ]);
        const cov = decideCoverage(q, [{ issuer: issuer.key, pin: { observer: issuer.key, observation: obs.ref } }], (r) => byRef.get(hex(r)) ?? { bodies: [], proofs: [] });
        assert.ok(cov.ok, `decideCoverage failed for index ${inspectRequest(q).index}`);
        const checked = checkResponse(q, cov.coverage, ans.rows, ans.bodies!);
        assert.ok(checked.ok, `checkResponse failed for index ${inspectRequest(q).index}`);
      }
      store.close();
    });
  });
});

describe("query plans and statement coverage", () => {
  test("every statement in STATEMENTS has a bounded index plan with no SCAN or AUTOMATIC index", () => {
    withTempDir((dir) => {
      const filePath = join(dir, "plan.sqlite");
      const store = localStore(filePath);
      store.close();

      const db = new DatabaseSync(filePath, { readOnly: true });
      try {
        for (const [name, sql] of Object.entries(STATEMENTS)) {
          if (sql.startsWith("INSERT")) continue;
          const rows = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[];
          assert.ok(rows.length > 0, `${name} produced a plan`);
          for (const { detail } of rows) {
            assert.doesNotMatch(detail, /\bSCAN\b/, `${name} must not SCAN: ${detail}`);
            assert.doesNotMatch(detail, /\bAUTOMATIC\b/, `${name} must not use AUTOMATIC index: ${detail}`);
            if (name !== "queryAll") {
              assert.doesNotMatch(detail, /\(container_id=\?\)/, `${name} must not bound by container_id alone: ${detail}`);
            }
          }
        }
      } finally {
        db.close();
      }
    });
  });

  test("every SQL statement executed during store operations is registered and every statement in STATEMENTS is used", () => {
    withTempDir((dir) => {
      const filePath = join(dir, "cov.sqlite");
      const allowed = new Set<string>([
        ...Object.values(STATEMENTS), ...DDL, ...Object.values(PRAGMAS), ...Object.values(TX), SCHEMA_CHECK_SQL,
      ]);
      const seen = new Set<string>();
      const origPrepare = DatabaseSync.prototype.prepare;
      const origExec = DatabaseSync.prototype.exec;
      DatabaseSync.prototype.prepare = function (sql: string) {
        seen.add(sql);
        return origPrepare.call(this, sql);
      };
      DatabaseSync.prototype.exec = function (sql: string) {
        seen.add(sql);
        return origExec.call(this, sql);
      };
      try {
        const k = makeKey();
        const c: ContainerId = { source: utf8("s"), boundary: utf8("b") };
        const target: Target = { kind: "entity", name: utf8("e") };
        const b = makeBody({
          author: k.key, authored: 10n,
          pointers: [
            { role: "r", target, context: null },
            { role: "r", target, context: "c" },
            { role: "l", target: { kind: "external", scheme: "s", locator: "x", version: "1" }, context: null },
          ],
        });
        const p = sign(b.bytes, "author", k.seed);

        const s1 = localStore(filePath);
        const r1 = s1.importItems(c, [b.bytes, p]);
        assert.ok(r1.ok);
        assert.ok(s1.importItems(c, [b.bytes, p]).ok);
        assert.ok(s1.head(c) !== null);
        s1.close();

        const s2 = localStore(filePath);
        const rev = r1.revision;
        s2.query([
          req(c, rev, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b.ref }]])),
          req(c, rev, "pointers", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b.ref }]])),
          req(c, rev, "author", val(KEY_SCHEMA.author, [["author", { kind: "key", key: k.key }]])),
          req(c, rev, "incoming", val(KEY_SCHEMA.t, [["target", target]])),
          req(c, rev, "incoming", val(KEY_SCHEMA.rt, [["role", { kind: "text", value: "r" }], ["target", target]])),
          req(c, rev, "incoming", val(KEY_SCHEMA.ct, [["context", { kind: "none" }], ["target", target]])),
          req(c, rev, "incoming", val(KEY_SCHEMA.crt, [["context", { kind: "some", value: { kind: "text", value: "c" } }], ["role", { kind: "text", value: "r" }], ["target", target]])),
          req(c, rev, "location", val(KEY_SCHEMA.location, [["locator", { kind: "text", value: "x" }], ["scheme", { kind: "text", value: "s" }]])),
          req(c, rev, "proof", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b.ref }]])),
          req(c, rev, "all", val(KEY_SCHEMA.all, [])),
        ], { allowBatch: true });
        s2.close();
      } finally {
        DatabaseSync.prototype.prepare = origPrepare;
        DatabaseSync.prototype.exec = origExec;
      }

      for (const sql of seen) assert.ok(allowed.has(sql), `unregistered SQL executed: ${sql}`);
      for (const [name, sql] of Object.entries(STATEMENTS)) assert.ok(seen.has(sql), `unused statement in map: ${name}`);
    });
  });
});

describe("open refusals, path checks and integrity on read", () => {
  test("refuses empty, non-SQLite, foreign, wrong-format and truncated files untouched", () => {
    withTempDir((dir) => {
      // Empty file.
      const empty = join(dir, "empty.sqlite");
      writeFileSync(empty, Buffer.alloc(0));
      assert.throws(() => localStore(empty), (e: unknown) => e instanceof StoreError && e.reason === "empty-file");
      assert.equal(readFileSync(empty).length, 0);

      // Non-SQLite text file.
      const junk = join(dir, "junk.sqlite");
      writeFileSync(junk, "not a sqlite file at all");
      assert.throws(() => localStore(junk), (e: unknown) => e instanceof StoreError && e.reason === "not-sqlite");

      // Foreign SQLite file stays byte-identical with no WAL/SHM sidecar created.
      const foreign = join(dir, "foreign.sqlite");
      const fdb = new DatabaseSync(foreign);
      fdb.exec("CREATE TABLE other (x INTEGER); INSERT INTO other VALUES (42);");
      fdb.close();
      const beforeForeign = readFileSync(foreign);
      assert.throws(() => localStore(foreign), (e: unknown) => e instanceof StoreError && e.reason === "foreign-database");
      assert.deepEqual(readFileSync(foreign), beforeForeign);
      assert.ok(!readdirSync(dir).includes("foreign.sqlite-wal"));

      // Valid store file, then clone to test wrong format marker and truncations.
      const valid = join(dir, "valid.sqlite");
      const s = localStore(valid);
      const k = makeKey();
      const b = makeBody({ author: k.key, pointers: [{ role: "r", target: { kind: "text", value: "hi" }, context: null }] });
      assert.ok(s.importItems({ source: utf8("s"), boundary: utf8("b") }, [b.bytes]).ok);
      s.close();
      const validBytes = readFileSync(valid);

      const wrongFmt = join(dir, "wrong-fmt.sqlite");
      writeFileSync(wrongFmt, validBytes);
      const wdb = new DatabaseSync(wrongFmt);
      wdb.prepare("UPDATE store_meta SET value = ? WHERE key = ?").run("other.format", "format");
      wdb.close();
      assert.throws(() => localStore(wrongFmt), (e: unknown) => e instanceof StoreError && e.reason === "wrong-format");

      const truncHeader = join(dir, "trunc-hdr.sqlite");
      writeFileSync(truncHeader, validBytes.subarray(0, 64));
      assert.throws(() => localStore(truncHeader), (e: unknown) => e instanceof StoreError && e.reason === "truncated");

      const truncMid = join(dir, "trunc-mid.sqlite");
      writeFileSync(truncMid, validBytes.subarray(0, validBytes.length - 512));
      assert.throws(() => localStore(truncMid), (e: unknown) => e instanceof StoreError && e.reason === "truncated");

      const truncPage = join(dir, "trunc-page.sqlite");
      writeFileSync(truncPage, validBytes.subarray(0, validBytes.length - 4096));
      assert.throws(() => localStore(truncPage), (e: unknown) => e instanceof StoreError && e.reason === "truncated");

      // Invalid paths (NUL, ill-formed UTF-16, empty, :memory:, directory).
      for (const bad of ["", ":memory:", `${dir}/a\0b.sqlite`, `${dir}/\ud800.sqlite`, dir]) {
        assert.throws(() => localStore(bad), (e: unknown) => e instanceof StoreError && e.reason === "invalid-path");
      }
    });
  });

  test("detects damaged or missing bodies/proofs on read and validates imports before BEGIN IMMEDIATE", () => {
    withTempDir((dir) => {
      const filePath = join(dir, "damage.sqlite");
      const k = makeKey();
      const c: ContainerId = { source: utf8("s"), boundary: utf8("b") };
      const b1 = makeBody({ author: k.key, pointers: [{ role: "r", target: { kind: "text", value: "one" }, context: null }] });
      const b2 = makeBody({ author: k.key, pointers: [{ role: "r", target: { kind: "text", value: "two" }, context: null }] });
      const p1 = sign(b1.bytes, "author", k.seed);

      const s = localStore(filePath);
      const r1 = s.importItems(c, [b1.bytes, p1]);
      assert.ok(r1.ok);

      // Invalid item in batch refuses before writing; container stays at rev 1.
      const badImport = s.importItems(c, [b2.bytes, new Uint8Array([0xff, 0xff])]);
      assert.ok(!badImport.ok && badImport.reason === "invalid-encoding" && badImport.member === 1);
      assert.equal(s.head(c)?.rev, 1);
      s.close();
      assert.throws(() => s.head(c), (e: unknown) => e instanceof StoreError && e.reason === "closed");

      // Corrupt body bytes directly in SQLite: read throws integrity error, never answers empty.
      const corruptBytes = join(dir, "corrupt-bytes.sqlite");
      writeFileSync(corruptBytes, readFileSync(filePath));
      const db1 = new DatabaseSync(corruptBytes);
      const mangled = new Uint8Array(b1.bytes);
      mangled[mangled.length - 1] = mangled[mangled.length - 1]! ^ 1;
      db1.prepare("UPDATE bodies SET bytes = ? WHERE ref = ?").run(mangled, b1.ref);
      db1.close();
      const sc1 = localStore(corruptBytes);
      const q1 = req(c, r1.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]]));
      assert.throws(() => sc1.query([q1]), (e: unknown) => e instanceof StoreError && e.reason === "corrupt");
      sc1.close();

      // Delete body row with foreign_keys OFF: LEFT JOIN detects missing body, never answers empty.
      const missingBody = join(dir, "missing-body.sqlite");
      writeFileSync(missingBody, readFileSync(filePath));
      const db2 = new DatabaseSync(missingBody);
      db2.exec("PRAGMA foreign_keys = OFF; DELETE FROM bodies;");
      db2.close();
      const sc2 = localStore(missingBody);
      assert.throws(() => sc2.query([q1]), (e: unknown) => e instanceof StoreError && e.reason === "corrupt");
      sc2.close();
    });
  });
});

describe("scale independence", () => {
  test("open and indexed lookups scale O(1) from 2,000 to 32,000 unrelated rows (ratio < 3)", () => {
    withTempDir((dir) => {
      const targetAuthor = makeKey();
      const noiseAuthor = makeKey();
      const c: ContainerId = { source: utf8("scale"), boundary: utf8("main") };
      const needleTarget: Target = { kind: "entity", name: utf8("needle-entity") };
      const needle = makeBody({
        author: targetAuthor.key,
        authored: 500n,
        pointers: [
          { role: "marks", target: needleTarget, context: "needle-ctx" },
          { role: "doc", target: { kind: "external", scheme: "https", locator: "needle.example/1", version: "1" }, context: null },
        ],
      });
      const needleProof = sign(needle.bytes, "author", targetAuthor.seed);

      const makeNoise = (n: number): Uint8Array[] => {
        const items: Uint8Array[] = [needle.bytes, needleProof];
        const prefix = encodeAssertion({
          generation: GENERATION, profile: PROFILE, author: noiseAuthor.key,
          authored: null, lower: null, upper: null,
          pointers: [{ role: "n", target: { kind: "entity", name: utf8("00000000") }, context: null }],
        });
        assert.ok(prefix.ok);
        const namePos = Buffer.from(prefix.bytes).indexOf("00000000");
        assert.ok(namePos > 0);
        for (let i = 0; i < n; i += 1) {
          const copy = new Uint8Array(prefix.bytes);
          const tag = i.toString(16).padStart(8, "0");
          for (let j = 0; j < 8; j += 1) copy[namePos + j] = tag.charCodeAt(j);
          items.push(copy);
        }
        return items;
      };

      const build = (name: string, n: number) => {
        const p = join(dir, name);
        const s = localStore(p);
        const r = s.importItems(c, makeNoise(n));
        assert.ok(r.ok);
        s.close();
        return { path: p, rev: r.revision };
      };

      const small = build("small.sqlite", 2_000);
      const large = build("large.sqlite", 32_000);

      const measure = (filePath: string, rev: Uint8Array) => {
        const tOpen0 = performance.now();
        const s = localStore(filePath);
        const openMs = performance.now() - tOpen0;
        const reqs = [
          req(c, rev, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: needle.ref }]])),
          req(c, rev, "pointers", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: needle.ref }]])),
          req(c, rev, "author", val(KEY_SCHEMA.author, [["author", { kind: "key", key: targetAuthor.key }]])),
          req(c, rev, "incoming", val(KEY_SCHEMA.crt, [["context", { kind: "some", value: { kind: "text", value: "needle-ctx" } }], ["role", { kind: "text", value: "marks" }], ["target", needleTarget]])),
          req(c, rev, "location", val(KEY_SCHEMA.location, [["locator", { kind: "text", value: "needle.example/1" }], ["scheme", { kind: "text", value: "https" }]])),
          req(c, rev, "proof", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: needle.ref }]])),
        ];
        // Warm up prepared statements once before timing.
        const warm = s.query(reqs);
        assert.equal(warm.length, 6);
        const rounds = 40;
        const t0 = performance.now();
        for (let i = 0; i < rounds; i += 1) s.query(reqs);
        const queryMs = (performance.now() - t0) / rounds;
        s.close();
        return { openMs, queryMs, warm };
      };

      const mSmall = measure(small.path, small.rev);
      const mLarge = measure(large.path, large.rev);
      assert.deepEqual(mLarge.warm, mSmall.warm);
      const queryRatio = mLarge.queryMs / Math.max(mSmall.queryMs, 0.05);
      assert.ok(queryRatio < 3, `expected O(1) lookup ratio < 3, got ${queryRatio.toFixed(2)} (${mSmall.queryMs.toFixed(2)}ms vs ${mLarge.queryMs.toFixed(2)}ms)`);
      assert.ok(mLarge.openMs < Math.max(mSmall.openMs * 3, 25), `open time scaled unexpectedly (${mSmall.openMs.toFixed(2)}ms vs ${mLarge.openMs.toFixed(2)}ms)`);
    });
  });
});
