// SPEC-19 C-8: `npm run build` deletes each dist first, so no file of an older layout, such as a
// forwarding file of the old source root, stays in a dist that a tarball carries.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copySourceTree } from "./source-fixture.mjs";

test("npm run build removes a file that no build emits from every dist", () => {
  const dir = mkdtempSync(join(tmpdir(), "rhz-build-clean-"));
  try {
    const fixture = copySourceTree(dir, { tools: ["clean-dist.mjs"] });
    const planted = [join(fixture.ts, "dist/set.js"), join(fixture.ts, "packages/store/dist/storage/old.js")];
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
