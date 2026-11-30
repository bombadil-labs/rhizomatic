#!/usr/bin/env node
// SPEC-19 stage B. The TypeScript checker resolves each export through its aliases to the module
// that defines it, and gives its meanings: a value, a type, or both. From that answer the check
// refuses:
// - an export map other than the pinned one, a target that the build config does not produce,
//   and an aggregate surface whose names or meanings differ from the freeze (PK-10);
// - an entry export that another package defines, and a name in two entries;
// - an aggregate export that no entry carries;
// - a record that differs from the entries: `public` is what the aggregate publishes, and
//   `needed` is every name that a module of one package imports from another package and the
//   aggregate does not publish.
// `--package` reads another package directory, `--record` another record, `--frozen` another
// freeze. `--surface` prints the export map and its surfaces, and checks nothing.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { packageEntries } from "./package-boundary-scan.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function option(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  if (!process.argv[index + 1]) throw new Error(`missing ${name} path`);
  return resolve(process.argv[index + 1]);
}
const pkg = option("--package", join(root, "implementations", "ts"));
const src = join(pkg, "src");
const ts = createRequire(join(root, "implementations", "ts", "package.json"))(
  "typescript",
);
const json = (path) => JSON.parse(readFileSync(path, "utf8"));

const config = ts.getParsedCommandLineOfConfigFile(
  join(pkg, "tsconfig.build.json"),
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => {
      throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    },
  },
);
const program = ts.createProgram(config.fileNames, config.options);
const checker = program.getTypeChecker();
const fileName = (path) => relative(src, path).split(sep).join("/");
const inSrc = (d) => !fileName(d.getSourceFile().fileName).startsWith("..");

// The module that defines a binding, its final symbol and its meanings. An outside name (from
// node_modules) is defined by the last module under src that forwards it.
function meaning(symbol) {
  let at = symbol;
  let typeOnly = false;
  let forwarder;
  for (;;) {
    for (const d of at.declarations ?? []) {
      if (ts.isTypeOnlyImportOrExportDeclaration(d)) typeOnly = true;
      if (inSrc(d)) forwarder = d.getSourceFile().fileName;
    }
    if (!(at.flags & ts.SymbolFlags.Alias)) break;
    at = checker.getImmediateAliasedSymbol(at) ?? checker.getAliasedSymbol(at);
  }
  const own = new Set(
    (at.declarations ?? [])
      .filter(inSrc)
      .map((d) => d.getSourceFile().fileName),
  );
  if (own.size > 1)
    throw new Error(`${symbol.name} is declared in two modules`);
  const file = [...own][0] ?? forwarder;
  if (!file) throw new Error(`${symbol.name} has no defining module under src`);
  return {
    name: at.name,
    symbol: at,
    value: !typeOnly && (at.flags & ts.SymbolFlags.Value) !== 0,
    type: (at.flags & ts.SymbolFlags.Type) !== 0,
    file: fileName(file),
  };
}
function exportsOf(file) {
  const source = program.getSourceFile(join(src, ...file.split("/")));
  const module = source && checker.getSymbolAtLocation(source);
  if (!module) throw new Error(`${file} is not a module of the build`);
  return new Map(
    checker.getExportsOfModule(module).map((s) => [s.name, meaning(s)]),
  );
}
const sorted = (list) => [...list].sort();
const surface = (names) => ({
  values: sorted([...names].filter(([, m]) => m.value).map(([n]) => n)),
  types: sorted([...names].filter(([, m]) => m.type).map(([n]) => n)),
});

// The source module whose build output is each target of the export map.
const outputs = new Map(
  config.fileNames.flatMap((f) =>
    ts.getOutputFileNames(config, f, false).map((o) => [resolve(o), f]),
  ),
);
const exportMap = json(join(pkg, "package.json")).exports;
const frozen = json(
  option("--frozen", join(root, "contracts", "aggregate-surface.json")),
);
if (
  !process.argv.includes("--surface") &&
  JSON.stringify(exportMap) !== JSON.stringify(frozen.exports)
)
  throw new Error("the package.json export map is not the pinned map");
const sources = {};
for (const [subpath, targets] of Object.entries(exportMap)) {
  const [types, value] = ["types", "default"].map((kind) => {
    const from = outputs.get(resolve(pkg, String(targets[kind])));
    if (!from)
      throw new Error(
        `exports["${subpath}"].${kind} is ${targets[kind]}, which the build does not produce`,
      );
    return fileName(from);
  });
  if (types !== value)
    throw new Error(
      `exports["${subpath}"] takes its types from ${types} and its values from ${value}`,
    );
  sources[subpath] = value;
}
const surfaces = Object.fromEntries(
  Object.entries(sources).map(([s, file]) => [s, surface(exportsOf(file))]),
);
if (process.argv.includes("--surface")) {
  console.log(JSON.stringify({ exports: exportMap, surfaces }, null, 2));
  process.exit(0);
}

for (const [subpath, names] of Object.entries(frozen.surfaces))
  for (const kind of ["values", "types"]) {
    const live = surfaces[subpath]?.[kind] ?? [];
    const lost = names[kind].filter((n) => !live.includes(n));
    const added = live.filter((n) => !names[kind].includes(n));
    if (lost.length + added.length > 0)
      throw new Error(
        `the ${kind} of the aggregate's ${subpath} differ from the freeze: lost ${lost.join(", ") || "none"}; added ${added.join(", ") || "none"}`,
      );
  }

const cards = json(join(root, "contracts", "command", "BOUNDARIES.json")).cards;
function packageOf(file) {
  if (!file.includes("/")) return "aggregate";
  if (packageEntries[file]) return packageEntries[file].package;
  const card = cards.find((c) => c.id === file.split("/")[0]);
  if (!card) throw new Error(`${file} has no owner card`);
  return (
    card.package_files?.find((o) => o.file === file)?.package ?? card.package
  );
}

const record = json(
  option("--record", join(root, "contracts", "package-entries.json")),
);
if (
  record.format !== "rhizomatic-package-entries/2" ||
  typeof record.entries !== "object"
)
  throw new Error("invalid package entry record");
if (
  Object.keys(record.entries).sort().join("\n") !==
  Object.keys(packageEntries).sort().join("\n")
)
  throw new Error("the record's entries are not the declared package entries");

const entries = new Map(
  Object.keys(packageEntries).map((file) => [file, exportsOf(file)]),
);
const carrier = new Map();
for (const [file, names] of entries)
  for (const [name, m] of names) {
    if (packageOf(m.file) !== packageEntries[file].package)
      throw new Error(
        `${file} exports ${name}, which ${m.file} of package ${packageOf(m.file)} defines`,
      );
    if (carrier.has(name))
      throw new Error(
        `${name} is carried by two entries: ${carrier.get(name)} and ${file}`,
      );
    carrier.set(name, file);
  }
const published = new Set();
for (const [subpath, file] of Object.entries(sources))
  for (const [name, m] of exportsOf(file)) {
    const entry = carrier.get(name);
    if (!entry || entries.get(entry).get(name).symbol !== m.symbol)
      throw new Error(
        `the aggregate's ${subpath} exports ${name}, which no entry carries`,
      );
    published.add(m.symbol);
  }

// Every binding that a production module imports from a module that another package defines.
const needed = new Map();
for (const source of program.getSourceFiles()) {
  const from = fileName(source.fileName);
  if (
    from.startsWith("..") ||
    packageOf(from) === "aggregate" ||
    packageEntries[from]
  )
    continue;
  const use = (node) => {
    const symbol = checker.getSymbolAtLocation(node);
    if (!symbol) throw new Error(`${from}: ${node.getText()} does not resolve`);
    const m = meaning(symbol);
    if (packageOf(m.file) === packageOf(from) || published.has(m.symbol))
      return;
    const row = needed.get(m.symbol) ?? { ...m, by: new Set() };
    row.by.add(packageOf(from));
    needed.set(m.symbol, row);
  };
  const visit = (node) => {
    const spec = node.moduleSpecifier?.text;
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      spec?.startsWith(".")
    ) {
      const named = ts.isImportDeclaration(node)
        ? node.importClause?.namedBindings
        : node.exportClause;
      const whole =
        (ts.isImportDeclaration(node) && node.importClause?.name) ||
        (named && !ts.isNamedImports(named) && !ts.isNamedExports(named)) ||
        (ts.isExportDeclaration(node) && !named);
      if (whole) {
        const target = fileName(
          resolve(dirname(source.fileName), spec.replace(/\.js$/, ".ts")),
        );
        if (packageOf(target) !== packageOf(from))
          throw new Error(
            `${from}: a whole-module import from another package (${spec})`,
          );
      }
      for (const e of named?.elements ?? []) use(e.propertyName ?? e.name);
    }
    if (ts.isImportTypeNode(node) && node.qualifier)
      use(
        ts.isIdentifier(node.qualifier) ? node.qualifier : node.qualifier.right,
      );
    ts.forEachChild(node, visit);
  };
  visit(source);
}
const neededAt = new Map();
for (const row of needed.values()) {
  const candidates = Object.entries(packageEntries).filter(
    ([, e]) => e.package === packageOf(row.file) && !e.host,
  );
  const only = candidates.find(
    ([, e]) => e.for && [...row.by].every((p) => p === e.for),
  );
  const at = (only ?? candidates.find(([, e]) => !e.for))?.[0];
  if (!at)
    throw new Error(`no entry of ${packageOf(row.file)} can carry ${row.name}`);
  neededAt.set(row.symbol, at);
}

const group = (rows) => {
  const out = {};
  for (const { name, file, value, type } of rows) {
    const g = (out[file.split("/")[0]] ??= { values: [], types: [] });
    if (value) g.values.push(name);
    if (type) g.types.push(name);
  }
  return Object.fromEntries(
    Object.keys(out)
      .sort()
      .map((o) => [
        o,
        { values: sorted(out[o].values), types: sorted(out[o].types) },
      ]),
  );
};
const flat = (part) =>
  Object.entries(part ?? {}).flatMap(([owner, kinds]) =>
    ["values", "types"].flatMap((k) =>
      (kinds[k] ?? []).map((n) => `${n} (${k} of ${owner})`),
    ),
  );
for (const [file, names] of entries) {
  const pub = [];
  const need = [];
  for (const [name, m] of names) {
    if (published.has(m.symbol)) pub.push({ ...m, name });
    else if (neededAt.get(m.symbol) === file) need.push({ ...m, name });
    else
      throw new Error(
        `${file} exports ${name}, which the aggregate does not publish and no other package imports`,
      );
  }
  for (const [symbol, at] of neededAt) {
    const row = needed.get(symbol);
    if (at === file && entries.get(file).get(row.name)?.symbol !== symbol)
      throw new Error(
        `${file} does not export ${row.name}, which ${[...row.by].join(", ")} imports from ${row.file}`,
      );
  }
  for (const [part, rows] of [
    ["public", pub],
    ["needed", need],
  ]) {
    const want = flat(group(rows));
    const have = flat(record.entries[file][part]);
    const missing = want.filter((n) => !have.includes(n));
    const extra = have.filter((n) => !want.includes(n));
    if (
      missing.length + extra.length > 0 ||
      JSON.stringify(record.entries[file][part]) !== JSON.stringify(group(rows))
    )
      throw new Error(
        `the record's ${part} part of ${file} is wrong: it lacks ${missing.join(", ") || "nothing"}; it should not list ${extra.join(", ") || "anything more"}`,
      );
  }
}

console.log(
  `Package entries green: ${entries.size} entries, ${carrier.size} names, ${needed.size} needed, ${published.size} aggregate exports.`,
);
