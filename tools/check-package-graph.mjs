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
import { builtinModules, createRequire } from "node:module";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  aggregateEntries,
  checkRustSourceReads,
  entryOfSpecifier,
  hostModules,
  packageDirectories,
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
  const own = map.roots[packageOf.get(from)];
  if (!path.startsWith(own + sep))
    throw new Error(
      `${fileName(from)}: the relative import ${specifier} leaves the source root of ${packageOf.get(from)}; another package is imported by its name (SPEC-19 C-6)`,
    );
  if (!scanned.has(path)) {
    throw new Error(
      `${fileName(from)}: unresolved local import ${specifier}`,
    );
  }
  return path;
}

// The entry file that a package-name reference names. A module reaches another package only by
// named imports, named re-exports and qualified import types (C-7), and never its own package.
function packageTarget(from, edge) {
  const key = entryOfSpecifier(edge.specifier);
  if (!key) return undefined;
  const fromFile = fileName(from);
  if (packageEntries[key].package === packageOf.get(from))
    throw new Error(
      `${fromFile} imports its own package as ${edge.specifier}; inside a package, a module uses a relative path`,
    );
  if (edge.form !== "named" || !edge.bindings?.length)
    throw new Error(
      `${fromFile}: ${edge.form === "named" ? "an import with no names" : edge.form} of ${edge.specifier}; another package is reached only by named imports, named re-exports and qualified import types (SPEC-19 C-7)`,
    );
  const target = map.byKey.get(key);
  if (!target)
    throw new Error(`${fromFile}: unresolved package import ${edge.specifier}`);
  return target.path;
}

// What each module exports, read from its statements: a name that it declares, or a name that it
// forwards from a specifier under another name. `export *` lists its specifiers.
function exportTable(ast) {
  const imported = new Map();
  const names = new Map();
  const stars = [];
  const exported = (node) =>
    node.modifiers?.some((m) => m.kind === typescript.SyntaxKind.ExportKeyword);
  for (const s of ast.statements) {
    if (typescript.isImportDeclaration(s) && s.importClause?.namedBindings)
      if (typescript.isNamedImports(s.importClause.namedBindings))
        for (const e of s.importClause.namedBindings.elements)
          imported.set(e.name.text, {
            specifier: s.moduleSpecifier.text,
            name: (e.propertyName ?? e.name).text,
          });
  }
  for (const s of ast.statements) {
    if (typescript.isExportDeclaration(s)) {
      if (!s.exportClause) {
        if (s.moduleSpecifier) stars.push(s.moduleSpecifier.text);
        continue;
      }
      if (!typescript.isNamedExports(s.exportClause)) continue;
      for (const e of s.exportClause.elements) {
        const local = (e.propertyName ?? e.name).text;
        names.set(
          e.name.text,
          s.moduleSpecifier
            ? { specifier: s.moduleSpecifier.text, name: local }
            : (imported.get(local) ?? "local"),
        );
      }
    } else if (typescript.isVariableStatement(s) && exported(s)) {
      for (const d of s.declarationList.declarations)
        if (typescript.isIdentifier(d.name)) names.set(d.name.text, "local");
    } else if (s.name && exported(s)) names.set(s.name.text, "local");
  }
  return { names, stars };
}

// The bare specifiers of a module: each import, re-export, import type and dynamic import that
// names no relative path, with whether its use is type-only.
function bareSpecifiers(ast) {
  const out = [];
  const add = (text, optional) => {
    if (typeof text === "string" && !text.startsWith(".")) out.push({ specifier: text, optional });
  };
  const visit = (node) => {
    if ((typescript.isImportDeclaration(node) || typescript.isExportDeclaration(node)) && node.moduleSpecifier) {
      const clause = typescript.isImportDeclaration(node) ? node.importClause : node;
      const named = typescript.isImportDeclaration(node) ? clause?.namedBindings : node.exportClause;
      const typeOnly = Boolean(
        node.isTypeOnly ||
          clause?.isTypeOnly ||
          (named?.elements?.length > 0 &&
            named.elements.every((e) => e.isTypeOnly) &&
            !node.importClause?.name),
      );
      add(node.moduleSpecifier.text, typeOnly);
    } else if (typescript.isImportTypeNode(node) && typescript.isLiteralTypeNode(node.argument))
      add(node.argument.literal.text, true);
    else if (
      typescript.isCallExpression(node) &&
      node.expression.kind === typescript.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      typescript.isStringLiteralLike(node.arguments[0])
    )
      add(node.arguments[0].text, false);
    typescript.forEachChild(node, visit);
  };
  visit(ast);
  return out;
}

const files = map.files.map((f) => f.path);
const scanned = new Set(files);
const bareUses = new Map();
const sourceOwners = new Set(
  files.map(ownerOf).filter((p) => p !== "aggregate" && p !== "packages"),
);
for (const owner of sourceOwners) {
  if (!(owner in allowedDependencies))
    throw new Error(`undeclared owner: ${owner}`);
}
const packageOf = new Map(map.files.map((f) => [f.path, f.package]));
const edges = [];
const tables = new Map();
for (const from of files) {
  const ast = typescript.createSourceFile(
    from,
    readFileSync(from, "utf8"),
    typescript.ScriptTarget.Latest,
    true,
  );
  tables.set(from, exportTable(ast));
  bareUses.set(from, bareSpecifiers(ast));
  if (ownerOf(from) === "aggregate" && !aggregateEntries[fileName(from)])
    throw new Error(
      `${fileName(from)}: only the aggregate's entry points (${Object.keys(aggregateEntries).join(", ")}) sit in its source root`,
    );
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
    const local = localTarget(from, edge.specifier);
    const to = local ?? packageTarget(from, edge);
    if (to) {
      const fromFile = fileName(from);
      const toFile = fileName(to);
      const entry = entryOf(from);
      if (entry && packageOf.get(to) !== entry.package)
        throw new Error(
          `${fromFile}: the entry of ${entry.package} forwards ${toFile}, a module of ${packageOf.get(to)}`,
        );
      if (local && entryOf(to))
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
      edges.push({
        from,
        to,
        kind: edge.kind,
        ...(local ? {} : { specifier: edge.specifier, bindings: edge.bindings }),
      });
    }
  }
}

// PK-3 across packages: each name that a module imports from another package has a route, the
// modules from the entry to the declaration. The owner edge runs from the importing module to
// the module through which the entry exposes the name, and each hop of the route is an edge of
// the graph, so the owner rules check it too.
const linked = new Set(edges.map((e) => `${e.from}\0${e.to}`));
function route(at, name, seen = new Set()) {
  const where = `${fileName(at)} ${name}`;
  if (seen.has(where)) throw new Error(`the route of ${name} loops at ${fileName(at)}`);
  seen.add(where);
  const table = tables.get(at);
  const found = table.names.get(name);
  const next = (specifier) => {
    const to =
      localTarget(at, specifier) ??
      map.byKey.get(entryOfSpecifier(specifier) ?? "")?.path;
    if (!to || !linked.has(`${at}\0${to}`))
      throw new Error(`the route of ${name} leaves ${fileName(at)} by no edge of the graph (${specifier})`);
    return to;
  };
  if (found === "local") return [at];
  // A name from outside the repository ends its route at the last module that forwards it.
  if (found && !found.specifier.startsWith(".") && !entryOfSpecifier(found.specifier)) return [at];
  if (found) return [at, ...route(next(found.specifier), found.name, seen)];
  const stars = table.stars
    .map((specifier) => next(specifier))
    .filter((to) => tables.get(to).names.has(name) || tables.get(to).stars.length > 0);
  if (stars.length === 1) return [at, ...route(stars[0], name, seen)];
  throw new Error(`${fileName(at)} does not export ${name}`);
}
const routed = [];
for (const e of edges) {
  if (!e.specifier) continue;
  for (const name of e.bindings) {
    const hops = route(e.to, name);
    if (hops.length < 2)
      throw new Error(`${fileName(e.to)} declares ${name}; an entry only forwards`);
    routed.push({ from: e.from, to: hops[1], kind: e.kind, through: e.specifier, name });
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

const ownerEdges = [...edges.filter((e) => !e.specifier), ...routed].filter(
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
      `undeclared ${e.kind} owner edge: ${ownerOf(e.from)} -> ${ownerOf(e.to)} (${fileName(e.from)} -> ${fileName(e.to)}${e.through ? `, ${e.name} through ${e.through}` : ""})`,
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

// A pure module does not name a host entry of another package, at runtime or for its types.
for (const e of edges)
  if (
    e.specifier &&
    ownerOf(e.from) !== "aggregate" &&
    !entryOf(e.from) &&
    !hostModules[fileName(e.from)] &&
    entryOf(e.to)?.host
  )
    throw new Error(
      `${fileName(e.from)}: pure module reaches undeclared host capability ${fileName(e.to)}`,
    );

// C-3: every source file that the TypeScript configuration of the gates reads under a source
// root has a key of the map.
const sourceConfig = join(ts, "tsconfig.json");
if (existsSync(sourceConfig)) {
  const parsed = typescript.getParsedCommandLineOfConfigFile(sourceConfig, {}, {
    ...typescript.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => {
      throw new Error(typescript.flattenDiagnosticMessageText(d.messageText, "\n"));
    },
  });
  for (const file of parsed.fileNames.map((f) => resolve(f)))
    if (
      [join(ts, "packages") + sep, join(ts, "src") + sep].some((at) => file.startsWith(at)) &&
      !scanned.has(file)
    )
      throw new Error(
        `${file.slice(ts.length + 1).split(sep).join("/")}: tsconfig.json reads this source file, and the map gives it no key`,
      );
} else if (!partialSource) throw new Error("the TypeScript directory has no tsconfig.json");

// C-12: each bare specifier that a package's source names, other than a Node builtin, is in that
// package's own dependencies or peerDependencies. A type-only use, and a load by the pinned
// loader, may name an optional peer dependency. The workspace root's devDependencies do not count.
const builtins = new Set(builtinModules);
const manifests = new Map();
const manifestOf = (name) => {
  if (!manifests.has(name)) {
    const at = join(ts, packageDirectories[name], "package.json");
    manifests.set(name, existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) : undefined);
  }
  return manifests.get(name);
};
for (const from of files) {
  const name = packageOf.get(from);
  const manifest = manifestOf(name);
  if (!manifest) {
    if (partialSource) continue;
    throw new Error(`${packageDirectories[name]}/package.json does not exist`);
  }
  const uses = [...bareUses.get(from)];
  for (const load of hostModules[fileName(from)]?.loader?.loads ?? []) uses.push({ specifier: load, optional: true });
  for (const { specifier, optional } of uses) {
    if (specifier.startsWith("node:") || builtins.has(specifier)) continue;
    const parts = specifier.split("/");
    const dependency = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
    const peer = manifest.peerDependencies?.[dependency] !== undefined;
    const optionalPeer = peer && manifest.peerDependenciesMeta?.[dependency]?.optional === true;
    if (manifest.dependencies?.[dependency] !== undefined || (peer && (!optionalPeer || optional))) continue;
    throw new Error(
      `${fileName(from)} imports ${specifier}, which ${manifest.name ?? name} does not declare in dependencies or peerDependencies${optionalPeer ? " (an optional peer serves a type-only use only)" : ""}`,
    );
  }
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
