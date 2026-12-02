// SPEC-19 C-4: every gate resolves a tier package name to its source, through the
// `rhizomatic-source` export condition, never to the package's dist. Each resolver runs in a disposable copy of the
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

test("a Node child and a tsx child with --conditions=rhizomatic-source resolve each tier package name to its source", () =>
  withFixture((fixture) => {
    const script = `for (const s of ${JSON.stringify(specifiers.map(([s]) => s))}) console.log(import.meta.resolve(s));`;
    for (const args of [
      ["--conditions=rhizomatic-source", "--input-type=module", "-e", script],
      ["--conditions=rhizomatic-source", "--import", "tsx", "--input-type=module", "-e", script],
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
      conditions: ["rhizomatic-source"],
      external: ["better-sqlite3"],
      metafile: true,
      write: false,
      logLevel: "silent",
    });
    const byApi = inputs(result.metafile);
    const metafile = join(dir, "meta.json");
    const cli = spawnSync(
      join(fixture.ts, "node_modules", ".bin", "esbuild"),
      [entry, "--conditions=rhizomatic-source", "--bundle", "--platform=node", "--format=esm", "--external:better-sqlite3", `--metafile=${metafile}`, `--outfile=${join(dir, "out.js")}`, "--log-level=error"],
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
test("every tsx and esbuild launch of the npm scripts names --conditions=rhizomatic-source", () => {
  const scripts = JSON.parse(readFileSync(join(root, tsDirectory, "package.json"), "utf8")).scripts;
  let sites = 0;
  for (const [name, line] of Object.entries(scripts))
    for (const m of line.matchAll(/(?:^|&& |\/)(tsx|esbuild) (\S+)/g)) {
      assert.equal(m[2], "--conditions=rhizomatic-source", `${name}: ${m[0]}`);
      sites++;
    }
  assert.ok(sites > 20, `${sites} launches`);
});

// Every child launch of tsx, and every esbuild call, in the tools and the tests names the source
// condition. A launch is found by its text: the word tsx as an argument, a path to tsx's command
// line, loader or .bin file, a shell line with --import tsx, or an esbuild build call. The check
// refuses a launch in a form that it does not read.
export function launchSites(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const sites = [];
  const refuse = (node, why) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    throw new Error(`${file}:${line + 1}: ${why}: ${node.getText(source).slice(0, 80)}`);
  };
  const at = (node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`;
  const hasCondition = (node) => {
    let found = false;
    const visit = (n) => {
      if (ts.isStringLiteralLike(n) && n.text === "--conditions=rhizomatic-source") found = true;
      ts.forEachChild(n, visit);
    };
    visit(node);
    return found;
  };
  const pathCall = (n) =>
    (ts.isCallExpression(n) &&
      ts.isIdentifier(n.expression) &&
      ["join", "resolve", "fileURLToPath", "pathToFileURL"].includes(n.expression.text)) ||
    ts.isNewExpression(n) ||
    ts.isPropertyAccessExpression(n) ||
    ts.isParenthesizedExpression(n);
  // The launch that a value names: the array that holds it, or the call that takes it, through a
  // path helper or a constant.
  const launchOf = (node) => {
    let n = node;
    while (n.parent && pathCall(n.parent)) n = n.parent;
    const p = n.parent;
    if (ts.isArrayLiteralExpression(p)) return [p];
    if (ts.isConditionalExpression(p) && ts.isCallExpression(p.parent)) return [p.parent];
    if (ts.isCallExpression(p)) return [p];
    if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) {
      const uses = [];
      const visit = (m) => {
        if (ts.isIdentifier(m) && m.text === p.name.text && m !== p.name) {
          let u = m;
          while (u.parent && (ts.isConditionalExpression(u.parent) || ts.isParenthesizedExpression(u.parent))) u = u.parent;
          if (ts.isCallExpression(u.parent) && u.parent.arguments.includes(u)) uses.push(u.parent);
          else refuse(m, "a use of a launch constant that the check does not read");
        }
        ts.forEachChild(m, visit);
      };
      visit(source);
      if (uses.length === 0) refuse(node, "a launch constant that no call uses");
      return uses;
    }
    return refuse(node, "a launch form that the check does not read");
  };
  // The argument arrays of a launch: the array itself, or each array that a call takes, directly,
  // in a conditional, or through a constant.
  const arraysOf = (launch) => {
    if (ts.isArrayLiteralExpression(launch)) return [launch];
    const out = [];
    const take = (n) => {
      if (ts.isArrayLiteralExpression(n)) out.push(n);
      else if (ts.isConditionalExpression(n)) (take(n.whenTrue), take(n.whenFalse));
      else if (ts.isParenthesizedExpression(n)) take(n.expression);
      else if (ts.isIdentifier(n)) {
        const visit = (m) => {
          if (ts.isVariableDeclaration(m) && ts.isIdentifier(m.name) && m.name.text === n.text && m.initializer)
            take(m.initializer);
          ts.forEachChild(m, visit);
        };
        visit(source);
      }
    };
    for (const a of launch.arguments ?? []) take(a);
    return out;
  };
  // Node reads a flag only before the script: the condition comes before the first argument that
  // is not a flag, a flag's value, or the launched command itself.
  const before = (array, command) => {
    const items = array.elements;
    for (let i = 0; i < items.length; i++) {
      const e = items[i];
      const text = ts.isStringLiteralLike(e) ? e.text : undefined;
      if (text === "--conditions=rhizomatic-source") return true;
      if (command.pos >= e.pos && command.end <= e.end) continue;
      if (text === "--import" || text === "--require") {
        i++;
        continue;
      }
      if (text?.startsWith("-") && text !== "-e" && text !== "--eval") continue;
      return false;
    }
    return false;
  };
  const tsxLaunch = (node, launch) =>
    arraysOf(launch).some((array) => hasCondition(array) && before(array, node));
  // The bindings of the esbuild module: an import of "esbuild" or a require of it.
  const esbuildCalls = new Set();
  const visitBindings = (node) => {
    if (ts.isImportDeclaration(node) && node.moduleSpecifier.text === "esbuild") {
      const c = node.importClause;
      if (c?.name) esbuildCalls.add(`${c.name.text}.build`);
      if (c?.namedBindings && ts.isNamespaceImport(c.namedBindings))
        esbuildCalls.add(`${c.namedBindings.name.text}.build`);
      if (c?.namedBindings && ts.isNamedImports(c.namedBindings))
        for (const e of c.namedBindings.elements)
          if ((e.propertyName ?? e.name).text === "build") esbuildCalls.add(e.name.text);
    }
    if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      /\(\s*["']esbuild["']\s*\)/.test(node.initializer.getText(source))
    ) {
      if (ts.isIdentifier(node.name)) esbuildCalls.add(`${node.name.text}.build`);
      else if (ts.isObjectBindingPattern(node.name))
        for (const e of node.name.elements)
          if ((e.propertyName ?? e.name).getText(source) === "build") esbuildCalls.add(e.name.getText(source));
    }
    ts.forEachChild(node, visitBindings);
  };
  visitBindings(source);
  const visit = (node) => {
    if (ts.isStringLiteralLike(node)) {
      const t = node.text;
      const parent = node.parent;
      // The bare command name counts only as the command of a call.
      // A child-process call: a package lookup such as require.resolve is none.
      const command =
        ts.isCallExpression(parent) &&
        parent.arguments[0] === node &&
        ["spawn", "spawnSync", "execFile", "execFileSync", "fork", "exec", "execSync", "processOutput", "run"].includes(
          parent.expression.getText(source).split(".").pop(),
        );
      if (/--import tsx\b/.test(t)) {
        // The flag comes before the script: the first word after tsx that is no flag or flag value.
        const words = t.split(/\s+/);
        let script = words.indexOf("tsx", words.indexOf("--import")) + 1;
        while (script < words.length && words[script].startsWith("-"))
          script += words[script] === "--import" ? 2 : 1;
        const position = words.indexOf("--conditions=rhizomatic-source");
        if (position === -1 || position > script)
          refuse(node, "a shell launch of tsx with no --conditions=rhizomatic-source before its script");
        sites.push(at(node));
      } else if (t === "esbuild" && command) {
        if (!arraysOf(parent).some(hasCondition)) refuse(parent, "a launch of esbuild with no --conditions=rhizomatic-source");
        sites.push(at(node));
      } else if (t === "tsx" || /(^|\/)tsx\/dist\/[a-z]+\.mjs$|\.bin\/(tsx|esbuild)$/.test(t)) {
        const imported = ts.isImportDeclaration(parent) || (ts.isCallExpression(parent) && parent.expression.kind === ts.SyntaxKind.ImportKeyword);
        // A comparison with the text, as in this scanner, starts nothing.
        const compared = ts.isBinaryExpression(parent);
        // A package lookup, such as require.resolve or import.meta.resolve, starts nothing.
        const lookup = ts.isCallExpression(parent) && /\.resolve$/.test(parent.expression.getText(source));
        if (!imported && !compared && !lookup) {
          for (const launch of launchOf(node))
            if (t.endsWith("esbuild") ? !hasCondition(launch) : !tsxLaunch(node, launch))
              refuse(launch, "a launch of tsx or esbuild with no --conditions=rhizomatic-source before its script");
          sites.push(at(node));
        }
      }
    }
    if (ts.isCallExpression(node) && esbuildCalls.has(node.expression.getText(source))) {
      const options = node.arguments[0];
      const conditions =
        options && ts.isObjectLiteralExpression(options)
          ? options.properties.find((p) => p.name?.getText(source) === "conditions")
          : undefined;
      if (!options || !ts.isObjectLiteralExpression(options))
        refuse(node, "an esbuild call whose options the check does not read");
      if (!conditions || !/["']rhizomatic-source["']/.test(conditions.getText(source)))
        refuse(node, "an esbuild call with no source condition");
      sites.push(at(node));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return sites;
}

test("every child launch of tsx and every esbuild call of the tools and tests names the source condition", () => {
  const files = [
    // This file holds refused probes as data, so it is not scanned.
    ...readdirSync(join(root, "tools"))
      .filter((f) => /\.mjs$/.test(f) && f !== "check-source-resolution.test.mjs")
      .map((f) => join(root, "tools", f)),
    ...["tools", "test", "test/support", "demo"].flatMap((d) =>
      readdirSync(join(root, tsDirectory, d))
        .filter((f) => /\.(ts|mjs)$/.test(f))
        .map((f) => join(root, tsDirectory, d, f)),
    ),
  ];
  const sites = files.flatMap((f) => launchSites(readFileSync(f, "utf8"), relative(root, f).split(sep).join("/")));
  console.log(`launch sites: ${sites.join(" ")}`);
  assert.ok(sites.length >= 30, `${sites.length} launch sites`);
});

test("the launch scan refuses a launch without the condition and a form that it does not read", () => {
  for (const [text, pattern] of [
    ['spawnSync(process.execPath, ["--import", "tsx", "x.ts"]);', /no --conditions=rhizomatic-source/],
    ['spawnSync(process.execPath, ["--conditions=source", "--import", "tsx", "x.ts"]);', /no --conditions=rhizomatic-source/],
    ['spawnSync(process.execPath, ["--import", "tsx", "fixture.ts", "--conditions=rhizomatic-source"]);', /no --conditions=rhizomatic-source before its script/],
    ['spawnSync(join(root, "node_modules/.bin/tsx"), ["x.ts", "--conditions=rhizomatic-source"]);', /no --conditions=rhizomatic-source before its script/],
    ['spawnSync("esbuild", ["x.ts", "--bundle"]);', /a launch of esbuild with no --conditions=rhizomatic-source/],
    ['spawnSync("tsx", ["x.ts"]);', /no --conditions=rhizomatic-source/],
    ["exec('node --import tsx x.ts --conditions=rhizomatic-source');", /a shell launch of tsx with no --conditions=rhizomatic-source before its script/],
    ['const esbuild = require("esbuild"); esbuild.build({ entryPoints: ["x.ts"] });', /an esbuild call with no source condition/],
    ['spawnSync(join(root, "node_modules/.bin/tsx"), ["x.ts"]);', /no --conditions=rhizomatic-source/],
    ['const tsx = join(root, "node_modules/.bin/tsx"); spawnSync(tsx, ["x.ts"]);', /no --conditions=rhizomatic-source/],
    ['spawnSync(process.execPath, [join(ts, "node_modules/tsx/dist/cli.mjs"), "x.ts"]);', /no --conditions=rhizomatic-source/],
    ["exec('node --import tsx x.ts');", /a shell launch of tsx/],
    ['const tsx = join(root, "node_modules/.bin/tsx"); const all = { tsx };', /a use of a launch constant that the check does not read/],
    ['export const name = "tsx";', /a launch constant that no call uses/],
    ['run({ command: "tsx" });', /a launch form that the check does not read/],
    ['import { build } from "esbuild"; await build({ entryPoints: ["x.ts"] });', /an esbuild call with no source condition/],
    ['import { build } from "esbuild"; await build(options);', /an esbuild call whose options the check does not read/],
  ])
    assert.throws(() => launchSites(text, "probe.mjs"), pattern, text);
  assert.equal(launchSites('spawnSync(process.execPath, ["--conditions=rhizomatic-source", "--import", "tsx", "x.ts"]);', "probe.mjs").length, 1);
  assert.equal(launchSites('import { build } from "esbuild"; const fixture = { build() {} }; fixture.build();', "probe.mjs").length, 0);
  assert.equal(launchSites('spawnSync("esbuild", ["x.ts", "--bundle", "--conditions=rhizomatic-source"]);', "probe.mjs").length, 1);
  assert.equal(launchSites("exec('node --import tsx --conditions=rhizomatic-source x.ts');", "probe.mjs").length, 1);
  assert.equal(launchSites('const at = require.resolve("esbuild"); const url = import.meta.resolve("tsx");', "probe.mjs").length, 0);
  assert.equal(launchSites('spawnSync(process.execPath, [join(ts, "node_modules/tsx/dist/cli.mjs"), "--conditions=rhizomatic-source", "x.ts"]);', "probe.mjs").length, 1);
});
