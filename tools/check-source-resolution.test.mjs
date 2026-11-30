// SPEC-19 C-4: every gate resolves a tier package name to its source, through the `source`
// export condition, never to the package's dist. Each resolver runs in a disposable copy of the
// source that has no dist at all (C-15), so a resolver that reads dist fails here.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { packageEntries, packageName, tsDirectory } from "./package-boundary-scan.mjs";
import { copySourceTree } from "./source-fixture.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const ts = createRequire(join(root, tsDirectory, "package.json"))("typescript");
// Every subpath of every tier package, with the key of its entry.
const specifiers = Object.entries(packageEntries).map(([key, e]) => [
  `${packageName(e.package)}${e.subpath === "." ? "" : e.subpath.slice(1)}`,
  key,
]);

function withFixture(run) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-source-resolution-"));
  try {
    const fixture = copySourceTree(dir, { contracts: ["contracts/command"] });
    const dists = readdirSync(join(fixture.ts, "packages")).filter((p) =>
      existsSync(join(fixture.ts, "packages", p, "dist")),
    );
    assert.deepEqual(dists, [], "the fixture holds no dist");
    assert.equal(existsSync(join(fixture.ts, "dist")), false, "the fixture holds no dist");
    run(fixture);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const want = (fixture, key) => realpathSync(fixture.path(key));
const node = (fixture, args) =>
  spawnSync(process.execPath, args, { cwd: fixture.ts, encoding: "utf8", timeout: 120_000 });

test("the TypeScript programs of the gates resolve each tier package name to its source", () =>
  withFixture((fixture) => {
    const config = ts.getParsedCommandLineOfConfigFile(join(fixture.ts, "tsconfig.json"), {}, {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => assert.fail(String(d.messageText)),
    });
    for (const [specifier, key] of specifiers) {
      const r = ts.resolveModuleName(specifier, join(fixture.ts, "test/x.ts"), config.options, ts.sys);
      assert.equal(r.resolvedModule?.resolvedFileName && realpathSync(r.resolvedModule.resolvedFileName), want(fixture, key), specifier);
    }
  }));

test("a Node child and a tsx child with --conditions=source resolve each tier package name to its source", () =>
  withFixture((fixture) => {
    const script = `for (const s of ${JSON.stringify(specifiers.map(([s]) => s))}) console.log(import.meta.resolve(s));`;
    for (const args of [
      ["--conditions=source", "--input-type=module", "-e", script],
      ["--conditions=source", "--import", "tsx", "--input-type=module", "-e", script],
    ]) {
      const run = node(fixture, args);
      assert.equal(run.status, 0, run.stderr);
      const got = run.stdout.trim().split("\n").map((u) => realpathSync(fileURLToPath(u)));
      assert.deepEqual(got, specifiers.map(([, key]) => want(fixture, key)), args.join(" "));
    }
  }));

test("esbuild, by its API and by its command line, bundles each tier package from its source", async () => {
  const { build } = await import(pathToFileURL(createRequire(join(root, tsDirectory, "package.json")).resolve("esbuild")).href);
  const dir = mkdtempSync(join(tmpdir(), "rhz-source-resolution-esbuild-"));
  try {
    const fixture = copySourceTree(dir, { contracts: ["contracts/command"] });
    const entry = join(fixture.ts, "test", "bundle-entry.ts");
    mkdirSync(dirname(entry), { recursive: true });
    writeFileSync(entry, specifiers.map(([s], i) => `import * as m${i} from "${s}";\nconsole.log(m${i});`).join("\n"));
    const inputs = (metafile) =>
      new Set(Object.keys(metafile.inputs).map((p) => realpathSync(join(fixture.ts, p))));
    const result = await build({
      entryPoints: [entry],
      absWorkingDir: fixture.ts,
      bundle: true,
      platform: "node",
      format: "esm",
      conditions: ["source"],
      external: ["better-sqlite3"],
      metafile: true,
      write: false,
      logLevel: "silent",
    });
    const byApi = inputs(result.metafile);
    const metafile = join(dir, "meta.json");
    const cli = spawnSync(
      join(fixture.ts, "node_modules", ".bin", "esbuild"),
      [entry, "--conditions=source", "--bundle", "--platform=node", "--format=esm", "--external:better-sqlite3", `--metafile=${metafile}`, `--outfile=${join(dir, "out.js")}`, "--log-level=error"],
      { cwd: fixture.ts, encoding: "utf8", timeout: 120_000 },
    );
    assert.equal(cli.status, 0, cli.stderr);
    const byCli = inputs(JSON.parse(readFileSync(metafile, "utf8")));
    for (const got of [byApi, byCli]) {
      for (const [specifier, key] of specifiers) assert.ok(got.has(want(fixture, key)), specifier);
      assert.deepEqual([...got].filter((p) => p.split(sep).includes("dist")), []);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("vitest resolves each tier package name to the module that the source path loads", () =>
  withFixture((fixture) => {
    const lines = specifiers.flatMap(([s, key], i) => {
      const path = relative(join(fixture.ts, "test"), fixture.path(key)).split(sep).join("/").replace(/\.ts$/, ".js");
      return [`import * as name${i} from "${s}";`, `import * as path${i} from "./${path}";`];
    });
    const checks = specifiers.map(
      ([s], i) =>
        `  expect(Object.keys(name${i}).length, ${JSON.stringify(s)}).toBeGreaterThan(0);\n  for (const k of Object.keys(name${i})) expect((name${i} as Record<string, unknown>)[k], ${JSON.stringify(s)} + " " + k).toBe((path${i} as Record<string, unknown>)[k]);`,
    );
    mkdirSync(join(fixture.ts, "test"), { recursive: true });
    writeFileSync(
      join(fixture.ts, "test", "resolution.test.ts"),
      `import { expect, it } from "vitest";\n${lines.join("\n")}\nit("resolves to source", () => {\n${checks.join("\n")}\n});\n`,
    );
    const run = node(fixture, [join(fixture.ts, "node_modules", "vitest", "vitest.mjs"), "run", "test/resolution.test.ts"]);
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  }));

// The npm scripts that start tsx or esbuild name the source condition. The test children run
// in the gates, and a child without the condition fails there when no dist exists.
test("every tsx and esbuild launch of the npm scripts names --conditions=source", () => {
  const scripts = JSON.parse(readFileSync(join(root, tsDirectory, "package.json"), "utf8")).scripts;
  let sites = 0;
  for (const [name, line] of Object.entries(scripts))
    for (const m of line.matchAll(/(?:^|&& |\/)(tsx|esbuild) (\S+)/g)) {
      assert.equal(m[2], "--conditions=source", `${name}: ${m[0]}`);
      sites++;
    }
  assert.ok(sites > 20, `${sites} launches`);
});
