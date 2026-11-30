#!/usr/bin/env node
// SPEC-19 stage C2: the evidence for the move (spec/19-packages.STAGE-C.PLAN.md §4 and C-8). It
// compares two trees of the repository, each a git revision or a directory:
//   node tools/check-move-evidence.mjs --base <rev|dir> --move <rev|dir> [--workspace <rev|dir>]
// For --base and --move it checks:
// - the move map: each logical key of the base map names one file, and the same key names one
//   file of the moved tree. A base key with no moved file must be a compatibility forwarding file
//   (one `export * from` statement). The moved tree has no key that the base lacks.
// - each moved production file equals its base text outside the parsed spans of its module
//   specifiers, with the same number of specifiers;
// - each module reference of a production, test, tool or demo file reaches the same target in
//   both trees: the same mapped module, or the same path for a file outside the map. A reference
//   to a forwarding file counts as a reference to the module that it forwards. Each imported or
//   re-exported name resolves to the same declaration, with the same value and type meanings, by
//   the same route: the modules on its alias chain;
// - the inventory (contracts/command/ts-exports.json): rows equal by id after each physical path
//   is translated through the map. It lists the ids that the forwarding files lost, and refuses
//   any other difference.
// With --workspace it also compares the inventory of the moved tree with that tree: each id that
// a name lost when it moved to an `-internal` entry is paired with its new id, and the pair must
// name the same binding or member. It lists the rows that only the workspace has, and refuses any
// other lost id or changed row.
// It lists the test, tool and demo files whose tokens differ outside their specifiers, for a
// person to review, and exits non-zero on the first refusal.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tsRel = "implementations/ts";
const ts = createRequire(join(root, tsRel, "package.json"))("typescript");
const slash = (p) => p.split(sep).join("/");
const fail = (message) => {
  throw new Error(message);
};
function option(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  if (!process.argv[index + 1]) fail(`missing ${name} value`);
  return process.argv[index + 1];
}

const scratch = mkdtempSync(join(tmpdir(), "rhz-move-evidence-"));
// A tree: the directory itself, or the revision extracted into the scratch directory. Its
// TypeScript directory reads third-party modules from the install of this checkout.
function tree(spec, label) {
  let dir = resolve(spec);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    dir = join(scratch, label);
    execFileSync("mkdir", ["-p", dir]);
    const archive = execFileSync("git", ["archive", spec, tsRel, "tools", "contracts/command", "vectors", "docs"], {
      cwd: root,
      maxBuffer: 1 << 30,
    });
    execFileSync("tar", ["-x", "-C", dir], { input: archive });
  }
  const modules = join(dir, tsRel, "node_modules");
  if (!existsSync(modules)) symlinkSync(join(root, tsRel, "node_modules"), modules, "junction");
  return dir;
}

// The map of a tree, by the scanner of that tree, and a TypeScript program over every source,
// test, tool and demo file of it.
async function load(dir) {
  const scan = await import(pathToFileURL(join(dir, "tools/package-boundary-scan.mjs")).href);
  const tsDir = join(dir, tsRel);
  const map = scan.sourceMap({ ts: tsDir, cards: scan.boundaryCards(dir) });
  const walk = (d) =>
    !existsSync(d)
      ? []
      : readdirSync(d, { withFileTypes: true }).flatMap((e) =>
          e.isDirectory()
            ? e.name === "node_modules" || e.name === "dist"
              ? []
              : walk(join(d, e.name))
            : /\.ts$/.test(e.name) && !e.name.endsWith(".d.ts")
              ? [join(d, e.name)]
              : [],
        );
  const others = ["test", "tools", "demo"].flatMap((d) => walk(join(tsDir, d)));
  const program = ts.createProgram([...map.files.map((f) => f.path), ...others], {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    strict: true,
    skipLibCheck: true,
    resolveJsonModule: true,
    noEmit: true,
    types: ["node"],
    customConditions: ["source"],
  });
  const inventory = JSON.parse(readFileSync(join(dir, "contracts/command/ts-exports.json"), "utf8"));
  return { dir, tsDir, map, others, program, checker: program.getTypeChecker(), inventory };
}

// The module specifier literals of a file, in source order.
function specifiers(source) {
  const out = [];
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier)
      out.push({ literal: node.moduleSpecifier, node });
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      out.push({ literal: node.argument.literal, node });
    else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteralLike(node.arguments[0])
    )
      out.push({ literal: node.arguments[0], node });
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}
// The text of a file with each specifier span blanked.
function outside(source) {
  let text = source.text;
  for (const { literal } of specifiers(source).reverse())
    text = text.slice(0, literal.getStart(source)) + "\u0000" + text.slice(literal.getEnd());
  return text;
}
// The tokens of a text, without trivia and without a comma that closes a list: what a
// formatter does not change.
function tokens(text) {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, text);
  const out = [];
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan())
    out.push(scanner.getTokenText());
  return out.filter((t, i) => !(t === "," && ["}", ")", "]"].includes(out[i + 1]))).join(" ");
}

async function main() {
  const base = await load(tree(option("--base") ?? fail("--base is required"), "base"));
  const moved = await load(tree(option("--move") ?? fail("--move is required"), "move"));
  const report = { moved: 0, deleted: [], files: 0, references: 0, names: 0, review: [] };

  // The move map, by key.
  const forwarded = new Map();
  const pathMap = new Map();
  for (const row of base.map.files) {
    const to = moved.map.byKey.get(row.key);
    if (to) {
      pathMap.set(row.path, to.path);
      if (slash(relative(base.dir, row.path)) !== slash(relative(moved.dir, to.path))) report.moved++;
      continue;
    }
    const source = base.program.getSourceFile(row.path);
    const [statement, ...rest] = source.statements;
    if (
      row.owner !== "aggregate" ||
      rest.length > 0 ||
      !ts.isExportDeclaration(statement) ||
      statement.exportClause ||
      !statement.moduleSpecifier
    )
      fail(`${row.key}: the moved tree has no file for this key, and it is not a forwarding file`);
    const target = base.map.byPath.get(
      resolve(dirname(row.path), statement.moduleSpecifier.text.replace(/\.js$/, ".ts")),
    );
    if (!target) fail(`${row.key} forwards no source module`);
    forwarded.set(row.key, target.key);
    report.deleted.push(row.key);
  }
  for (const row of moved.map.files)
    if (!base.map.byKey.has(row.key)) fail(`${row.key}: a moved file with no base file`);

  // The identity of a resolved file in one tree: its key, a forwarding file's target key, or its
  // path in the repository.
  const identity = (side, path) => {
    const row = side.map.byPath.get(resolve(path));
    if (row) return `key:${forwarded.get(row.key) ?? row.key}`;
    const shown = slash(path);
    const at = shown.lastIndexOf("/node_modules/");
    if (at !== -1) return `module:${shown.slice(at + "/node_modules/".length)}`;
    return `path:${slash(relative(side.dir, path))}`;
  };
  const resolvedFile = (side, from, text) => {
    const r = ts.resolveModuleName(text, from, side.program.getCompilerOptions(), ts.sys);
    const file = r.resolvedModule?.resolvedFileName;
    if (!file) return text.startsWith(".") ? fail(`${from}: unresolved ${text}`) : `module:${text}`;
    if (file.includes(`${sep}node_modules${sep}`) || file.includes("/node_modules/"))
      return `module:${text}`;
    return identity(side, file);
  };
  // A symbol's final declaration, its meanings and the modules of its alias chain.
  const describe = (side, symbol) => {
    if (!symbol) return "unresolved";
    const route = [];
    let at = symbol;
    for (let i = 0; at && at.flags & ts.SymbolFlags.Alias && i < 50; i++) {
      const next = side.checker.getImmediateAliasedSymbol(at);
      if (!next) break;
      const decl = next.declarations?.[0];
      if (decl) route.push(identity(side, decl.getSourceFile().fileName));
      at = next;
    }
    const final = symbol.flags & ts.SymbolFlags.Alias ? side.checker.getAliasedSymbol(symbol) : symbol;
    const decl = final.declarations?.[0];
    const where = decl ? identity(side, decl.getSourceFile().fileName) : "none";
    const meanings = `${final.flags & ts.SymbolFlags.Value ? "value" : ""}${final.flags & ts.SymbolFlags.Type ? "type" : ""}${final.flags & ts.SymbolFlags.Namespace ? "namespace" : ""}`;
    // A hop through a forwarding file is the hop to its target.
    const hops = route.filter((h, i) => h !== route[i - 1]);
    return `${final.name}@${where}[${meanings}] via ${hops.join(" > ")}`;
  };
  // Every reference of a file: its target and each name that it binds.
  const references = (side, path) => {
    const source = side.program.getSourceFile(path);
    if (!source) fail(`${path} is not in the program`);
    return specifiers(source).map(({ literal, node }) => {
      const target = resolvedFile(side, path, literal.text);
      const names = [];
      if (ts.isImportDeclaration(node) && node.importClause) {
        const c = node.importClause;
        if (c.name) names.push(`default ${describe(side, side.checker.getSymbolAtLocation(c.name))}`);
        if (c.namedBindings && ts.isNamespaceImport(c.namedBindings)) names.push("namespace");
        if (c.namedBindings && ts.isNamedImports(c.namedBindings))
          for (const e of c.namedBindings.elements)
            names.push(`${e.name.text} ${describe(side, side.checker.getSymbolAtLocation(e.name))}`);
      } else if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const e of node.exportClause.elements)
          names.push(
            `${e.name.text} ${describe(side, side.checker.getExportSpecifierLocalTargetSymbol(e))}`,
          );
      } else if (ts.isImportTypeNode(node) && node.qualifier) {
        let top = node.qualifier;
        while (ts.isQualifiedName(top)) top = top.left;
        names.push(`${top.text} ${describe(side, side.checker.getSymbolAtLocation(top))}`);
      }
      return { target, names };
    });
  };

  // Each file of the base tree with its moved counterpart.
  const pairs = [
    ...base.map.files
      .filter((r) => !forwarded.has(r.key))
      .map((r) => [r.path, pathMap.get(r.path), true]),
    ...base.others.map((p) => [p, join(moved.dir, relative(base.dir, p)), false]),
  ];
  const movedOthers = new Set(moved.others);
  for (const p of base.others)
    if (!movedOthers.has(join(moved.dir, relative(base.dir, p))))
      fail(`${slash(relative(base.dir, p))}: a test, tool or demo file that the moved tree lacks`);
  if (moved.others.length !== base.others.length)
    fail("the moved tree has test, tool or demo files that the base lacks");
  for (const [from, to, production] of pairs) {
    const shown = slash(relative(base.dir, from));
    const a = base.program.getSourceFile(from);
    const b = moved.program.getSourceFile(to);
    if (specifiers(a).length !== specifiers(b).length)
      fail(`${shown}: ${specifiers(a).length} module references before the move, ${specifiers(b).length} after`);
    if (production && outside(a) !== outside(b))
      fail(`${shown}: the moved file differs outside its module specifiers`);
    if (!production && tokens(outside(a)) !== tokens(outside(b))) report.review.push(shown);
    const before = references(base, from);
    const after = references(moved, to);
    for (let i = 0; i < before.length; i++) {
      const x = before[i];
      const y = after[i];
      if (x.target !== y.target)
        fail(`${shown}: reference ${i + 1} reached ${x.target} and now reaches ${y.target}`);
      if (x.names.join("\n") !== y.names.join("\n"))
        fail(
          `${shown}: reference ${i + 1} (${x.target}) binds other names, meanings or routes:\n  before ${x.names.join("; ")}\n  after  ${y.names.join("; ")}`,
        );
      report.references++;
      report.names += x.names.length;
    }
    report.files++;
  }

  // The inventory, by id, with each physical path translated.
  const translate = (path) => {
    const at = pathMap.get(join(base.dir, path));
    return at ? slash(relative(moved.dir, at)) : path;
  };
  const rows = (inventory) => new Map(inventory.exports.map((e) => [e.id, e]));
  const before = rows(base.inventory);
  const after = rows(moved.inventory);
  const lost = [];
  const changed = [];
  for (const [id, row] of before) {
    const sourceKey = base.map.byPath.get(join(base.dir, row.source))?.key;
    if (forwarded.has(sourceKey)) {
      if (after.has(id)) fail(`${id}: a row of a deleted forwarding file is still in the inventory`);
      lost.push(id);
      continue;
    }
    const next = after.get(id);
    if (!next) fail(`${id}: a row that the move lost`);
    const want = {
      ...row,
      source: translate(row.source),
      definition: translate(row.definition),
      semantics: row.semantics.split(row.definition).join(translate(row.definition)),
    };
    if (JSON.stringify(want) !== JSON.stringify(next)) changed.push(id);
  }
  const added = [...after.keys()].filter((id) => !before.has(id));
  if (changed.length + added.length > 0)
    fail(`inventory rows that differ after the path translation: ${[...changed, ...added].join(", ")}`);

  console.log(`Move map: ${report.moved} files moved, ${report.deleted.length} forwarding files deleted: ${report.deleted.join(", ")}.`);
  console.log(
    `Files compared: ${report.files} (${pairs.filter((p) => p[2]).length} production); module references: ${report.references}; bound names: ${report.names}.`,
  );
  console.log(`Inventory: ${before.size} rows before, ${after.size} after; ${lost.length} forwarding ids deleted; 0 other differences.`);
  console.log(`Test, tool and demo files whose tokens differ outside their specifiers (review): ${report.review.length ? report.review.join(", ") : "none"}.`);

  const workspace = option("--workspace");
  if (workspace) {
    const head = JSON.parse(
      readFileSync(join(tree(workspace, "workspace"), "contracts/command/ts-exports.json"), "utf8"),
    );
    const later = rows(head);
    const paired = [];
    const facade = [];
    for (const [id, row] of after) {
      if (later.has(id)) {
        if (JSON.stringify(later.get(id)) !== JSON.stringify(row)) fail(`${id}: a row that the workspace changed`);
        continue;
      }
      const m = /^ts:packages\/([a-z-]+)\.ts:(.+)$/.exec(id);
      const twin = m && later.get(`ts:packages/${m[1]}-internal.ts:${m[2]}`);
      if (!twin) fail(`${id}: a row that the workspace lost, with no -internal twin`);
      for (const field of ["owner", "symbol", "definition"])
        if (twin[field] !== row[field]) fail(`${id}: its -internal twin has another ${field}`);
      paired.push(id);
    }
    for (const id of later.keys())
      if (!after.has(id) && !paired.some((p) => p.replace(/^ts:packages\/([a-z-]+)\.ts:/, "ts:packages/$1-internal.ts:") === id))
        facade.push(id);
    const byPackage = {};
    for (const id of paired) {
      const p = /^ts:packages\/([a-z-]+)\.ts:/.exec(id)[1];
      byPackage[p] = (byPackage[p] ?? 0) + 1;
    }
    console.log(
      `Workspace inventory: ${paired.length} ids moved to an -internal entry (${Object.entries(byPackage).map(([p, n]) => `${p} ${n}`).join(", ")}), each the same binding or member; ${facade.length} rows only the workspace has:`,
    );
    for (const id of facade) console.log(`  ${id}`);
  }
}

try {
  await main();
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
