// Scene 3: crash recovery under SIGKILL mid-import leaves revision 1 intact and uncommitted revisions "missing".

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { encodeAssertion, GENERATION, PROFILE, signAssertion } from "../src/assertion.ts";
import { makeRequest } from "../src/coverage.ts";
import { encodeFile } from "../src/file.ts";
import { localStore, type ContainerId } from "../src/store.ts";
import { makeValue } from "../src/value.ts";
import { ed25519Signer } from "../src/internal/ed25519.ts";

const utf8 = (s: string) => new TextEncoder().encode(s);

function makeFixture(count: number, seedByte: number) {
  const seed = new Uint8Array(32).fill(seedByte);
  const { key } = ed25519Signer(seed);
  const items: Uint8Array[] = [];
  const refs: Uint8Array[] = [];
  for (let i = 0; i < count; i += 1) {
    const enc = encodeAssertion({
      generation: GENERATION, profile: PROFILE, author: key,
      authored: BigInt(i + 1), lower: null, upper: null,
      pointers: [{ role: "item", target: { kind: "entity", name: utf8(`e-${seedByte}-${i}`) }, context: null }],
    });
    assert.ok(enc.ok);
    items.push(enc.bytes);
    refs.push(enc.ref);
    if (i < 5) {
      const sig = signAssertion(enc.bytes, "author", seed);
      assert.ok(sig.ok);
      items.push(sig.proof);
    }
  }
  return { key, items, refs };
}

describe("scene 3: interrupted import crash recovery", () => {
  test("SIGKILL mid-import leaves revision 1 byte-identical and uncommitted revision missing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rhiz-store-crash-"));
    try {
      const eng: ContainerId = { source: utf8("lab"), boundary: utf8("eng") };
      const rev1Data = makeFixture(20, 0x11);
      const rev2Data = makeFixture(2500, 0x22);
      const rev2File = join(dir, "rev2.rhiz");
      writeFileSync(rev2File, encodeFile(rev2Data.items).bytes);

      const workerScript = join(dir, "worker.ts");
      const storeUrl = new URL("../src/store.ts", import.meta.url).href;
      const fileUrl = new URL("../src/file.ts", import.meta.url).href;
      writeFileSync(
        workerScript,
        [
          `import { readFileSync } from "node:fs";`,
          `import { readFile } from ${JSON.stringify(fileUrl)};`,
          `import { localStore } from ${JSON.stringify(storeUrl)};`,
          `const [dbPath, filePath] = process.argv.slice(2);`,
          `const file = readFile(new Uint8Array(readFileSync(filePath)));`,
          `if (!file.ok) throw new Error(file.reason);`,
          `const s = localStore(dbPath);`,
          `process.stdout.write("READY\\n");`,
          `s.importItems({ source: new TextEncoder().encode("lab"), boundary: new TextEncoder().encode("eng") }, file.members);`,
          `s.close();`,
          `process.stdout.write("DONE\\n");`,
        ].join("\n"),
      );

      const mkKey = (ref: Uint8Array) => {
        const v = makeValue({ kind: "record", fields: [["ref", { kind: "ref" }]] }, [["ref", { kind: "ref", address: ref }]]);
        assert.ok(v.ok);
        return v.value;
      };
      const allKey = makeValue({ kind: "record", fields: [] }, []);
      assert.ok(allKey.ok);

      // Prepare base DB with rev 1, and a reference DB with rev 1 + rev 2 to pin exact expected rev 2 coordinate and rows.
      const baseDb = join(dir, "base.sqlite");
      const s0 = localStore(baseDb);
      const r1 = s0.importItems(eng, rev1Data.items);
      assert.ok(r1.ok && r1.rev === 1);
      const qBody1 = makeRequest({ generation: 2, profile: "preview.1", source: eng.source, revision: r1.revision, boundary: eng.boundary, cutoffs: [], at: null, index: "body", key: mkKey(rev1Data.refs[0]!) });
      const qProof1 = makeRequest({ generation: 2, profile: "preview.1", source: eng.source, revision: r1.revision, boundary: eng.boundary, cutoffs: [], at: null, index: "proof", key: mkKey(rev1Data.refs[0]!) });
      const qAll1 = makeRequest({ generation: 2, profile: "preview.1", source: eng.source, revision: r1.revision, boundary: eng.boundary, cutoffs: [], at: null, index: "all", key: allKey.value });
      assert.ok(qBody1.ok && qProof1.ok && qAll1.ok);
      const expectedRev1 = s0.query([qBody1.request, qProof1.request, qAll1.request], { allowBatch: true });
      s0.close();

      const refDb = join(dir, "ref.sqlite");
      assert.equal(spawnSync("cp", [baseDb, refDb]).status, 0);
      const sRef = localStore(refDb);
      const r2Ref = sRef.importItems(eng, rev2Data.items);
      assert.ok(r2Ref.ok && r2Ref.rev === 2);
      const qAll2 = makeRequest({ generation: 2, profile: "preview.1", source: eng.source, revision: r2Ref.revision, boundary: eng.boundary, cutoffs: [], at: null, index: "all", key: allKey.value });
      const qBody2First = makeRequest({ generation: 2, profile: "preview.1", source: eng.source, revision: r2Ref.revision, boundary: eng.boundary, cutoffs: [], at: null, index: "body", key: mkKey(rev2Data.refs[0]!) });
      const qBody2Last = makeRequest({ generation: 2, profile: "preview.1", source: eng.source, revision: r2Ref.revision, boundary: eng.boundary, cutoffs: [], at: null, index: "body", key: mkKey(rev2Data.refs[rev2Data.refs.length - 1]!) });
      assert.ok(qAll2.ok && qBody2First.ok && qBody2Last.ok);
      const expectedRev2 = sRef.query([qBody2First.request, qBody2Last.request, qAll2.request], { allowBatch: true });
      sRef.close();

      // Run 12 kill points across staggered delays (<= 20 kills).
      const delaysMs = [0, 5, 10, 15, 25, 40, 60, 80, 100, 130, 160, 200];
      let sawRev1 = 0;
      for (let i = 0; i < delaysMs.length; i += 1) {
        const dbCopy = join(dir, `crash-${i}.sqlite`);
        assert.equal(spawnSync("cp", [baseDb, dbCopy]).status, 0);

        await new Promise<void>((resolve, reject) => {
          const child = spawn(process.execPath, [workerScript, dbCopy, rev2File], { stdio: ["ignore", "pipe", "pipe"] });
          let out = "";
          let timer: NodeJS.Timeout | null = null;
          child.stdout.on("data", (chunk: Buffer) => {
            out += chunk.toString("utf8");
            if (out.includes("READY") && timer === null) {
              timer = setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* already exited */ } }, delaysMs[i]!);
            }
          });
          child.on("error", reject);
          child.on("close", () => {
            if (timer !== null) clearTimeout(timer);
            resolve();
          });
        });

        const reopened = localStore(dbCopy);
        assert.deepEqual(reopened.query([qBody1.request, qProof1.request, qAll1.request], { allowBatch: true }), expectedRev1);
        const head = reopened.head(eng);
        assert.ok(head !== null);
        if (head.rev === 1) {
          sawRev1 += 1;
          assert.deepEqual(head.revision, r1.revision);
          // Uncommitted revision 2 MUST answer "missing", never an empty complete set.
          assert.deepEqual(
            reopened.query([qAll2.request, qBody2First.request], { allowBatch: true }),
            [{ kind: "missing" }, { kind: "missing" }],
          );
        } else {
          // If COMMIT completed before SIGKILL, revision 2 coordinate and all rows must match byte for byte.
          assert.equal(head.rev, 2);
          assert.deepEqual(head.revision, r2Ref.revision);
          assert.deepEqual(reopened.query([qBody2First.request, qBody2Last.request, qAll2.request], { allowBatch: true }), expectedRev2);
        }
        reopened.close();
      }
      assert.ok(sawRev1 >= 3, `expected at least 3 interrupted pre-commit imports, saw ${sawRev1}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
