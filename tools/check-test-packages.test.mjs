import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { bucketOf, checkTestPackages, deriveTestPackages, recordPath } from "./check-test-packages.mjs";
import { copySourceTree } from "./source-fixture.mjs";

const record = () => JSON.parse(readFileSync(recordPath, "utf8"));
const refused = (edit, pattern) => {
  const r = record();
  edit(r);
  assert.throws(() => checkTestPackages(r), pattern);
};

test("the record of every test file passes", () => {
  const derived = checkTestPackages(record());
  assert.equal(derived["test/package-entries.test.ts"], "aggregate");
  assert.equal(derived["test/sqlite-store.test.ts"], "integration");
});

test("a record that gives a test file another bucket fails", () =>
  refused(
    (r) => (r.tests["test/set.test.ts"] = "peer"),
    /the record gives test\/set\.test\.ts the bucket peer; its imports give algebra/,
  ));

test("a test file with no entry fails, and an entry with no file fails", () => {
  refused((r) => delete r.tests["test/set.test.ts"], /test file has no bucket: test\/set\.test\.ts/);
  refused(
    (r) => (r.tests["test/missing.test.ts"] = "algebra"),
    /test package entry names no test file: test\/missing\.test\.ts/,
  );
});

test("a file that starts a process with no runtime record fails", () =>
  refused(
    (r) => delete r.runtime["test/sqlite-store-crash.test.ts"],
    /test\/sqlite-store-crash\.test\.ts starts a process, bundles or loads a computed module, and has no runtime record/,
  ));

test("a runtime record for a file with no runtime form fails, and one with no reason fails", () => {
  refused(
    (r) => (r.runtime["test/set.test.ts"] = { reason: "none", sources: ["index.ts"] }),
    /the runtime record of test\/set\.test\.ts names no file that a test reaches with a runtime form/,
  );
  refused(
    (r) => delete r.runtime["test/sqlite-store-crash.test.ts"].reason,
    /the runtime record of test\/sqlite-store-crash\.test\.ts has no reason/,
  );
  refused(
    (r) => r.runtime["test/sqlite-store-crash.test.ts"].files.push("test/support/missing.ts"),
    /names a missing file test\/support\/missing\.ts/,
  );
});

test("a runtime input counts: a recorded subprocess source changes the bucket", () =>
  refused(
    (r) => r.runtime["test/sqlite-store-bundles.test.ts"].sources.push("packages/peer.ts"),
    /the record gives test\/sqlite-store-bundles\.test\.ts the bucket store-sqlite; its imports give integration/,
  ));

test("the plan's two fixed points hold", () =>
  refused(
    (r) => {
      r.runtime["test/package-entries.test.ts"].sources.push("packages/peer.ts");
      r.tests["test/package-entries.test.ts"] = "integration";
    },
    /the rule gives test\/package-entries\.test\.ts the bucket integration; the plan fixes aggregate/,
  ));

test("a file that reads all production source counts every package, and a test with no covering package fails", () => {
  assert.equal(checkTestPackages(record())["test/reactor-deprecations.test.ts"], "integration");
  refused(
    (r) => delete r.runtime["test/reactor-deprecations.test.ts"].allSources,
    /test\/reactor-deprecations\.test\.ts reaches no source module; no package covers them/,
  );
});

test("the bucket is integration for peer with store-sqlite, else the package that may import the others", () => {
  const b = (...p) => bucketOf(new Set(p));
  assert.equal(b("peer", "store-sqlite"), "integration");
  assert.equal(b("aggregate", "peer", "store-sqlite"), "integration");
  assert.equal(b("algebra", "store"), "store");
  assert.equal(b("store", "store-sqlite"), "store-sqlite");
  assert.equal(b("store", "peer", "algebra"), "peer");
  assert.equal(b("command", "store-sqlite"), "command");
  assert.equal(b("aggregate", "algebra"), "aggregate");
  assert.equal(b(), undefined);
});

test("the rule follows support files, counts a forwarding file as its target, stops at an aggregate entry, and refuses forms that it does not read", () => {
  const dir = mkdtempSync(join(tmpdir(), "rhz-test-packages-"));
  try {
    const { ts } = copySourceTree(dir);
    const plant = (files) => {
      rmSync(join(ts, "test"), { recursive: true, force: true });
      for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(ts, path)), { recursive: true });
        writeFileSync(join(ts, path), text);
      }
      return deriveTestPackages({ tests: {}, runtime: {} }, dir);
    };
    assert.deepEqual(
      plant({
        "test/a.test.ts": 'import { x } from "./support/s.js"; export { x };',
        "test/support/s.ts": 'export { ReactorX as x } from "../../src/reactor.js";',
        "test/b.test.ts": 'import type { X } from "../src/set.js"; export type Y = X;',
        "test/c.test.ts": 'import "../src/index.js"; import "../src/storage/sqlite-store.js";',
      }),
      { "test/a.test.ts": "peer", "test/b.test.ts": "algebra", "test/c.test.ts": "aggregate" },
    );
    for (const [text, pattern] of [
      ['const m = require("../src/set.js");', /test\/d\.test\.ts: a require call, which the check does not read/],
      ['import "@bombadil/rhizomatic";', /test\/d\.test\.ts: an import of @bombadil\/rhizomatic, which the check does not read/],
      ['import x = require("../src/set.js");', /test\/d\.test\.ts: an import-equals form/],
      ['import "./missing.js";', /test\/d\.test\.ts: unresolved local import \.\/missing\.js/],
      ['const p = "../src/set.js"; await import(p);', /test\/d\.test\.ts starts a process, bundles or loads a computed module, and has no runtime record/],
      ['import { spawnSync } from "node:child_process"; spawnSync("x");', /test\/d\.test\.ts starts a process/],
      ['import ts from "typescript"; export const t = ts;', /test\/d\.test\.ts starts a process/],
    ])
      assert.throws(() => plant({ "test/d.test.ts": text }), pattern);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
