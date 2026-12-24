// Local SQLite store tests: scenes 1–2, parity, query plans, statement coverage, limits, refusals, locking and scale.

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import {
  decodeAssertion, encodeAssertion, GENERATION, PROFILE, sha256, signAssertion,
  type AssertionBody, type Pointer, type Target,
} from "../src/assertion.ts";
import {
  checkResponse, decideCoverage, inspectRequest, makeObservation, makeReceipt, makeRequest,
  responseType, type Cutoff, type IndexName, type Request,
} from "../src/coverage.ts";
import { encodeFile, readFile } from "../src/file.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { localStore, StoreError, type ContainerId, type StoreAnswer } from "../src/store.ts";
import { encodeValue, inspectValue, makeValue, type Value, type ValueInput, type ValueType } from "../src/value.ts";
import { ed25519Signer } from "../src/internal/ed25519.ts";
import { compareOctets } from "../src/internal/octets.ts";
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
  return { seed, key: ed25519Signer(seed).key };
}

function makeBody(opts: {
  author: Uint8Array; authored?: bigint | null; lower?: bigint | null; upper?: bigint | null; pointers: readonly Pointer[];
}) {
  const res = encodeAssertion({
    generation: GENERATION, profile: PROFILE, author: opts.author,
    authored: opts.authored ?? null, lower: opts.lower ?? null, upper: opts.upper ?? null, pointers: opts.pointers,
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
  container: ContainerId, revision: Uint8Array, index: IndexName, key: Value,
  opts: { at?: bigint | null; cutoffs?: readonly Cutoff[] } = {},
): Request {
  const r = makeRequest({
    generation: GENERATION, profile: PROFILE, source: container.source, revision,
    boundary: container.boundary, cutoffs: opts.cutoffs ?? [], at: opts.at ?? null, index, key,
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
  const optT = (t: bigint | null): ValueInput => t === null ? { kind: "none" } : { kind: "some", value: { kind: "time", microseconds: t } };
  const optS = (s: string | null): ValueInput => s === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: s } };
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
          if (ctx !== undefined && p.context !== (ctx.kind === "none" ? null : ctx.value.value)) continue;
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
  test("scene 1: import once from chapter 16 file, idempotent re-import, reopen, shared body storage", () => {
    withTempDir((dir) => {
      const filePath = join(dir, "lab.sqlite");
      const alice = makeKey();
      const bob = makeKey();
      const eng: ContainerId = { source: utf8("bombadil"), boundary: utf8("eng") };
      const res: ContainerId = { source: utf8("bombadil"), boundary: utf8("res") };

      const claimA = makeBody({ author: alice.key, authored: 1_000_000n, pointers: [{ role: "subject", target: { kind: "entity", name: utf8("release-1") }, context: null }] });
      const unsignedB = makeBody({ author: bob.key, authored: null, pointers: [{ role: "note", target: { kind: "text", value: "draft" }, context: null }] });
      const authorProofA = sign(claimA.bytes, "author", alice.seed);
      const cosignProofA = sign(claimA.bytes, "co-sign", bob.seed);
      const pack = encodeFile([claimA.bytes, unsignedB.bytes, authorProofA, cosignProofA]);
      const unpacked = readFile(pack.bytes);
      assert.ok(unpacked.ok);

      const store = localStore(filePath);
      const r1 = store.importItems(eng, unpacked.members);
      assert.ok(r1.ok);
      assert.equal(r1.rev, 1);
      assert.equal(r1.revision.length, 32);
      assert.equal(r1.created, true);
      assert.equal(r1.bodiesAdded, 2);
      assert.equal(r1.proofsAdded, 2);

      // Re-importing the exact same set adds nothing, makes no revision, and returns the same 32-octet coordinate.
      const r1Again = store.importItems(eng, unpacked.members);
      assert.ok(r1Again.ok);
      assert.equal(r1Again.rev, 1);
      assert.deepEqual(r1Again.revision, r1.revision);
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
      assert.deepEqual(reopened.head(eng)?.revision, r1.revision);
      const afterReopen = reopened.query([qEngProof, qEngUnsigned], { includeBodies: true });
      assert.deepEqual(afterReopen, beforeClose);

      const refProof = referenceAnswer(qEngProof, [claimA, unsignedB], [authorProofA, cosignProofA]);
      assert.deepEqual(assertComplete(afterReopen[0]!).rows, refProof.rows);
      assert.deepEqual(assertComplete(afterReopen[0]!).digest, refProof.digest);
      assert.deepEqual(assertComplete(afterReopen[0]!).bodies, [claimA.bytes]);

      const resImport = reopened.importItems(res, [claimA.bytes]);
      assert.ok(resImport.ok && resImport.rev === 1 && resImport.bodiesAdded === 1 && resImport.proofsAdded === 0);

      const qResBody = req(res, resImport.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claimA.ref }]]));
      const qResProof = req(res, resImport.revision, "proof", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claimA.ref }]]));
      const qResOther = req(res, resImport.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: unsignedB.ref }]]));
      const resAns = reopened.query([qResBody, qResProof, qResOther]);
      assert.deepEqual(assertComplete(resAns[0]!).rows, referenceAnswer(qResBody, [claimA], []).rows);
      assert.deepEqual(assertComplete(resAns[1]!).rows, referenceAnswer(qResProof, [claimA], []).rows);
      assert.deepEqual(assertComplete(resAns[2]!).rows, referenceAnswer(qResOther, [claimA], []).rows);
      reopened.close();

      const inspect = new DatabaseSync(filePath, { readOnly: true });
      const count = (inspect.prepare("SELECT count(*) AS c FROM bodies").get() as { c: number }).c;
      inspect.close();
      assert.equal(count, 2);
    });
  });

  test("scene 2: additive revisions, proofs-only revision, and content-committed revision coordinates", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "revs.sqlite"));
      const alice = makeKey();
      const bob = makeKey();
      const eng: ContainerId = { source: utf8("lab"), boundary: utf8("eng") };

      const claim1 = makeBody({ author: alice.key, authored: 100n, pointers: [{ role: "claim", target: { kind: "entity", name: utf8("target-x") }, context: null }] });
      const proof1 = sign(claim1.bytes, "author", alice.seed);
      const r1 = store.importItems(eng, [claim1.bytes, proof1]);
      assert.ok(r1.ok && r1.rev === 1);

      const qBody1 = req(eng, r1.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claim1.ref }]]));
      const qProof1 = req(eng, r1.revision, "proof", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claim1.ref }]]));
      const qIn1 = req(eng, r1.revision, "incoming", val(KEY_SCHEMA.rt, [["role", { kind: "text", value: "negates" }], ["target", { kind: "ref", address: claim1.ref }]]));
      const qAll1 = req(eng, r1.revision, "all", val(KEY_SCHEMA.all, []));
      const snap1 = store.query([qBody1, qProof1, qIn1, qAll1], { allowBatch: true });

      // Revision 2 adds ONLY a co-signer proof for claim1 (0 new bodies, 1 new proof -> must make rev 2).
      const proof2 = sign(claim1.bytes, "co-sign", bob.seed);
      const r2 = store.importItems(eng, [proof2]);
      assert.ok(r2.ok && r2.rev === 2 && r2.created && r2.bodiesAdded === 0 && r2.proofsAdded === 1);
      assert.notDeepEqual(r2.revision, r1.revision);

      // Revision 3 adds a withdrawal and correction.
      const withdrawal = makeBody({ author: alice.key, authored: 200n, pointers: [{ role: "negates", target: { kind: "ref", address: claim1.ref }, context: null }] });
      const correction = makeBody({ author: bob.key, authored: 250n, pointers: [{ role: "corrects", target: { kind: "ref", address: claim1.ref }, context: "review" }] });
      const r3 = store.importItems(eng, [withdrawal.bytes, correction.bytes]);
      assert.ok(r3.ok && r3.rev === 3 && r3.created && r3.bodiesAdded === 2 && r3.proofsAdded === 0);

      // Revision 1 answers are byte-for-byte identical after revisions 2 and 3 commit.
      assert.deepEqual(store.query([qBody1, qProof1, qIn1, qAll1], { allowBatch: true }), snap1);

      const qProof2 = req(eng, r2.revision, "proof", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: claim1.ref }]]));
      const qIn3 = req(eng, r3.revision, "incoming", val(KEY_SCHEMA.rt, [["role", { kind: "text", value: "negates" }], ["target", { kind: "ref", address: claim1.ref }]]));
      const qAll3 = req(eng, r3.revision, "all", val(KEY_SCHEMA.all, []));
      const snapLater = store.query([qProof2, qIn3, qAll3], { allowBatch: true });
      assert.deepEqual(assertComplete(snapLater[0]!).rows, referenceAnswer(qProof2, [claim1], [proof1, proof2]).rows);
      assert.deepEqual(assertComplete(snapLater[1]!).rows, referenceAnswer(qIn3, [claim1, withdrawal, correction], [proof1, proof2]).rows);
      assert.deepEqual(assertComplete(snapLater[2]!).rows, referenceAnswer(qAll3, [claim1, withdrawal, correction], [proof1, proof2]).rows);
      store.close();

      // Same imports in same order on a fresh file give identical coordinates; different content gives different coordinates.
      const mirror = localStore(join(dir, "mirror.sqlite"));
      const m1 = mirror.importItems(eng, [proof1, claim1.bytes]); // reversed order within batch -> same digest
      const m2 = mirror.importItems(eng, [proof2]);
      const m3 = mirror.importItems(eng, [correction.bytes, withdrawal.bytes]);
      assert.ok(m1.ok && m2.ok && m3.ok);
      assert.deepEqual(m1.revision, r1.revision);
      assert.deepEqual(m2.revision, r2.revision);
      assert.deepEqual(m3.revision, r3.revision);
      mirror.close();

      const diverged = localStore(join(dir, "diverged.sqlite"));
      const d1 = diverged.importItems(eng, [claim1.bytes]); // missing proof1 -> different rev 1 coordinate
      assert.ok(d1.ok);
      assert.notDeepEqual(d1.revision, r1.revision);
      diverged.close();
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
      const cOtherSource: ContainerId = { source: utf8("src-b"), boundary: utf8("bound-1") };
      const entTarget: Target = { kind: "entity", name: utf8("ent-1") };
      const ext1: Target = { kind: "external", scheme: "https", locator: "example.org/doc", version: "v1" };
      const ext2: Target = { kind: "external", scheme: "https", locator: "example.org/doc", version: "v2" };
      const bigNeg = -(1n << 100n);
      const bigPos = 1n << 100n;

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
      const p1Bad = new Uint8Array(p1a);
      p1Bad[p1Bad.length - 1] = p1Bad[p1Bad.length - 1]! ^ 0xff;
      const p3a = sign(b3.bytes, "author", k2.seed);
      const p4a = sign(b4.bytes, "author", k2.seed);

      // Import bodies in descending Ref order to verify returned `bodies` are explicitly sorted ascending.
      const rev1BodiesDesc = [b1, b2].sort((x, y) => compareOctets(y.ref, x.ref)).map((x) => x.bytes);
      const revA1 = store.importItems(cA, [...rev1BodiesDesc, p1a, p1Bad, p4a]);
      assert.ok(revA1.ok && revA1.rev === 1);
      const rev2BodiesDesc = [b3, b4].sort((x, y) => compareOctets(y.ref, x.ref)).map((x) => x.bytes);
      const revA2 = store.importItems(cA, [...rev2BodiesDesc, p1b, p3a]);
      assert.ok(revA2.ok && revA2.rev === 2);
      const revB1 = store.importItems(cB, [b1.bytes, b3.bytes, p3a]);
      assert.ok(revB1.ok && revB1.rev === 1);
      assert.ok(store.importItems(cOtherSource, [b2.bytes]).ok);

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
            // Returned bodies must be in strictly ascending Ref order.
            for (let j = 1; j < actual.bodies.length; j += 1) {
              assert.ok(compareOctets(sha256(actual.bodies[j - 1]!), sha256(actual.bodies[j]!)) < 0);
            }
          }
          const denied = store.query([req(snap.c, snap.rev, "all", val(KEY_SCHEMA.all, []), ts)])[0]!;
          assert.deepEqual(denied, { kind: "unavailable", qualification: 1 });
        }
      }

      // Two containers sharing boundary and revision coordinate in ONE query call stay distinct by source.
      const sameBoundaryPair = store.query([
        req(cA, revA1.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]])),
        req(cOtherSource, revA1.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]])),
      ]);
      assert.equal(sameBoundaryPair[0]!.kind, "complete");
      assert.deepEqual(sameBoundaryPair[1], { kind: "missing" });

      // Missing source, missing boundary, uncommitted revision all return "missing".
      const missingCases = [
        req({ source: utf8("unknown"), boundary: cA.boundary }, revA1.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]])),
        req({ source: cA.source, boundary: utf8("unknown") }, revA1.revision, "all", val(KEY_SCHEMA.all, [])),
        req(cA, new Uint8Array(32).fill(0x99), "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]])),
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
        assert.ok(cov.ok);
        assert.ok(checkResponse(q, cov.coverage, ans.rows, ans.bodies!).ok);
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
            if (name !== "queryAll") assert.doesNotMatch(detail, /\(container_id=\?\)/, `${name} must not bound by container_id alone: ${detail}`);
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
      const allowed = new Set<string>([...Object.values(STATEMENTS), ...DDL, ...Object.values(PRAGMAS), ...Object.values(TX), SCHEMA_CHECK_SQL]);
      const seen = new Set<string>();
      const origPrepare = DatabaseSync.prototype.prepare;
      const origExec = DatabaseSync.prototype.exec;
      DatabaseSync.prototype.prepare = function (sql: string) { seen.add(sql); return origPrepare.call(this, sql); };
      DatabaseSync.prototype.exec = function (sql: string) { seen.add(sql); return origExec.call(this, sql); };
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

describe("safe stops, open refusals, locking and integrity", () => {
  test("streaming iterate() and per-call budgets stop huge queries and imports early", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "limits.sqlite"));
      const k = makeKey();
      const c: ContainerId = { source: utf8("s"), boundary: utf8("b") };
      const sharedTarget: Target = { kind: "entity", name: utf8("popular") };
      const items: Uint8Array[] = [];
      const refs: Uint8Array[] = [];
      for (let i = 0; i < 2_000; i += 1) {
        const b = makeBody({
          author: k.key, authored: BigInt(i),
          pointers: [
            { role: "tag", target: sharedTarget, context: null },
            { role: "loc", target: { kind: "external", scheme: "https", locator: "shared.example/x", version: String(i) }, context: null },
          ],
        });
        items.push(b.bytes);
        refs.push(b.ref);
      }

      // Import limits bound item count and total input octets before writing.
      assert.throws(() => store.importItems(c, items, { candidates: 50 }), ExecutionLimit);
      assert.throws(() => store.importItems(c, items, { suppliedOctets: 10_000 }), ExecutionLimit);
      assert.equal(store.head(c), null);

      const r1 = store.importItems(c, items);
      assert.ok(r1.ok);

      const qAuthor = req(c, r1.revision, "author", val(KEY_SCHEMA.author, [["author", { kind: "key", key: k.key }]]));
      const qIncoming = req(c, r1.revision, "incoming", val(KEY_SCHEMA.t, [["target", sharedTarget]]));
      const qLocation = req(c, r1.revision, "location", val(KEY_SCHEMA.location, [["locator", { kind: "text", value: "shared.example/x" }], ["scheme", { kind: "text", value: "https" }]]));
      const qAll = req(c, r1.revision, "all", val(KEY_SCHEMA.all, []));

      // Step limit stops mid-iteration on every multi-row index without reading all 2,000 rows.
      for (const q of [qAuthor, qIncoming, qLocation, qAll]) {
        assert.throws(() => store.query([q], { allowBatch: true, limits: { steps: 1_000 } }), ExecutionLimit);
      }

      // outputOctets applies across rows and bodies of one request, and cumulatively across many requests.
      assert.throws(() => store.query([qAuthor], { limits: { outputOctets: 100_000 } }), ExecutionLimit);
      assert.throws(() => store.query([qAuthor], { includeBodies: true, limits: { outputOctets: 100_000 } }), ExecutionLimit);
      // Bodies count toward the same limit: a limit that the rows alone pass stops the call with bodies.
      const [whole] = store.query([qAuthor], { includeBodies: true });
      assert.ok(whole?.kind === "complete" && whole.bodies !== undefined);
      const bodyOctets = whole.bodies.reduce((n, body) => n + body.length, 0);
      const between = { outputOctets: whole.rows.length + Math.floor(bodyOctets / 2) };
      assert.doesNotThrow(() => store.query([qAuthor], { limits: between }));
      assert.throws(() => store.query([qAuthor], { includeBodies: true, limits: between }), ExecutionLimit);
      const manyBodyReqs = refs.map((r) => req(c, r1.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: r }]])));
      assert.throws(() => store.query(manyBodyReqs, { limits: { outputOctets: 100_000 } }), ExecutionLimit);
      assert.throws(() => store.query(manyBodyReqs, { limits: { keyColumns: 10 } }), ExecutionLimit);
      store.close();
    });
  });

  test("refuses empty, non-SQLite, foreign, triggered, drifted, wrong-format and truncated files; initializes empty-schema SQLite files", () => {
    withTempDir((dir) => {
      const empty = join(dir, "empty.sqlite");
      writeFileSync(empty, Buffer.alloc(0));
      assert.throws(() => localStore(empty), (e: unknown) => e instanceof StoreError && e.reason === "empty-file");
      assert.equal(readFileSync(empty).length, 0);

      const junk = join(dir, "junk.sqlite");
      writeFileSync(junk, "not a sqlite file at all");
      assert.throws(() => localStore(junk), (e: unknown) => e instanceof StoreError && e.reason === "not-sqlite");

      // Empty-schema SQLite file (as left by a crash during creation) initializes cleanly on reopen.
      const abortedCreate = join(dir, "aborted-create.sqlite");
      const adb = new DatabaseSync(abortedCreate);
      adb.exec("PRAGMA journal_mode = WAL; BEGIN IMMEDIATE; CREATE TABLE tmp (x INT); ROLLBACK;");
      adb.close();
      const recovered = localStore(abortedCreate);
      const k0 = makeKey();
      const b0 = makeBody({ author: k0.key, pointers: [{ role: "r", target: { kind: "text", value: "ok" }, context: null }] });
      assert.ok(recovered.importItems({ source: utf8("s"), boundary: utf8("b") }, [b0.bytes]).ok);
      recovered.close();

      // Foreign SQLite file stays byte-identical with no WAL/SHM sidecar created.
      const foreign = join(dir, "foreign.sqlite");
      const fdb = new DatabaseSync(foreign);
      fdb.exec("CREATE TABLE other (x INTEGER); INSERT INTO other VALUES (42);");
      fdb.close();
      const beforeForeign = readFileSync(foreign);
      assert.throws(() => localStore(foreign), (e: unknown) => e instanceof StoreError && e.reason === "foreign-database");
      assert.deepEqual(readFileSync(foreign), beforeForeign);
      assert.ok(!readdirSync(dir).includes("foreign.sqlite-wal"));

      const valid = join(dir, "valid.sqlite");
      const s = localStore(valid);
      assert.ok(s.importItems({ source: utf8("s"), boundary: utf8("b") }, [b0.bytes]).ok);
      s.close();
      const validBytes = readFileSync(valid);

      // Planted trigger, view, or altered index columns must be refused as foreign-database.
      const mutateSchema = (name: string, sql: string) => {
        const p = join(dir, name);
        writeFileSync(p, validBytes);
        const db = new DatabaseSync(p);
        db.exec(sql);
        db.close();
        assert.throws(() => localStore(p), (e: unknown) => e instanceof StoreError && e.reason === "foreign-database", name);
      };
      mutateSchema("trigger.sqlite", "CREATE TRIGGER t AFTER INSERT ON container_bodies BEGIN DELETE FROM container_bodies WHERE container_id <> NEW.container_id; END");
      mutateSchema("view.sqlite", "CREATE VIEW v AS SELECT 1 AS x");
      mutateSchema("bad-index.sqlite", "DROP INDEX idx_container_bodies_rev; CREATE INDEX idx_container_bodies_rev ON container_bodies (container_id)");

      // Wrong format marker and wrong profile marker both refuse as wrong-format.
      for (const [name, key, valStr] of [["wrong-fmt.sqlite", "format", "other.format"], ["wrong-prof.sqlite", "profile", "preview.99"]] as const) {
        const p = join(dir, name);
        writeFileSync(p, validBytes);
        const db = new DatabaseSync(p);
        db.prepare("UPDATE store_meta SET value = ? WHERE key = ?").run(valStr, key);
        db.close();
        assert.throws(() => localStore(p), (e: unknown) => e instanceof StoreError && e.reason === "wrong-format", name);
      }

      // Truncated header, mid-page, and full-page files.
      for (const [name, len] of [["trunc-hdr.sqlite", 64], ["trunc-mid.sqlite", validBytes.length - 512], ["trunc-page.sqlite", validBytes.length - 4096]] as const) {
        const p = join(dir, name);
        writeFileSync(p, validBytes.subarray(0, len));
        assert.throws(() => localStore(p), (e: unknown) => e instanceof StoreError && e.reason === "truncated", name);
      }

      for (const bad of ["", ":memory:", `${dir}/a\0b.sqlite`, `${dir}/\ud800.sqlite`, dir]) {
        assert.throws(() => localStore(bad), (e: unknown) => e instanceof StoreError && e.reason === "invalid-path");
      }
    });
  });

  test("maps writer lock contention to StoreError('locked') and detects swapped/damaged bodies and bad positions on read", () => {
    withTempDir((dir) => {
      const filePath = join(dir, "damage.sqlite");
      const k = makeKey();
      const c: ContainerId = { source: utf8("s"), boundary: utf8("b") };
      const tgt: Target = { kind: "text", value: "one" };
      const b1 = makeBody({ author: k.key, pointers: [{ role: "r", target: tgt, context: null }] });
      const b2 = makeBody({ author: k.key, pointers: [{ role: "r", target: { kind: "text", value: "two" }, context: null }] });
      const p1 = sign(b1.bytes, "author", k.seed);

      const s = localStore(filePath, { busyTimeoutMs: 50 });
      const r1 = s.importItems(c, [b1.bytes, p1]);
      assert.ok(r1.ok);

      // Lock contention from another writer maps to StoreError("locked").
      const blocker = new DatabaseSync(filePath);
      blocker.exec("BEGIN IMMEDIATE");
      try {
        assert.throws(() => s.importItems(c, [b2.bytes]), (e: unknown) => e instanceof StoreError && e.reason === "locked");
      } finally {
        blocker.exec("ROLLBACK");
        blocker.close();
      }

      // Invalid item refuses before BEGIN IMMEDIATE; container stays at rev 1.
      const badImport = s.importItems(c, [b2.bytes, new Uint8Array([0xff, 0xff])]);
      assert.ok(!badImport.ok && badImport.reason === "invalid-encoding" && badImport.member === 1);
      assert.equal(s.head(c)?.rev, 1);
      s.close();
      assert.throws(() => s.head(c), (e: unknown) => e instanceof StoreError && e.reason === "closed");

      const q1 = req(c, r1.revision, "body", val(KEY_SCHEMA.ref, [["ref", { kind: "ref", address: b1.ref }]]));
      const qIn = req(c, r1.revision, "incoming", val(KEY_SCHEMA.t, [["target", tgt]]));

      // Swapping body bytes with ANOTHER valid body triggers Ref mismatch -> StoreError("corrupt").
      const swapped = join(dir, "swapped.sqlite");
      writeFileSync(swapped, readFileSync(filePath));
      const dbSwap = new DatabaseSync(swapped);
      dbSwap.prepare("UPDATE bodies SET bytes = ? WHERE ref = ?").run(b2.bytes, b1.ref);
      dbSwap.close();
      const scSwap = localStore(swapped);
      assert.throws(() => scSwap.query([q1]), (e: unknown) => e instanceof StoreError && e.reason === "corrupt");
      scSwap.close();

      // Missing body row (foreign_keys OFF) -> StoreError("corrupt"), never empty.
      const missingBody = join(dir, "missing-body.sqlite");
      writeFileSync(missingBody, readFileSync(filePath));
      const dbMiss = new DatabaseSync(missingBody);
      dbMiss.exec("PRAGMA foreign_keys = OFF; DELETE FROM bodies;");
      dbMiss.close();
      const scMiss = localStore(missingBody);
      assert.throws(() => scMiss.query([q1]), (e: unknown) => e instanceof StoreError && e.reason === "corrupt");
      scMiss.close();

      // Pointer position equal to pointers.length (off-by-one) -> StoreError("corrupt").
      const badPos = join(dir, "bad-pos.sqlite");
      writeFileSync(badPos, readFileSync(filePath));
      const dbPos = new DatabaseSync(badPos);
      dbPos.prepare("UPDATE idx_incoming SET position = ?").run(b1.body.pointers.length);
      dbPos.close();
      const scPos = localStore(badPos);
      assert.throws(() => scPos.query([qIn]), (e: unknown) => e instanceof StoreError && e.reason === "corrupt");
      scPos.close();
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
        author: targetAuthor.key, authored: 500n,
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
