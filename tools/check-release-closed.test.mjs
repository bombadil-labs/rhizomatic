// SPEC-19 C-14: no release runs between stage C and stage E. The local release command and the
// publish step of release.yml both refuse, each with a message that says why. Stage E removes
// both refusals and this test.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const ts = join(root, "implementations/ts");

test("the local release command refuses before it reads git or the manifest", () => {
  // It runs in an empty directory that is no checkout, so a command that did not refuse could
  // change nothing.
  const dir = mkdtempSync(join(tmpdir(), "rhz-release-closed-"));
  try {
    const run = spawnSync(
      process.execPath,
      ["--conditions=@bombadil/source", "--import", join(ts, "node_modules/tsx/dist/loader.mjs"), join(ts, "tools/release.ts"), "patch"],
      { cwd: dir, encoding: "utf8", timeout: 60_000 },
    );
    assert.equal(run.status, 1, run.stdout);
    assert.match(run.stderr, /^The release command is closed until SPEC-19 stage E\./);
    assert.match(run.stderr, /spec\/19-packages\.PROPOSAL\.md §10\.1, C-14/);
    // The refusal is all that it prints: it reached no git command and no npm command.
    assert.equal(run.stderr.trim().split("\n").length, 4, run.stderr);
    assert.equal(run.stdout, "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the publish step of release.yml exits with its reason before npm publish", () => {
  const text = readFileSync(join(root, ".github/workflows/release.yml"), "utf8");
  const step = text.slice(text.indexOf("- name: publish (OIDC trusted publishing)"));
  const run = step.slice(step.indexOf("run: |"));
  const refusal = run.indexOf("exit 1");
  assert.ok(refusal > 0, "the publish step has no refusal");
  assert.ok(refusal < run.indexOf("npm publish"), "the publish step publishes before it refuses");
  assert.match(run.slice(0, refusal), /echo "Publishing is closed until SPEC-19 stage E\."/);
});
