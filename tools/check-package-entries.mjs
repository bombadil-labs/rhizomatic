#!/usr/bin/env node
// SPEC-19 stage B: check the names of each package entry against contracts/package-entries.json.
// The check reads the entry modules and the aggregate's entry points as text: each entry module
// is a list of `export { ... } from` declarations. It refuses an aggregate export that no entry
// carries, an entry export that the record does not list (or lists in another owner or kind), a
// name in two entries, a public name that the aggregate does not export and a needed name that
// it does. `implementations/ts/test/package-entries.test.ts` checks each kind at runtime.
// `--source` reads another source root; `--record` reads another record.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { aggregateEntries, packageEntries } from "./package-boundary-scan.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function option(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  if (!process.argv[index + 1]) throw new Error(`missing ${name} path`);
  return resolve(process.argv[index + 1]);
}
const src = option("--source", join(root, "implementations", "ts", "src"));
const record = JSON.parse(
  readFileSync(
    option("--record", join(root, "contracts", "package-entries.json")),
    "utf8",
  ),
);
const ts = createRequire(join(root, "implementations", "ts", "package.json"))(
  "typescript",
);

if (
  record.format !== "rhizomatic-package-entries/1" ||
  typeof record.entries !== "object"
)
  throw new Error("invalid package entry record");
const declared = Object.keys(packageEntries).sort().join("\n");
if (Object.keys(record.entries).sort().join("\n") !== declared)
  throw new Error("the record's entries are not the declared package entries");

// The names that one module re-exports: name -> { kind, from }. `export *` forwards an entry.
function reexports(file, entries) {
  const ast = ts.createSourceFile(
    file,
    readFileSync(join(src, file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const names = new Map();
  const add = (name, value) => {
    if (names.has(name)) throw new Error(`${file} exports ${name} twice`);
    names.set(name, value);
  };
  for (const s of ast.statements) {
    if (
      !ts.isExportDeclaration(s) ||
      !s.moduleSpecifier ||
      !ts.isStringLiteral(s.moduleSpecifier)
    )
      throw new Error(`${file}: only export ... from declarations are read`);
    const from = join(
      dirname(file),
      s.moduleSpecifier.text.replace(/\.js$/, ".ts"),
    )
      .split("\\")
      .join("/");
    if (!s.exportClause) {
      if (!entries?.has(from))
        throw new Error(
          `${file}: export * from ${from}, which is not an entry`,
        );
      for (const [name, value] of entries.get(from))
        add(name, { ...value, entry: from });
      continue;
    }
    if (!ts.isNamedExports(s.exportClause))
      throw new Error(`${file}: a namespace export is not read`);
    for (const e of s.exportClause.elements) {
      if (e.propertyName)
        throw new Error(`${file}: ${e.propertyName.text} is renamed`);
      add(e.name.text, {
        kind: s.isTypeOnly || e.isTypeOnly ? "types" : "values",
        from,
        entry: entries?.has(from) ? from : undefined,
      });
    }
  }
  return names;
}

const entries = new Map(
  Object.keys(packageEntries).map((file) => [file, reexports(file)]),
);
const aggregate = new Map(
  Object.entries(aggregateEntries).map(([file, { subpath }]) => [
    subpath,
    reexports(file, entries),
  ]),
);
const exported = new Map();
for (const names of aggregate.values())
  for (const [name, value] of names)
    exported.set(`${value.entry} ${name}`, true);

const carrier = new Map();
for (const [file, names] of entries) {
  const listed = new Map();
  for (const part of ["public", "needed"]) {
    const owners = record.entries[file][part];
    if (typeof owners !== "object" || owners === null)
      throw new Error(`${file}: the record has no ${part} part`);
    for (const [owner, kinds] of Object.entries(owners))
      for (const kind of ["values", "types"])
        for (const name of kinds[kind] ?? []) {
          if (listed.has(name))
            throw new Error(`${file}: the record lists ${name} twice`);
          listed.set(name, { part, owner, kind });
        }
  }
  for (const [name, { kind, from }] of names) {
    const row = listed.get(name);
    if (!row)
      throw new Error(
        `${file} exports ${name}, which the record does not list`,
      );
    const owner = from.split("/")[0];
    if (row.owner !== owner || row.kind !== kind)
      throw new Error(
        `${file} exports ${name} as ${kind} of ${owner}; the record lists it as ${row.kind} of ${row.owner}`,
      );
    if (carrier.has(name))
      throw new Error(
        `${name} is carried by two entries: ${carrier.get(name)} and ${file}`,
      );
    carrier.set(name, file);
    const published = exported.has(`${file} ${name}`);
    if (row.part === "public" && !published)
      throw new Error(
        `${file}: public name ${name} is not exported by the aggregate`,
      );
    if (row.part === "needed" && published)
      throw new Error(
        `${file}: needed name ${name} is exported by the aggregate`,
      );
  }
  for (const name of listed.keys())
    if (!names.has(name))
      throw new Error(
        `the record lists ${name} for ${file}, which does not export it`,
      );
}
for (const [subpath, names] of aggregate)
  for (const [name, { entry }] of names)
    if (!entry || carrier.get(name) !== entry)
      throw new Error(
        `the aggregate's ${subpath} exports ${name}, which no entry carries`,
      );

console.log(
  `Package entries green: ${entries.size} entries, ${carrier.size} names, ${[...aggregate.values()].reduce((n, m) => n + m.size, 0)} aggregate exports.`,
);
