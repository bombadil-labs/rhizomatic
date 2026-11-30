#!/usr/bin/env node
// SPEC-19 C-10: contracts/test-packages.json gives each TypeScript test file one bucket. The check
// derives each bucket from the imports and refuses a record that differs, a test file with no
// entry and an entry with no file.
//
// The rule. From a test file it follows every import of a test, support, tool or demo file. It
// counts the first source module or entry that each import reaches. A compatibility forwarding
// file at the source root counts as its target, and the rule stops there. Each aggregate entry
// point counts as `aggregate`. A file that starts a process, bundles or loads a computed module
// (it imports node:child_process, node:worker_threads or esbuild, or has a dynamic import of a
// computed specifier) has a `runtime` record: a reason, and the source keys and files that it
// runs. The rule follows those the same way. If the counted packages include `peer` and
// `store-sqlite`, the bucket is `integration`. Otherwise it is the counted package that may
// import every other counted package (PK-2). The check refuses every import form that it does
// not read. It stops mistakes; it does not prove that a runtime record is complete.
// `--record <file>` checks another record.
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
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
const sites = new Set(["node:child_process", "node:worker_threads", "esbuild"]);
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
  // The local file of a relative specifier: the .ts file for a .js specifier when it exists.
  const target = (from, specifier) => {
    const path = resolve(dirname(from), specifier);
    const ts = path.replace(/\.js$/, ".ts");
    if (specifier.endsWith(".js") && existsSync(ts)) return ts;
    if (existsSync(path)) return path;
    fail(`${slash(relative(repository, from))}: unresolved local import ${specifier}`);
  };
  const reached = new Map();
  // For a file that is not a source module: the source rows that it reaches, and the runtime
  // sites among the files that it reaches.
  function reach(path) {
    if (reached.has(path)) return reached.get(path);
    const result = { rows: new Set(), sites: new Set() };
    reached.set(path, result);
    const name = slash(relative(ts, path));
    const add = (to) => {
      const row = map.byPath.get(to);
      if (row) return result.rows.add(row);
      if (!/\.(ts|mts|js|mjs)$/.test(to)) return;
      const inner = reach(to);
      for (const r of inner.rows) result.rows.add(r);
      for (const s of inner.sites) result.sites.add(s);
    };
    const specifier = (text) => {
      if (text.startsWith(".")) return add(target(path, text));
      if (sites.has(text)) result.sites.add(name);
      if (text.startsWith("@bombadil/") || text.startsWith("/") || text.startsWith("file:"))
        fail(`${name}: an import of ${text}, which the check does not read`);
    };
    const visit = (node) => {
      if (
        (typescript.isImportDeclaration(node) || typescript.isExportDeclaration(node)) &&
        node.moduleSpecifier
      )
        specifier(node.moduleSpecifier.text);
      else if (typescript.isImportEqualsDeclaration(node))
        fail(`${name}: an import-equals form, which the check does not read`);
      else if (typescript.isImportTypeNode(node))
        specifier(node.argument.literal.text);
      else if (
        typescript.isCallExpression(node) &&
        node.expression.kind === typescript.SyntaxKind.ImportKeyword
      ) {
        const [arg] = node.arguments;
        if (typescript.isStringLiteral(arg) || typescript.isNoSubstitutionTemplateLiteral(arg))
          specifier(arg.text);
        else result.sites.add(name);
      } else if (
        typescript.isCallExpression(node) &&
        typescript.isIdentifier(node.expression) &&
        node.expression.text === "require"
      )
        fail(`${name}: a require call, which the check does not read`);
      typescript.forEachChild(node, visit);
    };
    visit(parse(path));
    for (const s of result.sites) {
      const run = runtime[s];
      if (!run) continue;
      for (const key of run.sources ?? []) {
        const row = map.byKey.get(key);
        if (!row) fail(`the runtime record of ${s} names ${key}, which is no source key`);
        result.rows.add(row);
      }
      for (const file of run.files ?? []) {
        const at = resolve(ts, file);
        if (!existsSync(at)) fail(`the runtime record of ${s} names a missing file ${file}`);
        add(at);
      }
    }
    return result;
  }
  const derived = {};
  const unbucketed = {};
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
    derived[test] = bucketOf(packages) ?? null;
    if (!derived[test]) unbucketed[test] = [...packages].join(", ") || "no source module";
  }
  for (const [file, run] of Object.entries(runtime)) {
    if (!used.has(file))
      fail(`the runtime record of ${file} names no file that a test reaches with a runtime form`);
    if (typeof run.reason !== "string" || run.reason.length === 0)
      fail(`the runtime record of ${file} has no reason`);
  }
  return { derived, unbucketed };
}

export function checkTestPackages(record, repository = root) {
  if (
    record?.format !== "rhizomatic-test-packages/1" ||
    typeof record.tests !== "object"
  )
    throw new Error("invalid test package record");
  const { derived, unbucketed } = deriveTestPackages(record, repository);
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
    if (bucket === null && typeof record.stopped?.[test] !== "string")
      throw new Error(
        `${test} reaches ${unbucketed[test]}; no package covers them, and the record gives no reason in stopped`,
      );
  }
  for (const test of Object.keys(record.stopped ?? {}))
    if (derived[test] !== null)
      throw new Error(`the record holds ${test} as stopped, but its imports give a bucket`);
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
