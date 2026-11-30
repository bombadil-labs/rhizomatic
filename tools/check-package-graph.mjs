#!/usr/bin/env node
// Check local TypeScript source imports at both runtime and declaration time.
// `--report` prints the actual module edges; the default checks for cycles, rejects imports
// that escape an owner through another owner's barrel, and checks the tier packages of
// SPEC-19 (PK-1, PK-2), and its package entries (PK-4, PK-10). `--source` scans another TypeScript
// directory in the layout of the map; `--boundaries` reads other cards.
// `--partial-source` (with `--source`) marks a fixture tree that holds only some files, so an
// override for a file that it does not hold is not refused. The files, their keys and their
// packages come from the map in package-boundary-scan.mjs, which also proves that each file has
// one key (SPEC-19 C-3).
import { createRequire } from "node:module";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  aggregateEntries,
  checkRustSourceReads,
  hostModules,
  packageDrivers,
  packageEntries,
  packageRoots,
  packageTiers,
  scanBoundarySource,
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
const production = join(root, tsDirectory);
const source = option("--source", undefined);
const partialSource = process.argv.includes("--partial-source");
if (partialSource && !source)
  throw new Error("--partial-source needs --source");
if (
  partialSource &&
  [production, ...Object.values(packageRoots({ ts: production }))].some(
    (at) => existsSync(at) && existsSync(source) && realpathSync(source) === realpathSync(at),
  )
)
  throw new Error("--partial-source may not name the production source tree");
const ts = source ?? production;
const require = createRequire(join(production, "package.json"));
const typescript = require("typescript");
const report = process.argv.includes("--report");
const cards = JSON.parse(
  readFileSync(
    option("--boundaries", join(root, "contracts/command/BOUNDARIES.json")),
    "utf8",
  ),
).cards;
if (
  !Array.isArray(cards) ||
  new Set(cards.map((c) => c.id)).size !== cards.length
)
  throw new Error("invalid boundary owner inventory");
const owners = new Set(cards.map((c) => c.id));
const isPackage = (name) =>
  typeof name === "string" &&
  name !== "aggregate" &&
  Object.hasOwn(packageTiers, name);
for (const card of cards) {
  if (
    !Array.isArray(card.allowed_dependencies) ||
    card.allowed_dependencies.some((id) => !owners.has(id))
  )
    throw new Error(`invalid declared dependencies: ${card.id}`);
  if (card.id === "aggregate" || card.id === "packages")
    throw new Error(`a card may not be named ${card.id}`);
  if (card.package === undefined)
    throw new Error(`card ${card.id} declares no package`);
  if (!isPackage(card.package))
    throw new Error(`invalid package: ${card.id}`);
  if (
    card.package_files !== undefined &&
    (!Array.isArray(card.package_files) ||
      card.package_files.some(
        (o) => typeof o?.file !== "string" || !isPackage(o.package),
      ))
  )
    throw new Error(`invalid package files: ${card.id}`);
  for (const { file } of card.package_files ?? [])
    if (
      file
        .split("/")
        .some((part) => part === "" || part === "." || part === "..") ||
      file.includes("\\")
    )
      throw new Error(
        `package override is not an exact path under src: ${card.id} ${file}`,
      );
}
const allowedDependencies = Object.fromEntries(
  cards.map((c) => [c.id, c.allowed_dependencies]),
);

const map = sourceMap({ ts, cards, partial: partialSource });
if (!source) checkRustSourceReads(root);
const ownerOf = (path) => map.byPath.get(path).owner;
const entryOf = (path) => packageEntries[fileName(path)];
const fileName = (path) => map.byPath.get(path)?.key ?? path;

function localTarget(from, specifier) {
  if (!specifier.startsWith(".")) return undefined;
  if (
    fileURLToPath(new URL(specifier, pathToFileURL(from))) !==
    resolve(dirname(from), specifier)
  )
    throw new Error(
      `${fileName(from)}: unsupported local import specifier ${specifier}`,
    );
  const path = resolve(dirname(from), specifier.replace(/\.js$/, ".ts"));
  if (!scanned.has(path)) {
    throw new Error(
      `${fileName(from)}: unresolved local import ${specifier}`,
    );
  }
  return path;
}

const files = map.files.map((f) => f.path);
const scanned = new Set(files);
const sourceOwners = new Set(
  files.map(ownerOf).filter((p) => p !== "aggregate" && p !== "packages"),
);
for (const owner of sourceOwners) {
  if (!(owner in allowedDependencies))
    throw new Error(`undeclared owner: ${owner}`);
}
const packageOf = new Map(map.files.map((f) => [f.path, f.package]));
const edges = [];
for (const from of files) {
  const ast = typescript.createSourceFile(
    from,
    readFileSync(from, "utf8"),
    typescript.ScriptTarget.Latest,
    true,
  );
  if (ownerOf(from) === "aggregate" && !aggregateEntries[fileName(from)]) {
    if (
      ast.statements.length !== 1 ||
      !typescript.isExportDeclaration(ast.statements[0])
    ) {
      throw new Error(
        `${fileName(from)} must only re-export its internal package module`,
      );
    }
  }
  if (
    (entryOf(from) || aggregateEntries[fileName(from)]) &&
    !ast.statements.every(
      (s) =>
        typescript.isExportDeclaration(s) &&
        !s.isTypeOnly &&
        s.moduleSpecifier &&
        s.exportClause &&
        typescript.isNamedExports(s.exportClause) &&
        s.exportClause.elements.every(
          (e) => !e.propertyName && e.name.text !== "default",
        ),
    )
  )
    throw new Error(
      `${fileName(from)}: an entry module only re-exports names, with export { a, type B } from, and renames none`,
    );
  for (const edge of scanBoundarySource(
    typescript,
    ast,
    fileName(from),
    ownerOf(from),
  )) {
    const to = localTarget(from, edge.specifier);
    if (to) {
      const fromFile = fileName(from);
      const toFile = fileName(to);
      const entry = entryOf(from);
      if (entry && packageOf.get(to) !== entry.package)
        throw new Error(
          `${fromFile}: the entry of ${entry.package} forwards ${toFile}, a module of ${packageOf.get(to)}`,
        );
      if (entryOf(to) && !aggregateEntries[fromFile])
        throw new Error(`${fromFile} imports the package entry ${toFile}`);
      if (aggregateEntries[fromFile] && !aggregateEntries[fromFile].forwards.includes(toFile))
        throw new Error(
          `${fromFile}: the aggregate's ${aggregateEntries[fromFile].subpath} forwards ${toFile}, which is not one of its entries`,
        );
      if (
        ownerOf(from) !== "aggregate" &&
        !entry &&
        !hostModules[fromFile] &&
        hostModules[toFile]
      ) {
        throw new Error(
          `${fromFile}: pure module reaches undeclared host capability ${toFile}`,
        );
      }
      edges.push({ from, to, kind: edge.kind });
    }
  }
}

function findCycle(nodes, links) {
  const outgoing = new Map([...nodes].map((node) => [node, []]));
  for (const [from, to] of links) outgoing.get(from)?.push(to);
  const visited = new Set();
  const active = new Set();
  const stack = [];
  function visit(node) {
    if (active.has(node)) return [...stack.slice(stack.indexOf(node)), node];
    if (visited.has(node)) return undefined;
    active.add(node);
    stack.push(node);
    for (const to of outgoing.get(node) ?? []) {
      const cycle = visit(to);
      if (cycle) return cycle;
    }
    stack.pop();
    active.delete(node);
    visited.add(node);
    return undefined;
  }
  for (const node of nodes) {
    const cycle = visit(node);
    if (cycle) return cycle;
  }
  return undefined;
}

const runtimeCycle = findCycle(
  files,
  edges.filter((e) => e.kind === "runtime").map((e) => [e.from, e.to]),
);
if (runtimeCycle)
  throw new Error(
    `runtime module cycle: ${runtimeCycle.map((f) => fileName(f)).join(" -> ")}`,
  );
const declarationCycle = findCycle(
  files,
  edges.map((e) => [e.from, e.to]),
);

const ownerEdges = edges.filter(
  (e) =>
    ownerOf(e.from) !== ownerOf(e.to) &&
    ownerOf(e.from) !== "aggregate" &&
    !entryOf(e.from),
);
for (const e of ownerEdges) {
  if (ownerOf(e.to) === "aggregate") {
    throw new Error(
      `${fileName(e.from)} imports aggregate ${fileName(e.to)}`,
    );
  }
  if (!allowedDependencies[ownerOf(e.from)]?.includes(ownerOf(e.to))) {
    throw new Error(
      `undeclared ${e.kind} owner edge: ${ownerOf(e.from)} -> ${ownerOf(e.to)} (${fileName(e.from)} -> ${fileName(e.to)})`,
    );
  }
}
const ownerCycle = findCycle(
  sourceOwners,
  ownerEdges.map((e) => [ownerOf(e.from), ownerOf(e.to)]),
);
if (ownerCycle)
  throw new Error(
    `owner cycle (runtime or declarations): ${ownerCycle.join(" -> ")}`,
  );

for (const e of edges) {
  const from = packageOf.get(e.from);
  const to = packageOf.get(e.to);
  if (
    from !== to &&
    !(packageTiers[to] < packageTiers[from]) &&
    packageDrivers[from] !== to
  )
    throw new Error(
      `${e.kind} package edge against the tier order: ${from} -> ${to} (${fileName(e.from)} -> ${fileName(e.to)})`,
    );
}

const runtimeFrom = new Map(files.map((f) => [f, []]));
for (const e of edges) if (e.kind === "runtime") runtimeFrom.get(e.from).push(e.to);
for (const [file, permitted] of [
  ...Object.entries(packageEntries)
    .filter(([, entry]) => !entry.host)
    .map(([file]) => [file, []]),
  ...Object.entries(aggregateEntries)
    .filter(([, entry]) => entry.hosts)
    .map(([file, entry]) => [file, entry.hosts]),
]) {
  const start = map.byKey.get(file)?.path;
  if (!start) continue;
  const path = new Map([[start, [file]]]);
  for (const at of path.keys())
    for (const to of runtimeFrom.get(at)) {
      if (path.has(to)) continue;
      path.set(to, [...path.get(at), fileName(to)]);
      if (hostModules[fileName(to)] && !permitted.includes(fileName(to)))
        throw new Error(
          `${file} reaches the host module ${fileName(to)} at runtime (${path.get(to).join(" -> ")})`,
        );
    }
}

if (report) {
  for (const e of edges) {
    console.log(
      `${fileName(e.from)} -> ${fileName(e.to)} [${e.kind}]`,
    );
  }
  console.log("Owner edges:");
  for (const e of [
    ...new Set(
      ownerEdges.map(
        (e) => `${ownerOf(e.from)} -> ${ownerOf(e.to)} [${e.kind}]`,
      ),
    ),
  ].sort())
    console.log(e);
  if (declarationCycle)
    console.log(
      `Existing declaration cycle: ${declarationCycle.map((f) => fileName(f)).join(" -> ")}`,
    );
}
console.log(
  `Package graph green: ${files.length} modules, ${edges.length} local imports, ${sourceOwners.size} owners, ${new Set(packageOf.values()).size} packages with the aggregate, ${files.filter(entryOf).length} package entries.`,
);
