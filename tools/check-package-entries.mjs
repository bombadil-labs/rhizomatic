#!/usr/bin/env node
// SPEC-19 stage B. The check emits the build in memory and reads what it emits: the value names
// of a module are the names that its emitted .js exports, and all its names are those of its
// emitted .d.ts. A name is a type when the TypeScript checker gives it the type meaning. The
// checker also gives the module that defines each name. The check refuses:
// - a build that emits nothing, an export map other than the pinned one, a target that the build
//   does not emit, and an aggregate surface that differs from the freeze (PK-10);
// - an entry export that another package defines, and a name in two entries;
// - an aggregate export that no entry carries;
// - a cross-package import in a form that it does not read, or that names a renamed binding;
// - a cross-package import whose meaning the carrying entry lacks;
// - a record that differs from the entries. `public` is what the aggregate forwards. `needed` is
//   what a module of another package imports and the aggregate does not forward.
// It reads only the forms that it names and refuses every other form. It is scaffolding until
// stage C, where separate packages let Node and the compiler enforce the entries.
// `--package` reads another package directory, `--record` another record, `--frozen` another
// freeze. `--surface` prints the export map and its surfaces, and checks nothing more.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { aggregateEntries, packageEntries } from "./package-boundary-scan.mjs";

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
const fileName = (path) => relative(src, path).split(sep).join("/");
const inSrc = (d) => !fileName(d.getSourceFile().fileName).startsWith("..");
const sorted = (list) => [...list].sort();
const sameKeys = (a, b) =>
  sorted(Object.keys(a)).join("\n") === sorted(Object.keys(b)).join("\n");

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
if (config.options.stripInternal)
  throw new Error(
    "the build sets stripInternal; the check reads the forwarding declarations and cannot see a stripped definition",
  );
const program = ts.createProgram(config.fileNames, config.options);
const checker = program.getTypeChecker();
const emitted = new Map();
program.emit(undefined, (name, text) => emitted.set(resolve(name), text));
if (emitted.size === 0) throw new Error("the build emits no files");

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
      throw new Error(
        `${shown}: the build emits a form that the check does not read`,
      );
    return s.exportClause.elements.map((e) => e.name.text);
  });
}
const outputOf = (file, extension) =>
  resolve(
    ts
      .getOutputFileNames(config, join(src, ...file.split("/")), false)
      .find((o) => o.endsWith(extension)),
  );

// The final symbol of a binding, the module under src that defines it (for an outside name, the
// last module under src that forwards it), whether any symbol on the way is a type, and whether
// the final declaration is a value.
function meaning(symbol) {
  let at = symbol;
  let type = false;
  let forwarder;
  for (;;) {
    if (at.flags & ts.SymbolFlags.Type) type = true;
    for (const d of at.declarations ?? [])
      if (inSrc(d)) forwarder = d.getSourceFile().fileName;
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
  const value = (at.flags & ts.SymbolFlags.Value) !== 0;
  return { symbol: at, file: fileName(file), type, value };
}
// Each name of a module. Its values are the names of its emitted .js. Its types are the names of
// its emitted .d.ts that have the type meaning.
function namesOf(
  file,
  js = outputOf(file, ".js"),
  dts = outputOf(file, ".d.ts"),
) {
  const source = program.getSourceFile(join(src, ...file.split("/")));
  const module = source && checker.getSymbolAtLocation(source);
  if (!module) throw new Error(`${file} is not a module of the build`);
  const symbols = new Map(
    checker.getExportsOfModule(module).map((s) => [s.name, s]),
  );
  const values = new Set(emittedNames(js));
  const declared = new Set(emittedNames(dts));
  return new Map(
    [...new Set([...values, ...declared])].map((name) => {
      const m = meaning(symbols.get(name));
      return [
        name,
        {
          ...m,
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
  declarations: sorted(
    [...names].filter(([, m]) => m.declared).map(([n]) => n),
  ),
});

// The export map, compared key by key. The conditions inside one target keep their order.
const outputs = new Map(
  config.fileNames.flatMap((f) =>
    ts
      .getOutputFileNames(config, f, false)
      .map((o) => [resolve(o), fileName(f)]),
  ),
);
const exportMap = json(join(pkg, "package.json")).exports;
const frozen = json(
  option("--frozen", join(root, "contracts", "aggregate-surface.json")),
);
if (
  !process.argv.includes("--surface") &&
  (!sameKeys(exportMap, frozen.exports) ||
    Object.keys(exportMap).some(
      (k) => JSON.stringify(exportMap[k]) !== JSON.stringify(frozen.exports[k]),
    ))
)
  throw new Error("the package.json export map is not the pinned map");
const surfaces = {};
for (const [subpath, targets] of Object.entries(exportMap)) {
  const [dts, js] = [targets.types, targets.default].map((t) =>
    resolve(pkg, String(t)),
  );
  if (!outputs.has(dts) || !emitted.has(dts) || !emitted.has(js))
    throw new Error(
      `exports["${subpath}"] names a target that the build does not emit`,
    );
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
if (!sameKeys(record.entries, packageEntries))
  throw new Error("the record's entries are not the declared package entries");

const entries = new Map(
  Object.keys(packageEntries).map((f) => [f, namesOf(f)]),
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

// What the aggregate forwards, by entry and spelling. Its entry points hold only named lists.
const published = new Set();
for (const file of Object.keys(aggregateEntries))
  for (const s of program.getSourceFile(join(src, file)).statements) {
    if (
      !ts.isExportDeclaration(s) ||
      !s.exportClause ||
      !ts.isNamedExports(s.exportClause)
    )
      throw new Error(
        `${file}: an aggregate entry point holds only export { ... } from`,
      );
    const entry = join(
      dirname(file),
      s.moduleSpecifier.text.replace(/\.js$/, ".ts"),
    );
    for (const e of s.exportClause.elements) {
      if (!entries.get(entry)?.has(e.name.text))
        throw new Error(
          `the aggregate's ${file} exports ${e.name.text}, which no entry carries`,
        );
      published.add(`${entry} ${e.name.text}`);
    }
  }

// Every cross-package use, in the three forms below and no other. A type-only use needs the type
// meaning from its entry. Any other use needs every meaning of the declaration.
const unsupported = (from, detail) =>
  new Error(`${from}: unsupported cross-package import form (${detail})`);
const uses = new Map();
for (const source of program.getSourceFiles()) {
  const from = fileName(source.fileName);
  if (
    from.startsWith("..") ||
    packageOf(from) === "aggregate" ||
    packageEntries[from]
  )
    continue;
  const across = (spec) =>
    typeof spec === "string" &&
    spec.startsWith(".") &&
    packageOf(
      fileName(resolve(dirname(source.fileName), spec.replace(/\.js$/, ".ts"))),
    ) !== packageOf(from);
  const use = (node, typeOnly) => {
    const symbol = checker.getSymbolAtLocation(node);
    if (!symbol) throw unsupported(from, `${node.text} does not resolve`);
    const m = meaning(symbol);
    if (node.text !== m.symbol.name)
      throw unsupported(from, `${node.text} renames ${m.symbol.name}`);
    if (packageOf(m.file) === packageOf(from)) return;
    const row = uses.get(m.symbol) ?? {
      ...m,
      name: node.text,
      by: new Set(),
      needs: new Set(),
    };
    row.by.add(packageOf(from));
    if (typeOnly) row.needs.add("type");
    else {
      if (m.value) row.needs.add("value");
      if (m.type) row.needs.add("type");
    }
    uses.set(m.symbol, row);
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && across(node.moduleSpecifier.text)) {
      const clause = node.importClause;
      if (
        !clause ||
        clause.name ||
        !clause.namedBindings ||
        !ts.isNamedImports(clause.namedBindings)
      )
        throw unsupported(
          from,
          `an import of ${node.moduleSpecifier.text} without named bindings`,
        );
      for (const e of clause.namedBindings.elements)
        use(e.propertyName ?? e.name, clause.isTypeOnly || e.isTypeOnly);
    } else if (
      ts.isExportDeclaration(node) &&
      across(node.moduleSpecifier?.text)
    ) {
      if (!node.exportClause || !ts.isNamedExports(node.exportClause))
        throw unsupported(from, `export * from ${node.moduleSpecifier.text}`);
      for (const e of node.exportClause.elements)
        use(e.propertyName ?? e.name, node.isTypeOnly || e.isTypeOnly);
    } else if (
      ts.isImportTypeNode(node) &&
      across(node.argument.literal?.text)
    ) {
      if (!node.qualifier)
        throw unsupported(
          from,
          `import("${node.argument.literal.text}") with no name`,
        );
      let top = node.qualifier;
      while (ts.isQualifiedName(top)) top = top.left;
      use(top, !node.isTypeOf);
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

// A use that the aggregate does not forward is needed. It goes to the entry whose `for` names
// every importing package, or else to the package's root entry.
const needed = new Set();
for (const row of uses.values()) {
  const at = carrier.get(row.name);
  const by = [...row.by].join(", ");
  const roots = Object.entries(packageEntries).filter(
    ([, e]) => e.package === packageOf(row.file) && !e.host,
  );
  const want = (roots.find(
    ([, e]) => e.for && [...row.by].every((p) => p === e.for),
  ) ?? roots.find(([, e]) => !e.for))?.[0];
  if (!at)
    throw new Error(
      `${want} does not export ${row.name}, which ${by} imports from ${row.file}`,
    );
  const got = entries.get(at).get(row.name);
  if (got.symbol !== row.symbol)
    throw new Error(
      `${at} exports another ${row.name} than ${row.file} defines`,
    );
  for (const need of row.needs)
    if (!got[need])
      throw new Error(
        `${at} does not carry the ${need} meaning of ${row.name}, which ${by} uses`,
      );
  if (published.has(`${at} ${row.name}`)) continue;
  if (at !== want)
    throw new Error(
      `${row.name}, which ${by} imports, belongs in ${want}, not ${at}`,
    );
  needed.add(`${at} ${row.name}`);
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
      .map((o) => [
        o,
        sorted(part[o].values ?? []),
        sorted(part[o].types ?? []),
      ]),
  );
for (const [file, names] of entries) {
  const rows = { public: [], needed: [] };
  for (const [name, m] of names) {
    if (published.has(`${file} ${name}`)) rows.public.push({ ...m, name });
    else if (needed.has(`${file} ${name}`)) rows.needed.push({ ...m, name });
    else
      throw new Error(
        `${file} exports ${name}, which the aggregate does not publish and no other package imports`,
      );
  }
  for (const part of ["public", "needed"])
    if (canonical(record.entries[file][part]) !== canonical(group(rows[part])))
      throw new Error(
        `the record's ${part} part of ${file} is wrong; it should be ${JSON.stringify(group(rows[part]))}`,
      );
}

console.log(
  `Package entries green: ${entries.size} entries, ${carrier.size} names, ${needed.size} needed, ${published.size} aggregate exports.`,
);
