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
  const declared = new Map();
  const declare = (node) => {
    if (
      (ts.isVariableDeclaration(node) ||
        ts.isParameter(node) ||
        ts.isBindingElement(node) ||
        ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isImportSpecifier(node) ||
        ts.isImportClause(node) ||
        ts.isNamespaceImport(node)) &&
      node.name &&
      ts.isIdentifier(node.name)
    )
      declared.set(node.name.text, (declared.get(node.name.text) ?? 0) + 1);
    ts.forEachChild(node, declare);
  };
  declare(ast);
  const constants = new Map();
  for (const statement of ast.statements)
    if (
      ts.isVariableStatement(statement) &&
      statement.declarationList.flags & ts.NodeFlags.Const
    )
      for (const d of statement.declarationList.declarations)
        if (
          ts.isIdentifier(d.name) &&
          d.initializer &&
          ts.isStringLiteral(d.initializer) &&
          declared.get(d.name.text) === 1
        )
          constants.set(d.name.text, d.initializer.text);
  const literal = (node) =>
    ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
      ? node.text
      : ts.isIdentifier(node)
        ? constants.get(node.text)
        : undefined;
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
  function visit(node) {
    if (ts.isImportEqualsDeclaration(node))
      fail("unsupported import-equals form");
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "require"
    )
      fail("unsupported require import form");
    if (
      (ts.isImportSpecifier(node) || ts.isExportSpecifier(node)) &&
      (node.propertyName ?? node.name).text === "createRequire" &&
      node.propertyName
    )
      fail("unsupported renamed createRequire");
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      ["node:module", "module"].includes(node.moduleSpecifier.text) &&
      (node.importClause?.name ||
        (node.importClause?.namedBindings &&
          !ts.isNamedImports(node.importClause.namedBindings)))
    )
      fail("unsupported node:module import form");
    if (
      ts.isIdentifier(node) &&
      node.text === "createRequire" &&
      reference(node) &&
      !ts.isImportSpecifier(node.parent) &&
      !ts.isExportSpecifier(node.parent)
    ) {
      const call = node.parent;
      const outer = call.parent;
      if (
        !ts.isCallExpression(call) ||
        call.expression !== node ||
        !ts.isCallExpression(outer) ||
        outer.expression !== call ||
        outer.arguments.length !== 1
      )
        fail("unsupported createRequire form");
      const specifier = literal(outer.arguments[0]);
      if (specifier === undefined) fail("unresolved createRequire import");
      add(specifier, "runtime", undefined);
    }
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
