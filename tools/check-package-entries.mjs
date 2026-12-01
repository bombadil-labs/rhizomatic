#!/usr/bin/env node
// SPEC-19 stages B and C. The check emits the six builds in memory, in the order of `npm run
// build` (C-5): algebra, store, store-sqlite, peer, command, then the aggregate. Each build reads
// its own tsconfig.build.json, and the compiler host serves the declarations of the earlier
// builds to the later ones, so no file on disk under a package's dist is read. A separate program
// over every source root, with the `@bombadil/source` condition, gives the provenance of each name.
// The value names of a module are the names that its emitted .js exports, and all its names are
// those of its emitted .d.ts. A name is a type when the TypeScript checker gives it the type
// meaning. The check refuses:
// - a build with a compiler diagnostic, a build that emits nothing, and a build that sets
//   stripInternal;
// - an aggregate export map other than the pinned one, a tier export map other than the shape of
//   C-4, a target that the build does not emit, and an aggregate surface that differs from the
//   freeze (PK-10);
// - an entry export that another package defines, a name in two entries, and a public name in an
//   internal entry (C-7, PK-13);
// - an aggregate export that no entry carries;
// - a cross-package reference in a form that it does not read, or that names a renamed binding,
//   or a name that the named entry does not carry with the meaning that the use needs;
// - a record that differs from the entries. `public` is what the aggregate forwards. `internal`
//   is what a module of another package imports and the aggregate does not forward. `routes`
//   gives each name's defining module, after the module through which the entry exposes it when
//   that is another module (C-13).
// It reads only the forms that it names and refuses every other form.
// `--package` reads another TypeScript directory, `--record` another record, `--frozen` another
// freeze. The source files, their keys and their packages come from the map in
// package-boundary-scan.mjs (SPEC-19 C-3). `--surface` prints the export map and its surfaces,
// and checks nothing more.
import { builtinModules, createRequire } from "node:module";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  aggregateEntries,
  boundaryCards,
  entryOfSpecifier,
  packageDirectories,
  packageEntries,
  packageName,
  sourceMap,
  tsDirectory,
} from "./package-boundary-scan.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function option(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  if (!process.argv[index + 1]) throw new Error(`missing ${name} path`);
  return resolve(process.argv[index + 1]);
}
const pkg = option("--package", join(root, tsDirectory));
const map = sourceMap({ ts: pkg, cards: boundaryCards(root) });
const ts = createRequire(join(root, tsDirectory, "package.json"))("typescript");
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
// A path with every existing part resolved through its links, so that a file that only the
// in-memory build holds has one name, whether it is reached through node_modules or not.
function real(path) {
  let at = resolve(path);
  const rest = [];
  while (!existsSync(at) && dirname(at) !== at) {
    rest.unshift(at.slice(dirname(at).length + 1));
    at = dirname(at);
  }
  return join(realpathSync(at), ...rest);
}
const fileName = (path) =>
  map.byPath.get(resolve(path))?.key ?? relative(pkg, path).split(sep).join("/");
const inSrc = (d) => map.byPath.has(resolve(d.getSourceFile().fileName));
const pathOf = (key) => map.byKey.get(key).path;
const sorted = (list) => [...list].sort();
const sameKeys = (a, b) =>
  sorted(Object.keys(a)).join("\n") === sorted(Object.keys(b)).join("\n");
const diagnostics = (list, what) => {
  if (list.length > 0)
    throw new Error(
      `${what}:\n${ts.formatDiagnostics(list, {
        getCanonicalFileName: (f) => f,
        getCurrentDirectory: () => pkg,
        getNewLine: () => "\n",
      })}`,
    );
};
const parse = (path, extra = {}) =>
  ts.getParsedCommandLineOfConfigFile(path, extra, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => {
      throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    },
  });

// C-5: the six builds, in order, in memory.
const order = ["algebra", "store", "store-sqlite", "peer", "command", "aggregate"];
const directoryOf = (name) => join(pkg, packageDirectories[name]);
const configs = Object.fromEntries(
  order.map((name) => [name, parse(join(directoryOf(name), "tsconfig.build.json"))]),
);
for (const [name, config] of Object.entries(configs)) {
  diagnostics(config.errors, `the build configuration of ${name}`);
  if (config.options.stripInternal)
    throw new Error(
      "the build sets stripInternal; the check reads the forwarding declarations and cannot see a stripped definition",
    );
}
const outputOf = (key, extension) => {
  const row = map.byKey.get(key);
  return real(
    ts
      .getOutputFileNames(configs[row.package], row.path, false)
      .find((o) => o.endsWith(extension)),
  );
};
// C-4: each tier package gives each entry the conditions @bombadil/source, types and default, in
// that order, before any build reads the map. Each package also exports ./package.json (stage E1).
for (const name of order.filter((n) => n !== "aggregate")) {
  const at = directoryOf(name);
  const manifest = json(join(at, "package.json"));
  if (manifest.name !== packageName(name))
    throw new Error(`${packageDirectories[name]}/package.json is not named ${packageName(name)}`);
  const entries = Object.entries(packageEntries).filter(([, e]) => e.package === name);
  const want = Object.fromEntries([
    ...entries.map(([key, e]) => [
      e.subpath,
      {
        "@bombadil/source": `./${relative(at, pathOf(key)).split(sep).join("/")}`,
        types: `./${relative(at, outputOf(key, ".d.ts")).split(sep).join("/")}`,
        default: `./${relative(at, outputOf(key, ".js")).split(sep).join("/")}`,
      },
    ]),
    ["./package.json", "./package.json"],
  ]);
  if (
    !manifest.exports ||
    !sameKeys(manifest.exports, want) ||
    Object.keys(want).some((k) => JSON.stringify(manifest.exports[k]) !== JSON.stringify(want[k]))
  )
    throw new Error(
      `the export map of ${packageName(name)} is not ${JSON.stringify(want)}: each entry has @bombadil/source, types and default, in that order, and ./package.json is exported`,
    );
  // A consumer that resolves by `moduleResolution: node` reads main, types and typesVersions.
  if (manifest.main !== want["."].default || manifest.types !== want["."].types)
    throw new Error(
      `${packageName(name)} gives main ${manifest.main} and types ${manifest.types}; a consumer that resolves without the export map needs ${want["."].default} and ${want["."].types}`,
    );
  for (const [subpath, targets] of Object.entries(manifest.typesVersions?.["*"] ?? {}))
    if (JSON.stringify(targets) !== JSON.stringify([want[`./${subpath}`]?.types]))
      throw new Error(
        `typesVersions of ${packageName(name)} maps ${subpath} to ${JSON.stringify(targets)}, not to the types of its entry ./${subpath}`,
      );
  if (Object.keys(manifest.typesVersions ?? {}).some((k) => k !== "*"))
    throw new Error(`typesVersions of ${packageName(name)} holds a range other than *`);
}
const outDirs = Object.values(configs).map((c) => real(c.options.outDir ?? pkg));
const inDist = (path) => outDirs.some((d) => path === d || path.startsWith(d + sep));
const emitted = new Map();
// A compiler host that serves each file under a dist from what the builds emitted, and the
// files of `extra` by their path.
function emittedHost(options, extra = new Map()) {
  const host = ts.createCompilerHost(options, true);
  const { fileExists, readFile, getSourceFile, directoryExists } = host;
  const served = (p) => inDist(real(p)) || extra.has(resolve(p));
  const text = (p) => extra.get(resolve(p)) ?? emitted.get(real(p));
  host.realpath = (p) => (extra.has(resolve(p)) ? resolve(p) : real(p));
  host.fileExists = (p) => (served(p) ? text(p) !== undefined : fileExists(p));
  host.readFile = (p) => (served(p) ? text(p) : readFile(p));
  host.directoryExists = (p) =>
    inDist(real(p))
      ? [...emitted.keys()].some((k) => k.startsWith(real(p) + sep))
      : (directoryExists?.(p) ?? true);
  host.getSourceFile = (p, language, onError, create) => {
    if (!served(p)) return getSourceFile(p, language, onError, create);
    const t = text(p);
    return t === undefined ? undefined : ts.createSourceFile(p, t, language, true);
  };
  return host;
}
for (const name of order) {
  const config = configs[name];
  const host = emittedHost(config.options);
  const program = ts.createProgram({ rootNames: config.fileNames, options: config.options, host });
  diagnostics(ts.getPreEmitDiagnostics(program), `the build of ${name}`);
  const before = emitted.size;
  const result = program.emit(undefined, (file, text) => emitted.set(real(file), text));
  diagnostics(result.diagnostics, `the emit of ${name}`);
  if (emitted.size === before) throw new Error(`the build of ${name} emits no files`);
}

// §10.2, stage E1: an emitted declaration that names a Node builtin, in any form that the
// parser reads, carries `/// <reference types="node" preserve="true" />`, and its package
// declares @types/node in dependencies. A consumer whose tsconfig sets `types: []` reads the
// Node types only through that reference.
const nodeBuiltin = (spec) => spec.startsWith("node:") || builtinModules.includes(spec);
for (const name of order) {
  const out = real(configs[name].options.outDir);
  for (const [path, text] of emitted) {
    if (!path.startsWith(out + sep) || !path.endsWith(".d.ts")) continue;
    const spec = declarationSpecifiers(path, text).find(nodeBuiltin);
    if (!spec) continue;
    const shown = relative(pkg, path).split(sep).join("/");
    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    if (!file.typeReferenceDirectives.some((d) => d.fileName === "node" && d.preserve))
      throw new Error(
        `${shown} names ${spec} without /// <reference types="node" preserve="true" />; a consumer with types: [] cannot resolve it. Put the reference in its source.`,
      );
    if (json(join(directoryOf(name), "package.json")).dependencies?.["@types/node"] === undefined)
      throw new Error(
        `the declarations of ${packageName(name)} name a Node builtin (${shown}), and its dependencies do not declare @types/node`,
      );
  }
}
// A consumer whose tsconfig sets `types: []` imports servePeer through peer's ./node/http and
// through the aggregate, and type-checks against the emitted declarations.
{
  const consumer = join(pkg, "stage-e1-consumer.ts");
  const options = {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    strict: true,
    noEmit: true,
    types: [],
  };
  const text = [
    'import { servePeer as viaPeer } from "@bombadil/rhizomatic-peer/node/http";',
    'import { servePeer as viaAggregate } from "@bombadil/rhizomatic";',
    "export const serves = [viaPeer, viaAggregate];",
    "",
  ].join("\n");
  const host = emittedHost(options, new Map([[consumer, text]]));
  diagnostics(
    ts.getPreEmitDiagnostics(ts.createProgram({ rootNames: [consumer], options, host })),
    "a consumer with types: [] that imports servePeer",
  );
}
for (const [key, e] of Object.entries(packageEntries))
  for (const extension of [".js", ".d.ts"])
    if (!emitted.has(outputOf(key, extension)))
      throw new Error(
        `exports["${e.subpath}"] of ${packageName(e.package)} names a target that the build does not emit`,
      );

// The source program: every source root, as the gates resolve them (C-4).
const sourceConfig = parse(join(pkg, "tsconfig.json"));
const program = ts.createProgram(
  map.files.map((f) => f.path),
  { ...sourceConfig.options, noEmit: true },
);
diagnostics(ts.getPreEmitDiagnostics(program), "the source program");
const checker = program.getTypeChecker();

// The names that an emitted file exports. It may hold only `export { ... } from` declarations.
function emittedNames(path) {
  const text = emitted.get(path);
  const shown = relative(pkg, path).split(sep).join("/");
  if (text === undefined) throw new Error(`the build does not emit ${shown}`);
  const ast = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  return ast.statements.flatMap((s) => {
    if (
      !ts.isExportDeclaration(s) ||
      !s.exportClause ||
      !ts.isNamedExports(s.exportClause) ||
      s.exportClause.elements.some((e) => e.propertyName)
    )
      throw new Error(`${shown}: the build emits a form that the check does not read`);
    return s.exportClause.elements.map((e) => e.name.text);
  });
}

// The final symbol of a binding, the source module that defines it (for an outside name, the
// last source module that forwards it), whether any symbol on the way is a type, and whether
// the final declaration is a value.
function meaning(symbol) {
  let at = symbol;
  let type = false;
  let forwarder;
  for (;;) {
    if (at.flags & ts.SymbolFlags.Type) type = true;
    for (const d of at.declarations ?? []) if (inSrc(d)) forwarder = d.getSourceFile().fileName;
    if (!(at.flags & ts.SymbolFlags.Alias)) break;
    at = checker.getImmediateAliasedSymbol(at) ?? checker.getAliasedSymbol(at);
  }
  const own = new Set(
    (at.declarations ?? []).filter(inSrc).map((d) => d.getSourceFile().fileName),
  );
  if (own.size > 1) throw new Error(`${symbol.name} is declared in two modules`);
  const file = [...own][0] ?? forwarder;
  if (!file) throw new Error(`${symbol.name} has no defining source module`);
  const value = (at.flags & ts.SymbolFlags.Value) !== 0;
  return { symbol: at, file: fileName(file), type, value };
}
// The module that an entry's statement for a name forwards: a module of its package, or for the
// aggregate the entry that a package name names.
function throughOf(key) {
  const through = new Map();
  for (const s of program.getSourceFile(pathOf(key)).statements) {
    if (!ts.isExportDeclaration(s) || !s.moduleSpecifier || !s.exportClause || !ts.isNamedExports(s.exportClause))
      continue;
    const spec = s.moduleSpecifier.text;
    const to = spec.startsWith(".")
      ? fileName(resolve(dirname(pathOf(key)), spec.replace(/\.js$/, ".ts")))
      : entryOfSpecifier(spec);
    for (const e of s.exportClause.elements) through.set(e.name.text, to);
  }
  return through;
}
// Each name of a module. Its values are the names of its emitted .js. Its types are the names of
// its emitted .d.ts that have the type meaning.
function namesOf(key, js = outputOf(key, ".js"), dts = outputOf(key, ".d.ts")) {
  const source = program.getSourceFile(pathOf(key));
  const module = source && checker.getSymbolAtLocation(source);
  if (!module) throw new Error(`${key} is not a module of the build`);
  const symbols = new Map(checker.getExportsOfModule(module).map((s) => [s.name, s]));
  const values = new Set(emittedNames(js));
  const declared = new Set(emittedNames(dts));
  const through = throughOf(key);
  return new Map(
    [...new Set([...values, ...declared])].map((name) => {
      const m = meaning(symbols.get(name));
      return [
        name,
        {
          ...m,
          through: through.get(name),
          declared: declared.has(name),
          value: values.has(name),
          type: declared.has(name) && m.type,
        },
      ];
    }),
  );
}
const surface = (names) => ({
  values: sorted([...names].filter(([, m]) => m.value).map(([n]) => n)),
  types: sorted([...names].filter(([, m]) => m.type).map(([n]) => n)),
  declarations: sorted([...names].filter(([, m]) => m.declared).map(([n]) => n)),
});

// The export maps. The aggregate's is pinned; the conditions inside one target keep their order.
// Each tier package gives each entry the conditions @bombadil/source, types and default, in that order
// (C-4), and the build emits each target.
const exportMap = json(join(pkg, "package.json")).exports;
const frozen = json(option("--frozen", join(root, "contracts", "aggregate-surface.json")));
if (
  !process.argv.includes("--surface") &&
  (!sameKeys(exportMap, frozen.exports) ||
    Object.keys(exportMap).some(
      (k) => JSON.stringify(exportMap[k]) !== JSON.stringify(frozen.exports[k]),
    ))
)
  throw new Error("the package.json export map is not the pinned map");
const outputs = new Map(
  configs.aggregate.fileNames.flatMap((f) =>
    ts.getOutputFileNames(configs.aggregate, f, false).map((o) => [real(o), fileName(f)]),
  ),
);
const surfaces = {};
for (const [subpath, targets] of Object.entries(exportMap)) {
  if (subpath === "./package.json" && targets === "./package.json") continue;
  const [dts, js] = [targets.types, targets.default].map((t) => real(resolve(pkg, String(t))));
  if (!outputs.has(dts) || !emitted.has(dts) || !emitted.has(js))
    throw new Error(`exports["${subpath}"] names a target that the build does not emit`);
  surfaces[subpath] = surface(namesOf(outputs.get(dts), js, dts));
}
if (process.argv.includes("--surface")) {
  console.log(JSON.stringify({ exports: exportMap, surfaces }, null, 2));
  process.exit(0);
}
// The declarations of a frozen surface are all its names: its values and its types.
for (const [subpath, names] of Object.entries(frozen.surfaces))
  for (const kind of ["values", "types", "declarations"]) {
    const live = surfaces[subpath]?.[kind] ?? [];
    const want = names[kind] ?? [...new Set([...names.values, ...names.types])];
    const lost = want.filter((n) => !live.includes(n));
    const added = live.filter((n) => !want.includes(n));
    if (lost.length + added.length > 0)
      throw new Error(
        `the ${kind} of the aggregate's ${subpath} differ from the freeze: lost ${lost.join(", ") || "none"}; added ${added.join(", ") || "none"}`,
      );
  }

function packageOf(file) {
  const row = map.byKey.get(file);
  if (!row) throw new Error(`${file} is not a source file of the map`);
  return row.package;
}

const record = json(option("--record", join(root, "contracts", "package-entries.json")));
if (record.format !== "rhizomatic-package-entries/3" || typeof record.entries !== "object")
  throw new Error("invalid package entry record");
if (!sameKeys(record.entries, packageEntries))
  throw new Error("the record's entries are not the declared package entries");

const entries = new Map(Object.keys(packageEntries).map((f) => [f, namesOf(f)]));
const carrier = new Map();
for (const [file, names] of entries)
  for (const [name, m] of names) {
    if (packageOf(m.file) !== packageEntries[file].package)
      throw new Error(
        `${file} exports ${name}, which ${m.file} of package ${packageOf(m.file)} defines`,
      );
    if (carrier.has(name))
      throw new Error(`${name} is carried by two entries: ${carrier.get(name)} and ${file}`);
    carrier.set(name, file);
  }

// What the aggregate forwards, by entry and spelling. Its entry points hold only named lists.
const published = new Set();
for (const file of Object.keys(aggregateEntries))
  for (const [name, entry] of throughOf(file)) {
    if (!entries.get(entry)?.has(name))
      throw new Error(`the aggregate's ${file} exports ${name}, which no entry carries`);
    published.add(`${entry} ${name}`);
  }

// Every cross-package use, in the three forms below and no other. A type-only use needs the type
// meaning from its entry. Any other use needs every meaning of the declaration.
const unsupported = (from, detail) =>
  new Error(`${from}: unsupported cross-package import form (${detail})`);
const uses = new Map();
for (const source of program.getSourceFiles()) {
  const from = fileName(source.fileName);
  if (
    !map.byPath.has(resolve(source.fileName)) ||
    packageOf(from) === "aggregate" ||
    packageEntries[from]
  )
    continue;
  // The entry that a reference to another package names, or undefined for one inside the package.
  const across = (spec) => {
    if (typeof spec !== "string") return undefined;
    if (spec.startsWith(".")) {
      const to = fileName(resolve(dirname(source.fileName), spec.replace(/\.js$/, ".ts")));
      if (map.byKey.has(to) && packageOf(to) !== packageOf(from))
        throw unsupported(from, `a relative path to another package, ${spec}`);
      return undefined;
    }
    const entry = entryOfSpecifier(spec);
    if (entry && packageEntries[entry].package === packageOf(from))
      throw unsupported(from, `its own package by name, ${spec}`);
    return entry;
  };
  const use = (node, typeOnly, entry) => {
    const symbol = checker.getSymbolAtLocation(node);
    if (!symbol) throw unsupported(from, `${node.text} does not resolve`);
    const m = meaning(symbol);
    if (node.text !== m.symbol.name)
      throw unsupported(from, `${node.text} renames ${m.symbol.name}`);
    const got = entries.get(entry).get(node.text);
    if (!got || got.symbol !== m.symbol)
      throw new Error(
        `${entry} does not export ${node.text}, which ${packageOf(from)} imports from ${m.file}`,
      );
    const row = uses.get(m.symbol) ?? { ...m, name: node.text, by: new Set(), needs: new Set() };
    row.by.add(packageOf(from));
    if (typeOnly) row.needs.add("type");
    else {
      if (m.value) row.needs.add("value");
      if (m.type) row.needs.add("type");
    }
    uses.set(m.symbol, row);
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) {
      const entry = across(node.moduleSpecifier.text);
      if (entry) {
        const clause = node.importClause;
        if (!clause || clause.name || !clause.namedBindings || !ts.isNamedImports(clause.namedBindings))
          throw unsupported(from, `an import of ${node.moduleSpecifier.text} without named bindings`);
        for (const e of clause.namedBindings.elements)
          use(e.propertyName ?? e.name, clause.isTypeOnly || e.isTypeOnly, entry);
      }
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const entry = across(node.moduleSpecifier.text);
      if (entry) {
        if (!node.exportClause || !ts.isNamedExports(node.exportClause))
          throw unsupported(from, `export * from ${node.moduleSpecifier.text}`);
        for (const e of node.exportClause.elements)
          use(e.propertyName ?? e.name, node.isTypeOnly || e.isTypeOnly, entry);
      }
    } else if (ts.isImportTypeNode(node)) {
      const entry = across(node.argument.literal?.text);
      if (entry) {
        if (!node.qualifier)
          throw unsupported(from, `import("${node.argument.literal.text}") with no name`);
        let top = node.qualifier;
        while (ts.isQualifiedName(top)) top = top.left;
        use(top, !node.isTypeOf, entry);
      }
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      across(node.arguments[0]?.text)
    )
      throw unsupported(from, `a dynamic import of ${node.arguments[0].text}`);
    ts.forEachChild(node, visit);
  };
  visit(source);
}

// A use that the aggregate does not forward is internal. It goes to the entry whose `for` names
// every importing package, or else to the package's `./internal` entry (C-7).
const internal = new Set();
for (const row of uses.values()) {
  const at = carrier.get(row.name);
  const by = [...row.by].join(", ");
  const kinds = Object.entries(packageEntries).filter(
    ([, e]) => e.package === packageOf(row.file) && e.internal,
  );
  const want = (kinds.find(([, e]) => e.for && [...row.by].every((p) => p === e.for)) ??
    kinds.find(([, e]) => !e.for))?.[0];
  const got = entries.get(at).get(row.name);
  for (const need of row.needs)
    if (!got[need])
      throw new Error(`${at} does not carry the ${need} meaning of ${row.name}, which ${by} uses`);
  if (published.has(`${at} ${row.name}`)) continue;
  if (at !== want)
    throw new Error(`${row.name}, which ${by} imports, belongs in ${want}, not ${at}`);
  internal.add(`${at} ${row.name}`);
}

// The record, compared by key: owners in any order, names as sorted lists.
const group = (rows) => {
  const out = {};
  for (const { name, file, value, type } of rows) {
    const g = (out[file.split("/")[0]] ??= { values: [], types: [] });
    if (value) g.values.push(name);
    if (type) g.types.push(name);
  }
  return out;
};
const canonical = (part) =>
  JSON.stringify(
    Object.keys(part ?? {})
      .sort()
      .map((o) => [o, sorted(part[o].values ?? []), sorted(part[o].types ?? [])]),
  );
for (const [file, names] of entries)
  for (const name of names.keys())
    if (packageEntries[file].internal && published.has(`${file} ${name}`))
      throw new Error(
        `${file} exports ${name}, which the aggregate publishes; a public name is never internal`,
      );
const routeOf = (m) => (m.through === m.file ? m.file : `${m.through} > ${m.file}`);
for (const [file, names] of entries) {
  const rows = { public: [], internal: [] };
  const routes = {};
  for (const [name, m] of names) {
    routes[name] = routeOf(m);
    if (published.has(`${file} ${name}`)) rows.public.push({ ...m, name }); else if (internal.has(`${file} ${name}`)) rows.internal.push({ ...m, name });
    else
      throw new Error(
        `${file} exports ${name}, which the aggregate does not publish and no other package imports`,
      );
  }
  for (const part of ["public", "internal"])
    if (canonical(record.entries[file][part]) !== canonical(group(rows[part])))
      throw new Error(
        `the record's ${part} part of ${file} is wrong; it should be ${JSON.stringify(group(rows[part]))}`,
      );
  const recorded = record.entries[file].routes ?? {};
  const pairs = (o) => JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  if (pairs(recorded) !== pairs(routes))
    throw new Error(
      `the record's routes of ${file} are wrong; they should be ${JSON.stringify(Object.fromEntries(Object.entries(routes).sort(([a], [b]) => (a < b ? -1 : 1))))}`,
    );
}

function declarationSpecifiers(file, text) {
  const out = [];
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier)
      out.push(node.moduleSpecifier.text);
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      out.push(node.argument.literal.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
  return out;
}
// The declarations that the builds emit name a package subpath only when that package's
// typesVersions maps it, so a consumer that resolves by `moduleResolution: node` finds each one.
// typesVersions maps no other subpath.
{
  const named = new Map();
  for (const [file, text] of emitted)
    if (file.endsWith(".d.ts"))
      // The parser reads each module reference; a comment or a string names none.
      for (const spec of declarationSpecifiers(file, text)) {
        const m = /^(@bombadil\/rhizomatic-[a-z-]+?)(?:\/(.+))?$/.exec(spec);
        if (m?.[2]) named.set(`${m[1]} ${m[2]}`, relative(pkg, file).split(sep).join("/"));
      }
  for (const name of order.filter((n) => n !== "aggregate")) {
    const mapped = Object.keys(json(join(directoryOf(name), "package.json")).typesVersions?.["*"] ?? {});
    const wanted = [...named.keys()].filter((k) => k.startsWith(`${packageName(name)} `)).map((k) => k.split(" ")[1]);
    for (const subpath of wanted)
      if (!mapped.includes(subpath))
        throw new Error(
          `${named.get(`${packageName(name)} ${subpath}`)} names ${packageName(name)}/${subpath}, which the typesVersions of ${packageName(name)} does not map`,
        );
    for (const subpath of mapped)
      if (!wanted.includes(subpath))
        throw new Error(
          `typesVersions of ${packageName(name)} maps ${subpath}, which no emitted declaration names`,
        );
  }
}

console.log(
  `Package entries green: ${order.length} builds, ${entries.size} entries, ${carrier.size} names, ${internal.size} internal, ${published.size} aggregate exports.`,
);
