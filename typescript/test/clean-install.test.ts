// End-to-end clean-install test: build, pack, install outside the checkout, run CLI, import entries, typecheck consumer.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runFirstSession } from "./helpers/first-session.ts";

const PKG_DIR = fileURLToPath(new URL("..", import.meta.url));
const TSC = join(PKG_DIR, "node_modules", ".bin", "tsc");
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const NETWORK_ERR = /ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|ECONNREFUSED|ECONNRESET|ERR_SOCKET_TIMEOUT|fetch failed|network/i;

function runCmd(cmd: string, args: readonly string[], cwd: string) {
  return spawnSync(cmd, args, { cwd, encoding: "utf8", timeout: 120_000 });
}

test("packed tarball installs cleanly outside checkout and runs CLI, exports and types", (t) => {
  const packDir = mkdtempSync(join(tmpdir(), "rhizomatic-pack-"));
  const projDir = mkdtempSync(join(tmpdir(), "rhizomatic-install-"));
  const workDir = mkdtempSync(join(tmpdir(), "rhizomatic-session-"));
  try {
    const build = runCmd(NPM, ["--prefix", PKG_DIR, "run", "build"], PKG_DIR);
    assert.equal(build.status, 0, `npm run build failed:\n${build.stderr}\n${build.stdout}`);

    const pack = runCmd(NPM, ["pack", "--pack-destination", packDir], PKG_DIR);
    assert.equal(pack.status, 0, `npm pack failed:\n${pack.stderr}\n${pack.stdout}`);
    const tarballs = readdirSync(packDir).filter((f) => f.endsWith(".tgz"));
    assert.equal(tarballs.length, 1, `expected 1 tarball in ${packDir}, found ${tarballs.join(", ")}`);
    const tarball = join(packDir, tarballs[0]!);

    writeFileSync(join(projDir, "package.json"), JSON.stringify({ name: "clean-install-check", private: true, type: "module" }));
    const install = runCmd(
      NPM,
      ["install", "--prefix", projDir, "--ignore-scripts", "--omit=dev", "--no-audit", "--no-fund", tarball],
      projDir,
    );
    if (install.status !== 0) {
      if (NETWORK_ERR.test(install.stderr)) {
        t.skip(`network unavailable for npm install of @noble/ed25519: ${install.stderr.trim().split("\n")[0]}`);
        return;
      }
      assert.fail(`npm install failed (status ${install.status}):\n${install.stderr}\n${install.stdout}`);
    }

    // Verify tarball layout inside node_modules: dist, programs, licences, README present; src/test/trials absent.
    const installed = join(projDir, "node_modules", "rhizomatic-alg2");
    for (const mustExist of ["dist", "programs", "LICENSE-MIT", "LICENSE-APACHE", "README.md"]) {
      assert.equal(existsSync(join(installed, mustExist)), true, `missing ${mustExist} in installed package`);
    }
    for (const mustNotExist of ["src", "test", "trials"]) {
      assert.equal(existsSync(join(installed, mustNotExist)), false, `unexpected ${mustNotExist} in installed package`);
    }

    // Run the installed binary directly and execute the full First session from typescript/README.md with no ExperimentalWarning.
    const binPath = join(projDir, "node_modules", ".bin", "rhizomatic");
    const help = runCmd(binPath, ["--help"], projDir);
    assert.equal(help.status, 0, `installed bin --help failed:\n${help.stderr}`);
    assert.doesNotMatch(help.stderr, /ExperimentalWarning/);

    runFirstSession({
      workDir,
      cliCmd: binPath,
      programsDir: join(installed, "programs"),
      cwd: projDir,
      forbidExperimentalWarning: true,
    });

    const guide = readFileSync(join(installed, "README.md"), "utf8");
    const first = guide.split("## A first application\n")[1]?.split("\n## ")[0];
    assert.ok(first);
    const example = Array.from(first.matchAll(/```js\n([\s\S]*?)\n```/g), m => m[1]).join("\n");
    writeFileSync(join(projDir, "first.mjs"), example);
    const demo = runCmd(process.execPath, ["first.mjs"], projDir);
    assert.equal(demo.status, 0, demo.stderr);
    assert.deepEqual(demo.stdout.trim().split(/\r?\n/), [
      "Original delay in ms 900", "Alerts at 800 and 1000 ms 1 0", "Reports before and after withdrawal 1 0",
    ]);

    // Import all public entries from the installed package and verify internal paths stay blocked.
    const entries = Object.keys(JSON.parse(readFileSync(join(installed, "package.json"), "utf8")).exports).map(key => key.slice(2));
    const importScript = join(projDir, "check-imports.mjs");
    writeFileSync(importScript, [
      `import assert from "node:assert/strict";`,
      `import { registerHooks } from "node:module";`,
      `const loaded = new Set();`,
      `const guard = registerHooks({ load(url, context, next) {`,
      `  loaded.add(url);`,
      `  return next(url, context);`,
      `}});`,
      `await import("rhizomatic-alg2/algebra");`,
      `await import("rhizomatic-alg2/result");`,
      `assert.ok(!loaded.has("node:sqlite"), "algebra or result loaded SQLite");`,
      `await import("rhizomatic-alg2/store");`,
      `guard.deregister();`,
      `const dist = import.meta.resolve("rhizomatic-alg2/algebra");`,
      `assert.ok(loaded.has(dist), "the import guard missed algebra");`,
      `for (const file of ["support", "verify", "replay", "retain", "calculation"]) {`,
      `  assert.ok(!loaded.has(new URL("internal/" + file + ".js", dist).href), "basic imports loaded " + file);`,
      `}`,
      `for (const entry of ${JSON.stringify(entries)}) {`,
      `  const mod = await import(\`rhizomatic-alg2/\${entry}\`);`,
      `  assert.ok(Object.keys(mod).length > 0, \`empty export for \${entry}\`);`,
      `}`,
      `for (const blocked of ["internal/value/rep", "internal/value/rep.js", "dist/internal/value/rep.js", "internal/store/index", "dist/internal/store/index.js", "src/internal/value/rep.ts"]) {`,
      `  await assert.rejects(import(\`rhizomatic-alg2/\${blocked}\`), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" }, \`expected \${blocked} to be blocked\`);`,
      `}`,
    ].join("\n"));
    const imp = runCmd(process.execPath, [importScript], projDir);
    assert.equal(imp.status, 0, `installed entry import check failed:\n${imp.stderr}\n${imp.stdout}`);

    // Type-only consumer compiling against the emitted .d.ts files with noEmit.
    writeFileSync(join(projDir, "type-check.ts"), [
      `import { checkProgram, runProgramObserved, type ProgramPlan } from "rhizomatic-alg2/algebra";`,
      `import { localStore, type Store } from "rhizomatic-alg2/store";`,
      `import { encodeAssertion, type AssertionBody } from "rhizomatic-alg2/assertion";`,
      `import { encodeProgram, T, E, Op, Red, Rule, rel, importFrom, type ProgramSpec } from "rhizomatic-alg2/author";`,
      `export type Checked = [typeof checkProgram, typeof runProgramObserved, ProgramPlan, typeof localStore, Store, typeof encodeAssertion, AssertionBody, typeof encodeProgram, typeof T, typeof E, typeof Op, typeof Red, typeof Rule, typeof rel, typeof importFrom, ProgramSpec];`,
    ].join("\n") + "\n");
    writeFileSync(join(projDir, "tsconfig.json"), JSON.stringify({
      compilerOptions: { target: "es2024", module: "nodenext", moduleResolution: "nodenext", strict: true, noEmit: true },
      include: ["type-check.ts"],
    }));
    const tc = runCmd(TSC, ["--noEmit", "--project", join(projDir, "tsconfig.json")], projDir);
    assert.equal(tc.status, 0, `consumer tsc --noEmit failed:\n${tc.stderr}\n${tc.stdout}`);
  } finally {
    rmSync(packDir, { recursive: true, force: true });
    rmSync(projDir, { recursive: true, force: true });
    rmSync(workDir, { recursive: true, force: true });
  }
});
