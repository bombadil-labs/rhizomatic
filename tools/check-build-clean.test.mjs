// SPEC-19 C-8: `npm run build` deletes each dist first, so no file of an older layout, such as a
// forwarding file of the old source root, stays in a dist that a tarball carries.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packageDirectories } from "./package-boundary-scan.mjs";
import { copySourceTree } from "./source-fixture.mjs";

test("npm run build removes a file that no build emits from the dist of the aggregate and of every package", () => {
  const dir = mkdtempSync(join(tmpdir(), "rhz-build-clean-"));
  try {
    const fixture = copySourceTree(dir, { tools: ["clean-dist.mjs"] });
    const planted = [...new Set(Object.values(packageDirectories))].map((d) =>
      join(fixture.ts, d, "dist", "old-layout", "set.js"),
    );
    for (const file of planted) {
      mkdirSync(join(file, ".."), { recursive: true });
      writeFileSync(file, "export {};\n");
    }
    const run = spawnSync("npm", ["run", "build"], {
      cwd: fixture.ts,
      encoding: "utf8",
      timeout: 600_000,
      shell: process.platform === "win32",
    });
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
    for (const file of planted) assert.equal(existsSync(file), false, file);
    assert.ok(existsSync(join(fixture.ts, "dist/index.js")));
    assert.ok(existsSync(join(fixture.ts, "packages/store/dist/index.js")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the cleanup refuses a dist that is a file or a link, and deletes neither", () => {
  const dir = mkdtempSync(join(tmpdir(), "rhz-build-clean-kind-"));
  try {
    const fixture = copySourceTree(dir, { tools: ["clean-dist.mjs"] });
    const outside = join(dir, "outside");
    mkdirSync(outside);
    writeFileSync(join(outside, "keep.txt"), "keep\n");
    for (const make of [
      (at) => writeFileSync(at, "a file named dist\n"),
      (at) => symlinkSync(outside, at, "junction"),
    ]) {
      const at = join(fixture.ts, "packages/store/dist");
      rmSync(at, { recursive: true, force: true });
      make(at);
      const run = spawnSync(process.execPath, [join(dir, "tools/clean-dist.mjs"), "--ts", fixture.ts], {
        encoding: "utf8",
      });
      assert.equal(run.status, 1, run.stderr);
      assert.match(run.stderr, /packages\/store\/dist is not a directory; clean-dist deletes only a dist directory/);
      assert.ok(existsSync(at));
      assert.equal(readFileSync(join(outside, "keep.txt"), "utf8"), "keep\n");
      rmSync(at, { force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
