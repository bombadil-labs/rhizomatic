// Direct source-boundary enforcement. This is not a proof of transitive purity:
// declared crypto intrinsics and capability adapters still require review.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

// SPEC-19 §3: the tier of each package. A package imports its own package and lower tiers only.
// A driver may also import the main package of its own tier.
export const packageTiers = {
  algebra: 1,
  store: 2,
  "store-sqlite": 2,
  peer: 3,
  command: 4,
  aggregate: 5,
};
export const packageDrivers = { "store-sqlite": "store" };

// SPEC-19 stage B and C-7: the entry module of each package root and subpath. An entry only
// re-exports names of its own package. A host entry may reach a host module; no other entry may,
// at runtime. contracts/package-entries.json lists the names of each entry. A name that the
// aggregate does not publish is internal (PK-13): it goes to the entry whose `for` names every
// package that imports it, or else to the package's `./internal` entry. `file` is the entry's
// path under its package's source root. The name of a package is `@bombadil/rhizomatic-<name>`.
export const packageEntries = {
  "packages/algebra.ts": { package: "algebra", subpath: ".", file: "index.ts" },
  "packages/algebra-internal.ts": {
    package: "algebra",
    subpath: "./internal",
    internal: true,
    file: "internal.ts",
  },
  "packages/store.ts": { package: "store", subpath: ".", file: "index.ts" },
  "packages/store-internal.ts": {
    package: "store",
    subpath: "./internal",
    internal: true,
    file: "internal.ts",
  },
  "packages/store-driver.ts": {
    package: "store",
    subpath: "./driver",
    internal: true,
    for: "store-sqlite",
    file: "driver.ts",
  },
  "packages/store-sqlite.ts": {
    package: "store-sqlite",
    subpath: ".",
    host: true,
    file: "index.ts",
  },
  "packages/peer.ts": { package: "peer", subpath: ".", file: "index.ts" },
  "packages/peer-internal.ts": {
    package: "peer",
    subpath: "./internal",
    internal: true,
    file: "internal.ts",
  },
  "packages/peer-node.ts": {
    package: "peer",
    subpath: "./node",
    host: true,
    file: "node.ts",
  },
  "packages/peer-node-http.ts": {
    package: "peer",
    subpath: "./node/http",
    host: true,
    file: "node-http.ts",
  },
  "packages/command.ts": { package: "command", subpath: ".", file: "index.ts" },
};
export const packageName = (name) => `@bombadil/rhizomatic-${name}`;
// The entry key that a package-name specifier names, or undefined for another specifier. A
// specifier of a tier package with no such subpath is refused.
export function entryOfSpecifier(specifier) {
  const m = /^@bombadil\/rhizomatic-([a-z-]+?)(\/.+)?$/.exec(specifier);
  const name = m && Object.keys(packageTiers).find((p) => p !== "aggregate" && p === m[1]);
  if (!name) return undefined;
  const subpath = m[2] ? `.${m[2]}` : ".";
  const key = Object.keys(packageEntries).find(
    (k) => packageEntries[k].package === name && packageEntries[k].subpath === subpath,
  );
  if (!key) throw new Error(`${specifier}: ${packageName(name)} has no entry ${subpath}`);
  return key;
}
// SPEC-19 PK-10: the aggregate's entry points, the entries each forwards, and the host modules
// that each may reach at runtime. `.` keeps the three HTTP exports and reaches no other host.
export const aggregateEntries = {
  "index.ts": {
    subpath: ".",
    forwards: [
      "packages/algebra.ts",
      "packages/store.ts",
      "packages/peer.ts",
      "packages/peer-node-http.ts",
      "packages/command.ts",
    ],
    hosts: ["federation/http.ts"],
  },
  "node.ts": { subpath: "./node", forwards: ["packages/peer-node.ts"] },
  "store-sqlite.ts": { subpath: "./store/sqlite", forwards: ["packages/store-sqlite.ts"] },
};

// SPEC-19 C-2 and C-3: where the files of each package are. A logical key is a path under the old
// `src`: an owner file (`storage/sqlite-store.ts`), an entry key or an aggregate key. Each key
// has one package and one physical file, and each physical file has one key. A package directory
// is relative to `tsDirectory`, and the package's source root is `<directory>/src`. Each tier
// package has its own directory; the aggregate is the TypeScript directory itself.
export const tsDirectory = "implementations/ts";
export const packageDirectories = {
  algebra: "packages/algebra",
  store: "packages/store",
  "store-sqlite": "packages/store-sqlite",
  peer: "packages/peer",
  command: "packages/command",
  aggregate: ".",
};
// The one place where Rust tests read TypeScript source by path, and the key of each constant.
export const rustSourceReads = {
  file: "implementations/rust/tests/support/ts_source.rs",
  keys: { STORE_TS: "storage/store.ts" },
};

export const boundaryCards = (repository) =>
  JSON.parse(
    readFileSync(join(repository, "contracts/command/BOUNDARIES.json"), "utf8"),
  ).cards;

// The source root of each package under the TypeScript directory `ts`, a fixture's included.
// `directories` replaces `packageDirectories` in a test of another layout.
export function packageRoots({ ts, directories = packageDirectories }) {
  return Object.fromEntries(
    Object.entries(directories).map(([name, directory]) => [
      name,
      resolve(join(ts, directory, "src")),
    ]),
  );
}

// The package of a key: its entry's, the aggregate's for a file at the top, or else its owner
// card's, with the card's file override.
export function packageOfKey(key, cards) {
  if (packageEntries[key]) return packageEntries[key].package;
  if (!key.includes("/")) return "aggregate";
  const owner = key.split("/")[0];
  const card = cards.find((c) => c.id === owner);
  if (!card) throw new Error(`undeclared owner: ${owner}`);
  return card.package_files?.find((o) => o.file === key)?.package ?? card.package;
}

// The physical file of a key, whether or not it exists.
export function sourcePath(key, { ts, cards, directories }) {
  return join(
    packageRoots({ ts, directories })[packageOfKey(key, cards)],
    ...(packageEntries[key]?.file ?? key).split("/"),
  );
}

// Every source file of every package root, with its key, package and owner, in key order. It
// refuses a file of another kind, a file that is not where the map puts its key (PK-1: its card,
// its override or its entry gives another package), an override that matches no file or names a
// file of another card, and an entry with no file. `partial` marks a fixture that holds only
// some files.
export function sourceMap({ ts, cards, partial = false, directories }) {
  const roots = packageRoots({ ts, directories });
  // C-3: each directory under packages/ is a package that the map names.
  const declared = new Set(
    Object.values(directories ?? packageDirectories).map((d) => resolve(ts, d)),
  );
  const packagesDir = join(ts, "packages");
  if (existsSync(packagesDir))
    for (const name of readdirSync(packagesDir))
      if (!declared.has(resolve(packagesDir, name)))
        throw new Error(`packages/${name}: a directory that the map does not name as a package`);
  // A TypeScript file of a package directory sits under its src, its dist or its node_modules.
  for (const [name, directory] of Object.entries(directories ?? packageDirectories)) {
    const at = resolve(ts, directory);
    if (name === "aggregate" || !existsSync(at)) continue;
    const stray = (dir) =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const path = join(dir, e.name);
        if (e.isDirectory())
          return dir === at && ["src", "dist", "node_modules"].includes(e.name) ? [] : stray(path);
        return /\.(c|m)?tsx?$/.test(e.name) ? [path] : [];
      });
    for (const path of stray(at))
      throw new Error(
        `${relative(ts, path).split(sep).join("/")}: a TypeScript file of package ${name} outside its src`,
      );
  }
  const shared = new Map();
  for (const [name, at] of Object.entries(roots))
    shared.set(at, [...(shared.get(at) ?? []), name]);
  const byKey = new Map();
  const byPath = new Map();
  const walk = (dir, at) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const path = join(dir, e.name);
      if (e.isDirectory()) return walk(path, at);
      if (!e.name.endsWith(".ts") || e.name.endsWith(".d.ts"))
        throw new Error(
          `${relative(at, path).split(sep).join("/")}: a source file of a kind that the graph check does not read; only .ts files that are not .d.ts may sit under src`,
        );
      return [path];
    });
  for (const [at, names] of shared) {
    if (!existsSync(at)) {
      if (partial) continue;
      throw new Error(`the source root of ${names.join(", ")} does not exist`);
    }
    for (const path of walk(at, at)) {
      const rel = relative(at, path).split(sep).join("/");
      const parts = rel.split("/");
      const entry = Object.keys(packageEntries).find(
        (k) => names.includes(packageEntries[k].package) && packageEntries[k].file === rel,
      );
      if (!entry && parts.length > 1 && parts[0] === "aggregate")
        throw new Error(
          `undeclared owner: aggregate (${rel}); only files directly in src belong to the aggregate`,
        );
      if (!entry && parts[0] === "packages")
        throw new Error(`undeclared package entry: ${rel}`);
      const key = entry ?? rel;
      const name = packageOfKey(key, cards);
      if (sourcePath(key, { ts, cards, directories }) !== path)
        throw new Error(
          `${rel}: a file in the source root of ${names.join(", ")}, but the map gives its key ${key} to ${name}`,
        );
      const owner = key.includes("/") ? key.split("/")[0] : "aggregate";
      const row = { key, package: name, owner, path };
      byKey.set(key, row);
      byPath.set(path, row);
    }
  }
  const overridden = new Set();
  for (const c of cards)
    for (const { file } of c.package_files ?? []) {
      if (!byKey.has(file)) {
        if (partial) continue;
        throw new Error(`package override matches no file: ${c.id} ${file}`);
      }
      if (byKey.get(file).owner !== c.id || overridden.has(file))
        throw new Error(
          `${file}: two packages (owner ${byKey.get(file).owner}, override in card ${c.id})`,
        );
      overridden.add(file);
    }
  for (const key of Object.keys(packageEntries))
    if (!partial && !byKey.has(key))
      throw new Error(`declared package entry matches no file: ${key}`);
  const files = [...byKey.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  return { roots, files, byKey, byPath };
}

// The manifest and the configurations of each package directory under the TypeScript directory
// `ts`: package.json, every tsconfig and the test runner's configuration, which sets how the
// gates resolve a package name (C-4).
export function packageConfigurations(ts) {
  return [...new Set(Object.values(packageDirectories).map((d) => join(ts, d)))].flatMap((dir) =>
    readdirSync(dir)
      .filter(
        (n) => n === "package.json" || /^tsconfig.*\.json$/.test(n) || n === "vitest.config.ts",
      )
      .map((n) => join(dir, n)),
  );
}

// The inputs of a TypeScript build identity, in order: each source file under its physical path,
// which names its package, each package manifest and configuration, and the lockfile. The towers
// and the M4 replay all fingerprint this one list (C-15).
export function sourceInputs(repository) {
  const ts = join(repository, tsDirectory);
  const label = (path) => relative(repository, path).split(sep).join("/");
  return [
    ...sourceMap({ ts, cards: boundaryCards(repository) }).files.map((f) => f.path),
    ...packageConfigurations(ts),
    join(ts, "package-lock.json"),
  ]
    .map((path) => [label(path), path])
    .sort(([a], [b]) => (a < b ? -1 : 1));
}

// The string literals of a Rust source, outside comments, as Rust reads them: a backslash, a newline
// and the leading whitespace that follows inside a literal are removed. Every prefix counts: none,
// b, c, r, br and cr, with any number of # for the raw forms; a raw form has no escapes. An
// unterminated literal or block comment is refused with the file's name, and the cursor always
// advances.
export function rustStringLiterals(text, name) {
  const out = [];
  const fail = (what) => {
    throw new Error(`${name}: unterminated ${what}`);
  };
  for (let i = 0; i < text.length; ) {
    const at = i;
    const rest = text.slice(i, i + 260);
    const literal = /^([bc]?)(r(#*))?"/.exec(rest);
    if (rest.startsWith("//")) {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end;
    } else if (rest.startsWith("/*")) {
      let depth = 0;
      do {
        if (text.startsWith("/*", i)) (depth++, (i += 2));
        else if (text.startsWith("*/", i)) (depth--, (i += 2));
        else i++;
      } while (depth > 0 && i < text.length);
      if (depth > 0) fail("block comment");
    } else if (literal && !/\w/.test(text[i - 1] ?? "")) {
      i += literal[0].length;
      if (literal[2] !== undefined) {
        const end = text.indexOf(`"${literal[3]}`, i);
        if (end === -1) fail("raw string literal");
        out.push(text.slice(i, end));
        i = end + 1 + literal[3].length;
      } else {
        let value = "";
        while (i < text.length && text[i] !== '"') {
          const continued = /^\\\r?\n\s*/.exec(text.slice(i, i + 200));
          if (continued) i += continued[0].length;
          else if (text[i] === "\\") (value += text.slice(i, i + 2)), (i += 2);
          else value += text[i++];
        }
        if (i >= text.length) fail("string literal");
        out.push(value);
        i++;
      }
    } else if (text[i] === "'") {
      const char = /^'(?:\\.[^'\n]*|[^\\'\n])'/.exec(rest);
      if (!char && text[i + 1] === "\\") fail("char literal");
      i += char ? char[0].length : 1;
    } else i++;
    if (i <= at) throw new Error(`${name}: the Rust scan did not advance at offset ${at}`);
  }
  return out;
}

// C-3: the Rust tests read TypeScript source only through `rustSourceReads.file`, and each path
// that it names is the file that the map gives the constant's key.
// Outside that file, no string literal of a Rust test or example ends with `.ts`.
export function checkRustSourceReads(repository) {
  const ts = join(repository, tsDirectory);
  const rust = join(repository, "implementations/rust");
  const shared = join(repository, rustSourceReads.file);
  const text = readFileSync(shared, "utf8");
  const found = [
    ...text.matchAll(
      /pub const (\w+): &str =\s*concat!\(\s*env!\("CARGO_MANIFEST_DIR"\),\s*"([^"]*)",?\s*\);/g,
    ),
  ];
  const names = found.map((m) => m[1]).sort();
  if (
    (text.match(/\bconst\b/g) ?? []).length !== found.length ||
    names.join() !== Object.keys(rustSourceReads.keys).sort().join()
  )
    throw new Error(
      `${rustSourceReads.file} must hold exactly the constants ${Object.keys(rustSourceReads.keys).join(", ")}, each as concat!(env!("CARGO_MANIFEST_DIR"), "<path>")`,
    );
  const cards = boundaryCards(repository);
  for (const [, name, path] of found) {
    const key = rustSourceReads.keys[name];
    const want = sourcePath(key, { ts, cards });
    if (resolve(rust + path) !== want)
      throw new Error(
        `${rustSourceReads.file}: ${name} reads ${path}, but the map puts ${key} at ${relative(rust, want).split(sep).join("/")}`,
      );
  }
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? walk(join(dir, e.name))
        : e.name.endsWith(".rs")
          ? [join(dir, e.name)]
          : [],
    );
  for (const file of ["tests", "examples"].flatMap((d) => walk(join(rust, d))))
    if (file !== shared && rustStringLiterals(
        readFileSync(file, "utf8"),
        relative(repository, file).split(sep).join("/"),
      ).some((l) => l.endsWith(".ts")))
      throw new Error(
        `${relative(repository, file).split(sep).join("/")} reads TypeScript source by a path of its own; read it through ${rustSourceReads.file}`,
      );
}

export const hostModules = {
  "federation/file-peer-state.ts": {
    modules: ["node:fs", "node:crypto", "node:path"],
    globals: { process: ["pid"] },
    reason:
      "Atomic peer-state file adapter; filesystem and random temporary names.",
  },
  "federation/file-durable-state.ts": {
    modules: ["node:fs", "node:crypto", "node:path"],
    globals: { process: ["pid"] },
    reason:
      "Atomic durable-state file adapter; filesystem and random temporary names.",
  },
  "federation/file-single-peer.ts": {
    modules: ["node:fs"],
    reason: "Explicit single-peer file opening capability.",
  },
  "federation/file-signed-loose-admission.ts": {
    modules: [],
    reason: "Explicit file admission adapter delegates durable-state writes.",
  },
  "storage/sqlite-store.ts": {
    modules: ["better-sqlite3", "node:crypto", "node:fs", "node:module", "node:path", "node:url"],
    globals: {
      process: ["platform"],
      performance: ["now"],
      Atomics: ["wait"],
      SharedArrayBuffer: true,
      setImmediate: true,
    },
    location: true,
    loader: {
      import: 'import { createRequire } from "node:module";',
      calls: ["createRequire(location())(DRIVER)"],
      statements: [
        'const DRIVER = "better-sqlite3";',
        [
          "function location(): string {",
          '  if (typeof import.meta.url === "string" && /^file:/i.test(import.meta.url))',
          "    return import.meta.url;",
          '  if (typeof __filename === "string" && isAbsolute(__filename)) return __filename;',
          "  throw new Error(",
          "    `@bombadil/rhizomatic/store/sqlite cannot find its own module location, so it does not know where to load ${DRIVER} from. Load the package as a module, or as a CommonJS bundle from a file.`,",
          "  );",
          "}",
        ].join("\n"),
      ],
      loads: ["better-sqlite3"],
    },
    reason:
      "The SQLite store: its file through better-sqlite3 (loaded by createRequire from import.meta.url, or from __filename in a CommonJS bundle, so a host without it gets an error that names it), the size of its log (a proof of erasure needs an empty log), random histories, file URLs, the platform that sets its erasure class, and a clock and a pause between tries of the open's first statements, because the journal mode switch answers busy without the engine's wait, and a turn of the host's event loop between the steps of fsck, so that no step holds a transaction while other work runs.",
  },
  "federation/http.ts": {
    modules: ["node:http"],
    globals: { fetch: true },
    reason: "Explicit HTTP transport capability.",
  },
};
const externalBindings = {
  delta: {
    "@noble/curves/ed25519": ["ed25519"],
    "@noble/hashes/sha2": ["sha512"],
    "@noble/hashes/blake3": ["blake3"],
    "@noble/hashes/utils": ["bytesToHex", "concatBytes", "hexToBytes"],
  },
  "schema-load": { "@noble/hashes/utils": ["hexToBytes"] },
};
const ambient = new Set([
  "Date",
  "process",
  "globalThis",
  "global",
  "window",
  "self",
  "document",
  "navigator",
  "performance",
  "crypto",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "console",
  "setTimeout",
  "setInterval",
  "setImmediate",
  "queueMicrotask",
  "requestAnimationFrame",
  "eval",
  "Function",
  "require",
  "module",
  "exports",
  "Intl",
  "WeakRef",
  "FinalizationRegistry",
  "Atomics",
  "SharedArrayBuffer",
]);
const randomMembers = new Set([
  "random",
  "randomBytes",
  "randomPrivateKey",
  "randomSecretKey",
  "getRandomValues",
  "randomUUID",
]);

export function scanBoundarySource(ts, ast, file, owner) {
  const imports = [],
    host = hostModules[file];
  const fail = (message) => {
    throw Error(`${file}: ${message}`);
  };
  const staticName = (node, computed = false) => {
    if (!node) return undefined;
    if (
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isTypeAssertionExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isNonNullExpression(node)
    )
      return staticName(node.expression, computed);
    if (ts.isIdentifier(node)) return computed ? undefined : node.text;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      return node.text;
    if (ts.isComputedPropertyName(node))
      return staticName(node.expression, true);
    return undefined;
  };
  const permittedGlobal = (node) => {
    const permitted = host?.globals?.[node.text];
    if (permitted === true) return true;
    const parent = node.parent;
    if (!Array.isArray(permitted) || parent.expression !== node) return false;
    return (
      (ts.isPropertyAccessExpression(parent) &&
        permitted.includes(parent.name.text)) ||
      (ts.isElementAccessExpression(parent) &&
        permitted.includes(staticName(parent.argumentExpression, true)))
    );
  };
  // `form` names the shape of a reference to another package: "named" for named imports, named
  // re-exports and a qualified import type, or the shape that the checks refuse.
  const add = (specifier, kind, bindings, form) => {
    if (specifier === "@bombadil/rhizomatic" || specifier.startsWith("@bombadil/rhizomatic/"))
      fail("imports its own aggregate package");
    if (specifier.startsWith(".") || entryOfSpecifier(specifier)) {
      imports.push({ specifier, kind, bindings, form });
      return;
    }
    if (host?.modules.includes(specifier)) return;
    const allowed = externalBindings[owner]?.[specifier];
    if (!allowed || !bindings || bindings.some((b) => !allowed.includes(b)))
      fail(`undeclared external dependency/binding ${specifier}`);
  };
  const bindingsOf = (node) => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      if (
        !clause ||
        clause.name ||
        !clause.namedBindings ||
        !ts.isNamedImports(clause.namedBindings)
      )
        return undefined;
      return clause.namedBindings.elements.map(
        (e) => (e.propertyName ?? e.name).text,
      );
    }
    if (node.exportClause && ts.isNamedExports(node.exportClause))
      return node.exportClause.elements.map(
        (e) => (e.propertyName ?? e.name).text,
      );
    return undefined;
  };
  const reference = (node) => {
    const p = node.parent;
    if (ts.isPropertyAccessExpression(p) && p.name === node) return false;
    if (
      (ts.isPropertyAssignment(p) ||
        ts.isMethodDeclaration(p) ||
        ts.isPropertyDeclaration(p) ||
        ts.isPropertySignature(p)) &&
      p.name === node
    )
      return false;
    if (ts.isImportSpecifier(p) && p.propertyName === node) return false;
    return true;
  };
  // A loader is pinned by its exact source text, not analyzed. A change to it changes the pin.
  const loader = host?.loader;
  const pinned = loader
    ? ast.statements.filter((s) => s.getText(ast) === loader.import)
    : [];
  if (loader && (pinned.length !== 1 || !ts.isImportDeclaration(pinned[0])))
    fail("loader import does not match its pin");
  const declarations = new Map();
  const loaderCalls = [];
  function walkLoader(node) {
    if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      ["node:module", "module"].includes(node.text) &&
      node !== pinned[0]?.moduleSpecifier
    )
      fail(`${node.text} outside a pinned loader import`);
    const declared = ts.isComputedPropertyName(node) ? node.expression : node;
    if (
      ((ts.isIdentifier(declared) && declared === node) ||
        ts.isStringLiteral(declared) ||
        ts.isNoSubstitutionTemplateLiteral(declared)) &&
      node.parent?.name === node &&
      !ts.isPropertyAccessExpression(node.parent)
    )
      declarations.set(declared.text, [
        ...(declarations.get(declared.text) ?? []),
        node.parent,
      ]);
    if (
      ts.isIdentifier(node) &&
      node.text === "createRequire" &&
      !(pinned[0] && node.parent?.parent?.parent?.parent === pinned[0])
    ) {
      if (!loader) fail("createRequire outside a declared loader");
      const outer = node.parent?.parent;
      if (!outer || !loader.calls.includes(outer.getText(ast)))
        fail("createRequire call does not match its pin");
      loaderCalls.push(outer);
    }
    ts.forEachChild(node, walkLoader);
  }
  walkLoader(ast);
  if (loader) {
    if (
      loaderCalls.map((c) => c.getText(ast)).sort().join("\n") !==
      [...loader.calls].sort().join("\n")
    )
      fail("createRequire calls do not match their pin");
    const topLevel = (node) =>
      node.parent === ast ? node : node.parent && topLevel(node.parent);
    const names = (node) =>
      ts.isIdentifier(node)
        ? [node.text]
        : node.getChildren(ast).flatMap((child) => names(child));
    for (const call of loaderCalls)
      for (const name of names(call)) {
        if (name === "createRequire") continue;
        const found = declarations.get(name) ?? [];
        if (
          found.length !== 1 ||
          !loader.statements.includes(topLevel(found[0])?.getText(ast))
        )
          fail(
            `loader name ${name} is not declared exactly once, by a pinned statement`,
          );
      }
    for (const load of loader.loads) add(load, "runtime", undefined);
  }
  function visit(node) {
    if (ts.isImportEqualsDeclaration(node))
      fail("unsupported import-equals form");
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "require"
    )
      fail("unsupported require import form");
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) {
        if (!ts.isStringLiteral(node.moduleSpecifier))
          fail("unresolved module specifier");
        const clause = ts.isImportDeclaration(node)
          ? node.importClause
          : node.exportClause;
        const named =
          clause && ts.isImportClause(clause) ? clause.namedBindings : clause;
        const onlyTypes =
          named &&
          (ts.isNamedImports(named) || ts.isNamedExports(named)) &&
          named.elements.length > 0 &&
          named.elements.every((e) => e.isTypeOnly);
        const typeOnly =
          node.isTypeOnly ||
          clause?.isTypeOnly ||
          (onlyTypes && !node.importClause?.name);
        const form = ts.isImportDeclaration(node)
          ? !clause
            ? "a side-effect import"
            : clause.name
              ? "a default import"
              : ts.isNamespaceImport(clause.namedBindings)
                ? "a namespace import"
                : "named"
          : !node.exportClause
            ? "export *"
            : ts.isNamespaceExport(node.exportClause)
              ? "export * as"
              : "named";
        add(
          node.moduleSpecifier.text,
          typeOnly ? "type" : "runtime",
          bindingsOf(node),
          form,
        );
      }
    }
    if (ts.isImportTypeNode(node)) {
      if (
        !ts.isLiteralTypeNode(node.argument) ||
        !ts.isStringLiteral(node.argument.literal)
      )
        fail("unresolved import type");
      // Qualified external import types use the same explicit binding allowlist.
      const rootName = (q) =>
        ts.isIdentifier(q)
          ? q.text
          : ts.isQualifiedName(q)
            ? rootName(q.left)
            : undefined;
      add(
        node.argument.literal.text,
        "type",
        node.qualifier ? [rootName(node.qualifier)] : undefined,
        node.qualifier ? "named" : "an import type with no name",
      );
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const arg = node.arguments[0];
      if (node.arguments.length !== 1 || !arg || !ts.isStringLiteral(arg))
        fail("unresolved dynamic import");
      add(arg.text, "runtime", undefined, "a dynamic import");
    }
    {
      if (
        ((ts.isMetaProperty(node) &&
          node.keywordToken === ts.SyntaxKind.ImportKeyword) ||
          (ts.isIdentifier(node) &&
            (node.text === "__filename" || node.text === "__dirname") &&
            reference(node))) &&
        host?.location !== true
      )
        fail("undeclared module location observation");
      if (
        ts.isIdentifier(node) &&
        ambient.has(node.text) &&
        reference(node) &&
        !permittedGlobal(node)
      )
        fail(`undeclared ambient observation ${node.text}`);
      if (
        ts.isBindingElement(node) &&
        randomMembers.has(staticName(node.propertyName ?? node.name))
      )
        fail("undeclared destructured randomness capability");
      if (
        ts.isPropertyAccessExpression(node) &&
        randomMembers.has(node.name.text)
      )
        fail(`undeclared randomness member ${node.name.text}`);
      if (ts.isElementAccessExpression(node)) {
        const arg = node.argumentExpression;
        if (
          randomMembers.has(staticName(arg, true)) ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === "Math" &&
            !(
              ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)
            ))
        )
          fail("undeclared computed randomness capability");
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return imports;
}
