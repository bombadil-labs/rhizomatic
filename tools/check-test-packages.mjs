#!/usr/bin/env node
// SPEC-19 C-10: contracts/test-packages.json gives each TypeScript test file one bucket. The check
// derives each bucket from the imports and refuses a record that differs, a test file with no
// entry and an entry with no file.
//
// The rule. From a test file it follows every import of a test, support, tool or demo file. It
// counts the first source module or entry that each import reaches. A compatibility forwarding
// file at the source root counts as its target, and the rule stops there. Each aggregate entry
// point counts as `aggregate`. A file that starts a process, bundles or loads a computed module
// (a runtime import of child_process, worker_threads, esbuild or the TypeScript compiler, with or
// without the node: prefix, or a dynamic import of a computed specifier) has a `runtime` record: a reason, and the source keys
// and files that it runs. `allSources` stands for every key of the package map, for a file that
// reads all production source. The rule follows those the same way. If the counted packages include `peer` and
// `store-sqlite`, the bucket is `integration`. Otherwise it is the counted package that may
// import every other counted package (PK-2). The check refuses every import form that it does
// not read. It stops mistakes; it does not prove that a runtime record is complete.
// `--record <file>` checks another record.
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  aggregateEntries,
  boundaryCards,
  packageDrivers,
  packageTiers,
  sourceMap,
  tsDirectory,
} from "./package-boundary-scan.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const buckets = [
  "algebra",
  "store",
  "store-sqlite",
  "peer",
  "command",
  "aggregate",
  "integration",
];
// The two buckets that the plan fixes. The rule must give them.
const fixedPoints = {
  "test/package-entries.test.ts": "aggregate",
  "test/sqlite-store.test.ts": "integration",
};
const sites = new Set(["child_process", "worker_threads", "esbuild", "typescript"]);
const slash = (path) => path.split(sep).join("/");

// Every *.test.ts file of the TypeScript directory, outside node_modules and dist.
export function testFiles(ts) {
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? ["node_modules", "dist"].includes(e.name)
          ? []
          : walk(join(dir, e.name))
        : e.name.endsWith(".test.ts")
          ? [slash(relative(ts, join(dir, e.name)))]
          : [],
    );
  return walk(ts).sort();
}

// The bucket of a set of counted packages, or undefined when no package covers the others.
export function bucketOf(counted) {
  if (counted.has("peer") && counted.has("store-sqlite")) return "integration";
  const covers = (p, q) =>
    p === q || packageTiers[q] < packageTiers[p] || packageDrivers[p] === q;
  return [...counted].find((p) => [...counted].every((q) => covers(p, q)));
}

export function deriveTestPackages(record, repository = root) {
  const ts = join(repository, tsDirectory);
  const typescript = createRequire(join(ts, "package.json"))("typescript");
  const map = sourceMap({ ts, cards: boundaryCards(repository) });
  const runtime = record.runtime ?? {};
  const fail = (message) => {
    throw new Error(message);
  };
  const parse = (path) =>
    typescript.createSourceFile(
      path,
      readFileSync(path, "utf8"),
      typescript.ScriptTarget.Latest,
      true,
    );
  // A forwarding file counts as the module that it forwards.
  const counted = (row) => {
    if (row.owner !== "aggregate" || aggregateEntries[row.key]) return row;
    const [statement, ...rest] = parse(row.path).statements;
    if (
      rest.length > 0 ||
      !typescript.isExportDeclaration(statement) ||
      !statement.moduleSpecifier
    )
      fail(`${row.key}: a forwarding file holds one export ... from`);
    const target = map.byPath.get(
      resolve(dirname(row.path), statement.moduleSpecifier.text.replace(/\.js$/, ".ts")),
    );
    if (!target) fail(`${row.key} forwards no source module`);
    return target;
  };
  const packageOf = (row) =>
    aggregateEntries[row.key] ? "aggregate" : counted(row).package;
  // The local file of a relative specifier: the .ts file for a .js specifier when it exists. It
  // must be a source module, or a regular .ts or .mjs file; the check reads no other kind.
  const target = (from, specifier) => {
    const path = resolve(dirname(from), specifier);
    const ts = path.replace(/\.js$/, ".ts");
    const at = specifier.endsWith(".js") && existsSync(ts) ? ts : path;
    const where = slash(relative(repository, from));
    if (!existsSync(at)) fail(`${where}: unresolved local import ${specifier}`);
    if (!map.byPath.has(at) && !(/\.(ts|mjs)$/.test(at) && statSync(at).isFile()))
      fail(`${where}: a local import of ${specifier}, a file kind that the check does not read`);
    return at;
  };
  // A type-only import or re-export: it starts nothing at runtime.
  const typeOnly = (node) => {
    const clause = typescript.isImportDeclaration(node) ? node.importClause : node;
    const named = typescript.isImportDeclaration(node) ? clause?.namedBindings : node.exportClause;
    return Boolean(
      node.isTypeOnly ||
        clause?.isTypeOnly ||
        (named?.elements?.length > 0 &&
          named.elements.every((e) => e.isTypeOnly) &&
          !node.importClause?.name),
    );
  };
  const direct = new Map();
  // What one file that is not a source module reaches by itself: the source rows, the local files,
  // and whether it has a runtime form. With a runtime record, its inputs count too.
  function directOf(path) {
    if (direct.has(path)) return direct.get(path);
    const result = { rows: new Set(), files: new Set(), site: false };
    const name = slash(relative(ts, path));
    const add = (to) => {
      const row = map.byPath.get(to);
      if (row) result.rows.add(row);
      else result.files.add(to);
    };
    const specifier = (text, type) => {
      if (text.startsWith(".")) return add(target(path, text));
      if (!type && sites.has(text.replace(/^node:/, ""))) result.site = true;
      if (text.startsWith("@bombadil/") || text.startsWith("/") || text.startsWith("file:"))
        fail(`${name}: an import of ${text}, which the check does not read`);
    };
    const visit = (node) => {
      if (
        (typescript.isImportDeclaration(node) || typescript.isExportDeclaration(node)) &&
        node.moduleSpecifier
      )
        specifier(node.moduleSpecifier.text, typeOnly(node));
      else if (typescript.isImportEqualsDeclaration(node))
        fail(`${name}: an import-equals form, which the check does not read`);
      else if (typescript.isImportTypeNode(node)) specifier(node.argument.literal.text, true);
      else if (
        typescript.isCallExpression(node) &&
        node.expression.kind === typescript.SyntaxKind.ImportKeyword
      ) {
        const [arg] = node.arguments;
        if (typescript.isStringLiteral(arg) || typescript.isNoSubstitutionTemplateLiteral(arg))
          specifier(arg.text, false);
        else result.site = true;
      } else if (
        typescript.isCallExpression(node) &&
        typescript.isIdentifier(node.expression) &&
        node.expression.text === "require"
      )
        fail(`${name}: a require call, which the check does not read`);
      typescript.forEachChild(node, visit);
    };
    visit(parse(path));
    const run = result.site ? runtime[name] : undefined;
    if (run) {
      if (run.allSources === true) for (const row of map.files) result.rows.add(row);
      for (const key of run.sources ?? []) {
        const row = map.byKey.get(key);
        if (!row) fail(`the runtime record of ${name} names ${key}, which is no source key`);
        result.rows.add(row);
      }
      for (const file of run.files ?? []) {
        const at = resolve(ts, file);
        if (!existsSync(at) || !statSync(at).isFile() || !/\.(ts|mjs)$/.test(at))
          fail(`the runtime record of ${name} names ${file}, which is no .ts or .mjs file`);
        add(at);
      }
    }
    direct.set(path, result);
    return result;
  }
  // Every file that a test reaches, whole, before any union: the result does not depend on the
  // order in which files are visited.
  function reach(path) {
    const rows = new Set();
    const sites = new Set();
    const seen = new Set([path]);
    for (const file of seen) {
      const d = directOf(file);
      for (const r of d.rows) rows.add(r);
      if (d.site) sites.add(slash(relative(ts, file)));
      for (const f of d.files) seen.add(f);
    }
    return { rows, sites };
  }
  const derived = {};
  const used = new Set();
  for (const test of testFiles(ts)) {
    const { rows, sites: found } = reach(join(ts, test));
    for (const s of found) {
      if (!runtime[s])
        fail(
          `${s} starts a process, bundles or loads a computed module, and has no runtime record`,
        );
      used.add(s);
    }
    const packages = new Set([...rows].map(packageOf));
    derived[test] = bucketOf(packages);
    if (!derived[test])
      fail(
        `${test} reaches ${[...packages].join(", ") || "no source module"}; no package covers them`,
      );
  }
  for (const [file, run] of Object.entries(runtime)) {
    if (!used.has(file))
      fail(`the runtime record of ${file} names no file that a test reaches with a runtime form`);
    if (typeof run.reason !== "string" || run.reason.length === 0)
      fail(`the runtime record of ${file} has no reason`);
  }
  return derived;
}

export function checkTestPackages(record, repository = root) {
  if (
    record?.format !== "rhizomatic-test-packages/1" ||
    typeof record.tests !== "object"
  )
    throw new Error("invalid test package record");
  const derived = deriveTestPackages(record, repository);
  for (const [test, bucket] of Object.entries(fixedPoints))
    if (derived[test] !== bucket)
      throw new Error(`the rule gives ${test} the bucket ${derived[test]}; the plan fixes ${bucket}`);
  for (const test of Object.keys(record.tests))
    if (!(test in derived)) throw new Error(`test package entry names no test file: ${test}`);
  for (const [test, bucket] of Object.entries(derived)) {
    if (!(test in record.tests)) throw new Error(`test file has no bucket: ${test}`);
    if (record.tests[test] !== bucket)
      throw new Error(
        `the record gives ${test} the bucket ${record.tests[test]}; its imports give ${bucket}`,
      );
  }
  return derived;
}

export const recordPath = join(root, "contracts/test-packages.json");

const main = process.argv[1] && existsSync(process.argv[1]);
if (main && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const index = process.argv.indexOf("--record");
  if (index !== -1 && !process.argv[index + 1]) throw new Error("missing --record path");
  const record = JSON.parse(
    readFileSync(index === -1 ? recordPath : resolve(process.argv[index + 1]), "utf8"),
  );
  const derived = checkTestPackages(record);
  const counts = buckets.map(
    (b) => `${b} ${Object.values(derived).filter((d) => d === b).length}`,
  );
  console.log(
    `Test packages green: ${Object.keys(derived).length} test files; ${counts.join(", ")}.`,
  );
}
