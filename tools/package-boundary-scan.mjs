// Direct source-boundary enforcement. This is not a proof of transitive purity:
// declared crypto intrinsics and capability adapters still require review.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";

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
// path under its package's source root. The name of a package is `rhizomatic-<name>`.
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
export const packageName = (name) => `rhizomatic-${name}`;
// SPEC-19 §10.4: until 2026-12-02 the six packages had the scope `@bombadil/`. No package of this
// repository has that name now. A specifier with a former name gets this message.
export const FORMER_SCOPE = "@bombadil/";
export function formerNameProblem(specifier) {
  if (!specifier.startsWith(`${FORMER_SCOPE}rhizomatic`)) return undefined;
  return `imports ${specifier}, a former name. Import ${specifier.slice(FORMER_SCOPE.length)}`;
}
// The entry key that a package-name specifier names, or undefined for another specifier. A
// specifier of a tier package with no such subpath is refused.
export function entryOfSpecifier(specifier) {
  const m = /^rhizomatic-([a-z-]+?)(\/.+)?$/.exec(specifier);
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
// The `workspaces` field of the aggregate's package.json. Its one pattern names each directory
// under `packages/`, so that directory holds exactly the tier directories above (SPEC-19 §10.2).
export const tsWorkspaces = ["packages/*"];
// The one place where Rust tests read TypeScript source by path, and the key of each constant.
export const rustSourceReads = {
  file: "implementations/rust/tests/support/ts_source.rs",
  keys: { STORE_TS: "storage/store.ts" },
};

// SPEC-19 D-13: the Rust source map. It is the one place that names where a Rust module lives and
// which package holds it. A module is a file stem, and each module has one crate. `lib` is the
// root of the facade, and `wasm` is the facade's own module. A crate's source root is
// `<directory>/<crateDirectory(crate)>/src`, and a package's root file is `lib.rs` there. The
// facade is the workspace root; each tier crate is in `crates/<crate>`. To add a module, add it
// to the list of its crate here. `tools/check-rust-command-boundaries.mjs` proves on every row
// of the live inventory that this assignment agrees with the owner function of
// `examples/command_inventory.rs` and the `package` of each card in
// `contracts/command/BOUNDARIES.json`.
export const rustMap = {
  directory: "implementations/rust",
  packages: {
    algebra: "rhizomatic-algebra",
    store: "rhizomatic-store",
    peer: "rhizomatic-peer",
    command: "rhizomatic-command",
    facade: "rhizomatic",
  },
  crateDirectory: (crate) => (crate === "facade" ? "." : `crates/${crate}`),
  modules: {
    algebra: [
      "algebra_internal", "alias", "anchored", "b64u", "cbor", "delta", "eval", "evaluation_budget",
      "evidence_codec", "hash", "hview", "hview_envelope", "json_profile", "lens_binding",
      "parse_error", "pred", "reading_appearance", "reading_budget", "reading_wire_budget",
      "resolution", "resolve_evidence", "schema", "schema_deltas", "set", "sign", "strict",
      "term_io", "term_json", "types",
    ],
    store: [
      "materialization_store", "memory_store", "pack", "store", "store_admission",
      "store_conformance", "store_digest", "store_follow", "store_fresh", "store_held",
      "store_internal", "store_open", "store_with_snapshot",
    ],
    peer: [
      "arrival", "durable_state", "entry", "erasure_filter", "http", "materialization_control",
      "materialization_peer", "materialization_source", "materialize", "ordinary_journal",
      "ordinary_journal_peer", "ordinary_quota", "peer", "peer_identity", "peer_internal",
      "peer_state", "permanent_journal", "preflight", "principal", "reactor",
      "signed_loose_admission", "single_peer", "store_read", "store_views",
    ],
    command: [
      "command", "command_data", "derivation", "materialization_basis", "materialization_command",
      "materialization_data", "materialization_evidence", "materialization_input",
      "materialization_lifecycle", "materialization_result", "materialization_values",
    ],
    facade: ["lib", "wasm"],
  },
};
// The tier of each crate (SPEC-19 §3). A module uses modules of its own tier and lower tiers only.
export const rustTiers = { algebra: 1, store: 2, peer: 3, command: 4, facade: 5 };
// PK-2 and D-8: the crates that each crate may depend on. `command` does not depend on `store`.
export const rustCrateDependencies = {
  algebra: [],
  store: ["algebra"],
  peer: ["algebra", "store"],
  command: ["algebra", "peer"],
  facade: ["algebra", "store", "peer", "command"],
};
// PK-3 and SPEC-16 MR-22: a route module that forwards names of other owners. Through the route,
// a file of a `from` crate may use an item that one of the `defines` owners defines, although its
// own owner rules do not allow that owner and its crate may not depend on the crate of that item.
// The TypeScript twins are the two facade aliases of C-16.
export const rustRoutes = {
  materialization_peer: { from: ["command"], defines: ["reactor", "storage"] },
  resolve_evidence: { from: ["command"], defines: ["algebra"] },
};

// The paths of a Rust map: the crate, package and file of each module, the source roots, the
// root file of each package and the manifests. A fixture passes its own map.
export function rustLayout(map = rustMap) {
  const crateOf = new Map();
  for (const [crate, modules] of Object.entries(map.modules))
    for (const module of modules) {
      if (crateOf.has(module)) throw new Error(`the Rust map gives the module ${module} two crates`);
      crateOf.set(module, crate);
    }
  const crateDir = (crate) => posix.join(map.directory, map.crateDirectory(crate));
  const sourceRoot = (crate) => posix.join(crateDir(crate), "src");
  const crateOfModule = (module) => {
    if (!crateOf.has(module)) throw new Error(`the Rust map has no module ${module}`);
    return crateOf.get(module);
  };
  const sourcePath = (module) => posix.join(sourceRoot(crateOfModule(module)), `${module}.rs`);
  const crates = Object.keys(map.modules);
  const packageRoots = {};
  for (const c of crates) {
    const at = posix.join(sourceRoot(c), "lib.rs");
    const name = map.packages[c];
    if (packageRoots[name] && packageRoots[name] !== at)
      throw new Error(`the Rust map gives the package ${name} two roots`);
    packageRoots[name] = at;
  }
  const modules = [...crateOf.keys()].sort();
  const byPath = new Map(modules.map((m) => [sourcePath(m), m]));
  const unique = (values) => [...new Set(values)].sort();
  return {
    map,
    directory: map.directory,
    crates,
    modules,
    crateOf: crateOfModule,
    packageOf: (module) => map.packages[crateOfModule(module)],
    sourcePath,
    moduleOfPath: (path) => byPath.get(path),
    sourceRoots: unique(crates.map(sourceRoot)),
    packageRoots,
    facadePackage: map.packages.facade,
    facadeRoot: packageRoots[map.packages.facade],
    manifests: unique(crates.map((c) => posix.join(crateDir(c), "Cargo.toml"))),
  };
}
export const rustSource = rustLayout();
// A path of the map relative to the Rust directory, for a tool that copies the Rust tree.
export const rustRelative = (path, layout = rustSource) => posix.relative(layout.directory, path);
// What a disposable copy of the Rust tree needs from the map: every manifest and every source
// root, relative to the Rust directory. The tool adds the lockfile, `examples` and `tests`.
export const rustWorkspaceInputs = (layout = rustSource) =>
  [...layout.manifests, ...layout.sourceRoots].map((p) => rustRelative(p, layout));

// The Rust tests read Rust source by path only through this file. Each constant is the value that
// the map gives its key: every source root, the root of every package, or the file of `reactor`.
export const rustOwnSourceReads = {
  file: "implementations/rust/tests/support/rust_source.rs",
  keys: ["CRATE_ROOTS", "REACTOR_RS", "SOURCE_DIRS"],
};

// D-13: the map against the disk and against the Rust files that name Rust source by path.
// - Each file of a source root is the file of a module of the map or the root of a package, and
//   each module of the map has its file. A source root holds no directory.
// - `rustOwnSourceReads.file` holds exactly its constants, each written as
//   `concat!(env!("CARGO_MANIFEST_DIR"), "<path>")` or a slice of them, with the map's values.
// - Each `#[path = "..."]` of a Rust test or example that leaves `tests` and `examples` names the
//   file that the map gives the module of that file name. A path attribute in another form is
//   refused.
// - No file in `rustPathScope` names a Rust source path in one of `rustPathForms`.
export function checkRustSourceMap(repository, layout = rustSource) {
  const rust = join(repository, layout.directory);
  const label = (path) => relative(repository, path).split(sep).join("/");
  const files = new Set([...layout.modules.map(layout.sourcePath), ...Object.values(layout.packageRoots)]);
  for (const at of layout.sourceRoots) {
    if (!existsSync(join(repository, at))) throw new Error(`${at}: a Rust source root of the map does not exist`);
    for (const e of readdirSync(join(repository, at), { withFileTypes: true })) {
      const path = posix.join(at, e.name);
      if (e.isDirectory() || !files.has(path))
        throw new Error(`${path}: a file in a Rust source root that the Rust map does not name. Add its module to rustMap in tools/package-boundary-scan.mjs`);
    }
  }
  for (const path of files)
    if (!existsSync(join(repository, path))) throw new Error(`${path}: the Rust map names a file that does not exist`);
  const own = readFileSync(join(repository, rustOwnSourceReads.file), "utf8");
  const found = [...own.matchAll(/pub const (\w+): &(?:str|\[&str\]) =\s*(&\[[^\]]*\]|concat!\([^;]*\));/g)];
  if ((own.match(/\bconst\b/g) ?? []).length !== found.length || found.map((m) => m[1]).sort().join() !== rustOwnSourceReads.keys.join())
    throw new Error(`${rustOwnSourceReads.file} must hold exactly the constants ${rustOwnSourceReads.keys.join(", ")}, each as concat!(env!("CARGO_MANIFEST_DIR"), "<path>") or a slice of them`);
  const want = {
    SOURCE_DIRS: layout.sourceRoots,
    CRATE_ROOTS: [...new Set(Object.values(layout.packageRoots))].sort(),
    REACTOR_RS: [layout.sourcePath("reactor")],
  };
  for (const [, name, body] of found) {
    const parts = [...body.matchAll(/concat!\(\s*env!\("CARGO_MANIFEST_DIR"\),\s*"([^"]*)",?\s*\)/g)];
    const got = parts.map((m) => label(resolve(rust + m[1]))).sort();
    if (parts.length !== (body.match(/concat!/g) ?? []).length || (!body.startsWith("&[") && parts.length !== 1) || got.join() !== want[name].join())
      throw new Error(`${rustOwnSourceReads.file}: ${name} reads ${got.join(", ") || "no path in the form"}, but the map gives ${want[name].join(", ")}`);
  }
  const allowed = new Set();
  for (const file of ["tests", "examples"].flatMap((d) => walkFiles(join(rust, d))).filter((f) => f.endsWith(".rs"))) {
    const text = readFileSync(file, "utf8");
    const attributes = [...text.matchAll(/^[ \t]*#\[path = "([^"]+)"\][ \t]*$/gm)];
    if ((text.match(/#!?\[[^\]]*\bpath\s*=/g) ?? []).length !== attributes.length)
      throw new Error(`${label(file)}: a path attribute in a form that the Rust map check does not read. Write #[path = "<file>"] alone on its line`);
    for (const m of attributes) {
      const target = label(resolve(dirname(file), m[1]));
      if ([`${layout.directory}/tests/`, `${layout.directory}/examples/`].some((d) => target.startsWith(d))) continue;
      const module = m[1].split("/").at(-1).replace(/\.rs$/, "");
      const at = layout.modules.includes(module) ? layout.sourcePath(module) : "no file";
      if (at !== target)
        throw new Error(`${label(file)}: #[path = "${m[1]}"] names ${target}, but the Rust map puts ${module} at ${at}`);
      allowed.add(`${label(file)}\n${m[0]}`);
    }
  }
  checkRustPathLiterals(repository, layout, allowed);
}
const walkFiles = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walkFiles(join(dir, e.name)) : [join(dir, e.name)],
      )
    : [];
// The files that may not name a Rust source path: the tools, CI, the agent rules, and the Rust
// tests and examples. The map, the file of `rustOwnSourceReads` and the test of this check, which
// plants each form, are exempt. Documents of `implementations/rust`, `docs/package-graph.md`, the
// manifests, the production source and the history (spec, changelog, audits) are not read.
export const rustPathScope = {
  roots: ["tools", "implementations/rust/tests", "implementations/rust/examples", ".github", "docs/process"],
  exempt: ["tools/package-boundary-scan.mjs", rustOwnSourceReads.file, "tools/check-rust-source-map.test.mjs"],
  // Exact lines that join a TypeScript source root. They name no Rust file.
  typescript: [
    'tools/check-package-graph.test.mjs\n    const link = join(dir, "src");',
    'tools/source-fixture.mjs\n      return join(dir, "src", ...key.split("/"));',
  ],
};
// The forms that the scan reads. It reads each line of a file in scope as text, comments included.
// 1. `rust/src` anywhere in a line.
// 2. `src/<module>.rs` for a module of the map.
// 3. A string in single or double quotes, or in backquotes outside Markdown, whose text is `src`,
//    starts with `src/`, `/src` or `../src`, or ends with `/src`, and does not end with a
//    TypeScript or JavaScript extension: a source root that a tool joins from parts. The scan cannot tell a Rust root from another root, so it refuses each one that
//    `rustPathScope.typescript` does not pin.
// It does not read a path built from smaller parts, or held in a file outside its scope.
export const rustPathForms = (layout = rustSource) => [
  [/rust\/src/, "names implementations/rust/src"],
  [new RegExp(`\\bsrc/(${layout.modules.join("|")})\\.rs\\b`), "names a Rust module file"],
  [/(['"])(src|src\/[^'"]*|\.\.\/src[^'"]*|\/src[^'"]*|[^'"]*\/src)(?<!\.[cm]?[jt]sx?)\1/, "names a source root in a string"],
  [/`(src|src\/[^`]*|\.\.\/src[^`]*|\/src[^`]*|[^`]*\/src)(?<!\.[cm]?[jt]sx?)`/, "names a source root in a string", "code"],
];
// 4. A shell word `src`, `./src` or `src/...` in a command: a line of a `run:` step of a workflow
//    (inline or in its block), a line of a shell script, or a quoted string of a tool or a Rust
//    file that also names `cargo` or `implementations/rust`. A command run from the Rust directory
//    names its source root this way. The scan refuses it in every such command, because it cannot
//    tell where a command runs. A word that ends with a TypeScript or JavaScript extension is not
//    read. A command string without `cargo` or `implementations/rust` is not read.
const shellWord = /(^|[\s;&|(=])(\.\/)?src(\/[^\s;&|)]*)?(?<!\.[cm]?[jt]sx?)(?=$|[\s;&|)])/;
const commandStrings = (line) =>
  [...line.matchAll(/(['"`])((?:(?!\1).)*)\1/g)].map((m) => m[2]).filter((t) => /cargo|implementations\/rust/i.test(t));
function commandLines(name, text) {
  if (name.endsWith(".sh")) return text.split("\n");
  if (!/\.ya?ml$/.test(name)) return [];
  const out = [];
  let block = null;
  let inline = null;
  for (const line of text.split("\n")) {
    const indent = line.length - line.trimStart().length;
    if (block !== null && (line.trim() === "" || indent > block)) {
      out.push(line);
      continue;
    }
    // A line deeper than the key of an inline `run:` continues its command (a plain multi-line
    // scalar). The gate reads one line of an inline command, so it refuses the continuation.
    if (inline !== null && line.trim() !== "" && indent > inline)
      throw new Error(`${name}: an inline run: command that continues on the next line, a form that the Rust path check does not read; write it as a block (run: |): ${line.trim()}`);
    if (line.trim() !== "") inline = null;
    block = null;
    const run = /^(\s*)(- )?run:(.*)$/.exec(line);
    if (!run) continue;
    // A YAML block scalar header: `|` or `>`, an optional chomping (`-`, `+`) and indentation
    // digit in either order, and an optional comment. An empty value (the `run:` of `defaults`,
    // or a plain scalar on the next lines) is read like a block. A plain command is read as one
    // line. A header that starts with `|`, `>` or `#` in another form is refused, because the
    // gate does not know where its command is.
    const value = run[3].trim();
    if (value === "" || /^[|>]([-+][1-9]?|[1-9][-+]?)?(\s+#.*)?$/.test(value)) block = run[1].length;
    else if (/^[|>#]/.test(value)) throw new Error(`${name}: a run: header in a form that the Rust path check does not read: ${line.trim()}`);
    else {
      out.push(value);
      inline = run[1].length + (run[2] ? 2 : 0);
    }
  }
  return out;
}
export function checkRustPathLiterals(repository, layout = rustSource, allowed = new Set()) {
  const label = (path) => relative(repository, path).split(sep).join("/");
  const pinned = new Set(rustPathScope.typescript);
  const forms = rustPathForms(layout);
  for (const file of rustPathScope.roots.flatMap((r) => walkFiles(join(repository, r)))) {
    const name = label(file);
    if (rustPathScope.exempt.includes(name) || !/\.(m?js|rs|ya?ml|md|json|toml|sh)$/.test(name)) continue;
    const markdown = name.endsWith(".md");
    const text = readFileSync(file, "utf8");
    for (const line of commandLines(name, text))
      if (!pinned.has(`${name}\n${line}`) && shellWord.test(line))
        throw new Error(`${name} names a source root as a shell word: ${line.trim()}. Read a Rust source path from rustMap in tools/package-boundary-scan.mjs (SPEC-19 D-13)`);
    for (const line of text.split("\n")) {
      const key = `${name}\n${line}`;
      if (allowed.has(key) || pinned.has(key)) continue;
      if (/\.(m?js|rs)$/.test(name) && commandStrings(line).some((t) => shellWord.test(t)))
        throw new Error(`${name} names a source root as a shell word of a command string: ${line.trim()}. Read a Rust source path from rustMap in tools/package-boundary-scan.mjs (SPEC-19 D-13)`);
      for (const [form, what, kind] of forms)
        if (!(kind === "code" && markdown) && form.test(line))
          throw new Error(`${name} ${what}: ${line.trim()}. Read a Rust source path from rustMap in tools/package-boundary-scan.mjs (SPEC-19 D-13)`);
    }
  }
}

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
  const rust = join(repository, rustMap.directory);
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
          "    `The SQLite store, rhizomatic-store-sqlite or rhizomatic/store/sqlite, cannot find the location of its own module, so it does not know where to load ${DRIVER} from. Load the package as a module, or as a CommonJS bundle from a file.`,",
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
    if (specifier === "rhizomatic" || specifier.startsWith("rhizomatic/"))
      fail("imports its own aggregate package");
    const former = formerNameProblem(specifier);
    if (former) fail(former);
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
