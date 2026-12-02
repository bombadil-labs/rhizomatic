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
    /names test\/support\/missing\.ts, which is no \.ts or \.mjs file/,
  );
  refused(
    (r) => r.runtime["test/store-digest.test.ts"].files.push("test/support"),
    /the runtime record of test\/store-digest\.test\.ts names test\/support, which is no \.ts or \.mjs file/,
  );
});

test("a runtime input counts: a recorded subprocess source changes the bucket", () =>
  refused(
    (r) => r.runtime["test/sqlite-store-bundles.test.ts"].sources.push("packages/peer.ts"),
    /the record gives test\/sqlite-store-bundles\.test\.ts the bucket store-sqlite; its imports give integration/,
  ));

test("the two fixed points of C-10 hold", () =>
  refused(
    (r) => {
      r.runtime["test/package-entries.test.ts"].sources.push("packages/peer.ts");
      r.tests["test/package-entries.test.ts"] = "integration";
    },
    /the rule gives test\/package-entries\.test\.ts the bucket integration; C-10 fixes aggregate/,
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

test("the rule follows support files, counts the first source module that it reaches, stops at an aggregate entry, and refuses forms that it does not read", () => {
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
        "test/support/s.ts": 'export { ReactorX as x } from "../../packages/peer/src/reactor/reactor.js";',
        "test/b.test.ts": 'import type { X } from "../packages/algebra/src/delta/set.js"; export type Y = X;',
        "test/c.test.ts": 'import "../src/index.js"; import "../packages/store-sqlite/src/storage/sqlite-store.js";',
      }),
      { "test/a.test.ts": "peer", "test/b.test.ts": "algebra", "test/c.test.ts": "aggregate" },
    );
    // A tier package name counts as the entry that it names.
    assert.deepEqual(
      plant({
        "test/e.test.ts": 'import { openStore } from "rhizomatic-store"; void openStore;',
        "test/f.test.ts": 'import type { X } from "rhizomatic-store/driver"; import "rhizomatic-store-sqlite"; export type Y = X;',
        "test/g.test.ts": 'import "rhizomatic-peer/node/http"; import "rhizomatic-store-sqlite";',
      }),
      { "test/e.test.ts": "store", "test/f.test.ts": "store-sqlite", "test/g.test.ts": "integration" },
    );
    for (const [text, pattern] of [
      ['const m = require("../packages/algebra/src/delta/set.js");', /test\/d\.test\.ts: a require call, which the check does not read/],
      ['import "rhizomatic";', /test\/d\.test\.ts: an import of rhizomatic, which the check does not read/],
      ['import "rhizomatic/node";', /test\/d\.test\.ts: an import of rhizomatic\/node, which the check does not read/],
      ['import "rhizomatic-peer/nothing";', /rhizomatic-peer has no entry \.\/nothing/],
      ['import "@bombadil/rhizomatic-peer";', /test\/d\.test\.ts: imports @bombadil\/rhizomatic-peer, a former name\. Import rhizomatic-peer$/],
      ['import "@bombadil/rhizomatic/node";', /test\/d\.test\.ts: imports @bombadil\/rhizomatic\/node, a former name\. Import rhizomatic\/node$/],
      ['import "rhizomatic-other";', /test\/d\.test\.ts: an import of rhizomatic-other, which the check does not read/],
      ['import x = require("../packages/algebra/src/delta/set.js");', /test\/d\.test\.ts: an import-equals form/],
      ['import "./missing.js";', /test\/d\.test\.ts: unresolved local import \.\/missing\.js/],
      ['const p = "../packages/algebra/src/delta/set.js"; await import(p);', /test\/d\.test\.ts starts a process, bundles or loads a computed module, and has no runtime record/],
      ['import { spawnSync } from "node:child_process"; spawnSync("x");', /test\/d\.test\.ts starts a process/],
      ['import ts from "typescript"; export const t = ts;', /test\/d\.test\.ts starts a process/],
    ])
      assert.throws(() => plant({ "test/d.test.ts": text }), pattern);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A copy of the tree with planted test files in place of the real ones.
function planted(run) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-test-packages-"));
  try {
    const { ts } = copySourceTree(dir);
    const plant = (files) => {
      rmSync(join(ts, "test"), { recursive: true, force: true });
      for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(ts, path)), { recursive: true });
        writeFileSync(join(ts, path), text);
      }
    };
    run(plant, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a runtime import of child_process under either spelling needs a runtime record, and a type-only import does not", () =>
  planted((plant, dir) => {
    for (const spelling of ["child_process", "node:child_process"]) {
      plant({ "test/d.test.ts": `import { spawnSync } from "${spelling}"; import "../packages/algebra/src/delta/set.js"; spawnSync("x");` });
      assert.throws(() => deriveTestPackages({ runtime: {} }, dir), /test\/d\.test\.ts starts a process/);
    }
    for (const text of [
      'import type { ChildProcess } from "node:child_process"; import "../packages/algebra/src/delta/set.js"; export type C = ChildProcess;',
      'import { type ChildProcess } from "child_process"; import "../packages/algebra/src/delta/set.js"; export type C = ChildProcess;',
    ]) {
      plant({ "test/d.test.ts": text });
      assert.deepEqual(deriveTestPackages({ runtime: {} }, dir), { "test/d.test.ts": "algebra" });
    }
  }));

test("a support barrel and a helper that import each other give every test the same packages, in either order of visit", () =>
  planted((plant, dir) => {
    const support = {
      "test/support/barrel.ts": 'export { helper } from "./helper.js"; export type { Reactor } from "../../packages/peer/src/reactor/reactor.js";',
      "test/support/helper.ts":
        'import type { Reactor } from "./barrel.js"; import type { Delta } from "../../packages/algebra/src/delta/types.js"; export const helper = (r?: Reactor, d?: Delta) => [r, d];',
    };
    plant({ ...support, "test/a.test.ts": 'import { helper } from "./support/barrel.js"; helper();', "test/b.test.ts": 'import { helper } from "./support/helper.js"; helper();' });
    assert.deepEqual(deriveTestPackages({ runtime: {} }, dir), { "test/a.test.ts": "peer", "test/b.test.ts": "peer" });
    plant({ ...support, "test/a.test.ts": 'import { helper } from "./support/helper.js"; helper();', "test/b.test.ts": 'import { helper } from "./support/barrel.js"; helper();' });
    assert.deepEqual(deriveTestPackages({ runtime: {} }, dir), { "test/a.test.ts": "peer", "test/b.test.ts": "peer" });
  }));

test("a local import of a file kind that the check does not read fails", () =>
  planted((plant, dir) => {
    for (const [file, text] of [
      ["test/support/h.cjs", 'module.exports = require("../../packages/peer/src/reactor/reactor.js");'],
      ["test/support/h.json", "{}"],
      ["test/support/h.js", 'export * from "../../packages/peer/src/reactor/reactor.js";'],
    ]) {
      const name = file.split("/").pop();
      plant({ [file]: text, "test/d.test.ts": `import "./support/${name}"; import "../packages/algebra/src/delta/set.js";` });
      assert.throws(
        () => deriveTestPackages({ runtime: {} }, dir),
        new RegExp(`test/d\\.test\\.ts: a local import of \\./support/${name.replace(".", "\\.")}, a file kind that the check does not read`),
      );
    }
    plant({ "test/support/dir/x.ts": "", "test/d.test.ts": 'import "./support/dir"; import "../packages/algebra/src/delta/set.js";' });
    assert.throws(() => deriveTestPackages({ runtime: {} }, dir), /a file kind that the check does not read/);
  }));

test("the fixed point of sqlite-store.test.ts holds", () =>
  planted((plant, dir) => {
    plant({
      "test/sqlite-store.test.ts": 'import "../packages/algebra/src/delta/set.js";',
      "test/package-entries.test.ts": 'import "../src/index.js";',
    });
    assert.throws(
      () => checkTestPackages({ format: "rhizomatic-test-packages/1", tests: {}, runtime: {} }, dir),
      /the rule gives test\/sqlite-store\.test\.ts the bucket algebra; C-10 fixes integration/,
    );
  }));
