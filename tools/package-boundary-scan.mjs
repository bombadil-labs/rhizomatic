// Direct source-boundary enforcement. This is not a proof of transitive purity:
// declared crypto intrinsics and capability adapters still require review.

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

// SPEC-19 stage B: the entry module of each package root and subpath. An entry only re-exports
// names of its own package. A host entry may reach a host module; no other entry may, at
// runtime. contracts/package-entries.json lists the names of each entry. A needed name that only
// the package named by `for` imports goes to that entry; other needed names go to the root.
export const packageEntries = {
  "packages/algebra.ts": { package: "algebra", subpath: "." },
  "packages/store.ts": { package: "store", subpath: "." },
  "packages/store-driver.ts": { package: "store", subpath: "./driver", for: "store-sqlite" },
  "packages/store-sqlite.ts": { package: "store-sqlite", subpath: ".", host: true },
  "packages/peer.ts": { package: "peer", subpath: "." },
  "packages/peer-node.ts": { package: "peer", subpath: "./node", host: true },
  "packages/peer-node-http.ts": { package: "peer", subpath: "./node/http", host: true },
  "packages/command.ts": { package: "command", subpath: "." },
};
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
  const add = (specifier, kind, bindings) => {
    if (specifier.startsWith("@bombadil/rhizomatic"))
      fail("imports its own aggregate package");
    if (specifier.startsWith(".")) {
      imports.push({ specifier, kind });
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
        add(
          node.moduleSpecifier.text,
          typeOnly ? "type" : "runtime",
          bindingsOf(node),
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
      );
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const arg = node.arguments[0];
      if (node.arguments.length !== 1 || !arg || !ts.isStringLiteral(arg))
        fail("unresolved dynamic import");
      add(arg.text, "runtime", undefined);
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
